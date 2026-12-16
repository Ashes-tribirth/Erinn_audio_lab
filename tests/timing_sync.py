import functools, threading
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import mido
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
path=root/'.qa-results'/'timing.mid'; path.parent.mkdir(exist_ok=True)
m=mido.MidiFile(); t=mido.MidiTrack(); m.tracks.append(t)
# 120 BPM: three voices at 1 s, again at 5 s.
for i,p in enumerate([48,60,72]): t.append(mido.Message('note_on',note=p,velocity=100,time=960 if i==0 else 0))
for i,p in enumerate([48,60,72]): t.append(mido.Message('note_off',note=p,velocity=0,time=480 if i==0 else 0))
for i,p in enumerate([50,62,74]): t.append(mido.Message('note_on',note=p,velocity=100,time=3360 if i==0 else 0))
for i,p in enumerate([50,62,74]): t.append(mido.Message('note_off',note=p,velocity=0,time=480 if i==0 else 0))
m.save(path)
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist')); threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']); page=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 page.add_init_script('''window.scheduled=[];const original=MessagePort.prototype.postMessage;MessagePort.prototype.postMessage=function(msg,...args){if(msg?.type==='midiMessage' && msg.data?.options?.time != null)window.scheduled.push({data:Array.from(msg.data.messageData),time:msg.data.options.time});return original.call(this,msg,...args)}''')
 page.goto('http://127.0.0.1:'+str(s.server_port)); page.locator('#files').set_input_files(str(path)); page.locator('#result').wait_for(state='visible'); page.locator('#play').click()
 page.wait_for_function("document.getElementById('status').textContent==='試聴中'",timeout=20000)
 # A 200ms main-thread stall overlaps the first scheduled onset.
 page.evaluate("setTimeout(()=>{const begin=performance.now();while(performance.now()-begin<200){}},1100)")
 page.wait_for_function("document.getElementById('status').textContent==='試聴が終わりました。'",timeout=20000)
 ons=[e for e in page.evaluate('window.scheduled') if e['data'][0]&240==144 and e['data'][2]>0]
 assert len(ons)==6,ons
 for group in (ons[:3],ons[3:]): assert max(e['time'] for e in group)-min(e['time'] for e in group)<.001,group
 gap=ons[3]['time']-ons[0]['time']; assert abs(gap-4)<.001,gap
 print('PASS scheduled simultaneous voices and 4-second gap:',gap,flush=True)
 page.evaluate('window.scheduled=[]'); page.locator('#play').click(); page.wait_for_function("document.getElementById('status').textContent==='試聴中'")
 page.evaluate("setTimeout(()=>{const begin=performance.now();while(performance.now()-begin<1600){}},200)")
 page.wait_for_function("document.getElementById('status').textContent.includes('処理が追いつかず')",timeout=10000)
 print('PASS missed deadline stops and warns instead of stretching timeline',flush=True)
 b.close()
s.shutdown()
