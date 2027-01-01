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
