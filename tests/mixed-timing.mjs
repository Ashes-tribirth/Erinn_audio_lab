import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const sec=t=>t/96;
const notes=[
 {pitch:72,start:0,duration:sec(3),velocity:.8},
 {pitch:74,start:sec(3),duration:sec(13),velocity:.8},
 {pitch:76,start:sec(16),duration:sec(16),velocity:.8},
 {pitch:48,start:sec(3),duration:sec(13),velocity:.8},
 {pitch:50,start:sec(16),duration:sec(16),velocity:.8},
 {pitch:52,start:10,duration:sec(3),velocity:.8},
];
const result=arrangeScore(notes,120,120,6).flatMap(p=>parseMML(p.mml));
assert.equal(result.length,notes.length);
for(const n of notes){const out=result.find(o=>o.pitch===n.pitch);assert.ok(out);assert.ok(Math.abs(out.start-n.start)<1e-8,JSON.stringify({n,out}));assert.ok(Math.abs(out.duration-n.duration)<1e-8,JSON.stringify({n,out}));}
console.log('PASS mixed 64th / triplet and multi-voice synchronization');
