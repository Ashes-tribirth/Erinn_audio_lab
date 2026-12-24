# Diagnostic only; Python: numpy scipy onnxruntime, FFmpeg; parameters fixed.
# Usage: python beat-this-audit.py 'label|local-audio-path' ...
# Never upload audio or use output to rewrite a score automatically.
import sys, json, hashlib, subprocess,time
from pathlib import Path
import numpy as np
import onnxruntime as ort
from scipy.ndimage import maximum_filter1d
# Third-party fixed ONNX conversion of the MIT licensed Beat This final0. No remote inference.
ort.disable_telemetry_events()
# Pinned conversion: https://huggingface.co/tuneperfect/beat-this-onnx/tree/93b53ffd41d7c69044b658a298b12278318c614d
# No checkpoints, scores or audio are supplied by this repository.
EXPECTED = {'beat_this.onnx':'926847099887de0d577509824846c89797b02fb28e35fc004c3add149c465891','logmel.onnx':'161bf43d3c258a3f5e98c609721dca6d259b8c75404a56c4c135ddd36dcdd8ad'}
for file, digest in EXPECTED.items():
 assert hashlib.sha256(Path(file).read_bytes()).hexdigest()==digest, file+' checksum mismatch'
opts=ort.SessionOptions();opts.intra_op_num_threads=4;opts.inter_op_num_threads=1
mel=ort.InferenceSession('logmel.onnx',sess_options=opts,providers=['CPUExecutionProvider']); net=ort.InferenceSession('beat_this.onnx',sess_options=opts,providers=['CPUExecutionProvider'])
print('io',[(x.name,x.shape) for x in mel.get_inputs()],[(x.name,x.shape) for x in net.get_inputs()],[(x.name,x.shape)for x in net.get_outputs()],flush=True)
# Official minimal deduplicate implementation: combine adjacent maxima with running mean.
def peaks(x):
 ix=np.flatnonzero((x>0)&(x==maximum_filter1d(x,7,mode='constant',cval=-1000)));res=[]
 if not len(ix):return np.array(res)
 p=int(ix[0]);c=1
 for q in ix[1:]:
  q=int(q)
  if q-p<=1:c+=1;p+=(q-p)/c
  else:res.append(p);p=q;c=1
 res.append(p);return np.array(res)/50
for spec in sys.argv[1:]:
 label,path=spec.split('|',1);start=time.monotonic();pcm=subprocess.check_output(['ffmpeg','-v','error','-i',path,'-af','pan=mono|c0=0.5*c0+0.5*c1','-ar','22050','-f','f32le','-']);a=np.frombuffer(pcm,dtype=np.float32).copy();s=mel.run(None,{mel.get_inputs()[0].name:a})[0]; assert s.ndim==2 and s.shape[1]==128,s.shape
 n=len(s);starts=np.arange(-6,n-6,1488);starts[-1]=n-(1500-6) if n>1488 else starts[-1];out=np.full((2,n),-1000,dtype=np.float32)
 for off in starts[::-1]:
  y=s[max(off,0):min(off+1500,n)];y=np.pad(y,((max(0,-off),max(0,min(6,off+1500-n))),(0,0))); result=net.run(None,{net.get_inputs()[0].name:y[None]});assert all(t.shape==(1,len(y))for t in result);out[:,off+6:min(n,off+1494)]=np.stack([t[0,6:-6]for t in result]);
 if not np.all(np.isfinite(out)):raise ValueError('nonfinite model output')
 b,db=[peaks(x)for x in out]; db=np.unique([b[np.argmin(np.abs(b-v))]for v in db]) if len(b)else db; ibi=np.diff(b); di=np.diff(db); p=np.searchsorted(b,db); counts=np.diff(p); print(json.dumps(dict(label=label,seconds=round(time.monotonic()-start,2),audioDuration=round(len(a)/22050,2),frames=n,beats=len(b),downbeats=len(db),medianBpm=round(60/np.median(ibi),3) if len(ibi)else None,spanBpm=round(60*(len(b)-1)/(b[-1]-b[0]),3)if len(b)>1 else None,intervalP10P50P90=np.percentile(ibi,[10,50,90]).round(4).tolist() if len(ibi)else [],barBeatCounts={str(k):int((counts==k).sum())for k in set(counts)},medianBarSeconds=round(float(np.median(di)),3)if len(di)else None),ensure_ascii=False),flush=True)
