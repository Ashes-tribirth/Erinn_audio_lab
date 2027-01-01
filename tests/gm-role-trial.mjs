import assert from 'node:assert/strict';
import {createGmRoleCapture,selectGmRole} from '../gm-role-trial.js';
const c=createGmRoleCapture(),f=new Float32Array(176),o=new Float32Array(176);
f[88+60]=.75;o[88+60]=.5;c.observe(0,f,o,88);f.fill(0);o.fill(0);
assert.equal(c.frame[0][60],.75);assert.equal(c.onset[0][60],.5);assert.equal(c.frame[0].length,88);
const raw=[{start:0,duration:1,pitch:81,velocity:.9,strength:.01,onsetConfirmed:true}];
const cache={raw,gmRole:c};
const result=selectGmRole(cache,120,(r,frames,onsets,times,bpm)=>{
 assert.equal(r,raw);assert.equal(frames[0][60],.75);assert.equal(bpm,120);return {lead:[[0,1,81]]};
});
assert.deepEqual(result,{status:'selected',notes:[{start:0,duration:1,pitch:81}]});
assert.equal(cache.gmRole,undefined);assert.equal(c.frame.length,0);assert.equal(c.times.length,0);
assert.equal(selectGmRole({raw},120),null);
const z=createGmRoleCapture();assert.equal(selectGmRole({raw,gmRole:z},120).notes,null);
const b=createGmRoleCapture();b.observe(1,f,o,0);b.observe(1,f,o,0);assert.equal(b.invalid,true);
const c2=createGmRoleCapture();c2.observe(0,f,o,0);
assert.equal(selectGmRole({raw,gmRole:c2},120,()=>({lead:[]})).status,'旋律候補なし');
console.log('GM role trial integration selector passed');

import {gmRoleCollapseReason,renderEnsemble,ensemble6,ordinarySolo} from '../ensemble6.js';
const normal=['t120o5l4cdef','t120o3l1c','','','',''];
assert.equal(gmRoleCollapseReason(['t120o5l4c','','','','',''],normal),'伴奏の全消失を防止');
assert.equal(gmRoleCollapseReason(['t120o5l4c','t120o3l1c','','','',''],normal),'主旋律の発音時間の過半欠落を防止');
assert.equal(gmRoleCollapseReason(['t120o5l1c','t120o3l1c','','','',''],normal),null);
const makeSelection=(pitch,duration=2)=>({bpm:120,notes:[{start:0,duration,pitch}]});
const rows=Array.from({length:20},()=>{const r=new Float32Array(49);for(const p of [36,40,43])r[p-28]=1;return r});
const baselineSelection=makeSelection(72);
const candidate=makeSelection(28);
const baselineCache={rows,leadSelection:baselineSelection};
const trialCache={rows,leadSelection:candidate,gmRoleResult:'selected',gmRoleBaselineSelection:baselineSelection};
for(const bpm of [120,60,180]){
 const fallback=renderEnsemble(trialCache,bpm,bpm);
 assert.equal(fallback.status,'伴奏の全消失を防止');
 assert.equal(fallback.selection,baselineSelection);
 assert.deepEqual(fallback.mmls,ensemble6(baselineCache,bpm,bpm));
 assert(fallback.mmls.slice(1).some(Boolean));
 assert.equal(trialCache.leadSelection,candidate);
}
const kept=renderEnsemble({...trialCache,leadSelection:makeSelection(76)},120,120);
assert.equal(kept.status,'selected');
assert.equal(kept.selection.notes[0].pitch,76);
const singleton=[{start:0,duration:.5,pitch:60}],ordinary=[{mml:'t120o4c4'},...Array.from({length:5},()=>({mml:''}))];
assert.equal(ordinarySolo(singleton,()=>ordinary),ordinary);
console.log('GM role catastrophic-loss guard passed');
