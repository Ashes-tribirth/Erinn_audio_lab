import {lead6} from './lead6.js';
import {harmony6} from './harmony6.js';
import {encode} from './arrange.js';

// Use one clock for all six parts. Preserve silence and avoid inventing
// attacks when an observation straddles two grid cells.
function writeLine(line,bpm,play,volume){
 const ticks=s=>12*Math.round(s*bpm/15);
 const events=[];
 for(const n of line){
  if(!Number.isInteger(n.pitch)||n.pitch<28||n.pitch>101||!(n.duration>0))continue;
  const start=Math.max(0,ticks(n.start));
  const end=Math.max(start+12,ticks(n.start+n.duration));
  const last=events.at(-1);
  if(last&&last.start===start){
   if(last.end>=end)continue;
   events.pop();
  }else if(last&&last.end>start)last.end=start;
  events.push({pitch:n.pitch,start,end});
 }
 return events.length?encode({volume,events},0,events.at(-1).end,play):'';
}
export function ensemble6({raw,evidence,rows},bpm,play=bpm){
 const lead=lead6(raw,bpm,evidence);
 const harmony=harmony6(rows,bpm,lead);
 return [lead,...harmony].map((line,i)=>writeLine(line,bpm,play,[15,11,10,10,9,12][i]));
}
