import {spectrum} from './backing.js';

const lost=()=>Error('和声解析から音源を回収できませんでした。同じ音源で「変換する」をもう一度押してください。');

export async function runSpectrum(mono,rate){
 const length=mono.length;
 const local=input=>({mono:input,rows:spectrum(input,rate)});
 if(!length)return local(mono);
 const reply=await new Promise((resolve,reject)=>{
  let worker,timer,sent=false,done=false;
  function finish(value){
   if(done)return;
   done=true;
   clearTimeout(timer);
   if(worker){
    worker.onmessage=worker.onerror=worker.onmessageerror=null;
    worker.terminate();
   }
   if(value)resolve(value);
   else if(!sent && mono.length===length)resolve({type:'exception',mono});
   else reject(lost());
  }
  const fail=()=>finish(null);
  try{
   worker=new Worker(new URL('./spectrum-worker.js',location.href),{type:'module'});
   timer=setTimeout(fail,10000);
   worker.onerror=event=>{event.preventDefault();fail()};
   worker.onmessageerror=fail;
   worker.onmessage=({data})=>{
    if(done)return;
    if(!sent){
     if(data?.type!=='ready')return fail();
     clearTimeout(timer);
     try{
      worker.postMessage({mono,rate},[mono.buffer]);
      sent=true;
      timer=setTimeout(fail,60000);
     }catch{fail()}
     return;
    }
    const valid=(x,n)=>x instanceof Float32Array && x.length===n &&
     x.buffer instanceof ArrayBuffer && x.buffer.byteLength===n*4;
    if(!valid(data?.mono,length))return fail();
    if(data.type==='exception')return finish(data);
    if(data.type!=='result'||!Array.isArray(data.rows)||
       data.rows.length!==Math.ceil(length*10/rate))return fail();
    for(const row of data.rows)if(!valid(row,49))return fail();
    finish(data);
   };
  }catch{fail()}
 });
 return reply.type==='exception'?local(reply.mono):reply;
}
