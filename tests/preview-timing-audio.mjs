import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SoundBankLoader,SpessaSynthProcessor} from 'spessasynth_core';
// Run with a local SoundFont: node tests/preview-timing-audio.mjs path/to/bank.sf2
const path=process.argv[2];if(!path)throw Error('Pass a SoundFont path');
const data=await readFile(path),array=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
const rate=22050,synth=new SpessaSynthProcessor(rate,{eventsEnabled:false});
synth.soundBankManager.addSoundBank(SoundBankLoader.fromArrayBuffer(array),'test');await synth.ready;
synth.programChange(0,73);synth.programChange(1,40);
for(const [status,pitch,velocity,time] of [[0x90,60,100,1],[0x80,60,0,3],[0x91,72,100,5],[0x81,72,0,6]])
 synth.processMessage(new Uint8Array([status,pitch,velocity]),0,{time});
const len=rate*7,L=new Float32Array(len),R=new Float32Array(len);
for(let i=0;i<len;i+=128)synth.process(L,R,i,Math.min(128,len-i));
const rms=(start)=>Math.sqrt(L.subarray(start*rate,Math.round((start+.1)*rate)).reduce((sum,x)=>sum+x*x,0)/(rate*.1));
assert(rms(.5)<.001,'silent before first note');assert(rms(1.1)>.005,'first note starts');
assert(rms(2)>.005,'first note sustains');assert(rms(4.5)<.005,'second note has not started');
assert(rms(5.1)>.005,'second note starts at five seconds');
console.log('PASS soundfont render with separate delayed and sustained notes');
