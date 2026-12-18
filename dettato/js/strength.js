// Estimate fundamental strength near the attack. Confidence remains available
// to the voicing algorithm; it is not a loudness measurement.
export function measureStrength(notes,samples,rate){
 for(const note of notes){
  const start=Math.max(0,Math.round(note.start*rate));
  const size=Math.min(samples.length-start,Math.round(rate*Math.min(.1,note.duration)));
  if(size<rate*.025)continue;
  const omega=2*Math.PI*440*2**((note.pitch-69)/12)/rate;
  const coeff=2*Math.cos(omega);
  let a=0,b=0;
  for(let i=0;i<size;i++){
   const x=samples[start+i]*(1-Math.cos(2*Math.PI*i/size));
   const y=x+coeff*a-b;b=a;a=y;
  }
  note.strength=2*Math.sqrt(Math.max(0,a*a+b*b-coeff*a*b))/size;
 }
 return notes;
}
