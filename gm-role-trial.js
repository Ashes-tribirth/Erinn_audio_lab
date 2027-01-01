import {infer} from './gm-role-inference.js';
import weights from './gm-role-weights.json' with {type:'json'};
// The copied model rows are private in-memory observations. Only trial URLs
// allocate them, and only until the initial role selection finishes.
export function createGmRoleCapture(){
 const frame=[],onset=[],times=[];
 let invalid=false;
 const observe=(time,frames,onsets,offset)=>{
  if(invalid)return;
  if(!Number.isFinite(time)||(times.length&&time<=times.at(-1))||
    offset<0||offset+88>frames.length||offset+88>onsets.length){
   invalid=true;frame.length=onset.length=times.length=0;return;
  }
  // Native arrays are recycled with the tensors; retain only this real row.
  times.push(time);
  frame.push(Float32Array.from(frames.subarray(offset,offset+88)));
  onset.push(Float32Array.from(onsets.subarray(offset,offset+88)));
 };
 return {observe,frame,onset,times,select:selectGmRole,get invalid(){return invalid;}};
}
export function selectGmRole(cache,bpm,run=infer){
 const captured=cache.gmRole;
 if(!captured)return null;
 try{
  const {frame,onset,times,invalid}=captured;
  if(invalid||!times.length||!cache.raw.length)return {status:'観測不足',notes:null};
  // Skipped digital silence has no observed model rows. Do not substitute
  // invented probabilities for that unobserved audio.
  if(cache.raw.some(n=>n.start>times.at(-1)))return {status:'時刻範囲外',notes:null};
  const {lead}=run(cache.raw,frame,onset,times,bpm,weights);
  if(!Array.isArray(lead)||!lead.length)return {status:'旋律候補なし',notes:null};
  const notes=lead.map(([start,end,pitch])=>({start,duration:end-start,pitch}));
  if(notes.some((n,i)=>!Number.isFinite(n.start)||!Number.isFinite(n.duration)||n.start<0||
    n.duration<=0||!Number.isInteger(n.pitch)||n.pitch<21||n.pitch>108||
    (i&&n.start+1e-9<notes[i-1].start+notes[i-1].duration)))return {status:'旋律候補が不正',notes:null};
  return {status:'selected',notes};
 }catch{return {status:'推論エラー',notes:null};}
 finally{
  captured.frame.length=captured.onset.length=captured.times.length=0;
  delete cache.gmRole;
 }
}
