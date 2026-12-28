export function regroupInWorker(data){
 return new Promise((resolve,reject)=>{
  let worker,timer;
  const finish=(error,result)=>{clearTimeout(timer);if(worker)worker.terminate();error?reject(error):resolve(result)};
  try{
   worker=new Worker('./rebalance-worker.js?v=20261228-lead-lock1');
   worker.onmessage=event=>event.data.error?finish(Error(event.data.error)):finish(null,event.data.result);
   worker.onerror=()=>finish(Error('worker unavailable'));
   timer=setTimeout(()=>finish(Error('worker timed out')),30000);
   worker.postMessage(data);
  }catch(error){finish(error)}
 });
}
