// Audio evidence is cached by note identity, never by pitch alone.
// A removed or restored neighbour cannot bridge a gap in another track.
const continuation=new WeakMap();
function sustained(x,rate,pitch,time){
 const size=Math.round(rate*.055), w=2*Math.PI*440*2**((pitch-69)/12)/rate;
 const center=Math.round(time*rate);
 let re,im,firstStart,last=0,lo=Infinity,hi=0;
 for(let offset=-60;offset<=60;offset+=15){
  const start=center+Math.round(offset*rate/1000)-(size>>1);
  if(start<0||start+size>x.length)return false;
  let a=0,b=0;
  const coeff=2*Math.cos(w);
  for(let i=0;i<size;i++){
   const y=x[start+i]*(1-Math.cos(2*Math.PI*i/size))+coeff*a-b;
   b=a;a=y;
  }
  const amp=2*Math.sqrt(Math.max(0,a*a+b*b-coeff*a*b))/size;
  if(!(amp>.004)||last&&amp>1.15*last)return false;
  // Compare the measured phase with a continuously ringing string.
  const real=a-b*Math.cos(w),imag=b*Math.sin(w);
  if(!last){re=real;im=imag;firstStart=start}
  const delta=(start-firstStart)*w;
  const dot=(re*real+im*imag)*Math.cos(delta)+(re*imag-im*real)*Math.sin(delta);
  if(dot<.82*Math.hypot(re,im)*Math.hypot(real,imag))return false;
  last=amp;lo=Math.min(lo,amp);hi=Math.max(hi,amp);
 }
 return lo>.45*hi;
}
export function inspectBass(notes,samples,rate){
 const last=new Map();
 for(const n of [...notes].sort((a,b)=>a.start-b.start)){
  if(n.pitch<28||n.pitch>55)continue;
  const p=last.get(n.pitch);
  last.set(n.pitch,n);
  continuation.delete(n);
  if(!p||p.duration>.28||p.duration<.075||n.duration<.075||
     Math.abs(n.start-p.start-p.duration)>.012)continue;
  if(sustained(samples,rate,n.pitch,n.start))continuation.set(n,p);
 }
}
export function sustainBass(notes){
 const active=new Map(),out=[];
 for(const n of notes){
  const prior=continuation.get(n),index=active.get(prior);
  if(index!==undefined&&prior.track===n.track){
   const first=out[index];
   out[index]={...first,duration:n.start+n.duration-first.start};
   active.set(n,index);
  }else{
   active.set(n,out.length);out.push(n);
  }
 }
 return out;
}
