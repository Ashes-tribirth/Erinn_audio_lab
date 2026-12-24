// Private diagnostic of two existing MML files; compare melodic transitions, not note generation or editing.
import fs from 'node:fs';import{readReferenceMML}from'./reference-reader.mjs';
const [refPath,otherPath,beginText,endText,tempoText]=process.argv.slice(2);
const begin=Number(beginText),end=Number(endText),alternate=Number(tempoText);
if(!refPath||!otherPath||!Number.isFinite(begin)||begin<0||!Number.isFinite(end)||end<=begin||!Number.isFinite(alternate)||alternate<=0)throw Error('usage: reference.mml other.mml beginSec endSec alternateTempo');
const ref=readReferenceMML(fs.readFileSync(refPath,'utf8'))[0],candidate=readReferenceMML(fs.readFileSync(otherPath,'utf8'))[0];
const SCALE=100;
function transitions(notes,ratio){return notes.filter(n=>n.velocity>0).map((n,i,a)=>({start:n.start*ratio,end:(n.start+n.duration)*ratio,pitch:n.pitch,interval:i?n.pitch-a[i-1].pitch:null,gap:i?Math.max(0,(n.start-a[i-1].start-a[i-1].duration)*ratio):null})).filter(n=>n.start>=begin&&n.start<end);}
function matched(r,c,tol){
 let pairs=[],i=0,j=0;
 while(i<r.length&&j<c.length){let d=r[i].start-c[j].start;if(d < -tol-1e-9)i++;else if(d >tol+1e-9)j++;else {pairs.push([r[i],c[j]]);i++;j++}}
 let usable=pairs.filter(([a,b])=>a.interval!==null&&b.interval!==null);
 let direc=usable.filter(([a,b])=>Math.sign(a.interval)===Math.sign(b.interval)).length;
 let exact=usable.filter(([a,b])=>a.interval===b.interval).length;
 let classEqual=usable.filter(([a,b])=>((a.interval-b.interval)%12+12)%12===0).length;
 const dirs=[-1,0,1],n=usable.length;
 let chance=n?dirs.reduce((s,d)=>s+usable.filter(([a])=>Math.sign(a.interval)===d).length*usable.filter(([,b])=>Math.sign(b.interval)===d).length/n,0):0;
 return {matchedOnsets:pairs.length,transitionsCompared:n,directionAgree:direc,expectedDirectionAgreeIndependentMarginals:Math.round(100*chance)/100,exactIntervalAgree:exact,intervalClassAgree:classEqual,pitchAgree:pairs.filter(([a,b])=>a.pitch===b.pitch).length,pitchClassAgree:pairs.filter(([a,b])=>(a.pitch-b.pitch)%12===0).length};
}
function grid(notes,ratio){
 const N=Math.ceil((end-begin)*SCALE),out=new Int16Array(N);out.fill(-1);
 for(const n of notes){if(n.velocity===0)continue;let a=Math.max(0,Math.ceil((n.start*ratio-begin)*SCALE-.5)),b=Math.min(N,Math.ceil(((n.start+n.duration)*ratio-begin)*SCALE-.5));if(b>a)out.fill(n.pitch,a,b)}
 return out;
}
function state(a,b){let both=0,missing=0,extra=0,quiet=0,exact=0,pc=0;
 for(let i=0;i<a.length;i++){if(a[i]>=0&&b[i]>=0){both++;if(a[i]===b[i])exact++;if((a[i]-b[i])%12===0)pc++;}else if(a[i]>=0)missing++;else if(b[i]>=0)extra++;else quiet++;}
 return {bothSoundS:both/SCALE,missingReferenceSoundS:missing/SCALE,extraCandidateSoundInReferenceRestS:extra/SCALE,bothRestS:quiet/SCALE,exactPitchS:exact/SCALE,pitchClassS:pc/SCALE};
}
function evaluate(ratio){const a=transitions(ref.notes,ratio),b=transitions(candidate.notes,1);return {refTempo:ref.initialTempo/ratio,candidateTempo:candidate.initialTempo,refOnsets:a.length,candidateOnsets:b.length,refRepeats:a.filter(x=>x.interval===0).length,candidateRepeats:b.filter(x=>x.interval===0).length,refBigLeaps:a.filter(x=>Math.abs(x.interval)>=12).length,candidateBigLeaps:b.filter(x=>Math.abs(x.interval)>=12).length,onsetMatch50ms:matched(a,b,.05),onsetMatch125ms:matched(a,b,.125),states:state(grid(ref.notes,ratio),grid(candidate.notes,1))};}
console.log(JSON.stringify({intervalSeconds:[begin,end],native:evaluate(1),alternate:evaluate(ref.initialTempo/alternate),referenceIsNotGroundTruth:true},null,2));
