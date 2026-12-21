import {filterSunoEnergy} from './suno-energy.js';
import {arrangeScore,estimateBpm,parseMML} from './arrange.js';
import {estimatePulse} from './pulse.js';

const roles=[
 ['lead','Lead Vocals','メロディ','フルート',/(?:^| )(?:lead (?:vocals?|vox)|main (?:vocals?|vox)|lead|主旋律|リードボーカル)$/i],
 ['backing','Backing Vocals','対旋律','バイオリン',/(?:^| )(?:(?:backing|background|back|bg) (?:vocals?|vox)|backing|コーラス|バックボーカル)$/i],
 ['bass','Bass','低音','リュート',/(?:^| )(?:bass(?: guitar)?|ベース)$/i],
 ['keys','Keyboard','伴奏','ピアノ',/(?:^| )(?:keyboard[s]?|keys|piano|キーボード|ピアノ)$/i],
 ['guitar','Guitar','伴奏','リュート',/(?:^| )(?:guitars?|ギター)$/i],
 ['strings','Strings','伴奏','バイオリン',/(?:^| )(?:strings?|ストリングス)$/i],
 ['synth','Synth','伴奏','シャリュモー',/(?:^| )(?:synth(?:s|esizer)?|シンセ)$/i],
 ['brass','Brass','伴奏','シャリュモー',/(?:^| )(?:brass|ブラス)$/i],
 ['woodwinds','Woodwinds','伴奏','フルート',/(?:^| )(?:wood ?winds?|木管)$/i],
 ['other','Other','伴奏','ピアノ',/(?:^| )(?:other|その他)$/i],
 ['drums','Drums','打楽器','バスドラム',/(?:^| )(?:drums?(?: kit)?|ドラム)$/i],
 ['percussion','Percussion','打楽器','シロフォン',/(?:^| )(?:percussion|パーカッション)$/i]
];
export const sunoRoles=roles.map(([id,name,role,instrument])=>({id,name,role,instrument}));
const byId=new Map(sunoRoles.map(x=>[x.id,x]));
const isDrum=id=>id==='drums'||id==='percussion';
export const midiName=name=>/\.midi?$/i.test(name);
export function sunoRoleFromName(name){
 const n=String(name??'').normalize('NFKC').replace(/\.[a-z0-9]+$/i,'')
   .replace(/\s*\(\d+\)\s*$/,'').replace(/[\s_.()[\]{}\-–—]+/g,' ').trim();
 // Priority matters for labels ending in a bare instrument name (e.g. Bass Guitar).
 return roles.find(r=>r[4].test(n))?.[0]??'ignore';
}
export function sunoPlan(files,selected,includeDrums=false){
 const slots=Array(6).fill(null), omitted=[],seen=new Set();
 const input=files.map((file,index)=>{
  const role=selected[index]??sunoRoleFromName(file.name);
  const row={index,role,name:file.name};
  if(midiName(file.name)){omitted.push({...row,reason:'MIDIは対象外'});return null;}
  if(!byId.has(role)){omitted.push({...row,reason:'役割未指定・除外'});return null;}
  if(!includeDrums&&isDrum(role)){omitted.push({...row,reason:'打楽器を除外'});return null;}
  return row;
 }).filter(Boolean);
 for(const [slot,role] of ['lead','backing','bass'].entries()){
  const used=input.filter(x=>x.role===role);
  if(used.length>1)throw Error(byId.get(role).name+'が複数あります。各固定パートには1本だけ割り当ててください。');
  slots[slot]=used[0]??null;
  if(used[0])seen.add(used[0].index);
 }
 let next=3;
 for(const {id} of sunoRoles.slice(3)){
  for(const row of input.filter(x=>x.role===id)){
   if(next<6){slots[next++]=row;seen.add(row.index);}
  }
 }
 for(const row of input)if(!seen.has(row.index))omitted.push({...row,reason:'6パートの枠外'});
 return {slots,omitted};
}
export function sunoLabel(roles,index){
 const info=byId.get(roles[index]);
 if(index<3){
  const effect=['メロディ','対旋律','低音'][index];
  return effect+'（'+(info?.name??'未割り当て')+'）';
 }
 return info?info.role+'（'+info.name+'）':'伴奏'+(index-2)+'（未割り当て）';
}
export const sunoInstrument=id=>byId.get(id)?.instrument;
export function validSunoRoles(list){
 return Array.isArray(list)&&list.length===6&&list.every((v,i)=>v===null||
   (i<3?v===['lead','backing','bass'][i]:byId.has(v)&&!['lead','backing','bass'].includes(v)));
}

