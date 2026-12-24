// Shared by the actual MML writer and aggregate projection diagnostic.
import {foldPitch} from './pitch-range.js';
const key=n=>n.pitch+'|'+n.start;
// undefined = unchanged accompaniment policy; null = lead without folding;
// a range object = the ordinary editor's opt-in per-note octave folding.
export function projectLine(line,bpm,refine=false,pitchRange=undefined){
 const ticks=s=>Math.max(0,12*Math.round(s*bpm/15));
 const fine=s=>Math.max(0,6*Math.round(s*bpm*2/15));
 const removed={invalid:[],sameGrid:[]},eligible=[],events=[];
 const invalidReasons={nonIntegerPitch:0,sourceMidiRange:0,unrepresentableMml:0,invalidTiming:0,accompanimentRange:0};
 const foldedIds=new Set();
 let refinedCells=0,refinedNotes=0;
 for(const n of line){
  const pitch=foldPitch(n.pitch,pitchRange);
  let reason=null;
  if(!Number.isInteger(n.pitch))reason='nonIntegerPitch';
  else if(n.pitch<0||n.pitch>127)reason='sourceMidiRange';
  else if(!Number.isFinite(n.start)||n.start<0||!Number.isFinite(n.duration)||n.duration<=0)reason='invalidTiming';
  else if(pitchRange===undefined&&(pitch<28||pitch>101))reason='accompanimentRange';
  else if(pitch<12||pitch>127)reason='unrepresentableMml';
  if(reason){removed.invalid.push(key(n));invalidReasons[reason]++;continue}
  eligible.push(n);
  if(pitch!==n.pitch)foldedIds.add(key(n));
 }
 function append(n,start,end){
  const id=key(n),last=events.at(-1);
  if(last&&last.start===start){
   if(last.end>=end){removed.sameGrid.push(id);return;}
   removed.sameGrid.push(last.id);events.pop();
  }else if(last&&last.end>start)last.end=start;
  // Source identity remains the original pitch and exact start. Folding
  // affects only the emitted pitch, never the event key or timing.
  events.push({id,pitch:foldPitch(n.pitch,pitchRange),start,end});
 }
 const groups=[];
 for(let i=0;i<eligible.length;){
  const start=ticks(eligible[i].start);
  let j=i+1;
  while(j<eligible.length&&ticks(eligible[j].start)===start)j++;
  // Refine only a colliding lead cell whose original attacks are
  // distinct on the 32nd-note grid. No finer grid or event shifting.
  const local=refine&&j-i>1&&eligible.slice(i,j).every((n,k)=>!k||fine(n.start)>fine(eligible[i+k-1].start));
  groups.push({i,j,start,local});
  i=j;
 }
 // Nearest rounding can put adjacent cells' boundary attacks on the
 // same fine tick. Reject both refinements before emitting any notes.
 const blocked=new Set();
 for(let k=1;k<groups.length;k++){
  const a=groups[k-1],b=groups[k];
  if(a.local&&b.local&&fine(eligible[a.j-1].start)>=fine(eligible[b.i].start)){
   blocked.add(k-1);blocked.add(k);
  }
 }
 for(let k=0;k<groups.length;k++){
  let {i,j,start,local}=groups[k];
  local=local&&!blocked.has(k);
  if(local){refinedCells++;refinedNotes+=j-i;}
  for(;i<j;i++){
   const n=eligible[i];
   const onset=local?fine(n.start):start;
   const end=Math.max(onset+(local?6:12),local?fine(n.start+n.duration):ticks(n.start+n.duration));
   append(n,onset,end);
  }
 }
 return {events,removed,refinedCells,refinedNotes,invalidReasons,foldedCount:events.filter(n=>foldedIds.has(n.id)).length,outOfRange:events.some(n=>n.pitch<28||n.pitch>101)};
}
