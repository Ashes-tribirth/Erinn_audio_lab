// Synthesized timbres for preview. These are approximations of instrument families.
const sounds = {
  'リュート': {partials:[1,.4,.12,.07], attack:.008, decay:.14},
  'マンドリン': {partials:[1,.85,.6,.45,.3,.18], attack:.004, decay:.03},
  'ピアノ': {partials:[1,.5,.22,.12,.04], attack:.006, decay:.09},
  'フルート': {partials:[1,.08,.025], attack:.055, decay:.62},
  'バイオリン': {partials:[1,.85,.65,.45,.32,.24,.18,.13], attack:.065, decay:.65},
  'シャリュモー': {partials:[1,.02,.8,.02,.48,.01,.23], attack:.03, decay:.6},
  'シロフォン': {partials:[1,.06,.5,.02,.28,.04,.15], attack:.003, decay:.012},
  'バスドラム': {partials:[1,.04], attack:.003, decay:.008, drum:true}
};
export const previewInstruments=Object.keys(sounds);
export function setPreviewSound(context,oscillator,gain,name,pitch,velocity,start,end){
  const sound=sounds[name]||sounds['リュート'];
  const now=context.currentTime, begins=Math.max(now,start);
  if(begins>=end)return;
  oscillator.setPeriodicWave(context.createPeriodicWave(new Float32Array(sound.partials.length+1),Float32Array.from([0,...sound.partials])));
  oscillator.frequency.cancelScheduledValues(now);
  if(sound.drum){
    oscillator.frequency.setValueAtTime(100,begins);
    oscillator.frequency.exponentialRampToValueAtTime(43,Math.min(end,begins+.16));
  }else oscillator.frequency.setValueAtTime(440*2**((pitch-69)/12),begins);
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(.0001,begins);
  const peak=Math.max(.0002,velocity*.55);
  const attackEnd=Math.min(end,begins+sound.attack);
  gain.gain.linearRampToValueAtTime(peak,attackEnd);
  const decayEnd=Math.min(end,begins+(sound.drum?.22:name==='シロフォン'?.35:2));
  gain.gain.exponentialRampToValueAtTime(Math.max(.0001,velocity*sound.decay),Math.max(attackEnd,decayEnd));
  gain.gain.setValueAtTime(Math.max(.0001,velocity*sound.decay),end);
  gain.gain.linearRampToValueAtTime(0,end+.035);
}
