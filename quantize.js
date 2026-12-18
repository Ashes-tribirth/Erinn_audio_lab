// Fit separated attacks to one shared straight grid. Each source onset
// gets one common destination across all parts. If a passage is too dense
// to fit within one subdivision of the source, retain the old safer fallback.
function strictStraight(voices,step){
 const incoming=new Map(), outgoing=new Map();
 for(const {events} of voices){
  let last=null;
  for(const {start} of events){
   if(!incoming.has(start)){incoming.set(start,new Set());outgoing.set(start,new Set());}
   if(last!==null){
    if(start<=last)return false;
    incoming.get(start).add(last);outgoing.get(last).add(start);
   }
   last=start;
  }
 }
 const starts=[...incoming.keys()].sort((a,b)=>a-b);
 const latest=new Map(), chosen=new Map();
 const nearest=t=>Math.round(t/step)*step;
 for(let i=starts.length-1;i>=0;i--){
  const t=starts[i];
  let max=Math.floor((t+step)/step)*step;
  for(const n of outgoing.get(t))max=Math.min(max,latest.get(n)-step);
  latest.set(t,max);
 }
 for(const t of starts){
  let min=Math.max(0,Math.ceil((t-step)/step)*step);
  for(const n of incoming.get(t))min=Math.max(min,chosen.get(n)+step);
  if(min>latest.get(t))return false;
  chosen.set(t,Math.min(latest.get(t),Math.max(min,nearest(t))));
 }
 for(const {events} of voices){
  for(let i=0;i<events.length;i++){
   const n=events[i], next=events[i+1], sourceStart=n.start, sourceEnd=n.end;
   const cap=next?chosen.get(next.start):Infinity;
   n.start=chosen.get(sourceStart);
   let end=chosen.get(sourceEnd)??nearest(sourceEnd);
   if(next && next.start-sourceEnd<step)end=cap;
   n.end=Math.min(cap,Math.max(n.start+step,end));
  }
 }
 return true;
}

// Quantize only after voice allocation, preserving pitch and each attack.
export function tidyRhythm(voices, mode, beatTicks=48) {
  const standard=mode==='standard';
  if(!standard && mode!=='beats' && mode!=='tidy')return;
  const bar=4*beatTicks, straight=beatTicks/4, triplet=beatTicks/6;
  if(standard&&Number.isInteger(straight)&&straight>=6&&strictStraight(voices,straight))return;
  const tolerance=standard?straight/2:mode==='tidy'?6:4;
  const points=new Map();
  for(const {events} of voices)for(const {start,end} of events)for(const tick of [start,end]){
    const measure=Math.floor(tick/bar), set=points.get(measure)??new Set();
    set.add(tick);points.set(measure,set);
  }
  const steps=new Map(), rounded=new Map();
  const near=(t,step)=>Math.round(t/step)*step;
  function evidenceFor(set){
    let regular=0,tuplet=0,tripletEvidence=0,straightEvidence=0;
    for(const t of set){
      const dr=Math.abs(t-near(t,straight)),dt=Math.abs(t-near(t,triplet));
      regular+=dr;tuplet+=dt;
      if(dt<=2&&dr>=dt+2)tripletEvidence++;
      if(dr<=2&&dt>=dr+2)straightEvidence++;
    }
    return {regular,tuplet,tripletEvidence,straightEvidence};
  }
  for(const [measure,set] of points){
    if(standard){
      for(const t of set)if(t%straight!==0)rounded.set(t,near(t,straight));
      continue;
    }
    const barFit=evidenceFor(set), local=new Map();
    const step=barFit.tripletEvidence>=2&&barFit.tuplet+2<barFit.regular?triplet:straight;
    steps.set(measure,step);
    for(const t of set){
      const beat=Math.floor(t/beatTicks), pointsInBeat=local.get(beat)??[];
      pointsInBeat.push(t);local.set(beat,pointsInBeat);
    }
    for(const pointsInBeat of local.values()){
      const fit=evidenceFor(pointsInBeat);
      const beatStep=fit.tripletEvidence>=2&&fit.tuplet+2<fit.regular?triplet
        :fit.straightEvidence>=2&&fit.regular+2<fit.tuplet?straight:step;
      for(const t of pointsInBeat){
        // Preserve exact straight and triplet boundaries even in a mixed bar.
        if(t%straight===0||t%triplet===0)continue;
        const n=near(t,beatStep);
        if(Math.abs(t-n)<=tolerance&&t!==n)rounded.set(t,n);
      }
    }
  }
  // Revert conflicting changes to shared boundaries across all voices.
  const target=t=>rounded.get(t)??t;
  const representable=t=>t>=3&&t!==5;
  const constraints=[], byTick=new Map();
  const add=(a,b,isGap)=>{
    const edge={a,b,isGap};constraints.push(edge);
    for(const tick of [a,b]){
      if(!rounded.has(tick))continue;
      const incident=byTick.get(tick)??[];
      incident.push(edge);byTick.set(tick,incident);
    }
  };
  const finish=voices.reduce((last,v)=>Math.max(last,v.events.at(-1)?.end??0),0);
  for(const {events} of voices){
    if(!events.length)continue;
    add(events.at(-1).end,finish,true);
    let previous=0;
    for(const {start,end} of events){
      add(previous,start,true);add(start,end,false);previous=end;
    }
  }
  for(let i=0;i<constraints.length;i++){
    const {a,b,isGap}=constraints[i],n=target(b)-target(a);
    if((isGap&&n===0)||representable(n))continue;
    for(const tick of [a,b]){
      if(rounded.delete(tick))for(const edge of byTick.get(tick)??[])constraints.push(edge);
    }
  }
  for(const {events} of voices)for(let i=0;i<events.length;i++){
    const event=events[i];
    event.start=target(event.start);event.end=target(event.end);
    if((!standard&&mode!=='tidy')||i+1===events.length)continue;
    // Bridge a tiny gap after a held note but retain the next attack.
    const next=target(events[i+1].start),gap=next-event.end;
    const step=steps.get(Math.floor(event.start/bar))??straight;
    if(gap>0 && (standard?gap<straight:gap<=beatTicks/8 && event.end-event.start>=step))event.end=next;
  }
}

