// Developer-only prototype: no launch until contrasted and tested.
function affinity(rows, beat) {
 const bin=.53*beat,buckets=new Map(); let good=0;
 for(const row of rows){
  const k=Math.floor(row.start/bin);
  const b=buckets.get(k)??[]; b.push(row); buckets.set(k,b);
 }
 for(const x of rows){
  let before=false,after=false,same=0,visited=0;
  const k=Math.floor(x.start/bin),d=x.end-x.start;
  for(let j=k-8;j<=k+8;j++)for(const y of buckets.get(j)??[]){
   if(++visited>200)return false;
   if(x===y || Math.abs(y.start-x.start)>4*beat || Math.abs(x.pitch-y.pitch)>8 ||
      Math.abs(Math.log(d/(y.end-y.start)))>.48)continue;
   if(x.pitch===y.pitch){same++;continue}
   if(y.start<x.start&&Math.abs(y.end-x.start)<.42*beat)before=true;
   if(y.start>x.start&&Math.abs(x.end-y.start)<.42*beat)after=true;
  }
  x.score=Number(before)+Number(after)+(d>=.55*beat?.5:-.7)-(same>=3?.8:0);
  if(x.score>=2)good++;
 }
 return good>=6;
}
export function proposeLeadSwaps(voices,beat) {
 const rows=voices.flatMap((v,part)=>v.events.map((e,i)=>({...e,part,id:part+':'+i})));
 if(!Number.isFinite(beat)||beat<=0||rows.length>15000||!affinity(rows,beat))return [];
 const groups=[];
 for(let part=1;part<voices.length;part++){
  const timeline=rows.filter(r=>r.part===0||r.part===part).sort((a,b)=>a.start-b.start||a.part-b.part);
  let right=-Infinity, component=[];
  function finish(){
   const main=component.filter(r=>r.part===0), other=component.filter(r=>r.part===part);
   if(main.length===other.length&&main.length>=2&&main.every((a,i)=>{
    const b=other[i];return Math.abs(a.start-b.start)<.12*beat&&Math.abs((a.end-a.start)-(b.end-b.start))<.16*beat;
   }))return;
   if(other.filter(r=>r.score>=2).length<2)return;
   const advantage=component.reduce((sum,r)=>sum+(r.part===part?1:-1)*(r.score-.9),0);
   if(advantage<2.1)return;
   groups.push({part,ids:component.map(r=>r.id)});
   for(const r of component)r.part=r.part===0?part:0;
  }
  for(const row of timeline){
   if(row.start>=right-1e-7){finish();component=[];right=-Infinity;}
   component.push(row);right=Math.max(right,row.end);
  }
  finish();
 }
 return groups;
}
export function applyLeadSwaps(voices,groups){
 const rows=voices.flatMap((v,part)=>v.events.map((e,i)=>({e,part,id:part+':'+i})));
 const byId=new Map(rows.map(x=>[x.id,x]));
 for(const {part,ids} of groups)for(const id of ids){
   const row=byId.get(id);if(!row||(row.part!==0&&row.part!==part))return null;row.part=row.part===0?part:0;
 }
 const out=voices.map(v=>({...v,events:[]}));
 for(const {e,part} of rows)out[part].events.push({...e});
 for(const {events} of out){
  events.sort((a,b)=>a.start-b.start);
  if(events.some((e,i)=>i>0&&events[i-1].end>e.start))return null;
 }
 return out;
}
