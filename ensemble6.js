import {lead6,prepareLead6} from './lead6.js';
import {harmony6} from './harmony6.js';
import {encode,parseMML} from './arrange.js';

// Use one clock for all six parts. Preserve silence and avoid inventing
// attacks when an observation straddles two grid cells.
function writeLine(line,bpm,play,volume){
 const ticks=s=>12*Math.round(s*bpm/15);
 const events=[];
 for(const n of line){
  if(!Number.isInteger(n.pitch)||n.pitch<28||n.pitch>101||!(n.duration>0))continue;
  const start=Math.max(0,ticks(n.start));
  const end=Math.max(start+12,ticks(n.start+n.duration));
  const last=events.at(-1);
  if(last&&last.start===start){
   if(last.end>=end)continue;
   events.pop();
  }else if(last&&last.end>start)last.end=start;
  events.push({pitch:n.pitch,start,end});
 }
 return events.length?encode({volume,events},0,events.at(-1).end,play):'';
}
// Keep raw mixture evidence for the existing DP. Only the render path has
// the current user-selected ghost suppression/restorations and ordinary score.
export function prepareEnsemble(raw,mono,rate){
 return {raw,evidence:prepareLead6(raw,mono,rate)};
}
// The independent ordinary arranger must retain every filtered note in its
// first voice and leave every accompaniment voice empty. The existing
// release-tail geometry check alone does not prove a single playable voice.
export function ordinarySolo(filtered,ordinary){
 if(!Array.isArray(filtered)||!filtered.length||typeof ordinary!=='function')return null;
 if(filtered.some(n=>!Number.isInteger(n.pitch)||!Number.isFinite(n.start)||n.start<0||!Number.isFinite(n.duration)||n.duration<=0))return null;
 if(new Set(filtered.map(n=>n.track)).size>1)return null;
 if(filtered.some(n=>/^(?:bass|backing|accomp(?:animent)?|harmony|chord)(?::|$)/i.test(String(n.track??''))||
  /^(?:bass|backing|accomp(?:animent)?|harmony|chord|other)$/i.test(String(n.role??''))))return null;
 const ordered=[...filtered].sort((a,b)=>a.start-b.start||a.pitch-b.pitch);
 const soloGeometry=ordered.every((n,i)=>{
  if(!i)return true;
  const p=ordered[i-1];
  return n.start-p.start>=.045&&p.start+p.duration-n.start<=Math.min(.1,p.duration*.35);
 });
 if(!soloGeometry)return null;
 const normal=ordinary();
 if(!Array.isArray(normal)||normal.length!==6||!normal[0]?.mml||normal.slice(1).some(v=>v?.mml))return null;
 if(parseMML(normal[0].mml).length!==ordered.length)return null;
 return normal;
}
export function ensemble6({raw,evidence,rows},bpm,play=bpm){
 const lead=lead6(raw,bpm,evidence);
 const harmony=harmony6(rows,bpm,lead);
 return [lead,...harmony].map((line,i)=>writeLine(line,bpm,play,[15,11,10,10,9,12][i]));
}
