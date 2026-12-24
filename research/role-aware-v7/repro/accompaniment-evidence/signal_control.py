"""Numerical DSP test, not an audio artifact or composition: one constant carrier
modulated with known attack timestamps, versus sustained carrier; no audio emitted."""
import numpy as np,json
from scipy.signal import stft
from scipy.stats import rankdata
fs=16000; T=4; x=np.arange(T*fs)/fs
hop=round(fs*.01);win=round(fs*.128);fft=2**int(np.ceil(np.log2(win*2)))
hz=110
carrier=np.sin(2*np.pi*hz*x)+.35*np.sin(2*np.pi*2*hz*x)+.18*np.sin(2*np.pi*3*hz*x)
starts=[1.,1.2,1.4,1.6,1.8,2.]
env=np.full(len(x),.03)
for j,a in enumerate(starts):
 off=x-a
 g=(off>=0)&(off<.10)
 envelope=np.minimum(1,off[g]/.012)*np.exp(-off[g]/.12)
 env[g]+=envelope*(.8 if j<5 else .18)
def score(y):
 f,t,Z=stft(y.astype(np.float32),fs,nperseg=win,noverlap=win-hop,nfft=fft);P=abs(Z)**2
 def db(p):return 10*np.log10(np.maximum(p,np.max(p)*1e-8+1e-12))
 H=[];B=[]
 for h in (1,2,3):
  c=hz*h;w=max(fs/fft*1.5,c*.022);near=abs(f-c)<=w;side=(abs(f-c)>=2*w)&(abs(f-c)<=4*w)
  H.append(db(P[near].mean(axis=0)));B.append(db(P[side].mean(axis=0)))
 h=np.median(H,axis=0);s=np.median(np.array(H)-np.array(B),axis=0)
 out=[]
 for a in starts:
  j0=np.searchsorted(t,a);valid=[]
  for j in range(j0-4,j0+5):
   if j<9 or j+9>=len(h):continue
   advance=np.median(h[j+2:j+9])-np.median(h[j-8:j-1])
   specificity=np.median(s[j+2:j+9])-np.median(s[j-8:j-1])
   valid.append(advance+min(0,specificity))
  out.append(float(max(valid)))
 return out
p=score(carrier*env);n=score(carrier*.5)
r=rankdata(p+n);auc=float((r[:len(p)].sum()-len(p)*(len(p)+1)/2)/(len(p)*len(n)))
print(json.dumps({'signal_control':'single carrier envelope only, no audio/file','deliberate_attacks':len(p),'scores':p,'sustain_pseudo':n,'auc':auc,'all_intentional_above_sustain_max':all(a>max(n) for a in p),'weak_attack_score':p[-1],'removal_count':0}))
