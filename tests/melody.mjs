import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const note=(pitch,start,duration=.5,velocity=.7,track='mix')=>({pitch,start,duration,velocity,track});
const line=[67,69,71,72,71].map((p,i)=>note(p,i*.5));
const cases=[
 [line.concat(note(87,.5,.125,.25),note(89,1.5,.125,.35)),line],
 [line.concat(note(84,1,.5,.25)),line],
 [line.map(n=>({...n,track:'lead:voice'})).concat(note(71,1,.125,1,'keys')),line],
 [[note(44,0,2,.9,'bass'),note(72,.5,.5,.6,'lead:voice')],[note(72,.5,.5)]]
];
const signature=n=>[n.pitch,n.start,n.duration].join('/');
let hit=0,total=0;
for(const [input,expected] of cases){
 const score=arrangeScore(input,120,120,3);
 const actual=parseMML(score[0].mml).map(signature);
 hit+=expected.filter(n=>actual.includes(signature(n))).length;
 total+=expected.length;
}
console.log('Expected melody notes with matching pitch, onset and duration',hit,'/',total);
assert.equal(hit,total);
for(const [input] of cases.slice(0,2)){
 const all=arrangeScore(input,120,120,3).flatMap(v=>parseMML(v.mml));
 assert.deepEqual(all.map(signature).sort(),input.map(signature).sort());
}
const leap=[note(67,0),note(79,.5),note(68,.5,.125,.25),note(69,1)];
assert.deepEqual(parseMML(arrangeScore(leap,120,120,2)[0].mml).map(n=>n.pitch),[67,79,69]);
import {analyzeSamples} from '../engine.js';
const rate=22050;
const pcm=new Float32Array(rate*2.5);
const melody=[67,69,71,72,71];
for(let i=0;i<pcm.length;i++){
 const t=i/rate, k=Math.floor(t*2);
 const tone=p=>Math.sin(2*Math.PI*440*2**((p-69)/12)*t);
 pcm[i]=.42*tone(melody[k])+(k===1&&t<.625?.23*tone(87):0);
}
const notes=await analyzeSamples(pcm,.3,()=>{},'spectral');
const result=arrangeScore(notes,120,120,3);
const recovered=parseMML(result[0].mml);
console.log('Spectral melody',recovered.map(n=>[n.pitch,n.start,n.duration]));
assert.deepEqual(recovered.map(n=>n.pitch),melody);
assert(recovered.every((n,i)=>Math.abs(n.start-i*.5)<.04 && Math.abs(n.duration-.5)<.05));
assert(result.slice(1).some(v=>parseMML(v.mml).some(n=>n.pitch===87)));
