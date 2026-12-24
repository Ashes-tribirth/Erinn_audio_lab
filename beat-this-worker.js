// Both networks operate on the device. Only same-origin static assets are read.
export function beatTempo(logits){
 // 50 frames/s. Suppress secondary peaks, then estimate beats per minute
 // from elapsed time across consistent intervals rather than rounded bins.
 const beats=[];
 for(let i=1;i<logits.length-1;i++){
  if(!(logits[i]>0 && logits[i]>logits[i-1] && logits[i]>=logits[i+1]))continue;
  if(beats.length&&i-beats.at(-1)<11){
   if(logits[i]>logits[beats.at(-1)])beats[beats.length-1]=i;
  }else beats.push(i);
 }
 if(beats.length<5)return null;
 const gaps=beats.slice(1).map((t,i)=>t-beats[i]).sort((a,b)=>a-b);
 const median=gaps[Math.floor(gaps.length/2)];
 const kept=gaps.filter(g=>Math.abs(g-median)<=Math.max(2,median*.15));
 if(kept.length<4||kept.length<gaps.length*.6)return null;
 const bpm=Math.round(3000*kept.length/kept.reduce((a,b)=>a+b,0));
 return bpm>=32&&bpm<=255?bpm:null;
}
async function infer(samples){
 const ort=await import('./dettato/vendor/ort-1.23/ort.wasm.min.mjs');
 ort.env.wasm.wasmPaths=new URL('./dettato/vendor/ort-1.23/',import.meta.url).href;
 ort.env.wasm.numThreads=1;
 async function run(name,data,dims,output){
  const response=await fetch(new URL('./beat-this/'+name+'.onnx',import.meta.url));
  if(!response.ok)throw Error('Beat This unavailable: '+response.status);
  const session=await ort.InferenceSession.create(await response.arrayBuffer(),{executionProviders:['wasm']});
  try{
   const rank=session.inputMetadata[0].shape.length;
   while(dims.length<rank)dims.unshift(1);
   const tensor=new ort.Tensor('float32',data,dims);
   const result=await session.run({[session.inputNames[0]]:tensor});
   const key=session.outputNames.find(k=>output.test(k))??session.outputNames[0];
   return result[key].data.slice();
  }finally{await session.release()}
 }
 const mel=await run('logmel',samples,[samples.length],/mel/i);
 const frames=mel.length/128;
 if(!Number.isInteger(frames)||frames>1500||frames<100)return null;
 const beats=await run('beat_this_small0',mel,[frames,128],/^(beat|beats)(_|$)/i);
 return beats.length===frames?beatTempo(beats):null;
}
if(typeof self!=='undefined'&&typeof document==='undefined')self.onmessage=async({data})=>{
 try{self.postMessage(await infer(data))}
 catch(e){console.warn('Beat This: '+e.message); self.postMessage(null)}
};
