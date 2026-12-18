import assert from 'node:assert/strict';
import {tidyRhythm,joinWeakTails} from '../quantize.js';
import {arrangeScore,parseMML} from '../arrange.js';
import {suppressGhosts} from '../ghosts.js';
import {editorPitchRange,foldPitch} from '../pitch-range.js';

let voices=[{events:[{start:7,end:19},{start:23,end:34},{start:48,end:59}]}];
tidyRhythm(voices,'standard');
assert.deepEqual(voices[0].events.map(n=>[n.start,n.end]),[[12,24],[24,36],[48,60]]);
voices=[{events:[{start:3,end:7},{start:9,end:17},{start:21,end:37}]}];
tidyRhythm(voices,'standard');
assert.equal(voices[0].events.length,3);
assert.ok(voices[0].events.every((n,i,a)=>n.end>n.start&&(!i||n.start>=a[i-1].end)));

const first={pitch:60,track:'sample.wav',start:0,duration:.20,velocity:.88,strength:.5,onsetConfirmed:true};
const tail={...first,start:.22,duration:.065,velocity:.3,strength:.13,onsetConfirmed:false};
const trueRepeat={...tail,start:.5,onsetConfirmed:true};
const unknown={...tail,start:.625};delete unknown.onsetConfirmed;
const pitches=[first,tail,trueRepeat,unknown];
const joined=joinWeakTails(pitches,120);
assert.equal(joined.length,3);assert.ok(Math.abs(joined[0].duration-.285)<1e-8);
assert.equal(first.duration,.20);assert.equal(joined[1],trueRepeat);assert.equal(joined[2],unknown);
assert.equal(joinWeakTails([first,{...tail,track:'a different file.wav'}],120).length,2);
const repeat=[first,{...first,start:.25}];
const result=arrangeScore(repeat,120,120,1,'normal',0,false,false,'standard',true);
assert.deepEqual(parseMML(result[0].mml).map(n=>[n.pitch,n.start]),[[60,0],[60,.25]]);

const lower={...first,duration:.45,strength:.4,velocity:.8};
const ghost={...tail,pitch:72,start:.011,duration:.055,velocity:.30,strength:.08};
const ghostTwo={...ghost,pitch:79,duration:.160};
const transient={...ghost,pitch:65,onsetConfirmed:false};
const shielded=[
 {...ghost,start:.30,onsetConfirmed:true},{...ghost,pitch:65,duration:.060},{...ghost,strength:.45},
 {...ghost,velocity:.93},{...ghost,track:'another source'},
 {...ghost,track:'lead:a.mp3'},{...ghost,pitch:67,onsetConfirmed:true},{...ghost,strength:undefined}
];
const raw=[lower,ghost,ghostTwo,transient,...shielded];
assert.equal(suppressGhosts(raw).notes,raw);
assert.deepEqual(suppressGhosts(raw,true),{notes:[lower,...shielded],removed:[ghost,ghostTwo,transient]});
assert.deepEqual(suppressGhosts(raw,true,new Set([ghost])),{notes:[lower,ghost,...shielded],removed:[ghostTwo,transient]});
assert.equal(raw.length,12);
console.log('PASS 16th grid and protected attacks, weak continuations, reversible short overtone review');

const ranges=[editorPitchRange('リュート'),editorPitchRange('バスドラム')];
assert.equal(ranges[1],null);
assert.deepEqual([0,12,27,28,101,102,127].map(p=>foldPitch(p,ranges[0])),[36,36,39,28,101,90,91]);
const extremes=[{pitch:27,start:0,duration:.5,velocity:.8},{pitch:102,start:.5,duration:.5,velocity:.8}];
const folded=arrangeScore(extremes,120,120,1,'normal',0,false,false,'standard',false,false,48,ranges)[0];
assert.equal(folded.folded,2);assert.equal(folded.outOfRange,false);
assert.deepEqual(parseMML(folded.mml).map(n=>[n.pitch,n.start,n.duration]),[[39,0,.5],[90,.5,.5]]);
const kept=arrangeScore(extremes,120,120,1,'normal',0,false,false,'standard',false,false,48,[null])[0];
assert.equal(kept.folded,0);assert.equal(kept.outOfRange,true);
assert.deepEqual(parseMML(kept.mml).map(n=>n.pitch),[27,102]);
const sync=[{events:[{start:2,end:8},{start:14,end:19}]},{events:[{start:14,end:27}]}];
tidyRhythm(sync,'standard');
assert.deepEqual(sync.map(v=>v.events.map(n=>[n.start,n.end])),[[[0,12],[12,24]],[[12,24]]]);
const dense=[{events:Array.from({length:7},(_,i)=>({start:i*3,end:i*3+3}))}];
tidyRhythm(dense,'standard');
assert.ok(dense[0].events.every((n,i,a)=>n.end>n.start&&(!i||n.start>=a[i-1].end)));
console.log('PASS fold boundaries and opt-out, true independent onset retention and straight-grid sync');

// A confidence-only filter misses model-confident but much quieter
// copies. Same-pitch reattacks and clearly audible octave doubling stay.
const credible={pitch:84,start:1,duration:.5,velocity:.8,strength:.24,track:'mix.wav',onsetConfirmed:true};
const credibleRepeat={...credible,start:1.5};
const faintOctave={...credible,pitch:96,start:1.035,duration:.44,velocity:.7,strength:.12};
const audibleOctave={...credibleRepeat,pitch:96,strength:.21};
const heldTone={...credible,pitch:48,start:0,duration:2,strength:.35};
const faintDuringHold={...credible,pitch:60,start:1.47,duration:.41,strength:.055};
const distinctLate={...credible,pitch:60,start:1.75,duration:.4,strength:.16};
const modeled=[credible,credibleRepeat,faintOctave,audibleOctave,heldTone,faintDuringHold,distinctLate];
assert.deepEqual(suppressGhosts(modeled,true),{notes:[credible,credibleRepeat,audibleOctave,heldTone,distinctLate],removed:[faintOctave,faintDuringHold]});
assert.deepEqual(suppressGhosts(modeled,true,new Set([faintOctave])).removed,[faintDuringHold]);
