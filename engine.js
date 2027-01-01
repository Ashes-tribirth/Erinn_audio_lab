import {measureStrength} from './dettato/js/strength.js';
let tf;

const RATE = 22050;
const WINDOW = 43844; // Spotify model's fixed input size
const OVERLAP = 7680;
const STEP = WINDOW - OVERLAP;
const TRIM = 15;
const PITCH_COUNT = 88;
const pause = () => new Promise(resolve => setTimeout(resolve, 0));
let pendingModel;

async function loadModel() {
  const directory = new URL("./model/", location.href).href;
  const runtime = await import('./pitch-runtime.js');
  tf = runtime.tf;
  // The deployed policy allows same-origin workers, not the blob
  // workers TensorFlow uses when it picks its threaded WASM factory.
  // Configure before backend initialization and preserve the other backends.
  let backends = ["webgl", "cpu"];
  try {
    tf.env().set("WASM_HAS_MULTITHREAD_SUPPORT", false);
    runtime.setWasmPaths(directory);
    backends = ["wasm", ...backends];
  } catch { /* If the flag or setup is unavailable, don't enter threaded WASM. */ }
  // Safari and devices without compatible WASM kernels can use WebGL or JS.
  let selected = false;
  for (const backend of backends) {
    try {
      if (await tf.setBackend(backend)) { selected = true; break; }
    } catch { /* Try the next locally bundled backend. */ }
  }
  if (!selected) throw new Error("No compatible local transcription backend");
  await tf.ready();
  return tf.loadGraphModel(directory + "model.json");
}

function getModel() {
  if (!pendingModel) pendingModel = loadModel().catch(error => {
    pendingModel = null;
    throw new Error("採譜モデルを読み込めませんでした。通信を確認して再度お試しください。軽量方式も利用できます。", {cause:error});
  });
  return pendingModel;
}

// Stateful note decoder. A held pitch survives across inference windows.
// New local onset peaks can rearticulate a pitch without an intervening rest.
export function noteDecoder(sensitivity, out) {
  const voices = Array.from({length:PITCH_COUNT}, () => ({
    start:null, last:0, peak:0, prev:0, before:0, attackPeak:0
  }));
  // The detected peak belongs to the previous frame. Use actual timestamps
  // across window boundaries instead of assuming a fixed 12 ms interval.
  let previousTime=null, interval=.012;
  const sustain = .41 - .26*sensitivity;
  const attack = .63 - .29*sensitivity;
  function finish(v, pitch, end) {
    if (v.start !== null && end-v.start >= .050) {
      out.push({pitch:pitch+21, start:v.start, duration:end-v.start, velocity:Math.min(1,v.peak),onsetConfirmed:v.onsetConfirmed});
    }
    v.start = null;
    v.peak = 0;
    v.attackPeak = 0;
  }
  return {
    frame(time, frames, onsets, offset) {
      if(previousTime!==null && time>previousTime) interval=time-previousTime;
      const peakTime=previousTime??time;
      previousTime=time;
      for (let pitch=0; pitch<PITCH_COUNT; pitch++) {
        const v=voices[pitch], energy=frames[offset+pitch], onset=onsets[offset+pitch];
        const peak = v.prev > attack && v.prev >= v.before && v.prev > onset;
        // Vibrato can produce weaker, periodic false onset peaks on a held note.
        // Require a new attack to be comparable to the original attack, while
        // still allowing true repeated notes when the pitch never drops out.
        if (v.start !== null && peak && v.prev >= v.attackPeak*.75 && time-v.start > .095 && energy >= sustain) {
          finish(v,pitch,Math.max(v.start,peakTime));
        }
        if (energy >= sustain) {
          if (v.start === null && (peak || onset >= attack || energy > sustain+.09)) {
            v.start = peak ? peakTime : time;
            v.onsetConfirmed = peak || onset >= attack;
          }
          if(v.start !== null && time-v.start <= .080){
            v.attackPeak=Math.max(v.attackPeak,onset,v.prev);
            v.onsetConfirmed ||= peak || onset >= attack;
          }
          if(v.start!==null){v.last=time; v.peak=Math.max(v.peak,energy);}
        } else if (v.start !== null && time-v.last > .046) {
          finish(v,pitch,v.last+interval);
        }
        v.before=v.prev; v.prev=onset;
      }
    },
    flush(end) { voices.forEach((v,i)=>finish(v,i,Math.min(end,v.last+interval))); }
  };
}

