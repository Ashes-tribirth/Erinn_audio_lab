// Experimental report/explicit edit only. Game voice cap and release tail are
// player observations, not verified official limits. No changes on ordinary conversion.
import {parseMML,editVoice} from './arrange.js';
import {scaleVolume} from './dynamics.js';
const EPS=1e-8,Q=48;
const validTick=n=>n===0||n===3||n===4||n>=6;
const tailOf=m=>m?parseMML(m+'O4C1').at(-1).start:0;
const equal=(a,b)=>Math.abs(a-b)<EPS;
function settings({limit=8,release=.3,groups,instruments,priority}={},lanes){
 if(!Number.isInteger(limit)||limit<1||!Number.isFinite(release)||release<0)throw new Error('invalid cap/release');
 if(groups!=null&&(!Array.isArray(groups)||groups.length!==lanes||groups.some(x=>typeof x!=='string'||!x)))throw new Error('invalid groups');
 if(instruments!=null&&(!Array.isArray(instruments)||instruments.length!==lanes||instruments.some(x=>typeof x!=='string'||!x)))throw new Error('invalid instruments');
 if(priority!==undefined&&(!Array.isArray(priority)||priority.length!==lanes||priority.some(x=>!Number.isFinite(x))))throw new Error('invalid priority');
 return {limit,release,groups:groups??null,instruments:instruments??null,priority:priority??Array.from({length:lanes},(_,i)=>i===0?0:1)};
}
// Player-reported piano ranges only. Other instruments conservatively share
// one range per instrument identity. Unknown instrument is a single group.
export function pianoBand(pitch){
 return pitch<=51?'<=51':pitch<=63?'52–63':pitch<=76?'64–76':'>=77';
}
const normalized=x=>x==='ピアノ'||x?.toLowerCase()==='piano'?'piano':x;
function groupOf(n,lane,o){
 const name=normalized(o.instruments?.[lane])??'unknown';
 const identity=o.groups?.[lane]??name;
 return name==='piano'?identity+':piano:'+pianoBand(n.pitch):identity;
}
function scan(tracks,o){
 const ordered=tracks.flatMap((rows,lane)=>rows.map((n,index)=>({...n,lane,index,group:groupOf(n,lane,o)}))).filter(n=>n.velocity>0).sort((a,b)=>a.start-b.start||o.priority[a.lane]-o.priority[b.lane]||a.lane-b.lane||a.index-b.index);
 const groups=new Map(), violations=[];let max=0;
 for(const n of ordered){
  const g=groups.get(n.group)??{max:0,attacks:0,over:0,active:[]};groups.set(n.group,g);
  g.active=g.active.filter(p=>p.start+p.duration+o.release>n.start+EPS);
  if(g.active.length>=o.limit){g.over++;violations.push({note:n,active:g.active.slice(),count:g.active.length+1})}
  g.active.push(n);g.attacks++;g.max=Math.max(g.max,g.active.length);max=Math.max(max,g.max);
 }
 return {max,violations,groups:[...groups].map(([group,{max,attacks,over}])=>({group,max,attacks,over}))};
}
export function diagnosePolyphony(tracks,options={}){
 const o=settings(options,tracks.length);
 const {max,violations,groups}=scan(tracks,o);
 return {max,groups,over:violations.length,violations:violations.map(v=>({time:v.note.start,lane:v.note.lane,index:v.note.index,count:v.count,group:v.note.group}))};
}
// A maximum 32nd-note (6 ticks) shortening across the entire repair; never
// alter melody (lane 0), attack, pitch, velocity or lane; no removals/additions.
// All-or-nothing, including inability to encode the rest or to meet the cap.
export function repairPolyphonyMML(mmls,bpm,options={}){
 const o=settings(options,mmls.length);
 let original,before,tails;
 function refused(reason){return {mmls:[...mmls],applied:false,reason,before,after:before,shortened:0};}
 try{
  if(!Number.isInteger(bpm)||bpm<32||bpm>255||mmls.some(m=>m&&(!m.startsWith('T'+bpm+'V')||(m.match(/T\d+/g)||[]).length!==1)))return refused('unsupported-tempo');
  original=mmls.map(parseMML);tails=mmls.map(tailOf);before=diagnosePolyphony(original,o);
  if(!before.over)return refused('already-within-cap');
  const tracks=original.map(rows=>rows.map(n=>({...n}))), ticks=s=>Math.round(s*bpm*Q/60), seconds=t=>t*60/(bpm*Q);
  const changed=new Set();
  let rounds=0,maxRounds=tracks.flat().length*6;
  while(true){
   const bad=scan(tracks,o).violations[0];if(!bad)break;
   if(rounds++>=maxRounds)return refused('iteration-bound');
   const candidates=[];
   for(const p of bad.active){
    if(p.lane===0||o.priority[p.lane]<=o.priority[0]||p.start>=bad.note.start-EPS)continue;
    const row=tracks[p.lane],n=row[p.index],old=original[p.lane][p.index];
    const nowEnd=ticks(n.start+n.duration),originalEnd=ticks(old.start+old.duration);
    const next=ticks(row[p.index+1]?.start??tails[p.lane]);
    for(let delta=1;delta<=6;delta++){
     const end=nowEnd-delta, len=end-ticks(n.start),gap=next-end;
     if(originalEnd-end>6||!validTick(len)||len<=0||!validTick(gap)||end>next||seconds(end)+o.release>bad.note.start+EPS)continue;
     candidates.push({lane:p.lane,index:p.index,duration:seconds(len),delta,priority:o.priority[p.lane]});break;
    }
   }
   candidates.sort((a,b)=>b.priority-a.priority||a.delta-b.delta||b.lane-a.lane||a.index-b.index);
   if(!candidates.length)return refused('unrepairable');
   const c=candidates[0];tracks[c.lane][c.index].duration=c.duration;changed.add(c.lane+':'+c.index);
  }
  const output=mmls.map((m,lane)=>tracks[lane].some((n,i)=>!equal(n.duration,original[lane][i].duration))?editVoice(m,bpm,new Map(original[lane].map((n,i)=>[i,null])),tracks[lane],tails[lane]).mml:m);
  if(output.some(m=>m.length>2400))return refused('character-limit');
  const final=output.map(parseMML);
  if(output.some((m,lane)=>!equal(tailOf(m),tails[lane]))||final.some((rows,lane)=>rows.length!==tracks[lane].length||rows.some((n,i)=>{
   const old=original[lane][i],target=tracks[lane][i];return n.pitch!==old.pitch||n.velocity!==old.velocity||!equal(n.start,old.start)||!equal(n.duration,target.duration)||n.duration<=0||n.duration>old.duration+EPS||old.duration-n.duration>7.5/bpm+EPS;
  })))return refused('roundtrip');
  const after=diagnosePolyphony(final,o);
  if(after.over)return refused('roundtrip-over');
  return {mmls:output,applied:true,reason:'repaired',before,after,shortened:changed.size};
 }catch{return refused('encode-or-input');}
}

