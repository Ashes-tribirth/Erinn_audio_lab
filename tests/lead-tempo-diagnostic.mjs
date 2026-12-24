// Unit-level abstract event geometry; no audio or song data.
import assert from 'node:assert/strict';
import {prepareEnsemble} from '../ensemble6.js';
import {prepareLead6} from '../lead6.js';
import {diagnoseLeadTempo} from '../lead-tempo-diagnostic.mjs';
const note=(pitch,start,duration=.3,velocity=.6)=>({pitch,start,duration,velocity});
const close=[note(60,0,.125),note(64,.125,.125),note(60,.25,.05),note(64,.31,.05)];
const grid=diagnoseLeadTempo({...prepareEnsemble(close,null,22050),rows:[]});
assert.deepEqual([grid.from.selected,grid.to.selected],[4,4]);
assert.deepEqual([grid.from.encoded,grid.to.encoded],[2,3]);
assert.equal(grid.gained.sameGrid,1);assert.equal(grid.gained.notSelected,0);
const raw=[note(60,0,.2),note(68,.2,.125)];
const dp=diagnoseLeadTempo({raw,evidence:prepareLead6(raw,null),rows:[],solo:false}); // explicitly exercise DP branch
assert.deepEqual([dp.from.selected,dp.to.selected],[1,2]);
assert.deepEqual([dp.from.encoded,dp.to.encoded],[1,2]);
assert.equal(dp.gained.notSelected,1);assert.equal(dp.gained.sameGrid,0);
const gap=[note(69,0),note(71,1.5),...Array.from({length:5},(_,i)=>note(39,i*.4,.35))];
const mix=diagnoseLeadTempo({...prepareEnsemble(gap,null,22050),rows:[]});
assert.deepEqual([mix.from.selected,mix.to.selected],[2,2]);assert.equal(mix.gained.unique,0);assert.equal(mix.lost.unique,0);
for(const r of [grid,dp,mix])for(const stage of [r.from,r.to]){
 assert.equal(stage.encodeMissing,0);assert.equal(stage.encodeUnmatched,0);
 assert.equal(stage.selected,stage.gridProjection+stage.invalid+stage.sameGridCollision);
}
console.log('PASS stage isolation: grid-only, DP-only, mixed-rest invariant, real MML verification');
