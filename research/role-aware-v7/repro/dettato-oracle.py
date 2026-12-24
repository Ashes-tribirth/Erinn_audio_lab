"""Diagnostic non-overlapping upper bound on already-detected note events.
Reference contour is a proxy, not annotation. Never use this path as claimed
ground truth or an automatic production selection. Only local existing source.
"""
import sys,json,math,bisect
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
from essentia.standard import EqualLoudness,PredominantPitchMelodia
src,events,destination=sys.argv[1:4]
sr,x=wavfile.read(src);x=x.astype(np.float32)/32768;g=math.gcd(sr,44100);x=resample_poly(x,44100//g,sr//g).astype(np.float32)
f0,_=PredominantPitchMelodia(sampleRate=44100)(EqualLoudness(sampleRate=44100)(x))
step=128/44100; contour=np.full(len(f0),-1,dtype=int);v=f0>0;contour[v]=np.rint(69+12*np.log2(f0[v]/440)).astype(int)
data=json.load(open(events))
def choose(ns):
    a=[]
    for n in ns:
        l=max(0,round(n['onset']/step));h=min(len(v),round(n['offset']/step))
        if h<=l or n['offset']<=n['onset']:continue
        m=int((contour[l:h]==n['pitch']).sum())
        if m:a.append((n['offset'],n['onset'],m,h-l,n))
    a.sort(key=lambda z:(z[0],z[1],z[4]['pitch']))
    ends=[z[0] for z in a];dp=[(0,0,0)];back=[]
    for i,(en,st,m,l,n) in enumerate(a):
        j=bisect.bisect_right(ends,st+1e-8,hi=i);yes=(dp[j][0]+m,dp[j][1]-(l-m),dp[j][2]-1)
        if yes>dp[-1]: dp.append(yes);back.append((j,True))
        else:dp.append(dp[-1]);back.append((i,False))
    i=len(a);path=[]
    while i:
        j,take=back[i-1]
        if take:path.append(a[i-1][4])
        i=j
    path.sort(key=lambda n:n['onset'])
    r={'notes':len(path),'repeat':sum(p['pitch']==q['pitch'] and q['onset']-p['onset']<=.2500001 for p,q in zip(path,path[1:])),
       'short':sum(p['offset']-p['onset']<=.1250001 for p in path),'match_s':float(dp[-1][0]*step),
       'support':float(dp[-1][0]/max(1,v.sum())),'duration_s':sum(n['offset']-n['onset'] for n in path)}
    return r,[{'pitch':n['pitch'],'start':n['onset'],'duration':n['offset']-n['onset'],'velocity':.7,'track':'lead instrument'} for n in path]
for name,arr in [('raw',data['raw']),('repaired',data['repaired'])]+[(str(g['instrument']),g['notes']) for g in data['groups']]:
    r,path=choose(arr);r['name']=name
    print(json.dumps(r),flush=True)
    json.dump(path,open(destination+'.'+name+'.private.json','w'))
