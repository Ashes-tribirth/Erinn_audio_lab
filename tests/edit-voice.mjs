import assert from 'node:assert/strict';
import {editVoice,parseMML} from '../arrange.js';
const source='T120V12L8O5CC&C.R16V6DR2';
const original=parseMML(source);
const pitches=events=>events.map(n=>n.pitch);
function compare(mml,expected){
 const notes=parseMML(mml);
 assert.deepEqual(pitches(notes),pitches(expected));
 assert.deepEqual(notes.map(n=>n.velocity),expected.map(n=>n.velocity));
 assert.ok(notes.every((n,i)=>Math.abs(n.start-expected[i].start)<1e-8&&Math.abs(n.duration-expected[i].duration)<1e-8));
 const tail=s=>parseMML(s+'O4C1').at(-1).start;
 assert.ok(Math.abs(tail(source)-tail(mml))<1e-8);
}
compare(editVoice(source,120,new Map([[1,73]])).mml,original.map((n,i)=>({...n,pitch:i===1?73:n.pitch})));
compare(editVoice(source,120,new Map([[0,null],[2,null]])).mml,[original[1]]);
assert.equal(editVoice(source,120,new Map()).mml,source);
assert.equal(editVoice(source,120,new Map([[0,null],[1,null],[2,null]])).mml,'');
assert.throws(()=>editVoice(source,120,new Map([[0,11]])));
assert.throws(()=>editVoice(source,120,new Map([[0,128]])));
assert.throws(()=>editVoice(source,120,new Map([[3,60]])));
const triplet='T150V0O3R2C12D12R1';
assert.equal(parseMML(editVoice(triplet,150,new Map([[0,49]])).mml)[0].velocity,0);
assert.equal(parseMML(editVoice(triplet,150,new Map([[0,49]])).mml)[0].pitch,49);
assert.throws(()=>editVoice('T120V12C4T90C4',120,new Map([[0,73]])));
console.log('PASS note edits preserve attacks, ties, levels, silence and undo');
