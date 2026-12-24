"""Independent predominant-contour evidence + reference activity comparison, aggregate only.
Reference arranged MML activity is not actual source silence. Unknown is never deletion.
No model training, threshold search, role assignment, pitch change or note generation.
"""
import argparse,json,subprocess,numpy as np
from essentia.standard import EqualLoudness,PredominantPitchMelodia
p=argparse.ArgumentParser();p.add_argument('audio');p.add_argument('raw');p.add_argument('ref_json');p.add_argument('start',type=float);p.add_argument('end',type=float);p.add_argument('offset',type=float);p.add_argument('out');a=p.parse_args()
sr=44100;step=128/sr;x=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-ss',str(a.start),'-i',a.audio,'-t',str(a.end-a.start),'-ac','1','-ar',str(sr),'-f','s16le','-']),dtype='<i2').astype('float32')/32768
f0,confidence=PredominantPitchMelodia(sampleRate=sr)(EqualLoudness(sampleRate=sr)(x))
N=len(f0);ref=np.full(N,-1,dtype=int);proxy=np.full(N,-1,dtype=int);proxy[f0>0]=np.rint(69+12*np.log2(f0[f0>0]/440)).astype(int)
def bounds(start,end):
 return max(0,min(N,int(np.ceil((start-a.start)/step-.5)))),max(0,min(N,int(np.ceil((end-a.start)/step-.5))))
r=json.load(open(a.ref_json))
for n in r['notes']:
 lo,hi=bounds(n['start'],n['start']+n['duration']);ref[lo:hi]=n['pitch']
doc=json.load(open(a.raw));events=doc if isinstance(doc,list) else doc['events'];ev=[];pool=[set() for _ in range(N)]
for i,n in enumerate(events):
 if n.get('is_drum'):continue
 s=n.get('start',n.get('onset'))+a.offset;d=n.get('duration',n.get('offset',0)-n.get('onset',0));e=s+d
 lo,hi=bounds(s,e)
 if hi<=lo:continue
 pitch=n['pitch'];rp=ref[lo:hi];pp=proxy[lo:hi];den=hi-lo
 ev.append({'id':i,'onset':s,'offset':e,'pitch':pitch,'reference_supported_fraction':float((rp==pitch).sum()/den),'predominant_pitch_support_fraction':float((pp==pitch).sum()/den),'predominant_pitchclass_support_fraction':float(((pp>=0)&((pp-pitch)%12==0)).sum()/den),'proxy_voiced_fraction':float((pp>=0).sum()/den),'role':'unknown','register':'unknown'})
 for k in range(lo,hi):pool[k].add(pitch)
# No zero/low score means an incorrect event. Reference is comparative playable MML only.
def stats(rows):
 return {k:{'median':float(np.median([r[k] for r in rows])),'mean':float(np.mean([r[k] for r in rows]))} for k in ['predominant_pitch_support_fraction','predominant_pitchclass_support_fraction','proxy_voiced_fraction']} if rows else {}
pos=[e for e in ev if e['reference_supported_fraction']>0];un=[e for e in ev if e['reference_supported_fraction']==0]
voiced=proxy>=0;active=ref>=0;silent=~active
out={'interval':[a.start,a.end],'candidate_events':len(ev),'reference_supported_events':len(pos),'other_not_truth_labeled_events':len(un),'reference_sounding_s':float(active.sum()*step),'reference_rest_s':float(silent.sum()*step),'proxy_voiced_during_reference_sounding_s':float((voiced&active).sum()*step),'proxy_voiced_during_reference_rest_s':float((voiced&silent).sum()*step),'proxy_not_voiced_during_reference_sounding_s':float((~voiced&active).sum()*step),'proxy_not_voiced_during_reference_rest_s':float((~voiced&silent).sum()*step),'raw_activity_during_reference_rest_s':float(sum(bool(p) and ref[i]<0 for i,p in enumerate(pool))*step),'ref_supported_subset':stats(pos),'other_subset_not_error':stats(un),'role_labels_applied':0,'register_changes':0,'events_deleted':0}
# Private evidence only, retained for joining with separate source/voice models; never exported.
json.dump({'interval':[a.start,a.end],'rows':ev,'ref_activity_s':out['reference_sounding_s']},open(a.out,'w'))
print(json.dumps(out,indent=2))
