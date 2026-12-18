import assert from 'node:assert/strict';
import {compactScore} from '../compact.js';
import {parseMML} from '../arrange.js';

const make=(pitch,start,duration,track='other:keys',strength=.7)=>
  ({pitch,start,duration,track,strength,velocity:strength});
const lead='lead:voice',bass='bass:guitar';
const geometry=({pitch,start,duration})=>[pitch,start,duration];
const decode=voices=>voices.map(v=>parseMML(v.mml));
const chord=Object.freeze([
  make(84,.5,.5), make(48,.5,.5,bass), make(67,.5,.5,lead,.4),
  make(56,.5,.5), make(60,.5,.5), make(75,.5,.5)
].map(Object.freeze));
const energy=new Float32Array(200).fill(.04);
const originalEnergy=energy.slice();
for(let count=1;count<=6;count++){
  const output=compactScore(chord,120,120,count,energy);
  assert.equal(output.length,6);
  const parts=decode(output);
  assert.deepEqual(parts[0].map(geometry),[[67,.5,.5]],'keep the labelled melody above other candidates');
  if(count>=2)assert.deepEqual(parts[1].map(geometry),[[48,.5,.5]]);
  output.forEach(({index,mml},i)=>{
    assert.equal(index,i);
    if(i>=count)assert.equal(mml,'');
    else assert.equal(parts[i].length,1);
  });
  if(count===6)assert.deepEqual(parts.flat().map(n=>n.pitch).sort(),chord.map(n=>n.pitch).sort());
}
assert.deepEqual(energy,originalEnergy);

// Quantize from the original tempo. Playback tempo changes all lanes together.
const phrase=[make(67,.25,.375,lead),make(72,1,.5,lead),make(43,.25,1.25,bass)];
const slow=decode(compactScore(phrase,120,60,2,null,false));
assert.deepEqual(slow[0].map(geometry),[[67,.5,.75],[72,2,1]]);
assert.deepEqual(slow[1].map(geometry),[[43,.5,2.5]]);
assert(slow.flat().every(n=>n.velocity===12/15));

// Identical note strengths, different source energy. Zero bins must not produce NaN.
const pair=[make(69,0,.5,lead),make(69,.5,.5,lead)];
const envelope=new Float32Array(100).fill(.09);
envelope.fill(.0009,0,50);
const dynamic=decode(compactScore(pair,120,120,1,envelope))[0];
assert.equal(dynamic.length,2);
assert(dynamic[0].velocity<dynamic[1].velocity);
for(const bins of [null,new Float32Array(100)]){
  const events=decode(compactScore(pair,120,120,1,bins))[0];
  assert.deepEqual(events.map(geometry),pair.map(geometry));
  assert(events.every(n=>n.velocity>0 && n.velocity<=12/15));
}

// The 2,400-character budget must not silently truncate the end of a song.
const long=Array.from({length:2500},(_,i)=>make([60,62,64,65][i%4],i*.25,.25,lead));
const output=compactScore(long,120,120,1,null,false);
const events=decode(output)[0];
assert.equal(events[0].start,0);
assert.equal(events.at(-1).start+events.at(-1).duration,625);
assert.equal(events.length,long.length);
assert(output[0].mml.length>2400,'surface an unavoidable overflow to the existing controls');

const midi=[.1,1].map((velocity,i)=>({pitch:65,start:i*.5,duration:.5,velocity,track:lead}));
const noEnergy=decode(compactScore(midi,120,120,1,null))[0];
assert(noEnergy[0].velocity<noEnergy[1].velocity);
const short=[make(67,0,.125,lead),make(48,0,.125,bass),make(43,.5,.5,bass)];
const filtered=decode(compactScore(short,120,120,2,null,false,150));
assert.deepEqual(filtered[0].map(geometry),[[67,0,.125]]);
assert.deepEqual(filtered[1].map(geometry),[[43,.5,.5]]);
assert.throws(()=>compactScore(chord,120,120,7,null));
assert.throws(()=>compactScore(chord,0,120,3,null));
console.log('PASS compact 1–6 lanes, source immutability, timing, expression and long-score tail');
