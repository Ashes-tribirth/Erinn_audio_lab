import fs from 'node:fs';
import assert from 'node:assert/strict';
import {arrangeScore,parseMML,splitScore} from '../arrange.js';
const [, , file,tempo,name]=process.argv;
const bpm=Number(tempo);
const [lead,back]=JSON.parse(fs.readFileSync(file));
assert(lead.length&&back.length&&Number.isInteger(bpm)&&bpm>=32&&bpm<=255);
const render=(notes,count)=>arrangeScore(notes,bpm,bpm,count,'normal',0,true,false,'standard',true,false,48,Array(count).fill({low:28,high:101})).slice(0,count);
const score=[...render(lead,1),...render(back,2)].map((v,index)=>({...v,index}));
const pages=score.some(v=>v.mml.length>2400)?splitScore(score,bpm):[{voices:score,start:0,cuts:0}];
const events=[[],[],[]];
for(const [i,page] of pages.entries()){
 const parts=page.voices.map(v=>v.mml);
 assert(parts.length===3&&parts.every(s=>s.length<=2400));
 console.log(name,i+1,parts.map(s=>s.length),page.cuts);
 parts.forEach((s,j)=>parseMML(s).forEach(n=>events[j].push({...n,start:n.start+page.start*60/(48*bpm)})));
 fs.writeFileSync(name+'-'+(i+1)+'.mml','MML@'+parts.join(',')+';',{flag:'wx'});
}
const ticks=lanes=>lanes.map(a=>a.map(n=>[n.pitch,Math.round(n.start*bpm*.8),Math.round(n.duration*bpm*.8),Math.round(n.velocity*15)]));
if(!pages.some(p=>p.cuts))assert.deepEqual(ticks(events),ticks(score.map(v=>parseMML(v.mml))));
