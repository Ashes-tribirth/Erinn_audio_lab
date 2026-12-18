import assert from 'node:assert/strict';
import {tidyRhythm,joinWeakTails} from '../quantize.js';
import {arrangeScore,parseMML} from '../arrange.js';
import {suppressGhosts} from '../ghosts.js';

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
const ghostTwo={...ghost,pitch:79};
const shielded=[
 {...ghost,start:.08},{...ghost,duration:.060},{...ghost,strength:.45},
 {...ghost,velocity:.58},{...ghost,track:'another source'},
 {...ghost,track:'lead:a.mp3'},{...ghost,pitch:67},{...ghost,strength:undefined}
];
const raw=[lower,ghost,ghostTwo,...shielded];
assert.equal(suppressGhosts(raw).notes,raw);
assert.deepEqual(suppressGhosts(raw,true),{notes:[lower,...shielded],removed:[ghost,ghostTwo]});
assert.deepEqual(suppressGhosts(raw,true,new Set([ghost])),{notes:[lower,ghost,...shielded],removed:[ghostTwo]});
assert.equal(raw.length,11);
console.log('PASS 16th grid and protected attacks, weak continuations, reversible short overtone review');
