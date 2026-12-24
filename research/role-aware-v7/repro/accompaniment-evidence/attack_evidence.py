"""Aggregate-only evidence for attacks on existing model note events. No editing."""
import sys,json,numpy as np
from scipy.io import wavfile
from scipy.signal import stft
from scipy.stats import rankdata
def curve_score(h,s,t,a):
    j0=np.searchsorted(t,a);valid=[]
    for j in range(j0-4,j0+5):
        if j<9 or j+9>=len(h):continue
        advance=np.median(h[j+2:j+9])-np.median(h[j-8:j-1])
        specificity=np.median(s[j+2:j+9])-np.median(s[j-8:j-1])
        valid.append(advance+min(0,specificity))
    return max(valid) if valid else np.nan
def auc(p,n):
    if not len(p) or not len(n):return None
    ranks=rankdata(np.r_[p,n]);return float((ranks[:len(p)].sum()-len(p)*(len(p)+1)/2)/(len(p)*len(n)))
# Pure numerical feature-level adversarial control (no music, audio, or score generated).
if len(sys.argv)==2 and sys.argv[1]=='--feature-control':
    t=np.arange(500)*.01
    # Five intentional repeated attacks, each 200ms apart; a weaker attack at the end.
    h=np.full(len(t),-40.);s=np.full(len(t),6.)
    times=[1.,1.2,1.4,1.6,1.8,2.]
    for j,a in enumerate(times):
        ix=(t>=a)&(t<a+.09);h[ix]=(-12 if j<5 else -26)
    pos=[curve_score(h,s,t,a) for a in times]
    # Independent sustained control; no onset at repeated nominal times.
    h2=np.full(len(t),-12.);s2=np.full(len(t),6.)
    neg=[curve_score(h2,s2,t,a) for a in times]
    print(json.dumps({'feature_control':True,'intentional_attack_score':pos,'sustain_score':neg,'auc':auc(pos,neg),'all_intentional_have_positive_evidence':all(n>0 for n in pos),'note_removal_count':0,'limitation':'feature-level control only; no claim for audio-domain real-world recall'}));sys.exit(0)
fs,x=wavfile.read(sys.argv[1]);x=x.astype(np.float32);x=x.mean(axis=1) if x.ndim==2 else x
hop=round(fs*.01);win=round(fs*.128);fft=2**int(np.ceil(np.log2(win*2)))
f,t,Z=stft(x,fs,nperseg=win,noverlap=win-hop,nfft=fft);P=abs(Z)**2;del Z
N=json.load(open(sys.argv[2]))
if isinstance(N,dict):group=[(k,v) for k,v in N.items()]
else:group=[('bass',[a for a in N if not a.get('is_drum') and 32<=a['program']<=39]),('keys',[a for a in N if not a.get('is_drum') and 0<=a['program']<=31])]
def times(n):
 a=n.get('onset',n.get('start'));b=n.get('offset',a+n.get('duration',0));return float(a),float(b),int(n['pitch'])
def db(p):return 10*np.log10(np.maximum(p,np.max(p)*1e-8+1e-12))
curves={}
for _,ns in group:
 for n in ns:
  _,_,p=times(n)
  if p in curves:continue
  hz=440*2**((p-69)/12);H=[];B=[]
  for h in (1,2,3):
   c=hz*h;width=max(fs/fft*1.5,c*.022);near=abs(f-c)<=width;side=(abs(f-c)>=2*width)&(abs(f-c)<=4*width)
   if near.any() and side.any():H.append(db(P[near].mean(axis=0)));B.append(db(P[side].mean(axis=0)))
  if H:curves[p]=(np.median(H,axis=0),np.median(np.array(H)-np.array(B),axis=0))
def score(a,p):return curve_score(*curves[p],t,a) if p in curves else np.nan
for name,ns in group:
 a=sorted(map(times,ns),key=lambda z:(z[0],z[2]));R=[];Q=[];S=[];last={};starts={};total=0
 for st,en,p in a:starts.setdefault(p,[]).append(st)
 for i,(st,en,p) in enumerate(a):
  v=score(st,p);prior=last.get(p);adj=i>0 and a[i-1][2]==p and st-a[i-1][0]<=.2500001
  if adj:total+=1
  if np.isfinite(v):
   if adj:R.append(v)
   elif prior is None or st-prior>=.12:Q.append(v)
  if en-st>=.4:
   c=(st+en)/2
   if min(abs(c-k) for k in starts[p])>=.15:
    v=score(c,p)
    if np.isfinite(v):S.append(v)
  last[p]=max(en,prior or 0)
 q=np.asarray(Q);s=np.asarray(S);r=np.asarray(R);A=auc(q,s)
 cut=max(np.percentile(q,5),np.percentile(s,95)) if len(q)>=20 and len(s)>=20 and A is not None and A>=.8 else None
 print(json.dumps({'role':name,'source_notes':len(a),'repeat_total':total,'repeat_evaluable':len(R),'repeat_median':float(np.median(r)) if len(r) else None,'gap_onsets':len(Q),'gap_median':float(np.median(q)) if len(q) else None,'sustain_controls':len(S),'sustain_median':float(np.median(s)) if len(s) else None,'control_auc':A,'supported':int(np.count_nonzero(r>=cut)) if cut is not None else None,'unknown':int(total-np.count_nonzero(r>=cut)) if cut is not None else total,'threshold_if_calibrated':float(cut) if cut is not None else None,'note_removal_count':0},ensure_ascii=False))
