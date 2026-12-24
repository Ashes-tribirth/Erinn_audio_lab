import assert from 'node:assert/strict';
import {beatTempo} from '../beat-this-worker.js';
import {beatThis} from '../tempo6.js';
for(const bpm of [60,81,115,130,162,190,200]){
 const logits=new Float32Array(1300).fill(-3);
 for(let i=0;Math.round(15+i*3000/bpm)<1299;i++)logits[Math.round(15+i*3000/bpm)]=4;
 assert.equal(beatTempo(logits),bpm);
}
assert.equal(beatTempo(new Float32Array(1300)),null);
assert.equal(await beatThis(new Float32Array(10)),null);
import {clockConflict} from '../tempo6.js';
for(const pair of [[60,120],[120,60],[90,180],[200,100]])assert.ok(clockConflict(...pair));
for(const pair of [[60,60],[200,200],[121,120],[null,120]])assert.ok(!clockConflict(...pair));
