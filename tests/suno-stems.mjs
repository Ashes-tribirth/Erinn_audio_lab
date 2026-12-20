import assert from 'node:assert/strict';
import {parseMML,splitScore} from '../arrange.js';
import {sunoRoleFromName,sunoPlan,sunoLabel,validSunoRoles,sunoTempo,arrangeSunoStems,sunoRoles} from '../suno-stems.js';

const file=name=>({name});
assert.equal(sunoRoleFromName('Title - Lead Vocals.wav'),'lead');
assert.equal(sunoRoleFromName('song [Backing-Vocals].WAV'),'backing');
assert.equal(sunoRoleFromName('バンド - Bass Guitar (1).MP3'),'bass');
assert.equal(sunoRoleFromName('Vocals in a title - Guitar.wav'),'guitar');
assert.equal(sunoRoleFromName('Unrelated vocals in title.wav'),'ignore');
assert.equal(sunoRoleFromName('fake keyboard screenshot.png'),'ignore');
const all=sunoRoles.map(x=>file(x.name+'.wav')).reverse();
const plan=sunoPlan(all,[]);
const slot=p=>p.slots.map(x=>x?.role??null);
assert.deepEqual(slot(plan),['lead','backing','bass','keys','guitar','strings']);
assert.equal(plan.omitted.length,6);
assert.deepEqual(plan.omitted.filter(o=>o.reason==='打楽器を除外').map(o=>o.role).sort(),['drums','percussion']);
assert.equal(plan.omitted.filter(o=>o.reason==='6パートの枠外').length,4);
assert.deepEqual(slot(sunoPlan([file('Drums.wav'),file('Lead Vocals.wav'),file('Percussion.wav')],[],true)),['lead',null,null,'drums','percussion',null]);
assert.deepEqual(slot(sunoPlan([file('Lead Vocals.wav'),file('midi.MIDI'),file('B.wav')],['lead','lead','backing'])),['lead','backing',null,null,null,null]);
assert.throws(()=>sunoPlan([file('one Lead Vocals.wav'),file('two Lead Vocals.wav')],[]),/複数/);
assert.equal(validSunoRoles(slot(plan)),true);
assert.equal(validSunoRoles(['lead','lead','bass',null,null,null]),false);
assert.equal(sunoLabel(slot(plan),1),'対旋律（Backing Vocals）');

const note=(pitch,start,duration=.375)=>({pitch,start,duration,velocity:.72});
const notes=Array.from({length:6},(_,i)=>note(68,i*.5,.25));
notes.push(note(69,4,.375));
const sources=new Map(plan.slots.map((s,i)=>[s.index,{notes:i===0?notes:i===1?[note(68,0,.25),note(72,3.25),note(72,3.75)]:[note(45+i,0),note(45+i,2)],bins:null}]));
const out=arrangeSunoStems(plan,sources,120,120);
const lines=out.voices.map(v=>parseMML(v.mml));
assert.equal(lines[0].filter(n=>n.pitch===68).length,6);
assert.equal(lines[0].filter(n=>n.start>=3&&n.start<4).length,0);
assert.deepEqual(lines[1].map(x=>x.pitch),[68,72,72]);
assert.equal(lines[0][0].pitch,lines[1][0].pitch);
assert.equal(lines[0][0].start,lines[1][0].start);
assert.equal(out.input,out.emitted);
assert(lines.every(x=>x.every((n,i)=>i===0||n.start>=x[i-1].start+x[i-1].duration-1e-7)));
assert.equal(sunoTempo(plan,sources),120);
const small=sunoPlan([file('Bass.wav'),file('Brass.wav')],[]);
const separate=arrangeSunoStems(small,new Map([[0,{notes:[note(40,1)]}],[1,{notes:[note(59,1)]}]]),120,120);
assert.equal(separate.voices[0].mml,'');assert.equal(separate.voices[1].mml,'');
assert.equal(parseMML(separate.voices[2].mml)[0].pitch,40);
assert.equal(parseMML(separate.voices[3].mml)[0].start,1);
const long=new Map(plan.slots.map((s,i)=>[s.index,{notes:Array.from({length:3000},(_,j)=>note(i+45+j%7,j*.25,.125))}]));
const longOut=arrangeSunoStems(plan,long,120,120);
assert(longOut.voices.every(v=>v.mml.length>2400));
const pages=splitScore(longOut.voices,120,2400);
assert(pages.length>1&&pages.every(p=>p.voices.every(v=>v.mml.length<=2400)));
assert(pages.every((p,i)=>!i||p.start===pages[i-1].end));
for(let j=0;j<6;j++){
 assert.deepEqual(pages.flatMap(p=>parseMML(p.voices[j].mml).map(n=>[n.pitch,n.start+p.start/96,n.duration])),
   parseMML(longOut.voices[j].mml).map(n=>[n.pitch,n.start,n.duration]));
}
console.log('PASS Suno classification, 6-lane priority, drums treatment, corrections, role lock/unison, rest/repeats, partial stems, common-volume tempo, and multi-page 2,400-character roundtrip');
