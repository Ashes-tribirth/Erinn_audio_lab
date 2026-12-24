import {sourceEnsemble} from "./role-arrangement.js";
import {orderedSixEvents} from './ordered-six.js';
import {foldPitch} from './pitch-range.js';
import {tidyRhythm,trimReleaseBleed,joinWeakTails} from './quantize.js';
// Common timebase supports both 64th notes and 48th-note triplets.
import {referenceStrength,withDynamics,writeLevels,scaleVolume} from './dynamics.js';
const Q = 48;
const names = ['C','C+','D','D+','E','F','F+','G','G+','A','A+','B'];
const lengths = [[288,'1.'],[192,'1'],[144,'2.'],[96,'2'],[72,'4.'],[64,'3'],[48,'4'],[36,'8.'],[32,'6'],[24,'8'],[18,'16.'],[16,'12'],[12,'16'],[9,'32.'],[8,'24'],[6,'32'],[4,'48'],[3,'64']];
const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
const isLead = track => /vocal|melody|lead|ボーカル|歌唱|主旋律/i.test(String(track??''));

export function estimateBpm(notes) {
  const times = notes.map(n=>n.start).filter(Number.isFinite).sort((a,b)=>a-b);
  const attacks = [];
  for(const t of times) if(!attacks.length || t-attacks.at(-1)>.045) attacks.push(t);
  if(attacks.length<3) return 120;
  const scores = new Float64Array(201);
  for(let i=0;i<attacks.length;i++) {
    for(let j=i+1;j<Math.min(i+9,attacks.length);j++) {
      const gap=attacks[j]-attacks[i];
      if(gap>2) break;
      for(const beats of [.5,1,2,3,4]) {
        const bpm=60*beats/gap;
        if(bpm<55 || bpm>200) continue;
        for(let b=Math.max(55,Math.round(bpm)-2);b<=Math.min(200,Math.round(bpm)+2);b++) {
          scores[b]+=Math.exp(-.5*((b-bpm)/1.2)**2)*(beats===1?1:.45)/(j-i);
        }
      }
    }
  }
  let best=120;
  for(let b=55;b<=200;b++) if(scores[b]>scores[best]) best=b;
  return best;
}

function chooseGrid(notes,bpm) {
  let regular=0, triplet=0;
  for (const n of notes) {
    if (!Number.isFinite(n.start) || !Number.isFinite(n.duration) || n.duration<=0) continue;
    for(const seconds of [n.start,n.start+n.duration]) {
      const position=seconds*bpm*Q/60;
      regular+=Math.abs(position-Math.round(position/3)*3);
      triplet+=Math.abs(position-Math.round(position/4)*4);
    }
  }
  return triplet+1e-8<regular ? 4 : 3;
}

// Find a shared set of representable boundaries near the source times.
// A voice can express any gap made from 64th and 48th lengths (3 and 4 ticks).
const boundaryKey=t=>Math.round(t*1e6)/1e6;
function mixedBoundaries(notes,bpm) {
  const points=new Set([0]);
  for(const n of notes) if(Number.isFinite(n.start)&&Number.isFinite(n.duration)&&n.duration>0) {
    points.add(boundaryKey(Math.max(0,n.start*bpm*Q/60)));
    points.add(boundaryKey(Math.max(0,(n.start+n.duration)*bpm*Q/60)));
  }
  const times=[...points].sort((a,b)=>a-b), rows=[];
  for(let i=0;i<times.length;i++) {
    const t=times[i], center=Math.round(t), row=[];
    for(let q=Math.max(0,center-4);q<=center+4;q++) {
      if(i===0 && t===0 && q!==0) continue;
      let cost=Infinity, prev=-1;
      if(i===0) cost=(q-t)**2;
      else for(let k=0;k<rows[i-1].length;k++) {
        const entry=rows[i-1][k],gap=q-entry.q;
        if(gap<3||gap===5) continue;
        const value=entry.cost+(q-t)**2;
        if(value<cost){cost=value;prev=k;}
      }
      if(Number.isFinite(cost))row.push({q,cost,prev});
    }
    if(!row.length)return null;
    rows.push(row);
  }
  const result=new Map();let index=rows.at(-1).reduce((best,x,i,a)=>x.cost<a[best].cost?i:best,0);
  for(let i=times.length-1;i>=0;i--){const entry=rows[i][index];result.set(times[i],entry.q);index=entry.prev;}
  return result;
}

// Lookup table, as used by established MML editors, avoids losing a remainder
// when ordinary and triplet lengths occur together.
const durationTable=[[]];
for(let n=1;n<=575;n++) {
 let best=null;
 for(const [size,len] of lengths) if(size<=n && durationTable[n-size]) {
  const candidate=[...durationTable[n-size],len];
  if(!best || candidate.length<best.length)best=candidate;
 }
 durationTable[n]=best;
}
function durationParts(ticks) {
 const parts=[];
 while(ticks>=576){parts.push('1.');ticks-=288;}
 if(!durationTable[ticks] && parts.length){parts.pop();ticks+=288;}
 if(!durationTable[ticks])throw Error('音符の長さをMMLに変換できませんでした。');
 return parts.concat(durationTable[ticks]);
}

// Stem labels from roles.js and named MIDI tracks. Avoid matching song titles.
const isBass=track=>/^(?:bass:|[0-9]+:[0-9]+:.*(?:\bbass\b|contrabass|ベース|低音))/i.test(String(track??''));

// Reconsider an outer note only if it is both brief and much weaker than
// its neighbour, and that neighbour continues stepwise into the next group.
function isolatedAccent(edge,inner,groups){
  if(!inner || isLead(edge.track) || isBass(edge.track) || edge.track!==inner.track)return false;
  const length=edge.end-edge.start;
  if(length>Q/4 || inner.end-inner.start<length*2 || edge.velocity>inner.velocity*.5
    || Math.abs(edge.pitch-inner.pitch)<7)return false;
  const next=groups.get(inner.end);
  if(!next)return false;
  for(let d=-4;d<=4;d++){
    const after=next.get(inner.pitch+d);
    if(after && after.track===inner.track && after.velocity>edge.velocity)return true;
  }
  return false;
}

