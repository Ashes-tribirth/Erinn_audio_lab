import assert from 'node:assert/strict';
import{orderedSixEvents}from'../ordered-six.js';import{orderSixScore,parseMML}from'../arrange.js';
// Isolated simultaneous chords and held tones used only as structural unit-test data.
const notes=[{pitch:76,start:0,end:48},{pitch:60,start:0,end:48},{pitch:48,start:0,end:96},{pitch:79,start:48,end:96},{pitch:64,start:48,end:96}];
const r=orderedSixEvents(notes);assert.equal(r.tracks.flat().length,notes.length);assert.equal(r.tracks[0][0].pitch,76);assert.equal(r.tracks[5][0].pitch,48);assert.equal(r.tracks[5][0].end,96);assert.deepEqual(r.levels,[15,11,10,10,9,12]);
const labeled=orderedSixEvents([{pitch:55,start:0,end:48,role:'lead'},{pitch:79,start:0,end:48,role:'other'},{pitch:43,start:0,end:48,role:'bass'}]);assert.equal(labeled.tracks[0][0].pitch,55,'explicit low melody remains lead');assert.equal(labeled.tracks[5][0].pitch,43);
const tooMany=Array.from({length:7},(_,i)=>({pitch:60+i,start:0,end:48}));assert.throws(()=>orderedSixEvents(tooMany),/Six voices/);
const existing=[{index:0,mml:'T120V12O5C4'},{index:1,mml:'T120V12O3C2'},{index:2,mml:'T120V12O4E4'},{index:3,mml:''},{index:4,mml:''},{index:5,mml:''}];const c=orderSixScore(existing,120);assert.equal(c.eventCount,3);assert.equal(c.voices[0].mml.includes('V15'),true);assert.equal(c.voices[5].mml.includes('V12'),true);assert.equal(c.voices.flatMap(v=>parseMML(v.reference)).length,3);assert.deepEqual(c.levels,[15,11,10,10,9,12]);console.log('PASS six-part ordering, exact held duration, explicit low melody/bass, capacity, exact encoded inventory');
