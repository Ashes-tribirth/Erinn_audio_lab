import assert from 'node:assert/strict';
import {harmony6} from '../harmony6.js';

// Unit fixtures represent energy peaks, not generated audio.
const row=pitches=>Float32Array.from({length:49},(_,i)=>Number(pitches.includes(28+i)));
const support=[36,48,52,55,60,64,67];
const full=row(support),nc=row([]),single=row([60]);
const fill=(r,n)=>Array(n).fill(r);
for(const r of [nc,single,row([36,48,60,72]),row([36,43,55,60])]){
 assert.ok(harmony6(fill(r,40),120).every(v=>!v.length));
}
const lines=harmony6(fill(full,40),120);
assert.equal(lines.length,5);
assert.deepEqual(lines[4].map(n=>n.start),[0,1,2,3]);
for(const line of lines.slice(0,4)){
 assert.deepEqual(line.map(n=>n.start),[0,2]);
 assert.ok(line.every(n=>n.duration===2&&support.includes(n.pitch)));
}
assert.equal(new Set(lines.map(v=>v[0].pitch)).size,5);
const gap=harmony6([...fill(full,15),...fill(nc,10),...fill(full,15)],120);
for(const line of gap){
 assert.ok(line.length>0);
 assert.ok(line.every(n=>n.start+n.duration<=1.5||n.start>=2.5));
}
const occupied=lines[0][0].pitch;
const gated=harmony6(fill(full,40),120,[{pitch:occupied,start:0,duration:4}]);
assert.ok(gated.flat().every(n=>n.pitch!==occupied));
const mixed=Array.from({length:600},(_,i)=>[full,row([38,50,53,57,62,65,69]),nc][Math.floor(i/10)%3]);
for(const bpm of [81,115,130,200]){
 const beat=60/bpm,bars=new Map();
 for(const n of harmony6(mixed,bpm)[4]){
  const bar=Math.floor(n.start/(4*beat)+1e-8);
  bars.set(bar,(bars.get(bar)||0)+1);
  assert.ok(bars.get(bar)<=2);
  assert.ok(n.duration>0&&n.start+n.duration<=60.001);
 }
}
const other=row([38,50,53,57,62,65,69]);
const change=harmony6([...fill(full,5),...fill(other,5)],120);
assert.equal(change[4].length,1);
assert.ok(change.slice(0,4).some(l=>l.some(n=>n.start===.5&&other[n.pitch-28])));
assert.ok(change.flat().filter(n=>n.start===0).every(n=>n.duration===.5));
const lowLead=harmony6(fill(full,40),120,[{pitch:56,start:0,duration:4}]);
assert.ok(lowLead.flat().every(n=>n.pitch<56));
