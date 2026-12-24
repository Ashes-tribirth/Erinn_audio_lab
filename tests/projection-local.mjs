import assert from 'node:assert/strict';
import {ensemble6,prepareEnsemble} from '../ensemble6.js';
import {projectLine as projection} from '../lead-grid.js';
import {diagnoseLeadTempo} from '../lead-tempo-diagnostic.mjs';
const projectLine=(...args)=>projection(...args).events;
import {harmony6} from '../harmony6.js';
import {lead6} from '../lead6.js';
import {encode,parseMML} from '../arrange.js';
const event=(pitch,start,duration)=>({pitch,start,duration,velocity:.95,strength:.5,onsetConfirmed:true});
const at=(a,b)=>[event(69,a,b-a),event(71,b,.25)];
// The 60 and 120 nearest-rounded grids do not nest. Both 0.08 and
// 0.16 seconds round to .125 at 120, but are distinct at 60.
const resolved=at(.08,.16),unresolved=at(.10,.15);
const old60=projectLine(resolved,60),old120=projectLine(resolved,120),new120=projectLine(resolved,120,true);
assert.equal(old60.length,2);assert.equal(old120.length,1);assert.equal(new120.length,2);
assert.deepEqual(new120.map(e=>e.pitch),resolved.map(n=>n.pitch));
assert.deepEqual(new120.map(e=>e.start),[6,18]);
assert.deepEqual(projectLine(unresolved,120,true),projectLine(unresolved,120));
assert.equal(projectLine(unresolved,120,true).length,1);
// Both 60 BPM coarse cells can individually refine, but the 0.10/0.15
// boundary attacks both round to .125 on the 32nd grid. Preserve coarse.
const adjacent=[event(69,0,.10),event(71,.10,.05),event(69,.15,.10),event(71,.25,.20)];
assert.deepEqual(projectLine(adjacent,60,true),projectLine(adjacent,60));
const adjacentTrace=projection(adjacent,60,true);
assert.equal(adjacentTrace.refinedCells,0);
assert.equal(adjacentTrace.removed.sameGrid.length,2);
// Many ordered abstract attacks: a refinement may recover notes, but
// must not remove an event that the original coarse projection retained.
let seed=31;
const next=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/2**32;
for(const bpm of [32,60,81,120,162,200,255])for(let trial=0;trial<100;trial++){
 let t=0;
 const notes=Array.from({length:25},()=>{t+=.045+next()*.16;return event(69,t,.02+next()*.2)});
 const before=projection(notes,bpm),after=projection(notes,bpm,true),ids=new Set(after.events.map(n=>n.id));
 assert.ok(before.events.every(n=>ids.has(n.id)));
 assert.ok(after.events.every((n,i)=>n.end>n.start&&(!i||after.events[i-1].end<=n.start)));
}
const unchanged=[event(69,.25,.18),event(71,.5,.125)];
assert.deepEqual(projectLine(unchanged,120,true),projectLine(unchanged,120));
const samePitch=[event(69,.08,.08),event(69,.16,.20)];
assert.equal(projectLine(samePitch,120,true).length,2);
const encoded=encode({volume:15,events:new120},0,new120.at(-1).end,120);
const decoded=parseMML(encoded);
assert.equal(decoded.length,2);
const tick=.5/48;
for(let i=0;i<decoded.length;i++){
 assert.equal(decoded[i].pitch,new120[i].pitch);
 assert.ok(Math.abs(decoded[i].start-new120[i].start*tick)<1e-8);
 assert.ok(Math.abs(decoded[i].duration-(new120[i].end-new120[i].start)*tick)<1e-8);
}
const sameEvents=projectLine(samePitch,120,true);
assert.equal(parseMML(encode({volume:15,events:sameEvents},0,sameEvents.at(-1).end,120)).length,2);
const row=Float32Array.from({length:49},(_,i)=>Number([36,48,52,55,60,64,67].includes(i+28)));
const baseline=(cache,bpm)=>{
 const lead=lead6(cache.raw,bpm,cache.evidence);
 return [lead,...harmony6(cache.rows,bpm,lead)].map((line,i)=>{
  const events=projectLine(line,bpm);
  return events.length?encode({volume:[15,11,10,10,9,12][i],events},0,events.at(-1).end,bpm):'';
 });
};
const run=notes=>{
 const cache={...prepareEnsemble(notes,null,22050),rows:Array(100).fill(row)};
 return {cache,before:baseline(cache,120),after:ensemble6(cache,120)};
};
const x=run(resolved);assert.equal(lead6(x.cache.raw,120,x.cache.evidence).length,2);
assert.equal(parseMML(x.before[0]).length,1);assert.equal(parseMML(x.after[0]).length,2);
assert.deepEqual(x.before.slice(1),x.after.slice(1));assert.ok(x.before.slice(1).some(Boolean));
const y=run(unresolved);assert.deepEqual(y.before,y.after);
const z=run(unchanged);assert.deepEqual(z.before,z.after);
const trace=diagnoseLeadTempo(x.cache);
assert.deepEqual([trace.from.selected,trace.to.selected],[2,2]);
assert.deepEqual([trace.from.encoded,trace.to.encoded],[2,2]);
assert.equal(trace.to.refinedCells,1);assert.equal(trace.to.refinedNotes,2);assert.equal(trace.to.unresolvedGridCollision,0);
assert.equal(trace.to.encodeMissing+trace.to.encodeUnmatched+trace.to.accompanimentProjectionMismatch,0);
const traceBad=diagnoseLeadTempo(y.cache);
assert.equal(traceBad.to.unresolvedGridCollision,1);assert.equal(traceBad.to.refinedCells,0);
console.log(JSON.stringify({sameSelectedLine:{at60:old60.length,at120Before:old120.length,at120After:new120.length},unresolved32nd:{before:1,after:1},roundtrip:decoded.length,ensembleEntry:{before:1,after:2,accompanimentBytesIdentical:true},noCollisionBytesIdentical:true}));
