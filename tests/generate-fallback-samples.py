import ctypes as C,sys,json,base64,subprocess,tempfile
import numpy as np
from scipy.io import wavfile
sys.path.insert(0,'tests')
import fixtures as f
RATE=22050
sounds={'リュート':(24,60),'マンドリン':(25,60),'ピアノ':(0,60),'フルート':(73,60),'バイオリン':(40,60),'シャリュモー':(71,60),'シロフォン':(13,60),'バスドラム':(None,36)}
bank={}
with tempfile.TemporaryDirectory() as d:
 for name,(gm,pitch) in sounds.items():
  settings=f.settings_new();f.set_number(settings,b'synth.sample-rate',RATE);f.set_int(settings,b'synth.reverb.active',0);f.set_int(settings,b'synth.chorus.active',0);s=f.synth_new(settings)
  try:
   if f.load_sf(s,f.SF.encode(),1)<0:raise RuntimeError('soundfont load failed')
   ch=9 if gm is None else 0
   if gm is not None:f.program(s,ch,gm)
   f.on(s,ch,pitch,100)
   out=np.zeros((RATE*2,2),np.float32);ptr=out.ctypes.data;f.write(s,len(out),ptr,0,2,ptr,1,2);f.off(s,ch,pitch)
   x=out.mean(axis=1);peak=float(abs(x).max());x=x*(.8/max(.001,peak))
   wav=d+'/sample.wav';mp3=d+'/sample.mp3';wavfile.write(wav,RATE,(x*32767).astype(np.int16))
   subprocess.run(['ffmpeg','-loglevel','error','-y','-i',wav,'-ac','1','-b:a','32k',mp3],check=True)
   with open(mp3,'rb') as fp:bank[name]=base64.b64encode(fp.read()).decode()
   print(name,'peak',round(peak,4),'bytes',len(bank[name])*3//4)
  finally:f.synth_del(s);f.settings_del(settings)
with open('fallback-samples.js','w') as out:out.write('// Preview samples rendered from TimGM6mb; see soundfont/COPYRIGHT.txt.\nexport const samples='+json.dumps(bank,ensure_ascii=False,separators=(',',':'))+';\n')
