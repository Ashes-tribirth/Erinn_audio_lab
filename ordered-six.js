// Lossless six-lane ordering for an already transcribed note inventory.
// This is an arrangement operation, not a ground-truth melody classifier.
// Notes retain pitch, onset and duration. Explicit identity, if present, outranks register.
const LEVELS=[15,11,10,10,9,12];
export function orderedSixEvents(events){
 const rows=events.map((n,i)=>({...n,id:i})).sort((a,b)=>a.start-b.start||b.pitch-a.pitch||a.end-b.end||a.id-b.id);
 for(const n of rows)if(!Number.isInteger(n.start)||!Number.isInteger(n.end)||n.end<=n.start||!Number.isInteger(n.pitch))throw Error('Invalid detected event');
 // Derive time-weighted rank evidence over actual overlap, not a fixed pitch cutoff.
 const points=new Map();for(const n of rows){if(!points.has(n.start))points.set(n.start,{enter:[],exit:[]});if(!points.has(n.end))points.set(n.end,{enter:[],exit:[]});points.get(n.start).enter.push(n);points.get(n.end).exit.push(n);n.rankCosts=new Float64Array(6);}
 const times=[...points.keys()].sort((a,b)=>a-b),active=[];
 for(let i=0;i<times.length-1;i++){
  const t=times[i],p=points.get(t);for(const n of p.exit){let j=active.indexOf(n);if(j>=0)active.splice(j,1)}active.push(...p.enter);
  if(active.length>6)throw Error('Six voices cannot preserve all overlapping detected events');
  const span=times[i+1]-t;if(active.length<2||span<=0)continue;
  const sorted=[...active].sort((a,b)=>b.pitch-a.pitch);
  for(const n of sorted){let higher=sorted.filter(x=>x.pitch>n.pitch).length,lower=sorted.filter(x=>x.pitch<n.pitch).length;let count=higher+lower;if(!count)continue;let ideal=5*higher/count;for(let lane=0;lane<6;lane++)n.rankCosts[lane]+=Math.abs(lane-ideal)*span;}
 }
 const tracks=Array.from({length:6},()=>[]),occupied=Array(6).fill(null),last=Array(6).fill(null);
 const leadRole=n=>n.role==='lead'||n.role==='melody';const bassRole=n=>n.role==='bass';
 const inversion=(lane,n,otherLane,o)=>{if(n.pitch===o.pitch)return 0;const conflict=(n.pitch>o.pitch)!==(lane<otherLane);return conflict?Math.max(0,Math.min(n.end,o.end)-Math.max(n.start,o.start)):0};
 const better=(a,b)=>{if(!b)return true;for(let i=0;i<a.length;i++){if(a[i]<b[i]-1e-9)return true;if(a[i]>b[i]+1e-9)return false;}return false};
 for(let index=0;index<rows.length;){
  const start=rows[index].start,group=[];while(index<rows.length&&rows[index].start===start)group.push(rows[index++]);
  for(let l=0;l<6;l++)if(occupied[l]?.end<=start)occupied[l]=null;
  const free=occupied.flatMap((n,l)=>n?[]:[l]);if(group.length>free.length)throw Error('Cannot preserve all events in six lanes');
  let best=null,bestLanes=null;const chosen=[];
  function visit(i,available,cost){
   if(i===group.length){if(better(cost,best)){best=cost;bestLanes=[...chosen];}return;}
   const n=group[i];for(const lane of available){
    const explicitMismatch=(leadRole(n)&&lane!==0||bassRole(n)&&lane!==5)?1:0;
    let crossings=0;for(let j=0;j<6;j++)if(occupied[j])crossings+=inversion(lane,n,j,occupied[j]);
    for(let k=0;k<i;k++)crossings+=inversion(lane,n,chosen[k],group[k]);
    const p=last[lane];const jump=p?Math.abs(p.pitch-n.pitch):0;
    const sameLanePrior=Number.isInteger(n.priorLane)&&n.priorLane===lane?0:1;
    // Crossing-free outer voices are preferred, but neither absolute pitch nor original lane
    // alone establishes musical identity. Minimize jumps and avoid reassigning tied cases.
    chosen.push(lane);visit(i+1,available.filter(x=>x!==lane),[cost[0]+explicitMismatch,cost[1]+crossings,cost[2]+n.rankCosts[lane],cost[3]+jump,cost[4]+sameLanePrior]);chosen.pop();
   }
  }
  visit(0,free,[0,0,0,0,0]);if(!bestLanes)throw Error('No allocation');
  for(let i=0;i<group.length;i++){const lane=bestLanes[i],n=group[i];tracks[lane].push({start:n.start,end:n.end,pitch:n.pitch,level:LEVELS[lane],role:n.role??null,id:n.id});occupied[lane]=n;last[lane]=n;}
 }
 const ids=tracks.flat().map(n=>n.id).sort((a,b)=>a-b);if(ids.length!==rows.length||ids.some((id,i)=>id!==i))throw Error('Inventory changed');
 return {tracks,levels:LEVELS.slice()};
}
