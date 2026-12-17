import assert from 'node:assert/strict';
import {decodeMono} from '../audio-input.js';

let channels;
globalThis.OfflineAudioContext = class {
 async decodeAudioData() {
  return {numberOfChannels:channels.length, getChannelData:i=>channels[i]};
 }
};

for (const mode of ['transfer','protected','legacy','offset']) {
 for (const count of [1,2]) {
  const left = mode === 'offset' ? new Float32Array([9,1,-1,0.5,9]).subarray(1,4) : new Float32Array([1,-1,0.5]);
  channels = [left, new Float32Array([-1,0,1])].slice(0,count);
  if (mode === 'protected') left.buffer.transfer = () => { throw new TypeError(); };
  if (mode === 'legacy') left.buffer.transfer = undefined;
  const mono = await decodeMono(new ArrayBuffer(1),16000,'test.wav');
  if (mode === 'transfer' && ArrayBuffer.prototype.transfer) assert.equal(left.byteLength,0);
  assert.equal(mono.buffer.byteLength,12);
  const audio = structuredClone(mono,{transfer:[mono.buffer]});
  assert.deepEqual([...audio], count===1 ? [1,-1,0.5] : [0,-0.5,0.75]);
 }
}
console.log('Mono and stereo transfer and fallback paths passed');
