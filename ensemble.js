// Cluster staggered chord attacks for role decisions only. Keep original times.
export function ensemble(notes){
 const sorted=notes.slice().sort((a,b)=>a.start-b.start),groups=[];
 for(const n of sorted){
  if(!groups.length||n.start-groups.at(-1)[0].start>.06)groups.push([]);
  groups.at(-1).push(n);
 }
 const candidates=groups.map(group=>{
  const sorted=group.slice().sort((a,b)=>a.pitch-b.pitch);
  const bass=sorted.length>1&&sorted[1].pitch-sorted[0].pitch>=8&&sorted[0].duration>=.25?sorted.shift():null;
  sorted.sort((a,b)=>b.strength-a.strength);
  const lead=sorted.length>=2&&sorted[0].strength>1.6*sorted[1].strength&&sorted[0].duration>.15?sorted[0]:null;
  return {bass,lead};
 });
 const anchors=candidates.filter(c=>c.lead);
 if(anchors.length<4||anchors.length<groups.length*.5)return notes;
 const center=anchors.map(c=>c.lead.pitch).sort((a,b)=>a-b)[Math.floor(anchors.length/2)];
 return groups.flatMap((group,i)=>{
  const {bass,lead}=candidates[i];
  const pick=lead??group.filter(n=>n!==bass&&Math.abs(n.pitch-center)<=7).sort((a,b)=>b.strength-a.strength)[0];
  return group.map(n=>({...n,track:n===pick?'lead:ensemble':n===bass?'bass:ensemble':'other:ensemble'}));
 });
}
