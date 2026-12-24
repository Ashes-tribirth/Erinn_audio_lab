'''Local predominant-melody model diagnostic; aggregate output only.
Architecture and inference from rabitt/ismir2017-deepsalience (MIT),
predict/predict_on_audio.py, melody1 weights c851748962ac3ddea417bc5cf085f11719125327.
PyTorch inference port, librosa 0.11 instead of original 0.5.
No out-of-clip reconstruction or audio transfer.
'''
import os,sys,json,time,math
os.environ.setdefault('OMP_NUM_THREADS','1')
os.environ.setdefault('OPENBLAS_NUM_THREADS','1')
import numpy as np,h5py,librosa,torch
import torch.nn.functional as F
from scipy.signal import resample_poly
from scipy.io import wavfile
from essentia.standard import EqualLoudness,PredominantPitchMelodia
src,ckpt=sys.argv[1:3];torch.set_num_threads(1)
start=time.monotonic(); y,sr=librosa.load(src,sr=22050)
cq=[librosa.cqt(y,sr=sr,hop_length=256,fmin=32.7*h,n_bins=360,bins_per_octave=60) for h in (.5,1,2,3,4,5)]
n=min(x.shape[1] for x in cq);x=(librosa.amplitude_to_db(np.abs(np.array([a[:,:n] for a in cq])),ref=np.max)/80+1).astype(np.float32)
print('hcqt',x.shape,'elapsed',round(time.monotonic()-start,1),flush=True)
f=h5py.File(ckpt); weights=[]
for name in f.attrs['layer_names']:
 name=name.decode();g=f[name]
 if not len(g):continue
 group=g[next(iter(g))];d={s.split(':')[0]:torch.tensor(group[s][...]) for s in group}
 if 'kernel' in d: d['kernel']=d['kernel'].permute(3,2,0,1).contiguous()
 weights.append((name,d))
@torch.inference_mode()
def infer(s):
 z=torch.from_numpy(s).unsqueeze(0)
 for name,d in weights:
  if 'gamma' in d:
   z=F.batch_norm(z,d['moving_mean'],d['moving_variance'],d['gamma'],d['beta'],training=False,eps=.001)
  else:
   kh,kw=d['kernel'].shape[-2:];ph,pw=kh-1,kw-1
   z=F.conv2d(F.pad(z,(pw//2,pw-pw//2,ph//2,ph-ph//2)),d['kernel'],d['bias'])
   z=torch.sigmoid(z) if name=='squishy' else torch.relu(z)
 return z[0,0].numpy()
# Original 2000-frame inference split; smaller blocks with sufficient receptive
# field halo (7 frames) are mathematically equivalent away from original edges.
res=[]
for base in range(0,n,2000):
 end=min(base+2000,n)
 for i in range(base,end,128):
  j=min(i+128,end);a=max(base,i-8);b=min(end,j+8)
  out=infer(x[:,:,a:b]);res.append(out[:,i-a:j-a]);print('frames',j,'/',n,'elapsed',round(time.monotonic()-start,1),flush=True)
sal=np.concatenate(res,axis=1);idx=sal.argmax(axis=0);pv=sal.max(axis=0);fg=librosa.cqt_frequencies(360,fmin=32.7,bins_per_octave=60);pred=fg[idx];pred[pv<.3]=0
# Independent contour: same reference and exact-MIDI definition as prior instrument diagnostics.
sr0,z=wavfile.read(src);z=z.astype(np.float32)/32768;g=math.gcd(sr0,44100);z=resample_poly(z,44100//g,sr0//g).astype(np.float32)
f0,_=PredominantPitchMelodia(sampleRate=44100)(EqualLoudness(sampleRate=44100)(z))
t=np.arange(len(f0))*128/44100;ii=np.clip(np.rint(t*22050/256).astype(int),0,len(pred)-1);p=pred[ii];v=f0>0;w=p>0
pm=np.full(len(p),-1);rm=np.full(len(p),-1);pm[w]=np.rint(69+12*np.log2(p[w]/440));rm[v]=np.rint(69+12*np.log2(f0[v]/440));hit=(pm==rm)&v&w
step=128/44100
m={'checkpoint':'melody1','threshold':.3,'referenceVoicedSec':float(v.sum()*step),'predVoicedSec':float(w.sum()*step),'exactSupportSec':float(hit.sum()*step),'recall':float(hit.sum()/max(1,v.sum())),'precision':float(hit.sum()/max(1,w.sum())),'voicingMissSec':float((v&~w).sum()*step),'wrongPitchSec':float((v&w&~hit).sum()*step),'extraVoicedSec':float((~v&w).sum()*step),'elapsedSec':round(time.monotonic()-start,1)}
print(json.dumps(m),flush=True)

# Upstream license:
# MIT License
# 
# Copyright (c) 2017 Rachel Bittner
# 
# Permission is hereby granted, free of charge, to any person obtaining a copy
# of this software and associated documentation files (the "Software"), to deal
# in the Software without restriction, including without limitation the rights
# to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
# copies of the Software, and to permit persons to whom the Software is
# furnished to do so, subject to the following conditions:
# 
# The above copyright notice and this permission notice shall be included in all
# copies or substantial portions of the Software.
# 
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
# IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
# FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
# AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
# LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
# OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
# SOFTWARE.
# 
