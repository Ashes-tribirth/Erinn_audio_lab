"""Compare separated existing-audio component activity vs existing score rests.
Aggregate only; no event or score output; reference opened after separation.
RMS thresholds are descriptive sensitivity points, never candidate-selection rules."""
import sys,json,subprocess,numpy as np
from pathlib import Path
from scipy.io import wavfile
if len(sys.argv)!=8:raise SystemExit('usage: mix.wav vocal.wav residual.wav reference.mml reference-reader.mjs clipStart alternateTempo')
mixPath,vocPath,resPath,refPath,parserPath,start,alt=sys.argv[1:];start=float(start);alt=float(alt)
def read(p):
 sr,x=wavfile.read(p)
 if x.dtype.kind in 'iu': x=x.astype(np.float64)/max(abs(np.iinfo(x.dtype).min),np.iinfo(x.dtype).max)
 else:x=x.astype(np.float64)
 if x.ndim==1:x=x[:,None]
 hop=round(sr*.01)
 n=len(x)//hop
 rms=np.sqrt(np.mean(x[:n*hop].reshape(n,hop,-1)**2,axis=(1,2)))
 return sr,rms
sr,mix=read(mixPath);sv,voc=read(vocPath);sq,res=read(resPath)
assert sr==sv==sq and len(mix)==len(voc)==len(res)
# Reference is loaded only after the signal summaries exist, and never affects inference.
uri=Path(parserPath).resolve().as_uri()
js='import {readReferenceMML} from '+json.dumps(uri)+';import fs from "node:fs";console.log(JSON.stringify(readReferenceMML(fs.readFileSync(process.argv[1],"utf8"))));'
ref=json.loads(subprocess.check_output(['node','--input-type=module','-e',js,refPath],text=True))[0]
t=start+(np.arange(len(mix))+.5)*.01
def median(a):return float(np.median(a)) if len(a) else None
def db(a):return 20*np.log10(np.maximum(a,1e-12))
def region(mask):
 return {'seconds':float(mask.sum()/100),'mix_rms_db_median':median(db(mix[mask])),
 'vocal_rms_db_median':median(db(voc[mask])),'residual_rms_db_median':median(db(res[mask])),
 'vocal_to_mix_energy_ratio_median':median((voc[mask]/np.maximum(mix[mask],1e-12))**2),
 'relative_vocal_level_db_median':median(db(voc[mask]/np.maximum(mix[mask],1e-12))),
 'vocal_below_dbfs_s':{str(th):float(np.sum(mask & (db(voc)<th))/100) for th in [-50,-45,-40,-35]},
 'mix_below_dbfs_s':{str(th):float(np.sum(mask & (db(mix)<th))/100) for th in [-50,-45,-40,-35]}}
def audit(ratio):
 active=np.zeros(len(t),dtype=bool)
 for n in ref['notes']:
  if n['velocity']>0:active |= (t>=ratio*n['start'])&(t<ratio*(n['start']+n['duration']))
 starts=np.flatnonzero(np.diff(np.r_[False,~active,False].astype(int))==1);ends=np.flatnonzero(np.diff(np.r_[False,~active,False].astype(int))==-1)
 rests=[(a,b) for a,b in zip(starts,ends) if b-a>=13]
 stats={}
 for th in [-50,-45,-40,-35]:
  q=db(voc)<th
  stats[str(th)]={'runs_fully_below':int(sum(q[a:b].all() for a,b in rests)),'runs_any_above':int(sum((~q[a:b]).any() for a,b in rests))}
 return {'native_or_alternate_bpm':ref['initialTempo']/ratio,'active':region(active),'rest':region(~active),'rest_runs_at_least_130ms':len(rests),'run_stats':stats}
print(json.dumps({'sample_rate':sr,'clip_s':len(t)*.01,'native':audit(1),'alternate':audit(ref['initialTempo']/alt),'reference_is_not_truth':True},indent=2))
