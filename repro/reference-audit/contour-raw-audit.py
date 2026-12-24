"""Private raw candidate evidence versus independent mixed-audio predominant pitch proxy.
No contour truth assumption, no notes created, no selection or edits, aggregate only.
"""
import argparse,json,subprocess,numpy as np
from essentia.standard import EqualLoudness,PredominantPitchMelodia
p=argparse.ArgumentParser();p.add_argument('audio');p.add_argument('start',type=float);p.add_argument('end',type=float);p.add_argument('sources',nargs='+');a=p.parse_args()
# Match prior Melodia default: 44.1k mono, equal loudness, hop 128; use existing source audio only.
sr=44100;raw=subprocess.check_output(['ffmpeg','-v','error','-ss',str(a.start),'-i',a.audio,'-t',str(a.end-a.start),'-ac','1','-ar',str(sr),'-f','s16le','-'])
x=np.frombuffer(raw,dtype='<i2').astype('float32')/32768
f0,_=PredominantPitchMelodia(sampleRate=sr)(EqualLoudness(sampleRate=sr)(x));step=128/sr
ref=np.full(len(f0),-1,dtype=int);valid=f0>0;ref[valid]=np.rint(69+12*np.log2(f0[valid]/440)).astype(int)
out={'interval':[a.start,a.end],'voiced_s':float(valid.sum()*step),'measurements':[]}
for spec in a.sources:
 name,off,path=spec.split('|');offset=float(off);doc=json.load(open(path));notes=doc if isinstance(doc,list) else doc.get('events',doc.get('notes',[]))
 N=len(ref);pool=[set() for _ in range(N)];ncount=0
 for q in notes:
  if q.get('is_drum'):continue
  start=q.get('start',q.get('onset'))+offset-a.start;end=start+q.get('duration',q.get('offset',0)-q.get('onset',0))
  if end<=0 or start>=a.end-a.start:continue
  ncount+=1;lo=max(0,int(np.ceil(start/step-.5)));hi=min(N,int(np.ceil(end/step-.5)))
  for i in range(lo,hi):pool[i].add(q['pitch'])
 exact=octonly=other=empty=0
 for i,v in enumerate(ref):
  if v<0:continue
  if v in pool[i]:exact+=1
  elif any((v-n)%12==0 for n in pool[i]):octonly+=1
  elif pool[i]:other+=1
  else:empty+=1
 out['measurements'].append({'name':name,'events_overlapping':ncount,'exact_s':exact*step,'octave_only_s':octonly*step,'other_pitch_s':other*step,'no_candidate_s':empty*step,'support':exact/max(1,valid.sum()),'mean_simultaneous_pitches':sum(len(p) for p in pool)/N})
print(json.dumps(out,indent=2))
