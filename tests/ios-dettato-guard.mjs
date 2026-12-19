import { chromium, devices } from 'playwright-core';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const server=spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory','dist']);
let browser;
const draftKey='erinn-audio-lab:score:v1';
const draft={voices:Array.from({length:6},(_,index)=>({index,mml:index===0?'T120V12O4C':''})),parts:3,bpm:120,instruments:Array(6).fill('ピアノ'),volumes:Array(6).fill(12)};
function chord(){
 const hz=22050,samples=hz*2,b=Buffer.alloc(44+2*samples);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
 b.writeUInt32LE(hz,24);b.writeUInt32LE(hz*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
 b.write('data',36);b.writeUInt32LE(2*samples,40);
 for(let i=0;i<samples;i++)b.writeInt16LE(Math.round(11000*Math.sin(2*Math.PI*i*440/hz)),44+i*2);
 return b;
}
try{
 const [line]=await once(server.stdout,'data'),port=String(line).match(/port (\d+)/)[1];
 const url='http://127.0.0.1:'+port;
 browser=await chromium.launch(process.env.ERINN_CHROME_BINARY?
  {executablePath:process.env.ERINN_CHROME_BINARY,args:['--no-sandbox','--disable-dev-shm-usage']}:{channel:'chrome'});
 const page=await browser.newPage(devices['iPhone 13']);
 const dettatoRequests=[], errors=[];let navigations=0;
 page.on('request',r=>{if(r.url().includes('/dettato/'))dettatoRequests.push(r.url());});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('framenavigated',f=>{if(f===page.mainFrame())navigations++;});
 await page.goto(url);
 await page.locator('#dettato-device-notice').waitFor({state:'visible'});
 assert(await page.locator('#method option[value=dettato]').evaluate(el=>el.disabled));
 assert.equal(await page.locator('#method').inputValue(),'ai');
 await page.evaluate(({draftKey,draft})=>{
  localStorage.setItem(draftKey,JSON.stringify(draft));
  sessionStorage.setItem('erinn:analysis','dettato');
  sessionStorage.setItem('erinn:dettato-phase','predict:0/2');
 },{draftKey,draft});
 await page.reload();
 await page.locator('#status').filter({hasText:'AI推論（完了 0/2 区間）'}).waitFor();
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),draftKey),JSON.stringify(draft));
 await page.locator('#restore').click();
 assert.equal(await page.locator('#voices textarea').first().inputValue(),draft.voices[0].mml);
 const afterReload=navigations;
 await page.setInputFiles('#files',{name:'a.wav',mimeType:'audio/wav',buffer:chord()});
 await page.locator('#original').getByText('a.wav',{exact:true}).waitFor();
 assert(await page.locator('#result').isHidden());
 // Force an unsupported DOM value: the entry-point guard must still prevent
 // the model from starting, keep the source, and require a fresh user click.
 await page.locator('#method').evaluate(el=>{el.value='dettato'});
 await page.locator('#rebuild').click();
 await page.locator('#status').filter({hasText:'選んだ音源はそのまま'}).waitFor();
 assert.equal(await page.locator('#source-selection').innerText(),'a.wav');
 assert.equal(await page.locator('#method').inputValue(),'ai');
 assert(await page.locator('#result').isHidden());
 await page.locator('#rebuild').click();
 await page.locator('#voices textarea').first().waitFor({timeout:70000});
 assert.match(await page.locator('#voices textarea').first().inputValue(),/^T\d+/);
 assert.equal(navigations,afterReload);
 assert.deepEqual(dettatoRequests,[]);
 assert.deepEqual(errors,[]);
 await page.close();

 const ipad=await browser.newPage({userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.6 Safari/605.1.15'});
 await ipad.addInitScript(()=>{Object.defineProperty(navigator,'platform',{value:'MacIntel'});Object.defineProperty(navigator,'maxTouchPoints',{value:5});});
 await ipad.goto(url);await ipad.locator('#dettato-device-notice').waitFor({state:'visible'});
 assert(await ipad.locator('#method option[value=dettato]').evaluate(el=>el.disabled));
 await ipad.close();

 const desktop=await browser.newPage();
 await desktop.goto(url);
 await desktop.getByText('詳しい演奏・採譜の設定',{exact:true}).click();
 await desktop.selectOption('#method','dettato');
 assert.equal(await desktop.locator('#method').inputValue(),'dettato');
 assert(await desktop.locator('#dettato-device-notice').isHidden());
 await desktop.close();
 console.log('PASS iPhone/iPadOS dettato guard, original file and saved draft retained, Standard conversion, no navigation or dettato downloads; desktop opt-in unchanged');
}finally{await browser?.close();server.kill();}
