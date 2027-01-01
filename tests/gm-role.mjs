import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {infer} from '../gm-role-inference.js';
const text=(name)=>readFileSync(new URL(name,import.meta.url),'utf8');
const wtext=text('../gm-role-weights.json'), ftext=text('./fixtures/gm-role-20261231.json');
assert.equal(createHash('sha256').update(wtext).digest('hex'),'3f5877a2faa442bc700f6dfd15f22a9627826b810866ed69ee47ff593180b643');
assert.equal(createHash('sha256').update(ftext).digest('hex'),'0d145adebf6bf279f4e06f30a0dbfd90a54e6f0d54727a7ace5b04ace9bc0f41');
const w=JSON.parse(wtext), x=JSON.parse(ftext);
const times=Array.from({length:x.times_count},(_,i)=>i*x.times_step_s);
const frame=times.map(()=>Array(88).fill(0)), onset=times.map(()=>Array(88).fill(0));
for(const n of x.raw){
  for(let i=0;i<times.length;i++) if(times[i]>=n.start&&times[i]<n.start+n.duration) frame[i][n.pitch-21]=n.strength>.005?.7:.5;
  onset[Math.round(n.start/x.times_step_s)][n.pitch-21]=.9;
}
const a=infer(x.raw,frame,onset,times,x.bpm,w);
const max=Math.max(...a.P.flatMap((v,i)=>v.map((p,j)=>Math.abs(p-x.expected_probabilities_lead_acc_other[i][j]))));
assert.ok(max<=5e-7,`fixture probability max difference ${max}`);
assert.deepEqual(a.lead,x.expected_lead_line);
assert.deepEqual(a.selectedSources.map(v=>v.id),[0,3,5,6]);
assert.equal(a.tieDiagnostics.top6BoundaryTies,0);
console.log('GM role artificial fixture passed; max rounded difference',max);
