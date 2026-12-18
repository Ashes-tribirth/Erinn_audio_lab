import assert from 'node:assert/strict';
import {splitScore,parseMML} from '../arrange.js';
import {scaleVolume} from '../dynamics.js';
const score=['T120V12L16O4'+'C+V8D&DE-V12F'.repeat(300),'T120V10O2'+'C1'.repeat(94),''].map((mml,index)=>({index,mml}));
const pages=splitScore(score,120);
assert(pages.length>1);
for(const [i,p] of pages.entries()){
 assert.equal(p.start,i?pages[i-1].end:0);
 for(const v of p.voices){
  for(let volume=0;volume<=15;volume++)assert(scaleVolume(v.reference,volume).length<=2400);
  if(v.mml)assert.equal(Math.round(parseMML(v.mml+'O4C').at(-1).start*96),p.end-p.start);
  const expected=parseMML(score[v.index].mml).map(n=>[n.pitch,n.velocity,Math.max(p.start,Math.round(n.start*96)),Math.min(p.end,Math.round((n.start+n.duration)*96))]).filter(a=>a[2]<a[3]);
  assert.deepEqual(parseMML(v.mml).map(n=>[n.pitch,n.velocity,p.start+Math.round(n.start*96),p.start+Math.round((n.start+n.duration)*96)]),expected);
 }
}
assert(pages.slice(0,-1).every(p=>p.cuts===0));
assert.equal(splitScore([{mml:'T120V12O4'+'C'.repeat(2391)}],120).length,1);
assert(splitScore([{mml:'T120V12O4'+'C'.repeat(2392)}],120).length>1);
console.log('PASS synchronized pages, pitches, timing, ties, volume and 2400/2401 boundary');
