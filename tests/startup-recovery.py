import functools,threading,time
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
 mode='slow'
 def do_GET(self):
  if self.path.startswith('/app.js'):
   if self.mode=='slow':time.sleep(4)
   else:self.send_error(503,'script unavailable');return
  super().do_GET()
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox']);p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 p.goto('http://127.0.0.1:'+str(s.server_port),wait_until='commit');p.locator('#files').wait_for(state='attached');p.locator('#files').set_input_files(str(root/'qa-fixtures'/'ensemble.mp3'))
 assert '受け付けました' in p.locator('#status').inner_text();p.get_by_text('ensemble.mp3',exact=True).wait_for();assert p.locator('#result').is_hidden();p.locator('#rebuild').click();p.locator('#result').wait_for(state='visible',timeout=90000);assert p.locator('textarea').first.input_value();print('PASS file selected during slow startup waits for explicit conversion after app loads',flush=True)
 p.close();Handler.mode='fail';p=b.new_page();p.goto('http://127.0.0.1:'+str(s.server_port),wait_until='load');assert '読み込めませんでした' in p.locator('#status').inner_text();assert p.locator('#retry-app').is_visible();print('PASS failed application load displays retry instead of doing nothing',flush=True)
 b.close()
s.shutdown()
