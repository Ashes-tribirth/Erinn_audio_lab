import numpy as np
from scipy.ndimage import maximum_filter1d,uniform_filter1d
def ridge(x,rate=22050):
    # 20 ms hop, 93 ms Hann frames. Subtract local spectral background.
    hop=round(rate*.02)
    frames=np.lib.stride_tricks.sliding_window_view(np.pad(x,1024),2048)[::hop]
    pitches=np.arange(36,97)
    freq=440*2**((pitches-69)/12)
    out=[]
    for j in range(0,len(frames),128):
        amp=abs(np.fft.rfft(frames[j:j+128]*np.hanning(2048),4096))[:,:1024]
        peaks=np.maximum(0,maximum_filter1d(amp,3,axis=1)-uniform_filter1d(amp,17,axis=1))
        scores=0
        for h in range(1,7):
            bins=np.rint(freq*h*4096/rate).astype(int)
            v=peaks[:,np.minimum(1023,bins)]*(bins<1024)
            if h==1:root=v
            scores+=v**.6/h**.65
        scores*=root**.25
        out.append(scores)
    sal=np.vstack(out)
    return sal/(1e-8+sal.max(axis=1,keepdims=True))
def trace(sal):
    # Two registers estimated from dominant frequencies. Track both.
    p=np.arange(36,97)
    winners=sal.argmax(1)+36
    active=winners[sal.max(1)>.1]
    if len(active)<20:return np.zeros(len(sal),int)
    a,b=np.percentile(active,[20,80])
    for _ in range(8):
        low=active<=(a+b)/2
        if low.all() or not low.any():break
        a,b=active[low].mean(),active[~low].mean()
    split=(a+b)/2 if b-a>=14 else 35
    score=sal.copy()
    score[:,p<split]=0
    score=np.column_stack((score-.36,np.zeros(len(score))))
    dist=np.abs(p[:,None]-p[None,:])
    cost=np.full((62,62),.5)
    cost[:-1,:-1]=np.minimum(1.8,.35+.14*dist)
    np.fill_diagonal(cost,0)
    prev=np.zeros(62)
    back=[]
    for row in score:
        a=prev[:,None]-cost
        back.append(a.argmax(0))
        prev=row+a.max(0)
    k=prev.argmax()
    path=[]
    for parent in back[::-1]:
        path.append(k+36 if k<61 else 0)
        k=parent[k]
    return np.array(path[::-1])
def select(n,path):
 selected=[]
 for x in n:
  a=round(x['start']*50);b=round((x['start']+min(.24,x['duration']))*50)
  v=path[a:b]
  if sum(v==x['pitch'])>=2 or (len(v) and np.median(abs(v-x['pitch']))<=2 and x['duration']>=.08):
   selected.append(x)
 return selected

if __name__=='__main__':
    import json,sys
    # Local-only experiment: 22050 Hz mono float32LE, detected notes JSON.
    x=np.fromfile(sys.argv[1],'<f4')
    with open(sys.argv[2]) as f:
        notes=json.load(f)
    lead=select(notes,trace(ridge(x)))
    ids={id(n) for n in lead}
    json.dump([lead,[n for n in notes if id(n) not in ids]],sys.stdout)
