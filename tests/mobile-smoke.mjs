import {readFile} from 'node:fs/promises';
// Run after building dist. Requires playwright-core and installed Google Chrome.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {parseMML} from '../arrange.js';

function chord(){
 const rate=22050, n=rate*2, bytes=Buffer.alloc(44+2*n);
 bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length-8,4); bytes.write('WAVEfmt ',8);
 bytes.writeUInt32LE(16,16); bytes.writeUInt16LE(1,20); bytes.writeUInt16LE(1,22);
 bytes.writeUInt32LE(rate,24); bytes.writeUInt32LE(rate*2,28);
 bytes.writeUInt16LE(2,32); bytes.writeUInt16LE(16,34);
 bytes.write('data',36); bytes.writeUInt32LE(2*n,40);
 for(let i=0;i<n;i++){
  const angle=2*Math.PI*i/rate;
  bytes.writeInt16LE(Math.round(9000*(Math.sin(440*angle)+Math.sin(329.628*angle))),44+i*2);
 }
 return bytes;
}

// Loosely played single-note audio: the note detector's releases can
// overlap at transitions; the envelope's pulse is independently 120 BPM.
function scaleWav(){
 const rate=22050,n=Math.round(8.5*rate),bytes=Buffer.alloc(44+2*n);
 bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
 bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
 bytes.writeUInt32LE(rate,24);bytes.writeUInt32LE(rate*2,28);
 bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);
 bytes.write('data',36);bytes.writeUInt32LE(2*n,40);
 const pitches=[72,74,76,77,79,76,74,72,74,76,72],durations=[.5,.5,.5,.5,1,1,.5,.5,.5,.5,2];
 let at=.25;
 for(let k=0;k<pitches.length;k++){
  const d=durations[k],w=2*Math.PI*440*2**((pitches[k]-69)/12),base=Math.round(at*rate);
  for(let i=0;i<Math.round(d*rate);i++){
   const t=i/rate,s=.36*Math.min(1,t/.009,(d-t)/.045)*Math.exp(-1.25*t);
   bytes.writeInt16LE(Math.round(28700*s*(Math.sin(w*t)+.26*Math.sin(2*w*t)+.12*Math.sin(3*w*t))),44+2*(base+i));
  }
  at+=d;
 }
 return {pitches,bytes};
}

