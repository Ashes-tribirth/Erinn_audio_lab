import fs from 'node:fs';
import {readReferenceMML} from './reference-reader.mjs';
const [refPath,rawPath]=process.argv.slice(2);
const ref=readReferenceMML(fs.readFileSync(refPath,'utf8'))[0];
const d=JSON.parse(fs.readFileSync(rawPath,'utf8')),notes=Array.isArray(d)?d:d.events;
const raw=notes.filter(n=>!n.is_drum).map(n=>({start:n.start??n.onset,duration:n.duration??(n.offset-n.onset),pitch:n.pitch}));
const subsets={all:raw};if(notes.some(n=>n.program===100))subsets.vocal=notes.filter(n=>n.program===100&&!n.is_drum).map(n=>({start:n.onset,duration:n.offset-n.onset,pitch:n.pitch}));
const count=(r,ns)=>{
 const N=Math.ceil(r.duration*100), pitchsets=Array.from({length:N},()=>new Set()),target=new Int16Array(N);target.fill(-1);
 for(const n of ns){if(n.duration<=0)continue;const lo=Math.max(0,Math.ceil(n.start*100-.5)),hi=Math.min(N,Math.ceil((n.start+n.duration)*100-.5));for(let i=lo;i<hi;i++)pitchsets[i].add(n.pitch);}
 for(const n of r.notes)target.fill(n.pitch,Math.max(0,Math.ceil(n.start*100-.5)),Math.min(N,Math.ceil((n.start+n.duration)*100-.5)));
 let ref=0,exact=0,octaveOnly=0,different=0,none=0;for(let i=0;i<N;i++){const p=target[i];if(p<0)continue;ref++;const s=pitchsets[i];if(s.has(p))exact++;else if([...s].some(q=>(q-p)%12===0))octaveOnly++;else if(s.size)different++;else none++}
 const out={refSec:ref/100,exactPitchSupportedSec:exact/100,octaveOnlySec:octaveOnly/100,otherPitchSec:different/100,emptySec:none/100,exactSupportRatio:exact/ref};
 for(const tolerance of [.05,.125]){let matched=0;const pitches=new Set(r.notes.map(n=>n.pitch));for(const p of pitches){const x=r.notes.filter(n=>n.pitch===p).sort((a,b)=>a.start-b.start),y=ns.filter(n=>n.pitch===p).sort((a,b)=>a.start-b.start);let i=0,j=0;while(i<x.length&&j<y.length){const delta=x[i].start-y[j].start;if(delta< -tolerance-1e-9)i++;else if(delta>tolerance+1e-9)j++;else{matched++;i++;j++}}}out['onsetMatch'+Math.round(tolerance*1000)+'ms']=matched}
 return out
}
const ratio=82/81,scaled={duration:ref.duration*ratio,notes:ref.notes.map(n=>({...n,start:n.start*ratio,duration:n.duration*ratio}))};
console.log(JSON.stringify({sourceEvents:notes.length,subsets:Object.fromEntries(Object.entries(subsets).map(([key,arr])=>[key,{events:arr.length,originalTempoReference:count(ref,arr),referenceAt81BPM:count(scaled,arr)}]))},null,2));
