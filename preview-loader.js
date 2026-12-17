// A stalled full sound bank must not prevent the compact preview from starting.
export async function loadPreview(full, fallback, timeoutMs=12000){
 let expired=false, timer;
 const controller=new AbortController();
 const fullTask=Promise.resolve().then(()=>full(controller.signal));
 // The full loader may finish after the deadline. Dispose its orphaned synth.
 fullTask.then(value=>{if(expired)try{value.destroy?.()}catch{}},()=>{});
 try{
  const synth=await Promise.race([fullTask,new Promise((_,reject)=>{
   timer=setTimeout(()=>{expired=true;controller.abort();reject(Error('楽器音源の準備がタイムアウトしました。'))},timeoutMs);
  })]);
  return {synth,usingFallback:false};
 }catch(error){
  expired=true;controller.abort();
  const synth=await fallback(error);
  return {synth,usingFallback:true};
 }finally{clearTimeout(timer)}
}
