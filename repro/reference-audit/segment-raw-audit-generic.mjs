// Aggregate pitch support in a predeclared interval, without consulting reference during extraction.
// Source-specific offsets are metadata for local interval outputs, not fitted alignments.
import fs from 'node:fs';import {readReferenceMML} from './reference-reader.mjs';
const [refPath,startArg,endArg,targetBpmArg,...specs]=process.argv.slice(2),from=Number(startArg),to=Number(endArg),targetBpm=Number(targetBpmArg);
if(!(to>from))throw Error('invalid interval');
const r=readReferenceMML(fs.readFileSync(refPath,'utf8'))[0];
const ratio=r.initialTempo/targetBpm;if(!(ratio>0&&Number.isFinite(ratio)))throw Error('invalid bpm');
const scaled={duration:r.duration*ratio,notes:r.notes.map(e=>({...e,start:e.start*ratio,duration:e.duration*ratio}))};
const N=Math.ceil((to-from)*100);
function audit(ref,notes){
 const target=new Int16Array(N);target.fill(-1);const pool=Array.from({length:N},()=>new Set());
 const idx=(t)=>Math.max(0,Math.min(N,Math.ceil((t-from)*100-.5)));
 for(const e of ref.notes){if(e.start<to&&e.start+e.duration>from)target.fill(e.pitch,idx(e.start),idx(e.start+e.duration))}
 for(const e of notes){if(e.start<to&&e.start+e.duration>from)for(let k=idx(e.start);k<idx(e.start+e.duration);k++)pool[k].add(e.pitch);}
 let refCount=0,exact=0,octave=0,other=0,none=0;for(let k=0;k<N;k++){const p=target[k];if(p<0)continue;refCount++;const s=pool[k];if(s.has(p))exact++;else if([...s].some(q=>(q-p)%12===0))octave++;else if(s.size)other++;else none++}
 const onsets=(tol)=>{let m=0;for(const p of new Set(ref.notes.map(e=>e.pitch))){const a=ref.notes.filter(e=>e.pitch===p&&e.start>=from&&e.start<to),b=notes.filter(e=>e.pitch===p&&e.start>=from&&e.start<to).sort((x,y)=>x.start-y.start);let i=0,j=0;while(i<a.length&&j<b.length){const d=a[i].start-b[j].start;if(d< -tol)i++;else if(d>tol)j++;else{m++;i++;j++}}}return m};
 const rawPitchFrames=pool.reduce((s,v)=>s+v.size,0);return {rawPitchSeconds:rawPitchFrames/100,rawAverageSimultaneousPitchCount:rawPitchFrames/N,rawExactReferenceShare:exact/rawPitchFrames,refSeconds:refCount/100,exactPitchSeconds:exact/100,octaveOnlySeconds:octave/100,otherPitchSeconds:other/100,emptySeconds:none/100,exactSupport:exact/refCount,onsetMatch50ms:onsets(.05),onsetMatch125ms:onsets(.125),sourceEventsOverlapping:notes.filter(e=>e.start<to&&e.start+e.duration>from).length};
}
function capacity(notes){
  const clipped=notes.filter(e=>e.start<to&&e.start+e.duration>from).map(e=>({start:Math.max(from,e.start),end:Math.min(to,e.start+e.duration)}));
  let deltas=new Map; for(const e of clipped){deltas.set(e.start,(deltas.get(e.start)??0)+1);deltas.set(e.end,(deltas.get(e.end)??0)-1)}
  let concurrent=0,peak=0,over6=0,last=from;
  for(const [t,d] of [...deltas].sort((x,y)=>x[0]-y[0])){if(concurrent>6)over6+=t-last;concurrent+=d;peak=Math.max(peak,concurrent);last=t}
  let ends=[],unplaceable=0;for(const e of clipped.sort((x,y)=>x.start-y.start||x.end-y.end)){ends=ends.filter(t=>t>e.start);ends.push(e.end);if(ends.length>6){ends.splice(ends.indexOf(Math.max(...ends)),1);unplaceable++}}
  return {peakSimultaneousEvents:peak,secondsOverSix:over6,minimumUnplaceableWithExactTiming:unplaceable,rawDeleted:0}
}
const result={interval:[from,to],referenceBpm:r.initialTempo,referenceAlternativeBpm:targetBpm,rows:[]};
for(const spec of specs){const [name,offset,path]=spec.split('|');const json=JSON.parse(fs.readFileSync(path,'utf8'));const events=Array.isArray(json)?json:json.events??json.notes;
 const ns=events.filter(n=>!n.is_drum).map(n=>({pitch:Number(n.pitch),start:Number(n.start??n.onset)+Number(offset),duration:Number(n.duration??(n.offset-n.onset))})).filter(n=>Number.isFinite(n.pitch)&&Number.isFinite(n.start)&&n.duration>0);
 result.rows.push({name,inputSourceCount:events.length,capacity:capacity(ns),referenceNative:audit(r,ns),referenceAlternative:audit(scaled,ns)});
}
console.log(JSON.stringify(result,null,2))
