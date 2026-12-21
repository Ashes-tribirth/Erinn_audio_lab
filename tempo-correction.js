import {parseMML,rebalanceScore} from './arrange.js';

// Use independent pulse evidence only when a moderate octave correction is
// plausible. Keep two moderate-but-ambiguous estimates and unrelated pulses.
export function octaveCandidate(noteBpm,pulseBpm){
  if(!Number.isInteger(noteBpm)||noteBpm<32||noteBpm>255||!Number.isFinite(pulseBpm)
    ||pulseBpm<70||pulseBpm>180||(noteBpm>=70&&noteBpm<=180))return null;
  const target=noteBpm<70?noteBpm*2:noteBpm/2;
  if(!Number.isInteger(target)||target<70||target>180)return null;
  return Math.abs(pulseBpm-target)<=Math.max(2,target*.03)?target:null;
}

const close=(a,b)=>Math.abs(a-b)<1e-8;
const timeline=mml=>mml?parseMML(mml+'O4C1'):[];
// Re-encode the selected voices without reallocating any notes. Reject if
// the alternative changes sound, original rests, or pasteability.
export function losslessTempoCorrection(score,noteBpm,pulseBpm,count){
  const bpm=octaveCandidate(noteBpm,pulseBpm);
  return bpm===null?null:losslessReencodeTempo(score,bpm,count);
}

export function losslessReencodeTempo(score,bpm,count){
  if(!Number.isInteger(bpm)||bpm<32||bpm>255)return null;
  try{
    const {voices,moved}=rebalanceScore(score,bpm,count,Array(count).fill('fixed'),Infinity);
    const before=score.slice(0,count),after=voices.slice(0,count);
    // A few extra MML characters are not evidence against the independently
    // corroborated pulse. Retain every exact playback and pasteability check.
    if(moved)return null;
    for(let i=0;i<count;i++){
      if(before[i].mml.length<=2400&&after[i].mml.length>2400)return null;
      const a=timeline(before[i].mml), b=timeline(after[i].mml);
      if(a.length!==b.length)return null;
      for(let j=0;j<a.length;j++){
        if(a[j].pitch!==b[j].pitch||!close(a[j].start,b[j].start))return null;
        // The sentinel's start verifies the trailing rests; its duration is
        // necessarily different because its tempo is the one being corrected.
        if(j<a.length-1&&(!close(a[j].duration,b[j].duration)||a[j].velocity!==b[j].velocity))return null;
      }
    }
    return {voices,bpm};
  }catch{return null;}
}

// The score has one global tempo. Preserve every duration token when
// applying a user's playback speed relative to the approved notation tempo.
export function applyPlaybackTempo(score,bpm){
  const change=mml=>mml.replace(/^T\d+/, 'T'+bpm);
  return score.map(v=>({...v,mml:change(v.mml),...(v.reference?{reference:change(v.reference)}:{})}));
}
