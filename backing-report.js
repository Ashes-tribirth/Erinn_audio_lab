import {parseMML} from './arrange.js';
import {scaleVolume} from './dynamics.js';

export function measure(score,pages,bpm,volumes){
 const sheets=pages.length?pages:[{voices:score}];
 const mml=sheets.map(s=>s.voices.slice(0,3).map((v,i)=>scaleVolume(v.reference??v.mml,volumes[i])));
 const parts=score.slice(0,3).map(v=>parseMML(v.reference??v.mml));
 const lead=parts[0],low=lead.filter(n=>n.pitch<60).length;
 const rests=mml.map(row=>row.map(s=>(s.match(/r/ig)||[]).length));
 const attacks=parts.slice(1).flat().map(n=>n.start).sort((a,b)=>a-b);
 const unique=attacks.filter((t,i)=>!i||t-attacks[i-1]>.001);
 let i=0,inside=0,four=0,breaths=0,inRest=0,end=0;
 for(const n of lead){
  const gap=n.start-end>=30/bpm-.001;
  if(gap)breaths++;
  while(i<unique.length&&unique[i]<n.start-.001){if(gap)inRest++;i++}
  end=n.start+n.duration;
  let count=0;
  while(i<unique.length&&unique[i]<end-.001){
   if(unique[i]>n.start+.001)count++;
   i++;
  }
  inside+=count;
  if(count>=3)four++;
 }
 inRest+=unique.length-i;
 return {bpm,low,breaths,inRest,inside,four,notes:parts.map(a=>a.length),rests,
  chars:mml.map(row=>row.map(s=>s.length)),played:mml.map(row=>row.map(s=>parseMML(s).length))};
}
export function describe(m,stage){
 const rows=a=>a.map(r=>r.join('/')).join(' ｜ ');
 return [
  '変換時の集計（編集前） '+m.bpm+' BPM・'+m.chars.length+'枚',
  '分割前の音数 '+m.notes.join('/')+'、旋律60未満 '+m.low+'音（'+(100*m.low/Math.max(1,m.notes[0])).toFixed(1)+'%）',
  '旋律の半拍以上の休み '+m.breaths+'、休み中と終演後の伴奏開始 '+m.inRest+'回',
  '旋律持続中の伴奏開始 '+m.inside+'回、うち1音中に3回以上入る箇所 '+m.four+'（同時発音は1回）',
  '各枚の音数 '+rows(m.played),'休符記号 '+rows(m.rests),'文字数 '+rows(m.chars),
  stage?'原音 '+stage.frames+'窓 → 旋律 '+stage.phrases+'句 → ベース '+stage.bass+'音・三和音推定 '+stage.chords+'区間・内声 '+stage.guide+'音・伴奏見送り '+stage.skipped+'区間':''
 ].join('\n');
}
