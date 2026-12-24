"""Capture raw standard-AI events from authorized local audio using app's detector.
No publication, network except local loopback, generation or new notes.
"""
import functools,threading,pathlib,json,hashlib,time,subprocess,sys
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parent.parent
app=root/'preview-regression'/'main'
audio=next((root/'lead-phrase').glob('*.mp3'))
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path=='/audio-input-source.js':
   p=app/'audio-input.js'; self.send_response(200);self.send_header('Content-type','text/javascript');self.end_headers();self.wfile.write(p.read_bytes());return
  if self.path=='/authorized-local-audio':
   self.send_response(200);self.send_header('Content-type','audio/mpeg');self.end_headers();self.wfile.write(audio.read_bytes());return
  super().do_GET()
srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=app/'dist'))
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_port}/'
# Reviewed locally cached Chromium only; no download.
chromium=(root/'preview-regression'/'browser-npm'/'node_modules'/'@sparticuz'/'chromium'/'build'/'esm'/'index.js')
if not chromium.exists():
 chromium=next((root/'preview-regression'/'browser-npm'/'node_modules'/'@sparticuz'/'chromium'/'build').rglob('index.js'))
script=f"import chromium from {json.dumps(chromium.as_uri())}; console.log(await chromium.executablePath());"
path=subprocess.check_output(['node','--input-type=module','-e',script],text=True).strip().splitlines()[-1]
t=time.monotonic()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=path,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 page=b.new_page()
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url.startswith('blob:') else r.abort())
 page.goto(url)
 page.wait_for_function('typeof window.analyzeSamples==="function"')
 page.locator('#files').set_input_files(str(audio))
 page.locator('#original audio').wait_for(state='attached',timeout=30000)
 sense=page.locator('#sense').input_value()
 raw=page.evaluate("""async (sense)=>{
 const data=await (await fetch('/authorized-local-audio')).arrayBuffer();
 const {decodeMono}=await import('/audio-input-source.js');
 const samples=await decodeMono(data,22050,'source.mp3');
 const notes=await window.analyzeSamples(samples,Number(sense)/100,()=>{},'ai');
 return notes;
 }""",sense)
 b.close()
# Persist private ledger only within authorized workspace.
out=root/'accompaniment-raw'/'raw-private.json'
out.write_text(json.dumps({'schema':'erinn-detection-capture/v1','stage':'raw_detector','audio_sha256':hashlib.sha256(audio.read_bytes()).hexdigest(),'detector':'local standard AI bundled app','sensitivity':sense,'events':[dict(n,track='mix',role='unknown') for n in raw]}))
print(json.dumps({'count':len(raw),'sensitivity':sense,'elapsed_s':round(time.monotonic()-t,1),'roles_known':0,'stage':'raw detector'},ensure_ascii=False))
srv.shutdown()
