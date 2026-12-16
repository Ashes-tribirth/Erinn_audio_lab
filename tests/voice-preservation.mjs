import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const toNotes=(notes,count)=>arrangeScore(notes,120,120,count).flatMap(v=>parseMML(v.mml));
const lead=[{pitch:72,start:0,duration:3,track:'Lead vocals.wav'},
 {pitch:48,start:0,duration:3,track:'bass.wav'},
 {pitch:60,start:0,duration:3,track:'piano.wav'},
 {pitch:84,start:1,duration:.25,track:'piano.wav'}];
let actual=toNotes(lead,3), melody=actual.find(n=>n.pitch===72);
assert.equal(melody.duration,3,'accompaniment must not cut labelled lead');
assert(actual.some(n=>n.pitch===84),'accompaniment can replace non-lead voice');
// If a voice is free, use it rather than interrupting a held note.
actual=toNotes([{pitch:36,start:0,duration:.25},{pitch:84,start:0,duration:3},{pitch:100,start:.5,duration:.25}],2);
assert.equal(actual.find(n=>n.pitch===84).duration,3);
assert(actual.some(n=>n.pitch===100));
console.log('PASS sustained lead and available-voice preservation');
