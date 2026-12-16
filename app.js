import {Midi} from '@tonejs/midi';
import {analyzeSamples} from './engine.js';
import {arrange,estimateBpm,parseMML} from './arrange.js';
window.analyzeSamples=analyzeSamples;
const el=id=>document.getElementById(id);
const status=message=>el('status').textContent=message;
const instruments={'リュート':3,'マンドリン':3,'ピアノ':3,'フルート':1,'バイオリン':1,'シャリュモー':3,'シロフォン':1,'バスドラム':1,'手動指定':6};
// Preview synthesis approximates instrument families. It does not use game audio.
const sounds={
 'リュート':{partials:[1,.45,.24,.12],decay:.15,attack:.008},
 'マンドリン':{partials:[1,.75,.5,.3,.16],decay:.05,attack:.004},
 'ピアノ':{partials:[1,.5,.2,.12,.07],decay:.13,attack:.006},
 'フルート':{partials:[1,.16,.04],decay:.65,attack:.055},
 'バイオリン':{partials:[1,.7,.48,.3,.2,.14],decay:.65,attack:.065},
 'シャリュモー':{partials:[1,.05,.65,.03,.3],decay:.6,attack:.035},
 'シロフォン':{partials:[1,.12,.35,.08,.18],decay:.025,attack:.003},
 'バスドラム':{partials:[1,.15,.04],decay:.015,attack:.003}
};
const voiceInstruments=new Map(),activeSounds=new Set();
function voiceKey(player,index){return player+':'+index}
function waveFor(name){
 const sound=sounds[name]||sounds['リュート'];
 return ctx.createPeriodicWave(new Float32Array(sound.partials.length+1),Float32Array.from([0,...sound.partials]));
}
function changeVoice(key,name){
 voiceInstruments.set(key,name);
 for(const active of activeSounds) if(active.key===key) active.oscillator.setPeriodicWave(waveFor(name));
}
let ctx,files=[],notes=[],sections=[],players=[],sourceBpm=120,playBpm=120,urls=[],sourceKey='',playId=0,bus;
const dom=(tag,content)=>{const node=document.createElement(tag);if(content!=null)node.textContent=content;return node};
function select(values,initial){const s=dom('select');for(const v of values)s.add(new Option(v,v));s.value=initial;return s}
function field(name,control){const l=dom('label',name);l.append(control);return l}
function setPlayers(){
 const saved=readPlayers();el('players').replaceChildren();
 for(let i=0;i<Number(el('count').value);i++){
  const p=saved[i]||{instrument:i?'マンドリン':'リュート',polyphony:3,volume:12,low:28,high:101};
  const box=dom('div');box.className='player';const ins=select(Object.keys(instruments),p.instrument);
  const voices=select([1,2,3,4,5,6],p.polyphony);const update=()=>{for(const o of voices.options)o.disabled=Number(o.value)>instruments[ins.value];voices.value=Math.min(+voices.value,instruments[ins.value]);};ins.onchange=update;update();
  const volume=select([...Array(16).keys()],p.volume);
  const ranges=['low','high'].map(k=>{const input=dom('input');input.type='number';input.min=28;input.max=101;input.value=p[k];return input;});
  box.append(field((i+1)+'人目の楽器',ins),field('同時に鳴らす音',voices),field('楽譜の音量',volume),field('最低音（MIDI）',ranges[0]),field('最高音（MIDI）',ranges[1]));el('players').append(box);
 }
}
function readPlayers(){return [...el('players').children].map(b=>{const [ins,v,vol,lo,hi]=b.querySelectorAll('select,input');return {instrument:ins.value,polyphony:+v.value,volume:+vol.value,low:+lo.value,high:+hi.value}})}
for(let n=1;n<=6;n++)el('count').add(new Option(n+'人',n));setPlayers();el('count').onchange=setPlayers;
function stop(){playId++;if(bus){bus.disconnect();bus=null;}activeSounds.clear();}
async function play(events){
 stop();ctx ||= new AudioContext();await ctx.resume();const id=playId;
 bus=ctx.createGain();bus.gain.value=.24/Math.sqrt(Math.max(1,players.length));bus.connect(ctx.destination);
 const start=ctx.currentTime+.06;let cursor=0;events.sort((a,b)=>a.start-b.start);
 function tick(){if(id!==playId)return;while(cursor<events.length&&events[cursor].start<ctx.currentTime-start+.35){
  const e=events[cursor++],t=start+e.start,end=t+Math.max(.025,e.duration),g=ctx.createGain(),o=ctx.createOscillator();
  const name=voiceInstruments.get(e.voiceKey)||e.instrument||'リュート';
  const sound=sounds[name]||sounds['リュート'];
  o.setPeriodicWave(waveFor(name));o.frequency.value=440*2**((e.pitch-69)/12);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(e.velocity*.55,Math.min(end,t+sound.attack));g.gain.exponentialRampToValueAtTime(Math.max(.0001,e.velocity*sound.decay),end);g.gain.linearRampToValueAtTime(0,end+.035);
  o.connect(g);g.connect(bus);o.start(t);o.stop(end+.04);
  const active={key:e.voiceKey,oscillator:o};activeSounds.add(active);
  o.onended=()=>{activeSounds.delete(active);o.disconnect();g.disconnect()};
 }if(cursor<events.length)setTimeout(tick,100)}tick();
}
function action(label,fn){const b=dom('button',label);b.onclick=()=>Promise.resolve().then(fn).catch(e=>status(e.message));return b}
function save(bytes,type,name){const u=URL.createObjectURL(new Blob([bytes],{type}));const a=dom('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)}
function render(){
 stop();players=readPlayers();if(players.some(p=>!Number.isInteger(p.low)||p.low<28||p.high>101||p.high-p.low<11))throw Error('音域は28〜101の中で、12音以上を指定してください。');
 playBpm=Number(el('tempo').value)||sourceBpm;const lim=Number(el('limit').value);if(playBpm<32||playBpm>255||lim<40||lim>2400)throw Error('テンポは32〜255、文字数は40〜2400の範囲で設定してください。');
 sections=arrange(notes,sourceBpm,players,lim,Math.round(playBpm));el('voices').replaceChildren();
 const prominence=new Map();for(const n of notes){const t=Math.round(n.start*16);prominence.set(t,(prominence.get(t)||0)+1)}
 const poly=[...prominence.values()].some(v=>v>=3);
 el('summary').textContent=notes.length+'音を採譜 ／ 元テンポ '+sourceBpm+' BPM ／ '+sections.length+'区間。'+(poly?'同時発音が多い曲です。独奏には3和音のリュートまたはピアノを推奨します。':'旋律中心ならリュート、単旋律ならフルートでも演奏できます。');
 sections.forEach((s,i)=>{el('voices').append(dom('h3','区間 '+(i+1)));for(const v of s.voices){
  const box=dom('div');box.className='voice';const ta=dom('textarea');ta.readOnly=true;ta.value=v.mml;ta.setAttribute('aria-label','楽譜コード');
  const label=(v.player+1)+'人目・'+(v.index===0?'メロディー':'和音'+v.index);
  const key=voiceKey(v.player,v.index);
  if(!voiceInstruments.has(key))voiceInstruments.set(key,sounds[players[v.player].instrument]?players[v.player].instrument:'リュート');
  const instrument=select(Object.keys(sounds),voiceInstruments.get(key));
  instrument.setAttribute('aria-label',label+'の試聴楽器');
  instrument.onchange=()=>{changeVoice(key,instrument.value);for(const other of el('voices').querySelectorAll('select[data-voice-key]'))if(other.dataset.voiceKey===key)other.value=instrument.value;};
  instrument.dataset.voiceKey=key;
  box.append(dom('strong',label+'　'+v.mml.length+'字'),field('試聴楽器',instrument),ta,action('コピー',async()=>{try{await navigator.clipboard.writeText(v.mml);status(label+'をコピーしました。')}catch{ta.focus();ta.select();status('楽譜を選択しました。コピーを選んでください。')}}),action('試聴',()=>play(parseMML(v.mml).map(n=>({...n,voiceKey:key})))),action('MML保存',()=>save(v.mml,'text/plain','erin-'+(i+1)+'-'+(v.player+1)+'-'+(v.index+1)+'.mml')));el('voices').append(box);
 }});el('result').hidden=false;status('楽譜ができました。');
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
async function choose(list){stop();voiceInstruments.clear();for(const u of urls)URL.revokeObjectURL(u);urls=[];files=list;notes=[];sections=[];el('original').replaceChildren();el('result').hidden=true;for(const f of files)original(f);await convert()}
el('files').onchange=()=>choose([...el('files').files]).catch(e=>status(e.message));
el('rebuild').onclick=()=>convert().catch(e=>status(e.message));el('stop').onclick=stop;
el('play').onclick=()=>{const events=[];for(const s of sections)for(const v of s.voices)for(const n of parseMML(v.mml))events.push({...n,start:n.start+s.startTick*60/playBpm/8,voiceKey:voiceKey(v.player,v.index)});play(events).catch(e=>status(e.message))};
el('mid').onclick=()=>{const midi=new Midi();midi.header.setTempo(sourceBpm);const tracks=new Map();for(const n of notes){if(!tracks.has(n.track))tracks.set(n.track,midi.addTrack());tracks.get(n.track).addNote({midi:n.pitch,time:n.start,duration:n.duration,velocity:n.velocity})}save(midi.toArray(),'audio/midi','erin-transcription.mid')};
