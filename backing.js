// Independent of the transcription model. Measure a tapered 240 ms window
// every 100 ms, decimating with a box filter. Retain only note-band energy.
function* spectrumRows(x,rate){
 const stride=Math.max(1,Math.floor(rate/4500)),sr=rate/stride,n=Math.round(sr*.24);
 const win=Float32Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n));
 const coeff=Float64Array.from({length:49},(_,i)=>2*Math.cos(2*Math.PI*440*2**((i+28-69)/12)/sr));
 const power=(a,b,c)=>Math.sqrt(Math.max(0,a*a+b*b-c*a*b))/n;
 const y=new Float32Array(n);
 for(let k=0;k*rate<x.length*10;k++){
  let p=Math.round((k*.1+.05)*rate)-Math.floor(n/2)*stride;
  for(let i=0;i<n;i++){
   let a=0;
   for(let j=0;j<stride;j++)a+=x[p++]||0;
   y[i]=a*win[i]/stride;
  }
  // Interleave four independent Goertzel recurrences. Each band keeps
  // the original operation order and Float64 state until the final store.
  const row=new Float32Array(coeff.length);
  let j=0;
  for(;j+3<coeff.length;j+=4){
   const c0=coeff[j],c1=coeff[j+1],c2=coeff[j+2],c3=coeff[j+3];
   let a0=0,a1=0,a2=0,a3=0,b0=0,b1=0,b2=0,b3=0;
   for(let i=0;i<n;i++){
    const v=y[i];
    const t0=v+c0*a0-b0,t1=v+c1*a1-b1,t2=v+c2*a2-b2,t3=v+c3*a3-b3;
    b0=a0;b1=a1;b2=a2;b3=a3;
    a0=t0;a1=t1;a2=t2;a3=t3;
   }
   row[j]=power(a0,b0,c0);
   row[j+1]=power(a1,b1,c1);
   row[j+2]=power(a2,b2,c2);
   row[j+3]=power(a3,b3,c3);
  }
  for(;j<coeff.length;j++){
   const c=coeff[j];
   let a=0,b=0;
   for(let i=0;i<n;i++){const t=y[i]+c*a-b;b=a;a=t}
   row[j]=power(a,b,c);
  }
  yield row;
 }
}

export function spectrum(x,rate){
 return Array.from(spectrumRows(x,rate));
}

// Post a task, not a microtask, so timers and input can run between slices.
function yieldTask(){
 if(globalThis.scheduler?.yield)return globalThis.scheduler.yield();
 return new Promise(resolve=>{
  const {port1,port2}=new MessageChannel();
  port1.onmessage=()=>{port1.close();port2.close();resolve()};
  port2.postMessage(null);
 });
}

export async function spectrumAsync(x,rate,check){
 const rows=[];
 let deadline=performance.now()+8;
 for(const row of spectrumRows(x,rate)){
  rows.push(row);
  if(performance.now()>=deadline){
   await yieldTask();
   check?.();
   deadline=performance.now()+8;
  }
 }
 return rows;
}

// A phrase ends at a gap of at least half a beat. Do not restart
// accompaniment inside a shorter breath either.
export function compose(rows,lead,bpm){
 const beat=60/bpm,lines=[[],[]],phrases=[];
 const stats={phrases:0,frames:rows.length,bass:0,chords:0,skipped:0};
 for(const note of lead){
  const end=note.start+note.duration,last=phrases.at(-1);
  if(!last||note.start-last.end>=beat*.5-.001)phrases.push({start:note.start,end,notes:[note]});
  else {last.end=end;last.notes.push(note)}
 }
 stats.phrases=phrases.length;
 let peak=0;
 for(const row of rows)for(const a of row)peak=Math.max(peak,a);
 for(const phrase of phrases){
  let previous=55,idx=0;
  while(idx<phrase.notes.length){
   const active=phrase.notes[idx++],start=active.start;
   let stop=active.start+active.duration;
   while(idx<phrase.notes.length&&phrase.notes[idx].start<start+beat-.001){
    const next=phrase.notes[idx++];stop=next.start+next.duration;
   }
   if(stop-start<beat*.45){stats.skipped++;continue}
   const bands=new Float64Array(49),pc=new Float64Array(12);
   let count=0;
   for(let i=Math.round(start*10);i<Math.round(stop*10)&&i<rows.length;i++){
    count++;
    for(let j=0;j<49;j++)bands[j]+=rows[i][j];
   }
   const max=Math.max(...bands);
   if(!count||max<=peak*count*.015){stats.skipped++;continue}
   let bass=null,best=max*.14;
   for(let j=0;j<49;j++){
    const p=j+28,a=bands[j];
    if(a<(bands[j-1]||0)||a<(bands[j+1]||0))continue;
    if(p<=52&&p<active.pitch-4&&a>best){bass=p;best=a}
    if(p!==active.pitch)pc[p%12]+=a;
   }
   if(bass===null){stats.skipped++;continue}
   stats.bass++;
   const emit=(line,pitch,velocity)=>lines[line].push({start,duration:stop-start,pitch,velocity});
   emit(0,bass,.52);
   // Triads including the observed bass, allowing inversions.
   let chord=null,score=0;
   for(let root=0;root<12;root++)for(const third of [3,4]){
    const tones=[root,(root+third)%12,(root+7)%12];
    if(!tones.includes(bass%12)||tones.some(p=>pc[p]<max*.08))continue;
    const value=tones.reduce((s,p)=>s+pc[p],0);
    if(value>score){score=value;chord=tones}
   }
   if(!chord)continue;
   stats.chords++;
   let tone=null,cost=Infinity;
   for(let p=Math.max(48,bass+4);p<Math.min(68,active.pitch-2);p++){
    if(!chord.includes(p%12)||p%12===bass%12||p%12===active.pitch%12)continue;
    const d=Math.abs(p-previous)+.2*Math.abs(p-56)-pc[p%12]/max;
    if(d<cost){cost=d;tone=p}
   }
   if(tone!==null){emit(1,tone,.38);previous=tone}
  }
 }
 return {lines,stats};
}
