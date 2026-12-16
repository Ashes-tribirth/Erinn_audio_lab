import functools,json,threading,time
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from benchmark import evaluate
root=Path(__file__).resolve().parents[1]; fixture=root/'.qa-results/official-fixtures'
s=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=s.serve_forever,daemon=True).start()
results=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']);p=b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
 p.route('**/__fixtures/*',lambda route:route.fulfill(path=fixture/route.request.url.split('/')[-1]));p.goto('http://127.0.0.1:'+str(s.server_port)); official=b.new_page();official.route('**/__fixtures/*',lambda route:route.fulfill(path=fixture/route.request.url.split('/')[-1]));official.goto('http://127.0.0.1:'+str(s.server_port)+'/official-test.html')
 for name in ['single.wav','chords.wav','piano.wav','ensemble.mp3']:
  ref=json.loads((fixture/(Path(name).stem+'.json')).read_text())
  for method in ['ai','official']:
   print('running',name,method,flush=True)
   try:
    r=(p if method=='ai' else official).evaluate('''async ({name,method})=>{const buf=await(await fetch('./__fixtures/'+name)).arrayBuffer();const ctx=new OfflineAudioContext(1,1,22050);const audio=await ctx.decodeAudioData(buf);const start=performance.now();const notes=method==='ai'?await window.analyzeSamples(audio.getChannelData(0),.5,()=>{},'ai'):await window.officialAnalyze(audio.getChannelData(0),.5);return {notes,elapsed:(performance.now()-start)/1000}}''',{'name':name,'method':method})
    result={'file':name,'method':method,'elapsed':round(r['elapsed'],2),**evaluate(ref,r['notes'])}
   except Exception as e: result={'file':name,'method':method,'error':str(e)}
   print(result,flush=True);results.append(result)
   (root/'.qa-results/official-comparison.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
 b.close()
s.shutdown()
