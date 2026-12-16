import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const pitches=[48,55,60,64,67,72];
const notes=pitches.map(pitch=>({pitch,start:1,duration:1,velocity:.8}));
for(const parts of [3,6]){
 const score=arrangeScore(notes,120,120,parts);assert.equal(score.length,6);
 const emitted=score.flatMap(v=>parseMML(v.mml));assert.equal(emitted.length,parts);
 assert.ok(emitted.every(n=>n.start===1&&n.duration===1));
 assert.ok(emitted.some(n=>n.pitch===48));assert.ok(emitted.some(n=>n.pitch===72));
 if(parts===6)assert.deepEqual(emitted.map(n=>n.pitch).sort((a,b)=>a-b),pitches);
}
assert.equal(parseMML('T120V0O4C4')[0].velocity,0);
console.log('PASS three and six simultaneous voices, common timing and MML mute');
