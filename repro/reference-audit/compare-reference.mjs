// Compare existing authorized MML, aggregate only. No note generation or event output.
import fs from 'node:fs';
import {readReferenceMML,parsePart} from './reference-reader.mjs';
const round=x=>Math.round(x*1000)/1000;
function stats(p){
 const n=p.notes, pitches=n.map(e=>e.pitch).sort((a,b)=>a-b),median=pitches.length?(pitches[(pitches.length-1)>>1]+pitches[pitches.length>>1])/2:null;
 return {chars:p.chars,notes:n.length,restTokens:p.rests,numericNotes:p.numeric,duration:round(p.duration),soundingSec:round(n.reduce((s,e)=>s+e.duration,0)),shortLe125ms:n.filter(e=>e.duration<=.125+1e-8).length,samePitchReattacks250ms:n.slice(1).filter((e,i)=>e.pitch===n[i].pitch&&e.start-n[i].start<=.25000001).length,medianPitch:median,under60Pct:n.length?round(100*n.filter(e=>e.pitch<60).length/n.length):null,leapsGe12:n.slice(1).filter((e,i)=>Math.abs(e.pitch-n[i].pitch)>=12).length}
}
function compare(ref,candidate){
 const seconds=[ref.duration,candidate.duration].reduce((a,b)=>Math.max(a,b)), N=Math.ceil(seconds*100)
 const frame=p=>{const arr=new Int16Array(N);arr.fill(-1);for(const e of p.notes){const lo=Math.max(0,Math.ceil(e.start*100-.5)),hi=Math.min(N,Math.ceil((e.start+e.duration)*100-.5));arr.fill(e.pitch,lo,hi)}return arr}
 const a=frame(ref),b=frame(candidate),n={match:0,refOnly:0,candidateOnly:0,wrongPitch:0,bothSilent:0}
 let sameClassWrong=0,octaveDelta={};
 for(let i=0;i<N;i++){if(a[i]>=0&&b[i]>=0&&a[i]!==b[i]&&(a[i]-b[i])%12===0){sameClassWrong++;const delta=b[i]-a[i];octaveDelta[delta]=(octaveDelta[delta]??0)+1;}if(a[i]===b[i])n[a[i]<0?'bothSilent':'match']++;else if(b[i]<0)n.refOnly++;else if(a[i]<0)n.candidateOnly++;else n.wrongPitch++}
 for(const k of Object.keys(n))n[k]/=100
 const matches=tol=>{let count=0;const pitches=new Set(ref.notes.map(e=>e.pitch));for(const p of pitches){const x=ref.notes.filter(e=>e.pitch===p),y=candidate.notes.filter(e=>e.pitch===p);let i=0,j=0;while(i<x.length&&j<y.length){const d=x[i].start-y[j].start;if(d < -tol-1e-9)i++;else if(d > tol+1e-9)j++;else {count++;i++;j++}}}return count}
 const refSound=n.match+n.refOnly+n.wrongPitch;const candSound=n.match+n.candidateOnly+n.wrongPitch;
 return {frameSeconds:n,samePitchClassDifferentOctaveSeconds:sameClassWrong/100,octaveDeltaSeconds:Object.fromEntries(Object.entries(octaveDelta).map(([k,v])=>[k,v/100])),framePrecision:round(n.match/candSound),frameRecall:round(n.match/refSound),frameF1:round(2*n.match/(refSound+candSound)),onsetMatch50ms:matches(.05),onsetMatch125ms:matches(.125)}
}
// Accompaniment aggregate across lanes; track identity not assumed; distinct pitch-time pairs.
function compareBacking(ref,candidate,ratio=1){
 const N=Math.ceil(Math.max(...ref.map(v=>v.duration*ratio),...candidate.map(v=>v.duration))*100)
 const frame=(parts,r)=>{const arr=Array.from({length:N},()=>new Set());for(const p of parts)for(const e of p.notes){const lo=Math.max(0,Math.ceil(e.start*r*100-.5)),hi=Math.min(N,Math.ceil((e.start+e.duration)*r*100-.5));for(let i=lo;i<hi;i++)arr[i].add(e.pitch)}return arr}
 const a=frame(ref,ratio),b=frame(candidate,1);let exact=0,refOnly=0,candOnly=0,refPitchClassSupported=0,refTotal=0;
 for(let i=0;i<N;i++){const chroma=new Set([...b[i]].map(p=>p%12));for(const p of a[i]){refTotal++;if(b[i].has(p))exact++;else refOnly++;if(chroma.has(p%12))refPitchClassSupported++}for(const p of b[i])if(!a[i].has(p))candOnly++}
 return {exactPitchSeconds:exact/100,referenceOnlyPitchSeconds:refOnly/100,candidateOnlyPitchSeconds:candOnly/100,referencePitchClassSupportSeconds:refPitchClassSupported/100,referencePitchSeconds:refTotal/100,frameF1:round(2*exact/(2*exact+refOnly+candOnly))}
}
const retempo=(p,ratio)=>({...p,duration:p.duration*ratio,notes:p.notes.map(n=>({...n,start:n.start*ratio,duration:n.duration*ratio}))});
const [refPath,...paths]=process.argv.slice(2);const r=readReferenceMML(fs.readFileSync(refPath,'utf8'));
const result={reference:r.map(stats),candidates:[]};
for(const path of paths){let source=fs.readFileSync(path,'utf8'),p;
 if(source.trim().startsWith('{')){const doc=JSON.parse(source);p=doc.parts.map(t=>parsePart(t,doc.trace?.bpm??82))}
 else p=readReferenceMML(source);
 result.candidates.push({name:path.split('/').at(-1),parts:p.map(stats),melodyVersusReference:compare(r[0],p[0]),referenceAt81BPM:compare(retempo(r[0],82/81),p[0]),backingVersusReference:compareBacking(r.slice(1),p.slice(1)),backingReferenceAt81:compareBacking(r.slice(1),p.slice(1),82/81)})
}
console.log(JSON.stringify(result,null,2))
