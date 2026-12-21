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
