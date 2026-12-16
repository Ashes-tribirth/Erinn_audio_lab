import {Midi} from '@tonejs/midi';
import {analyzeSamples} from './engine.js';
import {arrangeScore,estimateBpm,parseMML} from './arrange.js';
import {previewInstruments,setPreviewSound} from './preview-sound.js';
window.analyzeSamples=analyzeSamples;
const el=id=>document.getElementById(id);
const status=message=>el('status').textContent=message;
const voiceInstruments=new Map(),activeSounds=new Set();
function voiceKey(player,index){return player+':'+index}
function changeVoice(key,name){
 voiceInstruments.set(key,name);
 for(const active of activeSounds) if(active.key===key) setPreviewSound(ctx,active.oscillator,active.gain,name,active.pitch,active.velocity,active.start,active.end);
}
let ctx,files=[],notes=[],voices=[],sourceBpm=120,playBpm=120,urls=[],sourceKey='',playId=0,bus;
const dom=(tag,content)=>{const node=document.createElement(tag);if(content!=null)node.textContent=content;return node};
function select(values,initial){const s=dom('select');for(const v of values)s.add(new Option(v,v));s.value=initial;return s}
function field(name,control){const l=dom('label',name);l.append(control);return l}
function stop(){playId++;if(bus){bus.disconnect();bus=null;}activeSounds.clear();}
async function play(events){
 stop();ctx ||= new AudioContext();await ctx.resume();const id=playId;
 bus=ctx.createGain();bus.gain.value=.12;bus.connect(ctx.destination);
 const start=ctx.currentTime+.06;let cursor=0;events.sort((a,b)=>a.start-b.start);
 function tick(){if(id!==playId)return;while(cursor<events.length&&events[cursor].start<ctx.currentTime-start+.35){
  const e=events[cursor++],t=start+e.start,end=t+Math.max(.025,e.duration),g=ctx.createGain(),o=ctx.createOscillator();
  const name=voiceInstruments.get(e.voiceKey)||e.instrument||'リュート';
  setPreviewSound(ctx,o,g,name,e.pitch,e.velocity,t,end);
  o.connect(g);g.connect(bus);o.start(t);o.stop(end+.04);
  const active={key:e.voiceKey,oscillator:o,gain:g,pitch:e.pitch,velocity:e.velocity,start:t,end};activeSounds.add(active);
  o.onended=()=>{activeSounds.delete(active);o.disconnect();g.disconnect()};
 }if(cursor<events.length)setTimeout(tick,100)}tick();
}
function action(label,fn){const b=dom('button',label);b.onclick=()=>Promise.resolve().then(fn).catch(e=>status(e.message));return b}
function save(bytes,type,name){const u=URL.createObjectURL(new Blob([bytes],{type}));const a=dom('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)}
function render(){
 stop();
 playBpm=Number(el('tempo').value)||sourceBpm;
 if(playBpm<32||playBpm>255)throw Error('テンポは32〜255の範囲で設定してください。');
 voices=arrangeScore(notes,sourceBpm,Math.round(playBpm),Number(el('parts').value));
 el('voices').replaceChildren();
 el('summary').textContent=notes.length+'音を採譜 ／ 元テンポ '+sourceBpm+' BPM';
 let tooLong=false;
 for(const voice of voices){
  const box=dom('div');box.className='voice';
  const ta=dom('textarea');ta.readOnly=true;ta.value=voice.mml;
  const label=voice.index===0?'メロディ':'和音'+voice.index;
  ta.setAttribute('aria-label',label+'のMML');
  const key=voiceKey(0,voice.index);
  if(!voiceInstruments.has(key))voiceInstruments.set(key,'リュート');
  const instrument=select(previewInstruments,voiceInstruments.get(key));
  instrument.setAttribute('aria-label',label+'の試聴楽器');
  instrument.onchange=()=>changeVoice(key,instrument.value);
  instrument.dataset.voiceKey=key;
  const over=voice.mml.length>2400;tooLong ||= over;
  const count=voice.mml.length+' / 2400文字'+(over?'（上限超過）':'');
  const copy=action('コピー',async()=>{try{await navigator.clipboard.writeText(voice.mml);status(label+'をコピーしました。')}catch{ta.focus();ta.select();status('楽譜を選択しました。コピーを選んでください。')}});
  copy.disabled=over||!voice.mml;
  box.append(dom('strong',label+'　'+count),field('試聴楽器',instrument),ta,copy,action('試聴',()=>play(parseMML(voice.mml).map(n=>({...n,voiceKey:key})))),action('MML保存',()=>save(voice.mml,'text/plain','erinn-'+label+'.mml')));
  if(over)box.append(dom('p','2,400文字を超えています。このままではゲーム内の欄に収まりません。'));
  el('voices').append(box);
 }
 el('result').hidden=false;
 status(tooLong?'2,400文字を超えたパートがあります。':'楽譜ができました。');
}
function original(file){const p=dom('div');p.append(dom('strong',file.name));if(!/\.midi?$/i.test(file.name)){const a=dom('audio');a.controls=true;a.preload='none';a.src=URL.createObjectURL(file);urls.push(a.src);a.onplay=stop;p.append(a)}el('original').append(p)}
async function convert(){
 if(!files.length)throw Error('先に音源を選んでください。');
 const key=el('method').value+el('sense').value;if(notes.length&&sourceKey===key){render();return}
 const pending=[];let midiTempo;el('progress').hidden=false;el('progress').value=0;el('result').hidden=true;
 for(const id of ['files','rebuild'])el(id).disabled=true;
 try{
 for(let i=0;i<files.length;i++){const f=files[i];status(f.name+' を読み込み中…');const data=await f.arrayBuffer();
 if(/\.midi?$/i.test(f.name)){let m;try{m=new Midi(data)}catch{throw Error('MIDIを読み込めません。標準MIDI形式で保存し直してください。')}midiTempo??=m.header.tempos[0]?.bpm;
 m.tracks.forEach((tr,j)=>{if(tr.channel!==9)for(const n of tr.notes)pending.push({pitch:n.midi,start:n.time,duration:n.duration,velocity:n.velocity,track:i+':'+j})});continue}
 let audio;try{const decoder=new OfflineAudioContext(1,1,22050);audio=await decoder.decodeAudioData(data)}catch{throw Error(f.name+' を再生できません。MP3またはPCM WAVで書き出し直してください。')}
 const sampleRate=el('method').value==='dettato'?16000:22050;const offline=new OfflineAudioContext(1,Math.ceil(audio.duration*sampleRate),sampleRate);const src=offline.createBufferSource();src.buffer=audio;src.connect(offline.destination);src.start();const mono=(await offline.startRendering()).getChannelData(0);
 status(f.name+' を採譜中…');
 const report=v=>{el('progress').value=(i+v)/files.length;status(f.name+' を採譜中　'+Math.round(v*100)+'%')};
 let found;
 if(el('method').value==='dettato'){
  status('dettatoのモデルを準備中…初回は約80MBを読み込みます。端末によっては採譜に長時間かかります。');
  try{found=await new Promise((resolve,reject)=>{const worker=new Worker('./dettato/js/worker.js',{type:'module'});worker.onmessage=event=>{if(event.data.error){worker.terminate();reject(Error(event.data.error))}else if(event.data.notes){worker.terminate();resolve(event.data.notes)}else report(event.data.progress)};worker.onerror=error=>{worker.terminate();reject(error)};worker.postMessage(mono.buffer,[mono.buffer]);})}catch(error){throw Error('dettatoでの採譜に失敗しました。ページを開き直すか、標準のAI採譜をお試しください。')}
 }else found=await analyzeSamples(mono,+el('sense').value/100,report,el('method').value);
 for(const n of found)pending.push({...n,track:f.name});
 }if(!pending.length)throw Error('音符を検出できませんでした。感度を上げるか、旋律のステムを選んでください。');notes=pending;sourceKey=key;sourceBpm=Math.min(255,Math.max(32,Math.round(midiTempo||estimateBpm(notes)||120)));render();
 }finally{el('progress').hidden=true;for(const id of ['files','rebuild'])el(id).disabled=false}
}
async function choose(list){stop();voiceInstruments.clear();for(const u of urls)URL.revokeObjectURL(u);urls=[];files=list;notes=[];voices=[];el('original').replaceChildren();el('result').hidden=true;for(const f of files)original(f);await convert()}
el('files').onchange=()=>choose([...el('files').files]).catch(e=>status(e.message));
el('rebuild').onclick=()=>convert().catch(e=>status(e.message));el('stop').onclick=stop;
el('play').onclick=()=>{const events=[];for(const v of voices)for(const n of parseMML(v.mml))events.push({...n,voiceKey:voiceKey(0,v.index)});play(events).catch(e=>status(e.message))};
el('mid').onclick=()=>{const midi=new Midi();midi.header.setTempo(sourceBpm);const tracks=new Map();for(const n of notes){if(!tracks.has(n.track))tracks.set(n.track,midi.addTrack());tracks.get(n.track).addNote({midi:n.pitch,time:n.start,duration:n.duration,velocity:n.velocity})}save(midi.toArray(),'audio/midi','erinn-transcription.mid')};
