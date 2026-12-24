"""Local existing-recording REPeT-SIM diagnostic; never generates music or writes audio/events.
Run only on authorized user files. Reports aggregates; no model training.
Fixed settings from Rafii/Pardo's REPeT-SIM approach, not their official implementation.
"""
import sys, subprocess, time, json
import numpy as np
from scipy.signal import stft,istft,resample_poly
from essentia.standard import EqualLoudness,PredominantPitchMelodia,PitchYinFFT,PitchContourSegmentation,Windowing,Spectrum
pcm=subprocess.check_output(['ffmpeg','-v','error','-i',sys.argv[1],'-ac','1','-ar','16000','-f','s16le','-'])
x=np.frombuffer(pcm,dtype='<i2').astype(np.float32)/32768
sr=16000;n=2048;hop=512;start=20*sr;stop=50*sr;t0=time.monotonic()
freq,frames,S=stft(x,fs=sr,nperseg=n,noverlap=n-hop,window='hann',boundary='zeros',padded=True)
M=np.abs(S);V=M.T.copy();V/=np.maximum(np.linalg.norm(V,axis=1,keepdims=True),1e-12)
similarity=V@V.T;m=len(frames);fgS=np.empty_like(S);dist=int(sr/hop)
for i in range(m):
 c=similarity[i].copy();c-=c.min();mx=c.max()
 if mx<=0:fgS[:,i]=0;continue
 c/=mx;c[max(0,i-dist):min(m,i+dist+1)]=0;ids=[]
 for j in range(99):
  k=int(c.argmax())
  if c[k]<=0:break
  ids.append(k);c[max(0,k-dist):min(m,k+dist+1)]=0
 if ids:
  bg=np.minimum(np.median(M[:,ids],axis=1),M[:,i]);mask=(bg+1e-12)/(M[:,i]+1e-12);mask[freq<100]=1;fgS[:,i]=S[:,i]*(1-mask)
 else:fgS[:,i]=0
_,fg=istft(fgS,fs=sr,nperseg=n,noverlap=n-hop,window='hann',boundary=True)
fg=fg[:len(x)].astype(np.float32);print('SEPARATION',len(x)/sr,round(time.monotonic()-t0,2),flush=True)
def res(a):return resample_poly(a,441,160).astype(np.float32)
rawclip=res(x[start:stop]);fgclip=res(fg[start:stop])
f0,_=PredominantPitchMelodia(sampleRate=44100)(EqualLoudness(sampleRate=44100)(rawclip))
dt=128/44100;v=f0>0;ref=np.full(len(f0),-1,dtype=int);ref[v]=np.rint(69+12*np.log2(f0[v]/440)).astype(int)
print('REFERENCE',v.sum()*dt,flush=True)
def trans(y):
 alg=PitchYinFFT(sampleRate=44100,frameSize=2048);win=Windowing(type='hann',size=2048,zeroPadding=0);spec=Spectrum(size=2048);pad=np.pad(y,1024);contour=[]
 for k in range(0,len(y),128):
  p,c=alg(spec(win(pad[k:k+2048])));contour.append(p if c>=.5 and np.isfinite(p) else 0.0)
 on,du,pi=PitchContourSegmentation(sampleRate=44100,hopSize=128)(np.array(contour,dtype=np.float32),y)
 bad=sum(not np.isfinite([a,b,p]).all() for a,b,p in zip(on,du,pi))
 return ([{'onset':float(a),'offset':min(30.,float(a+b)),'pitch':int(round(p))} for a,b,p in zip(on,du,pi) if np.isfinite([a,b,p]).all() and b>0 and a<30 and p>=0 and p<128],int(bad))
def score(ns):
 a=sorted(ns,key=lambda z:(z['onset'],z['pitch']));occ=np.zeros(len(ref),dtype=int);match=np.zeros(len(ref),bool)
 for n in a:
  l=max(0,round(n['onset']/dt));h=min(len(ref),round(n['offset']/dt))
  if h<=l:continue
  occ[l:h]+=1;match[l:h]|=ref[l:h]==n['pitch']
 single=match&(occ==1);gaps=[a[0]['onset']] if a else [30.];gaps += [max(0,q['onset']-p['offset']) for p,q in zip(a,a[1:])]
 if a:gaps.append(max(0,30-a[-1]['offset']))
 return {'notes':len(a),'repeat':sum(p['pitch']==q['pitch'] and q['onset']-p['onset']<=.2500001 for p,q in zip(a,a[1:])),
 'short':sum(n['offset']-n['onset']<=.1250001 for n in a),'rests_32nd_or_longer':sum(g>=60/65/8 for g in gaps),
 'reference_voiced_s':float(v.sum()*dt),'covered_s':float((occ>0).sum()*dt),'overlap_s':float((occ>1).sum()*dt),'match_s':float(match.sum()*dt),'single_match_s':float(single.sum()*dt),
 'support':float(match.sum()/max(1,v.sum())),'single_support':float(single.sum()/max(1,v.sum())),'unvoiced_covered_s':float(((occ>0)&~v).sum()*dt),'voiced_without_pitch_s':float((v&~match).sum()*dt)}
for name,y in [('raw_control',rawclip),('REPET_SIM',fgclip)]:
 t=time.monotonic();ns,bad=trans(y);print(json.dumps({'name':name,'seconds':round(time.monotonic()-t,2),'invalid_nonfinite_events':bad,**score(ns)},indent=2),flush=True)

