import {editVoice,parseMML} from './arrange.js';
const overlap=(a,b)=>Math.min(a.start+a.duration,b.start+b.duration)-Math.max(a.start,b.start)>1e-8;
const signature=n=>[n.pitch,n.start.toFixed(7),n.duration.toFixed(7),n.velocity].join('/');
const sorted=a=>a.slice().sort((x,y)=>x.start-y.start);
const gap=(a,tail,beat)=>{
 let end=0;const g=[];
 for(const n of [...sorted(a),{start:tail,duration:0}]){
  if(n.start-end>=beat-1e-8)g.push([end,n.start]);
  end=Math.max(end,n.start+n.duration);
 }
 return g;
};
export function separateLowBacking(score,bpm,count){
 const old=score.slice(0,count).map(v=>parseMML(v.mml));
 if(old.length<2||old[0].filter(n=>n.pitch>=60).length<3)return score;
 const tails=score.slice(0,count).map(v=>v.mml?parseMML(v.mml+'O4C1').at(-1).start:0);
 const lanes=old.map(x=>x.slice()), changed=new Set();
 // Freeze the old low-note list. Do not chase a pitch newly swapped between backing lines.
 for(const seed of old[0].filter(n=>n.pitch<60)){
  if(!lanes[0].includes(seed))continue;
  for(let j=1;j<lanes.length;j++){
   const left=new Set([seed]),right=new Set(),queue=[[seed,0]];
   for(const [x,side] of queue){
    const next=side===0?right:left, from=side===0?lanes[j]:lanes[0];
    for(const n of from)if(!next.has(n)&&overlap(x,n)){next.add(n);queue.push([n,1-side]);}
   }
   if([...left].some(n=>n.pitch>=60)||[...right].some(n=>n.pitch<60))continue;
   // Both sides must support the replacement; lack of evidence protects the original.
   if(!right.size)continue;
   const original=sorted([...left]),replacement=sorted([...right]);
   const start=Math.min(original[0].start,replacement[0].start);
   const end=Math.max(...[...left,...right].map(n=>n.start+n.duration));
   const previous=sorted(lanes[0]).findLast(n=>!left.has(n)&&n.start+n.duration<=start+1e-8);
   const next=sorted(lanes[0]).find(n=>!left.has(n)&&n.start>=end-1e-8);
   if(!previous||!next)continue;
   const beat=60/bpm;
   const bridge=path=>{
    const line=[previous,...path,next];
    const spans=line.slice(1).map((n,i)=>({pitch:Math.abs(n.pitch-line[i].pitch),gap:n.start-(line[i].start+line[i].duration)}));
    return {first:spans[0].pitch,last:spans.at(-1).pitch,
      cost:spans.reduce((sum,n)=>sum+n.pitch+Math.max(0,n.gap)/beat,0),
      close:spans.every(n=>n.gap<=beat+1e-8&&n.pitch<=7)};
   };
   const was=bridge(original),now=bridge(replacement);
   if(!now.close||now.first>was.first||now.last>was.last||was.cost-now.cost<2)continue;
   const a=lanes[0].filter(n=>!left.has(n)).concat([...right]);
   const b=lanes[j].filter(n=>!right.has(n)).concat([...left]);
   const before=gap(lanes[j],tails[j],60/bpm), after=gap(b,tails[j],60/bpm);
   if(after.some(([s,e])=>!before.some(([x,y])=>s>=x-1e-8&&e<=y+1e-8)))continue;
   lanes[0]=a;lanes[j]=b;changed.add(0);changed.add(j);break;
  }
 }
 if(!changed.size)return score;
 let result;
 try{
  result=score.map((v,i)=>{
   if(!changed.has(i))return v;
   const fixed=sorted(lanes[i]);
   const out=editVoice('',bpm,new Map(),fixed,tails[i]);
   if(out.mml.length>2400||JSON.stringify(parseMML(out.mml).map(signature))!==JSON.stringify(fixed.map(signature)))throw Error('lossy');
   return {...v,...out};
  });
 }catch{return score;}
 return result;
}
