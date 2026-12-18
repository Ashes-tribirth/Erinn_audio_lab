import assert from 'node:assert/strict';
import {arrangeScore,parseMML,splitScore} from '../arrange.js';
const bpm=120, sec=t=>t/96;
const arrange=(notes,rhythm,count=1)=>arrangeScore(notes,bpm,bpm,count,'normal',0,false,false,rhythm);
const note=(pitch,start,end)=>({pitch,start:sec(start),duration:sec(end-start),velocity:.8});
const grid=rows=>rows.map(([pitch,start,end])=>note(pitch,start,end));
const triples=mml=>parseMML(mml).map(n=>[n.pitch,Math.round(n.start*96),Math.round((n.start+n.duration)*96)]);
const mixed=[
 [72,0,12],[72,12,24],[74,24,36],[76,36,48],
 [77,48,64],[79,64,80],[77,80,96],[76,96,108],[74,108,120],[72,120,144],
];
for(const mode of ['faithful','beats','tidy'])assert.deepEqual(triples(arrange(grid(mixed),mode)[0].mml),mixed);
const noisy=[[72,0,45],[72,51,95],[76,99,141],[77,147,189],[79,192,207],[81,209,225],[83,225,240]];
const exact=[[72,0,48],[72,48,96],[76,96,144],[77,144,192],[79,192,208],[81,208,224],[83,224,240]];
assert.deepEqual(triples(arrange(grid(noisy),'beats')[0].mml),exact);
const intentionalGap=grid([[72,0,19],[72,24,48]]);
const connected=triples(arrange(intentionalGap,'tidy')[0].mml);
assert.equal(connected.length,2);
assert.equal(connected[0][2],connected[1][1]);
assert.notDeepEqual(triples(arrange(intentionalGap,'faithful')[0].mml),connected);
const more=Array.from({length:2450},(_,i)=>note(72,i*48,i*48+48));
const pages=splitScore(arrange(more,'beats'),bpm,2400);
assert.ok(pages.length>=2);
assert.ok(pages.every(p=>p.voices.every(v=>v.mml.length<=2400)));
assert.equal(pages.reduce((n,p)=>n+triples(p.voices[0].mml).length,0),2450);
console.log('PASS mixed straight/triplet, repeated attacks, opt-in gap fill, and 2400-character split');

// Small systematic audio-release overlap is not a chord. Preserve attacks
// and source data, and leave the same fixture alone for MIDI or faithful mode.
const overlap=Array.from({length:11},(_,i)=>({pitch:[60,62,64,65,67,65,64,62,60,60,62][i],start:i*.25,duration:i===10?.25:.275,velocity:.8,track:'audio'}));
const copy=JSON.stringify(overlap);
const toScore=(notes,rhythm,audio)=>arrangeScore(notes,120,120,3,'normal',0,false,false,rhythm,audio);
const trimmed=toScore(overlap,'beats',true).map(p=>parseMML(p.mml));
assert.deepEqual(trimmed[0].map(n=>n.pitch),overlap.map(n=>n.pitch));
assert.equal(trimmed.slice(1).flat().length,0);
assert.notDeepEqual(toScore(overlap,'beats',false),toScore(overlap,'beats',true));
assert.deepEqual(toScore(overlap,'faithful',false),toScore(overlap,'faithful',true));
const genuineLegato=overlap.map((n,i)=>i===4?{...n,duration:.34}:n);
assert.deepEqual(toScore(genuineLegato,'beats',false),toScore(genuineLegato,'beats',true));
const chord=[...overlap,{...overlap[0],pitch:48}];
assert.deepEqual(toScore(chord,'beats',false),toScore(chord,'beats',true));
assert.equal(JSON.stringify(overlap),copy);
console.log('PASS narrow audio-only release cleanup, sustained legato and polyphony vetoes');

const nearSolo=overlap.map((n,i)=>({...n,duration:[2,6].includes(i)?.262:.247}));
const solo=toScore(nearSolo,'standard',true).map(p=>parseMML(p.mml));
assert.deepEqual(solo[0].map(n=>n.pitch),nearSolo.map(n=>n.pitch));
assert.equal(solo.slice(1).flat().length,0);
assert.equal(toScore(chord,'standard',true).map(p=>p.mml).join(),toScore(chord,'standard',false).map(p=>p.mml).join());

// A crowded sequence that cannot fit within one grid step must not
// de-quantize a separate phrase in the same score (or a separate lane).
const crowded=Array.from({length:7},(_,i)=>({pitch:72,start:i*3,end:i*3+3}));
const loose=[{pitch:60,start:49,end:91},{pitch:62,start:99,end:141},{pitch:64,start:147,end:188}];
const islands=[{events:[...crowded,...loose].map(n=>({...n}))},{events:loose.map(n=>({...n,pitch:n.pitch+12}))}];
const {tidyRhythm}=await import('../quantize.js');
tidyRhythm(islands,'standard',48);
const onsets=v=>v.events.map(n=>n.start);
assert.equal(islands[0].events.length,10);
assert.deepEqual(onsets(islands[0]).slice(0,7),crowded.map(n=>n.start));
assert.deepEqual(onsets(islands[0]).slice(7),[48,96,144]);
assert.deepEqual(onsets(islands[1]),[48,96,144]);
assert.deepEqual(islands[1].events.map(n=>n.end),[96,144,192]);
const onlyOne=overlap.map((n,i)=>({...n,duration:i===4?.262:.247}));
assert.deepEqual(toScore(onlyOne,'standard',true).slice(1).map(p=>p.mml),['','','','','']);
assert.notEqual(toScore(onlyOne,'faithful',true)[1].mml,'');
console.log('PASS dense islands stay local and an otherwise solo line keeps a single voice');
