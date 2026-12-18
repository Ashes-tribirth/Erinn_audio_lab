// Optional Basic Pitch cleanup. A quiet, very short overtone candidate
// must be contained in a much stronger note from the very same source.
export function suppressGhosts(notes,enabled=false,restored=new Set()){
 if(!enabled)return {notes,removed:[]};
 const bySource=new Map();
 for(const n of notes){
  if(typeof n.track!=='string'||!n.track||/^(?:lead|bass):|\b(?:melody|vocals?|lead|bass)\b|主旋律|ボーカル|低音/i.test(n.track))continue;
  if(!Number.isFinite(n.start)||!Number.isFinite(n.duration)||!Number.isFinite(n.velocity)||!Number.isFinite(n.strength)||n.strength<=0||n.velocity<=0||!Number.isInteger(n.pitch))continue;
  let pitches=bySource.get(n.track);if(!pitches)bySource.set(n.track,pitches=new Map());
  let same=pitches.get(n.pitch);if(!same)pitches.set(n.pitch,same=[]);same.push(n);
 }
 const removed=new Set();
 for(const pitches of bySource.values()){
  for(const list of pitches.values())list.sort((a,b)=>a.start-b.start);
  for(const [pitch,list] of pitches)for(const n of list){
   if(restored.has(n)||!(n.duration>0&&n.duration<.060))continue;
   for(const offset of [12,19]){
    const lower=pitches.get(pitch-offset);if(!lower)continue;
    let lo=0,hi=lower.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(lower[mid].start<n.start-.024)lo=mid+1;else hi=mid;}
    for(let i=lo;i<lower.length&&lower[i].start<=n.start+.004;i++){
     const b=lower[i];
     if(b.duration>=.12&&b.start+b.duration>=n.start+n.duration&&n.velocity<b.velocity*.60&&n.strength<b.strength*.35){removed.add(n);break;}
    }
   }
 }
 }
 return {notes:removed.size?notes.filter(n=>!removed.has(n)):notes,removed:notes.filter(n=>removed.has(n))};
}