// Prefer a connected phrase over an isolated high accent only when
// both neighbouring pitches and the attack or length support it.
function melodyIndex(pending,previous,groups) {
  const named=pending.findIndex(n=>isLead(n.track));
  if(named>=0)return named;
  const high=pending[0];
  if(!previous || previous.end<high.start){
    return pending.length>=3 && isolatedAccent(high,pending[1],groups)?1:0;
  }
  if(previous.end!==high.start || Math.abs(high.pitch-previous.pitch)<7)return 0;
  let best=0, distance=Infinity;
  for(let i=1;i<pending.length;i++){
    const n=pending[i], step=Math.abs(n.pitch-previous.pitch);
    if(step>4 || high.pitch-n.pitch<5 || n.track!==previous.track)continue;
    const length=n.end-n.start, accent=high.end-high.start;
    if(length<accent || !(length>=2*accent || n.velocity>=high.velocity+.2))continue;
    const next=groups.get(n.end);
    if(!next)continue;
    for(let d=-4;d<=4;d++){
      const after=next.get(n.pitch+d);
      if(after && after.track===n.track && step+Math.abs(d)<distance){
        best=i;
        distance=step+Math.abs(d);
      }
    }
  }
  return best;
}

function distribute(notes,bpm,players,grid,boundaries=null,smooth=false,keepLead=false) {
  const voices=players.flatMap((p,player)=>Array.from({length:p.polyphony},(_,index)=>({
    player,index,low:p.low??28,high:p.high??101,volume:p.volume??12,events:[]
  })));
  const groups=new Map();
  for(const n of notes) {
    if(!Number.isFinite(n.start)||!Number.isFinite(n.duration)||!Number.isFinite(n.pitch)||n.duration<=0) continue;
    const rawStart=Math.max(0,n.start*bpm*Q/60), rawEnd=Math.max(0,(n.start+n.duration)*bpm*Q/60);
    const start=boundaries ? boundaries.get(boundaryKey(rawStart)) : Math.round(rawStart/grid)*grid;
    const end=boundaries ? boundaries.get(boundaryKey(rawEnd)) : Math.max(start+grid,Math.round(rawEnd/grid)*grid);
    if(!groups.has(start)) groups.set(start,new Map());
    const pitch=Math.round(n.pitch), group=groups.get(start);
    const note={start,end,pitch,velocity:n.velocity??.7,strength:n.strength,track:n.track};
    if(keepLead)Object.assign(note,{sourceStart:n.start,sourceEnd:n.start+n.duration});
    const existing=group.get(pitch);
    if(!existing || (isLead(existing.track)!==isLead(note.track)
      ? isLead(note.track) : existing.velocity<note.velocity)) group.set(pitch,note);
  }
  const previous=new Map();
  const motif=new Map();
  for(const group of groups.values()) for(const n of group.values()) {
    // Count recurring accompaniment figures by register, duration and metrical position.
    n.figure=[n.track??'',n.pitch,n.end-n.start,n.start%(4*Q)].join('/');
    motif.set(n.figure,(motif.get(n.figure)||0)+1);
  }
  const timeline=[...groups].sort((a,b)=>a[0]-b[0]);
  // Avoid starting accompaniment across the next labelled vocal entrance.
  const entrances=timeline.filter(([,g])=>[...g.values()].some(n=>isLead(n.track))).map(([t])=>t);
  const separateBass=voices.length>1 && notes.some(n=>!isBass(n.track));
  let cursor=0;
  for(const [start,group] of timeline) {
    while(entrances[cursor]<=start)cursor++;
    const pending=[...group.values()].sort((a,b)=>b.pitch-a.pitch);
    // Named vocal/lead stems provide stronger evidence than register alone.
    let lead=melodyIndex(pending,voices[0]?.events.at(-1),groups);
    if(isBass(pending[lead].track)){
      const upper=pending.findIndex(n=>!isBass(n.track));
      if(upper>=0)lead=upper;
    }
    const first=pending.splice(lead,1)[0];
    let low=pending.length-1;
    const namedBass=pending.findLastIndex(n=>isBass(n.track));
    if(namedBass>=0)low=namedBass;
    else if(low>0 && isolatedAccent(pending[low],pending[low-1],groups))low--;
    const last=pending.splice(low,1)[0];
    const ordered=[first];
    if(last) ordered.push(last);
    const classes=new Set(ordered.map(n=>n.pitch%12));
    while(pending.length) {
      function harmonyScore(n) {
        const interval=last?(n.pitch-last.pitch+120)%12:0;
        const definesChord=[3,4,10,11].includes(interval)?.5:0;
        return (classes.has(n.pitch%12)?0:2)+definesChord+n.velocity
          +Math.min(1,(n.end-n.start)*.04)+Math.min(.8,Math.log2(motif.get(n.figure))*.15);
      }
      let best=0;
      for(let i=1;i<pending.length;i++) if(harmonyScore(pending[i])>harmonyScore(pending[best])) best=i;
      const selected=pending.splice(best,1)[0];
      classes.add(selected.pitch%12); ordered.push(selected);
    }
    const occupied=new Set(), pitches=new Set();
    for(let rank=0;rank<ordered.length;rank++) {
      const n=ordered[rank]; let chosen=null, highScore=-Infinity;
      for(const v of voices) {
        if(occupied.has(v)) continue;
        const pitch=n.pitch;
        if(pitches.has(pitch)) continue;
        const past=v.events.at(-1), busy=past && past.end>start;
        // In a dense spectral mix, avoid slicing a held note for a weak peak.
        const musical=smooth && n.strength!=null && !isLead(n.track) && !isBass(n.track);
        if(musical && busy && past.pitch!==pitch){
          const minimum=bpm*Q*.08/60;
          if(start-past.start<minimum || (past.end-start>=minimum && n.strength<=past.strength))continue;
        }
        // Do not replace a labelled lead with an accompaniment attack.
        if(busy && isLead(past.track) && !isLead(n.track)) continue;
        if(separateBass && busy && isBass(past.track) && !isBass(n.track) && !isLead(n.track))continue;
        const role=voices.indexOf(v);
        const comparable=keepLead && role===0 && busy && n.track===past.track &&
          !isLead(n.track) && !isBass(n.track) && past.velocity>=.82 &&
          Number.isFinite(past.strength) && Number.isFinite(n.strength) && past.strength>0;
        const deltaSeconds=comparable?n.sourceStart-past.sourceStart:Infinity;
        const release=comparable?past.sourceEnd-n.sourceStart:Infinity;
        // Near-coincident, much lower and weaker attacks belong to accompaniment.
        if(comparable && deltaSeconds>=0 && deltaSeconds<=.026 &&
           past.pitch-n.pitch>=7 && n.strength<=past.strength*.7)continue;
        // Reconnect a close, strong note that barely overlaps the existing lead.
        const shortened=start-past?.start;
        const handoff=comparable&&rank===0&&deltaSeconds>=.18&&release>0&&release<=.026&&
          n.sourceEnd-n.sourceStart>=.18&&Math.abs(n.pitch-past.pitch)<=5&&
          n.velocity>=.82&&n.strength>=past.strength*.65&&shortened>=3&&shortened!==5;
        // Sustain the high and low registers against inner moving accompaniment.
        if(busy && !handoff && !(isLead(n.track) && !isLead(past.track)) && !((rank===0 && pitch>=past.pitch) || (rank===1 && pitch<=past.pitch))) continue;
        const reserve=role===0 && !isLead(n.track) && n.end>entrances[cursor];
        const target=separateBass && isBass(n.track)?1:rank;
        const continuity=musical && past && start-past.end<Q;
        const score=(role===target?(continuity?1:8):0)+(role===target && !continuity && (target===0 || isBass(n.track))?48:0)-(reserve?110:0)
          -(busy&&!handoff?1000:0)-(past?Math.abs(past.pitch-pitch)*(continuity?1:.3):0)
          +(n.track!==undefined && previous.get(v)===n.track?3:0);
        if(score>highScore) { highScore=score; chosen={v,pitch}; }
      }
      if(!chosen) continue;
      const {v,pitch}=chosen,past=v.events.at(-1);
      if(past && past.end>start) past.end=start;
      v.events.push({...n,pitch});
      occupied.add(v); pitches.add(pitch); previous.set(v,n.track);
    }
  }
  return voices;
}