// Use individual, pitched stems as tempo evidence. Never combine all notes or wave
// envelopes to estimate the reference pulse. A beat is only a grid estimate.
export function sunoTempoDetails(plan,stemInfo){
 const weights={bass:4,keys:3,guitar:3,lead:3,backing:1,strings:1,synth:1,brass:1,woodwinds:1,other:1,drums:0,percussion:0};
 const evidence=[];
 for(const stem of plan.slots.filter(Boolean)){
  const record=stemInfo.get(stem.index);
  if(!record?.notes.length||!weights[stem.role])continue;
  const pulse=estimatePulse(record.bins);
  const attacks=new Set(record.notes.map(n=>Math.round(n.start*100/4)));
  const onset=attacks.size>=4?estimateBpm(record.notes):null;
  if(pulse||onset)evidence.push({pulse,onset,weight:weights[stem.role]});
 }
 if(!evidence.length)return {bpm:120,alternate:null};
 const support=(estimate,b)=>estimate?Math.max(0,1-Math.abs(estimate-b)/5):0;
 const score=b=>evidence.reduce((v,e)=>v+e.weight*(e.pulse&&e.onset
   ?(support(e.pulse,b)+support(e.onset,b))/2
   :support(e.pulse??e.onset,b)*.6),0);
 const candidates=[...new Set(evidence.flatMap(e=>[e.pulse,e.onset]).filter(Boolean))];
 candidates.sort((a,b)=>score(b)-score(a)||a-b);
 const best=candidates[0];
 const alternate=candidates.find(b=>(Math.abs(b-2*best)<=5||Math.abs(best-2*b)<=5)&&score(b)>=score(best)*.85)??null;
 // A clear half/double ambiguity can be settled in the ordinary dance-tempo
 // range only when independent stems support the faster pulse and its
 // aggregate evidence is close. A genuine slow pulse is not just doubled.
 if(best<=75&&alternate>best&&
    evidence.filter(e=>support(e.pulse,alternate)>0||support(e.onset,alternate)>0).length>=2&&
    evidence.some(e=>support(e.pulse,alternate)>=.6))return {bpm:alternate,alternate:best};
 return {bpm:best,alternate};
}

export const sunoTempo=(plan,stemInfo)=>sunoTempoDetails(plan,stemInfo).bpm;

// Each selected stem is encoded separately in a monophonic lane. No other
// stem can fill a gap, change a fixed role, or collapse a unison across lanes.
export function arrangeSunoStems(plan,stemInfo,sourceBpm,playingBpm,options={}){
 let input=0,emitted=0,energyExcluded=0;
 const counts=[];
 const voices=plan.slots.map((stem,index)=>{
  const source=stem?stemInfo.get(stem.index)?.notes??[]:[];
  input+=source.length;
  const pitched=!isDrum(stem?.role);
  const gated=pitched?filterSunoEnergy(source,stemInfo.get(stem?.index)?.bins):{notes:source,removed:[]};
  energyExcluded+=gated.removed.length;
  const chosen=options.minMs&&index>=3?gated.notes.filter(n=>n.duration*1000>=options.minMs):gated.notes;
  const base=chosen.length
   ?arrangeScore(chosen.map(n=>({...n,track:undefined})),sourceBpm,playingBpm,1,'normal',0,options.dynamic??true,
      false,options.rhythm??'standard',true,false,48,pitched&&options.ranges?[options.ranges[index]]:null)[0]
   :{mml:'',outOfRange:false,folded:0};
  const count=parseMML(base.mml).length;
  counts.push(count);emitted+=count;
  return {...base,index};
 });
 return {voices,input,emitted,counts,energyExcluded};
}
