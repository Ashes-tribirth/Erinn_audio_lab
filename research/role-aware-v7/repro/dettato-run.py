"""Official Dettato pitched-chain local research trial. No drum model or upload."""
import os,sys,time,json,numpy as np,torch
from scipy.io import wavfile
from dettato import Dettato
from dettato.transcriber import Transcriber
from dettato.evidence import EvidenceRepairer
from dettato.grouper import Grouper
torch.set_num_threads(4);torch.set_num_interop_threads(1)
src,out=sys.argv[1:3]
rate,x=wavfile.read(src);assert rate==16000 and x.ndim==1
x=x.astype(np.float32)/32768.0
t=time.monotonic()
m=Dettato(Transcriber.from_pretrained('cpu'),EvidenceRepairer.from_pretrained('cpu'),Grouper.from_pretrained('cpu'),None,'cpu')
print('MODELS LOADED',round(time.monotonic()-t,2),flush=True)
rep,res,rinfo,groups,ginfo=m.pitched(x,batch=1)
print('MEASURED',round(time.monotonic()-t,2),str(rinfo),str(ginfo),flush=True)
# Store events only locally for aggregate diagnostic. No source material in report.
def events(d):return [{'onset':float(a),'offset':float(b),'pitch':int(p)} for a,b,p in zip(d['onset'],d['offset'],d['pitch']) if b>a]
out_data={'raw':events(res),'repaired':events(rep),'groups':[{'instrument':g['instrument'],'program':int(g['program']),'notes':[{'onset':float(a),'offset':float(b),'pitch':int(p)} for a,b,p,v in g['notes'] if b>a]} for g in groups]}
json.dump(out_data,open(out,'w'))
