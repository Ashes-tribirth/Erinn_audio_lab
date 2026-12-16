import assert from 'node:assert/strict';
import {downloadModel} from '../dettato/js/download.js';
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
await assert.rejects(downloadModel('/model',()=>{},async()=>new Response('',{status:404})),/HTTP 404/);
await assert.rejects(downloadModel('/model',()=>{},async()=>response([[1]],{'content-length':'2'})),/途中/);
let cancelled=false;
const stalled=new Response(new ReadableStream({cancel(){cancelled=true}}));
await assert.rejects(downloadModel('/model',()=>{},async()=>stalled,null,10),/長時間止まっています/);
assert.equal(cancelled,true);
assert.equal(remainingText(25,100,20),'残り約1分');
assert.equal(remainingText(50,100,10),'残り約10秒');
assert.equal(remainingText(0,100,3),'残り時間を計算中');
console.log('PASS model progress, unknown size, failed downloads and time estimates');
