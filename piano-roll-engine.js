import {editVoice,parseMML} from './arrange.js';
import {scaleVolume} from './dynamics.js';
export const ROLL_TICKS=48;
const clone=voices=>voices.map(v=>({...v}));
const ref=v=>v.reference??v.mml;
function checkBpm(bpm){if(!Number.isInteger(bpm)||bpm<32||bpm>255)throw Error('編集に対応していないテンポです。');}
export function parseRollVoices(voices,bpm){
 checkBpm(bpm);const tick=t=>Math.round(t*bpm*ROLL_TICKS/60);
 return voices.flatMap((v,lane)=>parseMML(ref(v)).map((n,index)=>({lane,index,startTick:tick(n.start),durationTicks:tick(n.start+n.duration)-tick(n.start),pitch:n.pitch,velocity:n.velocity})));
}
export function makeRollHistory(initial,bpm,{limit=2400,volumes=[],historyLimit=50}={}){
 checkBpm(bpm);if(!Number.isInteger(limit)||limit<1||!Number.isInteger(historyLimit)||historyLimit<1)throw Error('編集設定が不正です。');
 let voices=clone(initial),past=[],future=[];
 const seconds=t=>t*60/(bpm*ROLL_TICKS),tick=s=>Math.round(s*bpm*ROLL_TICKS/60);
 const maxTick=Math.max(768,...parseRollVoices(initial,bpm).map(n=>n.startTick+n.durationTicks))+768;
 function apply(cmd){
  const {type,lane,index}=cmd;
  if(!['move','resize','add','delete'].includes(type)||!Number.isInteger(lane)||!voices[lane])throw Error('音符の編集内容が不正です。');
  const original=voices[lane],notes=parseMML(ref(original)),old=notes[index];
  if(type!=='add'&&(!Number.isInteger(index)||!old))throw Error('音符が見つかりません。');
  const edits=new Map(),inserts=[];if(type!=='add')edits.set(index,null);
  if(type!=='delete'){
   const startTick=cmd.startTick??tick(old?.start);
   const durationTicks=cmd.durationTicks??(tick(old?.start+old?.duration)-tick(old?.start));
   const pitch=cmd.pitch??old?.pitch,velocity=type==='add'?(cmd.velocity??.8):old.velocity;
   if(!Number.isSafeInteger(startTick)||startTick<0||!Number.isSafeInteger(durationTicks)||durationTicks<3||startTick+durationTicks>maxTick||!Number.isInteger(pitch)||pitch<28||pitch>101||!Number.isFinite(velocity)||velocity<0||velocity>1)throw Error('音符の位置・長さ・高さを確認してください。');
   if(old&&type!=='add'&&pitch===old.pitch&&Math.abs(seconds(startTick)-old.start)<1e-8&&Math.abs(seconds(durationTicks)-old.duration)<1e-8)return clone(voices);
   inserts.push({pitch,start:seconds(startTick),duration:seconds(durationTicks),velocity:Math.round(velocity*15)/15});
  }
  const result=editVoice(ref(original),bpm,edits,inserts),scaled=scaleVolume(result.mml,volumes[lane]??12);
  if(!scaled&&!voices.some((v,i)=>lane!==i&&v.mml))throw Error('曲の最後の1音は削除できません。');
  if(scaled.length>limit)throw Error(limit+'文字を超えるため、編集を適用しませんでした。');
  const next=clone(voices);next[lane]={...original,reference:result.mml,mml:scaled,outOfRange:result.outOfRange};
  past.push(voices);if(past.length>historyLimit)past.shift();voices=next;future=[];return clone(voices);
 }
 return {apply,get voices(){return clone(voices)},get notes(){return parseRollVoices(voices,bpm)},get canUndo(){return past.length>0},get canRedo(){return future.length>0},undo(){if(past.length){future.push(voices);voices=past.pop()}return clone(voices)},redo(){if(future.length){past.push(voices);voices=future.pop()}return clone(voices)}};
}
