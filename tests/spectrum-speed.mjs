import assert from 'node:assert/strict';
import {spectrum,spectrumAsync} from '../backing.js';

// Baseline fa633de. Require identical Float32 bytes, including partial frames.
function original(x,rate){
 const stride=Math.max(1,Math.floor(rate/4500)),sr=rate/stride,n=Math.round(sr*.24);
 const win=Float32Array.from({length:n},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/n));
 const coeff=Float64Array.from({length:49},(_,i)=>2*Math.cos(2*Math.PI*440*2**((i+28-69)/12)/sr));
 const y=new Float32Array(n),rows=[];
 for(let k=0;k*rate<x.length*10;k++){
  let p=Math.round((k*.1+.05)*rate)-Math.floor(n/2)*stride;
  for(let i=0;i<n;i++){
   let a=0;
   for(let j=0;j<stride;j++)a+=x[p++]||0;
   y[i]=a*win[i]/stride;
  }
  rows.push(Float32Array.from(coeff,c=>{
   let a=0,b=0;
   for(let i=0;i<n;i++){const t=y[i]+c*a-b;b=a;a=t}
   return Math.sqrt(Math.max(0,a*a+b*b-c*a*b))/n;
  }));
 }
 return rows;
}
let seed=1;
for(const rate of [16000,22050,44100,48000]){
 for(const n of [0,1,Math.ceil(.1*rate),rate+137]){
  const x=Float32Array.from({length:n},()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648)-1);
  const copy=x.slice();
  const expected=original(x,rate),actual=spectrum(x,rate);
  assert.equal(actual.length,expected.length);
  actual.forEach((row,i)=>assert.deepEqual(new Uint8Array(row.buffer),new Uint8Array(expected[i].buffer)));
  const asyncRows=await spectrumAsync(x,rate);
  assert.equal(asyncRows.length,expected.length);
  asyncRows.forEach((row,i)=>assert.deepEqual(new Uint8Array(row.buffer),new Uint8Array(expected[i].buffer)));
  assert.deepEqual(x,copy);
 }
}
