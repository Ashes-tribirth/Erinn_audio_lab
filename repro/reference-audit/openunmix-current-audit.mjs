// Local comparison only: same production O/F current decoder on each existing
// mixture/separated waveform. No score, no raw event file, no reference use in inference.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {noteDecoder} from '../../engine.js';
import {measureStrength} from '../../dettato/js/strength.js';
const require=createRequire(import.meta.url);
const tf=require('@tensorflow/tfjs'),wasm=require('@tensorflow/tfjs-backend-wasm');
// Run from repository root with pinned @spotify/basic-pitch=1.0.1, @tensorflow/tfjs=3.21.0, @tensorflow/tfjs-backend-wasm=3.21.0; private source WAV only.
const [refPath,fromArg,toArg,...specs]=process.argv.slice(2);const from=Number(fromArg),to=Number(toArg);if(!(to>from))throw Error('invalid interval');
const RATE=22050,WINDOW=43844,OVERLAP=7680,STEP=36164,TRIM=15,PITCH=88,sensitivity=.3;
tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT',false);
wasm.setWasmPaths(path.resolve('node_modules/@tensorflow/tfjs-backend-wasm/dist')+'/');
if(!await tf.setBackend('wasm'))throw Error('WASM unavailable');
await tf.ready();
const mdir=path.resolve('node_modules/@spotify/basic-pitch/model');
const j=JSON.parse(fs.readFileSync(path.join(mdir,'model.json'),'utf8'));
const weightSpecs=j.weightsManifest.flatMap(v=>v.weights);
const weights=Buffer.concat(j.weightsManifest.flatMap(v=>v.paths.map(p=>fs.readFileSync(path.join(mdir,p)))));
const model=await tf.loadGraphModel({load:async()=>({modelTopology:j.modelTopology,weightSpecs,weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.byteLength),format:j.format,generatedBy:j.generatedBy,convertedBy:j.convertedBy})});
async function transcribe(src){
 const t0=performance.now();
 const pcm=execFileSync('ffmpeg',['-v','error','-i',src,'-af','pan=mono|c0=0.5*c0+0.5*c1','-ar',String(RATE),'-f','f32le','-'],{maxBuffer:20*1024*1024});
 const samples=new Float32Array(pcm.buffer.slice(pcm.byteOffset,pcm.byteOffset+pcm.byteLength));
 if(samples.length!==Math.round((to-from)*RATE))throw Error('fixed clip length mismatch');
 const input=new Float32Array(WINDOW),silence=new Float32Array(PITCH),out=[],decoder=noteDecoder(sensitivity,out);
 let windows=0,skipped=0;
 for(let base=0;base<samples.length;base+=STEP){
  const left=base-OVERLAP/2,sourceStart=Math.max(0,left);
  const source=samples.subarray(sourceStart,Math.min(left+WINDOW,samples.length));
  if(!source.some(value=>value!==0)){decoder.flush(base/RATE);decoder.frame(base/RATE,silence,silence,0);decoder.frame((base+STEP/2)/RATE,silence,silence,0);skipped++;continue}
  const offset=sourceStart-left;
  if(offset)input.fill(0,0,offset);input.set(source,offset);if(offset+source.length<WINDOW)input.fill(0,offset+source.length);
  const tensors=tf.tidy(()=>model.execute(tf.tensor3d(input,[1,WINDOW,1]),['Identity_1','Identity_2']));
  try{
   const [frames,onsets]=await Promise.all(tensors.map(t=>t.data()));
   const count=tensors[0].shape[1]-2*TRIM;
   for(let f=0;f<count;f++){const time=(base+f*STEP/count)/RATE;if(time>=samples.length/RATE)break;decoder.frame(time,frames,onsets,(f+TRIM)*PITCH)}
  }finally{tf.dispose(tensors)}
  windows++;
 }
 decoder.flush(samples.length/RATE);
 const notes=measureStrength(out,samples,RATE).sort((a,b)=>a.start-b.start||a.pitch-b.pitch).map(n=>({...n,start:n.start+from}));
 return {notes,windows,skipped,seconds:(performance.now()-t0)/1000};
}
const data=[];
for(const spec of specs){const [name,src]=spec.split('|');const r=await transcribe(src);data.push({name,...r});console.log('TRANSCRIBED',name,r.notes.length,r.seconds)}
// Reference is first opened after all mixture, vocal, residual inference ends.
const {readReferenceMML}=await import('./reference-reader.mjs');
const ref=readReferenceMML(fs.readFileSync(refPath,'utf8'))[0],ratio=ref.initialTempo/81;
const scaled={duration:ref.duration*ratio,notes:ref.notes.map(n=>({...n,start:n.start*ratio,duration:n.duration*ratio}))};
const N=Math.ceil((to-from)*100);
function audit(ref,notes){
 const target=new Int16Array(N);target.fill(-1);const pool=Array.from({length:N},()=>new Set());
 const idx=t=>Math.max(0,Math.min(N,Math.ceil((t-from)*100-.5)));
 for(const e of ref.notes)if(e.start<to&&e.start+e.duration>from)target.fill(e.pitch,idx(e.start),idx(e.start+e.duration));
 for(const e of notes)if(e.start<to&&e.start+e.duration>from)for(let k=idx(e.start);k<idx(e.start+e.duration);k++)pool[k].add(e.pitch);
 let refCount=0,exact=0,octave=0,other=0,none=0,rest=0,restOccupied=0,restPitchFrames=0;
 for(let k=0;k<N;k++){const p=target[k],s=pool[k];if(p<0){rest++;if(s.size)restOccupied++;restPitchFrames+=s.size;continue}refCount++;if(s.has(p))exact++;else if([...s].some(q=>(q-p)%12===0))octave++;else if(s.size)other++;else none++}
 const onsets=tol=>{let m=0;for(const p of new Set(ref.notes.map(e=>e.pitch))){const a=ref.notes.filter(e=>e.pitch===p&&e.start>=from&&e.start<to),b=notes.filter(e=>e.pitch===p&&e.start>=from&&e.start<to).sort((x,y)=>x.start-y.start);let i=0,j=0;while(i<a.length&&j<b.length){const d=a[i].start-b[j].start;if(d< -tol)i++;else if(d>tol)j++;else{m++;i++;j++}}}return m};
 const rawPitchFrames=pool.reduce((s,v)=>s+v.size,0);
 return {rawPitchSeconds:rawPitchFrames/100,rawAverageSimultaneousPitchCount:rawPitchFrames/N,rawExactReferenceShare:exact/rawPitchFrames,refSeconds:refCount/100,exactPitchSeconds:exact/100,octaveOnlySeconds:octave/100,otherPitchSeconds:other/100,emptySeconds:none/100,exactSupport:exact/refCount,onsetMatch50ms:onsets(.05),onsetMatch125ms:onsets(.125),referenceRestSeconds:rest/100,referenceRestOccupiedSeconds:restOccupied/100,referenceRestPitchSeconds:restPitchFrames/100};
}
function capacity(notes){
 let deltas=new Map;for(const n of notes){let a=Math.max(from,n.start),b=Math.min(to,n.start+n.duration);if(b>a){deltas.set(a,(deltas.get(a)??0)+1);deltas.set(b,(deltas.get(b)??0)-1)}}
 let n=0,peak=0,over6=0,last=from;for(const[t,d]of [...deltas].sort((a,b)=>a[0]-b[0])){if(n>6)over6+=t-last;n+=d;peak=Math.max(peak,n);last=t}
 return{peakSimultaneousEvents:peak,secondsOverSix:over6};
}
function summary(notes){
 const g=new Map();for(const n of notes){if(!g.has(n.pitch))g.set(n.pitch,[]);g.get(n.pitch).push(n)}
 return{notes:notes.length,short125ms:notes.filter(n=>n.duration<=.1250001).length,samePitchRepeat250msChronological:notes.filter((n,i)=>i&&n.pitch===notes[i-1].pitch&&n.start-notes[i-1].start<=.2500001).length,samePitchRepeat250msPerPitch:[...g.values()].reduce((s,a)=>s+a.filter((n,i)=>i&&n.start-a[i-1].start<=.2500001).length,0)};
}
const result={interval:[from,to],coordinate:`clip local 0–${to-from} +${from} absolute; no fit`,BPMreference:ref.initialTempo,BPMalternative:81,model:'Spotify basic-pitch-ts 1.0.1 WASM, production noteDecoder sensitivity .30',source:'equal-weight stereo mono downmix after 44.1 kHz UMX-HQ; same FFmpeg 22.05 kHz conversion and crop for control and estimates',rows:data.map(({name,notes,windows,skipped,seconds})=>({name,windows,skipped,seconds,...summary(notes),capacity:capacity(notes),referenceNative:audit(ref,notes),referenceAlternative:audit(scaled,notes)})),changes:{deleted:0,added:0,transposed:0,trained:0}};
console.log(JSON.stringify(result,null,2));
