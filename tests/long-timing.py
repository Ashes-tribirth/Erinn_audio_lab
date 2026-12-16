import functools,json,threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from benchmark import evaluate
root=Path(__file__).resolve().parents[1]; fixture=root/'.qa-results/official-fixtures'; ref=json.loads((fixture/'long.json').read_text())
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']);p=b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
 p.route('**/__fixtures/*',lambda route:route.fulfill(path=fixture/route.request.url.split('/')[-1]));p.goto('http://127.0.0.1:'+str(s.server_port))
 pred=p.evaluate('''async ()=>{const bytes=await(await fetch('./__fixtures/long.wav')).arrayBuffer();const ctx=new OfflineAudioContext(1,1,22050);const audio=await ctx.decodeAudioData(bytes);return await window.analyzeSamples(audio.getChannelData(0),.5,()=>{},'ai')}''')
 rows=[]
 for a,z in [(0,60),(60,120),(120,185)]:
  row={'from':a,'to':z,**evaluate([n for n in ref if a<=n['start']<z],[n for n in pred if a<=n['start']<z])};rows.append(row);print(row,flush=True)
 (root/'.qa-results/long-segments.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2));b.close()
s.shutdown()
