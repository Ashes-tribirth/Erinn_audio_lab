import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const bpm=120, unit=60/bpm/16;
const notes=[
 {pitch:72,start:1.02,duration:1.03,velocity:.8,track:'melody'},
 {pitch:48,start:1.02,duration:.52,velocity:.8,track:'bass'},
 {pitch:72,start:5.04,duration:.92,velocity:.8,track:'melody'},
 {pitch:48,start:5.04,duration:1.23,velocity:.8,track:'bass'},
 {pitch:72,start:120.03,duration:.84,velocity:.8,track:'melody'},
 {pitch:48,start:120.03,duration:.84,velocity:.8,track:'bass'}
];
const parts=arrangeScore(notes,bpm,bpm,6).filter(v=>v.mml);
const result=parts.flatMap(v=>parseMML(v.mml));
assert.equal(result.length,notes.length);
for (const expected of notes) {
 const actual=result.find(n=>n.pitch===expected.pitch && Math.abs(n.start-expected.start)<unit);
 assert.ok(actual,JSON.stringify(expected));
 assert.ok(Math.abs(actual.start-expected.start)<=unit/2+1e-8);
 assert.ok(Math.abs((actual.start+actual.duration)-(expected.start+expected.duration))<=unit/2+1e-8);
}
for(const start of [1.02,5.04,120.03]) {
 const pair=result.filter(n=>Math.abs(n.start-start)<unit);
 assert.equal(pair.length,2);assert.ok(Math.abs(pair[0].start-pair[1].start)<1e-9);
}
const lower=arrangeScore([{pitch:27,start:1,duration:1,velocity:.8}],120,120,1)[0];
assert.equal(parseMML(lower.mml)[0].pitch,27);assert.equal(lower.outOfRange,true);
console.log('PASS common timeline: offsets, simultaneous starts, two-minute passage, end times, untransposed out-of-range note');
