import functools,threading,time
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import mido
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];path=root/'.qa-results'/'timing.mid';m=mido.MidiFile();t=mido.MidiTrack();m.tracks.append(t)
for p in [48,60,72]:t.append(mido.Message('note_on',note=p,velocity=100,time=0))
for i,p in enumerate([48,60,72]):t.append(mido.Message('note_off',note=p,velocity=0,time=480 if i==0 else 0))
for p in [50,62,74]:t.append(mido.Message('note_on',note=p,velocity=100,time=0))
for i,p in enumerate([50,62,74]):t.append(mido.Message('note_off',note=p,velocity=0,time=480 if i==0 else 0))
m.save(path)
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);page=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 page.add_init_script('''window.scheduled=[];const original=MessagePort.prototype.postMessage;MessagePort.prototype.postMessage=function(msg,...args){if(msg?.type==='midiMessage')window.scheduled.push({data:Array.from(msg.data.messageData),time:msg.data.options.time});return original.call(this,msg,...args)}''')
 page.goto('http://127.0.0.1:'+str(s.server_port));page.locator('#files').set_input_files(str(path));page.locator('#result').wait_for(state='visible');print('MML',page.locator('textarea').all_input_values() if hasattr(page.locator('textarea'),'all_input_values') else [page.locator('textarea').nth(i).input_value() for i in range(3)],flush=True);page.locator('#play').click();page.wait_for_function("document.getElementById('status').textContent==='試聴中'",timeout=20000);page.evaluate("setTimeout(()=>{const begin=performance.now();while(performance.now()-begin<700){}},250)");page.wait_for_function("document.getElementById('status').textContent==='試聴が終わりました。'",timeout=20000)
 arr=page.evaluate('window.scheduled');print('SCHEDULE',arr,flush=True)
 ons=[e for e in arr if e['data'][0]&240==144 and e['data'][2]>0];print('onsets',ons,flush=True)
 for group in (ons[:3],ons[3:6]):
  assert len(group)==3
  delta=(max(e['time'] for e in group)-min(e['time'] for e in group))*1000;print('range ms',round(delta,3),flush=True);assert delta<1
 b.close()
s.shutdown()