function firstOverlap(events,start) {
  let lo=0,hi=events.length;
  while(lo<hi) {
    const mid=(lo+hi)>>1;
    if(events[mid].end<=start) lo=mid+1; else hi=mid;
  }
  return lo;
}

function encodeOriginal(v,start,end,bpm,grid) {
  const tokens=[]; let cursor=start,octave=null;
  function emit(symbol,ticks) {
    let tied=false;
    for(const len of durationParts(ticks)) {
      tokens.push([symbol,len,tied && symbol!=='R']);
      tied=true;
    }
  }
  for(let i=firstOverlap(v.events,start);i<v.events.length;i++) {
    const n=v.events[i];
    if(n.start>=end) break;
    if(n.start>cursor) emit('R',n.start-cursor);
    const oct=Math.floor(n.pitch/12)-1;
    if(oct!==octave) {
      tokens.push(octave!==null && Math.abs(oct-octave)===1?(oct>octave?'>':'<'):'O'+oct);
      octave=oct;
    }
    emit(names[n.pitch%12],Math.min(n.end,end)-Math.max(n.start,start));
    cursor=Math.min(n.end,end);
  }
  if(cursor<end) emit('R',end-cursor);
  const counts=new Map();
  for(const tok of tokens) if(Array.isArray(tok)) {
    const d=tok[1].replace('.',''); counts.set(d,(counts.get(d)||0)+d.length);
  }
  let def='4',gain=counts.get(def)||0;
  for(const [d,savings] of counts) if(savings-d.length-1>gain) {def=d; gain=savings-d.length-1;}
  const volume=clamp(Math.round(v.volume),0,15);
  return 'T'+bpm+'V'+volume+(def==='4'?'':'L'+def)+tokens.map(tok=>{
    if(typeof tok==='string') return tok;
    const [s,len,tie]=tok;
    return (tie?'&':'')+s+(len.replace('.','')===def?len.replace(def,''):len);
  }).join('');
}


