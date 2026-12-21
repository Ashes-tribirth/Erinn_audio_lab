// A stem-only guard using the existing 10ms mean-square envelope.
// Relative RMS thresholds, not an absolute gain or song-position cutoff.
export function filterSunoEnergy(notes,bins) {
 if(!bins?.length) return {notes,removed:[]};
 const clean=x=>Number.isFinite(x)&&x>0?x:0;
 const ordered=Array.from(bins,clean).filter(x=>x>0).sort((a,b)=>a-b);
 const ref=ordered[Math.floor(.90*(ordered.length-1))]??0;
 if(!ref)return {notes,removed:[]};
 const median=(a,b)=>{
  const lo=Math.max(0,a),hi=Math.min(bins.length,Math.max(0,b));
  if(hi<=lo)return 0;
  const v=Array.from(bins.slice(lo,hi),clean).sort((x,y)=>x-y);
  return v[Math.floor(v.length/2)]??0;
 };
 const kept=[],removed=[];
 for(const n of notes){
  if(!Number.isFinite(n.start)||!Number.isFinite(n.duration)||n.duration<=0){kept.push(n);continue;}
  const start=Math.max(0,Math.floor(n.start*100));
  const end=Math.min(bins.length,Math.ceil((n.start+n.duration)*100));
  if(end<=start){removed.push(n);continue;}
  let strong=0,rise=0,run=0;
  const floor=median(start-16,start-3);
  for(let i=start;i<end;i++){
   const e=clean(bins[i]);
   if(e>=ref*.0025)strong++;
   const early=i<start+12;
   if(early&&e>=Math.max(ref*.000225,floor*9))rise=Math.max(rise,++run);
   else run=0;
  }
  const sustained=strong>=Math.min(end-start,Math.max(2,Math.ceil((end-start)*.18)));
  const weakAttack=rise>=Math.min(3,end-start);
  (sustained||weakAttack?kept:removed).push(n);
 }
 return {notes:kept,removed};
}
