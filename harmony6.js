// Four beats per bar, zero-based timestamps in seconds. Each spectral row
// spans 100 ms, with 49 linear-amplitude bands starting at MIDI 28.
const triads=Array.from({length:24},(_,i)=>{
 const root=i%12;
 return [root,(root+(i<12?4:3))%12,(root+7)%12];
});

function evidence(rows,start,end,threshold){
 const bands=new Float64Array(49),peaks=new Float64Array(49);
 const a=Math.max(0,Math.round(start*10)),b=Math.min(rows.length,Math.round(end*10));
 for(let t=a;t<b;t++){
  const row=rows[t];
  for(let j=0;j<49;j++){
   bands[j]+=row[j];
   if(row[j]>(row[j-1]||0)&&row[j]>=(row[j+1]||0))peaks[j]+=row[j];
  }
 }
 const top=Math.max(...bands);
 if(!top||top<threshold*(b-a))return [];
 const tones=[];
 for(let j=0;j<49;j++){
  // Reject broad low-frequency transients and isolated side lobes.
  if(peaks[j]<top*.065||peaks[j]<bands[j]*.33)continue;
  tones.push({pitch:j+28,power:peaks[j]/top});
 }
 return tones;
}

function chord(tones,prior){
 const pc=new Float64Array(12);
 for(const {pitch,power} of tones)pc[pitch%12]+=power;
 const total=pc.reduce((x,y)=>x+y,0);
 let best=null,score=0;
 for(const triad of triads){
  const values=triad.map(k=>pc[k]);
  const weight=values.reduce((x,y)=>x+y,0);
  if(Math.min(...values)<.09||weight<.46*total)continue;
  const s=weight+.15*values[0]+(prior===triad ? .15 : 0);
  if(s>score){score=s;best=triad}
 }
 return best; // null is N.C., never carry a prior chord through a rest.
}

// Find a non-crossing subset of measured peaks, allowing any line to rest.
// A gap costs less than a large jump onto weak evidence.
function voice(tones,previous){
 const centers=[68,61,54,47];
 const memo=new Map();
 function choose(line,i){
  if(line===4||i===tones.length)return {value:0,picks:[]};
  const key=line*50+i;
  if(memo.has(key))return memo.get(key);
  const {pitch,power}=tones[i],jump=Math.abs(pitch-(previous[line]??pitch));
  const gain=1+power-.085*Math.abs(pitch-centers[line])-.06*jump-.35*Math.max(0,jump-7);
  const rest=choose(line+1,i),skip=choose(line,i+1),next=choose(line+1,i+1);
  let best=rest.value>skip.value?rest:skip;
  if(gain+next.value>best.value)best={value:gain+next.value,picks:[[line,pitch],...next.picks]};
  memo.set(key,best);
  return best;
 }
 return choose(0,0).picks;
}

export function harmony6(rows,bpm,lead=[],offset=0){
 if(!Number.isFinite(bpm)||bpm<=0||!Number.isFinite(offset))throw Error('拍の指定が不正です。');
 const beat=60/bpm,limit=rows.length/10,lines=Array.from({length:5},()=>[]);
 const previous=[],volumes=[.48,.44,.4,.36,.6];
 let peak=0;
 for(const row of rows)for(const level of row)peak=Math.max(peak,level);
 if(!peak)return lines;
 let prior=null,index=0,lastBass;
 const origin=((offset%(4*beat))+4*beat)%(4*beat);
 // At most one bass attack per half bar. A silent beat shortens the
 // section, including when N.C. falls inside an otherwise supported bar.
 for(let half=origin>1e-7?-2:0;origin+half*2*beat<limit-1e-6;half++){
  const t=origin+half*2*beat;
  const beats=[];
  for(let k=0;k<2;k++){
   const start=Math.max(0,t+k*beat),end=Math.min(limit,t+(k+1)*beat);
   if(end-start<beat*.45)continue;
   const tones=evidence(rows,start,end,peak*.012);
   const triad=chord(tones,prior);
   if(triad)beats.push({start,end,tones,triad});
  }
  if(!beats.length){prior=null;continue}
  const sections=beats.length===2&&beats[0].triad===beats[1].triad
   ?[{...beats[0],end:beats[1].end,tones:evidence(rows,beats[0].start,beats[1].end,peak*.012)}]
   :beats;
  let bassStarted=false;
  for(const {start,end,triad,tones} of sections){
   const active=new Set();
   while(index<lead.length&&lead[index].start+lead[index].duration<=start+.001)index++;
   for(let i=index;i<lead.length&&lead[i].start<end-.001;i++)active.add(lead[i].pitch);
   const ceiling=Math.min(...active);
   const support=tones.filter(n=>triad.includes(n.pitch%12)&&n.pitch<ceiling);
   const emit=(line,pitch)=>lines[line].push({pitch,start,duration:end-start,velocity:volumes[line]});
   let bass=null,score=0;
   for(const {pitch,power} of support){
    if(pitch>52)continue;
    const gain=power+(pitch%12===triad[0] ? .14 : 0)-.022*Math.abs(pitch-(lastBass??39));
    if(gain>score){bass=pitch;score=gain}
   }
   if(bass!==null&&!bassStarted){emit(4,bass);lastBass=bass;bassStarted=true}
   const pitches=support.filter(n=>n.pitch>=Math.max(40,(bass??36)+4)&&n.power>=.14).reverse();
   if(half%2===0||prior!==triad||start>t+.001){
    for(const [line,pitch] of voice(pitches,previous)){
     emit(line,pitch);previous[line]=pitch;
    }
   }else{
    // On a stable chord continue only the tones still present in this window.
    for(const line of lines.slice(0,4)){
     const n=line.at(-1);
     if(n&&Math.abs(n.start+n.duration-start)<.001&&pitches.some(p=>p.pitch===n.pitch))n.duration=end-n.start;
    }
   }
   prior=triad;
  }
  if(sections.at(-1).end<t+2*beat-.001)prior=null;
 }
 return lines;
}