// Select the shortest exact representation without moving or deleting notes.
const durationOptimizers=new Map();
const defaultLengths=['1','2','3','4','6','8','12','16','24','32','48','64'];
function optimizedParts(ticks,def,symbol){
 const key=def+'/'+symbol.length+'/'+(symbol==='R'?'rest':'note');
 let table=durationOptimizers.get(key);
 if(!table){
  table=Array(576).fill(null);table[0]={cost:0};
  for(let n=1;n<table.length;n++)for(const [size,len] of lengths){
   if(size>n||!table[n-size])continue;
   const suffix=len.replace('.','')===def?len.replace(def,''):len;
   const cost=table[n-size].cost+symbol.length+suffix.length+(symbol==='R'?0:1);
   if(!table[n]||cost<table[n].cost)table[n]={cost,size,len};
  }
  durationOptimizers.set(key,table);
 }
 const parts=[];
 while(ticks>=576){parts.push('1.');ticks-=288;}
 if(!table[ticks]&&parts.length){parts.pop();ticks+=288;}
 if(!table[ticks])throw Error('音符の長さをMMLに変換できませんでした。');
 while(ticks>0){const entry=table[ticks];parts.push(entry.len);ticks-=entry.size;}
 return parts;
}
// Bound the cache to short durations and the fixed set of pitch spellings.
const compactTokens=new Map();
function compactToken(symbol,ticks,def){
 const key=def+':'+symbol+':'+ticks;
 if(ticks<=192 && compactTokens.has(key))return compactTokens.get(key);
 const token=optimizedParts(ticks,def,symbol).map(len=>
  symbol+(len.replace('.','')===def?len.replace(def,''):len)
 ).join(symbol==='R'?'':'&');
 if(ticks<=192)compactTokens.set(key,token);
 return token;
}
// Minimize total characters across changes of the default note length.
// For each possible L, either retain it or switch from the cheapest prefix.
// Backtrack once, keeping length changes outside tied groups.
function encode(v,start,end,bpm,grid){
 const original=encodeOriginal(v,start,end,bpm,grid);
 const groups=[];
 let cursor=start,octave=null;
 for(let i=firstOverlap(v.events,start);i<v.events.length;i++){
  const n=v.events[i];if(n.start>=end)break;
  if(n.start>cursor)groups.push(['','R',n.start-cursor]);
  const oct=Math.floor(n.pitch/12)-1;
  const prefix=oct===octave?'':octave!==null&&Math.abs(oct-octave)===1?(oct>octave?'>':'<'):'O'+oct;
  octave=oct;
  cursor=Math.min(n.end,end);
  groups.push([prefix,names[n.pitch%12],cursor-Math.max(n.start,start)]);
 }
 if(cursor<end)groups.push(['','R',end-cursor]);
 const count=defaultLengths.length;
 const previous=new Uint8Array(groups.length*count);
 const costs=defaultLengths.map(d=>d==='4'?0:Infinity);
 let best=defaultLengths.indexOf('4');
 for(let i=0;i<groups.length;i++){
  const [,symbol,ticks]=groups[i], prior=best, min=costs[prior];
  for(let j=0;j<count;j++){
   const def=defaultLengths[j], change=min+1+def.length;
   previous[i*count+j]=change<costs[j]?prior:j;
   costs[j]=Math.min(costs[j],change)+compactToken(symbol,ticks,def).length;
   if(j===0||costs[j]<costs[best])best=j;
  }
 }
 const result=Array(groups.length);
 for(let i=groups.length-1;i>=0;i--){
  const [prefix,symbol,ticks]=groups[i],def=defaultLengths[best],prior=previous[i*count+best];
  result[i]=(prior===best?'':'L'+def)+prefix+compactToken(symbol,ticks,def);
  best=prior;
 }
 const candidate='T'+bpm+'V'+clamp(Math.round(v.volume),0,15)+result.join('');
 return candidate.length<original.length?candidate:original;
}

export function arrange(notes,sourceBpm,players,limit=2400,playBpm=sourceBpm) {
  if(!Number.isFinite(sourceBpm)||sourceBpm<=0 || !Number.isFinite(playBpm)||playBpm<1) throw Error('テンポを正の数で指定してください。');
  if(!players.length || players.some(p=>!Number.isInteger(p.polyphony)||p.polyphony<1||p.polyphony>6)) throw Error('各奏者の声部数を1〜6にしてください。');
  if(!Number.isFinite(limit)||limit<18) throw Error('文字数の上限が小さすぎます。');
  const grid=chooseGrid(notes,sourceBpm);
  const voices=distribute(notes,sourceBpm,players,grid);
  const total=Math.max(0,...voices.map(v=>v.events.at(-1)?.end||0));
  const sections=[];
  const render=(start,end)=>voices.map(v=>({player:v.player,index:v.index,mml:encode(v,start,end,Math.round(playBpm),grid)}));
  for(let start=0;start<total;) {
    let length=Math.min(grid*256,total-start);
    let good=0,bad=total-start+1,result;
    // Grow locally so long scores do not repeatedly render the whole suffix.
    while(length>good && length<bad) {
      const attempt=render(start,start+length);
      if(attempt.every(v=>v.mml.length<=limit)) {
        good=length; result=attempt; length=Math.min(length*2,total-start);
      } else {bad=length; break;}
    }
    while(bad-good>1) {
      const mid=Math.floor((good+bad)/2/grid)*grid,attempt=render(start,start+mid);
      if(mid<=good) break;
      if(attempt.every(v=>v.mml.length<=limit)) {good=mid; result=attempt;} else bad=mid;
    }
    if(!good) throw Error('文字数の上限を増やしてください。');
    if(start+good<total && good>=grid*4) {
      good-=good%(grid*4); result=render(start,start+good);
      // Compression lengths can vary at a shortened last note.
      while(result.some(v=>v.mml.length>limit) && good>1) result=render(start,start+(good-=grid));
    }
    sections.push({voices:result,startTick:start,endTick:start+good});
    start+=good;
  }
  return sections;
}

// Leave the melody and first harmony intact. Evaluate extra voices in
// priority order against notes still sounding, including sustained chords.
function thinAccompaniment(voices){
  for(let i=2;i<voices.length;i++){
    const cursors=Array(i).fill(0);
    voices[i].events=voices[i].events.filter(note=>{
      if(isLead(note.track) || /^bass:/.test(note.track))return true;
      const sounding=[];
      for(let j=0;j<i;j++){
        const events=voices[j].events;
        while(cursors[j]<events.length && events[cursors[j]].end<=note.start)cursors[j]++;
        const other=events[cursors[j]];
        if(other && other.start<=note.start)sounding.push(other);
      }
      if(sounding.length<2 || sounding.every(n=>note.pitch<n.pitch))return true;
      if(sounding.some(n=>Math.abs(n.pitch-note.pitch)%12===0))return false;
      const short=note.end-note.start<=Q/4;
      const weak=sounding.every(n=>note.velocity<n.velocity*.65);
      return sounding.length<3 && !short && !weak;
    });
  }
}

