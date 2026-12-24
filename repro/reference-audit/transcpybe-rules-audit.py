"""Existing PCM transcription only: fixed public transcPybe v1 rules preset, no learned weights. Output aggregate only."""
import sys, json, time, subprocess
from pathlib import Path
import numpy as np
from transcpybe import transcribe_file, TranscriptionConfig
ref_path=Path(sys.argv[1]).resolve(); parser=Path(sys.argv[2]).resolve(); rows=[]; from_s=20; to_s=50
for spec in sys.argv[3:]:
 name, path=spec.split('|',1); t=time.monotonic(); result=transcribe_file(path, TranscriptionConfig(preset='rules',f0_backend='pyin',estimate_tuning=False));
 notes=[(float(n.onset)+from_s,float(n.offset)+from_s,int(n.pitch)) for n in result.notes]; rows.append((name,notes,time.monotonic()-t));print(name,len(notes),'seconds',rows[-1][2],flush=True)
# Reference opened only after all raw transcription.
js='import {readReferenceMML} from '+json.dumps(parser.as_uri())+';import fs from "node:fs";console.log(JSON.stringify(readReferenceMML(fs.readFileSync(process.argv[1],"utf8"))[0]));'
ref=json.loads(subprocess.check_output(['node','--input-type=module','-e',js,str(ref_path)],text=True)); tt=from_s+(np.arange(3000)+.5)/100

def audit(notes, scale):
 r=np.full(len(tt),-1);p=np.full(len(tt),-1)
 for n in ref['notes']:
  a=scale*n['start'];b=a+scale*n['duration'];r[(tt>=a)&(tt<b)]=n['pitch']
 for a,b,m in notes:p[(tt>=a)&(tt<b)]=m
 rv=r>=0; pv=p>=0; exact=p==r; pc=((p-r)%12)==0
 def starts(tol):
  hits=0
  for m in set(r[rv]):
   a=sorted(n['start']*scale for n in ref['notes'] if n['pitch']==m and from_s<=n['start']*scale<to_s);b=sorted(x for x,y,k in notes if k==m and from_s<=x<to_s);i=j=0
   while i<len(a) and j<len(b):
    d=a[i]-b[j]
    if d< -tol:i+=1
    elif d>tol:j+=1
    else:hits+=1;i+=1;j+=1
  return hits
 return {'referenceActiveSeconds':float(rv.sum()/100),'exactPitchSeconds':float((rv&pv&exact).sum()/100),'octaveOnlySeconds':float((rv&pv&~exact&pc).sum()/100),'otherPitchSeconds':float((rv&pv&~pc).sum()/100),'emptySeconds':float((rv&~pv).sum()/100),'referenceRestOccupiedSeconds':float((~rv&pv).sum()/100),'matchStarts50ms':starts(.05),'matchStarts125ms':starts(.125)}
res=[]
for name,notes,secs in rows:
 repeats=0; prev={};last=from_s;gaps=0
 for a,b,p in sorted(notes):
  if p in prev and a-prev[p]<=.25:repeats+=1
  prev[p]=a
  if a>last+.001:gaps+=1
  last=max(last,b)
 if last<to_s-.001:gaps+=1
 res.append({'name':name,'notes':len(notes),'repeat250msSamePitch':repeats,'short125ms':sum(b-a<=.1250001 for a,b,p in notes),'restRuns':gaps,'seconds':secs,'reference82':audit(notes,1),'reference81':audit(notes,ref['initialTempo']/81)})
print(json.dumps({'mode':'rules/pYIN no learned weights, no tuning adjustment','rows':res},indent=2))
