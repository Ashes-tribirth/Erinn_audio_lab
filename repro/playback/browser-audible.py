import functools,threading,pathlib,json,time,argparse
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
parser=argparse.ArgumentParser(description='Local-only WebAudio signal check on an authorized existing recording (aggregate only)')
parser.add_argument('--dist',required=True,type=pathlib.Path)
parser.add_argument('--input',required=True,type=pathlib.Path)
parser.add_argument('--chromium',required=True)
a=parser.parse_args()
assert a.input.is_file() and (a.dist/'app.js').is_file()
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=a.dist.resolve()));threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
src=a.input.resolve()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=a.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
 p=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 errors=[]; p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url.startswith('blob:') else r.abort())
 p.add_init_script("""(() => {
 const orig=AudioNode.prototype.connect; const seen=new WeakSet(); const analyzers=[];
 AudioNode.prototype.connect=function(dest,...args){ const ret=orig.call(this,dest,...args);
 if(dest===this.context.destination&&!seen.has(this)&&this.context instanceof AudioContext){
   seen.add(this); const a=this.context.createAnalyser();a.fftSize=2048;
   const z=this.context.createGain();z.gain.value=0;
   orig.call(this,a);orig.call(a,z);orig.call(z,dest);analyzers.push(a);
 }return ret;};
 window.__rms=()=>{let max=0;for(const a of analyzers){const v=new Float32Array(a.fftSize);a.getFloatTimeDomainData(v);let s=0;for(const x of v)s+=x*x;max=Math.max(max,Math.sqrt(s/v.length))}return max;};
 })()""")
 p.goto(url);p.locator('#files').set_input_files(str(src));p.locator('#original audio').wait_for(state='attached',timeout=30000)
 p.locator('#rebuild').click();p.locator('#result').wait_for(state='visible',timeout=240000);expect(p.locator('#rebuild')).to_be_enabled(timeout=240000)
 baseline=p.locator('#voices textarea').evaluate_all('els=>els.map(n=>n.value)')
 print(json.dumps({'stage':'converted','summary':p.locator('#summary').inner_text(),'chars':list(map(len,baseline))},ensure_ascii=False),flush=True)
 def rms(label,seconds):
  vals=[];end=time.monotonic()+seconds
  while time.monotonic()<end:
   vals.append(p.evaluate('window.__rms()'));time.sleep(.10)
  print(json.dumps({'stage':label,'max_rms':max(vals),'nonzero_windows':sum(x>1e-6 for x in vals),'windows':len(vals),'position':p.locator('#clock').inner_text(),'status':p.locator('#preview-status').inner_text()},ensure_ascii=False),flush=True)
 p.locator('#play').click();expect(p.locator('#pause')).to_be_enabled(timeout=30000);rms('all_play',4)
 p.locator('#pause').click();time.sleep(.5);rms('pause',1)
 p.locator('#pause').click();expect(p.locator('#pause')).to_be_enabled(timeout=30000);rms('resume',4)
 p.locator('#seek').evaluate("(el)=>{el.value='30';el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'))}");expect(p.locator('#pause')).to_be_enabled(timeout=30000);rms('seek_30',4)
 p.locator('#stop').click();time.sleep(.5);rms('stop',1)
 p.locator('#voices').get_by_role('button',name='試聴',exact=True).first.click();expect(p.locator('#pause')).to_be_enabled(timeout=30000);rms('melody_only',4)
 p.locator('#stop').click();print(json.dumps({'stage':'result','mml_unchanged':baseline==p.locator('#voices textarea').evaluate_all('els=>els.map(n=>n.value)'),'pageerrors':len(errors)},ensure_ascii=False),flush=True)
 b.close()

