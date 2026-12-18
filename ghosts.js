// The comparison is limited to detected notes from one audio source. MIDI
// and labelled stems are never passed to this default audio cleanup.
export function suppressGhosts(notes,enabled=false,restored=new Set()){
 if(!enabled)return {notes,removed:[]};
 const bySource=new Map();
 for(const n of notes){
  if(typeof n.track!=='string'||!n.track||/^(?:lead|bass):/i.test(n.track))continue;
  if(!Number.isFinite(n.start)||!(n.duration>0)||!(n.velocity>0)||!(n.strength>0)||
     !Number.isFinite(n.duration)||!Number.isFinite(n.velocity)||!Number.isFinite(n.strength)||!Number.isInteger(n.pitch))continue;
  let pitches=bySource.get(n.track);if(!pitches)bySource.set(n.track,pitches=new Map());
  let same=pitches.get(n.pitch);if(!same)pitches.set(n.pitch,same=[]);same.push(n);
 }
 const removed=new Set();
 for(const pitches of bySource.values()){
  const ordered=[...pitches.values()].flat().sort((a,b)=>a.start-b.start);
  for(const list of pitches.values())list.sort((a,b)=>a.start-b.start);
  const after=(list,t)=>{let lo=0,hi=list.length;while(lo<hi){const mid=(lo+hi)>>>1;if(list[mid].start<t)lo=mid+1;else hi=mid;}return lo};
  for(const n of ordered){
   if(restored.has(n))continue;
   // Near-synchronous, weaker higher notes are harmonic candidates even
   // when held. The energy ratio veto protects real strong octave doubling.
   for(const offset of [12,19]){
    const lower=pitches.get(n.pitch-offset);if(!lower)continue;
    for(let i=after(lower,n.start-.024);i<lower.length&&lower[i].start<=n.start+.024;i++){
     const b=lower[i];
     const shared=b.start<=n.start?Math.min(n.duration,b.start+b.duration-n.start):Math.min(b.duration,n.start+n.duration-b.start);
     if(b.duration>=.12&&shared>=Math.min(.14,n.duration*.75)&&b.start+b.duration+.036>=n.start+n.duration&&
        n.velocity<b.velocity*.60&&n.strength<b.strength*.70){removed.add(n);break;}
    }
   }
   // Separate transient rule: no credible onset and a much quieter short
   // sound beside a stronger musical event. Keep isolated grace notes.
   if(!removed.has(n)&&n.duration<.060&&n.onsetConfirmed!==true){
    for(let i=after(ordered,n.start-.20);i<ordered.length&&ordered[i].start<=n.start+.20;i++){
     const b=ordered[i];
     if(b.duration>=.105&&n.velocity<b.velocity*.60&&n.strength<b.strength*.35){removed.add(n);break;}
    }
   }
  }
 }
 return {notes:removed.size?notes.filter(n=>!removed.has(n)):notes,removed:notes.filter(n=>removed.has(n))};
}
