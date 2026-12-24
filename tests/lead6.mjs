import {lead6,prepareLead6} from '../lead6.js';
import assert from 'node:assert/strict';
const note=(pitch,start,duration=.3,velocity=.6)=>({pitch,start,duration,velocity});
const low=Array.from({length:12},(_,i)=>note(36+i%4,.4*i));
assert.deepEqual(lead6(low,120).map(n=>n.pitch),low.map(n=>n.pitch));
const weak=[note(55,0,.22,.04),note(57,.35,.22,.025),note(55,.8,.22,.03)];
assert.equal(lead6(weak,120).length,3);
const seq=Array.from({length:5},(_,i)=>({...note(69,i*.2,.2),onsetConfirmed:true}));
const signal=attack=>Float32Array.from({length:22050},(_,i)=>Math.sin(2*Math.PI*i*440/22050)*(attack?Math.exp(-6*((i%4410)/4410)):1));
const held=lead6(seq,120,signal(false));
assert.equal(held.length,1);assert.equal(held[0].duration,1);
const cache=prepareLead6(seq,signal(true));
assert.equal(lead6(seq,120,cache).length,5);
assert.equal(lead6(seq,90,cache).length,5);
const gap=[note(69,0),note(71,1.5),...Array.from({length:5},(_,i)=>note(39,i*.4,.35))];
assert.deepEqual(lead6(gap,120).map(n=>n.pitch),[69,71]);
import {prepareEnsemble,ensemble6,ordinarySolo} from '../ensemble6.js';
import {arrangeScore,parseMML} from '../arrange.js';
const normal=(notes,bpm=120,play=bpm)=>arrangeScore(notes,bpm,play,3,'normal',0,false,false,'faithful',true,false);
const solo=(notes,bpm=120,play=bpm)=>ordinarySolo(notes,()=>normal(notes,bpm,play));
for(const [notes,count] of [[low,12],[weak,3],[seq,5]]){
 const score=solo(notes,121,120);
 assert.ok(score);
 assert.equal(parseMML(score[0].mml).length,count);
 assert.equal(score[0].mml,normal(notes,121,120)[0].mml);
 assert.ok(score.slice(1).every(v=>!v.mml));
}
assert.equal(solo(gap),null);
const prepared=prepareEnsemble(gap,null,22050);
assert.deepEqual(lead6(prepared.raw,120,prepared.evidence).map(n=>n.pitch),[69,71]);
const close=[note(60,0,.125),note(64,.125,.125),note(60,.25,.05),note(64,.31,.05)];
assert.equal(parseMML(solo(close)[0].mml).length,4,'ordinary grid does not collapse close independent attacks');
const overlap=[note(60,0,.5),note(64,.42,.25)];
assert.deepEqual(normal(overlap).slice(0,2).map(v=>parseMML(v.mml).length),[1,1]);
assert.equal(solo(overlap),null,'release-tail tolerance alone must not suppress a real ordinary accompaniment');
// Use the existing harmony6 spectral-row fixture; no generated audio.
const row=Float32Array.from({length:49},(_,i)=>Number([36,48,52,55,60,64,67].includes(i+28)));
const mixedScore=ensemble6({...prepareEnsemble(overlap,null,22050),rows:Array(10).fill(row)},120);
assert.ok(mixedScore.slice(1).some(Boolean),'mixed path is not forced into an empty accompaniment');
const explicitRestAccomp=[{...note(69,0,.2),role:'lead'},{...note(40,.6,.2),role:'bass'},{...note(71,1,.2),role:'lead'}];
assert.equal(solo(explicitRestAccomp),null,'known accompaniment remains a separate role even without simultaneous detections');
const rawGhosts=[{...note(60,0,.3,.8),strength:1,track:'audio:0'},{...note(72,0,.3,.3),strength:.2,track:'audio:0'}];
assert.equal(prepareEnsemble(rawGhosts,null,22050).raw.length,2,'preparation must not override user ghost settings');
assert.equal(solo(rawGhosts),null,'ghost-off/restored overlaps are not forced into solo');
assert.equal(parseMML(solo(rawGhosts.slice(0,1))[0].mml).length,1,'ghost-on filtered input can reuse normal solo');
// Count disagreement must not qualify even when ordinary accompaniment is empty.
assert.equal(ordinarySolo(close,()=>normal(close.slice(0,3))),null);
console.log('PASS solo ordinary reuse, low/weak/repeats, close attacks, real overlap, mixed rest, ghost settings, count guard');
