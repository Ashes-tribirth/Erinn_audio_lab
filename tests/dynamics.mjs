import assert from 'node:assert/strict';
import {arrangeScore,parseMML,rebalanceScore} from '../arrange.js';
import {scaleVolume} from '../dynamics.js';
import {measureStrength} from '../dettato/js/strength.js';
import {readDraft,saveDraft} from '../draft.js';
const notes=[.2,.95,.35,.8].map((velocity,i)=>({velocity,pitch:60+i*2,start:i*2,duration:1.875}));
const generate=(ns,on)=>arrangeScore(ns,120,120,3,'normal',0,on);
const score=generate(notes,true);
const m=score[0].mml;
const geometry=m=>parseMML(m).map(({pitch,start,duration})=>[pitch,start,duration]);
assert.deepEqual(geometry(m),geometry(generate(notes,false)[0].mml));
const levels=m=>parseMML(m).map(n=>Math.round(n.velocity*15));
console.log('Dynamics:',m,levels(m));
assert(levels(m)[0]<levels(m)[1] && levels(m)[2]<levels(m)[3]);
assert(levels(scaleVolume(m,0)).every(x=>x===0));
// Integrated lead references can reach V15. Only overflowing levels may change.
for(let level=0;level<=15;level++){
 const ref=m.replace(/V\d+/g,'V'+level);
 for(let volume=0;volume<=15;volume++){
  const previous=level&&volume?Math.max(1,Math.round(level*volume/12)):0;
  const scaled=scaleVolume(ref,volume);
  assert.equal(scaled,ref.replace(/V\d+/g,'V'+Math.min(15,previous)));
  assert.deepEqual(geometry(scaled),geometry(ref));
  if(volume===12)assert.equal(scaled,ref);
 }
}
const sampleRate=16000;
const wave=Float32Array.from({length:sampleRate},(_,i)=>(i<8000?.1:.7)*Math.sin(2*Math.PI*440*i/sampleRate));
const measured=measureStrength([0,.5].map(start=>({start,pitch:69,duration:.5,velocity:.9})),wave,sampleRate);
assert(measured[1].strength>6*measured[0].strength);
assert.deepEqual(levels(generate(measured,true)[0].mml),[8,12]);
globalThis.localStorage={setItem(k,v){this[k]=v},getItem(k){return this[k]}};
const voices=score.map(v=>({...v,reference:v.mml,mml:scaleVolume(v.mml,0)}));
assert(saveDraft({voices,parts:3,bpm:120,instruments:Array(6).fill('ピアノ'),volumes:Array(6).fill(0)}));
assert.equal(readDraft().voices[0].reference,m);
const regroup=rebalanceScore(voices,120,3,Array(3).fill('ピアノ'),voices[0].mml.length-1,[0,0,0]);
assert(regroup.moved);
const restored=regroup.voices.flatMap(v=>parseMML(v.reference)).sort((a,b)=>a.start-b.start);
assert.deepEqual(restored,parseMML(m));
const long=Array.from({length:1500},(_,i)=>({...notes[i%4],start:i*.5,duration:.5}));
assert(generate(long,true)[0].mml.length<=2400);
const chord=generate([{pitch:72,start:0,duration:1,velocity:.95},{pitch:48,start:0,duration:1,velocity:.1}],true);
assert(levels(chord[0].mml)[0]>levels(chord[1].mml)[0]);
