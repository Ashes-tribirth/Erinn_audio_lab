import {transcribe} from './engine.js?v=20261216-progress1';
self.onmessage=async event=>{
 try{
  const notes=await transcribe(new Float32Array(event.data),value=>self.postMessage({progress:value}),stage=>self.postMessage({stage}),(loaded,total)=>self.postMessage({download:{loaded,total}}));
  self.postMessage({notes});
 }catch(error){self.postMessage({error:error.message||'採譜に失敗しました。',detail:String(error.cause?.message||'').slice(0,200)})}
};
