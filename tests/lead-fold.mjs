import assert from 'node:assert/strict';
import {projectLine} from '../lead-grid.js';
import {editorPitchRange,foldPitch} from '../pitch-range.js';
import {ensemble6,prepareEnsemble,selectEnsembleLead} from '../ensemble6.js';
import {diagnoseLeadTempo} from '../lead-tempo-diagnostic.mjs';
import {encode,parseMML} from '../arrange.js';
const event=(pitch,start,duration=.25)=>({pitch,start,duration,velocity:.95,strength:.5,onsetConfirmed:true});
const range=editorPitchRange('ピアノ');
const boundaries=[0,11,12,27,28,101,102,127].map((p,i)=>event(p,i*.5));
const enabled=projectLine(boundaries,120,true,range),disabled=projectLine(boundaries,120,true,null);
assert.equal(enabled.events.length,8);assert.equal(enabled.foldedCount,6);assert.equal(enabled.outOfRange,false);
assert.deepEqual(enabled.events.map(n=>n.pitch),boundaries.map(n=>foldPitch(n.pitch,range)));
assert.deepEqual(enabled.events.map(n=>n.id),boundaries.map(n=>n.pitch+'|'+n.start));
assert.equal(disabled.events.length,6);assert.equal(disabled.foldedCount,0);assert.equal(disabled.outOfRange,true);
assert.equal(disabled.invalidReasons.unrepresentableMml,2);
assert.deepEqual(disabled.events.map(n=>n.pitch),[12,27,28,101,102,127]);
assert.deepEqual(projectLine(boundaries,120,true,editorPitchRange('バスドラム')),disabled);
const invalid=projectLine([event(-1,0),event(128,.5),event(60.5,1),event(60,1.5,0),event(60,Infinity)],120,true,range);
assert.equal(invalid.events.length,0);assert.deepEqual(invalid.invalidReasons,{nonIntegerPitch:1,sourceMidiRange:2,unrepresentableMml:0,invalidTiming:2,accompanimentRange:0});
const close=[event(12,0),event(24,1.5)];
const folded=projectLine(close,120,true,range);
assert.equal(folded.events.length,2);assert.equal(folded.foldedCount,2);
assert.equal(new Set(folded.events.map(n=>n.id)).size,2);
assert.equal(folded.events[0].pitch,folded.events[1].pitch);
const actual=parseMML(encode({events:folded.events,volume:15},0,folded.events.at(-1).end,120));
assert.equal(actual.length,2);
for(let i=0;i<actual.length;i++){
 assert.equal(actual[i].pitch,folded.events[i].pitch);
 assert.ok(Math.abs(actual[i].start-folded.events[i].start/96)<1e-8);
 assert.ok(Math.abs(actual[i].duration-(folded.events[i].end-folded.events[i].start)/96)<1e-8);
}
const cache={...prepareEnsemble(close,null,22050),rows:[]};
const fixed=selectEnsembleLead(cache,120);assert.equal(fixed.notes.length,2);
for(const bpm of [60,120]){
 const on=ensemble6(cache,bpm,bpm,range),off=ensemble6(cache,bpm,bpm,null);
 assert.equal(parseMML(on[0]).length,2);assert.equal(parseMML(off[0]).length,2);
 assert.deepEqual(parseMML(on[0]).map(n=>n.pitch),[36,36]);
 assert.deepEqual(parseMML(off[0]).map(n=>n.pitch),[12,24]);
 assert.deepEqual(on.slice(1),off.slice(1));assert.equal(cache.leadSelection,fixed);
 const p=projectLine(fixed.notes,bpm,true,range),q=projectLine(fixed.notes,bpm,true,null);
 assert.deepEqual(p.events.map(n=>[n.id,n.start,n.end]),q.events.map(n=>[n.id,n.start,n.end]));
}
const audit=diagnoseLeadTempo(cache,60,120,range);
for(const stage of [audit.from,audit.to]){
 assert.equal(stage.selected,2);assert.equal(stage.encoded,2);assert.equal(stage.foldedCount,2);assert.equal(stage.invalid+stage.encodeMissing+stage.encodeUnmatched,0);
}
const inside=[event(28,0),event(101,1.5)],inCache={...prepareEnsemble(inside,null,22050),rows:[]};
assert.deepEqual(ensemble6(inCache,120,120,range),ensemble6(inCache,120,120,null));
assert.deepEqual(projectLine(inside,120,true,range),projectLine(inside,120,true));
console.log(JSON.stringify({boundaryOn:{encoded:enabled.events.length,folded:enabled.foldedCount,outOfRange:enabled.outOfRange},boundaryOff:{encoded:disabled.events.length,invalid:disabled.removed.invalid.length,outOfRange:disabled.outOfRange},sameFoldedPitchDistinctIds:2,entryRoundTrip:2,traceUnmatched:0,inRangeBytesIdentical:true}));
