import {transcribe} from './engine.js?v=20261216-fast1';
self.onmessage=async event=>{
 try{
  const notes=await transcribe(new Float32Array(event.data),value=>self.postMessage({progress:value}));
  self.postMessage({notes});
 }catch(error){self.postMessage({error:error.message||'採譜に失敗しました。'})}
};
