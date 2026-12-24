// Research-only local Beat This small0 adapter. Model binaries are not bundled.
// Pass caller-authorized local model bytes; never upload audio or auto-select a tempo.
// MIT checkpoints: https://github.com/CPJKU/beat_this ; ONNX conversion https://huggingface.co/nilsbc/beat-this-onnx
import * as ort from 'onnxruntime-web/wasm';
export const SAMPLE_RATE=22050,HOP=441,FRAMES_PER_SECOND=50,CHUNK=1500,BORDER=6;
export const MODEL_DIGESTS=Object.freeze({frontend:'f5afa499f5a42b05ea89a214561170cd4b76f92d67d3227f7c9833e8d79bbb43',beat:'53fda6e96afae7f44d898fa5f020272eda967a92839306bf7a3d0898fb8a0d9a'});
export async function verifyModelBytes(models){
 if(!globalThis.crypto?.subtle)throw Error('Secure model verification unavailable');
 for(const [key,expected] of Object.entries(MODEL_DIGESTS)){
  const bytes=models?.[key];if(!(bytes instanceof Uint8Array))throw Error('Local model bytes required');
  const data=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));const actual=Array.from(data,v=>v.toString(16).padStart(2,'0')).join('');
  if(actual!==expected)throw Error('Beat model checksum mismatch');
 }
}
const bands=128,context=2; // ±2 frames cover the 1024-sample centered frontend window.
const percentile=(ordered,p)=>{const at=(ordered.length-1)*p,lo=Math.floor(at),f=at-lo;return ordered[lo]*(1-f)+ordered[Math.min(lo+1,ordered.length-1)]*f;};
function peaks(logits){
 const starts=[];
 for(let i=0;i<logits.length;i++){
  if(!(logits[i]>0))continue;
  let maximal=true;for(let j=Math.max(0,i-3);j<=Math.min(logits.length-1,i+3);j++)if(logits[j]>logits[i]){maximal=false;break;}
  if(maximal)starts.push(i);
 }
 const times=[];if(!starts.length)return times;
 let p=starts[0],count=1;for(const q of starts.slice(1)){if(q-p<=1){count++;p+=(q-p)/count;}else{times.push(p/FRAMES_PER_SECOND);p=q;count=1;}}
 times.push(p/FRAMES_PER_SECOND);return times;
}
function snapDownbeats(beats,downbeats){
 if(!beats.length)return downbeats;
 return [...new Set(downbeats.map(t=>{let k=0;for(let i=1;i<beats.length;i++)if(Math.abs(beats[i]-t)<Math.abs(beats[k]-t))k=i;return beats[k];}))].sort((a,b)=>a-b);
}
export function summarizeBeatLogits(beatLogits,downbeatLogits){
 if(beatLogits.length!==downbeatLogits.length||!beatLogits.every(Number.isFinite)||!downbeatLogits.every(Number.isFinite))throw Error('Invalid beat evidence');
 const beats=peaks(beatLogits),downs=snapDownbeats(beats,peaks(downbeatLogits));
 const intervals=beats.slice(1).map((t,i)=>t-beats[i]).sort((a,b)=>a-b);
 if(!intervals.length)return {kind:'advisory',bpm:null,beats:beats.length,downbeats:downs.length,intervalP10P50P90:[],spanBpm:null};
 const [p10,p50,p90]=[.1,.5,.9].map(p=>percentile(intervals,p));
 return {kind:'advisory',bpm:60/p50,beats:beats.length,downbeats:downs.length,intervalP10P50P90:[p10,p50,p90],spanBpm:60*(beats.length-1)/(beats.at(-1)-beats[0])};
}
export function planBeatWindows(n){
 if(!Number.isInteger(n)||n<1)throw Error('Invalid frame count');
 const starts=[];for(let s=-BORDER;s<n-BORDER;s+=CHUNK-2*BORDER)starts.push(s);
 if(n>CHUNK-2*BORDER)starts[starts.length-1]=n-(CHUNK-BORDER);
 return starts.map(start=>({start,left:Math.max(0,-start),right:Math.max(0,Math.min(BORDER,start+CHUNK-n)),from:Math.max(0,start),to:Math.min(start+CHUNK,n),outputFrom:start+BORDER,outputTo:Math.min(n,start+CHUNK-BORDER)}));
}
async function melSegment(frontend,pcm,from,to){
 const contextFrom=Math.max(0,from-context),contextTo=Math.min(pcm.length,(to+context)*HOP);
 const clip=pcm.subarray(contextFrom*HOP,contextTo);if(clip.length<513)throw Error('Audio segment too short');
 const input=new ort.Tensor('float32',clip,[1,clip.length]), output=(await frontend.run({audio:input})).mel;
 const expected=to-from,offset=(from-contextFrom)*bands;
 if(output.dims.length!==2||output.dims[1]!==bands||output.dims[0]<from-contextFrom+expected)throw Error('Frontend shape mismatch');
 const rows=output.data.slice(offset,offset+expected*bands);output.dispose();input.dispose();return rows;
}
// All model assets are local bytes. Run in a separate worker when incorporated in a UI.
export async function analyzeLocalBeat(pcm,modelBytes,{wasmPaths,progress=()=>{},signal}={}){
 if(!(pcm instanceof Float32Array)||pcm.length<513)throw Error('22.05kHz mono PCM required');
 await verifyModelBytes(modelBytes);
 if(signal?.aborted)throw Error('Beat analysis cancelled');
 ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;if(wasmPaths)ort.env.wasm.wasmPaths=wasmPaths;
 const opts={executionProviders:['wasm'],graphOptimizationLevel:'all'};let frontend,net;
 try{
  frontend=await ort.InferenceSession.create(modelBytes.frontend,opts);net=await ort.InferenceSession.create(modelBytes.beat,opts);
  const n=Math.floor(pcm.length/HOP)+1,beat=new Float32Array(n),down=new Float32Array(n);beat.fill(-1000);down.fill(-1000);
  const plan=planBeatWindows(n).reverse();let maxWindowSamples=0,maxFrames=0;
  for(let wi=0;wi<plan.length;wi++){
   if(signal?.aborted)throw Error('Beat analysis cancelled');
   const w=plan[wi],b=await melSegment(frontend,pcm,w.from,w.to),frames=w.to-w.from+w.left+w.right;
   const data=new Float32Array(frames*bands);data.set(b,w.left*bands);const input=new ort.Tensor('float32',data,[1,frames,bands]);
   const result=await net.run({mel:input}),bl=result.beat_logits,dl=result.downbeat_logits;
   if(bl.dims.length!==2||bl.dims[1]!==frames||dl.dims[1]!==frames)throw Error('Beat model shape mismatch');
   const count=w.outputTo-w.outputFrom;beat.set(bl.data.subarray(BORDER,BORDER+count),w.outputFrom);down.set(dl.data.subarray(BORDER,BORDER+count),w.outputFrom);
   input.dispose();bl.dispose();dl.dispose();maxWindowSamples=Math.max(maxWindowSamples,(w.to-w.from+2*context)*HOP);maxFrames=Math.max(maxFrames,frames);progress((wi+1)/plan.length);
  }
  return {...summarizeBeatLogits(beat,down),frames:n,maxWindowSamples,maxFrames,windows:plan.length};
 }finally{await net?.release();await frontend?.release();}
}
