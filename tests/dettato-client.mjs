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
