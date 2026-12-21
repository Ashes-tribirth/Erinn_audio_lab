import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const line=[55,57,59,60,59,57,55,59,57,60,59,55];
for(const offset of [0,24]){
 const notes=line.flatMap((p,i)=>[p+offset,40,67,71].map((pitch,j)=>({
  start:i*.5+j*.004,pitch,duration:.44,track:'mix',velocity:.7,
  strength:j===0?([2,6,10].includes(i)?.04:.28):.09
 })));
 const score=enabled=>arrangeScore(notes,120,120,3,'normal',0,true,false,'standard',true,false,48,null,enabled);
 assert.deepEqual(score(false),score(undefined));
 for(const enabled of [false,true]){
  const melody=parseMML(score(enabled)[0].mml);
  const hits=line.map((p,i)=>melody.some(n=>n.pitch===p+offset&&Math.abs(n.start-i*.5)<=.05));
  if(enabled)assert.ok(hits.every(Boolean));
  console.log({offset,enabled,hits:hits.filter(Boolean).length,weak:[2,6,10].filter(i=>hits[i]).length});
 }
}
