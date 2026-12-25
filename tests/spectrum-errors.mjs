// No long wall-clock waits. Capture and fire the actual ready/result deadlines.
export async function testFailures(runSpectrum,spectrum){
 const saved={Worker:globalThis.Worker,setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout};
 const check=(ok,label)=>{if(!ok)throw Error('Spectrum lifecycle: '+label)};
 const rate=22050;
 try{
  for(const mode of ['constructor','boot','readyTimeout','send','exception','crash','messageerror','resultTimeout','badPCM','badRows','detachedThrow','success']){
   let timer,terminated=0,posts=0,late;
   globalThis.setTimeout=(callback,ms)=>timer={callback,ms};
   globalThis.clearTimeout=id=>{if(timer===id)timer=null};
   globalThis.Worker=class {
    constructor(url,options){
     check(url.origin===location.origin && options.type==='module','origin');
     if(mode==='constructor')throw Error('boot');
     queueMicrotask(()=>{
      check(posts===0 && timer.ms===10000,'ready handshake');
      late=this.onmessage;
      if(mode==='boot')return this.onerror({preventDefault(){}});
      if(mode==='readyTimeout')return timer.callback();
      this.onmessage({data:{type:'ready'}});
     });
    }
    terminate(){terminated++}
    postMessage(data,transfer){
     posts++;
     if(mode==='send')throw Error('send');
     const {mono}=structuredClone(data,{transfer});
     if(mode==='detachedThrow')throw Error('detach');
     queueMicrotask(()=>{
      check(timer.ms===60000,'result deadline');
      if(mode==='crash')return this.onerror({preventDefault(){}});
      if(mode==='messageerror')return this.onmessageerror();
      if(mode==='resultTimeout')return timer.callback();
      const rows=spectrum(mono,rate);
      if(mode==='badRows')rows[0]=new Float32Array(48);
      const reply={type:mode==='exception'?'exception':'result',mono:mode==='badPCM'?mono.subarray(1):mono,rows};
      this.onmessage({data:structuredClone(reply,{transfer:[mono.buffer]})});
     });
    }
   };
   const mono=Float32Array.of(-.25,0,.5),expected=spectrum(mono,rate);
   let reply,error;
   try{reply=await runSpectrum(mono,rate)}catch(e){error=e}
   late?.({data:{type:'ready'}});
   check(!timer && terminated===(mode==='constructor'?0:1),'cleanup '+mode);
   check(posts===(['constructor','boot','readyTimeout'].includes(mode)?0:1),'late '+mode);
   const retained=['constructor','boot','readyTimeout','send'].includes(mode);
   check(mono.length===(retained?3:0),'ownership '+mode);
   if(retained||mode==='exception'||mode==='success'){
    check(reply?.mono.length===3 && reply.mono[2]===.5 && reply.rows.length===1 &&
     expected[0].every((v,i)=>v===reply.rows[0][i]),mode);
   }else check(!reply && error?.message.includes('もう一度'),mode);
  }
 }finally{Object.assign(globalThis,saved)}
}
