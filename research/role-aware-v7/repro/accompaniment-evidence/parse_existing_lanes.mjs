import {readFile,writeFile} from 'node:fs/promises';
import {arrange,parse} from '../v7-code-only/erinn-mml-engine.mjs';
const ns=JSON.parse(await readFile(process.argv[2],'utf8')).filter(n=>!n.is_drum&&n.offset>n.onset);
const bpm=Number(process.argv[3]);
const groups=[['bass',p=>p>=32&&p<=39],['keys',p=>p>=0&&p<=31]];
const out={};
for(const [name,take] of groups){const notes=ns.filter(n=>take(n.program)).map(n=>({pitch:n.pitch,start:n.onset,duration:n.offset-n.onset,velocity:.7,track:name==='bass'?'bass:model':'instrument:'+n.program})).sort((a,b)=>a.start-b.start||a.pitch-b.pitch);const m=arrange(notes,bpm,bpm,1,'normal',0,false,false,'standard',false)[0].mml;out[name]=parse(m).map(n=>({start:n.start,duration:n.duration,pitch:n.pitch}));}
await writeFile(process.argv[4],JSON.stringify(out));
console.log(JSON.stringify(Object.entries(out).map(([role,n])=>({role,notes:n.length,repeat:n.filter((x,i)=>i&&x.pitch===n[i-1].pitch&&x.start-n[i-1].start<=.2500001).length}))));
