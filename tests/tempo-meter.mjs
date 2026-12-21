import assert from 'node:assert/strict';
import {meterRanking} from '../tempo-meter.js';
import {losslessReencodeTempo} from '../tempo-correction.js';
for(const fast of [162,164])for(const kind of ['alternating','flat','changes']){
const power=new Float64Array(1800),notes=Array.from({length:32},(_,i)=>{const start=.4+i*60/fast,k=Math.round(start*100);const a=kind==='alternating'&&i%2?.1:kind==='changes'&&(i%2)!==((i>>3)%2)?.1:.5;power.fill(a*a,k,k+12);return{start,onsetConfirmed:true};});
const ranking=meterRanking(notes,power,fast);assert.equal(ranking[0].bpm,kind==='alternating'?fast/2:fast);
if(fast===162&&kind==='flat'){const ranked=meterRanking(notes,power,81);assert.equal(ranked[0].bpm,81);assert.deepEqual(ranked.find(r=>r.bpm===162).phaseCoverage,[16,16]);assert.match(ranked.find(r=>r.bpm===162).status,/dense-interleaved/);}
}
assert.equal(losslessReencodeTempo([{index:0,mml:'T162V12O5C16V8D8R4'}],81,1)?.bpm,81);
assert.equal(losslessReencodeTempo([{index:0,mml:'T162V12O5C64'}],81,1),null);
console.log('PASS evidence ranking, reciprocal abstention, invariant-safe re-encoding and unrepresentable refusal');

for(const fast of [144,162,176])for(const mode of ['half','inverted','fast','flat','drums']){
 const t=60/(fast+.38),power=new Float32Array(Math.ceil(160*t*100)),notes=[];
 for(let k=0;k<160;k++){
  const start=.08+k*t, i=Math.round(start*100);
  const strong=k%2===(mode==='inverted'?1:0);
  const amp=strong||mode==='flat'?.45:.24;
  power.fill(amp*amp,i,i+9);
  power.fill(.01,i+Math.round(t*50),i+Math.round(t*50)+4);
  notes.push({start,pitch:66,duration:.15},{start:start+t/2,pitch:69,duration:.1});
  if(mode==='fast'||(mode!=='drums'&&strong))notes.push({start,pitch:40,duration:t*.8});
 }
 const row=meterRanking(notes,power,fast)[0];
 assert.equal(row.bpm,['half','inverted'].includes(mode)?fast/2:fast,fast+' '+mode);
}
console.log('PASS drifting pulse, phase inversion, fast bass, flat and drums-only controls');
