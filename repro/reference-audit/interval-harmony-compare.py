"""Compare fixed private interval evidence against supplied reference after extraction.
Reference is not ground truth; no alignment fitting, no note synthesis, and no MML output.
N-number convention uses existing verified Mabinogi parser (N+12).
"""
from pathlib import Path
import argparse,json,re,sys,statistics,subprocess
from fractions import Fraction
def ov(n,r):return max(0.,min(n['end'],r['b'])-max(n['start'],r['a']))
def union(a,b):
 cur=a[0] if a else 0;total=0
 for x,y in sorted(b):
  if y<=cur:continue
  total+=y-max(x,cur);cur=y
 return total
def measure(notes,rows,nonN=False):
 count=0.;triad=top=lowcount=low1=low3=lowpc=0.
 for n in notes:
  if nonN and n['n_form']:continue
  for r in rows:
   w=ov(n,r);count+=w
   triad+=w*(n['pitch']%12 in r['candidate_classes']);top+=w*(n['pitch']%12 in r['chroma_top3'])
   if 30<=440*2**((n['pitch']-69)/12)<=250:
    lowcount+=w;lp=r['low_peak_pitches']
    low1+=w*bool(lp and n['pitch']==lp[0]);low3+=w*(n['pitch'] in lp);lowpc+=w*(n['pitch']%12 in [p%12 for p in lp])
 def rate(k,d):return round(k/d,4) if d else None
 return {'note_seconds':round(count,3),'triad_class_supported':rate(triad,count),'top3_chroma_supported':rate(top,count),'low_note_seconds':round(lowcount,3),'low_exact_peak1_supported':rate(low1,lowcount),'low_exact_peak3_supported':rate(low3,lowcount),'low_class_peak3_supported':rate(lowpc,lowcount)}
parser=argparse.ArgumentParser();parser.add_argument('fixed_evidence');parser.add_argument('reference');parser.add_argument('reference_reader',help='path to vetted Mabinogi MML parser exporting readReferenceMML');args=parser.parse_args()
fixed=json.load(open(args.fixed_evidence));rows=fixed['rows']
s=Path(args.reference).read_text(encoding='utf-8-sig').strip();assert s[:4].upper()=='MML@' and s[-1]==';';lanes=s[4:-1].split(',');assert 2<=len(lanes)<=6
# Established Mabinogi parser verified by Muse, including dotted L and numeric N (+12).
js="import {readReferenceMML} from "+json.dumps(Path(args.reference_reader).resolve().as_uri())+";let s='';for await(const c of process.stdin)s+=c;console.log(JSON.stringify(readReferenceMML(s)));"
parsed=json.loads(subprocess.check_output(['node','--input-type=module','-e',js],input=s,text=True))
parts=[[{'start':n['start'],'end':n['start']+n['duration'],'pitch':n['pitch'],'n_form':False} for n in p['notes']] for p in parsed]
acc=[n for l in parts[1:] for n in l];low=[n for n in acc if 30<=440*2**((n['pitch']-69)/12)<=250]
def silence(notes,kind):
 rests=under=0.
 for r in rows:
  active=union([r['a']],[(max(n['start'],r['a']),min(n['end'],r['b'])) for n in notes if ov(n,r)>0])
  dur=r['b']-r['a']-active;rests+=dur;under+=dur*(r[kind]<-45)
 return {'reference_rest_seconds':round(rests,3),'rest_seconds_with_signal_below_minus45db_proxy':round(under,3)}
out={'span_seconds':[round(p['duration'],3) for p in parsed],'accompaniment':measure(acc,rows),
'accompaniment_lanes':[dict(measure(l,rows),pitch_median=statistics.median([n['pitch'] for n in l if rows[0]['a']<=n['start']<rows[-1]['b']]) if any(rows[0]['a']<=n['start']<rows[-1]['b'] for n in l) else None,active_events=sum(any(ov(n,r)>0 for r in rows) for n in l)) for l in parts[1:]],
'accompaniment_silence_vs_mix':silence(acc,'rms_db'),'low_reference_silence_vs_low_mix':silence(low,'low_rms_proxy_db')}
print(json.dumps(out,indent=2))
