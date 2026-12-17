import assert from 'node:assert/strict';
import {createDettatoClient} from '../dettato/client.js';
class FakeWorker{
 constructor(){FakeWorker.instance=this;this.messages=[]}
 postMessage(message){this.messages.push(message);if(message.type==='prepare')queueMicrotask(()=>{this.onmessage({data:{stage:'preparing'}});this.onmessage({data:{ready:true}})});else queueMicrotask(()=>this.onmessage({data:{notes:[{pitch:60}]}}))}
 terminate(){this.terminated=true}
}
const seen=[],client=createDettatoClient(value=>seen.push(value),FakeWorker);
await client.prepare();assert.deepEqual(seen,[{stage:'preparing'}]);
assert.deepEqual(await client.transcribe(new Float32Array([1,2])),[{pitch:60}]);
assert.deepEqual(FakeWorker.instance.messages.map(x=>x.type),['prepare','transcribe']);
client.close();assert(FakeWorker.instance.terminated);
class FailWorker extends FakeWorker{postMessage(){queueMicrotask(()=>this.onmessage({data:{error:'準備エラー',detail:'HTTP 404'}}))}}
const failing=createDettatoClient(()=>{},FailWorker);await assert.rejects(failing.prepare(),/準備エラー.*HTTP 404/);failing.close();
console.log('PASS prepare-before-audio, worker result and failure');

import {mock} from 'node:test';
class SilentWorker extends FakeWorker{postMessage(){}}
mock.timers.enable({apis:['setTimeout']});
try{
 const idle=createDettatoClient(()=>{},SilentWorker);
 const failed=assert.rejects(idle.prepare(),/2分間応答/);
 mock.timers.tick(120000);
 await failed;
 assert(FakeWorker.instance.terminated);
 const long=createDettatoClient(()=>{},SilentWorker);
 const prepared=long.prepare();
 const worker=FakeWorker.instance;
 mock.timers.tick(100000);
 worker.onmessage({data:{download:{loaded:1,total:2}}});
 mock.timers.tick(100000);
 worker.onmessage({data:{ready:true}});
 await prepared;
 mock.timers.tick(130000); // Decoding outside the worker has no deadline.
 assert(!worker.terminated);
 const stalled=assert.rejects(long.transcribe(new Float32Array(1)),/2分間応答/);
 mock.timers.tick(120000);
 await stalled;
 assert(worker.terminated);
 const cancel=createDettatoClient(()=>{},SilentWorker);
 const stopped=assert.rejects(cancel.prepare(),/中止/);
 cancel.close();
 await stopped;
}finally{mock.timers.reset()}
console.log('PASS worker inactivity, progress reset, decoding gap and cancellation');
