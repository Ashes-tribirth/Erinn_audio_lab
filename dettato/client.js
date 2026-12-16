// Prepare the model before decoding the song to reduce peak memory use.
export function createDettatoClient(update,WorkerClass=Worker){
 const worker=new WorkerClass('./dettato/js/worker.js?v=20261216-reliable1',{type:'module'});
 let pending=null,closed=false;
 const settle=(error,value)=>{if(!pending)return;const current=pending;pending=null;error?current.reject(error):current.resolve(value)};
 worker.onmessage=event=>{const r=event.data;
  if(r.error)settle(Error(r.error+(r.detail?' 詳細: '+r.detail:'')));
  else if(r.ready)settle(null,true);
  else if(r.notes)settle(null,r.notes);
  else update(r);
 };
 worker.onerror=event=>settle(Error('精密採譜を開始・継続できませんでした。'+(event.message||'')));
 worker.onmessageerror=()=>settle(Error('精密採譜の結果を受け取れませんでした。'));
 function request(message,transfer=[]){
  if(closed||pending)return Promise.reject(Error('精密採譜の状態を確認できませんでした。'));
  return new Promise((resolve,reject)=>{pending={resolve,reject};try{worker.postMessage(message,transfer)}catch(error){settle(error)}});
 }
 return {prepare:()=>request({type:'prepare'}),transcribe:samples=>request({type:'transcribe',samples:samples.buffer},[samples.buffer]),close(){closed=true;worker.terminate();settle(Error('精密採譜を中止しました。'))}};
}
