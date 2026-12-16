/* Probability maps -> notes, ported from dettato/transcriber/decode.py (no learned parameters).
 *
 * A note starts at every onset peak >= on_th (peaks within on_nms frames of a higher one are
 * dropped). It ends at the first of: an offset peak >= off_th (from onset + off_min_frames),
 * the frame probability staying below fr_th for fr_low_frames frames, the next onset on the
 * same key.
 */
export const PITCH_LO = 21;
const L = 88;

function peaks(p, th, T) {
  // local maxima >= th; plateaus keep the first frame (strict > against the left neighbour)
  const m = new Uint8Array(T * L);
  for (let t = 0; t < T; t++) {
    const up = t > 0 ? t - 1 : t;
    for (let l = 0; l < L; l++) {
      const v = p[t * L + l];
      const left = t > 0 ? p[up * L + l] : -1;
      const right = t < T - 1 ? p[(t + 1) * L + l] : -1;
      if (v >= th && v > left && v >= right) m[t * L + l] = 1;
    }
  }
  return m;
}

function refine(p, t, l, T) {
  // sub-frame position of a peak from its two neighbours, clipped to +-0.5 frame
  const c = p[t * L + l];
  const a = t > 0 ? p[(t - 1) * L + l] : c;
  const b = t + 1 < T ? p[(t + 1) * L + l] : c;
  const den = 2 * (c - Math.min(a, b));
  if (den <= 1e-6) return 0;
  return Math.max(-0.5, Math.min(0.5, (b - a) / den));
}

function firstAtLeast(sortedIdx, from) {
  // index of the first entry >= from (sortedIdx ascending), or -1
  let lo = 0, hi = sortedIdx.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sortedIdx[mid] < from) lo = mid + 1; else hi = mid; }
  return lo;
}

export function decode(on, fr, off, T, hop, o = {}) {
  const onTh = o.on_th ?? 0.25, offTh = o.off_th ?? 0.3, frTh = o.fr_th ?? 0.4;
  const frLow = o.fr_low_frames ?? 2, onNms = o.on_nms ?? 3;
  const minDur = o.min_dur ?? 0.02, offMin = o.off_min_frames ?? 2;
  const pkOn = peaks(on, onTh, T);
  const pkOff = peaks(off, offTh, T);

  // run[t] = frame probability below fr_th for frLow consecutive frames starting at t
  const low = new Uint8Array(T * L);
  for (let i = 0; i < T * L; i++) low[i] = fr[i] < frTh ? 1 : 0;
  const run = low.slice();
  for (let k = 1; k < frLow; k++)
    for (let t = 0; t + k < T; t++)
      for (let l = 0; l < L; l++)
        if (run[t * L + l] && !low[(t + k) * L + l]) run[t * L + l] = 0;

  const notes = [];
  for (let l = 0; l < L; l++) {
    let ons = [];
    for (let t = 0; t < T; t++) if (pkOn[t * L + l]) ons.push(t);
    if (!ons.length) continue;
    if (onNms > 0 && ons.length > 1) {
      const keep = new Uint8Array(ons.length).fill(1);
      const order = ons.map((t, i) => i).sort((a, b) => on[ons[b] * L + l] - on[ons[a] * L + l]);
      for (const oi of order) {
        if (!keep[oi]) continue;
        for (let j = 0; j < ons.length; j++)
          if (j !== oi && Math.abs(ons[j] - ons[oi]) <= onNms) keep[j] = 0;
      }
      ons = ons.filter((_, i) => keep[i]);
    }
    const offs = [], lows = [];
    for (let t = 0; t < T; t++) {
      if (pkOff[t * L + l]) offs.push(t);
      if (run[t * L + l]) lows.push(t);
    }
    for (let i = 0; i < ons.length; i++) {
      const t0 = ons[i];
      const u0 = t0 + refine(on, t0, l, T);
      const nxt = i + 1 < ons.length ? ons[i + 1] : T;
      let j = firstAtLeast(lows, t0 + 1);
      const eFr = j < lows.length ? lows[j] : T;
      j = firstAtLeast(offs, t0 + offMin);
      const eOff = j < offs.length ? offs[j] : T;
      let u1;
      if (eOff < T && eOff <= Math.min(eFr, nxt)) u1 = eOff + refine(off, eOff, l, T);
      else if (eFr <= nxt) u1 = eFr - 0.5;
      else u1 = nxt + (nxt < T ? refine(on, nxt, l, T) : 0);
      const onS = u0 * hop;
      const offS = Math.max(u1 * hop, onS + minDur);
      notes.push([onS, offS, PITCH_LO + l]);
    }
  }
  notes.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  return notes;
}

/** Both voices -> one note list, sorted by (onset, offset, pitch).
 *  maps: { onset, frame, offset, onset2, frame2, offset2 } as Float32Array (T*88).
 *  th: the thresholds from frontend.json. -> [{ onset, offset, pitch, conf, slot }] */
export function notesFromMaps(maps, T, hop, th) {
  const args = { off_th: th.off_th, fr_th: th.fr_th, fr_low_frames: th.fr_low_frames, on_nms: th.on_nms ?? 0 };
  const rows = [];
  const voices = [
    [1, maps.onset, maps.frame, maps.offset, th.on_th],
    [2, maps.onset2, maps.frame2, maps.offset2, th.v2_th],
  ];
  for (const [slot, on, fr, off, onTh] of voices) {
    if (onTh == null) continue;
    for (const [u0, u1, p] of decode(on, fr, off, T, hop, { ...args, on_th: onTh })) {
      const t = Math.min(Math.max(Math.round(u0 / hop), 0), T - 1);
      rows.push({ onset: u0, offset: u1, pitch: p, conf: on[t * L + (p - PITCH_LO)], slot });
    }
  }
  rows.sort((a, b) => a.onset - b.onset || a.offset - b.offset || a.pitch - b.pitch);
  return rows;
}
