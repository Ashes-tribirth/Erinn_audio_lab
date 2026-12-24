// Standalone local aggregate diagnostic for 9dda64f/11cfe44, not a replacement.
// Invoke with the existing prepareEnsemble cache (same raw/evidence/rows)
// before any UI volume/split/repair/melody-role edits. No source re-analysis.
// The cache and all event-level data stay in memory; only counts are returned.
import {lead6} from './lead6.js';
import {harmony6} from './harmony6.js';
import {ensemble6} from './ensemble6.js';
import {parseMML} from './arrange.js';
const Q=48,key=n=>n.pitch+'|'+n.start;
const valid=n=>Number.isInteger(n.pitch)&&n.pitch>=28&&n.pitch<=101&&n.duration>0;
const ticks=(time,bpm)=>12*Math.round(time*bpm/15);
function project(line,bpm){
 const events=[],removed={invalid:[],sameGrid:[]};
 for(const n of line){
  if(!valid(n)){removed.invalid.push(key(n));continue}
  const start=Math.max(0,ticks(n.start,bpm)),end=Math.max(start+12,ticks(n.start+n.duration,bpm)),last=events.at(-1);
  if(last&&last.start===start){
   if(last.end>=end){removed.sameGrid.push(key(n));continue}
   removed.sameGrid.push(last.id);events.pop();
  }else if(last&&last.end>start)last.end=start;
  events.push({id:key(n),pitch:n.pitch,start,end});
 }
 return {events,removed};
}
const encodedKey=(p,t)=>p+'|'+t;
function fromMML(mml,bpm){
 return parseMML(mml).map(n=>({pitch:n.pitch,start:Math.round(n.start*bpm*Q/60),end:Math.round((n.start+n.duration)*bpm*Q/60)}));
}
function inspectLine(line,mml,bpm){
 const p=project(line,bpm),actual=fromMML(mml,bpm),counts=new Map();
 for(const n of actual){const k=encodedKey(n.pitch,n.start);counts.set(k,(counts.get(k)||0)+1)}
 const survived=new Set(),missing=[];
 for(const n of p.events){const k=encodedKey(n.pitch,n.start),c=counts.get(k)||0;if(c){survived.add(n.id);counts.set(k,c-1)}else missing.push(n.id)}
 const unmatched=[...counts.values()].reduce((s,n)=>s+n,0);
 return {...p,actual,survived,missing,unmatched};
}
const overlap=(x,y)=>x.pitch===y.pitch&&Math.min(x.start+x.duration,y.end)>Math.max(x.start,y.start);
function one(cache,bpm){
 const lead=lead6(cache.raw,bpm,cache.evidence);
 const acc=harmony6(cache.rows,bpm,lead);
 const mmls=ensemble6(cache,bpm,bpm),stages=[lead,...acc].map((l,i)=>inspectLine(l,mmls[i],bpm));
 const selected=new Map(lead.map(n=>[key(n),n])),p=stages[0];
 const accomp=stages.slice(1).flatMap(s=>s.actual.map(n=>({...n,start:n.start*60/(bpm*Q),end:n.end*60/(bpm*Q)})));
 const summary={bpm,solo:false,raw:cache.raw.length,prepared:cache.evidence.events.length,selected:lead.length,gridProjection:p.events.length,invalid:p.removed.invalid.length,sameGridCollision:p.removed.sameGrid.length,encoded:p.actual.length,encodeMissing:p.missing.length,encodeUnmatched:p.unmatched,accompanimentEncoded:stages.slice(1).map(s=>s.actual.length),accompanimentProjectionMismatch:stages.slice(1).reduce((n,s)=>n+s.missing.length+s.unmatched,0)};
 return {selected,summary,trace:p,accomp};
}
export function diagnoseLeadTempo(cache,fromBpm=60,toBpm=120){
 if(!(fromBpm>0&&toBpm>0)||!cache?.evidence?.events||!cache?.rows)throw Error('cached source and two positive BPMs required');
 const a=one(cache,fromBpm),b=one(cache,toBpm),seen=new Map();
 for(const e of cache.evidence.events)seen.set(key(e.n),(seen.get(key(e.n))||0)+1);
 const lost={notSelected:0,invalid:0,sameGrid:0,encodeMissing:0,ambiguous:0,other:0},gained={notSelected:0,invalid:0,sameGrid:0,encodeMissing:0,ambiguous:0,other:0};
 function cross(x,y,bucket){
  let accompOverlap=0,unique=0;
  for(const id of x.trace.survived){
   if(y.trace.survived.has(id))continue;
   unique++;
   const n=x.selected.get(id);
   if(seen.get(id)!==1){bucket.ambiguous++;continue}
   if(!y.selected.has(id))bucket.notSelected++;
   else if(y.trace.removed.invalid.includes(id))bucket.invalid++;
   else if(y.trace.removed.sameGrid.includes(id))bucket.sameGrid++;
   else if(y.trace.missing.includes(id))bucket.encodeMissing++;
   else bucket.other++;
   if(y.accomp.some(e=>overlap(n,e)))accompOverlap++;
  }
  return {unique,accompanimentSamePitchOverlap:accompOverlap};
 }
 const loss=cross(a,b,lost),gain=cross(b,a,gained);
 return {from:a.summary,to:b.summary,lost:{...lost,...loss},gained:{...gained,...gain},duplicatePreparedKeyCount:[...seen.values()].filter(n=>n>1).length,accompanimentNote:'Same-pitch temporal overlap is evidence only, not identity or proof of migration; grid projection is checked against real parseMML output.'};
}
