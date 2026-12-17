// Fetch without sending the user's music; reuse one buffer when size is known.
export async function downloadModel(url,report=()=>{},fetcher=fetch,expectedBytes=null,idleTimeoutMs=45000){
 const controller=new AbortController();
 const message='モデルの受信が長時間止まっています。通信状態を確認して再試行してください。';
 async function wait(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error(message));controller.abort()},idleTimeoutMs)})])}finally{clearTimeout(timer)}}
 const response=await wait(fetcher(url,{signal:controller.signal}));
 if(!response.ok)throw Error(`HTTP ${response.status}`);
 const encoding=response.headers.get('content-encoding')?.trim().toLowerCase();
 // The pinned length describes decoded bytes. A compressed Content-Length does not.
 const raw=encoding&&encoding!=='identity'?null:response.headers.get('content-length');
 const header=raw==null?null:Number(raw);
 const mismatch='モデルのサイズが一致しません。';
 if(header!==null&&(!Number.isSafeInteger(header)||header<=0||
    (expectedBytes!==null&&header!==expectedBytes))){
  controller.abort();
  throw Error(mismatch);
 }
 const total=expectedBytes??header;
 function checkSize(size){
  if(!size||(total!==null&&size<total))throw Error('モデルのダウンロードが途中で終わりました。');
  if(total!==null&&size>total)throw Error(mismatch);
 }
 report(0,total);
 if(!response.body?.getReader){
  const data=new Uint8Array(await wait(response.arrayBuffer()));
  checkSize(data.length);
  report(data.length,total);
  return data;
 }
 const reader=response.body.getReader(),buffer=total?new Uint8Array(total):null,chunks=[];
 let loaded=0;
 try{
  while(true){
   const item=await wait(reader.read());
   const {done,value}=item;if(done)break;if(!value)continue;
   if(buffer){if(loaded+value.length>buffer.length)throw Error(mismatch);buffer.set(value,loaded)}else chunks.push(value);
   loaded+=value.length;report(loaded,total);
  }
 }catch(error){reader.cancel().catch(()=>{});throw error}
 finally{reader.releaseLock()}
 checkSize(loaded);
 if(buffer)return buffer;
 const result=new Uint8Array(loaded);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length}return result;
}
