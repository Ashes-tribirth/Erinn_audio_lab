import assert from 'node:assert/strict';
import {filterSunoEnergy} from '../suno-energy.js';
const bins=new Float32Array(500);
bins.fill(.000009,0,100); // stationary relatively quiet leakage
bins.fill(.01,100,210); // strong phrase
bins.fill(.000009,240,255); // weak note with distinct attack
bins.fill(.000001,340,355); // below both thresholds
const notes=[.2,1,2.4,3.4,4.5].map(start=>({start,duration:.12}));
const r=filterSunoEnergy(notes,bins);
assert.deepEqual(r.notes,[notes[1],notes[2]]);
assert.deepEqual(r.removed,[notes[0],notes[3],notes[4]]);
assert.deepEqual(filterSunoEnergy(notes,bins.map(x=>x*.01)),r);
assert.equal(filterSunoEnergy(notes,null).notes,notes);
// A ghost with the same isolated envelope as a real weak note is ambiguous.
const identical=bins.slice();identical.copyWithin(270,240,255);
assert.equal(filterSunoEnergy([notes[2],{start:2.7,duration:.12}],identical).notes.length,2);
const early=new Float32Array(80);early.fill(.000009,0,15);early.fill(.01,20);const first={start:0,duration:.10};
assert.deepEqual(filterSunoEnergy([first],early).notes,[first]);
console.log('PASS relative gate: stationary leak, genuine weak attack, gain invariance and ambiguity');
