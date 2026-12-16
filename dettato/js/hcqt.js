/* dettato's audio front end, ported to JavaScript.
 *
 * 16 kHz mono audio -> log-power spectrogram on a log-frequency grid (3 bins per semitone from
 * A0 = 27.5 Hz), one channel per harmonic (0.5 .. 7) from a 2048-sample window plus one plain
 * channel from a 512-sample window. This is what the ONNX network expects as input.
 *
 * Mirrors dettato/transcriber/frontend.py exactly:
 *   power = |torch.stft(x, n_fft, hop=160, center=True, pad_mode="constant", window=hann)|^2
 *   lf    = log(filterbank @ power + 1e-5)
 *   channel s = lf rows [s - lo : s - lo + 288]
 */

export const SR = 16000;
export const HOP = 160;

/* ------------------------------------------------------------------ radix-2 complex FFT */
function planFFT(n) {
  // bit-reversal permutation + twiddle tables, then an iterative Cooley-Tukey pass
  const rev = new Uint32Array(n);
  let bits = 0;
  while (1 << bits < n) bits++;
  for (let i = 0; i < n; i++) {
    let r = 0, x = i;
    for (let b = 0; b < bits; b++, x >>= 1) r = (r << 1) | (x & 1);
    rev[i] = r;
  }
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((-2 * Math.PI * i) / n);
    sin[i] = Math.sin((-2 * Math.PI * i) / n);
  }
  return function fft(re, im) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half;
          const wr = cos[k], wi = sin[k];
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  };
}

/* ------------------------------------------------------------------ sparse filterbank */
function sparsify(fb, rows, cols) {
  // fb (rows, cols) row-major -> CSR (most weights are zero: triangular filters)
  const start = new Int32Array(rows + 1);
  const idx = [], val = [];
  for (let r = 0; r < rows; r++) {
    start[r] = idx.length;
    for (let c = 0; c < cols; c++) {
      const w = fb[r * cols + c];
      if (w !== 0) { idx.push(c); val.push(w); }
    }
  }
  start[rows] = idx.length;
  return { start, idx: new Int32Array(idx), val: new Float32Array(val) };
}

/* ------------------------------------------------------------------ the front end */
export class HCQT {
  /** meta: the frontend.json produced by export/export_onnx.py */
  constructor(meta, fb, fbX, win, winX) {
    this.nBins = meta.n_bins;                       // 288
    this.nFft = meta.n_fft;                        // 2048
    this.shifts = meta.shifts;                     // harmonic shifts in bins
    this.lo = meta.lo; this.hi = meta.hi;
    this.logEps = meta.log_eps;
    this.fb = sparsify(fb, meta.fb.shape[0], meta.fb.shape[1]);
    this.win = win;
    this.nBinsFb = meta.fb.shape[0];                // 425 (n_bins + hi - lo)
    this.fft = planFFT(this.nFft);
    this.re = new Float32Array(this.nFft);
    this.im = new Float32Array(this.nFft);
    this.nChannels = meta.n_channels;              // 9
    this.extra = meta.extra_nffts.map((nf, i) => {
      const fbx = sparsify(fbX[i], meta.fb_x[i].shape[0], meta.fb_x[i].shape[1]);
      return { nfft: nf, win: winX[i], fft: planFFT(nf), fb: fbx,
               re: new Float32Array(nf), im: new Float32Array(nf) };
    });
  }

  /** One window of audio (Float32Array, length a multiple of HOP) ->
   *  Float32Array (nChannels, T, nBins) with T = len / HOP. */
  compute(x) {
    const T = Math.floor(x.length / HOP);
    const F = this.nBins, C = this.nChannels;
    const out = new Float32Array(C * T * F);

    // long-window power spectra: (this.nBinsFb rows x T frames), built frame by frame
    const nb = this.nBinsFb;
    const lf = new Float32Array(nb * T);
    const half = this.nFft / 2;
    const pad = half;
    const { fft, re, im, win } = this;
    for (let t = 0; t < T; t++) {
      const off = t * HOP - pad;                       // read offset into x
      for (let k = 0; k < this.nFft; k++) {
        const i = off + k;
        re[k] = (i >= 0 && i < x.length) ? x[i] * win[k] : 0;
        im[k] = 0;
      }
      fft(re, im);
      const pow = new Float32Array(half + 1);
      for (let k = 0; k <= half; k++) pow[k] = re[k] * re[k] + im[k] * im[k];
      // lf[:, t] = log(fb @ pow + eps)
      const { start, idx, val } = this.fb;
      for (let r = 0; r < nb; r++) {
        let acc = 0;
        for (let k = start[r]; k < start[r + 1]; k++) acc += val[k] * pow[idx[k]];
        lf[r * T + t] = Math.log(acc + this.logEps);
      }
    }

    // harmonic channels: channel c, frame t, bin f = lf[(shifts[c] - lo + f) * T + t]
    for (let c = 0; c < this.shifts.length; c++) {
      const a = this.shifts[c] - this.lo;
      const base = c * T * F;
      for (let f = 0; f < F; f++) {
        const src = (a + f) * T;
        if (a + F <= nb) {
          for (let t = 0; t < T; t++) out[base + t * F + f] = lf[src + t];
        } else {                                       // never hit with these constants, kept for parity
          for (let t = 0; t < T; t++)
            out[base + t * F + f] = (a + f) < nb ? lf[src + t] : Math.log(this.logEps);
        }
      }
    }

    // short-window channels
    this.extra.forEach((ex, ci) => {
      const c = this.shifts.length + ci;
      const base = c * T * F;
      const { fft, re, im, win } = ex;
      const halfx = ex.nfft / 2;
      const padx = halfx;
      const { start, idx, val } = ex.fb;
      for (let t = 0; t < T; t++) {
        const off = t * HOP - padx;
        for (let k = 0; k < ex.nfft; k++) {
          const i = off + k;
          re[k] = (i >= 0 && i < x.length) ? x[i] * win[k] : 0;
          im[k] = 0;
        }
        fft(re, im);
        const pow = new Float32Array(halfx + 1);
        for (let k = 0; k <= halfx; k++) pow[k] = re[k] * re[k] + im[k] * im[k];
        for (let r = 0; r < F; r++) {
          let acc = 0;
          for (let k = start[r]; k < start[r + 1]; k++) acc += val[k] * pow[idx[k]];
          out[base + t * F + r] = Math.log(acc + this.logEps);
        }
      }
    });
    return out;
  }
}

/** Load the front-end constants (frontend.json + the .bin files) from a directory. */
export async function loadHCQT(dir = "model") {
  async function get(file){
    const response=await fetch(`${dir}/${file}`);
    if(!response.ok)throw Error(`${file}: HTTP ${response.status}`);
    return response;
  }
  const meta = await (await get('frontend.json')).json();
  const bin = async (f) => new Float32Array(await (await get(f)).arrayBuffer());
  const fb = await bin(meta.fb.file);
  const fbX = [], winX = [];
  for (const m of meta.fb_x) fbX.push(await bin(m.file));
  for (const m of meta.win_x) winX.push(await bin(m.file));
  return { meta, hcqt: new HCQT(meta, fb, fbX, await bin(meta.win.file), winX) };
}
