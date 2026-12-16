import assert from 'node:assert/strict';
import {fillAudioWindow} from '../dettato/js/windows.js';
for(const n of [1,128,128000,130000,500000]){
 const W=128000,PAD=64000,samples=Float32Array.from({length:n},(_,i)=>Math.sin(i/97));
 const old=new Float32Array(PAD+n+PAD+W);old.set(samples,PAD);
 for(let start=0;start<=n+PAD;start+=W/2){
  const got=fillAudioWindow(new Float32Array(W),samples,start,PAD);
  assert.deepEqual(got,old.subarray(start,start+W));
 }
}
console.log('PASS padded inference windows preserve all samples');
