import assert from 'node:assert/strict';
import {noteDecoder} from '../engine.js';
function decode(repeated){
 const out=[],decoder=noteDecoder(.3,out),frames=new Float32Array(88),onsets=new Float32Array(88);
 for(let frame=0;frame<320;frame++){
  const time=frame*.01; frames[39]=time<.1||time>3.1?0:.85;
  // Strong initial attack; sustained vibrato creates weaker recurring peaks.
  let onset=(frame===11)?.92:((frame>30&&frame<300&&(frame-30)%20===0)?.60:0);
  if(repeated&&[60,110,160,210,260].includes(frame))onset=.88;
  onsets[39]=onset;decoder.frame(time,frames,onsets,0);
 }
 decoder.flush(3.2);return out.filter(n=>n.pitch===60);
}
const held=decode(false),repeated=decode(true);
assert.equal(held.length,1);assert(held[0].duration>2.9);
assert.equal(repeated.length,6);
// A repeated pitch starts on the attack frame, not one nominal frame before
// the detector confirms the peak. Test both silence and end-of-stream release.
for(const step of [.01, .016, 256/22050]) for(const silence of [0,8]){
 const out=[],decoder=noteDecoder(.3,out),energy=new Float32Array(88),attack=new Float32Array(88);
 for(let i=0;i<60+silence;i++){
  energy[39]=i<60?.85:0;
  attack[39]=i===0||i===30?.9:0;
  decoder.frame(i*step,energy,attack,0);
 }
 decoder.flush((60+silence)*step);
 assert.equal(out.length,2);
 for(const [i,note] of out.entries()){
  assert.equal(note.pitch,60);
  assert(Math.abs(note.start-i*30*step)<1e-9);
  assert(Math.abs(note.duration-30*step)<1e-9);
 }
}
console.log('PASS held note, repeated attacks and frame-dependent timing');