async function basicPitch(samples, sensitivity, progress, observeFrame) {
  let model;
  const out=[], decoder=noteDecoder(sensitivity,out);
  const input=new Float32Array(WINDOW);
  const silence=new Float32Array(PITCH_COUNT);
  for(let base=0;base<samples.length;base+=STEP) {
    const left=base-OVERLAP/2;
    const sourceStart=Math.max(0,left);
    const source=samples.subarray(sourceStart,Math.min(left+WINDOW,samples.length));
    // Only skip digital silence including both overlap margins. Preserve the
    // timeline and close any held notes at their last audible frame.
    if(!source.some(value=>value!==0)){
      decoder.flush(base/RATE);
      decoder.frame(base/RATE,silence,silence,0);
      decoder.frame((base+STEP/2)/RATE,silence,silence,0);
      progress(Math.min(1,(base+STEP)/samples.length));
      await pause();
      continue;
    }
    model ??= await getModel();
    const offset=sourceStart-left;
    if(offset)input.fill(0,0,offset);
    input.set(source,offset);
    if(offset+source.length<WINDOW)input.fill(0,offset+source.length);
    const tensors=tf.tidy(()=>{
      const batch=tf.tensor3d(input,[1,WINDOW,1]);
      return model.execute(batch,["Identity_1","Identity_2"]);
    });
    try {
      const [frames,onsets]=await Promise.all(tensors.map(t=>t.data()));
      const count=tensors[0].shape[1]-2*TRIM;
      for(let f=0;f<count;f++) {
        const t=(base+f*STEP/count)/RATE;
        if(t>=samples.length/RATE) break;
        const at=(f+TRIM)*PITCH_COUNT;
        decoder.frame(t,frames,onsets,at);
        // Trial-only observation: native model rows, never digital-silence placeholders.
        if(observeFrame)observeFrame(t,frames,onsets,at);
      }
    } finally { tf.dispose(tensors); }
    progress(Math.min(1,(base+STEP)/samples.length));
    await pause();
  }
  decoder.flush(samples.length/RATE);
  return out;
}

// All frames share the same FFT permutation and rotations. Keep the
// rotations in double precision to match the original per-frame recurrence.
function fftPlan(size) {
  const reverse=new Uint16Array(size);
  for(let i=0,j=0;i<size;i++) {
    reverse[i]=j;
    let bit=size>>1;
    while(j&bit){j^=bit;bit>>=1;}
    j^=bit;
  }
  const cos=new Float64Array(size),sin=new Float64Array(size);
  for(let half=1;half<size;half*=2) {
    const angle=-Math.PI/half, dr=Math.cos(angle), di=Math.sin(angle);
    let wr=1,wi=0;
    for(let k=half;k<2*half;k++) {
      cos[k]=wr;sin[k]=wi;
      const next=wr*dr-wi*di;
      wi=wr*di+wi*dr;wr=next;
    }
  }
  return {reverse,cos,sin};
}

// In-place radix-2 FFT on a Hann-windowed frame.
function powerSpectrum(samples, center, re, im, window, powers, plan) {
  const size=re.length,offset=center-size/2;
  const {reverse,cos,sin}=plan;
  im.fill(0);
  for(let i=0;i<size;i++) re[reverse[i]]=(samples[offset+i] || 0)*window[i];
  for(let half=1;half<size;half*=2) {
    for(let i=0;i<size;i+=2*half) {
      for(let j=i,t=half;j<i+half;j++,t++) {
        const wr=cos[t],wi=sin[t],k=j+half;
        const real=re[k]*wr-im[k]*wi, imag=re[k]*wi+im[k]*wr;
        re[k]=re[j]-real; im[k]=im[j]-imag;
        re[j]+=real; im[j]+=imag;
      }
    }
  }
  let max=0;
  for(let i=0;i<powers.length;i++){
    powers[i]=Math.hypot(re[i],im[i]);
    max=Math.max(max,powers[i]);
  }
  return max;
}

