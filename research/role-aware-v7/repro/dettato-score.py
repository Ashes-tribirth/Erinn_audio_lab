"""Aggregate evidence against same independent contour; it is NOT ground truth."""
import json,sys,math
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly
from essentia.standard import EqualLoudness,PredominantPitchMelodia
src,events=sys.argv[1:3]
sr,x=wavfile.read(src);x=x.astype(np.float32)/32768
g=math.gcd(sr,44100);x=resample_poly(x,44100//g,sr//g).astype(np.float32)
f0,_=PredominantPitchMelodia(sampleRate=44100)(EqualLoudness(sampleRate=44100)(x))
dt=128/44100; ref=np.full(len(f0),-1,dtype=int); v=f0>0; ref[v]=np.rint(69+12*np.log2(f0[v]/440)).astype(int)
d=json.load(open(events))
def score(ns):
    n=sorted(ns,key=lambda a:(a['onset'],a['pitch']))
    occupied=np.zeros(len(ref),dtype=int); match=np.zeros(len(ref),dtype=bool)
    for a in n:
        l=max(0,round(a['onset']/dt));h=min(len(ref),round(a['offset']/dt))
        if h<=l:continue
        occupied[l:h]+=1;match[l:h]|=ref[l:h]==a['pitch']
    # Coverage by union of all notes in a group is optimistic upper bound:
    # simultaneous notes can inflate it. Single-note matching is stricter.
    only=match&(occupied==1)
    return {'notes':len(n),'repeat':sum(p['pitch']==q['pitch'] and q['onset']-p['onset']<=.2500001 for p,q in zip(n,n[1:])),
      'short':sum(p['offset']-p['onset']<=.1250001 for p in n),'reference_voiced_s':float(v.sum()*dt),
      'covered_s':float((occupied>0).sum()*dt),'overlap_s':float((occupied>1).sum()*dt),
      'match_s':float(match.sum()*dt),'single_match_s':float(only.sum()*dt),
      'support':float(match.sum()/max(1,v.sum())),'single_support':float(only.sum()/max(1,v.sum())),
      'unvoiced_covered_s':float(((occupied>0)&~v).sum()*dt),
      'voiced_without_pitch_s':float((v&~match).sum()*dt)}
r={'transcriber':score(d['raw']),'repairer':score(d['repaired']), 'groups':[{'name':g['instrument'],'program':g['program'],**score(g['notes'])} for g in d['groups']]}
print(json.dumps(r,indent=2))
