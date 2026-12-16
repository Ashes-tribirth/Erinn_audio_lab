import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
for(const count of [3,6]) {
 const notes=Array.from({length:12},(_,i)=>({pitch:60+i%5,start:i/6,duration:1/6,velocity:.8,track:'lead'}));
 const parts=arrangeScore(notes,120,120,count), actual=parts.flatMap(p=>parseMML(p.mml)).sort((a,b)=>a.start-b.start);
 assert.equal(actual.length,notes.length);
 notes.forEach((n,i)=>{assert.equal(actual[i].pitch,n.pitch);assert.ok(Math.abs(actual[i].start-n.start)<1e-8);assert.ok(Math.abs(actual[i].duration-n.duration)<1e-8)});
 assert.ok(parts.some(p=>/12/.test(p.mml)));
}
console.log('PASS triplet starts and lengths with three and six voices');
