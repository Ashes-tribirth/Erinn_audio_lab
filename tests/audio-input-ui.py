import functools,threading
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto('http://127.0.0.1:'+str(s.server_port));assert p.locator('#sense').input_value()=='30'
 for f in [root/'.qa-results/official-fixtures/little_star.wav',root/'qa-fixtures/ensemble.mp3']:
  p.locator('#files').set_input_files(str(f));p.locator('#result').wait_for(state='visible',timeout=90000)
  assert p.locator('textarea').first.input_value();assert p.locator('#voices .voice').count()==6
  print('PASS',f.name,p.locator('#summary').inner_text(),flush=True)
 assert not errors,errors;b.close()
s.shutdown()
