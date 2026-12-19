// Adapted from wesleiwpa/dettato-web, Apache-2.0. See ../NOTICE and ../LICENSE.
import {measureStrength} from './strength.js';
import {loadHCQT,SR,HOP} from './hcqt.js?v=20261219-ios-infer1';
import {notesFromMaps} from './decode.js';
import {fillAudioWindow} from './windows.js';
import {downloadModel,downloadModelInRanges} from './download.js?v=20261219-ios-ranges1';
// 50% overlap reduces repeated inference; evaluated against 75% on paired
// synthetic ensemble and vocal examples. This remains an experimental mode.
const W=SR*8, STEP=W/2, PAD=W/2, FW=400, KEYS=88;
const HEADS=['onset','frame','offset','onset2','frame2','offset2'];
let loaded;
async function setup(report,download,preferRanges){
 const root=new URL('../',import.meta.url);
 let ort,front,session;
 let model;
 report('AIモデルを読み込み中…');
 // Pinned model's decoded byte size, verified with its SHA-256 at build time.
 try{
  const url=new URL('model/model-gru.onnx',root).href;
  const size=64136640;
  if(preferRanges)model=await downloadModelInRanges(url,download,fetch,size);
  model??=await downloadModel(url,download,fetch,size);
 }catch(error){throw new Error('AIモデルを読み込めませんでした。通信状態を確認してください。',{cause:error})}
 report('採譜プログラムを準備中…');
 try{ort=await import('../vendor/ort-1.23/ort.wasm.min.mjs');}catch(error){throw new Error('採譜プログラムを読み込めませんでした。通信状態を確認してください。',{cause:error})}
 ort.env.wasm.wasmPaths=new URL('../vendor/ort-1.23/',import.meta.url).href;
 ort.env.wasm.numThreads=globalThis.crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||1):1;
 report('AIモデルを準備中…残り時間は計算できません。');
 try{session=await ort.InferenceSession.create(model,{executionProviders:['wasm'],graphOptimizationLevel:'all'});}catch(error){throw new Error('AIモデルを準備できませんでした。端末の空きメモリを確認してください。',{cause:error})}
 model=null;
 report('採譜に必要なデータを読み込み中…');
 try{front=await loadHCQT(new URL('model',root).href);}catch(error){await session.release().catch(()=>{});throw new Error('採譜データを読み込めませんでした。通信状態を確認してください。',{cause:error})}
 return {ort,front,session};
}
export async function prepare(report=()=>{},download=()=>{},preferRanges=false){
 if(!loaded)loaded=setup(report,download,preferRanges).catch(e=>{loaded=null;throw e});
 return loaded;
}
export async function transcribe(samples,progress=()=>{},report=()=>{},download=()=>{}){
 if(!(samples instanceof Float32Array)||!samples.length)throw Error('音声データが空です。');
 const {ort,front,session}=await prepare(report,download);
 report('音の解析を開始します…',{step:'buffers'});
 const n=samples.length,T=Math.ceil(n/(SR*.02));
 const maps=new Float32Array(6*T*KEYS),weights=new Float32Array(FW/2);
 const audioWindow=new Float32Array(W);
 // Every frame receives two Hann weights, repeated every half-window.
 const count=Math.ceil((n+PAD)/STEP);
 const dims=[1,front.meta.n_channels,Math.floor(W/HOP),front.meta.n_bins];
 let featureScratch;
 const hann=Float32Array.from({length:FW},(_,i)=>.5-.5*Math.cos(2*Math.PI*(i+1)/(FW+1)));
 for(let f=0;f<weights.length;f++)weights[f]=hann[f]+hann[f+weights.length];
 for(let i=0;i<count;i++){
  const step={done:i,total:count};
  report('音声の特徴を計算中…',{step:'features',...step});
  featureScratch??=new Float32Array(dims[1]*dims[2]*dims[3]);
  const start=i*STEP,features=front.hcqt.compute(fillAudioWindow(audioWindow,samples,start,PAD),featureScratch);
  const globalStart=Math.round(start/(SR*.02))-PAD/SR/.02;
  const a=Math.max(0,globalStart),b=Math.min(T,globalStart+FW);
  if(b<=a)continue;
  report('AIで音符を推定中…',{step:'predict',...step});
  const input=new ort.Tensor('float32',features,dims);
  let output;
  try{output=await session.run({hcqt:input});}catch(error){throw new Error('AIによる音の解析中に失敗しました。端末の空きメモリや通信状態を確認してください。',{cause:error})}
  finally{input.dispose()}
  try{
   report('推定結果を読み取り中…',{step:'collect',...step});
   const values=output.logits.data;
  for(let f=a;f<b;f++){
   const index=f-globalStart,weight=hann[index];
   for(let j=0;j<6;j++){
    const src=(j*FW+index)*KEYS,dst=(j*T+f)*KEYS;
    for(let k=0;k<KEYS;k++)maps[dst+k]+=weight/(1+Math.exp(-values[src+k]));
   }

  }
  }finally{for(const tensor of Object.values(output))tensor.dispose()}
  progress((i+1)/count);await new Promise(resolve=>setTimeout(resolve,0));
 }
 report('採譜した音をまとめています…',{step:'assemble',done:count,total:count});
 featureScratch=null;
 for(let f=0;f<T;f++)for(let j=0;j<6;j++)for(let k=0;k<KEYS;k++)maps[(j*T+f)*KEYS+k]/=weights[f%weights.length];
 const decoded={};HEADS.forEach((key,j)=>decoded[key]=maps.subarray(j*T*KEYS,(j+1)*T*KEYS));
 return measureStrength(notesFromMaps(decoded,T,front.meta.hop_out,front.meta.thresholds).map(n=>({pitch:n.pitch,start:Math.max(0,n.onset),duration:n.offset-n.onset,velocity:n.conf})),samples,SR);
}
