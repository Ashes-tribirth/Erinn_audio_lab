import assert from 'node:assert/strict';

// Use dist for both the production worker and its dependency.
export async function testSpectrum(browser,port){
 const probe=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{
  const origin='http://127.0.0.1:'+port;
  await probe.route(origin+'/spectrum-test',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Spectrum test</title>'}));
  await probe.route(origin+'/spectrum-client.js',r=>r.fulfill({path:'spectrum-client.js',contentType:'text/javascript'}));
  await probe.route(origin+'/spectrum-errors.mjs',r=>r.fulfill({path:'tests/spectrum-errors.mjs',contentType:'text/javascript'}));
  await probe.goto(origin+'/spectrum-test');
  const pairs=await probe.evaluate(async()=>{
   const {spectrum}=await import('/backing.js');
   const {runSpectrum}=await import('/spectrum-client.js');
   const {testFailures}=await import('/spectrum-errors.mjs');
   await testFailures(runSpectrum,spectrum);
   const rate=22050;
   let x=new Float32Array(Math.round(316.12*rate));
   let seed=1;
   for(let i=0;i<x.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    x[i]=seed/2147483648-1;
   }
   const reference=spectrum(x,rate);
   if(reference.length!==3162)throw Error('Unexpected spectrum length');
   function verify(rows){
    if(rows.length!==reference.length)throw Error('Row count mismatch');
    for(let i=0;i<rows.length;i++){
     const bytes=row=>new Uint8Array(row.buffer,row.byteOffset,row.byteLength);
     const a=bytes(reference[i]),b=bytes(rows[i]);
     if(!(rows[i] instanceof Float32Array)||a.length!==196||b.length!==a.length||a.some((v,j)=>v!==b[j]))
      throw Error('Spectrum bytes differ at row '+i);
    }
   }
   function verifyPCM(){
    if(x.length!==6970446)throw Error('PCM length mismatch');
    let state=1;
    const bits=new Uint32Array(x.buffer),f=new Float32Array(1),u=new Uint32Array(f.buffer);
    for(let i=0;i<x.length;i++){
     state=(Math.imul(state,1664525)+1013904223)>>>0;
     f[0]=state/2147483648-1;
     if(bits[i]!==u[0])throw Error('PCM bytes differ at sample '+i);
    }
   }
   async function worker(input,rate){
    const reply=await runSpectrum(input,rate);
    if(input.byteLength || reply.type!=='result')throw Error('Worker transfer required; fallback is not a pass');
    x=reply.mono;
    return reply.rows;
   }
   verify(await worker(x,rate));
   verifyPCM();
   async function measure(fn){
    const period=5;
    let last,maxDelay=0,beats=0,finish;
    const done=new Promise(resolve=>{finish=resolve});
    let timer,finished=false;
    try{
     await new Promise(ready=>{
      timer=setInterval(()=>{
       const now=performance.now();
       if(last===undefined)ready();
       else {maxDelay=Math.max(maxDelay,now-last-period);beats++}
       last=now;
       if(finished)finish();
      },period);
     });
     const start=performance.now();
     const rows=await fn(x,rate);
     const elapsed=performance.now()-start;
     finished=true;
     await done; // capture the first delayed tick even for the blocking API
     verify(rows);
     verifyPCM();
     return {elapsed,maxDelay,beats};
    }finally{clearInterval(timer)}
   }
   const results=[];
   for(let i=0;i<5;i++){
    const reverse=i%2===1;
    const a=await measure(reverse?worker:spectrum);
    const b=await measure(reverse?spectrum:worker);
    const [sync,workerRun]=reverse?[b,a]:[a,b];
    results.push({sync,workerRun,delayDropPct:100*(1-workerRun.maxDelay/sync.maxDelay),
     elapsedChangePct:100*(workerRun.elapsed/sync.elapsed-1)});
   }
   return results;
  });
  console.log('PCM and spectrum 3162 x 49 Float32 rows identical, times in ms',JSON.stringify(pairs));
  for(const [i,pair] of pairs.entries()){
   assert(pair.sync.maxDelay>0 && pair.delayDropPct>=50,'Spectrum heartbeat pair '+(i+1));
   assert(pair.workerRun.elapsed<=pair.sync.elapsed*1.2,'Spectrum runtime pair '+(i+1));
  }
 }finally{await probe.close()}
}

