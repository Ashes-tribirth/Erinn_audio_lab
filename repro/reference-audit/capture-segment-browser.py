"""Private same-interval BasicPitch raw evaluation (no score or training)."""
import argparse,functools,threading,pathlib,json,time,subprocess, tempfile
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--app',required=True,type=pathlib.Path);p.add_argument('--source',required=True,type=pathlib.Path);p.add_argument('--from-sec',required=True,type=float);p.add_argument('--to-sec',required=True,type=float);p.add_argument('--out',required=True,type=pathlib.Path);p.add_argument('--chromium',required=True);a=p.parse_args()
with tempfile.TemporaryDirectory() as d:
 clip=pathlib.Path(d)/'clip.wav'
 subprocess.run(['ffmpeg','-v','error','-ss',str(a.from_sec),'-i',str(a.source),'-t',str(a.to_sec-a.from_sec),'-ac','1','-ar','22050','-c:a','pcm_s16le',str(clip)],check=True)
 class Quiet(SimpleHTTPRequestHandler):
  def log_message(self,*args):pass
  def do_GET(self):
   if self.path=='/audio-input-source.js':
    p=a.app/'audio-input.js';self.send_response(200);self.send_header('Content-type','text/javascript');self.end_headers();self.wfile.write(p.read_bytes());return
   if self.path=='/authorized-local-audio':
    self.send_response(200);self.send_header('Content-type','audio/wav');self.end_headers();self.wfile.write(clip.read_bytes());return
   super().do_GET()
 srv=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.app/'dist'));threading.Thread(target=srv.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{srv.server_port}/';t=time.monotonic()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
  page=b.new_page();page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url.startswith('blob:') else r.abort());page.goto(url)
  page.wait_for_function('typeof window.analyzeSamples==="function"')
  raw=page.evaluate("""async ()=>{const data=await(await fetch('/authorized-local-audio')).arrayBuffer();const {decodeMono}=await import('/audio-input-source.js');const samples=await decodeMono(data,22050,'source.wav');return await window.analyzeSamples(samples,.30,()=>{},'ai')}""")
  b.close()
 a.out.write_text(json.dumps({'events':raw}))
 print(json.dumps({'raw_count':len(raw),'time':round(time.monotonic()-t,2),'coordinate':'clip_local_seconds','from':a.from_sec,'to':a.to_sec,'sensitivity':30,'sample_rate':22050}))
 srv.shutdown()
