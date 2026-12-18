// Optional Linux/Chrome experiment. Run after building dist and installing playwright-core.
// Only generated tones. No local user files, browser profiles, credentials or uploads.
// Uses Wave2MIDI v2.1 (startdust-io, CC BY-NC 4.0) via MobiBard's live player.
// https://github.com/stardust-repo/mobibard/tree/main/plugins/ai/wave2midi
import {chromium} from 'playwright-core';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';

const source='https://stardust-repo.github.io/mobibard/';
const fixture=[67,69,71,72,74,72,71,69,67,64,65,67].map((pitch,i)=>
  ({pitch,start:.25+i*.5,duration:.42,amp:i%2?.24:.4}));
for(const [i,pitch] of [48,45,43,48].entries()){
  fixture.push({pitch,start:2.25+i,duration:.88,amp:.22});
  fixture.push({pitch:pitch+16,start:2.25+i,duration:.68,amp:.1});
}

function metrics(notes){
  // Each pitch has distinct onsets more than 100ms apart.
  const unused=new Set(notes),hits=[];
  for(const n of fixture){
    const closest=[...unused].filter(x=>x.pitch===n.pitch && Math.abs(x.start-n.start)<=.05)
      .sort((a,b)=>Math.abs(a.start-n.start)-Math.abs(b.start-n.start))[0];
    if(!closest)continue;
    unused.delete(closest);
    hits.push({start:Math.abs(closest.start-n.start),duration:Math.abs(closest.duration-n.duration)});
  }
  const mae=k=>hits.length?Math.round(hits.reduce((s,n)=>s+n[k],0)*1000/hits.length):null;
  return {expected:fixture.length,detected:notes.length,matched50ms:hits.length,
    f1:+(2*hits.length/(notes.length+fixture.length)).toFixed(3),
    onsetMaeMs:mae('start'),durationMaeMs:mae('duration')};
}

// Sum of RSS across the fresh Chrome tree, shared pages can be counted repeatedly.
// 250ms sampling may miss transient peaks. Not a measurement of iOS or model-only RAM.
function rss(pid){
  try{
    const rows=execFileSync('ps',['-e','-o','pid=,ppid=,rss='],{encoding:'utf8'}).trim().split('\n')
      .map(s=>s.trim().split(/\s+/).map(Number));
    const ids=new Set([pid]);
    for(let prev=0;prev!==ids.size;){
      prev=ids.size;
      for(const [id,parent] of rows)if(ids.has(parent))ids.add(id);
    }
    return Math.round(rows.reduce((a,[id,,r])=>a+(ids.has(id)?r:0),0)/1024);
  }catch{return null}
}

async function run(engine,url){
  const remote=engine==='Wave2MIDI';
  let server,poll,timer;
  try{
    server=await chromium.launchServer({channel:'chrome',timeout:12000,host:'127.0.0.1'});
    const browser=await chromium.connect(server.wsEndpoint(),{timeout:5000});
    const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false});
    if(remote)await context.route('**/*',route=>{
      const req=route.request(),u=req.url();
      const ok=remote?u.startsWith(source):u.startsWith(url);
      return req.method()==='GET' && ok?route.continue():route.abort();
    });
    const page=await context.newPage();
    page.on('console',msg=>{if(!remote)console.log('BENCH stage',msg.text().slice(0,130))});
    await page.goto(remote?source+'player/index.html?lang=ja':url,{waitUntil:'domcontentloaded',timeout:20000});
    await page.waitForFunction(remote?()=>!!window.MobibardWave2Midi:()=>!!window.analyzeSamples,null,{timeout:6000});
    const sample=()=>rss(server.process().pid);
    const baseline=sample();
    let peak=baseline;
    poll=setInterval(()=>{const r=sample();if(r!=null)peak=Math.max(peak??0,r)},250);
    const result=await Promise.race([
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('180s inference timeout')),180000)}),
      page.evaluate(async({engine,fixture})=>{
        const rate={Wave2MIDI:24000,dettato:16000,BasicPitch:22050}[engine];
        const pcm=new Float32Array(rate*6.5);
        for(const {pitch,start,duration,amp} of fixture){
          const omega=2*Math.PI*440*2**((pitch-69)/12);
          for(let i=0;i<duration*rate;i++){
            const t=i/rate,a=omega*t;
            pcm[Math.round(start*rate)+i]+=amp*Math.min(1,t/.008,(duration-t)/.035)*
              Math.exp(-t*.8)*(Math.sin(a)+.23*Math.sin(a*2)+.1*Math.sin(a*3));
          }
        }
        const start=performance.now();
        let notes,version,provider;
        if(engine==='Wave2MIDI'){
          const api=window.MobibardWave2Midi;
          const r=await api.transcribe(pcm,{executionProvider:'cpu',cpuSessions:1,tempo:false});
          version=api.version;
          provider=r.provider;
          notes=r.notes.map(([pitch,,start,end])=>({pitch,start,duration:end-start}));
          api.dispose();
        }else if(engine==='dettato'){
          notes=await new Promise((resolve,reject)=>{
            const worker=new Worker('./dettato/js/worker.js',{type:'module'});
            worker.onmessage=({data})=>{
              if(data.stage||data.progress)console.log(data.stage||data.progress); if(data.ready)worker.postMessage({type:'transcribe',samples:pcm.buffer},[pcm.buffer]);
              if(data.error)reject(Error(data.error));
              if(data.notes){worker.terminate();resolve(data.notes)}
            };
            worker.onerror=()=>reject(Error('worker failed'));
            worker.postMessage({type:'prepare'});
          });
        }else notes=await window.analyzeSamples(pcm,.3,()=>{},'ai');
        return {notes,version,provider,coldMs:Math.round(performance.now()-start)};
      },{engine,fixture})
    ]);
    const {notes,...info}=result;
    console.log('BENCH',JSON.stringify({engine,...info,...metrics(notes),baselineRssMiB:baseline,peakRssMiB:peak}));
  }catch(e){console.log('BENCH unavailable',engine,JSON.stringify(String(e.message).slice(0,260)))}
  finally{clearInterval(poll);clearTimeout(timer);await server?.kill().catch(()=>{})}
}

const http=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory','dist']);
try{
  const [line]=await once(http.stdout,'data',{signal:AbortSignal.timeout(5000)});
  const url='http://127.0.0.1:'+String(line).match(/port (\d+)/)[1]+'/';
  for(const engine of (process.env.BENCH_ENGINE?[process.env.BENCH_ENGINE]:['BasicPitch','dettato','Wave2MIDI']))await run(engine,url);
}catch(e){console.log('BENCH unavailable',String(e.message).slice(0,150))}
finally{http.kill()}
