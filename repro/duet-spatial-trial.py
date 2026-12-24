"""Local DUET-style spatial separation diagnostic on authorized existing recordings.
No audio output, no event file output, no external transmission, no model weights.
The original DUET formula and nussl default histogram settings are used, not
the nussl library itself. Exactly 3 spatial groups are predeclared.
https://math.umd.edu/~Rvbalan/PAPERS/MyPapers/onlineduetICA2001.pdf
https://nussl.github.io/docs/_modules/nussl/separation/spatial/duet.html
"""
import sys, subprocess, time, json
import numpy as np
from scipy.signal import stft,istft,resample_poly
from scipy.ndimage import uniform_filter
from essentia.standard import EqualLoudness,PredominantPitchMelodia,PitchYinFFT,PitchContourSegmentation,Windowing,Spectrum
f=sys.argv[1];sr=16000
def decode(ch):
 pcm=subprocess.check_output(['ffmpeg','-v','error','-i',f,'-ac',str(ch),'-ar',str(sr),'-f','s16le','-'])
 x=np.frombuffer(pcm,dtype='<i2').astype(np.float32)/32768
 return x.reshape(-1,ch)[20*sr:50*sr]
stereo=decode(2);raw=decode(1)[:,0]
t0=time.monotonic();n=2048;hop=512;w='hann'
freq,t,L=stft(stereo[:,0],fs=sr,nperseg=n,noverlap=n-hop,window=w,boundary='zeros',padded=True)
_,_,R=stft(stereo[:,1],fs=sr,nperseg=n,noverlap=n-hop,window=w,boundary='zeros',padded=True)
omega=2*np.pi*freq[:,None]/sr
eps=1e-12
a=np.abs(R)/(np.abs(L)+eps)
alpha=a-1/(a+eps)
delta=-np.angle(R*np.conj(L))/(omega+eps)
weight=np.abs(L)*np.abs(R)
valid=(np.abs(alpha)<3)&(np.abs(delta)<3)&(omega>0)
H,xa,xd=np.histogram2d(alpha[valid],delta[valid],bins=(50,50),range=((-3,3),(-3,3)),weights=weight[valid])
H=uniform_filter(H,size=3,mode='constant');peaks=[];h=H.copy()
for _ in range(3):
 ia,id=np.unravel_index(h.argmax(),h.shape)
 if h[ia,id]<=0:break
 aa=(xa[ia]+xa[ia+1])/2;dd=(xd[id]+xd[id+1])/2
 gain=(aa+np.sqrt(aa*aa+4))/2
 peaks.append((aa,dd,gain,float(h[ia,id]/H.max())))
 h[max(0,ia-5):ia+6,max(0,id-5):id+6]=0
assert peaks
score_stack=np.stack([np.abs(gain*np.exp(-1j*omega*dd)*L-R)**2/(1+gain**2) for aa,dd,gain,_ in peaks])
group=np.argmin(score_stack,axis=0);sum_spec=(L+R)/2;sig=[]
for i in range(len(peaks)):
 Z=sum_spec*(group==i)
 _,y=istft(Z,fs=sr,nperseg=n,noverlap=n-hop,window=w,boundary=True)
 sig.append(y[:len(raw)].astype(np.float32))
print('SPATIAL',json.dumps({'clip_s':len(raw)/sr,'stereo_corr':float(np.corrcoef(stereo.T)[0,1]),'histogram_energy_fraction_in_bounds':float(weight[valid].sum()/weight.sum()),'peaks':[{'alpha':aa,'delta_samples':dd,'gain':gain,'relative_histogram_peak':p,'mid_energy_fraction':float((np.abs(sum_spec[group==i])**2).sum()/(np.abs(sum_spec)**2).sum())} for i,(aa,dd,gain,p) in enumerate(peaks)],'elapsed_s':round(time.monotonic()-t0,2)}),flush=True)
def res(a):return resample_poly(a,441,160).astype(np.float32)
rawclip=res(raw)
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
for name,y in [('raw_control',rawclip)]+[(f'DUET_{i+1}',res(a)) for i,a in enumerate(sig)]:
 ns,bad=trans(y);print(json.dumps({'name':name,'invalid_nonfinite_events':bad,**score(ns)},indent=2),flush=True)
