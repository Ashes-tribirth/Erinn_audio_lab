// Source-only ensemble reduction. No pitch or note absent from the input inventory is invented.
// Mixed-audio musical identity is estimated, not asserted. The original inventory is retained by caller.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function harmonicEnergy(samples,rate,pitch,time){
 const size=Math.round(rate*.045),start=Math.round(time*rate)-Math.floor(size/2);if(start<0||start+size>samples.length)return 0;
 let energy=0;for(const h of [1,2,3]){const f=440*2**((pitch-69)/12)*h;if(f>=rate*.45)continue;const coeff=2*Math.cos(2*Math.PI*f/rate);let a=0,b=0;for(let i=0;i<size;i++){const x=samples[start+i]*(1-Math.cos(2*Math.PI*i/size));const y=x+coeff*a-b;b=a;a=y;}energy+=Math.sqrt(Math.max(0,a*a+b*b-coeff*a*b))/size/h;}return energy;
}
export function annotateAttacks(notes,pcm,rate){
 for(const n of notes){const pre=harmonicEnergy(pcm,rate,n.pitch,n.start-.035),post=harmonicEnergy(pcm,rate,n.pitch,n.start+.035),later=harmonicEnergy(pcm,rate,n.pitch,n.start+.075);n.attackEvidence=post>pre*1.30&&post>1e-7&&post>=later*.5; n.attackRise=(post-pre)/Math.max(post,pre,1e-8);}
 return notes;
}
function norm(x){return Number.isFinite(x)?clamp(x,0,1):0;}
export function selectMelodyDP(input){
 const notes=input.filter(n=>Number.isFinite(n.pitch)&&Number.isFinite(n.start)&&n.duration>0).map((n,id)=>({...n,id,end:n.start+n.duration})).sort((a,b)=>a.start-b.start||a.end-b.end);
 const score=new Float64Array(notes.length),prev=new Int32Array(notes.length).fill(-1);let best=-1,bestValue=0;
 for(let i=0;i<notes.length;i++){
  const n=notes[i];const peers=notes.filter(x=>x.start<n.end&&x.end>n.start&&x!==n);const near=peers.filter(x=>Math.abs(x.start-n.start)<.12);const above=near.filter(x=>x.pitch>n.pitch).length;const below=near.filter(x=>x.pitch<n.pitch).length;const relative=above+below?below/(above+below):.5;
  const strengthMax=Math.max(Number(n.strength)||0,...near.map(x=>Number(x.strength)||0),1e-9);const strength=norm((Number(n.strength)||0)/strengthMax);const labeled=/^(lead|melody):/i.test(n.track??'')||n.role==='lead';const hint=n.roleHint===0;
  // The proven role-ordered line is a source-backed prior, not a pitch cutoff or reference answer.
  const adjacentHint=notes.some(x=>x.roleHint===0 && x!==n && Math.min(Math.abs(x.end-n.start),Math.abs(n.end-x.start))<=.25 && Math.abs(x.pitch-n.pitch)<=5);
  if(!hint&&!labeled&&n.roleHint!==undefined&&!(n.attackEvidence&&adjacentHint)){score[i]=-Infinity;continue;}
  // Reward source-supported duration and relative foreground, not an absolute minimum pitch.
  const reward=Math.min(n.duration,1.5)*(1.15+.65*strength+.5*relative+1.2*Number(labeled)+1.2*Number(hint))-.12+.12*Number(n.attackEvidence===true);
  let v=reward-.06,back=-1;
  for(let j=0;j<i;j++){
   const p=notes[j];if(p.end>n.start+1e-7)continue;const gap=n.start-p.end;const diff=Math.abs(n.pitch-p.pitch);
   // A closely repeated identical pitch must carry independent source attack evidence.
   if(diff===0&&gap<.25&&n.start-p.start<=.25&&n.attackEvidence!==true)continue;
   // A rest is a first-class path state. Reset interval penalty across a phrase break.
   const linkage=gap<=.35?(.027*diff+(diff>=12?.78:0)):.03;
   const value=score[j]+reward-linkage;(value>v)&&(v=value,back=j);
  }
  score[i]=v;prev[i]=back;if(v>bestValue){bestValue=v;best=i;}
 }
 const lead=[];for(let i=best;i>=0;i=prev[i])lead.push(notes[i]);lead.reverse();return lead;
}
export function sourceEnsemble(input,bpm,{barBeats=4}={}){
 if(!Number.isFinite(bpm)||bpm<32||bpm>255)throw Error('Invalid tempo');
 const beat=60/bpm,bar=beat*barBeats,noteList=input.map((n,id)=>({...n,id,end:n.start+n.duration}));const lead=selectMelodyDP(noteList);const leadIds=new Set(lead.map(n=>n.id));const rest=noteList.filter(n=>!leadIds.has(n.id));const end=Math.max(0,...noteList.map(n=>n.end));
 const lanes=Array.from({length:6},()=>[]);const emit=(lane,n,a,b)=>{const start=Math.max(a,n.start),end=Math.min(b,n.end);if(end-start<.025)return;const last=lanes[lane].at(-1);if(last&&last.id===n.id&&Math.abs(last.start+last.duration-start)<1e-6){last.duration=end-last.start;return;}lanes[lane].push({pitch:n.pitch,start,duration:end-start,id:n.id,velocity:n.velocity??.7,track:`part:${lane}`});};
 for(const n of lead)emit(0,n,n.start,n.end);
 for(let b=0;b<end;b+=bar){
  // Bass: at most two observed bass events per bar, never prolong beyond their detected intervals.
  for(const cell of [b,b+bar/2]){const stop=Math.min(end,cell+bar/2),candidates=rest.filter(n=>n.start<stop&&n.end>cell);if(!candidates.length)continue;const sorted=[...candidates].sort((x,y)=>x.pitch-y.pitch||y.duration-x.duration);const low=sorted[0];emit(5,low,cell,stop);}
 }
 const bassIds=new Set(lanes[5].map(n=>n.id));let priorChord='',priorIds=[];
 for(let t=0,bn=0;t<end;t+=beat,bn++){
  const stop=Math.min(end,t+beat),activeLead=lead.filter(n=>n.start<stop&&n.end>t);const ceiling=activeLead.length?Math.min(...activeLead.map(n=>n.pitch)):Infinity;const notes=rest.filter(n=>!bassIds.has(n.id)&&n.start<stop&&n.end>t&&n.pitch<=ceiling),byPc=new Map();
  for(const n of notes){const duration=Math.min(stop,n.end)-Math.max(t,n.start);const support=duration*(.5+norm(n.velocity));const pc=((n.pitch%12)+12)%12;const old=byPc.get(pc);if(!old||support>old.support)byPc.set(pc,{n,support});}
  // A chord is admitted only from detected overlapping pitch classes. N.C. stays silent.
  if(byPc.size<2){priorChord='';priorIds=[];continue;}
  const chosen=[...byPc.values()].sort((a,b)=>b.support-a.support).slice(0,4).map(x=>x.n);const chord=chosen.map(n=>n.pitch%12).sort((a,b)=>a-b).join(',');
  // Prefer the same detected event in the same harmonic lane across adjacent beats.
  if(chord===priorChord&&bn%barBeats!==0){const ids=new Set(chosen.map(n=>n.id));for(let k=0;k<4;k++){const n=chosen.find(x=>x.id===priorIds[k]);if(n&&ids.has(n.id))emit(k+1,n,t,stop);}continue;}
  chosen.sort((a,b)=>b.pitch-a.pitch);priorChord=chord;priorIds=chosen.map(n=>n.id);for(let k=0;k<chosen.length;k++)emit(k+1,chosen[k],t,stop);
 }
 return {lanes,stats:{detected:noteList.length,leadEvents:lanes[0].length,partEvents:lanes.map(l=>l.length),sourceOnly:true}};
}
