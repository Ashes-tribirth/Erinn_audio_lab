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
