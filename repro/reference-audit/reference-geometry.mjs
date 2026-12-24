// Diagnostic only: parse a user-owned existing score, compare role frequency geometry; no generation or editing.
import fs from 'node:fs';
import {readReferenceMML} from './reference-reader.mjs';
const [src,beginText,endText,tempoText]=process.argv.slice(2);
const begin=Number(beginText),end=Number(endText),alternateTempo=Number(tempoText);
if(!src||!Number.isFinite(begin)||begin<0||!Number.isFinite(end)||end<=begin||!Number.isFinite(alternateTempo)||alternateTempo<=0)throw Error('usage: node reference-geometry.mjs private-reference.mml beginSeconds endSeconds alternateTempo');
const parts=readReferenceMML(fs.readFileSync(src,'utf8'));
const fps=100,sr=22050,nfft=8192,binWidth=sr/nfft;
const freq=p=>440*2**((p-69)/12);
const pct=(n,d)=>d?Math.round(100000*n/d)/1000:null;
const median=a=>{if(!a.length)return null;let x=[...a].sort((a,b)=>a-b),m=Math.floor(x.length/2);return x.length%2?x[m]:(x[m-1]+x[m])/2};
function partGrid(notes,ratio,N,start){
 const grid=new Int16Array(N);grid.fill(-1);
 for(const n of notes){if(n.velocity===0)continue;const a=Math.max(0,Math.ceil((n.start*ratio-start)*fps-.5)),b=Math.min(N,Math.ceil(((n.start+n.duration)*ratio-start)*fps-.5));if(b>a)grid.fill(n.pitch,a,b)}
 return grid;
}
function calc(begin,end,ratio){
 const N=Math.round((end-begin)*fps);const grids=parts.map(p=>partGrid(p.notes,ratio,N,begin));
 let lead=0,rest=0,accompOnLead=0,accompOnRest=0,exact=0,pc=0,fundCollision=0,allHarmonicCollision=0,partialOverlap=[0,0,0,0,0],leadRestAllAccompaniment=0;
 const restCounts=[],activeCounts=[],restSpan=[];let cur=0,ac=0;
 for(let i=0;i<N;i++){
  const p=grids[0][i],a=[...new Set(grids.slice(1).map(g=>g[i]).filter(v=>v>=0))];
  if(p<0){rest++;restCounts.push(a.length);cur++;if(a.length){accompOnRest++;ac++}continue}
  if(cur){restSpan.push([cur,ac]);if(ac===cur)leadRestAllAccompaniment++;cur=ac=0}
  lead++;activeCounts.push(a.length);if(a.length)accompOnLead++;if(a.includes(p))exact++;
  if(a.some(q=>q%12===p%12))pc++;
  const f=freq(p),others=a.flatMap(q=>Array.from({length:8},(_,j)=>freq(q)*(j+1)));
  const overlaps=Array.from({length:4},(_,j)=>others.some(h=>Math.abs(h-f*(j+1))<=binWidth));
  if(overlaps[0])fundCollision++;const c=overlaps.filter(Boolean).length;partialOverlap[c]++;if(c===4)allHarmonicCollision++;
 }
 if(cur){restSpan.push([cur,ac]);if(ac===cur)leadRestAllAccompaniment++}
 return {referenceTempo:parts[0].initialTempo/ratio,interval:[begin,end],leadActiveS:lead/fps,leadRestS:rest/fps,
  accompanimentDuringLeadPct:pct(accompOnLead,lead),accompanimentDuringLeadRestS:accompOnRest/fps,accompanimentDuringLeadRestPct:pct(accompOnRest,rest),
  leadRestRuns:restSpan.length,leadRestRunsFullyAccompanied:leadRestAllAccompaniment,accompanimentDistinctPitchesMedianDuringLead:median(activeCounts),accompanimentDistinctPitchesMedianDuringRest:median(restCounts),
  sameExactMidiPct:pct(exact,lead),samePitchClassPct:pct(pc,lead),fundamentalCollisionWithinOneFFTBinPct:pct(fundCollision,lead),allFirst4HarmonicsCollisionPct:pct(allHarmonicCollision,lead),partialOverlapHistogramPercent:partialOverlap.map(x=>pct(x,lead)),
  assumptions:{accompanimentHarmonics:8,melodyHarmonics:4,binWidthHz:binWidth,frequencyGeometryOnly:true,notAcousticTruth:true}};
}
const full=Math.max(...parts.map(p=>p.duration));
console.log(JSON.stringify({parts:parts.length,fullNative:calc(0,full,1),segmentNative:calc(begin,end,1),segmentAlternate:calc(begin,end,parts[0].initialTempo/alternateTempo)},null,2));
