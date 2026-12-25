// Store a reference score at V12 so muting and unmuting never lose accents.
export function scaleVolume(mml,volume){
 return mml.replace(/V(\d+)/g,(_,level)=>'V'+(volume&&Number(level)?Math.min(15,Math.max(1,Math.round(level*volume/12))):0));
}
export function writeLevels(mml,levels){
 let i=0,last=null;
 const marked=mml.replace(/V\d+/,'V'+levels[0]).replace(/&[A-G]|[A-G]/g,token=>{
  if(token.startsWith('&'))return token;
  const level=levels[i++],change=last!==null&&last!==level;
  last=level;
  return (change?'V'+level:'')+token;
 });
 if(i!==levels.length)throw Error('強弱と音符数が一致しません。');
 return marked;
}
export function referenceStrength(events){
 const strength=events.map(n=>Math.max(0,n.strength??n.velocity??.7));
 return strength.sort((a,b)=>a-b)[Math.floor(.95*strength.length)];
}
export function withDynamics(mml,events,ref){
 const strength=events.map(n=>Math.max(0,n.strength??n.velocity??.7));
 if(!ref)return mml;
 // Keep large accents first. Never create an overflow to add dynamics.
 for(const step of [2,3,5]){
  const levels=strength.map(x=>12-step*Math.round(6*(1-Math.sqrt(Math.min(1,x/ref)))/step));
  const candidate=writeLevels(mml,levels);
  if(candidate.length<=2400)return candidate;
 }
 return mml;
}
