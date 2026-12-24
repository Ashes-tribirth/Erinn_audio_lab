// Unit-level abstract event geometry; no audio or song data.
import assert from 'node:assert/strict';
import {prepareEnsemble,selectEnsembleLead,ensemble6} from '../ensemble6.js';
import {prepareLead6} from '../lead6.js';
import {diagnoseLeadTempo} from '../lead-tempo-diagnostic.mjs';
const note=(pitch,start,duration=.3,velocity=.6)=>({pitch,start,duration,velocity});
const close=[note(60,0,.125),note(64,.125,.125),note(60,.25,.05),note(64,.31,.05)];
const grid=diagnoseLeadTempo({...prepareEnsemble(close,null,22050),rows:[]});
assert.deepEqual([grid.from.selected,grid.to.selected],[4,4]);
assert.deepEqual([grid.from.encoded,grid.to.encoded],[2,4]);
assert.equal(grid.gained.sameGrid,2);assert.equal(grid.gained.notSelected,0);
const raw=[note(60,0,.2),note(68,.2,.125)];
const source={raw,evidence:prepareLead6(raw,null),rows:[]};
const locked=selectEnsembleLead(source,60);
const dp=diagnoseLeadTempo(source,60,120);
assert.deepEqual([dp.from.selected,dp.to.selected],[1,1]);
assert.deepEqual([dp.from.encoded,dp.to.encoded],[1,1]);
assert.equal(dp.gained.notSelected,0);assert.equal(dp.gained.sameGrid,0);
assert.equal(dp.lost.notSelected,0);
assert.equal(selectEnsembleLead(source,120),locked);
assert.equal(selectEnsembleLead(source,60),locked);
assert.ok(Object.isFrozen(locked.notes)&&locked.notes.every(Object.isFrozen));
const alternate={raw,evidence:prepareLead6(raw,null),rows:[]};
const fast=selectEnsembleLead(alternate,120);
const fastTrace=diagnoseLeadTempo(alternate,60,120);
assert.deepEqual([fastTrace.from.selected,fastTrace.to.selected],[2,2]);
assert.equal(fastTrace.gained.notSelected+fastTrace.lost.notSelected,0);
assert.equal(selectEnsembleLead(alternate,60),fast);
const beforeEvidence=alternate.evidence;const saved=ensemble6(alternate,120);ensemble6(alternate,60);ensemble6(alternate,240);ensemble6(alternate,120,81);
assert.deepEqual(ensemble6(alternate,120),saved,'reversible clock comparison uses same line');
assert.equal(alternate.raw,raw);assert.equal(alternate.evidence,beforeEvidence);
const gap=[note(69,0),note(71,1.5),...Array.from({length:5},(_,i)=>note(39,i*.4,.35))];
const mixCache={...prepareEnsemble(gap,null,22050),rows:[]};
selectEnsembleLead(mixCache,120);
const mix=diagnoseLeadTempo(mixCache);
assert.deepEqual([mix.from.selected,mix.to.selected],[2,2]);assert.equal(mix.gained.unique,0);assert.equal(mix.lost.unique,0);
assert.deepEqual(mixCache.leadSelection.notes.map(n=>n.pitch),[69,71]);
const low=Array.from({length:12},(_,i)=>note(36+i%4,.4*i));
const weak=[note(55,0,.22,.04),note(57,.35,.22,.025),note(55,.8,.22,.03)];
const rep=Array.from({length:5},(_,i)=>({...note(69,i*.2,.17),onsetConfirmed:true}));
for(const [events,count] of [[low,12],[weak,3],[rep,5]]){
 const c={...prepareEnsemble(events,null,22050),rows:[]};
 const selection=selectEnsembleLead(c,120);
 assert.equal(selection.notes.length,count);
 for(const grid of [60,120,240]){
  ensemble6(c,grid);
  assert.equal(c.leadSelection,selection);
  assert.equal(c.raw,events);
 }
}

for(const r of [grid,dp,fastTrace,mix])for(const stage of [r.from,r.to]){
 assert.equal(stage.encodeMissing,0);assert.equal(stage.encodeUnmatched,0);
 assert.equal(stage.selected,stage.gridProjection+stage.invalid+stage.sameGridCollision);
}
console.log('PASS fixed initial selection, clock roundtrip, grid-only diagnostic, mixed-rest invariant, MML verification');
