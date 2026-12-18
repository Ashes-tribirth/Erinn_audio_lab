import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const n=(pitch,start,duration,velocity,strength,track='mix')=>({pitch,start,duration,velocity,strength,track});
const notes=[
 n(88,.25,.512,.9,.175),n(48,.25,.43,.7,.105),n(60,.262,.43,.74,.105),
 n(86,.75,.500,.91,.180),n(50,.75,.43,.7,.105),n(62,.762,.43,.74,.105),
 n(84,1.25,.50,.90,.180),n(52,1.25,.43,.7,.105),n(64,1.262,.43,.74,.105),
];
const to=(ns,source=true,opt=true)=>arrangeScore(ns,60,60,3,'normal',0,true,false,'beats',source,opt);
const lead=s=>parseMML(s[0].mml);
const muted=to(notes,true,false);
assert.deepEqual(to(notes,false,true),to(notes,false,false));
assert.deepEqual(lead(to(notes)).map(x=>x.pitch),[88,86,84]);
assert.notDeepEqual(lead(muted).map(x=>x.pitch),[88,86,84]);
const held=notes.map((x,i)=>i===0?{...x,duration:.84}:x);
assert.equal(lead(to(held))[0].pitch,88);
assert(lead(to(held))[0].duration>.6);
const stem=notes.map((x,i)=>i%3===0?{...x,track:'lead:vocal'}:{...x,track:'bass:backing'});
assert.deepEqual(to(stem,true,true),to(stem,true,false));
const singleLine=notes.filter((n,i)=>i%3===0);
assert.deepEqual(to(singleLine,true,true),to(singleLine,true,false));
const withoutConfidence=notes.map(({strength,...x})=>x);
assert.deepEqual(to(withoutConfidence,true,true),to(withoutConfidence,true,false));
console.log('PASS opt-in audio melody continuity, long sustain, MIDI and labelled stems');
