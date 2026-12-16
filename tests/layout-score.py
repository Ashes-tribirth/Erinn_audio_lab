import functools,threading
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
import mido
root=Path(__file__).resolve().parents[1];out=root/'.qa-results';out.mkdir(exist_ok=True)
def make_midi(path,count):
 mid=mido.MidiFile();track=mido.MidiTrack();mid.tracks.append(track)
 for i in range(count):
  track.append(mido.Message('note_on',note=60+i%12,velocity=90,time=0));track.append(mido.Message('note_off',note=60+i%12,velocity=0,time=120))
 mid.save(path)
short=out/'short.mid';long=out/'long.mid';make_midi(short,4);make_midi(long,300)
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=root/'dist'));threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox']);page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto('http://127.0.0.1:'+str(server.server_port))
 assert page.title().startswith('Erinn');assert page.get_by_text('一人目の楽器').count()==0
 page.locator('#files').set_input_files(str(short));page.locator('#result').wait_for(state='visible');assert page.get_by_text('楽譜 1枚目').count()==0
 assert page.locator('#voices select[data-voice-key]').count()==3
 page.locator('summary').click();page.locator('#limit').fill('40');page.locator('#files').set_input_files(str(long));page.locator('#result').wait_for(state='visible')
 assert page.get_by_text('楽譜 1枚目').count()==1;assert page.get_by_text('楽譜 2枚目').count()==1
 assert '順番に演奏' in page.locator('#voices').inner_text();assert page.locator('#voices select[data-voice-key]').count()>3
 assert not errors,errors;print('PASS Erinn title, voice settings, short score, split score, explanations')
 browser.close()
server.shutdown()