// Audio transcription can leave a tiny overlapping release on each note of
// a monophonic phrase. Only clean a repeated pattern, before voice allocation.
// A substantial overlap, near-simultaneous attack, or second track is a veto.
export function trimReleaseBleed(notes,mode){
  if((mode!=='standard'&&mode!=='beats'&&mode!=='tidy')||notes.length<4)return notes;
  const sorted=notes.map((note,index)=>({note,index})).sort((a,b)=>a.note.start-b.note.start);
  const track=sorted[0].note.track, trims=[];
  if(sorted.some(({note:n})=>n.track!==track||!Number.isFinite(n.start)||!Number.isFinite(n.duration)||n.duration<=0))return notes;
  for(let i=0;i+1<sorted.length;i++){
    const {note:n,index}=sorted[i], next=sorted[i+1].note;
    const duration=next.start-n.start, overlap=n.duration-duration;
    if(duration<.08)return notes;
    if(overlap<=.001)continue;
    if(overlap>Math.min(.045,.20*duration,.20*next.duration))return notes;
    trims.push([index,duration]);
  }
  if(mode==='standard'?trims.length<2:trims.length<3||trims.length<(notes.length-1)*.6)return notes;
  const result=notes.slice();
  for(const [index,duration] of trims)result[index]={...notes[index],duration};
  return result;
}


// Only combine a quiet audio continuation which Basic Pitch did not mark
// as a separate attack. Unknown or confirmed attacks always remain distinct.
export function joinWeakTails(notes,bpm){
  const step=15/bpm, byPitch=new Map(), updates=new Map(), removed=new Set();
  for(const n of [...notes].sort((a,b)=>a.start-b.start)){
    if(!Number.isFinite(n.start)||!Number.isFinite(n.duration)||n.duration<=0)continue;
    let group=byPitch.get(n.track);
    if(!group)byPitch.set(n.track,group=new Map());
    const prior=group.get(n.pitch), current=updates.get(prior)??prior;
    const end=n.start+n.duration, previousEnd=current?current.start+current.duration:Infinity;
    if(current && current.onsetConfirmed===true && n.onsetConfirmed===false &&
       n.duration<step && n.velocity>0 && n.velocity<current.velocity*.65 &&
       Number.isFinite(n.strength) && n.strength>0 && n.strength<current.strength*.65 &&
       n.start>=previousEnd-1e-7 && n.start-previousEnd<step && end>previousEnd){
      updates.set(prior,{...current,duration:end-current.start});removed.add(n);
    }else group.set(n.pitch,n);
  }
  return removed.size?notes.filter(n=>!removed.has(n)).map(n=>updates.get(n)??n):notes;
}
