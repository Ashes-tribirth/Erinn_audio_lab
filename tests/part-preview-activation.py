import functools,threading
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright
import mido
root=Path(__file__).resolve().parents[1];path=root/'.qa-results'/'preview-part.mid';path.parent.mkdir(exist_ok=True)
m=mido.MidiFile();t=mido.MidiTrack();m.tracks.append(t);t.append(mido.Message('note_on',note=69,velocity=100,time=0));t.append(mido.Message('note_off',note=69,velocity=0,time=3840));m.save(path)
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 p.add_init_script('''Object.defineProperty(navigator,'audioSession',{value:{type:'auto'},configurable:true});let insideClick=false;let proto=HTMLElement.prototype;while(proto&&!Object.getOwnPropertyDescriptor(proto,'onclick'))proto=Object.getPrototypeOf(proto);const descriptor=Object.getOwnPropertyDescriptor(proto,'onclick');Object.defineProperty(HTMLElement.prototype,'onclick',{configurable:true,get(){return descriptor.get.call(this)},set(fn){descriptor.set.call(this,function(...args){insideClick=true;try{return fn.apply(this,args)}finally{insideClick=false}})}});const Base=window.AudioContext;window.AudioContext=class extends Base{constructor(...args){if(!insideClick)throw Error('音声開始がタップ中に呼ばれていません');super(...args);window.probe=this.createAnalyser();window.probe.fftSize=2048;window.probe.connect(this.destination)}};const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(target,...args){if(target instanceof AudioDestinationNode&&this!==window.probe)return connect.call(this,window.probe,...args);return connect.call(this,target,...args)}''')
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.goto('http://127.0.0.1:'+str(s.server_port));p.locator('#files').set_input_files(str(path));p.locator('#result').wait_for(state='visible')
 p.locator('#voices .voice').first.get_by_role('button',name='試聴',exact=True).click();p.wait_for_function("document.getElementById('status').textContent==='試聴中'",timeout=30000);p.wait_for_timeout(900)
 assert p.evaluate('navigator.audioSession.type')=='playback'
 rms=p.evaluate('''()=>{const a=window.probe,d=new Float32Array(a.fftSize);a.getFloatTimeDomainData(d);return Math.sqrt(d.reduce((n,x)=>n+x*x,0)/d.length)}''');assert rms>.00005,rms
 p.locator('#stop').click();p.locator('#voices .voice').last.get_by_role('button',name='試聴',exact=True).click();assert '音符がありません' in p.locator('#preview-status').inner_text();assert not errors,errors
 print('PASS per-part button starts audio within click and produces sound; empty voice warns; RMS',rms,flush=True);b.close()
s.shutdown()
