import {arrangeScore} from './arrange.js';
import {writeLevels,scaleVolume} from './dynamics.js';

const centers=[73,40,56,64,80,49];
const percentile=(a,p)=>a.slice().sort((x,y)=>x-y)[Math.floor(a.length*p)]||0;

// Inputs are 10 ms mean squares, not the original waveform. Integrate them
// over each grid cell, including fractional bins at either end.
function envelope(energy,dt){
 if(!energy?.length)return null;
 const width=dt*100;
 const rms=new Float32Array(Math.ceil(energy.length/width));
 for(let i=0;i<rms.length;i++){
  const a=i*width,b=Math.min(energy.length,a+width);
  let sum=0;
  for(let j=Math.floor(a);j<b;j++){
   sum+=(energy[j]||0)*(Math.min(b,j+1)-Math.max(a,j));
  }
  rms[i]=Math.sqrt(Math.max(0,sum/(b-a)))||0;
 }
 const target=percentile(rms,.65);
 return target>0?{rms,target}:null;
}

function roleOf(track){
 const name=String(track??'');
 if(/^(?:other|backing):/i.test(name))return 0;
 if(/^(?:lead:)|\b(?:lead|vocals?|melody)\b|主旋律|ボーカル|歌唱|メロディ/i.test(name))return 2;
 if(/^bass:|\bbass\b|contrabass|ベース|低音/i.test(name))return 1;
 return 0;
}

function allocate(notes,dt,count){
 const lanes=Array.from({length:count},()=>[]);
 const ref=percentile(notes.map(n=>n.strength??n.velocity??.7),.95)||1;
 const list=notes.map(n=>{
  const s=Math.round(Math.max(0,n.start)/dt);
  const e=Math.max(s+1,Math.round((n.start+n.duration)/dt));
  const w=Math.sqrt(Math.max(0,n.strength??n.velocity??.7)/ref)*Math.min(1,n.duration/.18);
  return {s,e,w,pitch:Math.round(n.pitch),role:roleOf(n.track),duration:n.duration};
 }).sort((a,b)=>a.s-b.s||b.role-a.role||b.w-a.w);
 const hasLead=list.some(n=>n.role===2);
 const hasBass=count>1&&list.some(n=>n.role===1)&&list.some(n=>n.role!==1);
 const seen=new Set();
 let lastStart=-1;
 for(const n of list){
  if(n.s!==lastStart){seen.clear();lastStart=n.s}
  if(seen.has(n.pitch))continue;
  seen.add(n.pitch);
  const preferred=n.role===2?0:n.role===1?(hasBass?1:0):-1;
  let slot=-1,best=-Infinity;
  for(let j=0;j<count;j++){
   const last=lanes[j].at(-1);
   if(last&&last.e>n.s&&!(preferred===j&&last.s<n.s&&last.role<=n.role))continue;
   const dist=Math.abs(n.pitch-centers[j]);
   let score=-dist*.13-(last&&n.s-last.e<10?Math.min(16,Math.abs(n.pitch-last.pitch))*.09:0);
   if(j===0&&n.pitch>=58&&n.pitch<=88)score+=n.w*2.3;
   if(j===1&&n.pitch<50)score+=n.w*1.6;
   if(j===preferred)score+=100;
   else if((hasLead&&j===0)||(hasBass&&j===1))score-=30;
   if(score>best){best=score;slot=j}
  }
  if(slot<0)continue;
  // Only suppress weak unlabelled audio peaks during overlap.
  if(!n.role&&n.w<=.19&&lanes.some(l=>l.at(-1)?.e>n.s))continue;
  const lane=lanes[slot],last=lane.at(-1);
  if(last&&last.e>n.s)last.e=n.s;
  lane.push(n);
 }
 return lanes;
}

function render(lanes,bpm,playBpm,dt,energy,dynamic,pitchRanges){
 const env=dynamic?envelope(energy,dt):null;
 const poly=new Map();
 if(env){
  // Count new attacks and held notes only at onsets (no per-tick loop).
  const ends=lanes.map(()=>0);
  const starts=lanes.flat().sort((a,b)=>a.s-b.s);
  for(const n of starts){
   if(poly.has(n.s))continue;
   let weight=0;
   lanes.forEach((lane,j)=>{
    while(ends[j]<lane.length&&lane[ends[j]].e<=n.s)ends[j]++;
    const current=lane[ends[j]];
    if(current&&current.s<=n.s)weight+=current.s===n.s?1:.45;
   });
   poly.set(n.s,weight);
  }
 }
 return Array.from({length:6},(_,index)=>{
  const lane=lanes[index];
  if(!lane?.length)return {index,mml:'',outOfRange:false};
  const seq=lane.map(n=>({pitch:n.pitch,start:n.s*dt,duration:(n.e-n.s)*dt}));
  const voice={...arrangeScore(seq,bpm,playBpm,1,'normal',0,false,false,'faithful',false,false,undefined,pitchRanges?[pitchRanges[index]]:null)[0],index};
  if(!dynamic||voice.mml.length>2400)return voice;
  const levels=lane.map(n=>{
   const gain=env&&n.s<env.rms.length?
    (env.rms[n.s]/env.target)**.8*Math.sqrt(2.6/poly.get(n.s)):1;
   return Math.max(3,Math.min(12,Math.round((index===0?11:9)*(.6+.4*Math.min(1,n.w))*gain)));
  });
  for(const tolerance of [1,2,3,4,5]){
   let prev=levels[0];
   const reduced=levels.map(v=>Math.abs(prev-v)<tolerance?prev:(prev=v));
   const mml=writeLevels(voice.mml,reduced);
   if(scaleVolume(mml,15).length<=2400)return {...voice,mml};
  }
  return voice;
 });
}

export function compactScore(notes,bpm,playBpm,count,energy,dynamic=true,minMs=0,pitchRanges=null){
 if(!Number.isInteger(count)||count<1||count>6)throw Error('使用パート数は1〜6で指定してください。');
 if(!Number.isFinite(bpm)||bpm<1||!Number.isFinite(playBpm)||playBpm<1)throw Error('テンポを確認してください。');
 const valid=notes.filter(n=>Number.isFinite(n.start)&&Number.isFinite(n.duration)&&n.duration>0&&Number.isFinite(n.pitch));
 let best,bestExcess=Infinity;
 for(const division of (bpm<100?[8,4,2]:[4,2])){
  const dt=60/bpm/division;
  const lanes=allocate(valid,dt,count);
  if(minMs>0)for(let j=1;j<count;j++)lanes[j]=lanes[j].filter(n=>n.role===2||n.duration*1000>=minMs);
  // A solo in a low register must not leave the melody field blank.
  if(!lanes[0].length){
   const first=lanes.findIndex(lane=>lane.length);
   if(first>0)[lanes[0],lanes[first]]=[lanes[first],lanes[0]];
  }
  const score=render(lanes,bpm,playBpm,dt,energy,dynamic,pitchRanges);
  const excess=score.reduce((sum,v)=>sum+Math.max(0,v.mml.length-2400),0);
  if(!excess)return score;
  if(excess<bestExcess){best=score;bestExcess=excess}
 }
 // Keep the full timeline, allowing the existing overflow UI to handle it.
 return best;
}
