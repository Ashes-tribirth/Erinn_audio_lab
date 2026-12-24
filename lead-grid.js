// Shared by the actual MML writer and aggregate projection diagnostic.
const key=n=>n.pitch+'|'+n.start;
const valid=n=>Number.isInteger(n.pitch)&&n.pitch>=28&&n.pitch<=101&&n.duration>0;
export function projectLine(line,bpm,refine=false){
 const ticks=s=>Math.max(0,12*Math.round(s*bpm/15));
 const fine=s=>Math.max(0,6*Math.round(s*bpm*2/15));
 const removed={invalid:[],sameGrid:[]},eligible=[],events=[];
 let refinedCells=0,refinedNotes=0;
 for(const n of line){
  if(valid(n))eligible.push(n);
  else removed.invalid.push(key(n));
 }
 function append(n,start,end){
  const id=key(n),last=events.at(-1);
  if(last&&last.start===start){
   if(last.end>=end){removed.sameGrid.push(id);return;}
   removed.sameGrid.push(last.id);events.pop();
  }else if(last&&last.end>start)last.end=start;
  events.push({id,pitch:n.pitch,start,end});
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
 return {events,removed,refinedCells,refinedNotes};
}
