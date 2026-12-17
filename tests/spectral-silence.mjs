import assert from 'node:assert/strict';
import {analyzeSamples} from '../engine.js';

const rate=22050;
async function analyze(intervals, floor=0) {
  const pcm=new Float32Array(rate).fill(floor);
  for(const [start,end] of intervals) {
    for(let i=Math.round(start*rate);i<Math.round(end*rate);i++) {
      pcm[i]=.4*Math.sin(2*Math.PI*440*i/rate);
    }
  }
  return analyzeSamples(pcm,.5,()=>{},'spectral');
}
for(const intervals of [[[.2,.8]], [[.1,.34],[.66,.9]], [[0,1]]]) {
  const notes=await analyze(intervals);
  assert.equal(notes.length,intervals.length);
  notes.forEach(({pitch,start,duration},i)=>{
    assert.equal(pitch,69);
    assert.ok(Math.abs(start-intervals[i][0])<=1/rate);
    assert.ok(Math.abs(start+duration-intervals[i][1])<=1/rate);
  });
}
assert.deepEqual(await analyze([]),[]);
const [quiet]=await analyze([[.2,.8]],1e-8);
assert.ok(quiet.start<.2 && quiet.start+quiet.duration>.8);
console.log('Spectral silence boundaries passed');
