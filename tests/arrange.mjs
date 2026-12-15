import assert from 'node:assert/strict';
import {arrange,estimateBpm,parseMML} from '../arrange.js';
const player=polyphony=>({polyphony,volume:12,low:28,high:101});
const note=(pitch,start,duration=.5,track=0)=>({pitch,start,duration,velocity:.8,track});
const chord=[48,55,60,64,67,72].map((p,i)=>note(p,0,1,i));
for(const [players,count] of [[[player(3)],3],[[player(6)],6],[[player(3),player(3)],6]]) {
  const [{voices}]=arrange(chord,120,players);
  assert.equal(voices.length,count);
  const result=voices.flatMap(v=>parseMML(v.mml));
  assert.equal(result.length,count);
  assert.ok(result.every(n=>n.start===0&&n.duration===1));
  assert.ok(result.some(n=>n.pitch===72)&&result.some(n=>n.pitch===48));
}
const offset=note(62,.75,3.25);
for(const bpm of [90,120,180]) {
  const res=parseMML(arrange([offset],120,[player(3)],2400,bpm)[0].voices[0].mml);
  assert.equal(res.length,1); assert.equal(res[0].pitch,62);
  assert.ok(Math.abs(res[0].start-.75*120/bpm)<1e-8);
  assert.ok(Math.abs(res[0].duration-3.25*120/bpm)<1e-8);
}
const pulses=Array.from({length:2000},(_,i)=>note(60+(i%13),i*.5,.25));
assert.equal(estimateBpm(pulses),120);
const sections=arrange(pulses,120,[player(3),player(3)],80);
assert.ok(sections.length>5);
const recovered=[];
for(const s of sections) {
  for(const v of s.voices) {
    assert.ok(v.mml.length<=80);
    recovered.push(...parseMML(v.mml).map(n=>({...n,start:n.start+s.startTick/16})));
    const marker=parseMML(v.mml+'O4C').at(-1);
    assert.equal(marker.start,(s.endTick-s.startTick)/16);
  }
}
assert.equal(recovered.length,pulses.length);
recovered.sort((a,b)=>a.start-b.start);
for(let i=0;i<pulses.length;i++) {
  assert.equal(recovered[i].start,pulses[i].start);
  assert.equal(recovered[i].pitch,pulses[i].pitch);
}
const dupe=arrange([note(60,.1),note(60,.1)],120,[player(3)]);
assert.equal(dupe[0].voices.flatMap(v=>parseMML(v.mml)).length,1);
assert.deepEqual(arrange([],120,[player(3)]),[]);
assert.throws(()=>arrange(chord,120,[player(7)]));
assert.throws(()=>arrange(chord,0,[player(3)]));
assert.throws(()=>parseMML('T120Q'));
console.log('Passed: 3/6 voices, ensemble, dotted/tied timing, tempo scaling, register, rests, duplicate removal, 2000 notes/1000 seconds, shared boundaries, 80-character cap, invalid input.');
const reduced=arrange(chord,120,[player(3)])[0].voices.flatMap(v=>parseMML(v.mml));
assert.ok(reduced.some(n=>n.pitch===64),'Keep chord-defining third with bass and melody.');
const lead=[note(67,0,1,'Lead vocals.wav'),note(79,0,.25,'keys.wav')];
assert.equal(parseMML(arrange(lead,120,[player(1)])[0].voices[0].mml)[0].pitch,67);

// A weak, very short detection must not cut off an established note.
const sustained = [{pitch:60,start:0,duration:1,velocity:.9}, {pitch:72,start:.25,duration:.0625,velocity:.2}];
const sustainedResult = parseMML(arrange(sustained,120,[player(1)])[0].voices[0].mml);
assert.equal(sustainedResult.length,1);
assert.equal(sustainedResult[0].duration,1);
// A strong short attack can still interrupt a sustained note.
const strongAttack = [{pitch:60,start:0,duration:1,velocity:.9}, {pitch:72,start:.25,duration:.0625,velocity:.9}];
assert.equal(parseMML(arrange(strongAttack,120,[player(1)])[0].voices[0].mml).length,2);
// Repeated notes remain distinct.
const repeats = [note(60,0,.25),note(60,.25,.25),note(60,.5,.25)];
assert.equal(parseMML(arrange(repeats,120,[player(1)])[0].voices[0].mml).length,3);
