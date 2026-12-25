import assert from 'node:assert/strict';
import {spectrum} from '../backing.js';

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
  assert.deepEqual(x,copy);
 }
}

// Exercise the application handoff with a detached input and a delayed beat result.
{
 const {readFile}=await import('node:fs/promises');
 const {runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../app.js',import.meta.url),'utf8');
 const start=source.indexOf('if(ensembleEnabled&&method===\'ai\'&&list.length===1&&tagged.length)');
 const end=source.indexOf('if(compareEnabled)',start);
 assert(start>=0 && end>start);
 const steps=[],mono=Float32Array.of(.125),rows=[],tagged=[{}];
 let returned;
 const context={ensembleEnabled:true,method:'ai',list:[{}],tagged,mono,sampleRate:22050,
  status(){},check(){},prepareEnsemble(){steps.push('prepare');return {}},
  async runSpectrum(input){
   steps.push('transfer');
   returned=structuredClone(input,{transfer:[input.buffer]});
   return {mono:returned,rows};
  },
  async beatThis(input){
   steps.push('beat');
   await Promise.resolve();
   if(input===returned && input.length===1)steps.push('beat complete');
   return 120;
  },
  inspectBass(notes,input){
   assert.equal(notes,tagged);
   assert.equal(input,returned);
   steps.push('bass');
  }
 };
 const prepared=await runInNewContext('(async()=>{let prepared;'+source.slice(start,end)+';return prepared})()',context);
 assert.equal(mono.byteLength,0);
 assert.equal(prepared.rows,rows);
 assert.equal(prepared.candidate,120);
 assert.deepEqual(steps,['prepare','transfer','beat','beat complete','bass']);
}
