import assert from 'node:assert/strict';
import {energyBins, estimatePulse} from '../pulse.js';

const a = new Float32Array(22051).fill(.5);
a[22050] = 1;
const bins = energyBins(a, 22050);
assert.equal(bins.length, 101);
assert(bins.subarray(0,100).every(v=>v===.25));
assert.equal(bins[100], 1);
assert.deepEqual([...energyBins(a.subarray(0,221),22050)], [.25]);
assert.equal(energyBins(new Float32Array(),16000).length,0);
assert.throws(()=>energyBins(a,0), RangeError);
assert.equal(estimatePulse(null), null);
assert.equal(estimatePulse(new Float32Array(1000)), null);
assert.equal(estimatePulse(new Float32Array(1000).fill(.1)), null);
assert.equal(estimatePulse(Float32Array.from([1,0,1,0,1,0,1,0])), null);
for (const bpm of [63, 88, 110, 120, 126, 131, 160, 175, 180, 200]) {
  const rate = 16000, samples = new Float32Array(rate*20);
  for (let j=0; j*60/bpm<20; j++){
    const start = Math.round(j*60*rate/bpm);
    samples.fill(1,start,start+rate*.01);
  }
  const estimated=estimatePulse(energyBins(samples,rate));
  assert(Math.abs(estimated-bpm)<=1, bpm+' -> '+estimated);
}
console.log('PASS 10 ms audio energy, silence, transient pulses and double-time cases');
