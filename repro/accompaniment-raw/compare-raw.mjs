import fs from 'node:fs';
import {arrangeScore,estimateBpm,parseMML,splitScore} from '../preview-regression/main/arrange.js';
import {suppressGhosts} from '../preview-regression/main/ghosts.js';
const raw=JSON.parse(fs.readFileSync('raw-private.json','utf8')).events;
const bpm=estimateBpm(raw),filtered=suppressGhosts(raw,true);
function measure(n,events,standard){
 const score=arrangeScore(events,bpm,bpm,n,'normal',0,true,false,standard?'standard':'faithful',true,false,48,Array(n).fill({low:28,high:101}));
 const tracks=score.slice(0,n).map(s=>parseMML(s.mml));
 const pages=score.some(s=>s.mml.length>2400)?splitScore(score,bpm,2400):[{voices:score,cuts:0}];
 const counters=tracks.map((a,i)=>({notes:a.length,repeat:a.slice(1).filter((b,j)=>b.pitch===a[j].pitch&&b.start-a[j].start<=.2500001).length,leaps:a.slice(1).filter((b,j)=>Math.abs(b.pitch-a[j].pitch)>12).length,collisions:a.slice(1).filter((b,j)=>a[j].start+a[j].duration>b.start+1e-6).length,chars:score[i].mml.length}));
 return {parts:n,distribution:standard?'standard':'faithful',input:events.length,output:tracks.flat().length,parts_metrics:counters,pages:pages.length,max_page_chars:Math.max(...pages.flatMap(p=>p.voices.map(s=>s.mml.length))),cuts:pages.reduce((s,p)=>s+p.cuts,0)};
}
console.log(JSON.stringify({raw:raw.length,filtered:filtered.notes.length,ghosts_removed:filtered.removed.length,bpm,baseline:[measure(3,filtered.notes,true),measure(6,filtered.notes,true)],diagnostic_raw_no_filter:[measure(6,raw,true)]},null,2));
