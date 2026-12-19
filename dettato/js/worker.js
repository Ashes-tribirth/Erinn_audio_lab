import {prepare,transcribe} from './engine.js?v=20261219-ios-infer1';
self.onmessage=async event=>{
 try{
  let lastProgress=-Infinity;
  const stage=(value,phase)=>self.postMessage(phase?{stage:value,phase}:{stage:value});
  const download=(loaded,total)=>{
   const now=performance.now();
   if(loaded===0||loaded===total||now-lastProgress>=120){lastProgress=now;self.postMessage({download:{loaded,total}});}
  };
  if(event.data?.type==='prepare'){await prepare(stage,download,event.data.preferRanges===true);self.postMessage({ready:true});return;}
  const data=event.data?.type==='transcribe'?event.data.samples:event.data;
  const notes=await transcribe(new Float32Array(data),value=>self.postMessage({progress:value}),stage,download);
  self.postMessage({notes});
 }catch(error){self.postMessage({error:error.message||'採譜に失敗しました。',detail:String(error.cause?.message||'').slice(0,200)})}
};
