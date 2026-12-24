// Goertzel analysis around the boundary of two successive detections.
// Use target-band gain, a valley, or an abrupt phase break independently
// of the model's onset score. No audio samples are retained by the cache.
function attackProbe(mono,rate){
 const size=Math.round(.044*rate);
 const window=Float32Array.from({length:size},(_,i)=>.5-.5*Math.cos(i*2*Math.PI/size));
 return n=>{
  const w=2*Math.PI*440*2**((n.pitch-69)/12)/rate,c=Math.cos(w),s=Math.sin(w);
  function probe(dt){
   const a=Math.round((n.start+dt)*rate)-(size>>1);
   let y=0,z=0;
   for(let j=0;j<size;j++){
    const t=window[j]*(mono[a+j]||0)+2*c*y-z;
    z=y;y=t;
   }
   const re=y-c*z,im=s*z;
   return {a,re,im,mag:Math.hypot(re,im)};
  }
  const before=probe(-.044),after=probe(.044),center=probe(0);
  const theta=w*(after.a-before.a);
  const phase=(Math.cos(theta)*(before.re*after.re+before.im*after.im)+Math.sin(theta)*(before.re*after.im-before.im*after.re))/(before.mag*after.mag+1e-12);
  return after.mag>1e-6*size&&(after.mag>before.mag*1.6||
   center.mag<Math.min(before.mag,after.mag)*.55||
   (phase<.15&&center.mag<.8*after.mag&&n.onsetConfirmed));
 };
}
export function prepareLead6(notes,mono,rate=22050){
 const probe=mono?.length?attackProbe(mono,rate):null;
 const list=notes.filter(n=>Number.isFinite(n.start)&&n.start>=0&&Number.isFinite(n.duration)&&n.duration>0&&Number.isInteger(n.pitch))
  .sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
 const last=new Map(),events=[];
 for(const n of list){
  const prev=last.get(n.pitch),gap=prev?n.start-prev.end:Infinity;
  // A resolved phrase break starts a new note. Inside a phrase, the
  // detector's onset confidence alone cannot retrigger an audible pitch.
  const attack=gap>.25||(probe?probe(n):gap>.095||n.onsetConfirmed===true);
  if(prev&&!attack&&gap<=.025){
   prev.end=Math.max(prev.end,n.start+n.duration);
   continue;
  }
  const item={n,end:n.start+n.duration,attack};
  events.push(item);
  last.set(n.pitch,item);
 }
 const pitches=events.map(e=>e.n.pitch).sort((a,b)=>a-b);
 const q=f=>pitches[Math.floor(f*(pitches.length-1))]||0;
 let maxEnd=-1,overlap=0;
 for(const e of events){
  if(e.n.start<maxEnd-.045)overlap++;
  maxEnd=Math.max(maxEnd,e.end);
 }
 const poly=overlap>events.length*.18;
 const center=q(.89);
 // Register is relative to this recording. A low solo has no penalty.
 const width=poly?Math.min(14,(center-q(.15))*.42):0;
 return {events,center,width};
}

// Semi-Markov Viterbi. A predecessor can be a sounding event or a rest.
// Long rests forget the previous register. Short rests retain pitch context
// so an octave hop cannot be made cheap by inserting one silent frame.
export function lead6(notes,bpm,source,rate=22050){
 const {events,center,width}=source?.events?source:prepareLead6(notes,source,rate);
 const beat=60/bpm,horizon=Math.max(.65,beat*1.5);
 const rest={score:0,prev:null},states=[];
 let silent=rest,first=0,best=rest;
 for(const event of events){
  const {n,end,attack}=event;
  while(first<states.length&&states[first].end+horizon<n.start){
   if(states[first].score>silent.score)silent=states[first];
   first++;
  }
  const d=end-n.start;
  const weight=Math.min(2.5,d/Math.min(.22,beat*.35));
  const register=width?Math.min(2,Math.max(0,center-n.pitch-4)/width):0;
  const quality=.82*(n.velocity??.5)+.23*(n.onsetConfirmed?1:0)+Math.min(.25,(n.strength||0)*2);
  // In mixtures, a rest competes against each candidate, including
  // velocity-only detections. A continuous solo keeps its own register.
  const background=width ? .22+(n.onsetConfirmed?0:.35)+.35*register : 0;
  const reward=weight*(.59+quality-register*1.26-background)-Math.max(0,.1-d)*4;
  // Entering from rest without a model attack should be less likely in
  // a mixture than continuing an existing line. Never apply to a solo.
  const entry=width&&!n.onsetConfirmed ? .35 : 0;
  let prev=silent,score=silent.score-entry;
  for(let i=first;i<states.length;i++){
   const p=states[i],gap=n.start-p.end;
   if(n.start-p.n.start<.045)continue;
   const jump=Math.abs(n.pitch-p.n.pitch);
   if(!jump&&!attack)continue;
   const continuity=gap<0 ? .94 : Math.max(0,1-gap/horizon);
   const penalty=.055*jump+.19*Math.max(0,jump-5)+1.15*Number(jump>=12);
   const trim=Math.max(0,-gap)/(p.end-p.n.start);
   const candidate=p.score+continuity*(.32-penalty)-trim*Math.max(0,p.reward)-entry*(1-continuity);
   if(candidate>score){prev=p;score=candidate}
  }
  const state={n,end,prev,reward,score:score+reward};
  states.push(state);
  if(state.score>best.score)best=state;
 }
 const out=[];
 for(let p=best;p.n;p=p.prev){
  const stop=Math.min(p.end,out.at(-1)?.start??Infinity);
  out.push({...p.n,duration:stop-p.n.start});
 }
 return out.reverse();
}
