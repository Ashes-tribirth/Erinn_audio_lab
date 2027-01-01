// Frozen GM role-ranking browser port (gm-role-20261231).
// No model coefficients, training material, or teacher data in this module.
// NumPy argsort ties are platform-dependent. Descending column tie order
// matches the supplied artificial fixture only, not all NumPy tie orderings.
export const FEAT_NAMES = [
  'pitch','logdur','dur','vel','logstrength','onsetConf','frame_mean','frame_max','frame_start',
  'onset_max','frame_rank','frame_top6frac','n_conc','p_minus_max','p_minus_med','p_minus_min','is_highest',
  'is_lowest','frac_higher','dur_ratio','vel_minus_max','harm+12','harm+19','harm+24','sub-12','same_pitch_conc',
  'n_win','pitch_pct_win','prev_dpitch','prev_dt','next_dpitch','next_dt','beat_sin','beat_cos','bar_sin','bar_cos'
];
function lowerBound(a,x,lo=0,hi=a.length) {
  while(lo<hi){const m=lo+Math.floor((hi-lo)/2);if(a[m]<x)lo=m+1;else hi=m;}
  return lo;
}
function upperBound(a,x,lo=0,hi=a.length) {
  while(lo<hi){const m=lo+Math.floor((hi-lo)/2);if(a[m]<=x)lo=m+1;else hi=m;}
  return lo;
}
function median(a) {
  const b=Array.from(a).sort((x,y)=>x-y),m=Math.floor(b.length/2);
  return b.length%2?b[m]:(b[m-1]+b[m])/2;
}
const pyMod=(x,n)=>x<0?((x%n)+n)%n:x%n;
function validate(raw,frame,onset,times,bpm) {
  if(!Array.isArray(raw)||!raw.length)throw new Error('GM role: empty or invalid raw input');
  if(!times.length||frame.length!==times.length||onset.length!==times.length)
    throw new Error('GM role: frame/onset/times shape mismatch');
  if(!Number.isFinite(bpm)||bpm<=0)throw new Error('GM role: invalid BPM');
  for(let t=0;t<times.length;t++){
    if(!Number.isFinite(times[t])||(t>0&&times[t]<times[t-1]))throw new Error('GM role: invalid frame clock');
    if(frame[t].length!==88||onset[t].length!==88)throw new Error('GM role: expected 88 columns');
    for(let p=0;p<88;p++)if(!Number.isFinite(frame[t][p])||!Number.isFinite(onset[t][p]))
      throw new Error('GM role: nonfinite frame/onset');
  }
  for(const n of raw)if(!['start','duration','pitch','velocity','strength'].every(k=>Number.isFinite(n[k]))
    ||!Number.isInteger(n.pitch)||n.duration<=0||![false,true,0,1].includes(n.onsetConfirmed))
    throw new Error('GM role: invalid note');
}
export function extractFeatures(raw,frame,onset,times,bpm) {
  validate(raw,frame,onset,times,bpm);
  const starts=raw.map(n=>n.start),ends=raw.map(n=>n.start+n.duration),
    pitches=raw.map(n=>n.pitch),durs=ends.map((e,i)=>e-starts[i]),vels=raw.map(n=>n.velocity);
  const X=[];
  let rankObservations=0,rankTies=0,top6BoundaryTies=0;
  for(let i=0;i<raw.length;i++){
    const n=raw[i],s=starts[i],e=ends[i],p=pitches[i];
    const conc=[],win=[];
    for(let k=0;k<raw.length;k++){
      if(k!==i&&starts[k]<e&&ends[k]>s)conc.push(k);
      if(starts[k]>=s-2&&starts[k]<=s+2)win.push(k);
    }
    const cp=conc.length?conc.map(k=>pitches[k]):[p],cpMax=Math.max(...cp),cpMin=Math.min(...cp);
    const lo=lowerBound(times,s),hi=Math.min(times.length,Math.max(lo+1,lowerBound(times,e))),
      col=Math.min(87,Math.max(0,p-21)),olo=Math.max(0,lowerBound(times,s-.06)),
      ohi=Math.min(times.length,Math.max(olo+1,lowerBound(times,s+.06)));
    if(lo>=hi||olo>=ohi)throw new Error('GM role: raw note outside frame clock');
    let fSum=0,fMax=-Infinity,rSum=0,top6=0;
    for(let t=lo;t<hi;t++){
      const row=frame[t],v=row[col];
      let greater=0,equal=0,equalHigher=0;
      for(let k=0;k<88;k++){
        if(row[k]>v)greater++;
        else if(row[k]===v){equal++;if(k>col)equalHigher++;}
      }
      const rank=greater+equalHigher;
      fSum+=v;
      fMax=Math.max(fMax,v);
      rSum+=rank;
      top6+=Number(rank<6);
      rankObservations++;
      if(equal>1)rankTies++;
      if(greater<6&&greater+equal>6)top6BoundaryTies++;
    }
    let onsetMax=-Infinity;
    for(let t=olo;t<ohi;t++)onsetMax=Math.max(onsetMax,onset[t][col]);
    const beat=s*bpm/60,prev=i?raw[i-1]:n,next=i+1<raw.length?raw[i+1]:n,denom=hi-lo;
    X.push([
      p/12,Math.log(Math.max(durs[i],.001)),Math.min(durs[i],2),n.velocity,
      Math.log(Math.max(n.strength,1e-9)),Number(n.onsetConfirmed),
      fSum/denom,fMax,frame[Math.min(lo,frame.length-1)][col],onsetMax,
      rSum/denom/88,top6/denom,conc.length/10,
      (p-cpMax)/12,(p-median(cp))/12,(p-cpMin)/12,
      Number(p>=cpMax),Number(p<=cpMin),cp.filter(q=>q>p).length/Math.max(conc.length,1),
      durs[i]/Math.max(conc.length?median(conc.map(k=>durs[k])):durs[i],.001),
      n.velocity-(conc.length?Math.max(...conc.map(k=>vels[k])):n.velocity),
      Number(cp.includes(p+12)),Number(cp.includes(p+19)),Number(cp.includes(p+24)),
      Number(cp.includes(p-12)),Number(cp.includes(p)),
      win.length/50,win.length?win.filter(k=>pitches[k]<=p).length/win.length:.5,
      (p-prev.pitch)/12,Math.min(s-prev.start,2),(next.pitch-p)/12,Math.min(next.start-s,2),
      Math.sin(2*Math.PI*pyMod(beat,1)),Math.cos(2*Math.PI*pyMod(beat,1)),
      Math.sin(2*Math.PI*pyMod(beat/4,1)),Math.cos(2*Math.PI*pyMod(beat/4,1))
    ]);
  }
  return {X,tieDiagnostics:{rankObservations,rankTies,top6BoundaryTies}};
}
function validateWeights(w) {
  if(w.candidate!=='gm-role-20261231'||!Array.isArray(w.feature_names)||
      w.feature_names.length!==FEAT_NAMES.length||w.feature_names.some((x,i)=>x!==FEAT_NAMES[i])||
      !Array.isArray(w.classes)||w.classes.join(',')!=='lead,accompaniment,other'||
      w.mu.length!==36||w.sd.length!==36||w.W.length!==37||w.W.some(row=>row.length!==3)||
      ![...w.mu,...w.sd,...w.W.flat()].every(Number.isFinite)||w.sd.some(x=>x<=0)||
      w.tau!==.5||w.dp.note_pen!==.02||w.dp.jump_pen_per_semitone!==.002||
      w.dp.min_next_start_gap_s!==.03||w.dp.candidate_window_s!==2||
      w.dp.merge_same_pitch_gap_s!==.03||w.dp.current_protection!==null)
    throw new Error('GM role: frozen weight contract mismatch');
}
export function predict(X,w) {
  validateWeights(w);
  return X.map(row=>{
    const z=row.map((v,k)=>(v-w.mu[k])/w.sd[k]);
    z.push(1);
    const A=[0,0,0];
    for(let k=0;k<37;k++)for(let c=0;c<3;c++)A[c]+=z[k]*w.W[k][c];
    const max=Math.max(...A),P=A.map(v=>Math.exp(v-max)),sum=P.reduce((a,b)=>a+b,0);
    return P.map(v=>v/sum);
  });
}
export function dpSelect(raw,score,tau=.5) {
  const idx=raw.map((_,i)=>i).sort((i,j)=>raw[i].start-raw[j].start||raw[j].pitch-raw[i].pitch||i-j),
    s=idx.map(i=>raw[i].start),e=idx.map(i=>raw[i].start+raw[i].duration),
    p=idx.map(i=>raw[i].pitch),sc=idx.map(i=>score[i]),N=idx.length;
  const F=new Float64Array(N).fill(-1e18),next=new Int32Array(N).fill(-1),
    suffixValue=new Float64Array(N+1).fill(-1e18),suffixIndex=new Int32Array(N+1).fill(-1);
  for(let i=N-1;i>=0;i--){
    const full=(sc[i]-tau)*(e[i]-s[i])-.02;
    let best=full,bj=-1;
    const j0=upperBound(s,s[i]+.03,i+1,N),j1=upperBound(s,e[i]+2,i+1,N);
    for(let j=j0;j<j1;j++){
      const eff=Math.min(e[i],s[j])-s[i],v=(sc[i]-tau)*eff-.02-.002*Math.abs(p[j]-p[i])+F[j];
      // Strict comparison preserves argmax's first maximum.
      if(v>best){best=v;bj=j;}
    }
    const j2=upperBound(s,e[i]+2,i+1,N);
    if(j2<N&&suffixValue[j2]>-1e17){
      const j=suffixIndex[j2],v=full-.002*Math.abs(p[j]-p[i])+suffixValue[j2];
      if(v>best){best=v;bj=j;}
    }
    F[i]=best;next[i]=bj;
    if(F[i]>=suffixValue[i+1]){suffixValue[i]=F[i];suffixIndex[i]=i;}
    else{suffixValue[i]=suffixValue[i+1];suffixIndex[i]=suffixIndex[i+1];}
  }
  const chosen=[],selectedSources=[];
  if(N&&suffixValue[0]>0){
    let i=suffixIndex[0];
    while(i!==-1){
      const j=next[i],end=j===-1?e[i]:Math.min(e[i],s[j]);
      if(end>s[i]){
        chosen.push([s[i],end,p[i]]);
        selectedSources.push({id:idx[i],start:s[i],end,pitch:p[i]});
      }
      i=j;
    }
  }
  const lead=[];
  for(const seg of chosen){
    const last=lead[lead.length-1];
    if(last&&last[2]===seg[2]&&seg[0]-last[1]<.03)
      last[1]=Math.max(last[1],seg[1]);
    else lead.push(seg.slice());
  }
  return {lead,selectedSources};
}
export function infer(raw,frame,onset,times,bpm,weights) {
  const {X,tieDiagnostics}=extractFeatures(raw,frame,onset,times,bpm);
  const P=predict(X,weights);
  const {lead,selectedSources}=dpSelect(raw,P.map(p=>p[0]),weights.tau);
  return {P,lead,selectedSources,tieDiagnostics};
}
