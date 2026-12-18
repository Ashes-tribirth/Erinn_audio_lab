import functools,threading
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];audio=root/'qa-fixtures'/'ensemble.mp3'
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox']);p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);p.goto('http://127.0.0.1:'+str(s.server_port))
 for i in range(2):
  p.locator('#files').set_input_files(str(audio));p.locator('#rebuild').click();p.locator('#result').wait_for(state='visible',timeout=90000)
  assert p.locator('#files').input_value()=='';assert p.locator('textarea').first.input_value()
  print('PASS selection',i+1,'same MP3 converted',flush=True)
 assert 'ensemble.mp3' in p.locator('#original').inner_text()
 for i in range(2):
  p.locator('#files').set_input_files({'name':'bad.wav','mimeType':'audio/wav','buffer':b'bad'})
  p.locator('#rebuild').click();p.locator('#status',has_text='再生できません').wait_for()
  assert p.locator('#files').input_value()==''
 print('PASS failed file can be selected again with a clear error',flush=True)
 p.evaluate("()=>{File.prototype.arrayBuffer=function(){return Promise.reject(Error('Load failed'))}}")
 p.locator('#files').set_input_files(str(audio));p.locator('#rebuild').click();p.locator('#status',has_text='読み込めません').wait_for();assert p.locator('#files').is_enabled()
 print('PASS failed file read explains the issue and enables retry',flush=True);b.close()
s.shutdown()
