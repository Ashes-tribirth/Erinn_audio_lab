import functools,threading
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright
import mido
root=Path(__file__).resolve().parents[1];path=root/'.qa-results'/'fallback-test.mid';path.parent.mkdir(exist_ok=True)
m=mido.MidiFile();t=mido.MidiTrack();m.tracks.append(t)
for pitch in [48,60,72]:t.append(mido.Message('note_on',note=pitch,velocity=100,time=0))
for i,pitch in enumerate([48,60,72]):t.append(mido.Message('note_off',note=pitch,velocity=0,time=3840 if i==0 else 0))
m.save(path)
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);
 for broken in ['processor.js','TimGM6mb.sf2']:
  p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  p.add_init_script('window.failProcessor='+('true' if broken=='processor.js' else 'false'))
  p.add_init_script('''const Base=window.AudioContext;window.AudioContext=class extends Base{constructor(...a){super(...a);if(window.failProcessor)Object.defineProperty(this.audioWorklet,'addModule',{value:()=>Promise.reject(Error('Load failed'))});window.probe=this.createAnalyser();window.probe.fftSize=2048;window.probe.connect(this.destination)}};const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(target,...a){if(target instanceof AudioDestinationNode&&this!==window.probe)return connect.call(this,window.probe,...a);return connect.call(this,target,...a)}''')
  p.route('**/soundfont/'+broken,lambda route:route.abort());p.goto('http://127.0.0.1:'+str(s.server_port));p.locator('#files').set_input_files(str(path));p.locator('#result').wait_for(state='visible')
  for button in [p.locator('#voices .voice').first.get_by_role('button',name='試聴',exact=True),p.locator('#play')]:
   button.click();p.wait_for_function("document.getElementById('status').textContent.includes('軽量音源')",timeout=30000);p.wait_for_timeout(700)
   rms=p.evaluate('''()=>{const a=window.probe,d=new Float32Array(a.fftSize);a.getFloatTimeDomainData(d);return Math.sqrt(d.reduce((n,x)=>n+x*x,0)/d.length)}''');assert rms>.00005,(broken,rms,p.locator('#status').inner_text());p.locator('#stop').click();p.wait_for_timeout(250)
   after=p.evaluate('''()=>{const a=window.probe,d=new Float32Array(a.fftSize);a.getFloatTimeDomainData(d);return Math.sqrt(d.reduce((n,x)=>n+x*x,0)/d.length)}''');assert after<.00005,(broken,'did not stop',after)
  print('PASS fallback for',broken,'individual and whole preview audible',flush=True);p.close()
 b.close()
s.shutdown()
