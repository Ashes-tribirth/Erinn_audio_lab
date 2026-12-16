// Compact local SoundFont-derived instrument samples for browsers where the full bank cannot load.
import {samples} from './fallback-samples.js';
const programNames={24:'リュート',25:'マンドリン',0:'ピアノ',73:'フルート',40:'バイオリン',71:'シャリュモー',13:'シロフォン'};
const sustain=new Set(['フルート','バイオリン','シャリュモー']);
export async function createFallbackSynth(ctx){
 const buffers={};
 await Promise.all(Object.entries(samples).map(async ([name,encoded])=>{
  const binary=atob(encoded),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  buffers[name]=await ctx.decodeAudioData(bytes.buffer);
 }));
 const channels=Array.from({length:16},()=>({program:24,drums:false,setDrums(on){this.drums=on}}));
 const active=new Map(),live=new Set();
 return {
  midiChannels:channels,
  programChange(ch,program){channels[ch].program=program},
  noteOn(ch,pitch,velocity,options={}){
   const name=channels[ch].drums?'バスドラム':(programNames[channels[ch].program]||'リュート');
   const source=ctx.createBufferSource(),gain=ctx.createGain(),when=Math.max(ctx.currentTime,options.time??ctx.currentTime);
   source.buffer=buffers[name];source.playbackRate.value=name==='バスドラム'?1:2**((pitch-60)/12);
   if(sustain.has(name)){source.loop=true;source.loopStart=.3;source.loopEnd=1.8}
   gain.gain.setValueAtTime(Math.max(.001,velocity/127*.16),when);
   source.connect(gain);gain.connect(ctx.destination);source.start(when);
   const voice={source,gain};live.add(voice);active.set(ch+':'+pitch,voice);
   source.onended=()=>{live.delete(voice);source.disconnect();gain.disconnect()};
  },
  noteOff(ch,pitch,options={}){
   const key=ch+':'+pitch,voice=active.get(key);if(!voice)return;
   active.delete(key);const when=Math.max(ctx.currentTime,options.time??ctx.currentTime);
   voice.gain.gain.setTargetAtTime(.00001,when,.02);try{voice.source.stop(when+.12)}catch{}
  },
  stopAll(){for(const voice of live){try{voice.source.stop()}catch{}}active.clear()}
 };
}
