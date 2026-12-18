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
   // A confounded harmonic can score almost as highly in the model as
   // the fundamental. Compare measured audio strength and overlap as
   // well as model confidence. Never merge equal pitches on timing alone.
   for(const offset of [12,19]){
    const lower=pitches.get(n.pitch-offset);if(!lower)continue;
    // Look back only as far as a lower-pitch event can still be sounding.
    // Lower-pitch detections of one source do not overlap one another.
    const end=n.start+n.duration;
    for(let i=Math.max(0,after(lower,n.start-.055)-1);i<lower.length&&lower[i].start<=n.start+.055;i++){
     const b=lower[i], lowerEnd=b.start+b.duration;
     if(b.duration<.12)continue;
     const difference=Math.abs(b.start-n.start);
     const shared=Math.min(end,lowerEnd)-Math.max(b.start,n.start);
     const weight=n.strength/b.strength, confidence=n.velocity/b.velocity;
     const original=difference<=.024&&shared>=Math.min(.14,n.duration*.75)&&lowerEnd+.036>=end&&confidence<.60&&weight<.70;
     const satellite=difference<=.055&&shared>=n.duration*.70&&b.duration>=n.duration*.90&&
      confidence<=1.07&&weight<(offset===12?.68:.50);
     const held=offset===12&&n.duration>=.060&&n.start-b.start>.055&&lowerEnd+.020>=end&&b.duration>=n.duration*2.20&&
      confidence<=1.10&&weight<.42;
     if(original||satellite||held){removed.add(n);break;}
    }
    if(removed.has(n))break;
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
