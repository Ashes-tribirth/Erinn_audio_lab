import {WorkletSynthesizer} from 'spessasynth_lib';
import {createFallbackSynth} from './fallback-synth.js';
import {loadPreview} from './preview-loader.js';
import {previewProgram,validateSoundBank,assertSoundBankPreset} from './soundbank.js';
export const previewInstruments=['リュート','マンドリン','ピアノ','フルート','バイオリン','シャリュモー','シロフォン','バスドラム'];

export function createPreview({status, voiceInstruments, pauseOriginal,onPosition}) {
 const activeNotes = new Map();
 let ctx, synth, synthPromise, workletPromise, soundfontBytes;
 let usingFallback = false, playId = 0;
 let localBank=null, bankMode='gm', bankRevision=0, bankSelection=0;
function instrumentChannel(key){return Number(key.split(':')[1])}
function midiPitch(name,pitch){return name==='バスドラム'?36:pitch}
function configureChannel(channel,name){const {program,drums}=previewProgram(name,localBank?bankMode:'gm');synth.midiChannels[channel].setDrums(drums);synth.programChange(channel,program);}
function changeVoice(key,name){
 voiceInstruments.set(key,name);
 if(!synth)return;
 try{if(localBank)assertSoundBankPreset(synth.presetList,name,bankMode)}catch(error){stop();status(error.message);return;}
 const channel=instrumentChannel(key),active=activeNotes.get(key);
 if(active)synth.noteOff(channel,active.playingPitch);
 configureChannel(channel,name);
 if(active){active.playingPitch=midiPitch(name,active.pitch);synth.noteOn(channel,active.playingPitch,active.velocity)}
}
async function prepareSynth(){
 if(synth)return synth;
 if(!synthPromise){
 const revision=bankRevision,file=localBank;
 const pending=(async()=>{
  const loaded=await loadPreview(async signal=>{
   let instance;
   try{
   if(!ctx.audioWorklet)throw Error('AudioWorklet unavailable');
   workletPromise ||= ctx.audioWorklet.addModule('./soundfont/processor.js').catch(error=>{workletPromise=null;throw error});
   await workletPromise;
   if(!file&&!soundfontBytes){
    const response=await fetch('./soundfont/TimGM6mb.sf2',{signal});
    if(!response.ok)throw Error('SoundFont download failed');
    soundfontBytes=await response.arrayBuffer();
   }
   const bytes=file?await file.arrayBuffer():soundfontBytes.slice(0);
   if(signal.aborted||revision!==bankRevision)throw Error('楽器音源の準備を中止しました。');
   instance=new WorkletSynthesizer(ctx);
   await instance.soundBankManager.addSoundBank(bytes,'preview');
   await instance.isReady;
   if(signal.aborted)throw Error('楽器音源の準備を中止しました。');
   instance.connect(ctx.destination);return instance;
   }catch(error){if(instance)try{instance.destroy()}catch{};throw error}
  },async error=>{
   if(file||revision!==bankRevision)throw Error('選択した楽器音源を再生できません。別のファイルを選ぶか標準音源に戻してください。',{cause:error});
   console.warn('Using compact preview samples:',error);
   try{return await createFallbackSynth(ctx)}
   catch(cause){throw Error('楽器音源を読み込めません。ページを再読み込みしてお試しください。',{cause})}
  });
  if(revision!==bankRevision){try{loaded.synth.destroy?.()}catch{};throw Error('楽器音源が変更されました。');}
  synth=loaded.synth;usingFallback=loaded.usingFallback;return synth;
 })();
 synthPromise=pending;
 pending.catch(()=>{if(synthPromise===pending)synthPromise=null});
 }
 return synthPromise;
}
const pause=document.getElementById('pause');
const seek=document.getElementById('seek');
const clock=document.getElementById('clock');
let selection=[], duration=0, position=0, running=false, dragging=false, origin=0;
function timeLabel(seconds){
 return Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
}
function showPosition(seconds){
 const label=timeLabel(seconds)+' / '+timeLabel(duration);
 if(clock.textContent!==label)clock.textContent=label;
 if(!dragging)seek.value=String(seconds);
 seek.setAttribute('aria-valuetext',label);onPosition?.(seconds);
}
function silence(){
 playId++;
 if(synth){
  synth.stopAll(true);
  if(!usingFallback){synth.destroy();synth=null;synthPromise=null}
 }
 activeNotes.clear();
 running=false;
}
function stop(){
 silence();
 selection=[];duration=position=0;dragging=false;
 pause.disabled=seek.disabled=true;
 pause.textContent='一時停止';
 seek.min='0';seek.step='any';seek.max='0';
 showPosition(0);
}
stop();
async function setSoundBank(file,mode='gm'){
 const selection=++bankSelection;
 if(file)await validateSoundBank(file,mode);
 if(selection!==bankSelection)return false;
 stop();
 // Invalidate pending loads and dispose any retained compact synth.
 bankRevision++;
 if(synth){try{synth.destroy?.()}catch{};synth=null;}
 synthPromise=null;usingFallback=false;
 localBank=file||null;bankMode=file?mode:'gm';
 return true;
}
function pauseAtCurrentTime(message){
 if(running)position=Math.min(duration,Math.max(position,ctx.currentTime-origin));
 silence();
 dragging=false;
 showPosition(position);
 pause.disabled=seek.disabled=false;
 pause.textContent='再開';
 status(message);
}
function pauseIfInterrupted(){
 if(ctx.state==='running')return false;
 pauseAtCurrentTime('音声が中断されました。「再開」を押してください。');
 return true;
}
pause.onclick=()=>{
 if(!running){restart();return}
 pauseAtCurrentTime('一時停止中');
};
// Keep the slider under direct user control until the drag commits.
seek.oninput=()=>{dragging=true;showPosition(Number(seek.value))};
seek.onchange=()=>{
 dragging=false;
 position=Number(seek.value);
 showPosition(position);
 if(running && position<duration)restart();
 else if(position>=duration){
  silence();pause.textContent='最初から再生';status('試聴が終わりました。');
 }else pause.textContent='再開';
};
seek.onblur=()=>{if(dragging)seek.onchange()};
seek.onpointercancel=()=>{
 dragging=false;
 showPosition(running?Math.min(duration,Math.max(position,ctx.currentTime-origin)):position);
};
function restart(){
 if(!selection.length)return;
 silence();
 if(position>=duration)position=0;
 return startFromPosition();
}
async function play(events){
 stop();
 if(!events.length){status('このパートに音符がありません。');return;}
 events=events.filter(event=>event.velocity>0);
 if(!events.length){status('音量が0のため音が鳴りません。パートの音量を確認してください。');return;}
 selection=events;
 duration=events.reduce((end,n)=>Math.max(end,n.start+n.duration),0);
 seek.max=String(duration);
 return startFromPosition();
}
async function startFromPosition(){
 const id=playId;
 const events=selection;
 let failure='音声を開始できませんでした。消音設定と音量を確認し、もう一度お試しください。';
 pause.disabled=seek.disabled=true;
 showPosition(position);
 try{
 try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
 pauseOriginal();
 ctx ||= new (window.AudioContext||window.webkitAudioContext)();
 status('音声の準備中…');
 let timer;try{await Promise.race([ctx.resume(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('音声を開始できませんでした。消音設定と音量を確認し、もう一度お試しください。')),5000)})])}finally{clearTimeout(timer)}
 if(id!==playId)return;
 if(ctx.state!=='running')throw Error('音声が停止中です。音量や他のアプリを確認し、もう一度お試しください。');
 status('楽器音源を読み込み中…');
 failure='楽器音源を読み込めません。ページを再読み込みしてお試しください。';
 if(localBank)for(const event of events)previewProgram(voiceInstruments.get(event.voiceKey)??'ピアノ',bankMode);
 await prepareSynth();
 if(id!==playId || pauseIfInterrupted())return;
 if(localBank){
  // The preset-list notification can arrive after addSoundBank resolves.
  for(let i=0;i<20&&!synth.presetList?.length;i++){
   await new Promise(resolve=>setTimeout(resolve,50));
   if(id!==playId)return;
  }
  for(const key of new Set(events.map(event=>event.voiceKey)))assertSoundBankPreset(synth.presetList,voiceInstruments.get(key)??'ピアノ',bankMode);
 }
 failure='試聴を開始できませんでした。ページを再読み込みしてお試しください。';
 for(const event of events){const key=event.voiceKey;if(!voiceInstruments.has(key))voiceInstruments.set(key,'ピアノ');}
 for(const key of new Set(events.map(event=>event.voiceKey)))configureChannel(instrumentChannel(key),voiceInstruments.get(key));
 const timeline=[];
 // Normalize sub-nanosecond float error at note boundaries; simultaneous note-offs sort before note-ons.
 const eventTime=seconds=>Math.round(seconds*1e9)/1e9;
 for(const event of events){
  const end=event.start+event.duration;
  if(end<=position)continue;
  timeline.push({time:eventTime(Math.max(position,event.start)),on:true,event});
  timeline.push({time:eventTime(end),on:false,event});
 }
 timeline.sort((a,b)=>a.time-b.time||Number(a.on)-Number(b.on));
 const start=ctx.currentTime+.2-position;let cursor=0,updated=-1;
 origin=start;running=true;
 pause.disabled=seek.disabled=false;
 pause.textContent='一時停止';
 status(localBank?'試聴中（選択した楽器音源）':usingFallback?'試聴中（軽量音源）':'試聴中');
 function tick(){
  if(id!==playId || pauseIfInterrupted())return;
  // Never shift the shared clock: that would stretch the song after a stall.
  const now=ctx.currentTime;
  if(!dragging && now-updated>=.1){
   showPosition(Math.min(duration,Math.max(position,now-origin)));
   updated=now;
  }
  if(cursor<timeline.length && start+timeline[cursor].time<now-.025){
   stop();status('端末の処理が追いつかず試聴を停止しました。他のアプリを閉じて、もう一度お試しください。');return;
  }
  while(cursor<timeline.length && start+timeline[cursor].time<=now+.3){
   const item=timeline[cursor++],event=item.event,key=event.voiceKey,channel=instrumentChannel(key);
   if(item.on){
    const name=voiceInstruments.get(key),pitch=midiPitch(name,event.pitch),velocity=Math.max(1,Math.min(127,Math.round(event.velocity*127)));
    synth.noteOn(channel,pitch,velocity,{time:start+item.time});
    activeNotes.set(key,{pitch:event.pitch,playingPitch:pitch,velocity});
   }else{
    const active=activeNotes.get(key);
    if(active){synth.noteOff(channel,active.playingPitch,{time:start+item.time});activeNotes.delete(key);}
   }
  }
  if(now<start+duration || dragging)setTimeout(tick,cursor<timeline.length?15:80);
  else{
   running=false;position=duration;
   if(!dragging)showPosition(duration);
   pause.textContent='最初から再生';
   status('試聴が終わりました。');
  }
 }
 tick();
 }catch(error){
  if(id!==playId)return;
  console.warn('Preview start failed:',error);
  stop();status(localBank?error.message||failure:failure);
 }
}

 return {play, stop, changeVoice,setSoundBank};
}
