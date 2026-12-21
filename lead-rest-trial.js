import {stemTrack} from './roles.js';
export function isolateDeclaredLead({notes, files, count, bpm, playback, dynamic, spectral, rhythm, minMs, pitchRanges, arrangeScore}) {
 if(count<2||files.length<2||files.some(f=>/\.midi?$/i.test(f.name)))return null;
 const roles=files.map(f=>stemTrack(f.name));
 const lead=roles.filter(x=>x.startsWith('lead:'));
 if(lead.length!==1||new Set(roles).size!==roles.length)return null;
 const melody=notes.filter(n=>n.track===lead[0]);
 const backing=notes.filter(n=>n.track!==lead[0]);
 if(!melody.length||!backing.length)return null;
 const make=(source,parts,minimum,ranges)=>arrangeScore(source,bpm,playback,parts,'normal',minimum,dynamic,spectral,rhythm,true,false,48,ranges);
 const m=make(melody,1,0,pitchRanges?.slice(0,1)??null);
 const b=make(backing,count-1,minMs,pitchRanges?.slice(1)??null);
 return [m[0],...b.slice(0,5)].map((n,index)=>({...n,index}));
}
