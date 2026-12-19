import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
import {audioTrack} from '../roles.js';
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
// This neutral mixture has a connected phrase under a weak high accent.
const renamed = fixtures[3][0];
const withTitle=(label,count)=>decode(renamed.map(note=>({...note,track:audioTrack(label,count)})),3);
const plain=withTitle('untitled.wav',1);
assert.deepEqual(plain[0].map(n=>n.pitch),[67,69]);
for(const filename of ['No Vocals.wav','Lead melody.mp3','ボーカルなし.wav','夜明け - 調和.WAV']){
 assert.deepEqual(withTitle(filename,1),plain);
}
// Opposite control: a truly separate, explicitly named quiet vocal is
// still the melody even under a stronger voice from the backing stem.
const soft=audioTrack('Song_Vocals.wav',2),harmony=audioTrack('Song_Backing Vocals.wav',2);
const stem=decode([n(58,0,.5,soft,.32),n(60,.5,.5,soft,.32),n(80,0,.5,harmony,.95),n(85,.5,.5,harmony,.95)],3);
assert.deepEqual(stem[0].map(n=>n.pitch),[58,60]);
assert.deepEqual(stem.slice(1).flatMap(v=>v.map(n=>n.pitch)).sort((a,b)=>a-b),[80,85]);
console.log('PASS neutral filename invariance and true quiet vocal stem precedence');

// With genuinely separate stems, do not fill vocal pauses with accompaniment
// if an equivalent unoccupied harmony lane can hold every displaced event.
const pauseNotes=[
 n(58,0,.5,soft,.35),n(60,1.5,.5,soft,.4),
 n(77,.5,.5,harmony,.9),n(79,1,.5,harmony,.85),n(43,.5,1,bass,.8)
];
const settings=Array.from({length:6},()=>({instrument:'ピアノ',volume:12}));
const render=(input,count,layout=null,ranges=null,audio=true)=>arrangeScore(input,120,120,count,'normal',0,true,false,'faithful',audio,false,48,ranges,layout);
const leadP=s=>parseMML(s[0].mml).map(x=>x.pitch);
const noteUnion=s=>s.flatMap(({mml})=>parseMML(mml)).map(x=>[x.start,x.duration,x.pitch,x.velocity].join(':')).sort();
const prior=render(pauseNotes,3),clean=render(pauseNotes,3,settings);
assert.deepEqual(leadP(prior),[58,77,79,60]);
assert.deepEqual(leadP(clean),[58,60]);
assert.deepEqual(noteUnion(clean),noteUnion(prior));
const dense=[...pauseNotes,n(81,.5,1,harmony,.95)];
assert.deepEqual(render(dense,3,settings),render(dense,3));
assert.deepEqual(render(pauseNotes,2,settings),render(pauseNotes,2));
const mismatch=settings.map((x,i)=>i===2?{...x,volume:8}:x);
assert.deepEqual(render(pauseNotes,3,mismatch),prior);
const range=[{low:28,high:101},{low:28,high:101},{low:28,high:70}];
assert.deepEqual(render(pauseNotes,3,settings,range),render(pauseNotes,3,null,range));
const unlabelled=pauseNotes.map(x=>({...x,track:'mix'}));
assert.deepEqual(render(unlabelled,3,settings),render(unlabelled,3));
assert.deepEqual(render(pauseNotes,3,settings,null,false),render(pauseNotes,3,null,null,false));
console.log('PASS labelled lead rests only move into equivalent free harmony; exact event preservation and constrained fallback');
