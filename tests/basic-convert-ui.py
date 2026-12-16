import functools,threading,tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];fixtures=root/'qa-fixtures'
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.goto('http://127.0.0.1:'+str(s.server_port))
 for f in ['single.wav','ensemble.mp3']:
  p.locator('#files').set_input_files(str(fixtures/f));p.locator('#result').wait_for(state='visible',timeout=90000);assert p.locator('textarea').first.input_value();assert p.locator('#original audio').count()==1;assert f in p.locator('#original').inner_text();print('PASS audio input',f,flush=True)
 with p.expect_download() as d:p.locator('#mid').click()
 midi=Path(tmp)/'score.mid';d.value.save_as(midi);assert midi.read_bytes()[:4]==b'MThd'
 p.locator('#files').set_input_files(str(midi));p.locator('#result').wait_for(state='visible',timeout=30000);assert p.locator('textarea').first.input_value();print('PASS MIDI export and import',flush=True)
 p.locator('summary').click();p.locator('#parts').select_option('6');p.locator('#rebuild').click();assert p.locator('#voices .voice').count()==6;p.set_viewport_size({'width':320,'height':720});assert p.evaluate('document.documentElement.scrollWidth<=innerWidth');print('PASS six parts and narrow-screen layout',flush=True)
 p.locator('#files').set_input_files([str(fixtures/'stem-melody.wav'),str(fixtures/'stem-bass.wav')]);p.locator('#result').wait_for(state='visible',timeout=90000);assert p.locator('#original audio').count()==2;assert p.locator('textarea').first.input_value();print('PASS multiple stems',flush=True)
 p.locator('#files').set_input_files({'name':'bad.wav','mimeType':'audio/wav','buffer':b'bad'});p.wait_for_function("document.getElementById('status').textContent.includes('再生できません')");assert p.locator('#files').is_enabled();assert not errors,errors;print('PASS bad input and retry',flush=True);b.close()
s.shutdown()
