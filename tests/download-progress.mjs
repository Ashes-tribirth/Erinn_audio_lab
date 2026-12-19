import assert from 'node:assert/strict';
import {downloadModel,downloadModelInRanges} from '../dettato/js/download.js';
import {remainingText} from '../progress-time.js';
function response(chunks,headers={}){
 const stream=new ReadableStream({start(c){for(const chunk of chunks)c.enqueue(Uint8Array.from(chunk));c.close()}});
 return new Response(stream,{status:200,headers});
}
const updates=[];
const result=await downloadModel('/model',(a,b)=>updates.push([a,b]),async()=>response([[1,2],[3,4]],{'content-length':'4'}));
assert.deepEqual([...result],[1,2,3,4]);assert.deepEqual(updates,[[0,4],[2,4],[4,4]]);
const unknown=[];
assert.deepEqual([...(await downloadModel('/model',(a,b)=>unknown.push([a,b]),async()=>response([[5],[6,7]])))],[5,6,7]);
assert.equal(unknown[1][1],null);
const known=[];
assert.deepEqual([...(await downloadModel('/model',(a,b)=>known.push([a,b]),async()=>response([[5],[6,7]]),3))],[5,6,7]);
assert.deepEqual(known,[[0,3],[1,3],[3,3]]);
const compressed=[];
assert.deepEqual([...(await downloadModel('/model',(a,b)=>compressed.push([a,b]),async()=>response([[8,9]],{'content-length':'1','content-encoding':'gzip'})))],[8,9]);
assert.equal(compressed[1][1],null);
for(const streamed of [true,false]){
 const read=(data,headers,expected)=>downloadModel('/model',()=>{},async()=>streamed?
  response([data],headers):{ok:true,headers:new Headers(headers),arrayBuffer:async()=>Uint8Array.from(data).buffer},expected);
 await assert.rejects(read([1],{'content-length':'1'},2),/サイズ/);
 await assert.rejects(read([1,2],{},1),/サイズ/);
 await assert.rejects(read([1],{},2),/途中/);
 await assert.rejects(read([],{}),/途中/);
 const gzip={'content-length':'1','content-encoding':'gzip'};
 assert.deepEqual([...await read([1,2],gzip,2)],[1,2]);
 await assert.rejects(read([1],gzip,2),/途中/);
}
await assert.rejects(downloadModel('/model',()=>{},async()=>new Response('',{status:404})),/HTTP 404/);
await assert.rejects(downloadModel('/model',()=>{},async()=>response([[1]],{'content-length':'2'})),/途中/);
let headerAborted=false;
await assert.rejects(downloadModel('/model',()=>{},async(_url,{signal})=>new Promise(()=>{signal.addEventListener('abort',()=>{headerAborted=true})}),null,10),/長時間止まっています/);
assert.equal(headerAborted,true);
await assert.rejects(downloadModel('/model',()=>{},async()=>({ok:true,headers:new Headers(),arrayBuffer:()=>new Promise(()=>{})}),null,10),/長時間止まっています/);
let cancelled=false;
const stalled=new Response(new ReadableStream({cancel(){cancelled=true}}));
await assert.rejects(downloadModel('/model',()=>{},async()=>stalled,null,10),/長時間止まっています/);
assert.equal(cancelled,true);
assert.equal(remainingText(25,100,20),'残り約1分');
assert.equal(remainingText(50,100,10),'残り約10秒');
assert.equal(remainingText(0,100,3),'残り時間を計算中');
console.log('PASS model progress, unknown size, failed downloads and time estimates');
const commands=[], updatesRange=[];
const payload=Uint8Array.from({length:9},(_,i)=>i+1);
const rangeResponse=(start,end,options={})=>{
 const raw=payload.slice(start,end+1);
 return new Response(options.body??raw,{status:206,headers:{'content-range':`bytes ${start}-${end}/9`,'content-length':String(raw.length),etag:'"model-v1"',...options.headers}});
};
const received=await downloadModelInRanges('/model',(a,b)=>updatesRange.push([a,b]),async(_url,{headers})=>{
 const [,first,last]=/^bytes=(\d+)-(\d+)$/.exec(headers.Range);commands.push(headers.Range);
 return rangeResponse(Number(first),Number(last));
},payload.length,4);
assert.deepEqual(received,payload);
assert.deepEqual(commands,['bytes=0-3','bytes=4-7','bytes=8-8']);
assert.deepEqual(updatesRange,[[0,9],[4,9],[8,9],[9,9]]);
let cancelledFirst=false;
const ignoresRange=await downloadModelInRanges('/model',()=>{},async()=>new Response(new ReadableStream({cancel(){cancelledFirst=true}})),9,4);
assert.equal(ignoresRange,null);assert.equal(cancelledFirst,true);
await assert.rejects(downloadModelInRanges('/model',()=>{},async()=>rangeResponse(1,4),9,4),/一致/);
await assert.rejects(downloadModelInRanges('/model',()=>{},async()=>rangeResponse(0,3,{body:new Uint8Array(2)}),9,4),/途中/);
let rangesRead=0;
await assert.rejects(downloadModelInRanges('/model',()=>{},async()=>{
 if(rangesRead++===0)return rangeResponse(0,3);
 return rangeResponse(4,7,{headers:{etag:'"model-v2"'}});
},9,4),/受信中に変わり/);
let ranAbort=false;
await assert.rejects(downloadModelInRanges('/model',()=>{},async(_url,{signal})=>new Promise(()=>{signal.addEventListener('abort',()=>{ranAbort=true;});}),9,4,10),/長時間止ま/);
assert.equal(ranAbort,true);
console.log('PASS bounded model transfer order and identity, truncation/restart/timeout, and hosts without ranges');
