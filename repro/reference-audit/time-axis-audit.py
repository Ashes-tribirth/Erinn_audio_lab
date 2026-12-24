"""Private-reference evaluation only. Fit one affine reference->recording mapping on
the first 100 seconds of 12-class spectral energy; test unchanged on later thirds.
Never change pitches/events, or use this mapping for conversion. Output aggregates only."""
import argparse,json,numpy as np
from scipy.io import wavfile
from scipy.signal import stft
def notes(path):
    d=json.load(open(path));d=d.get('events',d.get('notes')) if isinstance(d,dict) else d
    return [(int(n['pitch']),float(n.get('start',n.get('onset'))),float(n['duration'] if 'duration' in n else n['offset']-n['onset'])) for n in d if not n.get('is_drum',False)]
def chroma(wav):
    sr,x=wavfile.read(wav)
    x=x.astype(np.float32); x=x.mean(axis=1) if x.ndim>1 else x
    step=round(sr*.05); win=4096
    f,t,z=stft(x,sr,nperseg=win,noverlap=win-step,nfft=8192, boundary='zeros')
    mask=(f>=65)&(f<=2080); m=np.rint(69+12*np.log2(f[mask]/440)).astype(int)%12
    a=np.abs(z[mask]); # compress harmonics; each class normalized by total energy per frame
    a=np.sqrt(a)
    c=np.stack([a[m==p].mean(axis=0) for p in range(12)],axis=1)
    c/=np.maximum(c.sum(axis=1,keepdims=True),1e-12)
    return c,step/sr,len(x)/sr
def note_mask(ns,T,step):
    rows=np.zeros((int(np.ceil(T/step))+1,128),dtype=bool)
    for p,s,d in ns:
        if p<0 or p>127 or d<=0:continue
        a=max(0,int(np.ceil(s/step-.5))); b=min(len(rows),int(np.ceil((s+d)/step-.5)))
        if b>a:rows[a:b,p]=True
    return rows
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--wav',required=True);ap.add_argument('--reference',required=True);ap.add_argument('--candidate',action='append',nargs=2,default=[]);a=ap.parse_args()
    ref=notes(a.reference);c,hop,T=chroma(a.wav)
    # each frame of reference sound has a pitch-class observation; silence is not evidence
    rt=np.arange(0,max(s+d for _,s,d in ref),hop)+hop/2
    rp=np.full(len(rt),-1)
    for p,s,d in ref:rp[(rt>=s)&(rt<s+d)]=p
    tc=rt[rp>=0]; pc=rp[rp>=0]%12
    bounds=[(0,100),(100,200),(200,300)]
    def cs(scale,lag,bound):
        use=(tc>=bound[0])&(tc<bound[1]); idx=np.rint((scale*tc[use]+lag)/hop).astype(int); ok=(idx>=0)&(idx<len(c))
        return float(np.sum(c[idx[ok],pc[use][ok]])/len(idx))
    # grid set before evaluating, fit only first section, no per-window adjustment
    scales=np.arange(.97,1.041,.0005); lags=np.arange(-5,5.001,.05)
    train=(tc<100); tt=tc[train]; pp=pc[train]
    best=(-1,1.,0.)
    for sc in scales:
        idx=np.rint((sc*tt[None,:]+lags[:,None])/hop).astype(int)
        valid=(idx>=0)&(idx<len(c)); score=(c[np.clip(idx,0,len(c)-1),pp[None,:]]*valid).mean(axis=1)
        j=int(np.argmax(score))
        if score[j]>best[0]:best=(float(score[j]),float(sc),float(lags[j]))
    variants={'reference82':(1.,0.),'reference81':(82/81,0.),'train_affine':(best[1],best[2])}
    out={'recording_duration_s':T,'search_scale':[float(scales[0]),float(scales[-1])],'search_lag_s':[-5,5],'hop_s':hop,'fit_first_100s_only':True,'bounds':bounds,'chroma':{},'note_overlap':{}}
    for k,(scale,lag) in variants.items():out['chroma'][k]={'scale':scale,'lag_s':lag,'equivalent_bpm':82/scale,'mean_energy_share_by_section':[cs(scale,lag,b) for b in bounds]}
    step=.01; orig_start=np.arange(0, max(s+d for _,s,d in ref),step)+step/2; pitch=np.full(len(orig_start),-1)
    for p,s,d in ref:pitch[(orig_start>=s)&(orig_start<s+d)]=p
    for name,path in a.candidate:
        ns=notes(path);z=note_mask(ns,T,step); zpc=np.stack([z[:,i::12].any(axis=1) for i in range(12)],axis=1)
        rows={}
        for k,(scale,lag) in variants.items():
            sections=[]
            for lo,hi in bounds+[(0,400)]:
                sel=(pitch>=0)&(orig_start>=lo)&(orig_start<hi); pp=pitch[sel]; idx=np.floor((scale*orig_start[sel]+lag)/step).astype(int); ok=(idx>=0)&(idx<len(z))
                exact=np.sum(z[idx[ok],pp[ok]]); cls=np.sum(zpc[idx[ok],pp[ok]%12]); total=len(pp)
                sections.append({'reference_sound_s':round(total*step,2),'exact_s_reference_units':round(exact*step,2),'pitchclass_s_reference_units':round(cls*step,2),'exact_ratio':round(exact/total,6),'pitchclass_ratio':round(cls/total,6)})
            rows[k]=sections
        out['note_overlap'][name]={'events':len(ns),'sections':rows}
    print(json.dumps(out,indent=2))
if __name__=='__main__':main()
