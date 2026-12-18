import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const n=(pitch,start,duration,track='mix',velocity=.8)=>({pitch,start,duration,track,velocity});
const lead='lead:voice',bass='bass:guitar';
const fixtures=[
  // A quiet subharmonic must not displace an identified bass.
  [[n(72,0,1,lead),n(43,0,1,bass),n(31,0,.125,'other:keys',.1)],2,1,[43,0,1]],
  // A chord attack during sustained vocals and bass replaces inner harmony.
  [[n(72,0,2,lead),n(43,0,2,bass),n(65,0,2),n(60,.5,.25)],3,1,[43,0,2]],
  // A labelled bass pickup should not occupy the melody lane.
  [[n(43,0,.5,'0:1:Electric Bass'),n(67,.5,1,lead)],3,1,[43,0,.5]],
  // An isolated, weak high accent at phrase onset sits above a connected phrase.
  [[n(89,0,.125,'mix',.2),n(67,0,.5),n(45,0,.5),n(69,.5,.5)],3,0,[67,0,.5]],
  // A quiet, brief spurious low pitch should not break the moving bass.
  [[n(72,0,.5),n(74,.5,.5),n(76,1,.5),n(45,0,.5),n(47,.5,.5),n(31,.5,.125,'mix',.2),n(48,1,.5)],2,1,[47,.5,.5]],
];
const decode=(input,count)=>arrangeScore(input,120,120,count).map(v=>parseMML(v.mml));
const matches=fixtures.map(([input,count,part,[p,t,d]])=>decode(input,count)[part].some(v=>v.pitch===p&&v.start===t&&v.duration===d));
console.log('Matching role, pitch, onset and duration',matches.filter(Boolean).length,'/',matches.length,matches);
assert(matches.every(Boolean));
assert.equal(decode([n(43,0,1,bass)],3)[0][0].pitch,43);
assert.equal(decode([n(43,0,1,bass),n(72,0,1,lead)],1)[0][0].pitch,72);
assert.equal(decode([n(90,0,.125),n(67,0,.5),n(45,0,.5),n(69,.5,.5)],3)[0][0].pitch,90);
assert.deepEqual(decode([n(43,0,2,bass),n(72,.5,1)],1)[0].map(v=>v.pitch),[43,72]);
