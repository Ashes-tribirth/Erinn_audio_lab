import {encode} from './arrange.js';
export function separate(input,bpm,play=bpm){
 const notes=input.filter(n=>n.pitch>=28&&n.pitch<=101);
 if(!notes.length)throw Error('演奏範囲の音がありません。');
 if(notes.some(n=>n.start+n.duration>900))throw Error('6声試験は15分以内の音源に対応します。');
 const frames=[],step=15/bpm;
 for(const n of notes){
  const a=Math.round(n.start/step),z=Math.max(a+1,Math.round((n.start+n.duration)/step));
  for(let i=a;i<z;i++)(frames[i]??=[]).push(n);
 }
 const used=Array.from(frames,()=>new Set());
 // Each track can choose silence. Keep track of the actual note identity
 // to retain distinct attacks, including repeated notes of the same pitch.
 function trace(lo,hi,mid,role,vol){
  const main=role===0,bass=role===5;
  let states=[{cost:0,n:null}];
  for(let t=0;t<frames.length;t++){
   const pool=(frames[t]||[]).filter(n=>n.pitch>=lo&&n.pitch<=hi&&!used[t].has(n.pitch));
   const high=Math.max(...pool.map(n=>n.pitch));
   states=[null,...pool].map(n=>{
    let best=Infinity,parent;
    for(const s of states){
     if(n&&s.n!==n&&Math.round(n.start/step)!==t)continue;
     const jump=n&&s.n?Math.abs(n.pitch-s.n.pitch):0;
     const trans=n===s.n?0:!n||!s.n ? .42 :
      .32+.105*jump+.22*Math.max(0,jump-7);
     if(s.cost+trans<best){best=s.cost+trans;parent=s}
    }
    if(!parent)return null;
    if(n){

     const gain=1.25*n.velocity+Math.min(.35,n.duration*.75)+Math.min(.25,(n.strength||0)*2);
     const bias=main ? .035*Math.max(0,high-n.pitch)+.035*Math.max(0,mid-n.pitch):.042*Math.abs(mid-n.pitch);
     best+=bias+(main ? .06 : bass ? .22 : .32)-gain;

    }
    return {cost:best,n,parent};
   }).filter(Boolean);
  }
  let s=states.reduce((a,b)=>a.cost<b.cost?a:b),path=[];
  for(let t=frames.length-1;t>=0;t--,s=s.parent)path[t]=s.n;
  const events=[];
  for(let t=0;t<path.length;t++){
   const n=path[t];if(!n)continue;
   used[t].add(n.pitch);
   if(path[t-1]===n)events.at(-1).end+=12;
   else events.push({pitch:n.pitch,start:t*12,end:(t+1)*12});
  }
  return events.length?encode({volume:vol,events},0,events.at(-1).end,play):'';
 }
 // Never distribute a lone melodic line across accompaniment slots.
 if(!frames.some(a=>a.length>1))return [trace(28,101,28,0,15),'','','','',''];
 const pitches=notes.map(n=>n.pitch).sort((a,b)=>a-b);
 const q=f=>pitches[Math.floor(f*(pitches.length-1))];
 const lead=trace(Math.max(28,q(.47)),101,q(.87),0,15),bass=trace(28,q(.35),q(.12),5,12);
 const remaining=frames.flatMap((a,t)=>a.filter(n=>!used[t].has(n.pitch)).map(n=>n.pitch)).sort((a,b)=>a-b);
 const r=f=>remaining[Math.floor((remaining.length-1)*f)]??q(f);
 function inner(i){
  const f=(4.5-i)/4,mid=r(f);
  return trace(Math.max(28,r(Math.max(0,f-.125))-(i===4?9:1)),Math.min(101,r(Math.min(1,f+.125))+(i===1?9:1)),mid,i,[0,11,10,10,9][i]);
 }
 return [lead,inner(1),inner(2),inner(3),inner(4),bass];
}
