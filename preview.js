import {WorkletSynthesizer} from 'spessasynth_lib';
import {createFallbackSynth} from './fallback-synth.js';
import {loadPreview} from './preview-loader.js';
export const previewInstruments=['リュート','マンドリン','ピアノ','フルート','バイオリン','シャリュモー','シロフォン','バスドラム'];
const programs={'リュート':24,'マンドリン':25,'ピアノ':0,'フルート':73,'バイオリン':40,'シャリュモー':71,'シロフォン':13,'バスドラム':0};

export function createPreview({status, voiceInstruments, pauseOriginal}) {
 const activeNotes = new Map();
 let ctx, synth, synthPromise, workletPromise, soundfontBytes;
 let usingFallback = false, playId = 0;
function instrumentChannel(key){return Number(key.split(':')[1])}
function midiPitch(name,pitch){return name==='バスドラム'?36:pitch}
function configureChannel(channel,name){synth.midiChannels[channel].setDrums(name==='バスドラム');synth.programChange(channel,programs[name]);}
function changeVoice(key,name){
 voiceInstruments.set(key,name);
 if(!synth)return;
 const channel=instrumentChannel(key),active=activeNotes.get(key);
 if(active)synth.noteOff(channel,active.playingPitch);
 configureChannel(channel,name);
 if(active){active.playingPitch=midiPitch(name,active.pitch);synth.noteOn(channel,active.playingPitch,active.velocity)}
}
async function prepareSynth(){
 if(synth)return synth;
 if(!synthPromise)synthPromise=(async()=>{
  const loaded=await loadPreview(async signal=>{
   let instance;
   try{
   if(!ctx.audioWorklet)throw Error('AudioWorklet unavailable');
   workletPromise ||= ctx.audioWorklet.addModule('./soundfont/processor.js').catch(error=>{workletPromise=null;throw error});
   await workletPromise;
   if(!soundfontBytes){
    const response=await fetch('./soundfont/TimGM6mb.sf2',{signal});
    if(!response.ok)throw Error('SoundFont download failed');
    soundfontBytes=await response.arrayBuffer();
   }
   instance=new WorkletSynthesizer(ctx);
   await instance.soundBankManager.addSoundBank(soundfontBytes.slice(0),'preview');
   await instance.isReady;
   if(signal.aborted)throw Error('楽器音源の準備を中止しました。');
   instance.connect(ctx.destination);return instance;
   }catch(error){if(instance)try{instance.destroy()}catch{};throw error}
  },async error=>{
   console.warn('Using compact preview samples:',error);
   try{return await createFallbackSynth(ctx)}
   catch(cause){throw Error('楽器音源を読み込めません。ページを再読み込みしてお試しください。',{cause})}
  });
  synth=loaded.synth;usingFallback=loaded.usingFallback;return synth;
 })().catch(error=>{synthPromise=null;throw error});
 return synthPromise;
}
function stop(){playId++;if(synth){synth.stopAll(true);if(!usingFallback){synth.destroy();synth=null;synthPromise=null}}activeNotes.clear();}
async function play(events){
 stop();
 if(!events.length){status('このパートに音符がありません。');return;}
 events=events.filter(event=>event.velocity>0);
 if(!events.length){status('音量が0のため音が鳴りません。パートの音量を確認してください。');return;}
 const id=playId;
 try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
 pauseOriginal();
 ctx ||= new (window.AudioContext||window.webkitAudioContext)();
 status('音声の準備中…');
 let timer;try{await Promise.race([ctx.resume(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('音声を開始できませんでした。消音設定と音量を確認し、もう一度お試しください。')),5000)})])}finally{clearTimeout(timer)}
 if(id!==playId)return;
 if(ctx.state!=='running')throw Error('音声が停止中です。音量や他のアプリを確認し、もう一度お試しください。');
 status('楽器音源を読み込み中…');
 await prepareSynth();
 if(id!==playId)return;
 for(const event of events){const key=event.voiceKey;if(!voiceInstruments.has(key))voiceInstruments.set(key,'リュート');}
 for(const key of new Set(events.map(event=>event.voiceKey)))configureChannel(instrumentChannel(key),voiceInstruments.get(key));
 const timeline=[];
 for(const event of events){timeline.push({time:event.start,on:true,event});timeline.push({time:event.start+event.duration,on:false,event});}
 timeline.sort((a,b)=>a.time-b.time||Number(a.on)-Number(b.on));
 const start=ctx.currentTime+.2;let cursor=0;
 status(usingFallback?'試聴中（軽量音源）':'試聴中');
 function tick(){
  if(id!==playId)return;
  // Never shift the shared clock: that would stretch the song after a stall.
  const now=ctx.currentTime;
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
  if(cursor<timeline.length)setTimeout(tick,15);else setTimeout(()=>{if(id===playId)status('試聴が終わりました。')},Math.max(0,(start+timeline.at(-1).time-ctx.currentTime)*1000));
 }
 tick();
}

 return {play, stop, changeVoice};
}