const server=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory','dist']);
let browser;
try{
 const [line]=await once(server.stdout,'data');
 const port=String(line).match(/port (\d+)/)[1];
 browser=await chromium.launch({channel:'chrome'});
 // Same local origin, isolated page. Serve the source module only to this test.
 const probe=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{
  const origin='http://127.0.0.1:'+port;
  await probe.route(origin+'/spectrum-test',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Spectrum test</title>'}));
  await probe.route(origin+'/backing.js',r=>r.fulfill({path:'backing.js',contentType:'text/javascript'}));
  await probe.goto(origin+'/spectrum-test');
  const pairs=await probe.evaluate(async()=>{
   const {spectrum,spectrumAsync}=await import('/backing.js');
   const rate=22050,x=new Float32Array(Math.round(316.12*rate));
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
   verify(await spectrumAsync(x,rate)); // warm both paths before timing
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
     return {elapsed,maxDelay,beats};
    }finally{clearInterval(timer)}
   }
   const results=[];
   for(let i=0;i<5;i++){
    const reverse=i%2===1;
    const a=await measure(reverse?spectrumAsync:spectrum);
    const b=await measure(reverse?spectrum:spectrumAsync);
    const [sync,asyncRun]=reverse?[b,a]:[a,b];
    results.push({sync,asyncRun,delayDropPct:100*(1-asyncRun.maxDelay/sync.maxDelay),
     elapsedChangePct:100*(asyncRun.elapsed/sync.elapsed-1)});
   }
   return results;
  });
  console.log('Spectrum 3162 x 49 Float32 rows identical, times in ms',JSON.stringify(pairs));
  console.log('Spectrum pairs meeting limits out of 5',{
   heartbeat:pairs.filter(p=>p.sync.maxDelay>0 && p.delayDropPct>=50).length,
   runtime:pairs.filter(p=>p.asyncRun.elapsed<=p.sync.elapsed*1.2).length
  });
  for(const [i,pair] of pairs.entries()){
   assert(pair.sync.maxDelay>0 && pair.delayDropPct>=50,'Spectrum heartbeat pair '+(i+1));
   assert(pair.asyncRun.elapsed<=pair.sync.elapsed*1.2,'Spectrum runtime pair '+(i+1));
  }
 }finally{await probe.close()}
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await context.newPage();
 const errors=[];
 page.on('request',req=>{
  const u=new URL(req.url());
  if(u.protocol!=='blob:' && u.origin!=='http://127.0.0.1:'+port)errors.push(u.origin);
 });
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const original=AudioNode.prototype.connect;
  const meters=new Map();
  AudioNode.prototype.connect=function(target,...args){
   if(target instanceof AudioDestinationNode){
    if(!meters.has(target)){
     const meter=this.context.createAnalyser();
     original.call(meter,target);
     meters.set(target,meter);
    }
    target=meters.get(target);
   }
   return original.call(this,target,...args);
  };
  window.readRms=()=>{
   let max=0;
   for(const meter of meters.values()){
    const values=new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(values);
    max=Math.max(max,Math.sqrt(values.reduce((sum,x)=>sum+x*x,0)/values.length));
   }
   return max;
  };
 });
 const url='http://127.0.0.1:'+port;
 await page.goto(url);
 assert(await page.locator('#rebuild').isDisabled());
 async function stageAndConvert(name,mimeType,buffer,beforeConvert){
  await page.setInputFiles('#files',{name,mimeType,buffer});
  await page.locator('#original').getByText(name,{exact:true}).waitFor({state:'visible'});
  assert.equal(await page.locator('#source-selection').innerText(),name);
  assert.equal(await page.locator('#tempo').inputValue(),'');
  assert.equal(await page.locator('#source-tempo').inputValue(),'');
  assert.equal(await page.locator('#source-tempo-row').isHidden(),/\.midi?$/i.test(name));
  assert(await page.locator('#result').isHidden());
  assert(await page.locator('#progress').isHidden());
  assert.equal(await page.locator('#rebuild').innerText(),'変換する');
  assert.equal(await page.locator('#files').inputValue(),'');
  const midiOnly=/\.midi?$/i.test(name);
  for(const id of ['method-row','sense-row','sense-hint']){
   assert.equal(await page.locator('#'+id).evaluate(el=>el.hidden),midiOnly);
  }
  await beforeConvert?.();
  await page.locator('#rebuild').click();
 }
 await page.locator('summary').first().click();
 await page.selectOption('#method','spectral');
 await page.locator('#tempo').fill('83');
 await stageAndConvert('chord.wav','audio/wav',chord());
 await page.locator('#result').waitFor({state:'visible'});
 const parts=await page.locator('#voices textarea').evaluateAll(nodes=>nodes.map(n=>n.value));
 const instruments=()=>page.locator('#voices [data-voice-key]').evaluateAll(ns=>ns.map(n=>n.value));
 assert.deepEqual(await instruments(),Array(3).fill('ピアノ'));
 await page.selectOption('#all-instruments','フルート');
 assert.deepEqual(await instruments(),Array(3).fill('フルート'));
 await page.locator('#voices [data-voice-key]').first().selectOption('リュート');
 assert.equal(await page.inputValue('#all-instruments'),'');
 await page.selectOption('#all-instruments','ピアノ');
 assert.deepEqual(await instruments(),Array(3).fill('ピアノ'));
 assert.deepEqual(await page.locator('#voices textarea').evaluateAll(ns=>ns.map(n=>n.value)),parts);
 async function checkDownload(expected){
  const ready=page.waitForEvent('download');
  await page.locator('#save-all').tap();
  const download=await ready;
  assert.equal(download.suggestedFilename(),'erinn-all.mml');
  assert.equal(await readFile(await download.path(),'utf8'),'MML@'+expected.join(',')+';');
  console.log('PASS full MML download',expected.length);
 }
 await checkDownload(parts);
 const sourceControl=page.locator('#source-tempo');
 await sourceControl.evaluate(e=>{e.closest('details').open=true});
 await page.locator('#tempo').fill('93');
 await page.locator('#rebuild').click();
 const playbackOnly=await page.locator('#voices textarea').evaluateAll(nodes=>nodes.map(n=>n.value));
 assert.deepEqual(playbackOnly,parts.map(s=>s.replace(/^T\d+/,'T93')));
 await page.locator('#tempo').fill('');
 await sourceControl.fill('93');
 await page.locator('#rebuild').click();
 const requantized=await page.locator('#voices textarea').evaluateAll(nodes=>nodes.map(n=>n.value));
 assert(requantized.some((s,i)=>s!==playbackOnly[i]));
 assert.match(await page.locator('#summary').innerText(),/採譜（手入力） 93 BPM ／ 演奏 93 BPM/);
 assert(requantized.flatMap(s=>parseMML(s)).some(n=>n.pitch===69&&Math.abs(n.duration-2)<.13));
 await sourceControl.fill('');
 await page.locator('#rebuild').click();
 assert.deepEqual(await page.locator('#voices textarea').evaluateAll(nodes=>nodes.map(n=>n.value)),parts);
 console.log('PASS source BPM requantizes an audio upload; playback BPM alone changes speed');
 await page.context().grantPermissions(['clipboard-read','clipboard-write']);
 await page.locator('#copy-all').tap();
 await page.waitForFunction(async expected=>await navigator.clipboard.readText()===expected,'MML@'+parts.join(',')+';');
 await page.selectOption('#min-note','100');
 await page.locator('#rebuild').click();
 assert.deepEqual(await page.locator('#voices textarea').evaluateAll(ns=>ns.map(n=>n.value)),parts);
 await page.selectOption('#min-note','0');
 const notes=parts.flatMap(s=>parseMML(s));
 for(const pitch of [64,69])assert(notes.some(n=>n.pitch===pitch&&n.start<.1&&Math.abs(n.duration-2)<.1),JSON.stringify(notes));
 assert(parts.every(s=>s.length<=2400));
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 async function measure(matches){
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){
   const rms=await page.evaluate(()=>window.readRms());
   if(matches(rms))return rms;
   await new Promise(resolve=>setTimeout(resolve,30));
  }
  throw Error('Audio level did not reach expected range');
 }
 const solo=page.locator('#voices .voice').nth(parts.findIndex(Boolean)).getByRole('button',{name:'試聴',exact:true});
 for(const button of [solo,page.locator('#play')]){
  await button.tap();
  const rms=await measure(v=>v>.00005);
  console.log('PASS',await button.innerText(),'RMS',rms);
  if(await button.getAttribute('id')==='play'){
   await page.locator('#pause').tap();
   await measure(v=>v<.00001);
   await page.locator('#seek').press('Home');
   await page.locator('#seek').press('ArrowRight');
   assert(Number(await page.locator('#seek').inputValue())>0);
   await page.locator('#pause').tap();
   await measure(v=>v>.00005);
   console.log('PASS pause, seek, audible resume');
  }
  await page.locator('#stop').tap();
  await measure(v=>v<.00001);
 }
 await page.selectOption('#density','compact');
 await page.click('#rebuild');
 assert.match(await page.innerText('#summary'),/全曲優先/);
 const compact=await page.locator('#voices textarea').evaluateAll(ns=>ns.map(n=>n.value));
 assert(compact.flatMap(s=>parseMML(s)).length>=2);
 await page.selectOption('#density','normal');
 await page.click('#rebuild');
 assert.deepEqual(await page.locator('#voices textarea').evaluateAll(ns=>ns.map(n=>n.value)),parts);
 const hasRuntime=()=>page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('/pitch-runtime.js')));
 assert.equal(await hasRuntime(),false);
 await page.selectOption('#method','ai');
 await page.locator('#rebuild').click();
 await page.locator('#result').waitFor({state:'visible'});
 assert(await page.locator('#voices textarea').first().inputValue());
 assert.equal(await hasRuntime(),true);
 await page.selectOption('#parts','6');
 await page.selectOption('#density','clear');
 await page.locator('#rebuild').click();
 await page.selectOption('#all-instruments','バイオリン');
 assert.deepEqual(await instruments(),Array(6).fill('バイオリン'));
 await page.check('#autosave');
 const before=await page.locator('#voices textarea').evaluateAll(ns=>ns.map(n=>n.value));
 await page.reload();
 await page.click('#restore');
 assert(await page.locator('#rebuild').isDisabled());
 assert.equal(await page.locator('#original').innerText(),'');
 assert.deepEqual(await instruments(),Array(6).fill('バイオリン'));
 assert.equal(await page.inputValue('#all-instruments'),'バイオリン');
 assert.deepEqual(await page.locator('#voices textarea').evaluateAll(ns=>ns.map(n=>n.value)),before);
 await checkDownload(before);
 await page.click('#forget');
 await page.reload();
 assert(await page.locator('#restore').isHidden());
 console.log('PASS draft reload and deletion');
 // Two MIDI notes with different attack velocities, same duration.
 const midi=Buffer.from('4d546864000000060000000100604d54726b0000001400903c1860803c0000903e7860803e0000ff2f00','hex');
 await stageAndConvert('levels.mid','audio/midi',midi);
 assert(await page.locator('#keep-lead').isDisabled());
 await page.locator('#result').waitFor({state:'visible'});
 const melody=page.locator('#voices textarea').first();
 const levels=await melody.inputValue();
 const attacks=parseMML(levels);
 assert.equal(attacks.length,2);
 assert(attacks[0].velocity<attacks[1].velocity);
 const volume=page.getByLabel('メロディの音量',{exact:true});
 await volume.press('Home');
 assert(parseMML(await melody.inputValue()).every(n=>n.velocity===0));
 await volume.press('End');
 for(let i=0;i<3;i++)await volume.press('ArrowLeft');
 assert.equal(await melody.inputValue(),levels);
 await page.locator('summary').first().click();
 await page.selectOption('#dynamics','off');
 await page.locator('#rebuild').click();
 assert(parseMML(await melody.inputValue()).every(n=>n.velocity===.8));
 console.log('PASS MIDI dynamics, mute, restore and flat mode');
 // Two near-quarter attacks of the same pitch: the selected rhythm setting
 // corrects timing but must not turn the repeated note into a tie.
 const rhythmMidi=Buffer.from('4d546864000000060000000100604d54726b0000001400903c605e803c0004903c605e803c0000ff2f00','hex');
 await stageAndConvert('near-beat.mid','audio/midi',rhythmMidi);
 await page.locator('#original').getByText('near-beat.mid',{exact:true}).waitFor({state:'visible'});
 await page.locator('#result').waitFor({state:'visible'});
 assert.equal(await page.inputValue('#rhythm'),'standard');
 const defaultRhythm=await melody.inputValue();
 assert.deepEqual(parseMML(defaultRhythm).map(n=>[n.pitch,n.start,n.duration]),[[60,0,.5],[60,.5,.5]]);
 await page.selectOption('#rhythm','faithful');
 await page.locator('#rebuild').click();
 const faithful=await melody.inputValue();
 assert.notEqual(faithful,defaultRhythm);
 assert.equal(parseMML(faithful).length,2);
 await page.selectOption('#rhythm','beats');
 await page.locator('#rebuild').click();
 const corrected=parseMML(await melody.inputValue());
 assert.deepEqual(corrected.map(n=>[n.pitch,n.start,n.duration]),[[60,0,.5],[60,.5,.5]]);
 await page.selectOption('#rhythm','faithful');
 await page.locator('#rebuild').click();
 assert.equal(await melody.inputValue(),faithful);
 console.log('PASS rhythm control is reversible and retains repeated attacks');
 const track=Buffer.from('00903c6060803c00','hex');
 const data=Buffer.concat([...Array(2450).fill(track),Buffer.from('00ff2f00','hex')]);
 const header=Buffer.from('4d546864000000060000000100604d54726b00000000','hex');
 header.writeUInt32BE(data.length,18);
 await stageAndConvert('long.mid','audio/midi',Buffer.concat([header,data]));
 await page.locator('#score-page').waitFor({state:'visible'});
 assert.match(await page.innerText('#page-info'),/全2枚/);
 assert.match(await page.innerText('#status'),/音を間引かず2枚/);
 const autoFirst=await melody.inputValue();
 await page.selectOption('#score-page','1');
 const autoSecond=await melody.inputValue();
 assert(autoFirst.length<=2400 && autoSecond.length<=2400);
 assert.equal(parseMML(autoFirst).length+parseMML(autoSecond).length,2450);
 await page.click('#undo-score');
 await page.locator('#trim-score').waitFor({state:'visible'});
 const full=await melody.inputValue();
 assert(full.length>2400);
 await page.click('#try-compact');
 assert.match(await page.innerText('#summary'),/全曲優先/);
 await page.click('#back-arrangement');
 assert.equal(await melody.inputValue(),full);
 await page.locator('#trim-score').click();
 await page.locator('#score-page').waitFor({state:'visible'});
 const first=await melody.inputValue();
 assert(first.length<=2400);
 await page.selectOption('#score-page','1');
 assert.equal(parseMML(first).length+parseMML(await melody.inputValue()).length,2450);
 await page.click('#undo-score');
 assert.equal(await melody.inputValue(),full);
 await page.click('#rebalance');
 await page.locator('#undo-score').waitFor({state:'visible'});
 await page.click('#undo-score');
 assert.equal(await melody.inputValue(),full);
 console.log('PASS overflow options and reversible cut');
 if(!await page.locator('#rhythm').isVisible())await page.locator('summary').first().click();
 await page.selectOption('#rhythm','beats');
 const {pitches,bytes}=scaleWav();
 // Exercise the opt-in path on an isolated page with default settings.
 {
  const trial=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  trial.on('pageerror',e=>errors.push(e.message));
  await trial.goto('http://127.0.0.1:'+port+'/?compare=1&backing=1');
  await trial.setInputFiles('#files',{name:'single.wav',mimeType:'audio/wav',buffer:bytes});
  await trial.locator('#original audio').waitFor({state:'attached'});
  await trial.click('#rebuild');
  await trial.locator('#backing-report').filter({hasText:'変換時の集計'}).waitFor({timeout:45000});
  const read=()=>trial.locator('#voices textarea').evaluateAll(xs=>xs.map(x=>x.value));
  const initial=await read();
  console.log('Backing scaleWav (CI, distinct from 19-detection fixture A)',await trial.innerText('#summary'),initial.map(x=>x.length));
  assert.match(await trial.innerText('#summary'),/11音を採譜.*推定 120 BPM/);
  assert.deepEqual(initial.flatMap(parseMML).sort((a,b)=>a.start-b.start).map(n=>n.pitch),pitches);
  let melody;
  for(const variant of ['both','backing','normal']){
   await trial.selectOption('#compare-variant',variant);
   await trial.locator("#compare-variant:enabled").waitFor();
   assert.equal(await trial.locator("#compare-variant").inputValue(),variant);
   const current=await read();
   if(variant==='both')melody=current[0];
   if(variant==='backing'){
    assert.ok(melody);
    assert.equal(current[0],melody);
    assert.match(await trial.innerText('#backing-report'),/原音 .*窓/);
    assert.deepEqual(current.slice(1),['','']);
   }
   if(variant==='normal')assert.deepEqual(current,initial);
  }
  await trial.close();
 }
 {
  const six=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  six.on('pageerror',e=>errors.push(e.message));
  await six.goto('http://127.0.0.1:'+port+'/?six=1');
  assert.equal(await six.inputValue('#parts'),'6');
  await six.setInputFiles('#files',{name:'scale.wav',mimeType:'audio/wav',buffer:bytes});
  await six.locator('#original audio').waitFor({state:'attached'});
  await six.click('#rebuild');
  await six.locator('#six-result').filter({hasText:'6声試験'}).waitFor({timeout:45000});
  const sixParts=await six.locator('#voices textarea').evaluateAll(xs=>xs.map(x=>x.value));
  assert.equal(sixParts.length,6);
  assert.ok(parseMML(sixParts[0]).length>0);
  await six.uncheck('#six-on');
  await six.click('#rebuild');
  await six.locator('#six-result').filter({hasText:'通常'}).waitFor();
  await six.close();
 }
 {
  const mix=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  mix.on('pageerror',e=>errors.push(e.message));
  mix.on('console',m=>{if(/Beat This|onnxruntime|Failed to load|wasm backend/i.test(m.text()))console.log('Tempo worker',m.text().slice(0,300))});
  let modelRequests=0;
  mix.on('request',r=>{if(r.url().endsWith('.onnx'))modelRequests++});
  await mix.goto('http://127.0.0.1:'+port+'/?ensemble=1');
  await mix.setInputFiles('#files',{name:'scale.wav',mimeType:'audio/wav',buffer:bytes});
  await mix.locator('#original audio').waitFor({state:'attached'});
  await mix.click('#rebuild');
  await mix.locator('#six-result').filter({hasText:'統合試験'}).waitFor({timeout:110000});
  console.log('Ensemble clock',await mix.innerText('#beat-info'),await mix.innerText('#beat-options'),await mix.innerText('#six-result'));
  const requests=modelRequests;
  const opts=mix.locator('#beat-options button');
  assert.equal(await opts.count(),4);
  assert.equal(await mix.locator('#voices textarea').count(),6);
  const first=await mix.inputValue('#voices textarea >> nth=0');
  assert.equal(parseMML(first).length,11);
  assert.match(first,/V\d+/);
  const otherParts=await mix.locator('#voices textarea').evaluateAll(fields=>fields.slice(1).map(f=>f.value));
  const leadVolume=mix.getByLabel('メロディの音量',{exact:true});
  for(const level of [0,13,14,15,12]){
   await leadVolume.fill(String(level));
   const expected=first.replace(/V(\d+)/g,(_,base)=>{
    const previous=level && Number(base)?Math.max(1,Math.round(Number(base)*level/12)):0;
    return 'V'+Math.min(15,previous);
   });
   const actual=await mix.locator('#voices textarea').first().inputValue();
   assert.equal(actual,expected);
   if(level===12)assert.equal(actual,first);
   const saving=mix.waitForEvent('download');
   await mix.locator('#save-all').click();
   const exported=await readFile(await (await saving).path(),'utf8');
   assert.equal(exported,'MML@'+[expected,...otherParts].join(',')+';');
   for(const [,v] of exported.matchAll(/V(\d+)/g))assert(Number(v)<=15);
  }
  for(const j of [1,2,3]){
   const button=opts.nth(j);
   if(!(await button.isEnabled()))continue;
   const bpm=await button.getAttribute('data-bpm');
   await button.click();
   await mix.locator('#summary').filter({hasText:'演奏 '+bpm+' BPM'}).waitFor();
   assert.equal(modelRequests,requests);
  }
  await mix.close();
 }
 // Exercise both worker outcomes against the same raw-60 / pulse-120 input.
 for(const candidate of [null,60]){
  const trial=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  trial.on('pageerror',e=>errors.push(e.message));
  await trial.route('**/beat-this-worker.js',route=>route.fulfill({
   contentType:'application/javascript',body:'self.onmessage=()=>self.postMessage('+JSON.stringify(candidate)+');'
  }));
  await trial.goto('http://127.0.0.1:'+port+'/?ensemble=1');
  await trial.setInputFiles('#files',{name:'scale.wav',mimeType:'audio/wav',buffer:bytes});
  await trial.locator('#original audio').waitFor({state:'attached'});
  await trial.click('#rebuild');
  await trial.locator('#six-result').filter({hasText:'統合試験'}).waitFor({timeout:45000});
  const choices=trial.locator('#beat-options button');
  assert.equal(await choices.nth(0).isEnabled(),candidate!==null);
  assert.equal(await choices.nth(3).getAttribute('data-bpm'),'120');
  assert.ok((await trial.innerText('#summary')).includes('演奏 120 BPM'));
  if(candidate===60){await choices.nth(0).click();await trial.locator('#summary').filter({hasText:'演奏 60 BPM'}).waitFor()}
  await choices.nth(3).click();
  await trial.locator('#summary').filter({hasText:'演奏 120 BPM'}).waitFor();
  console.log('Tempo regression',candidate,await trial.innerText('#beat-options'));
  await trial.close();
 }
 await stageAndConvert('single-line.wav','audio/wav',bytes,()=>page.selectOption('#method','ai'));
 await page.locator('#summary').filter({hasText:/11音を採譜/}).waitFor({state:'visible',timeout:45000});
 assert.match(await page.innerText('#summary'),/推定 120 BPM ／ 演奏 120 BPM/);
 const readAudioParts=()=>page.locator('#voices textarea').evaluateAll(xs=>xs.map(x=>x.value));
 const audioParts=await readAudioParts();
 const audioAttacks=audioParts.flatMap(parseMML).sort((x,y)=>x.start-y.start);
 assert.deepEqual(audioAttacks.map(n=>n.pitch),pitches);
 await page.locator('#tempo').fill('120');
 await page.locator('#rebuild').click();
 assert.deepEqual(await readAudioParts(),audioParts);
 await page.locator('#tempo').fill('90');
 await page.locator('#rebuild').click();
 assert.match(await page.innerText('#summary'),/推定 120 BPM ／ 演奏 90 BPM/);
 assert.deepEqual(await readAudioParts(),audioParts.map(mml=>mml.replace(/^T120/,'T90')));
 await page.locator('#tempo').fill('');
 await page.locator('#rebuild').click();
 assert.deepEqual(await readAudioParts(),audioParts);
 await page.locator('#keep-lead').check();
 await page.locator('#rebuild').click();
 assert.deepEqual(await readAudioParts(),audioParts);
 await page.locator('#keep-lead').uncheck();
 console.log('PASS monophonic audio melody, lossless octave correction and manual tempo');

 // Two files picked during startup: the latest is staged, and there is
 // no implicit conversion when the delayed script becomes ready.
 const preboot=await context.newPage();
 let releaseApp;
 const gate=new Promise(resolve=>{releaseApp=resolve});
 try{
  await preboot.route('**/app.js?*',async route=>{await gate;await route.continue()});
  await preboot.goto(url,{waitUntil:'commit'});
  const file=preboot.locator('#files');
  await file.waitFor({state:'visible'});
  await file.setInputFiles({name:'earlier.wav',mimeType:'audio/wav',buffer:Buffer.from('not a wav')});
  await preboot.locator('#status').filter({hasText:'受け付けました'}).waitFor({state:'visible'});
  const last=Buffer.from('4d546864000000060000000100604d54726b0000000c009041606080410000ff2f00','hex');
  await file.setInputFiles({name:'later.mid',mimeType:'audio/midi',buffer:last});
  assert(await preboot.locator('#rebuild').isDisabled());
  releaseApp();
  await preboot.locator('#original').getByText('later.mid',{exact:true}).waitFor({state:'visible'});
  assert.equal(await preboot.locator('#original').getByText('earlier.wav',{exact:true}).count(),0);
  assert(await preboot.locator('#result').isHidden());
  assert(await preboot.locator('#progress').isHidden());
  await preboot.selectOption('#parts','1');
  await preboot.selectOption('#all-instruments','フルート');
  await preboot.locator('#tempo').fill('90');
  await preboot.locator('#rebuild').click();
  await preboot.locator('#result').waitFor({state:'visible'});
  let mml=await preboot.getByLabel('メロディのMML',{exact:true}).inputValue();
  assert.match(mml,/^T90/);
  assert.deepEqual(parseMML(mml).map(n=>n.pitch),[65]);
  assert.equal(await preboot.locator('#voices [data-voice-key]').first().inputValue(),'フルート');
  assert.equal(await preboot.locator('#voices textarea').count(),1);
  await file.setInputFiles({name:'later.mid',mimeType:'audio/midi',buffer:last});
  await preboot.locator('#status').filter({hasText:'音源を選択しました'}).waitFor({state:'visible'});
  assert(await preboot.locator('#result').isHidden());
  assert.equal(await file.inputValue(),'');
  assert.equal(await preboot.inputValue('#tempo'),'');
  assert.equal(await preboot.innerText('#source-selection'),'later.mid');
  await preboot.locator('#rebuild').click();
  await preboot.locator('#result').waitFor({state:'visible'});
  const repeatedMml=await preboot.getByLabel('メロディのMML',{exact:true}).inputValue();
  assert.equal(repeatedMml,mml.replace(/^T90/,'T120'));
  await file.setInputFiles({name:'broken.wav',mimeType:'audio/wav',buffer:Buffer.from('not a wav')});
  await preboot.locator('#original').getByText('broken.wav',{exact:true}).waitFor({state:'visible'});
  assert(await preboot.locator('#result').isHidden());
  await preboot.locator('#rebuild').click();
  await preboot.locator('#status').filter({hasText:'再生できません'}).waitFor({state:'visible'});
  assert(await preboot.locator('#rebuild').isEnabled());
  assert.equal(await preboot.locator('#rebuild').innerText(),'変換する');
  console.log('PASS staged startup, pre-conversion settings, same-file selection and retry');
 }finally{releaseApp();await preboot.close()}

 // A fresh tab simulates the marker left behind by a terminated analysis.
 const recovery=await context.newPage();
 recovery.on('pageerror',e=>errors.push(e.message));
 try{
  await recovery.goto('http://127.0.0.1:'+port);
  await recovery.waitForFunction(()=>window.__erinnBootstrap?.ready);
  await recovery.evaluate(()=>sessionStorage.setItem('erinn:analysis','dettato'));
  await recovery.reload();
  await recovery.waitForFunction(()=>window.__erinnBootstrap?.ready);
  assert.match(await recovery.locator('#status').innerText(),/中断/);
  assert.equal(await recovery.locator('#method').inputValue(),'ai');
  assert.equal(await recovery.evaluate(()=>sessionStorage.getItem('erinn:analysis')),null);
  await recovery.reload();
  await recovery.waitForFunction(()=>window.__erinnBootstrap?.ready);
  assert.doesNotMatch(await recovery.locator('#status').innerText(),/中断/);
  console.log('PASS interrupted dettato reload and one-time recovery message');
 }finally{await recovery.close()}
 const editPage=await context.newPage();
 editPage.on('pageerror',e=>errors.push(e.message));
 try{
  await editPage.goto(url);
  await editPage.setInputFiles('#files',{name:'edit.mid',mimeType:'audio/midi',buffer:midi});
  await editPage.locator('#original').getByText('edit.mid',{exact:true}).waitFor({state:'visible'});
  await editPage.locator('#rebuild').click();
  await editPage.locator('#result').waitFor({state:'visible'});
  const field=editPage.getByLabel('メロディのMML',{exact:true});
  const original=await field.inputValue(), originalNotes=parseMML(original);
  await editPage.locator('#note-editor > summary').click();
  await editPage.getByRole('button',{name:'1音目 半音上げる',exact:true}).click();
  const up=parseMML(await field.inputValue());
  assert.deepEqual(up,originalNotes.map((n,i)=>({...n,pitch:n.pitch+(i===0?1:0)})));
  await editPage.getByRole('button',{name:'2音目 消す',exact:true}).click();
  assert.deepEqual(parseMML(await field.inputValue()),up.slice(0,1));
  await editPage.getByRole('button',{name:'1音目 消す',exact:true}).click();
  assert.match(await editPage.innerText('#status'),/最後の1音/);
  assert.deepEqual(parseMML(await field.inputValue()),up.slice(0,1));
  await editPage.getByRole('button',{name:'2音目 元に戻す',exact:true}).click();
  assert.deepEqual(parseMML(await field.inputValue()),up);
  await editPage.locator('#rebuild').click();
  assert.match(await editPage.innerText('#status'),/音符を編集した楽譜/);
  assert.deepEqual(parseMML(await field.inputValue()),up);
  const edited=await field.inputValue();
  const downloadReady=editPage.waitForEvent('download');
  await editPage.locator('#save-all').click();
  const downloaded=await readFile(await (await downloadReady).path(),'utf8');
  assert.equal(downloaded.slice(4).split(',')[0],edited);
  await editPage.locator('#copy-all').click();
  assert.match(await editPage.evaluate(()=>navigator.clipboard.readText()),/^MML@/);
  assert.equal((await editPage.evaluate(()=>navigator.clipboard.readText())).slice(4).split(',')[0],edited);
  await editPage.getByRole('button',{name:'音符の編集をすべて元に戻す',exact:true}).click();
  assert.equal(await field.inputValue(),original);
  const volume=editPage.getByLabel('メロディの音量',{exact:true});
  await volume.press('Home');
  await editPage.getByRole('button',{name:'1音目 半音上げる',exact:true}).click();
  const muted=parseMML(await field.inputValue());
  assert.equal(muted[0].pitch,up[0].pitch);
  assert(muted.every(n=>n.velocity===0));
  await editPage.check('#autosave');
  await editPage.reload();
  await editPage.locator('#restore').click();
  assert.deepEqual(parseMML(await field.inputValue()),muted);
  await volume.press('End');
  for(let i=0;i<3;i++)await volume.press('ArrowLeft');
  assert.deepEqual(parseMML(await field.inputValue()),up);
  await editPage.locator('#forget').click();
  console.log('PASS reversible note editing, output, mute and autosave restore');
 }finally{await editPage.close()}
 // Hold the old decoder so the handoff cannot begin decoding the same
 // source twice. Dettato is the only stub; standard AI runs the real pipeline.
 const switchPage=await context.newPage();
 switchPage.on('pageerror',e=>errors.push(e.message));
 await switchPage.addInitScript(()=>{
  const originalDecode=OfflineAudioContext.prototype.decodeAudioData;
  const OriginalWorker=Worker;
  const probe=window.__dettatoTest={active:0,max:0,starts:[],stops:0,transcribes:0,holdPrepare:false,release:null};
  OfflineAudioContext.prototype.decodeAudioData=async function(...args){
   probe.active++;probe.max=Math.max(probe.max,probe.active);probe.starts.push(this.sampleRate);
   try{
    if(this.sampleRate===16000)await new Promise(resolve=>{probe.release=resolve});
    return await originalDecode.apply(this,args);
   }finally{probe.active--}
  };
  window.Worker=class {
   constructor(url,opts){if(!String(url).includes('dettato/'))return new OriginalWorker(url,opts)}
   postMessage(message){
    if(message.type==='prepare'&&!probe.holdPrepare)queueMicrotask(()=>this.onmessage?.({data:{ready:true}}));
    if(message.type==='transcribe')probe.transcribes++;
   }
   terminate(){
    probe.stops++;
    queueMicrotask(()=>this.onmessage?.({data:{stage:'OLD_STAGE_MUST_NOT_APPEAR'}}));
   }
  };
 });
 try{
  await switchPage.goto(url);
  await switchPage.locator('summary').first().click();
  await switchPage.selectOption('#method','dettato');
  await switchPage.selectOption('#parts','1');
  await switchPage.setInputFiles('#files',{name:'same-source.wav',mimeType:'audio/wav',buffer:chord()});
  await switchPage.locator('#original').getByText('same-source.wav',{exact:true}).waitFor({state:'visible'});
  await switchPage.locator('#tempo').fill('90');
  await switchPage.locator('#rebuild').click();
  await switchPage.locator('#status').filter({hasText:'音声を開いています'}).waitFor({state:'visible'});
  await switchPage.getByRole('button',{name:'標準AIに切り替える',exact:true}).click();
  assert(await switchPage.locator('#files').isDisabled());
  assert.equal(await switchPage.locator('#method').inputValue(),'dettato');
  assert.match(await switchPage.locator('#status').innerText(),/切り替えています/);
  assert.deepEqual(await switchPage.evaluate(()=>window.__dettatoTest.starts),[16000]);
  await switchPage.evaluate(()=>window.__dettatoTest.release());
  await switchPage.locator('#result').waitFor({state:'visible',timeout:30000});
  assert.equal(await switchPage.locator('#method').inputValue(),'ai');
  assert.equal(await switchPage.locator('#tempo').inputValue(),'90');
  assert.equal(await switchPage.locator('#voices textarea').count(),1);
  assert.match(await switchPage.locator('#voices textarea').first().inputValue(),/^T90/);
  const once=await switchPage.evaluate(()=>{const {starts,max,stops,transcribes}=window.__dettatoTest;return {starts,max,stops,transcribes,marker:sessionStorage.getItem('erinn:analysis')}});
  assert.deepEqual(once,{starts:[16000,22050],max:1,stops:1,transcribes:0,marker:null});
  await switchPage.selectOption('#method','dettato');
  await switchPage.evaluate(()=>{window.__dettatoTest.holdPrepare=true});
  await switchPage.locator('#rebuild').click();
  await switchPage.getByRole('button',{name:'精密採譜を中止',exact:true}).click();
  await switchPage.locator('#status').filter({hasText:'精密採譜を中止しました'}).waitFor({state:'visible'});
  assert(await switchPage.locator('#files').isEnabled());
  assert(await switchPage.locator('#switch-ai').isHidden());
  assert.equal(await switchPage.locator('#method').inputValue(),'dettato');
  assert.deepEqual(await switchPage.evaluate(()=>window.__dettatoTest.starts),[16000,22050]);
  console.log('PASS live dettato switch waits for old decode, ignores stale worker and keeps settings');
 }finally{await switchPage.close()}
 const rangePage=await context.newPage();
 try{
  await rangePage.goto(url);
  const extremes=Buffer.from('4d546864000000060000000100604d54726b0000001400901b6060801b00009066606080660000ff2f00','hex');
  await rangePage.setInputFiles('#files',{name:'range.mid',mimeType:'audio/midi',buffer:extremes});
  await rangePage.click('#rebuild');
  const exported=rangePage.getByLabel('メロディのMML',{exact:true});
  assert.deepEqual(parseMML(await exported.inputValue()).map(n=>n.pitch),[39,90]);
  assert.match(await rangePage.innerText('#fold-summary'),/2音/);
  assert(await rangePage.locator('#suppress-ghosts').isDisabled());
  await rangePage.getByText('詳しい演奏・採譜の設定',{exact:true}).click();
  await rangePage.uncheck('#fold-range');await rangePage.click('#rebuild');
  assert.deepEqual(parseMML(await exported.inputValue()).map(n=>n.pitch),[27,102]);
  assert(await rangePage.locator('#fold-summary').isHidden());
  await rangePage.check('#fold-range');
  await rangePage.selectOption('#all-instruments','バスドラム');await rangePage.click('#rebuild');
  assert.deepEqual(parseMML(await exported.inputValue()).map(n=>n.pitch),[27,102]);
  assert.match(await rangePage.innerText('#fold-summary'),/0音/);
 }finally{await rangePage.close()}
 const splitRestore=await context.newPage();
 try {
  const key='erinn-audio-lab:score:v1';
  const original='T120V12O4L4'+'CD'.repeat(1450);
  const harmony='T120V8O4L4'+'EF'.repeat(1450);
  const fixture={voices:Array.from({length:6},(_,index)=>({index,mml:[original,harmony][index]??'',...(index===1?{reference:harmony.replace('V8','V12')}:{})})),parts:3,bpm:120,instruments:['ピアノ','フルート','ピアノ','ピアノ','ピアノ','ピアノ'],volumes:[12,8,12,12,12,12]};
  await splitRestore.goto(url);
  await splitRestore.evaluate(({key,fixture})=>{
   localStorage.setItem(key,JSON.stringify(fixture));
   localStorage.setItem('erinn:auto','1');
  },{key,fixture});
  await splitRestore.reload();
  await splitRestore.locator('#restore').click();
  const select=splitRestore.locator('#score-page');
  const lead=splitRestore.getByLabel('メロディのMML',{exact:true});
  assert(await select.isHidden());
  assert.equal(await lead.inputValue(),original);
  await splitRestore.locator('#trim-score').click();
  await select.waitFor({state:'visible'});
  const labels=await select.locator('option').allTextContents();
  assert.equal(labels.length,2);
  assert((await lead.inputValue()).length<=2400);
  await select.selectOption('1');
  const second=await lead.inputValue();
  assert(second.length<=2400);
  await splitRestore.reload();
  await splitRestore.locator('#restore').click();
  await select.waitFor({state:'visible'});
  assert.deepEqual(await select.locator('option').allTextContents(),labels);
  assert.equal(await select.inputValue(),'0');
  await select.selectOption('1');
  assert.equal(await lead.inputValue(),second);
  const save=splitRestore.waitForEvent('download');
  await splitRestore.getByRole('button',{name:'MML保存',exact:true}).first().click();
  const download=await save;
  assert(download.suggestedFilename().endsWith('-part2.mml'));
  assert.equal(await readFile(await download.path(),'utf8'),second);
  const harmonyField=splitRestore.getByLabel('和音1のMML',{exact:true});
  const secondHarmony=await harmonyField.inputValue();
  await splitRestore.getByRole('button',{name:'和音1をメロディ欄と入れ替え',exact:true}).click();
  assert.equal(await lead.inputValue(),secondHarmony);
  assert.equal(await harmonyField.inputValue(),second);
  assert.equal(await splitRestore.getByLabel('メロディの試聴楽器',{exact:true}).inputValue(),'フルート');
  assert.equal(await splitRestore.getByLabel('メロディの音量',{exact:true}).inputValue(),'8');
  await splitRestore.getByRole('button',{name:'メロディ欄の入れ替えを戻す',exact:true}).click();
  assert.equal(await lead.inputValue(),second);
  assert.equal(await harmonyField.inputValue(),secondHarmony);
  const stored=await splitRestore.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.equal(stored.voices[0].mml,original);
  assert.equal(stored.split,true);
  await splitRestore.locator('#undo-score').click();
  await splitRestore.reload();
  await splitRestore.locator('#restore').click();
  assert(await select.isHidden());
  assert.equal(await lead.inputValue(),original);
  console.log('PASS split preference restores all pages and original, exact page download, and undo stays unsplit');
 } finally {await splitRestore.close()}
 const bandLong=await context.newPage();
 bandLong.on('pageerror',e=>errors.push(e.message));
 try{
  await bandLong.goto(url);
  const key='erinn-audio-lab:score:v1';
  const voices=['T120V12O6C1'+'&C1'.repeat(624),'T120V9O4'+'D'.repeat(2500),'T120V10O3G4','','',''].map((mml,index)=>({index,mml,reference:mml}));
  await bandLong.evaluate(({key,voices})=>{
   localStorage.setItem('erinn:auto','1');
   localStorage.setItem(key,JSON.stringify({voices,bpm:120,parts:3,split:true,instruments:Array(6).fill('ピアノ'),volumes:Array(6).fill(12)}));
  },{key,voices});
  await bandLong.reload();
  const select=bandLong.locator('#score-page');
  await bandLong.locator('#restore').click();await select.waitFor({state:'visible'});
  const fields=()=>bandLong.locator('#voices textarea').evaluateAll(xs=>xs.map(x=>x.value));
  const beforeFirst=await fields();
  await select.selectOption('1');const beforeSecond=await fields();
  await bandLong.locator('#pitch-band > summary').click();
  await bandLong.locator('#band-min').selectOption('62');await bandLong.locator('#band-max').selectOption('62');
  const check=bandLong.locator('#band-check'),apply=bandLong.locator('#band-apply');
  await check.click();assert.deepEqual(await fields(),beforeSecond);
  // Changing the page while the worker is pending must not overwrite it later.
  await bandLong.evaluate(()=>{
   const send=Worker.prototype.postMessage;let delay=true;
   Worker.prototype.postMessage=function(message){
    if(delay&&message.split){delay=false;setTimeout(()=>send.call(this,message),500);return;}
    return send.call(this,message);
   };
  });
  await apply.click();await select.selectOption('0');
  await bandLong.locator('#band-check:enabled').waitFor({state:'visible'});
  assert.deepEqual(await fields(),beforeFirst);
  await select.selectOption('1');await check.click();await apply.click();
  await bandLong.getByText('音域をメロディ欄へ移して2枚に分割しました。',{exact:true}).waitFor();
  assert.equal(await select.inputValue(),'0');const afterFirst=await fields();
  assert.ok(afterFirst.every(m=>m.length<=2400));
  await select.selectOption('1');const afterSecond=await fields();
  assert.ok(afterSecond.every(m=>m.length<=2400));
  const melody=[...parseMML(afterFirst[0]),...parseMML(afterSecond[0])];
  assert.equal(melody.length,2500);assert.ok(melody.every(n=>n.pitch===62));
  await bandLong.locator('#band-undo').click();
  assert.equal(await select.inputValue(),'1');assert.deepEqual(await fields(),beforeSecond);
  await check.click();await apply.click();
  await bandLong.getByText('音域をメロディ欄へ移して2枚に分割しました。',{exact:true}).waitFor();
  await bandLong.reload();await bandLong.locator('#restore').click();await select.waitFor({state:'visible'});
  assert.deepEqual(await fields(),afterFirst);
  await select.selectOption('1');assert.deepEqual(await fields(),afterSecond);
  assert(await bandLong.locator('#band-undo').isHidden());
  console.log('PASS long band preserves pages and saved MML and rejects stale split results');
 }finally{await bandLong.close()}
 const unavailable=await context.newPage();
 try{
  await unavailable.addInitScript(()=>{
   window.AudioContext=class{resume(){return Promise.reject(new Error('Failed to start the audio device'))}};
  });
  await unavailable.goto(url);
  const one=Buffer.from('4d546864000000060000000100604d54726b0000000c00903c6060803c0000ff2f00','hex');
  await unavailable.setInputFiles('#files',{name:'one.mid',mimeType:'audio/midi',buffer:one});
  await unavailable.click('#rebuild');
  await unavailable.locator('#result').waitFor({state:'visible'});
  await unavailable.click('#play');
  await unavailable.locator('#status').filter({hasText:'音声を開始できませんでした'}).waitFor({state:'visible'});
  assert.doesNotMatch(await unavailable.innerText('#status'),/Failed to start/);
 }finally{await unavailable.close()}
 assert.deepEqual(errors,[]);
}finally{
 server.kill();
 await browser?.close();
}

