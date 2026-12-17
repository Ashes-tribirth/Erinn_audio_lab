import assert from 'node:assert/strict';
import {arrangeScore,rebalanceScore,parseMML} from '../arrange.js';
const sequence=[72,74,76,79,77,76,74,72,71,74,77,79,76,74,72,72];
const notes=Array.from({length:400},(_,i)=>({pitch:sequence[i%sequence.length],start:.25+.5*i,duration:.39,velocity:.8}));
const before=arrangeScore(notes,120,120,3);assert.ok(before[0].mml.length>2400);
const grouped=rebalanceScore(before,120,3,['リュート','リュート','リュート']);assert.ok(grouped.moved>0);assert.ok(grouped.voices.slice(0,3).every(v=>v.mml.length<=2400),grouped.voices.map(v=>v.mml.length));
const events=parts=>parts.flatMap(v=>parseMML(v.mml)).sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
const a=events(before),b=events(grouped.voices);assert.equal(a.length,b.length);
for(let i=0;i<a.length;i++){assert.equal(a[i].pitch,b[i].pitch);assert.ok(Math.abs(a[i].start-b[i].start)<1e-7);assert.ok(Math.abs(a[i].duration-b[i].duration)<1e-7);assert.equal(a[i].velocity,b[i].velocity)}
const incompatible=rebalanceScore(before,120,3,['リュート','フルート','ピアノ']);assert.equal(incompatible.moved,0);assert.deepEqual(incompatible.voices.map(v=>v.mml),before.map(v=>v.mml));
const emptyVolume=rebalanceScore(before,120,3,['リュート','リュート','リュート'],2400,[12,5,5]);assert.equal(emptyVolume.moved,0);
const altered=before.map((v,i)=>i===1?{...v,mml:'T120V5R1'}:v);const vol=rebalanceScore(altered,120,2,['リュート','リュート']);assert.equal(vol.moved,0);
console.log('PASS lossless regroup, 2400 limit, identical instruments and volumes, pitch/timing preservation');

// Only the last note fits the destination without another octave change.
const edge = [
  {mml:'T120V12O4'+'C'.repeat(2390)+'O7D'},
  {mml:'T120V12RO7'+'C'.repeat(2389)+'R'}
];
assert.deepEqual(edge.map(v=>v.mml.length),[2402,2400]);
const fit = rebalanceScore(edge,120,2,['リュート','リュート']);
assert.equal(fit.moved,1);
assert.equal(fit.overLimit,false);
assert.deepEqual(fit.voices.slice(0,2).map(v=>v.mml.length),[2400,2400]);
assert.deepEqual(events(fit.voices.slice(0,2)),events(edge));
console.log('PASS fitting the last eligible note into a trailing rest');
