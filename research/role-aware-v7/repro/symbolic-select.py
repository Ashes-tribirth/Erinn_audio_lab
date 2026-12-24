"""Local diagnostic port of Simonetta et al. ISMIR 2019.
Official POP weights in repo LIMUNIMI/Symbolic-Melody-Identification,
code MIT, published kernels CC-BY, training-corpus rights separately reviewed.
Only selects existing detected note events; does not compose/reconstruct.
The original score graph is represented as nearest-next-onset nonoverlap DAG.
Uses paper single-linkage two clusters; strictly above low-cluster maximum.
No song-specific thresholds, no model training.
"""
import io,pickle,pickletools,hashlib,sys,json,bisect,time
from pathlib import Path
import numpy as np
import torch
import torch.nn.functional as F
from numpy.core.multiarray import _reconstruct

def load_weights(path):
    raw=Path(path).read_bytes()
    assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()=='05b2df83f57b03511279772c44e3b0201615df72'
    allowed={('numpy.core.multiarray','_reconstruct'):_reconstruct,('numpy','ndarray'):np.ndarray,('numpy','dtype'):np.dtype}
    ops={'MARK','LIST','GLOBAL','PUT','GET','INT','TUPLE','STRING','REDUCE','BUILD','NONE','APPEND','STOP'}
    for op,arg,_ in pickletools.genops(raw):
        assert op.name in ops,op.name
        if op.name=='GLOBAL':assert tuple(arg.split(' ')) in allowed
    class KernelReader(pickle.Unpickler):
        def find_class(self,m,n):
            if (m,n) not in allowed:raise pickle.UnpicklingError('unexpected class')
            return allowed[(m,n)]
        def persistent_load(self,pid):raise pickle.UnpicklingError('persistent ID rejected')
    a,b,switch=KernelReader(io.BytesIO(raw),encoding='latin1').load()
    assert a.shape==(21,1,32,16) and b.shape==(21,21,32,16) and switch is False
    assert a.dtype==b.dtype==np.dtype('float32') and np.isfinite(a).all() and np.isfinite(b).all()
    return a,b

def probabilities(notes,bpm,weights):
    rate=bpm/60*8
    t0=min(n['onset'] for n in notes)
    st=np.rint([(n['onset']-t0)*rate for n in notes]).astype(int)
    en=np.maximum(st+1,np.rint([(n['offset']-t0)*rate for n in notes]).astype(int)-1)
    p=np.array([n['pitch'] for n in notes],int);assert ((p>=0)&(p<128)).all()
    x=np.zeros((128,max(en)),np.float32)
    for k,s,e in zip(p,st,en):x[k,s:e]=1
    padded=np.pad(x,((0,0),(32,32+(-x.shape[1])%32)))
    w1,w2=[torch.from_numpy(a.copy()).flip(-1,-2) for a in weights]
    out=np.zeros_like(padded);cnt=np.zeros(padded.shape[1],np.float32)
    with torch.inference_mode():
        for i in range(0,padded.shape[1]-63,32):
            z=torch.from_numpy(padded[:,i:i+64])[None,None]
            a=F.conv2d(z,w1);b=torch.sigmoid(F.conv2d(a,w2))
            c=F.conv_transpose2d(b*b*(1-b),w2);d=F.conv_transpose2d(c,w1)
            y=(z*torch.sigmoid(d))[0,0].numpy()
            out[:,i:i+64]+=y;cnt[i:i+64]+=1
    out=out[:,32:32+x.shape[1]]/cnt[32:32+x.shape[1]]
    return np.array([np.median(out[k,s:e]) for k,s,e in zip(p,st,en)])

def select_path(notes,scores):
    u=np.unique(scores)
    if len(u)<2:return [],None,0
    th=float(u[np.argmax(np.diff(u))])
    cand=sorted([(n['onset'],n['offset'],float(p),idx,n) for idx,(n,p) in enumerate(zip(notes,scores)) if p>th],key=lambda a:(a[0],a[1],a[3]))
    if not cand:return [],th,0
    starts=[a[0] for a in cand];dp=np.zeros(len(cand));next_idx=[-1]*len(cand)
    # connect to candidates with nearest onset at or after this note ends
    for i in range(len(cand)-1,-1,-1):
        j=bisect.bisect_left(starts,cand[i][1]-1e-8,lo=i+1)
        dp[i]=cand[i][2]
        if j<len(cand):
            k=bisect.bisect_right(starts,starts[j]+1e-8,lo=j)
            n=j+int(np.argmax(dp[j:k]))
            dp[i]+=dp[n];next_idx[i]=n
    i=int(np.argmax(dp));path=[]
    while i!=-1:
        path.append(cand[i][4]);i=next_idx[i]
    return path,th,len(cand)

if __name__=='__main__':
    model,src,bpm,out=sys.argv[1:5];torch.set_num_threads(2);t=time.monotonic()
    weights=load_weights(model);d=json.load(open(src));res={}
    for name in ['raw','repaired']:
        notes=[n for n in d[name] if n['offset']>n['onset']]
        scores=probabilities(notes,float(bpm),weights);path,th,n=select_path(notes,scores)
        res[name]=path
        print(json.dumps({'branch':name,'detected':len(notes),'above_cluster':n,'path_notes':len(path),'threshold':th,'elapsed_s':round(time.monotonic()-t,2)}),flush=True)
    json.dump(res,open(out,'w'))
