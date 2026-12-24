"""One predeclared acoustic-source-aware note path diagnostic, not a source of truth.

Use only already transcribed note intervals from official learned event model,
not interpolated pitches. Regress the spectrum against concurrently active
note templates; compare each event's contribution to contemporaneous peers,
with a rest state's zero score. Pair events through observed harmonic timbre
similarity. No reference contour is read by the selector, no per-song tuning.
"""
import sys,json,math
import numpy as np
from scipy.io import wavfile
from scipy.signal import stft
from scipy.optimize import nnls

def run(src,ev,out):
    rate,x=wavfile.read(src);assert rate==16000 and x.ndim==1
    x=x.astype(np.float32)/32768.
    src_len=len(x)/rate
    ns=sorted([a for a in json.load(open(ev))['repaired'] if 0<=a['onset']<a['offset']<=src_len+.05],key=lambda n:(n['offset'],n['onset'],n['pitch']))
    # Wide enough to resolve bass harmonics; 10ms observations.
    f,t,Z=stft(x,rate,nperseg=2048,noverlap=1888,nfft=4096)
    mag=abs(Z).astype(np.float64);dt=160/rate
    pitches=sorted({int(n['pitch']) for n in ns}); idx={p:i for i,p in enumerate(pitches)}
    T=np.zeros((len(f),len(pitches))); hbands={}
    for p in pitches:
        hz=440*2**((p-69)/12);bands=[]
        for h in range(1,9):
            fc=hz*h
            if fc>=rate/2:break
            # STFT resolution and one log-frequency grid tolerance are fixed.
            width=max(rate/4096,fc*(2**(1/60)-1))
            b=np.exp(-0.5*((f-fc)/width)**2)
            T[:,idx[p]]+=b/h
            bands.append(b)
        hbands[p]=bands
    T/=np.maximum(np.linalg.norm(T,axis=0,keepdims=True),1e-12)
    active=[[] for _ in t]
    for i,n in enumerate(ns):
        a=max(0,np.searchsorted(t,n['onset'],side='left'));b=min(len(t),np.searchsorted(t,n['offset'],side='left'))
        for k in range(a,b):active[k].append(i)
    ev_score=np.zeros(len(ns));profiles=np.zeros((len(ns),8));frames=np.zeros(len(ns));unknown=0
    for k,ii in enumerate(active):
        if not ii:continue
        ps=sorted({int(ns[i]['pitch']) for i in ii}); cols=[idx[p] for p in ps]
        A=T[:,cols]; y=mag[:,k]
        try:a,res=nnls(A,y,maxiter=max(3*len(cols),100))
        except RuntimeError:unknown+=1;continue
        # Residual noise per spectral bin, same scale as normalized templates.
        floor=max(res/math.sqrt(len(y)),1e-12)
        total=A@a
        for l,p in enumerate(ps):
            peers=(a.sum()-a[l])/max(1,len(a)-1)
            # Natural log evidence ratio, rest is zero advantage, no threshold
            # or pitch/register bonus. Relative evidence vs active competitors.
            evidence=math.log((a[l]+floor)/(max(floor,peers)+floor))
            component=y*(A[:,l]*a[l]/np.maximum(total,floor))
            profile=np.zeros(8)
            for h,b in enumerate(hbands[p]):
                profile[h]=np.sum(component*b)/max(np.sum(b),1e-12)
            profile/=max(np.linalg.norm(profile),1e-12)
            for i in ii:
                if ns[i]['pitch']==p:
                    ev_score[i]+=evidence*dt;profiles[i]+=profile;frames[i]+=1
    norms=np.linalg.norm(profiles,axis=1,keepdims=True);profiles/=np.maximum(norms,1e-12)
    ends=np.array([n['offset'] for n in ns]);starts=np.array([n['onset'] for n in ns])
    duration=ends-starts;dp=np.zeros(len(ns));back=np.full(len(ns),-1,dtype=int)
    for i,n in enumerate(ns):
        j=np.flatnonzero(ends[:i]<=starts[i]+1e-8)
        similarity=np.clip(profiles[j]@profiles[i],0,1)
        scale=np.minimum(duration[i],duration[j]);gap=np.maximum(0,starts[i]-ends[j])
        # Continuous source identity is measured by harmonic-profile similarity;
        # penalty vanishes across a long rest, no fixed switch threshold.
        penalty=(1-similarity)*scale/(1+gap/np.maximum(scale,dt))
        prev=dp[j]-penalty
        if len(j) and prev.max()>0:
            best=int(prev.argmax());dp[i]=ev_score[i]+prev[best];back[i]=j[best]
        else:dp[i]=ev_score[i]
    i=int(np.argmax(dp)) if len(ns) else -1;path=[]
    if i>=0 and dp[i]>0:
        while i>=0: path.append(ns[i]);i=int(back[i])
    path.reverse()
    json.dump({"raw":[],"repaired":path,"groups":[]},open(out,'w'))
    print(json.dumps({'eligible_notes':len(ns),'selected':len(path),'unknown_frames':unknown,
                     'positive_evidence_events':int((ev_score>0).sum()),'objective_s':float(dp.max()) if len(dp) else 0,
                     'no_reference_used':True,'no_new_notes':True}))
if __name__=='__main__':run(*sys.argv[1:4])
