import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {suppressGhosts} from '../preview-regression/main/ghosts.js';
import {joinWeakTails,trimReleaseBleed,tidyRhythm} from '../preview-regression/main/quantize.js';
const src=fs.readFileSync('../preview-regression/main/arrange.js','utf8')
 .replace(/from '(\.\/[^']+)'/g,(_,p)=>"from '"+pathToFileURL(resolve('../preview-regression/main',p)).href+"'")
 .replace('const note={start,end,pitch,','const note={_id:n._id,start,end,pitch,')
 .replace('const previous=new Map();\n  const motif=new Map();','globalThis.groupAudit=[...groups.values()].flatMap(g=>[...g.values()].map(n=>({...n})));\n  const previous=new Map();\n  const motif=new Map();')
 +'\nexport {chooseGrid,mixedBoundaries,distribute};';
const m=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const raw=JSON.parse(fs.readFileSync('raw-private.json','utf8')).events.map((n,_id)=>({...n,_id}));
const bpm=m.estimateBpm(raw),ms=60000/(bpm*48);
function stat(x){if(!x.length)return null; const q=[...x].sort((a,b)=>a-b);return {mean:+(q.reduce((a,b)=>a+b,0)/q.length).toFixed(2),median:+q[Math.floor(q.length/2)].toFixed(2),p95:+q[Math.floor(q.length*.95)].toFixed(2),max:+q.at(-1).toFixed(2)}}
function rawShape(a){return a.map(n=>({_id:n._id,start:n.start*bpm*48/60,end:(n.start+n.duration)*bpm*48/60,pitch:n.pitch}))}
function change(before,after){
 const map=new Map(before.map(n=>[n._id,n])); const common=after.filter(n=>map.has(n._id));
 if(common.length!==after.length||new Set(after.map(n=>n._id)).size!==after.length)throw Error('bad provenance');
 return {before:before.length,after:after.length,missing:before.length-after.length,added:0,changed_start:common.filter(n=>Math.abs(n.start-map.get(n._id).start)*ms>1e-5).length,changed_end:common.filter(n=>Math.abs(n.end-map.get(n._id).end)*ms>1e-5).length,end_shortened:common.filter(n=>(map.get(n._id).end-n.end)*ms>1e-5).length,start_mae_ms:stat(common.map(n=>Math.abs(n.start-map.get(n._id).start)*ms)),end_mae_ms:stat(common.map(n=>Math.abs(n.end-map.get(n._id).end)*ms))};
}
const ghost=suppressGhosts(raw,true).notes,tail=joinWeakTails(ghost,bpm),trim=trimReleaseBleed(tail,'standard');
const rawS=rawShape(raw),gS=rawShape(ghost),tS=rawShape(tail),trimS=rawShape(trim);
const result={bpm,raw:raw.length,common_preprocess:{ghosts:change(rawS,gS),weak_tail:change(gS,tS),trim:change(tS,trimS)},parts:[]};
for(const [lanes,filter] of [[3,true],[6,true],[6,false]]){
 const input=filter?ghost:raw;
 const trim=trimReleaseBleed(joinWeakTails(input,bpm),'standard');
 const trimS=rawShape(trim);
 const grid=m.chooseGrid(trim,bpm),bounds=m.mixedBoundaries(trim,bpm);
 const vs=m.distribute(trim,bpm,[{polyphony:lanes,volume:12,low:28,high:101}],grid,bounds,false,false);
 const grouped=globalThis.groupAudit,allocated=vs.flatMap(v=>v.events.map(n=>({...n})));
 tidyRhythm(vs,'standard',48);
 const quantized=vs.flatMap(v=>v.events.map(n=>({...n})));
 const reference=m.arrangeScore(input,bpm,bpm,lanes,'normal',0,true,false,'standard',true,false,48,Array(lanes).fill({low:28,high:101}));
 const parsed=reference.slice(0,lanes).flatMap(v=>m.parseMML(v.mml));
 if(parsed.length!==quantized.length)throw Error('trace output count mismatch');
 // verify final timed pitch multiset identical to ordinary real entry-point.
 const sig=a=>a.map(n=>[Math.round(n.start),Math.round(n.end),n.pitch].join(':')).sort().join(',');
 const actual=parsed.map(n=>({start:n.start*bpm*48/60,end:(n.start+n.duration)*bpm*48/60,pitch:n.pitch}));
 if(sig(actual)!==sig(quantized))throw Error('trace timed-pitch output mismatch');
 result.parts.push({lanes,filter,grid,boundaries:!!bounds,boundary_grouping:change(trimS,grouped),allocation:change(grouped,allocated),post_quantize:change(allocated,quantized),raw_to_final:change(rawS,quantized),actual_entrypoint_exact:true});
}
console.log(JSON.stringify(result,null,2));
