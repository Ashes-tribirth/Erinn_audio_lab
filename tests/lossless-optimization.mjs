import assert from 'node:assert/strict';
import {arrangeScore,parseMML} from '../arrange.js';
const pitches=[72,74,76,79,77,76,74,72,71,74,77,79,76,74,72,72];
const notes=pitches.map((pitch,i)=>({pitch,start:.25+.5*i,duration:.39,velocity:.8}));
const before='T120V12L48R8O5C&C32.&C8R64R24D&D32.&D8R64R24E&E32.&E8R64R24G&G32.&G8R64R24F&F32.&F8R64R24E&E32.&E8R64R24D&D32.&D8R64R24C&C32.&C8R64R24<B&B32.&B8R64R24>D&D32.&D8R64R24F&F32.&F8R64R24G&G32.&G8R64R24E&E32.&E8R64R24D&D32.&D8R64R24C&C32.&C8R64R24C&C32.&C8';
const after=arrangeScore(notes,120,120,1)[0].mml;assert.ok(after.length<before.length,[after.length,before.length]);
const a=parseMML(before),b=parseMML(after);assert.equal(a.length,b.length);
for(let i=0;i<a.length;i++){assert.equal(a[i].pitch,b[i].pitch);assert.ok(Math.abs(a[i].start-b[i].start)<1e-8);assert.ok(Math.abs(a[i].duration-b[i].duration)<1e-8);assert.equal(a[i].velocity,b[i].velocity)}
console.log('PASS lossless MML compression',before.length,'->',after.length,'characters');
