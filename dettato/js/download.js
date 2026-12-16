// Fetch without sending the user's music; reuse one buffer when size is known.
export async function downloadModel(url,report=()=>{},fetcher=fetch,expectedBytes=null,idleTimeoutMs=45000){
 const response=await fetcher(url);
 if(!response.ok)throw Error(`HTTP ${response.status}`);
 const header=Number(response.headers.get('content-length'));
 const encoding=response.headers.get('content-encoding');
 const total=(!encoding||encoding==='identity')&&Number.isSafeInteger(header)&&header>0?header:
   Number.isSafeInteger(expectedBytes)&&expectedBytes>0?expectedBytes:null;
 report(0,total);
 if(!response.body?.getReader){const data=new Uint8Array(await response.arrayBuffer());report(data.length,total);return data;}
 const reader=response.body.getReader(),buffer=total?new Uint8Array(total):null,chunks=[];
 let loaded=0;
 try{
  while(true){
   let timer;
   const timedOut=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('モデルの受信が長時間止まっています。通信状態を確認して再試行してください。')),idleTimeoutMs)});
   let item;
   try{item=await Promise.race([reader.read(),timedOut])}catch(error){reader.cancel().catch(()=>{});throw error}finally{clearTimeout(timer)}
   const {done,value}=item;if(done)break;if(!value)continue;
   if(buffer){if(loaded+value.length>buffer.length)throw Error('モデルのサイズが一致しません。');buffer.set(value,loaded)}else chunks.push(value);
   loaded+=value.length;report(loaded,total);
  }
 }finally{reader.releaseLock()}
 if(buffer){if(loaded!==total)throw Error('モデルのダウンロードが途中で終わりました。');return buffer;}
 const result=new Uint8Array(loaded);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length}return result;
}
