import {prepare,transcribe} from './engine.js?v=20261216-reliable1';
self.onmessage=async event=>{
 try{
  const stage=value=>self.postMessage({stage:value}),download=(loaded,total)=>self.postMessage({download:{loaded,total}});
  if(event.data?.type==='prepare'){await prepare(stage,download);self.postMessage({ready:true});return;}
  const data=event.data?.type==='transcribe'?event.data.samples:event.data;
  const notes=await transcribe(new Float32Array(data),value=>self.postMessage({progress:value}),stage,download);
  self.postMessage({notes});
 }catch(error){self.postMessage({error:error.message||'採譜に失敗しました。',detail:String(error.cause?.message||'').slice(0,200)})}
};
