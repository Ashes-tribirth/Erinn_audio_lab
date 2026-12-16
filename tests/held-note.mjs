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
console.log('PASS held note and repeated attacks');
