"""Independent audio/reference integrity diagnostics; no alignment fit, edits, or music generation.
Compare literal 82/81 BPM score interpretation against mixed original using pitch-class spectrum and onset-flux,
with predetermined circular time-shift controls preserving the score's distribution.
"""
import subprocess,sys,json
from pathlib import Path
import numpy as np
from scipy.signal import stft
from scipy.stats import spearmanr
source,score,parser=sys.argv[1:]; rate=22050; hop=2205; fft=4096; step=hop/rate
pcm=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-i',source,'-ac','1','-ar',str(rate),'-f','f32le','-']),dtype=np.float32)
f,t,z=stft(pcm,rate,nperseg=fft,noverlap=fft-hop,nfft=fft,boundary='zeros',padded=True)
power=np.abs(z)**2; bins=(f>=80)&(f<=4000); m=np.rint(69+12*np.log2(f[bins]/440)).astype(int); chroma=np.zeros((len(t),12))
for pc in range(12):chroma[:,pc]=power[bins][m%12==pc].sum(axis=0)
chroma/=np.maximum(chroma.sum(axis=1,keepdims=True),1e-20)
# Spectrum positive flux (log magnitude normalizes loudness; no fitted threshold).
logspec=np.log1p(1000*np.sqrt(power[bins]));flux=np.maximum(0,np.diff(logspec,axis=1,prepend=logspec[:,:1])).sum(axis=0)
# Reference is read as a separate data source only after all audio features are fixed.
js='import {readReferenceMML} from '+json.dumps(Path(parser).resolve().as_uri())+';import fs from "node:fs";console.log(JSON.stringify(readReferenceMML(fs.readFileSync(process.argv[1],"utf8"))));'
ref=json.loads(subprocess.check_output(['node','--input-type=module','-e',js,score],text=True));base=ref[0]['initialTempo']

def audit(scale):
 end=min(t[-1],max(p['duration'] for p in ref)*scale); n=int(end/step); times=t[:n]; ac=chroma[:n]; fl=flux[:n]; pitch=np.zeros((n,12)); melody=np.zeros_like(pitch); accompaniment=np.zeros_like(pitch); attacks=np.zeros(n); melody_attacks=np.zeros(n)
 for lane,part in enumerate(ref):
  for q in part['notes']:
   if q['velocity']<=0:continue
   a=q['start']*scale; b=a+q['duration']*scale; idx=(times>=a)&(times<b);pc=q['pitch']%12
   pitch[idx,pc]+=1; (melody if lane==0 else accompaniment)[idx,pc]+=1
   k=int(round(a/step));
   if 0<=k<n:attacks[k]+=1;melody_attacks[k]+=int(lane==0)
 def score_cos(absref):
  on=absref.sum(axis=1)>0; norm=absref/np.maximum(np.linalg.norm(absref,axis=1,keepdims=True),1e-20); au=ac/np.maximum(np.linalg.norm(ac,axis=1,keepdims=True),1e-20)
  return float((norm[on]*au[on]).sum(axis=1).mean()) if on.any() else None
 def summary(x,feat,fn):
  val=fn(x); null=[fn(np.roll(x,int(s/step),axis=0)) for s in range(10,int(end)-9,10)]; p=(1+sum(y>=val for y in null))/(len(null)+1);return {'observed':val,'null_median':float(np.median(null)),'null_min':float(np.min(null)),'null_max':float(np.max(null)),'rankTailDescriptive':p,'controls':len(null)}
 def corr(x):return float(spearmanr(x,fl).statistic)
 # fixed per-block literal comparison only, with no lag or time correction.
 blocks=[]
 for a in range(0,int(end),30):
  k=(times>=a)&(times<min(a+30,end));pc=melody[k];on=pc.sum(axis=1)>0; ma=ac[k][on];mr=pc[on];blocks.append({'start':a,'length':int(k.sum())*step,'melodyPitchClassEnergyMean':float((ma*mr).sum(axis=1).mean()) if on.any() else None})
 return {'referenceBPM':base/scale,'durationCompared':n*step,'allPartsChromaCosine':summary(pitch,ac,score_cos),'melodyChromaCosine':summary(melody,ac,score_cos),'accompanimentChromaCosine':summary(accompaniment,ac,score_cos),'allAttacksVsPositiveFluxSpearman':summary(attacks,fl,corr),'melodyAttacksVsPositiveFluxSpearman':summary(melody_attacks,fl,corr),'melodyPCByBlock':blocks}
print(json.dumps({'audioDuration':len(pcm)/rate,'sampleRate':rate,'hopSec':step,'chromaBinsHz':[80,4000],'literal82':audit(1),'literal81':audit(base/81),'referenceNotGroundTruth':True,'timeScaleFit':False},indent=2))
