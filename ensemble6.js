import {lead6,prepareLead6} from './lead6.js';
import {harmony6} from './harmony6.js';
import {encode,parseMML} from './arrange.js';
import {projectLine} from './lead-grid.js';

// Use one clock for all six parts. Preserve silence and avoid inventing
// attacks when an observation straddles two grid cells.
function writeLine(line,bpm,play,volume,refine=false,pitchRange=undefined){
 const {events}=projectLine(line,bpm,refine,pitchRange);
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
// Select the source-time line exactly once, using the initially proposed
// source clock (not later notation/playback choices). This preserves the
// existing DP without tuning its weights or pretending it is beat-free.
export function selectEnsembleLead(cache,sourceClock){
 if(!cache.leadSelection){
  if(!Number.isFinite(sourceClock)||sourceClock<=0)throw Error('旋律選択の基準テンポが不正です。');
  const trial=cache.gmRole?cache.gmRole.select(cache,sourceClock):null;
  const freezeSelection=notes=>Object.freeze({bpm:sourceClock,notes:Object.freeze(notes.map(n=>Object.freeze(n)))});
  const baseline=freezeSelection(lead6(cache.raw,sourceClock,cache.evidence));
  if(trial?.notes)cache.gmRoleBaselineSelection=baseline;
  if(trial)cache.gmRoleResult=trial.status;
  cache.leadSelection=trial?.notes?freezeSelection(trial.notes):baseline;
 }
 return cache.leadSelection;
}
// Evaluate the actual encoded six voices at the current grid, not the
// number of raw detections: fragmentation reduction can be legitimate.
export function gmRoleCollapseReason(candidate,baseline){
 const duration=voice=>parseMML(voice).reduce((sum,n)=>sum+n.duration,0);
 const reference=duration(baseline[0]),observed=duration(candidate[0]);
 if(!observed&&reference>0)return '主旋律の全消失を防止';
 if(baseline.slice(1).some(v=>duration(v)>0)&&!candidate.slice(1).some(v=>duration(v)>0))
  return '伴奏の全消失を防止';
 // Majority loss is a catastrophic-loss guard, not a quality score.
 if(observed*2+1e-9<reference)return '主旋律の発音時間の過半欠落を防止';
 return null;
}
export function renderEnsemble(cache,bpm,play=bpm,leadRange=null){
 // Selection stays fixed on the source clock. Re-evaluate the guard on
 // every notation grid, without re-running either selector.
 const selection=selectEnsembleLead(cache,bpm);
 const encodeSelection=({notes})=>[notes,...harmony6(cache.rows,bpm,notes)].map((line,i)=>writeLine(line,bpm,play,[15,11,10,10,9,12][i],i===0,i===0?leadRange:undefined));
 const mmls=encodeSelection(selection);
 const baselineSelection=cache.gmRoleBaselineSelection;
 if(baselineSelection){
  const baseline=encodeSelection(baselineSelection);
  const reason=gmRoleCollapseReason(mmls,baseline);
  if(reason)return {mmls:baseline,selection:baselineSelection,status:reason};
 }
 return {mmls,selection,status:cache.gmRoleResult};
}
export function ensemble6(cache,bpm,play=bpm,leadRange=null){
 return renderEnsemble(cache,bpm,play,leadRange).mmls;
}
