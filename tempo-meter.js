// Evidence of stable accents on alternate fast ticks, not a tempo oracle.
export function accentedHalf(notes,energy,fast){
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
 const half=accentedHalf(notes,energy,bpm), t=60/bpm;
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
 const rows=[{bpm:bpm/2,status:half?'alternating-accent-supported':'insufficient-alternating-accent',rank:half?1:3},
  {bpm,status:'retain-if-ambiguous',rank:half?2:1},
  {bpm:2*bpm,status:2*bpm>255?'outside-MML-range':doubleSupport?'dense-interleaved-attacks-meter-ambiguous':'insufficient-interleaved-attacks',rank:2*bpm>255?null:doubleSupport?2:3,phaseCoverage:support}];
 return rows.sort((a,b)=>(a.rank??99)-(b.rank??99));
}
