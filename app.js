import {Midi} from '@tonejs/midi';
import {analyzeSamples} from './engine.js';
import {arrangeScore,rebalanceScore,estimateBpm,parseMML} from './arrange.js';
import {WorkletSynthesizer} from 'spessasynth_lib';
import {createFallbackSynth} from './fallback-synth.js';
import {loadPreview} from './preview-loader.js';
import {remainingText} from './progress-time.js';
import {createDettatoClient} from './dettato/client.js';
window.analyzeSamples=analyzeSamples;
const el=id=>document.getElementById(id);
const status=message=>{el('status').textContent=message;const preview=el('preview-status');if(preview)preview.textContent=message};
const previewInstruments=['リュート','マンドリン','ピアノ','フルート','バイオリン','シャリュモー','シロフォン','バスドラム'];
const programs={'リュート':24,'マンドリン':25,'ピアノ':0,'フルート':73,'バイオリン':40,'シャリュモー':71,'シロフォン':13,'バスドラム':0};
const voiceInstruments=new Map(),voiceVolumes=new Map(),activeNotes=new Map();
function voiceKey(player,index){return player+':'+index}
function instrumentChannel(key){return Number(key.split(':')[1])}
function midiPitch(name,pitch){return name==='バスドラム'?36:pitch}
function configureChannel(channel,name){synth.midiChannels[channel].setDrums(name==='バスドラム');synth.programChange(channel,programs[name]);}
function changeVoice(key,name){
 scoreRevision++;voiceInstruments.set(key,name);
 if(!synth)return;
 const channel=instrumentChannel(key),active=activeNotes.get(key);
 if(active)synth.noteOff(channel,active.playingPitch);
 configureChannel(channel,name);
 if(active){active.playingPitch=midiPitch(name,active.pitch);synth.noteOn(channel,active.playingPitch,active.velocity)}
}
let scoreRevision=0, appliedParts=3;
el('switch-ai').onclick=()=>{el('method').value='ai';el('rebuild').click()};
let ctx,synth,synthPromise,workletPromise,soundfontBytes,usingFallback=false,files=[],notes=[],voices=[],sourceBpm=120,playBpm=120,urls=[],sourceKey='',playId=0;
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
const dom=(tag,content)=>{const node=document.createElement(tag);if(content!=null)node.textContent=content;return node};
function select(values,initial){const s=dom('select');for(const v of values)s.add(new Option(v,v));s.value=initial;return s}
function field(name,control){const l=dom('label',name);l.append(control);return l}
function stop(){playId++;if(synth){synth.stopAll(true);if(!usingFallback){synth.destroy();synth=null;synthPromise=null}}activeNotes.clear();}
async function play(events){
 stop();
 if(!events.length){status('このパートに音符がありません。');return;}
 events=events.filter(event=>event.velocity>0);
 if(!events.length){status('音量が0のため音が鳴りません。パートの音量を確認してください。');return;}
 const id=playId;
 try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
 for(const player of el('original').querySelectorAll('audio'))player.pause();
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
function action(label,fn){const b=dom('button',label);b.onclick=()=>{try{Promise.resolve(fn()).catch(e=>status(e.message))}catch(e){status(e.message)}};return b}
function save(bytes,type,name){const u=URL.createObjectURL(new Blob([bytes],{type}));const a=dom('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)}
function render(){
 scoreRevision++;stop();
 playBpm=Number(el('tempo').value)||sourceBpm;
 if(playBpm<32||playBpm>255)throw Error('テンポは32〜255の範囲で設定してください。');
 appliedParts=Number(el('parts').value);
 voices=arrangeScore(notes,sourceBpm,Math.round(playBpm),appliedParts);
 renderVoices();
}
function updateRebalanceVisibility(){
 const show=appliedParts>1&&voices.some(voice=>voice.mml.length>2400);
 el('rebalance').hidden=!show;el('rebalance-hint').hidden=!show;
}
function renderVoices(){
 el('voices').replaceChildren();
 el('summary').textContent=notes.length+'音を採譜 ／ 元テンポ '+sourceBpm+' BPM';
 let tooLong=false,rangeProblem=false;
 for(const voice of voices.slice(0,appliedParts)){
  const box=dom('div');box.className='voice';
  const ta=dom('textarea');ta.readOnly=true;ta.value=voice.mml;
  const label=voice.index===0?'メロディ':'和音'+voice.index;
  ta.setAttribute('aria-label',label+'のMML');
  const key=voiceKey(0,voice.index);
  if(!voiceInstruments.has(key))voiceInstruments.set(key,'リュート');
  if(!voiceVolumes.has(key))voiceVolumes.set(key,12);
  voice.mml=voice.mml.replace(/^(T\d+)V\d+/,(_,tempo)=>tempo+'V'+voiceVolumes.get(key));
  ta.value=voice.mml;
  const instrument=select(previewInstruments,voiceInstruments.get(key));
  instrument.setAttribute('aria-label',label+'の試聴楽器');
  instrument.onchange=()=>changeVoice(key,instrument.value);
  instrument.dataset.voiceKey=key;
  const over=voice.mml.length>2400;tooLong ||= over;rangeProblem ||= voice.outOfRange;
  const heading=dom('strong'),overflow=dom('p','2,400文字を超えています。このままではゲーム内の欄に収まりません。');
  const copy=action('コピー',async()=>{try{await navigator.clipboard.writeText(voice.mml);status(label+'をコピーしました。')}catch{ta.focus();ta.select();status('楽譜を選択しました。コピーを選んでください。')}});
  function refreshCount(){const excessive=voice.mml.length>2400;heading.textContent=label+'　'+voice.mml.length+' / 2400文字'+(excessive?'（上限超過）':'');overflow.hidden=!excessive;copy.disabled=excessive||!voice.mml;updateRebalanceVisibility();}
  const volume=dom('input');volume.type='range';volume.min='0';volume.max='15';volume.value=String(voiceVolumes.get(key));volume.setAttribute('aria-label',label+'の音量');
  const value=dom('span',volume.value);volume.oninput=()=>{scoreRevision++;voiceVolumes.set(key,Number(volume.value));value.textContent=volume.value;voice.mml=voice.mml.replace(/^(T\d+)V\d+/,(_,tempo)=>tempo+'V'+volume.value);ta.value=voice.mml;refreshCount();status(label+'の音量を変更しました。次の試聴から反映されます。')};
  const volumeField=field('音量（次の試聴から反映）',volume);volumeField.append(value);refreshCount();
  box.append(heading,field('試聴楽器',instrument),volumeField,ta,copy,action('試聴',()=>play(parseMML(voice.mml).map(n=>({...n,voiceKey:key})))),action('MML保存',()=>save(voice.mml,'text/plain','erinn-'+label+'.mml')),overflow);
  if(voice.outOfRange)box.append(dom('p','ゲーム内の音域から外れる音が含まれます。MMLは元の音程を保持しますが、ゲーム内では別の高さで鳴る場合があります。')); 
  el('voices').append(box);
 }
 el('result').hidden=false;updateRebalanceVisibility();
 status(tooLong||rangeProblem?'文字数または音域に問題があるパートがあります。':'楽譜ができました。');
}
function original(file){const p=dom('div');p.append(dom('strong',file.name));if(!/\.midi?$/i.test(file.name)){const a=dom('audio');a.controls=true;a.preload='none';a.src=URL.createObjectURL(file);urls.push(a.src);a.onplay=stop;p.append(a)}el('original').append(p)}
async function convert(){
 if(!files.length)throw Error('先に音源を選んでください。');
 el('switch-ai').hidden=true;stop();
 const key=el('method').value+el('sense').value;if(notes.length&&sourceKey===key){render();return}
 const pending=[];let midiTempo,activeClient;el('progress').hidden=false;el('progress').value=0;el('result').hidden=true;
 for(const id of ['files','rebuild','method','sense'])el(id).disabled=true;
 try{
 for(let i=0;i<files.length;i++){const f=files[i];let analysisStarted,downloadStarted;
 const report=v=>{if(!Number.isFinite(v))return;analysisStarted??=performance.now();el('progress').value=v;const eta=remainingText(v,1,(performance.now()-analysisStarted)/1000);status(v===0&&el('method').value==='ai'?f.name+' のAIモデルを準備中…':f.name+' を採譜中　'+Math.round(v*100)+'%（'+eta+'）')};
 if(!/\.midi?$/i.test(f.name)&&el('method').value==='dettato'){
  status('AIモデルを準備中…');
  activeClient=createDettatoClient(result=>{if(result.download){const {loaded,total}=result.download;downloadStarted??=performance.now();if(total>0)el('progress').value=Math.min(1,loaded/total);else el('progress').removeAttribute('value');status('AIモデルを読み込み中　'+(total>0?Math.round(loaded/total*100)+'%（'+remainingText(loaded,total,(performance.now()-downloadStarted)/1000)+'）':'残り時間を計算できません'))}else if(result.stage){if(result.stage==='音の解析を開始します…')analysisStarted=performance.now();el('progress').removeAttribute('value');status(result.stage)}else if(Number.isFinite(result.progress))report(result.progress)});
  const cancel=el('cancel-ai');
  cancel.hidden=false;
  cancel.onclick=()=>{activeClient?.close();cancel.hidden=true};
  await activeClient.prepare();
 }
 status(f.name+' を読み込み中…');let data;try{data=await f.arrayBuffer()}catch{throw Error(f.name+' を読み込めません。ファイルが端末に保存されているか確認し、選び直してください。')}
 if(/\.midi?$/i.test(f.name)){let m;try{m=new Midi(data)}catch{throw Error('MIDIを読み込めません。標準MIDI形式で保存し直してください。')}midiTempo??=m.header.tempos[0]?.bpm;
 m.tracks.forEach((tr,j)=>{if(tr.channel!==9)for(const n of tr.notes)pending.push({pitch:n.midi,start:n.time,duration:n.duration,velocity:n.velocity,track:i+':'+j+':'+(tr.name||'')})});continue}
 status(f.name+' の音声を開いています…');
 const sampleRate=el('method').value==='dettato'?16000:22050;
 let audio;try{const decoder=new OfflineAudioContext(1,1,sampleRate);audio=await decoder.decodeAudioData(data)}catch{throw Error(f.name+' を再生できません。MP3またはPCM WAVで書き出し直してください。')}
 data=null;
 status(f.name+' の音声を採譜用に準備しています…');
 let mono;try{
  if(audio.numberOfChannels===1)mono=Float32Array.from(audio.getChannelData(0));
  else{const offline=new OfflineAudioContext(1,Math.ceil(audio.duration*sampleRate),sampleRate),src=offline.createBufferSource();src.buffer=audio;src.connect(offline.destination);src.start();mono=(await offline.startRendering()).getChannelData(0);}
 }catch{throw Error(f.name+' を採譜用に準備できません。ほかのアプリを閉じるか、短い音源でお試しください。')}
 audio=null;
 status(f.name+' を採譜中…');
 let found;
 if(el('method').value==='dettato'){
  found=await activeClient.transcribe(mono);activeClient.close();activeClient=null;el('cancel-ai').hidden=true;
 }else found=await analyzeSamples(mono,+el('sense').value/100,report,el('method').value);
 for(const n of found)pending.push({...n,track:f.name});
 }if(!pending.length)throw Error('音符を検出できませんでした。感度を上げるか、旋律のステムを選んでください。');notes=pending;sourceKey=key;sourceBpm=Math.min(255,Math.max(32,Math.round(midiTempo||estimateBpm(notes)||120)));render();
 }catch(error){
  if(el('method').value==='dettato')el('switch-ai').hidden=false;
  throw error;
 }finally{el('cancel-ai').hidden=true;activeClient?.close();el('progress').hidden=true;for(const id of ['files','rebuild','method','sense'])el(id).disabled=false}
}
async function choose(list){scoreRevision++;stop();voiceInstruments.clear();voiceVolumes.clear();for(const u of urls)URL.revokeObjectURL(u);urls=[];files=list;notes=[];voices=[];el('original').replaceChildren();el('result').hidden=true;for(const f of files)original(f);await convert()}
el('files').onchange=()=>{const selected=[...el('files').files];el('files').value='';if(selected.length)choose(selected).catch(e=>status(e.message))};
function regroupInWorker(data){
 return new Promise((resolve,reject)=>{
  let worker,timer;
  const finish=(error,result)=>{clearTimeout(timer);if(worker)worker.terminate();error?reject(error):resolve(result)};
  try{
   worker=new Worker('./rebalance-worker.js?v=20261217-mobile2');
   worker.onmessage=event=>event.data.error?finish(Error(event.data.error)):finish(null,event.data.result);
   worker.onerror=()=>finish(Error('worker unavailable'));
   timer=setTimeout(()=>finish(Error('worker timed out')),30000);
   worker.postMessage(data);
  }catch(error){finish(error)}
 });
}
el('rebalance').onclick=async()=>{
 stop();const revision=scoreRevision,button=el('rebalance');button.disabled=true;status('音符を保ったままパートを調整中…');
 const data={voices:voices.map(v=>({...v})),bpm:Math.round(playBpm),partCount:appliedParts,instruments:voices.map(v=>voiceInstruments.get(voiceKey(0,v.index))||'リュート'),volumes:voices.map(v=>voiceVolumes.get(voiceKey(0,v.index))??12)};
 try{
  let result;try{result=await regroupInWorker(data)}catch{if(revision!==scoreRevision)return;await new Promise(resolve=>setTimeout(resolve,0));if(revision!==scoreRevision)return;result=rebalanceScore(data.voices,data.bpm,data.partCount,data.instruments,2400,data.volumes)}
  if(revision!==scoreRevision)return;
  stop();scoreRevision++;voices=result.voices;renderVoices();
  status(result.moved?result.moved+'音を同じ楽器・音量のパートへ移動しました。'+(result.overLimit?'まだ2,400文字を超えています。':'全パートが2,400文字以内です。'):'この設定では、文字数を減らせる振り分けが見つかりませんでした。');
 }catch(e){if(revision===scoreRevision)status('パートを調整できませんでした。'+e.message)}
 finally{button.disabled=false}
};
el('parts').addEventListener('change',()=>scoreRevision++);el('tempo').addEventListener('input',()=>scoreRevision++);
el('rebuild').onclick=()=>convert().catch(e=>status(e.message));el('stop').onclick=()=>{stop();status('試聴を停止しました。')};
el('play').onclick=()=>{const events=[];for(const v of voices)for(const n of parseMML(v.mml))events.push({...n,voiceKey:voiceKey(0,v.index)});play(events).catch(e=>status(e.message))};

const bootstrap=window.__erinnBootstrap;
if(bootstrap){bootstrap.ready=true;el('retry-app').hidden=true;const pending=bootstrap.files;bootstrap.files=null;if(pending&&pending.length)choose(pending).catch(e=>status(e.message));else status('音源を選んでください。')}
