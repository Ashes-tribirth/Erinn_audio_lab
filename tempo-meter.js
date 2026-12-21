// Evidence of stable accents on alternate fast ticks, not a tempo oracle.
function globalHalf(notes,energy,fast){
 if(!energy?.length||!Number.isInteger(fast)||fast<140||fast%2)return null;
 const t=60/fast, raw=[...new Set(notes.filter(n=>n.onsetConfirmed!==false).map(n=>n.start).filter(Number.isFinite))].sort((a,b)=>a-b);
 if(raw.length<18)return null;
 const on=[];for(const s of raw)if(!on.length||s-on.at(-1)>.04)on.push(s);
 let sx=0,sy=0;
 for(const s of on){sx+=Math.cos(2*Math.PI*s/t);sy+=Math.sin(2*Math.PI*s/t);}
 if(Math.hypot(sx,sy)/on.length<.67)return null;
 const origin=Math.atan2(sy,sx)*t/(2*Math.PI), strengths=new Map();
 for(const s of on){
  const i=Math.round((s-origin)/t);
  if(Math.abs(s-origin-i*t)>.15*t)continue;
  const k=Math.floor(s*100);let attack=0;
  for(let j=Math.max(2,k-3);j<=k+6&&j<energy.length;j++){
   attack=Math.max(attack,Math.sqrt(energy[j]??0)-Math.sqrt(energy[j-2]??0));
  }
  strengths.set(i,Math.max(attack,strengths.get(i)??0));
 }
 let even=0,odd=0,pairs=0;
 for(const [k,a] of strengths){
  if(k%2||!strengths.has(k+1))continue;
  const b=strengths.get(k+1);
  if(Math.max(a,b)<=1e-6)continue;
  pairs++; if(a>=2*b)even++;else if(b>=2*a)odd++;
 }
 return pairs>=8&&Math.max(even,odd)>=Math.ceil(.8*pairs)?fast/2:null;
}

// Compare metric candidates without allowing a finer grid to win merely
// because it can fit every event on the slower grid's even ticks.
export function meterRanking(notes,energy,bpm){
 const ts=notes.filter(n=>n.onsetConfirmed!==false&&Number.isFinite(n.start)).map(n=>n.start).sort((a,b)=>a-b);
 const on=[];for(const s of ts)if(!on.length||s-on.at(-1)>.04)on.push(s);
 const evidence=localEvidence(notes,energy,bpm), half=globalHalf(notes,energy,bpm)||evidence.target, t=60/bpm;
 let x=0,y=0;
 for(const s of on){x+=Math.cos(4*Math.PI*s/t);y+=Math.sin(4*Math.PI*s/t);}
 const midpointPhase=Math.atan2(y,x)*t/(4*Math.PI);
 const occupied=[new Set(),new Set()];
 for(const s of on){
  const k=Math.round((s-midpointPhase)/(t/2));
  if(Math.abs(s-midpointPhase-k*t/2)<=.08*t)occupied[Math.abs(k%2)].add(k);
 }
 const support=occupied.map(s=>s.size).sort((a,b)=>a-b);
 const doubleSupport=on.length&&Math.hypot(x,y)/on.length>=.67&&support[0]>=8&&support[0]>=support[1]*.65;
 const rows=[{bpm:bpm/2,evidence,status:half?'alternating-accent-supported':'insufficient-alternating-accent',rank:half?1:3},
  {bpm,status:'retain-if-ambiguous',rank:half?2:1},
  {bpm:2*bpm,status:2*bpm>255?'outside-MML-range':doubleSupport?'dense-interleaved-attacks-meter-ambiguous':'insufficient-interleaved-attacks',rank:2*bpm>255?null:doubleSupport?2:3,phaseCoverage:support}];
 return rows.sort((a,b)=>(a.rank??99)-(b.rank??99));
}

// A rounded BPM drifts over a long recording. Compare adjacent pairs
// within short windows and allow the phase to move between windows.
// Require independent support from the bass, not just loud drum hits.
export function localEvidence(notes,energy,fast){
 const info={windows:0,usable:0,supported:0,target:null};
 if(!energy?.length||!Number.isInteger(fast)||fast<140||fast%2)return info;
 const t=60/fast, width=16*t;
 const hits=new Float32Array(energy.length);
 for(let i=2;i<hits.length;i++)
  hits[i]=Math.max(0,Math.sqrt(energy[i])-Math.sqrt(energy[i-2]));
 const bass=new Set();
 for(const n of notes)if(n.pitch<=52&&n.duration>=.35*t&&n.onsetConfirmed!==false)
  bass.add(Math.round(n.start*100));
 for(let start=0;start+width<=energy.length/100;start+=width){
  info.windows++;
  let best=0,offset=0;
  for(let j=0;j<Math.round(t*100);j++){
   let sum=0;
   for(let k=0;k<16;k++){
    const i=Math.round((start+k*t)*100)+j;
    sum+=Math.sqrt(Math.max(hits[i-1]||0,hits[i]||0,hits[i+1]||0));
   }
   if(sum>best){best=sum;offset=j}
  }
  const levels=[],low=[0,0];
  for(let k=0;k<16;k++){
   const i=Math.round((start+k*t)*100)+offset;
   let v=0,hasBass=false;
   for(let d=-5;d<=5;d++){
    v=Math.max(v,hits[i+d]||0);
    if(bass.has(i+d))hasBass=true;
   }
   levels.push(v);
   if(hasBass)low[k%2]++;
  }
  const votes=[0,0];
  let pairs=0;
  for(let i=0;i<16;i+=2){
   const a=levels[i],b=levels[i+1];
   if(Math.min(a,b)<1e-6)continue;
   pairs++;
   if(a>1.35*b)votes[0]++;
   if(b>1.35*a)votes[1]++;
  }
  if(pairs<6||low[0]+low[1]<3)continue;
  info.usable++;
  if(votes.some((v,p)=>v>=.75*pairs&&low[p]>=3*low[1-p]))info.supported++;
 }
 if(info.usable>=4&&info.usable>=info.windows*.5&&info.supported>=info.usable*.75)info.target=fast/2;
 return info;
}
export function accentedHalf(notes,energy,fast){
 return globalHalf(notes,energy,fast)||localEvidence(notes,energy,fast).target;
}
