import functools,threading,time
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright
import mido
root=Path(__file__).resolve().parents[1];path=root/'.qa-results'/'soundfont-test.mid';path.parent.mkdir(exist_ok=True)
m=mido.MidiFile();t=mido.MidiTrack();m.tracks.append(t);t.append(mido.Message('note_on',note=69,velocity=100,time=0));t.append(mido.Message('note_off',note=69,velocity=0,time=5760));m.save(path)
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 page.add_init_script('''const ac=window.AudioContext;window.AudioContext=class extends ac{constructor(...a){super(...a);window.analyser=this.createAnalyser();window.analyser.fftSize=2048;window.analyser.connect(this.destination)}};const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(target,...rest){if(target instanceof AudioDestinationNode && this!==window.analyser)return connect.call(this,window.analyser,...rest);return connect.call(this,target,...rest)}''')
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto('http://127.0.0.1:'+str(server.server_port));page.locator('#files').set_input_files(str(path));page.locator('#result').wait_for(state='visible')
 selector=page.locator('#voices select').first;selector.select_option(label='バイオリン');page.locator('#play').click();page.wait_for_function("document.getElementById('status').textContent==='試聴中'",timeout=30000);page.wait_for_timeout(900)
 def record():return page.evaluate('''() => {const a=window.analyser, d=new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return [...d]}''')
 violin=record();selector.select_option(label='フルート');page.wait_for_timeout(600);flute=record()
 def rms(x):return (sum(v*v for v in x)/len(x))**.5
 assert rms(violin)>.00005 and rms(flute)>.00005,(rms(violin),rms(flute))
 assert sum(abs(a-b) for a,b in zip(violin,flute))/len(flute)>.00005
 page.locator('#stop').click();page.wait_for_timeout(200);assert rms(record())<rms(flute)
 assert not errors,errors
 print('PASS real SoundFont playback, live switch, stop; RMS violin',round(rms(violin),5),'flute',round(rms(flute),5),flush=True)
 browser.close()
server.shutdown()