// Existing UI stores unscaled references separately. Diagnose and plan on
// actually displayed MML; reconstruct changes from the original references
// so a later volume change still works and current velocity is not scaled twice.
export function repairPolyphonyVoices(voices,bpm,volumes,options={}){
 const old=voices.map(v=>({...v})),shown=old.map(v=>v.mml);
 const fail=reason=>({applied:false,reason,voices:old});
 const result=repairPolyphonyMML(shown,bpm,options);
 if(!result.applied)return fail(result.reason);
 try{
  const updated=old.map((v,i)=>{
   if(result.mmls[i]===shown[i])return v;
   const ref=v.reference??v.mml, source=parseMML(ref),oldShown=parseMML(shown[i]), plan=parseMML(result.mmls[i]);
   if(!equal(tailOf(ref),tailOf(shown[i]))||source.length!==oldShown.length||source.length!==plan.length||source.some((n,j)=>n.pitch!==oldShown[j].pitch||!equal(n.start,oldShown[j].start)||!equal(n.duration,oldShown[j].duration)))throw Error('reference mismatch');
   const edits=source.map((n,j)=>({...n,duration:plan[j].duration}));
   const reference=editVoice(ref,bpm,new Map(source.map((_,j)=>[j,null])),edits,tailOf(ref)).mml;
   const mml=scaleVolume(reference,volumes[i]);
   const got=parseMML(mml);
   if(reference.length>2400||mml.length>2400||!equal(tailOf(mml),tailOf(shown[i]))||got.length!==plan.length||got.some((n,j)=>n.pitch!==plan[j].pitch||n.velocity!==plan[j].velocity||!equal(n.start,plan[j].start)||!equal(n.duration,plan[j].duration)))throw Error('scaled roundtrip');
   return {...v,reference,mml};
  });
  const before=diagnosePolyphony(shown.map(parseMML),options),after=diagnosePolyphony(updated.map(v=>parseMML(v.mml)),options);
  if(after.over)return fail('scaled-roundtrip-over');
  return {...result,voices:updated,before,after};
 }catch{return fail('reference-roundtrip');}
}
