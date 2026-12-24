"""Local-only factorized evidence extraction from existing authorized recording and detector events.
No generating/adding/removing/retiming notes. Detector's predicted program is metadata, never a teacher.
Private feature output is never for export. No scores read.
"""
import argparse, hashlib, json, pathlib
import numpy as np
from scipy.io import wavfile
p=argparse.ArgumentParser();p.add_argument('wav');p.add_argument('raw');p.add_argument('out');a=p.parse_args()
sr,s=wavfile.read(a.wav)
if s.ndim!=1 or sr!=16000 or s.dtype!=np.int16:raise ValueError('Require identical audited 16kHz mono PCM')
x=s.astype(np.float32)/32768
doc=json.load(open(a.raw));raw=doc if isinstance(doc,list) else doc['events']
ev=[dict(id=i,pitch=int(n['pitch']),start=float(n.get('start',n.get('onset'))),end=float(n.get('offset',n.get('start',0)+n.get('duration',0))),predicted_program=n.get('program')) for i,n in enumerate(raw) if not n.get('is_drum',False)]
if any(not np.isfinite([e['start'],e['end']]).all() or e['end']<=e['start'] or e['pitch']<0 or e['pitch']>127 for e in ev):raise ValueError('Invalid detector event')
# Fixed 20ms hop, 2048 Hann. Work in bounded blocks, only evidence derived from input.
hop=320;win=2048;count=len(x)//hop+1
pad=np.pad(x,(win//2,win//2));freq=np.fft.rfftfreq(win,1/sr);window=np.hanning(win).astype(np.float32)
spectral=np.zeros((count,len(freq)),np.float32)
rms=np.zeros(count,np.float32)
for lo in range(0,count,256):
 idx=np.arange(lo,min(count,lo+256))*hop;frames=pad[idx[:,None]+np.arange(win)]
 rms[lo:lo+len(idx)]=np.sqrt(np.mean(frames**2,axis=1));spectral[lo:lo+len(idx)]=np.abs(np.fft.rfft(frames*window,axis=1))
mass=spectral.sum(axis=1);norm=spectral/np.maximum(mass[:,None],1e-7)
centroid=(norm @ freq)/sr
flux=np.r_[0,np.maximum(np.diff(norm,axis=0),0).sum(axis=1)]
starts=np.array([e['start'] for e in ev]);ends=np.array([e['end'] for e in ev]);pitches=np.array([e['pitch'] for e in ev])
def harmonic_ratio(seg,pitch):
 f=440*2**((pitch-69)/12);out=[]
 for harmonic in range(1,7):
  q=f*harmonic
  if q>=sr/2:out.append(0.);continue
  k=int(round(q*win/sr));out.append(float(np.median(seg[:,max(0,k-1):k+2].sum(axis=1))))
 return out
rows=[]
for i,e in enumerate(ev):
 lo=max(0,min(count-1,int(e['start']*sr/hop)));hi=max(lo+1,min(count,int(np.ceil(e['end']*sr/hop))))
 seg=norm[lo:hi];h=harmonic_ratio(seg,e['pitch']);duration=e['end']-e['start']
 overlaps=(starts<e['end'])&(ends>e['start']);others=overlaps.copy();others[i]=False
 # role features use contextual evidence, never an absolute pitch cutoff or a model's source ID as truth.
 rel=e['pitch']-float(np.median(pitches[overlaps]));prev=np.flatnonzero((ends<=e['start'])&(ends>=e['start']-1))
 next_=np.flatnonzero((starts>=e['end'])&(starts<=e['end']+1))
 nearprev=min([abs(e['pitch']-pitches[j]) for j in prev],default=48);nearnext=min([abs(e['pitch']-pitches[j]) for j in next_],default=48)
 density=np.count_nonzero((starts>=e['start']-.5)&(starts<e['start']+.5))
 # Independent octave evidence only: never changes original pitch. Register requires authored paired target labels.
 octs=[sum(harmonic_ratio(seg,e['pitch']+shift)[:3]) if 0<=e['pitch']+shift<=127 else 0. for shift in [-24,-12,0,12,24]]
 source=[float(np.log1p(1000*np.median(rms[lo:hi]))),float(np.median(centroid[lo:hi])),float(np.max(flux[lo:min(hi,lo+3)])),float(np.median(flux[lo:hi])),*h,float(np.log1p(duration))]
 role=[float(np.log1p(duration)),rel,float(others.sum()),float(density),float(nearprev),float(nearnext),float(np.median(rms[lo:hi])),float(sum(h))]
 register=[float(e['pitch']),rel,*octs]
 rows.append({'event_id':e['id'],'source_features':source,'role_features':role,'register_features':register,'detector_predicted_program':e['predicted_program'],'source_label':None,'role_label':None,'register_label':None})
out={'schema':'erinn.factorized-evidence/v1','input_sha256':hashlib.sha256(pathlib.Path(a.wav).read_bytes()).hexdigest(),'raw_sha256':hashlib.sha256(pathlib.Path(a.raw).read_bytes()).hexdigest(),'labels':'unverified; none assigned','rows':rows}
pathlib.Path(a.out).write_text(json.dumps(out,separators=(',',':')))
print(json.dumps({'events':len(rows),'source_features':len(rows[0]['source_features']),'role_features':len(rows[0]['role_features']),'register_features':len(rows[0]['register_features']),'verified_source':0,'verified_role':0,'verified_register':0,'events_deleted':0,'events_added':0}))
