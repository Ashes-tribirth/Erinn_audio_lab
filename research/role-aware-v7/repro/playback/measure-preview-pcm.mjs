import {readFile} from 'node:fs/promises';
import {SoundBankLoader,SpessaSynthProcessor} from 'spessasynth_core';
const rate=22050;
const bank=await readFile('soundfont/TimGM6mb.sf2');
const events=await Promise.all(process.argv.slice(2).map(async f=>JSON.parse(await readFile(f,'utf8'))));
const duration=Math.max(...events.flatMap(list=>list.map(e=>e.time)))+1.5;
const n=Math.ceil(rate*duration);
async function render(list){
 const sf=bank.buffer.slice(bank.byteOffset,bank.byteOffset+bank.byteLength);
 const synth=new SpessaSynthProcessor(rate,{eventsEnabled:false});
 synth.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(sf),'local');await synth.ready;
 for(let ch=0;ch<6;ch++)synth.programChange(ch,0);
 for(const e of list)synth.processMessage(new Uint8Array([e.on?144+e.c:128+e.c,e.p,e.on?e.v:0]),0,{time:e.time});
 const l=new Float32Array(n),r=new Float32Array(n);
 for(let i=0;i<n;i+=128)synth.process(l,r,i,Math.min(128,n-i));
 return [l,r];
}
const [a,b]=[await render(events[0]),await render(events[1])];
let e0=0,e1=0,ed=0,peak=0,changed=0; const win=Math.round(rate*.01);
for(let i=0;i<n;i+=win){let d=0;for(let j=i;j<Math.min(n,i+win);j++)for(let c=0;c<2;c++){e0+=a[c][j]**2;e1+=b[c][j]**2;const v=(a[c][j]-b[c][j]);d+=v*v;peak=Math.max(peak,Math.abs(v));}ed+=d;if(Math.sqrt(d/(2*Math.min(win,n-i)))>.0001)changed++;}
console.log(JSON.stringify({duration_s:duration,baseline_rms:Math.sqrt(e0/(2*n)),candidate_rms:Math.sqrt(e1/(2*n)),difference_rms:Math.sqrt(ed/(2*n)),relative_diff_rms:Math.sqrt(ed/Math.max(e1,1e-12)),max_abs_difference:peak,changed_10ms_windows:changed,output_audio_saved:false},null,2));
