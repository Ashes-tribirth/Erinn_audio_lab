import functools, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0), functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'])
 page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 page.add_init_script("window.waveChanges=0; const orig=OscillatorNode.prototype.setPeriodicWave; OscillatorNode.prototype.setPeriodicWave=function(w){window.waveChanges++;return orig.call(this,w)}")
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:'+str(server.server_port))
 page.locator('#demo').click()
 page.locator('#result').wait_for(state='visible',timeout=120000)
 inputs=page.locator('#voices select[data-voice-key]')
 assert inputs.count()==3
 assert inputs.nth(0).input_value()=='リュート'
 inputs.nth(1).select_option(label='ピアノ')
 assert inputs.nth(0).input_value()=='リュート'
 page.locator('#play').click()
 page.wait_for_function('window.waveChanges > 0')
 before=page.evaluate('window.waveChanges')
 inputs.nth(0).select_option(label='フルート')
 page.wait_for_function('(n) => window.waveChanges > n',arg=before)
 assert inputs.nth(1).input_value()=='ピアノ'
 assert page.locator('textarea').count()==3
 page.locator('#stop').click()
 assert not errors,errors
 print('PASS: mobile layout, separate voice instruments, change active sound during playback, per-voice selection preserved')
 browser.close()
server.shutdown()
