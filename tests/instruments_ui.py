import functools, threading, math
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright
import mido
root=Path(__file__).resolve().parents[1]
fixture=root/'.qa-results'/'instrument-test.mid'
fixture.parent.mkdir(exist_ok=True)
mid=mido.MidiFile(); track=mido.MidiTrack(); mid.tracks.append(track)
track.append(mido.Message('note_on',note=69,velocity=100,time=0));track.append(mido.Message('note_off',note=69,velocity=0,time=mid.ticks_per_beat*12));mid.save(fixture)
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
 page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 page.add_init_script('''const ac=window.AudioContext; window.AudioContext=class extends ac {constructor(...a){super(...a);window.analyser=this.createAnalyser();window.analyser.fftSize=4096;window.analyser.connect(this.destination)} };const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(target,...rest){if(target instanceof AudioDestinationNode && this!==window.analyser)return connect.call(this,window.analyser,...rest);return connect.call(this,target,...rest)}''')
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:'+str(server.server_port));page.locator('#files').set_input_files(str(fixture))
 page.locator('#result').wait_for(state='visible',timeout=20000)
 inputs=page.locator('#voices select[data-voice-key]');assert inputs.count()==3
 inputs.nth(0).select_option(label='バイオリン');page.locator('#play').click()
 page.wait_for_timeout(500)
 def spectrum(): return page.evaluate('''() => { const a=window.analyser, bins=new Float32Array(a.frequencyBinCount); a.getFloatFrequencyData(bins); const bin=Math.round(440*a.fftSize/a.context.sampleRate);return [bins[bin],bins[bin*2],bins[bin*3]] }''')
 violin=spectrum();inputs.nth(0).select_option(label='フルート');page.wait_for_timeout(500);flute=spectrum()
 assert violin[0]>-80 and flute[0]>-80,(violin,flute)
 assert (violin[1]-violin[0])-(flute[1]-flute[0])>5,(violin,flute)
 assert inputs.nth(1).input_value()=='リュート'
 page.locator('summary').click();page.locator('#players select').first.select_option(label='ピアノ')
 assert [inputs.nth(i).input_value() for i in range(3)]==['ピアノ']*3
 page.locator('#stop').click();assert not errors,errors
 print('PASS live audible waveform differences',violin,flute,'and player selection sync',flush=True)
 browser.close()
server.shutdown()
