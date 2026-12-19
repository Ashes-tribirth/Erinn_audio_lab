// Prepare the model before decoding the song to reduce peak memory use.
export function createDettatoClient(update,WorkerClass=Worker){
 const worker=new WorkerClass('./dettato/js/worker.js?v=20261219-ios-ranges1',{type:'module'});
 let pending=null,closed=false,timer;
 function settle(error,value){
  if(!pending)return;
  clearTimeout(timer);
  const current=pending;
  pending=null;
  if(error)current.reject(error);
  else current.resolve(value);
 }
 function stop(error){
  if(closed)return;
  closed=true;
  worker.terminate();
  settle(error);
 }
 // The fetch timeout in the worker cannot detect a stalled module import,
 // WASM initialization or inference. Count silence, not total song length.
 function watch(){
  clearTimeout(timer);
  timer=setTimeout(()=>stop(Error('精密採譜から2分間応答がありません。再試行するか「標準AIで採譜し直す」を選んでください。')),120000);
 }
 worker.onmessage=event=>{
  if(!pending)return;
  const r=event.data;
  if(r.error)stop(Error(r.error+(r.detail?' 詳細: '+r.detail:'')));
  else if(r.ready)settle(null,true);
  else if(r.notes)settle(null,r.notes);
  else {watch();update(r)}
 };
 worker.onerror=event=>stop(Error('精密採譜を開始・継続できませんでした。'+(event.message||'')));
 worker.onmessageerror=()=>stop(Error('精密採譜の結果を受け取れませんでした。'));
 function request(message,transfer=[]){
  if(closed||pending)return Promise.reject(Error('精密採譜の状態を確認できませんでした。'));
  return new Promise((resolve,reject)=>{
   pending={resolve,reject};
   watch();
   try{worker.postMessage(message,transfer)}catch(error){stop(error)}
  });
 }
 return {
  prepare:(preferRanges=false)=>request({type:'prepare',preferRanges}),
  transcribe:samples=>request({type:'transcribe',samples:samples.buffer},[samples.buffer]),
  close:()=>stop(Error('精密採譜を中止しました。'))
 };
}
