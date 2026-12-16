import functools,threading
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import mido
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];path=root/'.qa-results'/'stop-queued.mid';path.parent.mkdir(exist_ok=True)
m=mido.MidiFile();t=mido.MidiTrack();m.tracks.append(t);t.append(mido.Message('note_on',note=69,velocity=100,time=240));t.append(mido.Message('note_off',note=69,velocity=0,time=3840));m.save(path)
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 p.add_init_script('''const Base=window.AudioContext;window.AudioContext=class extends Base{constructor(...a){super(...a);window.probe=this.createAnalyser();window.probe.fftSize=2048;window.probe.connect(this.destination)}};const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(target,...a){if(target instanceof AudioDestinationNode&&this!==window.probe)return connect.call(this,window.probe,...a);return connect.call(this,target,...a)};window.scheduled=[];const original=MessagePort.prototype.postMessage;MessagePort.prototype.postMessage=function(msg,...args){if(msg?.type==='midiMessage' && msg.data?.messageData?.[0]>=144 && msg.data?.messageData?.[0]<160 && msg.data?.messageData?.[2]>0)window.scheduled.push(msg.data.options.time);return original.call(this,msg,...args)}''')
 p.goto('http://127.0.0.1:'+str(s.server_port));p.locator('#files').set_input_files(str(path));p.locator('#result').wait_for(state='visible');p.locator('#play').click();p.wait_for_function('window.scheduled.length>0',timeout=30000);p.locator('#stop').click();p.wait_for_timeout(700)
 rms=p.evaluate('''()=>{const a=window.probe,d=new Float32Array(a.fftSize);a.getFloatTimeDomainData(d);return Math.sqrt(d.reduce((n,x)=>n+x*x,0)/d.length)}''');print('after stop rms',rms,flush=True);assert rms<.00005,'scheduled notes play after stop'
 p.locator('#play').click();p.wait_for_function("document.getElementById('status').textContent==='試聴中'",timeout=30000);p.wait_for_timeout(800)
 rms=p.evaluate('''()=>{const a=window.probe,d=new Float32Array(a.fftSize);a.getFloatTimeDomainData(d);return Math.sqrt(d.reduce((n,x)=>n+x*x,0)/d.length)}''');assert rms>.00005,'playback did not resume after stop';print('PASS queued notes silenced and playback resumes after stopping',flush=True);b.close()
s.shutdown()
