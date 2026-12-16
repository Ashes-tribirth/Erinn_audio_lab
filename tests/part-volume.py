import functools,threading,re
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import mido
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];path=root/'.qa-results'/'volume-test.mid';path.parent.mkdir(exist_ok=True)
m=mido.MidiFile();t=mido.MidiTrack();m.tracks.append(t)
for n in [48,60,72]:t.append(mido.Message('note_on',note=n,velocity=100,time=0))
for i,n in enumerate([48,60,72]):t.append(mido.Message('note_off',note=n,velocity=0,time=1920 if i==0 else 0))
m.save(path)
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 p.add_init_script('''const Base=window.AudioContext;window.AudioContext=class extends Base{constructor(...a){super(...a);window.probe=this.createAnalyser();window.probe.fftSize=2048;window.probe.connect(this.destination)}};const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(target,...a){if(target instanceof AudioDestinationNode&&this!==window.probe)return connect.call(this,window.probe,...a);return connect.call(this,target,...a)};window.played=[];const original=MessagePort.prototype.postMessage;MessagePort.prototype.postMessage=function(msg,...a){let m=msg?.data?.messageData;if(msg?.type==='midiMessage'&&m?.[0]>=144&&m?.[0]<160&&m?.[2]>0)window.played.push(Array.from(m));return original.call(this,msg,...a)}''')
 p.goto('http://127.0.0.1:'+str(s.server_port));p.locator('#files').set_input_files(str(path));p.locator('#result').wait_for(state='visible');box=p.locator('#voices .voice').first
 vol=box.get_by_role('slider',name='メロディの音量');assert vol.input_value()=='12';vol.fill('0');assert re.match(r'^T\d+V0',box.locator('textarea').input_value())
 box.get_by_role('button',name='試聴',exact=True).click();assert '音量が0' in p.locator('#status').inner_text()
 p.locator('#play').click();p.wait_for_function('window.played.length>=2',timeout=30000);p.wait_for_timeout(300);assert len(p.evaluate('window.played'))==2,p.evaluate('window.played');p.locator('#stop').click()
 vol.fill('12');box.get_by_role('button',name='試聴',exact=True).click();p.wait_for_function("document.getElementById('status').textContent==='試聴中'",timeout=30000);p.wait_for_timeout(450);vol.fill('0');box.get_by_role('button',name='試聴',exact=True).click();p.wait_for_timeout(200)
 rms=p.evaluate('''()=>{const a=window.probe,d=new Float32Array(a.fftSize);a.getFloatTimeDomainData(d);return Math.sqrt(d.reduce((n,x)=>n+x*x,0)/d.length)}''');assert rms<.00005,'muted preview did not stop the previous playback'
 vol.fill('9');assert re.match(r'^T\d+V9',box.locator('textarea').input_value());assert ' / 2400文字' in box.locator('strong').inner_text()
 with p.expect_download() as d:box.get_by_role('button',name='MML保存').click()
 assert d.value.path().read_text()==box.locator('textarea').input_value()
 p.locator('summary').click();p.locator('#rebuild').click();assert p.get_by_role('slider',name='メロディの音量').input_value()=='9';assert re.match(r'^T\d+V9',p.locator('textarea').first.input_value())
 print('PASS per-part MML volume, mute, all-parts playback, download and rebuild',flush=True);b.close()
s.shutdown()
