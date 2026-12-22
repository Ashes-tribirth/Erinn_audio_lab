import assert from 'node:assert/strict';
import {inspectBass,sustainBass} from '../sustain.js';
const rate=22050;
for(const mode of ['held','repeat','phase','gap','high','quiet']){
 const pitch=mode==='high'?69:43;
 const notes=Array.from({length:5},(_,i)=>({start:i*.2,duration:mode==='gap'?.16:.2,pitch}));
 const samples=Float32Array.from({length:rate},(_,i)=>{
  const t=i/rate;
  const a=mode==='quiet'?.00001:Math.exp(-2*(mode==='repeat'?t%.2:t));
  return a*Math.sin(2*Math.PI*440*2**((pitch-69)/12)*t+(mode==='phase'?Math.floor(t*5)*Math.PI:0));
 });
 inspectBass(notes,samples,rate);
 const result=sustainBass(notes);
 assert.equal(result.length,mode==='held'?1:5,mode);
 if(mode==='held'){
  assert.equal(result[0].duration,1);
  assert.equal(sustainBass([notes[0],notes[2]]).length,2);
  assert.equal(notes[0].duration,.2);
 }
}
console.log('PASS sustained bass, reattack, phase reset, rests, high notes, silence');
