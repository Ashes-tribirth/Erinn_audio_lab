// Only exchange concurrent notes when both still fit before the next onset.
// The register comes from the surrounding phrase, never a fixed pitch band.
export function exchange(lanes){
 const lead=lanes[0], cursors=lanes.map(()=>0);
 const decisions=[];
 for(let i=0;i<lead.length;i++){
  const n=lead[i], near=lead.slice(Math.max(0,i-6),i+7)
   .filter(x=>x!==n&&Math.abs(x.start-n.start)<=192).map(x=>x.pitch).sort((a,b)=>a-b);
  if(near.length<4)continue;
  const center=near[Math.floor(near.length/2)];
  const dist=x=>Math.abs(x.pitch-center);
  if(dist(n)<9||near.filter(p=>Math.abs(p-center)<=5).length<near.length*.55)continue;
  let best=null;
  for(let j=1;j<lanes.length;j++){
   const lane=lanes[j];
   while(cursors[j]<lane.length&&lane[cursors[j]].start<n.start)cursors[j]++;
   const k=cursors[j],x=lane[k];
   if(!x||x.start!==n.start||dist(x)>5||dist(x)>=dist(n)-5)continue;
   if(x.end>(lead[i+1]?.start??Infinity)||n.end>(lane[k+1]?.start??Infinity))continue;
   if(!best||dist(x)<dist(best.x))best={i,j,k,x,n};
  }
  if(best)decisions.push(best);
 }
 for(const {i,j,k,x,n} of decisions){lead[i]=x;lanes[j][k]=n}
 return decisions.length;
}
