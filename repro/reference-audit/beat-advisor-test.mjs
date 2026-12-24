import assert from 'node:assert/strict';
import{planBeatWindows,summarizeBeatLogits,verifyModelBytes}from'./beat-advisor.mjs';
for(const n of [1,17,100,1487,1488,1489,1499,1500,2976,2977,7499,10419,15807]){
 const ws=planBeatWindows(n);let covers=new Uint16Array(n);
 for(const w of ws){assert(w.left+w.to-w.from+w.right<=1500);assert(w.outputFrom>=0&&w.outputTo<=n&&w.outputTo>w.outputFrom);for(let i=w.outputFrom;i<w.outputTo;i++)covers[i]++}
 assert(covers.every(x=>x>0),'every frame covered');
}
// Pure decision-contract test on fixed boolean evidence, not audio or a generated music sequence.
const b=new Float32Array(250).fill(-1),d=b.slice();for(const i of [0,25,50,75,100,125,150,175,200,225])b[i]=1;for(const i of [0,100,200])d[i]=1;const evidence=summarizeBeatLogits(b,d);assert.equal(evidence.kind,'advisory');assert.equal(evidence.bpm,120);assert.equal(evidence.beats,10);assert.equal(evidence.downbeats,3);assert.equal(summarizeBeatLogits(d.fill(-1),d).bpm,null);assert.throws(()=>summarizeBeatLogits(new Float32Array([NaN]),new Float32Array(1)));await assert.rejects(()=>verifyModelBytes({frontend:new Uint8Array([1]),beat:new Uint8Array([2])}),/checksum mismatch/);console.log('PASS coverage, advisory-only result, empty/invalid evidence, model digest rejection');
