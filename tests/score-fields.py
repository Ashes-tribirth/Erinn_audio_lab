import functools,threading
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
import mido
root=Path(__file__).resolve().parents[1];out=root/'.qa-results';out.mkdir(exist_ok=True)
def make_midi(path,count):
 midi=mido.MidiFile();track=mido.MidiTrack();midi.tracks.append(track)
 for i in range(count):
  track.append(mido.Message('note_on',note=48+i%24,velocity=90,time=0));track.append(mido.Message('note_off',note=48+i%24,velocity=0,time=120))
 midi.save(path)
short=out/'fields-short.mid';long=out/'fields-long.mid';make_midi(short,4);make_midi(long,4000)
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox','--autoplay-policy=no-user-gesture-required']);page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto('http://127.0.0.1:'+str(server.server_port));page.locator('#files').set_input_files(str(short));page.locator('#result').wait_for(state='visible')
 boxes=page.locator('#voices .voice');assert boxes.count()==6
 assert [boxes.nth(i).locator('strong').inner_text().split()[0] for i in range(6)]==['メロディ','和音1','和音2','和音3','和音4','和音5']
 assert page.locator('#count').count()==0 and page.locator('#limit').count()==0
 assert page.get_by_text('区間').count()==0 and page.get_by_text('1人目').count()==0
 assert boxes.nth(0).locator('textarea').input_value();assert boxes.nth(5).locator('textarea').input_value()==''
 page.locator('#files').set_input_files(str(long));page.wait_for_function("document.getElementById('summary').textContent.includes('4000音')",timeout=30000)
 assert boxes.count()==6;assert '上限超過' in page.locator('#voices').inner_text()
 for box in boxes.all():
  data=box.locator('textarea').input_value();assert box.get_by_role('button',name='コピー').is_disabled()==(len(data)>2400 or not data)
 assert '分割' not in page.locator('#voices').inner_text();assert not errors,errors
 print('PASS six game fields, blank parts, overflow detection, complete score retained and copy disabled')
 browser.close()
server.shutdown()
