// Compare two independent detectors on same authorized recording, no edits, no reference-based assignment.
// All model programs are hypotheses, not verified labels; no source/role/register decisions applied.
import fs from 'node:fs';import {readReferenceMML} from './reference-reader.mjs';
const [refPath,broadPath,rolePath,offsetArg]=process.argv.slice(2),offset=Number(offsetArg);
const to=offset+30,from=offset,N=(to-from)*100;
const broad=JSON.parse(fs.readFileSync(broadPath,'utf8')).map((e,i)=>({id:i,pitch:e.pitch,start:e.onset+offset,end:e.offset+offset}));
const labelled=JSON.parse(fs.readFileSync(rolePath,'utf8')).filter(e=>!e.is_drum&&e.onset<to&&e.offset>from);
function union(intervals){
 const a=intervals.sort((x,y)=>x[0]-y[0]);let n=0,lo=Infinity,hi=-Infinity;
 for(const [l,h] of a){if(l>hi){if(hi>lo)n+=hi-lo;lo=l;hi=h}else hi=Math.max(hi,h)}
 if(hi>lo)n+=hi-lo;return n
}
const evidence=broad.map(e=>{
 const programs=new Map();
 for(const n of labelled)if(n.pitch===e.pitch){const a=Math.max(n.onset,e.start,from),b=Math.min(n.offset,e.end,to);if(b>a+1e-9){if(!programs.has(n.program))programs.set(n.program,[]);programs.get(n.program).push([a,b])}}
 const supports=[...programs].map(([p,a])=>({program:p,seconds:union(a)}));
 return {...e,supports,status:supports.length===0?'unknown':supports.length===1?'one_hypothesis':'multiple_hypotheses'}
})
const ref=readReferenceMML(fs.readFileSync(refPath,'utf8'))[0];const rs=ref.notes.map(n=>({...n,start:n.start*82/81,duration:n.duration*82/81}));
function frames(notes){
 const T=Array.from({length:N},()=>new Set());for(const e of notes){const lo=Math.max(0,Math.min(N,Math.ceil((e.start-from)*100-.5))),hi=Math.max(0,Math.min(N,Math.ceil((e.end-from)*100-.5)));for(let i=lo;i<hi;i++)T[i].add(e.pitch)}return T
}
const rr=new Int16Array(N);rr.fill(-1);for(const e of rs){const lo=Math.max(0,Math.min(N,Math.ceil((e.start-from)*100-.5))),hi=Math.max(0,Math.min(N,Math.ceil((e.start+e.duration-from)*100-.5)));rr.fill(e.pitch,lo,hi)}
const groups={all:evidence,unknown:evidence.filter(e=>e.status==='unknown'),one_hypothesis:evidence.filter(e=>e.status==='one_hypothesis'),multiple_hypotheses:evidence.filter(e=>e.status==='multiple_hypotheses'),vocal_hypothesis:evidence.filter(e=>e.supports.some(s=>s.program===100))};
for(const p of new Set(evidence.flatMap(e=>e.supports.map(s=>s.program))))groups['hypothesis_program_'+p]=evidence.filter(e=>e.supports.some(s=>s.program===p));
const out={sourceCandidates:broad.length,roleAssignmentsApplied:0,registerChangesApplied:0,deleted:0,groups:{}};
for(const [key,events] of Object.entries(groups)){
 const f=frames(events);let matched=0;for(let i=0;i<N;i++)if(rr[i]>=0&&f[i].has(rr[i]))matched++;
 out.groups[key]={events:events.length,reference81PitchSupportSeconds:matched/100};
}
console.log(JSON.stringify(out,null,2));