async function spectral(samples,sensitivity,progress) {
  const size=4096, hop=441, plan=fftPlan(size);
  const re=new Float32Array(size), im=new Float32Array(size), power=new Float32Array(size/2);
  const window=Float32Array.from(re,(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size));
  const active=new Map(), out=[];
  function close(pitch,note,time) {
    active.delete(pitch);
    if(time-note.start<.065) return;
    // Centered FFT windows can hear a tone before its attack and after
    // release. Trim only sustained, exact zeros, never quiet tails.
    const first=Math.round(note.start*RATE), end=Math.round(time*RATE);
    let left=first, right=end;
    while(left<right && samples[left]===0) left++;
    while(right>left && samples[right-1]===0) right--;
    if(left===right) return;
    const minSilence=Math.ceil(.005*RATE);
    const start=left-first>=minSilence ? left/RATE : note.start;
    const stop=end-right>=minSilence ? right/RATE : time;
    out.push({pitch,start,duration:stop-start,velocity:Math.min(1,note.peak/180)});
  }
  for(let center=0;center<samples.length;center+=hop) {
    const max=powerSpectrum(samples,center,re,im,window,power,plan);
    const threshold=Math.max(1.25,max*(.2-.14*sensitivity)),peaks=[];
    for(let k=5;k<980;k++) {
      const amp=power[k];
      if(amp<threshold || amp<=power[k-1] || amp<=power[k+1])continue;
      const a=Math.log(power[k-1]+1e-9), b=Math.log(amp+1e-9), c=Math.log(power[k+1]+1e-9);
      const hz=(k+.5*(a-c)/(a-2*b+c))*RATE/size;
      const pitch=Math.round(69+12*Math.log2(hz/440));
      if(pitch<21 || pitch>108) continue;
      if(peaks.some(p=>{const ratio=hz/p.hz, n=Math.round(ratio); return n>=2 && n<=7 && Math.abs(ratio/n-1)<.014 && amp<p.amp*.92;})) continue;
      peaks.push({pitch,hz,amp});
    }
    const time=center/RATE, heard=new Set();
    for(const p of peaks.sort((a,b)=>b.amp-a.amp).slice(0,10)) {
      heard.add(p.pitch);
      const note=active.get(p.pitch)||{start:time,peak:0,last:time};
      note.last=time;note.peak=Math.max(note.peak,p.amp);active.set(p.pitch,note);
    }
    for(const [pitch,note] of active) if(!heard.has(pitch) && time-note.last>=.035)close(pitch,note,note.last+hop/RATE);
    if(center%(hop*50)===0){progress(center/samples.length);await pause();}
  }
  for(const [pitch,note] of active)close(pitch,note,Math.min(samples.length/RATE,note.last+hop/RATE));
  alignSpectralTransitions(out);
  return out;
}

// A centered analysis window can report both sides of a pitch change.
// Only join unambiguous, stepwise transitions with short overlapping tails.
function alignSpectralTransitions(notes) {
  const byPitch=new Map(), pairs=[], incoming=new Map();
  for(const n of notes){
    if(n.duration<.24)continue;
    if(!byPitch.has(n.pitch))byPitch.set(n.pitch,[]);
    byPitch.get(n.pitch).push(n);
  }
  for(const list of byPitch.values())list.sort((a,b)=>a.start-b.start);
  for(const n of notes){
    if(n.duration<.24)continue;
    const end=n.start+n.duration;
    const candidates=[];
    for(let p=n.pitch-4;p<=n.pitch+4;p++){
      const list=byPitch.get(p);
      if(!list || p===n.pitch)continue;
      let lo=0,hi=list.length;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(list[mid].start<end-.105)lo=mid+1;
        else hi=mid;
      }
      const next=list[lo];
      if(!next || next.start>=end || end-next.start>Math.min(n.duration,next.duration)*.22)continue;
      candidates.push(next);
      incoming.set(next,(incoming.get(next)||0)+1);
    }
    if(candidates.length===1)pairs.push([n,candidates[0]]);
  }
  for(const [n,next] of pairs){
    if(incoming.get(next)!==1)continue;
    const boundary=(n.start+n.duration+next.start)/2;
    n.duration=boundary-n.start;
    next.duration-=boundary-next.start;
    next.start=boundary;
  }
}

export async function analyzeSamples(samples,sensitivity=.5,progress=()=>{},method='ai',observeFrame) {
  if(!(samples instanceof Float32Array)||samples.length===0)throw new Error("音声データが空です。MP3またはWAVを選び直してください。");
  if(!Number.isFinite(sensitivity)||sensitivity<0||sensitivity>1)throw new Error("採譜感度の値が範囲外です。");
  if(!["ai","spectral"].includes(method))throw new Error("採譜方式を選び直してください。");
  progress(0);
  const notes=method==="spectral" ? await spectral(samples,sensitivity,progress) : await basicPitch(samples,sensitivity,progress,observeFrame);
  progress(1);
  return measureStrength(notes,samples,RATE).sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
}