// Generate one score with six fixed fields. Preserve full data if a field exceeds the limit.
export function arrangeScore(notes, sourceBpm, playBpm=sourceBpm, partCount=6, density='normal', minMs=0,dynamic=false,spectral=false,rhythm='faithful',audioOnly=false,keepLead=false,rhythmBeatTicks=Q,pitchRanges=null) {
  if (!Number.isFinite(sourceBpm) || sourceBpm <= 0 || !Number.isFinite(playBpm) || playBpm < 1) throw Error('テンポを正の数で指定してください。');
  if (!Number.isInteger(partCount) || partCount<1 || partCount>6) throw Error('使用パート数は1〜6で指定してください。');
  if (notes.some(note=>note.pitch<(pitchRanges?0:12) || note.pitch>127)) throw Error('音域外の音が含まれています。音程を変えずにMMLへ変換できません。');
  if(audioOnly){
    if(rhythm==='standard')notes=joinWeakTails(notes,sourceBpm*Q/rhythmBeatTicks);
    notes=trimReleaseBleed(notes,rhythm);
  }
  const grid=chooseGrid(notes,sourceBpm);
  const boundaries=mixedBoundaries(notes,sourceBpm);
  let low=Infinity,high=-Infinity;
  if(audioOnly&&keepLead)for(const n of notes){low=Math.min(low,n.pitch);high=Math.max(high,n.pitch)}
  const supportedLead=audioOnly&&keepLead&&partCount>1&&high-low>=19;
  const voices=distribute(notes,sourceBpm,[{polyphony:partCount,volume:12,low:28,high:101}],grid,boundaries,spectral && density==='clear' && partCount===3,supportedLead);
  tidyRhythm(voices,rhythm,rhythm==='standard'?rhythmBeatTicks:Q);
  if(density==='clear')thinAccompaniment(voices);
  // Apply after allocation to keep the melody and all retained onsets intact.
  if(minMs>0)for(const v of voices.slice(1)){
    v.events=v.events.filter(n=>isLead(n.track) || (n.end-n.start)*60000>=minMs*sourceBpm*Q);
  }
  const total=Math.max(0,...voices.map(voice=>voice.events.at(-1)?.end||0));
  const ref=dynamic?referenceStrength(voices.flatMap(v=>v.events)):0;
  return Array.from({length:6},(_,index)=>{
    const v=voices[index];
    let folded=0;
    const events=(v?.events??[]).map(n=>{
      const pitch=foldPitch(n.pitch,pitchRanges?.[index]);
      if(pitch===n.pitch)return n;
      folded++;
      return {...n,pitch};
    });
    if(events.some(n=>n.pitch<12))throw Error('MMLに記録できない低さの音があります。打楽器以外のパートは音域折り返しを利用できます。');
    const flat=events.length?encode({...v,events},0,total,Math.round(playBpm),grid):'';
    const mml=dynamic && flat?withDynamics(flat,events,ref):flat;
    return {index,mml,...(pitchRanges?{folded}:{}),outOfRange:events.some(note=>note.pitch<28 || note.pitch>101)};
  });
}


// Move notes only between parts with identical playback settings and no overlap.
// Re-encoding keeps the original musical event times and lengths.
export function rebalanceScore(score, bpm, partCount, instruments, limit=2400, volumes=[]) {
  if(!Number.isInteger(partCount)||partCount<1||partCount>6||!Number.isFinite(bpm)||bpm<=0||!Array.isArray(instruments)||instruments.length<partCount||instruments.slice(0,partCount).some(name=>typeof name!=='string'||!name)) throw Error('楽譜の設定を確認してください。');
  const toTicks=t=>Math.round(t*bpm*Q/60), parts=[];
  let total=0;
  for(let i=0;i<partCount;i++) {
    const mml=score[i]?.mml||'',volume=Number(volumes[i]??mml.match(/^T\d+V(\d+)/)?.[1]??12);
    const events=parseMML(score[i]?.reference??mml).map(n=>({pitch:n.pitch,level:Math.round(n.velocity*15),start:toTicks(n.start),end:toTicks(n.start+n.duration)}));
    if(mml)total=Math.max(total,toTicks(parseMML(mml+'O4C1').at(-1).start));
    parts.push({events,volume,scaled:score[i]?.reference!=null,instrument:instruments[i],index:i});
  }
  const reference=p=>p.events.length?writeLevels(encode(p,0,total,Math.round(bpm),3),p.events.map(n=>n.level)):'';
  const render=p=>p.scaled?scaleVolume(reference(p),p.volume):reference(p);
  let mmls=parts.map(render),moved=0;
  for(let round=0;round<12;round++) {
    let best=null;
    for(let src=0;src<partCount;src++) {
      const overflow=mmls[src].length-limit;if(overflow<=0)continue;
      // A move cannot remove more than this source's remaining overflow.
      const tried=new Set();
      for(let dst=0;dst<partCount;dst++) {
        if(best && best.improvement>=overflow)break;
        if(src===dst||parts[src].instrument!==parts[dst].instrument||parts[src].volume!==parts[dst].volume)continue;
        if(tried.has(mmls[dst]))continue;
        tried.add(mmls[dst]);
        const eligible=parts[src].events.filter(n=>{const at=firstOverlap(parts[dst].events,n.start);return at===parts[dst].events.length||parts[dst].events[at].start>=n.end;});
        if(!eligible.length)continue;
        const amounts=[...new Set([1,...[64,32,16,8,4,2].map(n=>Math.ceil(eligible.length/n)),Math.ceil(eligible.length*3/4),eligible.length])];
        for(const amount of amounts){
          if(best && best.improvement>=overflow)break;
          // A trailing rest can accept notes that cost too much at the front.
          const last=eligible.length-amount;
          for(const offset of last ? [0,last] : [0]){
            if(best && best.improvement>=overflow)break;
            const selected=new Set(eligible.slice(offset,offset+amount));
            const from={...parts[src],events:parts[src].events.filter(n=>!selected.has(n))};
            const to={...parts[dst],events:[...parts[dst].events,...selected].sort((a,b)=>a.start-b.start||a.pitch-b.pitch)};
            const a=render(from),b=render(to);
            if(b.length>limit||a.length>=mmls[src].length)continue;
            const improvement=overflow-Math.max(0,a.length-limit);
            if(improvement>0&&(!best||improvement>best.improvement))best={src,dst,from,to,a,b,amount,improvement};
          }
        }
      }
    }
    if(!best)break;
    parts[best.src]=best.from;parts[best.dst]=best.to;mmls[best.src]=best.a;mmls[best.dst]=best.b;moved+=best.amount;
  }
  const result=Array.from({length:6},(_,index)=>index<partCount?{...score[index],index,mml:mmls[index],...(parts[index].scaled?{reference:reference(parts[index])}:{}),outOfRange:parts[index].events.some(n=>n.pitch<28||n.pitch>101)}:{...score[index],index});
  return {voices:result,moved,overLimit:mmls.some(m=>m.length>limit)};
}

