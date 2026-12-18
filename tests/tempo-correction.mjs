import assert from 'node:assert/strict';
import {applyPlaybackTempo,losslessTempoCorrection,octaveCandidate} from '../tempo-correction.js';
import {parseMML} from '../arrange.js';
assert.equal(octaveCandidate(60,120),120);
assert.equal(octaveCandidate(60,121),120);
assert.equal(octaveCandidate(240,120),120);
for(const [a,b] of [[60,60],[60,130],[80,160],[130,131],[240,180],[199,100],[60,null]])assert.equal(octaveCandidate(a,b),null);
const before=Array.from({length:6},(_,index)=>({index,mml:index===0?'T60V12O4C16R16D16R16E16R16F16R16G16R16':'',outOfRange:false}));
const result=losslessTempoCorrection(before,60,120,3);
assert.equal(result.bpm,120);
assert.match(result.voices[0].mml,/^T120/);
assert.deepEqual(parseMML(before[0].mml),parseMML(result.voices[0].mml));
assert.equal(losslessTempoCorrection(before,60,130,3),null);
const slower=applyPlaybackTempo(result.voices,60);
assert.deepEqual(parseMML(slower[0].mml),parseMML(result.voices[0].mml).map(n=>({...n,start:n.start*2,duration:n.duration*2})));
// A non-representable duration at the new tempo cannot replace the input.
const veryShort=before.map((v,i)=>i===0?{...v,mml:'T240V12O4C64'}:v);
assert.equal(losslessTempoCorrection(veryShort,240,120,3),null);
console.log('PASS conservative octave selection and exact timing, voice and volume guard');

// Muse issue #1: a short score can grow with the correct note values and
// still be pasteable. Exact decoded timing and all voices must be unchanged.
const filteredFixture=['T60V12L8O5CDERG4E4DRDEC2','T60V10R.O5F8R.RC8R2.','T60V10R2O6GRR1','','','']
 .map((mml,index)=>({index,mml}));
const fixed=losslessTempoCorrection(filteredFixture,60,120,3);
assert.equal(fixed.bpm,120);
assert(fixed.voices.reduce((n,v)=>n+v.mml.length,0)>filteredFixture.reduce((n,v)=>n+v.mml.length,0));
for(let i=0;i<3;i++)assert.deepEqual(parseMML(fixed.voices[i].mml),parseMML(filteredFixture[i].mml));
