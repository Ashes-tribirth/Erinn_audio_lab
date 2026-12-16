// Adapted from wesleiwpa/dettato-web, Apache-2.0. See ../NOTICE and ../LICENSE.
import {loadHCQT,SR,HOP} from './hcqt.js';
import {notesFromMaps} from './decode.js';
// Experimental: 50% overlap was compared with 75% on two paired examples.
const W=SR*8, STEP=W/2, PAD=W/2, FW=400, KEYS=88;
const HEADS=['onset','frame','offset','onset2','frame2','offset2'];
let loaded;
async function setup(){
 const root=new URL('../',import.meta.url);
 const ort=await import('../vendor/ort-1.23/ort.wasm.min.mjs');
 ort.env.wasm.wasmPaths=new URL('../vendor/ort-1.23/',import.meta.url).href;
 ort.env.wasm.numThreads=globalThis.crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||1):1;
 const front=await loadHCQT(new URL('model',root).href);
 const session=await ort.InferenceSession.create(new URL('model/model-gru.onnx',root).href,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
 return {ort,front,session};
}
export async function transcribe(samples,progress=()=>{}){
 if(!(samples instanceof Float32Array)||!samples.length)throw Error('音声データが空です。');
 if(!loaded)loaded=setup().catch(e=>{loaded=null;throw e});
 const {ort,front,session}=await loaded;
 const n=samples.length,T=Math.ceil(n/SR/.02);
 const maps=new Float32Array(6*T*KEYS),weights=new Float32Array(T);
 const audio=new Float32Array(PAD+n+PAD+W);audio.set(samples,PAD);
 const starts=[];for(let s=0;s<=n+PAD;s+=STEP)starts.push(s);
 const hann=Float32Array.from({length:FW},(_,i)=>.5-.5*Math.cos(2*Math.PI*(i+1)/(FW+1)));
 for(let i=0;i<starts.length;i++){
  const start=starts[i],features=front.hcqt.compute(audio.subarray(start,start+W));
  const globalStart=Math.round(start/(SR*.02))-PAD/SR/.02;
  const a=Math.max(0,globalStart),b=Math.min(T,globalStart+FW);
  if(b<=a)continue;
  const input=new ort.Tensor('float32',features,[1,front.meta.n_channels,Math.floor(W/HOP),front.meta.n_bins]);
  const output=await session.run({hcqt:input});const values=output.logits.data;
  for(let f=a;f<b;f++){
   const index=f-globalStart,weight=hann[index];
   for(let j=0;j<6;j++){
    const src=(j*FW+index)*KEYS,dst=(j*T+f)*KEYS;
    for(let k=0;k<KEYS;k++)maps[dst+k]+=weight/(1+Math.exp(-values[src+k]));
   }
   weights[f]+=weight;
  }
  input.dispose();output.logits.dispose();
  progress((i+1)/starts.length);await new Promise(resolve=>setTimeout(resolve,0));
 }
 for(let f=0;f<T;f++)for(let j=0;j<6;j++)for(let k=0;k<KEYS;k++)maps[(j*T+f)*KEYS+k]/=Math.max(weights[f],1e-6);
 const decoded={};HEADS.forEach((key,j)=>decoded[key]=maps.subarray(j*T*KEYS,(j+1)*T*KEYS));
 return notesFromMaps(decoded,T,front.meta.hop_out,front.meta.thresholds).map(n=>({pitch:n.pitch,start:Math.max(0,n.onset),duration:n.offset-n.onset,velocity:n.conf}));
}