export function parseMML(mml) {
  const str=mml.toUpperCase().replace(/\s/g,'');
  const notes=[]; let pos=0,bpm=120,oct=4,def=4,velocity=1,time=0,tie=false;
  const pattern=/([TOLV])(\d+)|([<>])|(&)|([A-GR])([+#-]?)(\d*)(\.?)/y;
  while(pos<str.length) {
    pattern.lastIndex=pos;
    const m=pattern.exec(str);
    if(!m) throw Error('MMLを読み取れません（'+(pos+1)+'文字目）。');
    pos=pattern.lastIndex;
    if(m[1]) {
      const val=Number(m[2]);
      if(m[1]==='T') bpm=val; if(m[1]==='O') oct=val;
      if(m[1]==='V') velocity=val/15; if(m[1]==='L') def=val;
    } else if(m[3]) oct+=m[3]==='>'?1:-1;
    else if(m[4]) tie=true;
    else {
      const duration=240/bpm/(Number(m[7])||def)*(m[8]?1.5:1);
      if(m[5]!=='R') {
        const pitch=(oct+1)*12+names.indexOf(m[5])+(m[6]==='-'?-1:m[6]?1:0);
        if(tie && notes.at(-1)?.pitch===pitch) notes.at(-1).duration+=duration;
        else notes.push({pitch,start:time,duration,velocity});
      }
      time+=duration; tie=false;
    }
  }
  return notes;
}

// Use a single tick interval for all voices. Never slice an MML command.
// Each page re-establishes tempo, volume, octave and note lengths.
export function splitScore(score,bpm,limit=2400){
 const ticks=t=>Math.round(t*bpm*Q/60);
 const points=new Set([0]);
 const tracks=score.map(v=>parseMML(v.reference??v.mml).map(n=>{
  const start=ticks(n.start),end=ticks(n.start+n.duration);
  points.add(start);points.add(end);
  return {start,end,pitch:n.pitch,level:Math.round(n.velocity*15)};
 }));
 const boundaries=[...points].sort((a,b)=>a-b);
 const last=boundaries.length-1;
 const valid=d=>d===0 || d===3 || d===4 || d>=6;
 const pages=[];
 let pos=0;
 while(pos<last){
  const start=boundaries[pos];
  const offsets=tracks.map(events=>firstOverlap(events,start));
  function render(i){
   const end=boundaries[i],voices=[];
   for(const [index,track] of tracks.entries()){
    const events=[];
    for(let j=offsets[index];j<track.length && track[j].start<end;j++)events.push(track[j]);
    let reference='';
    if(events.length){
     const raw=encode({events,volume:12},start,end,bpm,3);
     reference=writeLevels(raw,events.map(n=>n.level));
     if(scaleVolume(reference,15).length>limit)return null;
    }
    voices.push({index,reference,mml:reference,outOfRange:events.some(n=>n.pitch<28||n.pitch>101)});
   }
   return {voices,start,end};
  }
  // At most one attack per character. Restrict trial encodings on long songs.
  let hi=last;
  for(const [j,t] of tracks.entries()){
   const cap=t[offsets[j]+limit];
   if(cap){let k=pos+1;while(k<hi&&boundaries[k]<cap.start)k++;hi=k}
  }
  const candidates=[];
  for(let i=pos+1;i<=hi;i++){
   const t=boundaries[i];
   let cuts=0,ok=true;
   for(const track of tracks){
    const k=firstOverlap(track,t),a=track[k-1],b=track[k];
    if(b && b.start<t){
     cuts++;
     if(!valid(t-Math.max(start,b.start))||!valid(b.end-t))ok=false;
    }else if((a&&a.end>start&&!valid(t-a.end))||(b&&!valid(b.start-t)))ok=false;
   }
   if(ok)candidates.push({i,cuts,t});
  }
  let lo=0,right=candidates.length-1,fit=-1,page;
  while(lo<=right){
   const mid=(lo+right)>>1,trial=render(candidates[mid].i);
   if(trial){fit=mid;page=trial;lo=mid+1}else right=mid-1;
  }
  if(fit<0)throw Error('音符の長さを保てる分割位置が見つかりません。');
  let choice=candidates[fit];
  if(choice.i!==last){
   // Within the final 10%, prefer no interrupted notes, then four-beat boundaries.
   const near=candidates.slice(0,fit+1).filter(c=>c.t>=choice.t-(choice.t-start)*.1);
   near.sort((a,b)=>a.cuts-b.cuts || Number(b.t%(4*Q)===0)-Number(a.t%(4*Q)===0)||b.t-a.t);
   for(const c of near){
    if(c===choice)break;
    const trial=render(c.i);
    if(trial){page=trial;choice=c;break}
   }
  }
  pages.push({...page,cuts:choice.cuts});
  pos=choice.i;
 }
 return pages;
}

// Apply note-level edits to a generated, single-tempo voice. Untouched
// attacks retain their exact pitch, time, length and level. A sentinel
// retains leading/trailing silence; it is never part of the returned score.
export function editVoice(reference,bpm,edits,inserts=[],minTail=0){
 if(!edits.size&&!inserts.length)return {mml:reference,outOfRange:parseMML(reference).some(n=>n.pitch<28||n.pitch>101)};
 if(!reference&&inserts.length)reference='T'+bpm+'V12';
 if(!Number.isInteger(bpm)||bpm<32||bpm>255||!reference.startsWith('T'+bpm+'V')||
    (reference.match(/T\d+/g)||[]).length!==1)throw Error('この楽譜のテンポは音符編集に対応していません。');
 const withEnd=parseMML(reference+'O4C1');
 let tail=Math.max(minTail,withEnd.pop().start);
 for(const index of edits.keys())if(!Number.isInteger(index)||index<0||index>=withEnd.length)throw Error('音符が見つかりません。');
 const expected=withEnd.flatMap((n,i)=>{
  const pitch=edits.has(i)?edits.get(i):n.pitch;
  if(pitch===null)return [];
  if(!Number.isInteger(pitch)||pitch<12||pitch>127)throw Error('音程をこれ以上変更できません。');
  return [{...n,pitch}];
 });
 for(const n of inserts){
  if(!Number.isInteger(n.pitch)||n.pitch<28||n.pitch>101)throw Error('移動先の音域に収まりません。');
  expected.push(n);tail=Math.max(tail,n.start+n.duration);
 }
 expected.sort((a,b)=>a.start-b.start);
 if(expected.some((n,i)=>i>0&&expected[i-1].start+expected[i-1].duration>n.start+1e-8))throw Error('移動先の音と重なります。');
 if(!expected.length)return {mml:'',outOfRange:false};
 const ticks=t=>Math.round(t*bpm*Q/60);
 const events=expected.map(n=>({pitch:n.pitch,start:ticks(n.start),end:ticks(n.start+n.duration)}));
 const mml=writeLevels(encode({events,volume:12},0,ticks(tail),bpm,3),expected.map(n=>Math.round(n.velocity*15)));
 const actual=parseMML(mml+'O4C1'), actualTail=actual.pop().start;
 const close=(a,b)=>Math.abs(a-b)<1e-8;
 if(!close(actualTail,tail)||actual.length!==expected.length||actual.some((n,i)=>{
  const old=expected[i];return n.pitch!==old.pitch||n.velocity!==old.velocity||!close(n.start,old.start)||!close(n.duration,old.duration);
 }))throw Error('元のタイミングと音量を保てないため、編集を適用しませんでした。');
 return {mml,outOfRange:expected.some(n=>n.pitch<28||n.pitch>101)};
}

export function moveVoiceNote(source,destination,bpm,index){
 const notes=parseMML(source+'O4C1'),tail=notes.pop().start,note=notes[index];
 if(!Number.isInteger(index)||!note)throw Error('音符が見つかりません。');
 return [editVoice(source,bpm,new Map([[index,null]])),editVoice(destination,bpm,new Map(),[note],notes.length===1?tail:0)];
}


// Rearrange a user-selected band only if all musical events are preserved.
const eps=1e-8, end=n=>n.start+n.duration;
const sort=(a,b)=>a.start-b.start||a.pitch-b.pitch||a.duration-b.duration||a.velocity-b.velocity;
const tail=m=>m?parseMML(m+'O4C1').at(-1).start:0;
const close=(a,b)=>Math.abs(a-b)<eps;
export function pitchBandDraft(mmls,{bpm,min,max,limit=2400}){
  if(!Array.isArray(mmls)||mmls.length<2||mmls.length>6||!Number.isInteger(bpm)||bpm<32||bpm>255||!Number.isInteger(min)||!Number.isInteger(max)||min<28||max>101||max<min)return {reason:'invalid'};
  if(mmls.some(m=>typeof m!=='string'||(m&&(!m.startsWith('T'+bpm+'V')||(m.match(/T\d+/g)||[]).length!==1))))return {reason:'tempo'};
  const all=mmls.flatMap((m,lane)=>parseMML(m).map(n=>({...n,lane}))).sort(sort);
  if(all.some(n=>n.pitch<28||n.pitch>101))return {reason:'range'};
  const melody=all.filter(n=>n.pitch>=min&&n.pitch<=max);
  if(!melody.length)return {reason:'empty'};
  if(melody.some((n,i)=>i>0&&end(melody[i-1])>n.start+eps))return {reason:'ambiguous'};
  if(melody.length===all.filter(n=>n.lane===0).length&&melody.every(n=>n.lane===0))return {reason:'already'};
  const parts=mmls.map(()=>[]);parts[0]=melody;
  for(const n of all)if(n.pitch<min||n.pitch>max){
    const free=i=>!parts[i].length||end(parts[i].at(-1))<=n.start+eps;
    const dst=n.lane>0&&free(n.lane)?n.lane:parts.findIndex((_,i)=>i>0&&free(i));
    if(dst<0)return {reason:'parts'};
    parts[dst].push(n);
  }
  const duration=Math.max(0,...mmls.map(tail));let outputs;
  try{outputs=parts.map(ns=>ns.length?editVoice('',bpm,new Map(),ns,duration).mml:'');}
  catch{return {reason:'encode'}}
  if(outputs.some(s=>s.length>limit))return {reason:'overflow'};
  const actual=outputs.flatMap(parseMML).sort(sort);
  if(!close(Math.max(...outputs.map(tail)),duration)||all.length!==actual.length||actual.some((n,i)=>n.pitch!==all[i].pitch||!close(n.start,all[i].start)||!close(n.duration,all[i].duration)||!close(n.velocity,all[i].velocity)))return {reason:'roundtrip'};
  return {mmls:outputs, lead:melody.length};
}

// Verify the worker's pages against the canonical score, not against a
// concatenation of page strings. Notes crossing a cut retain both fragments.
export function bandPagesMatch(score,pages,bpm,endLimit){
 if(!Array.isArray(pages)||!pages.length)return false;
 const tick=t=>Math.round(t*bpm*Q/60);
 const read=m=>parseMML(m).map(n=>({pitch:n.pitch,start:tick(n.start),end:tick(n.start+n.duration),level:Math.round(n.velocity*15)}));
 const tracks=score.map(v=>read(v.reference??v.mml));
 if(Math.max(0,...tracks.map(t=>t.at(-1)?.end??0))!==endLimit)return false;
 let cursor=0;
 for(const page of pages){
  if(page.start!==cursor||!Number.isInteger(page.end)||page.end<=cursor||page.end>endLimit||page.voices?.length!==tracks.length)return false;
  let cuts=0;
  for(const [i,track] of tracks.entries()){
   const v=page.voices[i],reference=v?.reference??v?.mml;
   if(v?.index!==i||typeof reference!=='string'||scaleVolume(reference,15).length>2400)return false;
   const clip=[];
   for(let j=firstOverlap(track,cursor);j<track.length&&track[j].start<page.end;j++){
    const n=track[j];if(n.end>page.end)cuts++;
    clip.push({...n,start:Math.max(n.start,cursor)-cursor,end:Math.min(n.end,page.end)-cursor});
   }
   const got=read(reference);
   if(got.length!==clip.length||got.some((n,j)=>n.pitch!==clip[j].pitch||n.start!==clip[j].start||n.end!==clip[j].end||n.level!==clip[j].level))return false;
  }
  if(page.cuts!==cuts)return false;
  cursor=page.end;
 }
 return cursor===endLimit;
}


// Optional six-line ordering; no source note is synthesized or discarded here.
// The musical identity of unlabeled mixed-audio events is not asserted.
export function orderSixScore(score,bpm){
 if(!Array.isArray(score)||score.length!==6||!Number.isInteger(bpm)||bpm<32||bpm>255)throw Error('6パートの楽譜とテンポが必要です。');
 const tick=t=>Math.round(t*bpm*Q/60);
 const src=score.flatMap((v,priorLane)=>parseMML(v.reference??v.mml).map(n=>({pitch:n.pitch,start:tick(n.start),end:tick(n.start+n.duration),priorLane})));
 if(!src.length)throw Error('配分できる音符がありません。');
 const total=Math.max(...src.map(n=>n.end)),{tracks,levels}=orderedSixEvents(src);
 const folded=score.reduce((n,v)=>n+(v.folded??0),0);
 const voices=tracks.map((events,index)=>{
   const reference=events.length?encode({events,volume:12},0,total,bpm,3):'';
   return {index,reference,mml:scaleVolume(reference,levels[index]),...(score.some(v=>v.folded!==undefined)?{folded:index===0?folded:0}:{}),outOfRange:events.some(n=>n.pitch<28||n.pitch>101)};
 });
 const key=events=>events.map(n=>[n.pitch,n.start,n.end].join(':')).sort().join(';');
 const check=voices.flatMap(v=>parseMML(v.reference).map(n=>({pitch:n.pitch,start:tick(n.start),end:tick(n.start+n.duration)})));
 if(key(check)!==key(src))throw Error('6パート整理で音符が変わりました。元の候補を維持してください。');
 return {voices,levels,eventCount:src.length};
}

// Encode the single selected lead and five source-supported harmony lanes.
// Timings use representable 64th-note boundaries; no source pitch is added.
export function sourceEnsembleScore(notes,bpm,pitchRanges=null,priorScore=null){
 // Preserve the demonstrated role ordering as a source-backed prior. No reference score is used.
 const seed=priorScore?orderSixScore(priorScore,bpm).voices:null;
 const tracks=seed?.flatMap((v,roleHint)=>parseMML(v.reference).map(n=>({...n,roleHint})))??[];
 const byPitch=new Map();for(const n of tracks){if(!byPitch.has(n.pitch))byPitch.set(n.pitch,[]);byPitch.get(n.pitch).push(n);}
 const tagged=notes.map(n=>{let best=null,coverage=0;for(const p of byPitch.get(n.pitch)??[]){const o=Math.min(n.start+n.duration,p.start+p.duration)-Math.max(n.start,p.start);if(o>coverage){coverage=o;best=p;}}return {...n,...(seed?{roleHint:best?.roleHint??-1}:{})};});
 const {lanes,stats}=sourceEnsemble(tagged,bpm);const toTick=t=>Math.round(t*bpm*Q/60/3)*3;
 const mapped=lanes.map((rows,index)=>{const out=[];let folded=0;for(const n of rows){let start=toTick(n.start),end=toTick(n.start+n.duration);if(end<=start)continue;const p=foldPitch(n.pitch,pitchRanges?.[index]);if(p!==n.pitch)folded++;const last=out.at(-1);if(last&&last.end>start){last.end=start;if(last.end<=last.start)out.pop();}out.push({start,end,pitch:p,sourceId:n.id});}return {out,folded};});
 const total=Math.max(0,...mapped.map(x=>x.out.at(-1)?.end??0));const levels=[15,11,10,10,9,12];
 if(!total)throw Error('原音に基づく演奏可能な音符がありません。');
 const voices=mapped.map(({out,folded},index)=>{const ref=out.length?encode({events:out,volume:12},0,total,bpm,3):'';return {index,reference:ref,mml:scaleVolume(ref,levels[index]),folded,outOfRange:out.some(n=>n.pitch<28||n.pitch>101)};});
 return {voices,levels,stats:{...stats,encodedEvents:mapped.map(x=>x.out.length)}};
}
