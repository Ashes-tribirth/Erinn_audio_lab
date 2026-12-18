import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const notes=[72,48,64,67,60,55].map(pitch=>({pitch,start:0,duration:1}));
const score=mode=>arrangeScore(notes,120,120,6,mode).map(v=>parseMML(v.mml));
const full=score(),clear=score('clear');
assert.equal(full.flat().length,6);
assert.equal(clear.flat().length,3);
assert.deepEqual(full.slice(0,2),clear.slice(0,2));
assert.deepEqual(score('normal'),full);
for(const n of clear.flat())assert(full.flat().some(m=>m.pitch===n.pitch&&m.start===n.start&&m.duration===n.duration));
notes.splice(0,6,...[72,48,64].map(pitch=>({pitch,start:0,duration:pitch===64?.125:1})));
assert.equal(score('clear').flat().length,2);
notes[2].duration=1;
assert.equal(score('clear').flat().length,3);
// At 125 BPM a sixteenth is 120 ms. A short lead survives every setting.
const phrase=[72,48,64].flatMap(pitch=>[0,.48].map(start=>({pitch,start,duration:start?.48:.12})));
const filtered=ms=>arrangeScore(phrase,125,125,3,'normal',ms).map(v=>parseMML(v.mml));
assert.deepEqual(filtered(120),filtered(0));
const trimmed=filtered(150);
assert.deepEqual(trimmed[0],filtered(0)[0]);
assert.deepEqual(trimmed.slice(1).flat(),filtered(0).slice(1).flat().filter(n=>n.start>0));
// Three occupied spectral voices: a brief weak overtone should not cut
// a sustained chord 50 ms after its attack.
const held=[72,48,64].map(pitch=>({pitch,start:0,duration:1,strength:.2}));
const mix=held.concat({pitch:91,start:.05,duration:.09,strength:.01});
const renderMix=(parts,mode,spectral)=>arrangeScore(mix,120,120,parts,mode,0,true,spectral);
const protectedNotes=renderMix(3,'clear',true).flatMap(v=>parseMML(v.mml));
assert.equal(protectedNotes.length,3);
assert(protectedNotes.every(n=>n.duration===1));
assert.deepEqual(renderMix(6,'clear',true),renderMix(6,'clear',false));
assert.deepEqual(renderMix(3,'normal',true),renderMix(3,'normal',false));
