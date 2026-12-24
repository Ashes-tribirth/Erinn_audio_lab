"""Dettato 2.0.1 raw candidate evidence only, for an authorized local excerpt.
No repair, decode, _tracks, role assignment, quantization, score, or external upload.
The raw note tuples and order are required to be identical to the previous raw trial;
probability arrays are hypotheses and may have no observed window at clip boundaries.
"""
import sys,json,time,hashlib,collections
import numpy as np
import torch
from scipy.io import wavfile
from dettato.transcriber import Transcriber
from dettato.grouper import Grouper,retune
from dettato.grouper.core import _Song
from dettato.grouper.instruments import INSTRUMENTS,PROGRAM
torch.set_num_threads(4)
torch.set_num_interop_threads(1)
src,raw_path,dst=sys.argv[1:4]
# Bind the private input to a caller-supplied SHA; no specific recording in code.
expected_clip_sha=sys.argv[4]
sr,pcm=wavfile.read(src)
assert sr==16000 and pcm.dtype==np.int16 and pcm.ndim==1 and len(pcm)>=50*sr
clip=pcm[20*sr:50*sr]
x=clip.astype(np.float32)/32768
clip_sha=hashlib.sha256(clip.astype('<i2').tobytes()).hexdigest()
assert clip_sha==expected_clip_sha
expected=json.load(open(raw_path))
assert len(expected)>0
expected_keys=[(n['onset'],n['offset'],n['pitch']) for n in expected]
assert len(set(expected_keys))==len(expected_keys), 'raw tuples not unique'
t=time.monotonic()
transcriber=Transcriber.from_pretrained('cpu')
grp=Grouper.from_pretrained('cpu')
delta,strength,shift,ratio=retune.ratio(x)
assert shift==0 and ratio==1, 'no tuning adjustments allowed in this same-PCM trial'
print('LOADED',{'seconds':round(time.monotonic()-t,3),'clip_sha256':clip_sha,'tuning_cents':delta,'tuning_strength':strength,'tuning_applied':shift},flush=True)
maps,_,(smaps,sbufs)=transcriber.run(x,hop_frac=.25,batch=1,sub_hop_frac=.5,sub_taps=('hidden','stem'))
raw=transcriber.notes(maps)
keys=[(float(a),float(b),int(p)) for a,b,p in zip(raw['onset'],raw['offset'],raw['pitch'])]
if keys!=expected_keys:
 a,b=collections.Counter(keys),collections.Counter(expected_keys)
 print('RAW_MISMATCH',{'expected':len(expected_keys),'actual':len(keys),'expected_missing':sum((b-a).values()),'unexpected':sum((a-b).values()),'position_mismatch':sum(x!=y for x,y in zip(keys,expected_keys))},flush=True)
 raise RuntimeError('raw differs; no evidence joined')
print('RAW_IDENTICAL',{'count':len(keys),'unique':len(set(keys)),'elapsed_s':round(time.monotonic()-t,3)},flush=True)
# The grouper's official assign_slots sorts by onset/pitch. Retain the inverse permutation.
notes=np.stack([raw['onset'],raw['offset'],raw['pitch'].astype(np.float64)],axis=1)
meta,feat,fsc=grp.features_from_run(smaps,sbufs,notes,transcriber)
order=np.lexsort((notes[:,2],notes[:,0]))
if len(meta)!=len(notes):
 raise RuntimeError('grouper feature row count differs')
expected_meta=notes[order].copy()
expected_meta[:,1]=np.maximum(expected_meta[:,1],expected_meta[:,0]+.02)
expected32=expected_meta.astype(np.float32)
identity_mismatch=int(np.sum(np.any(meta[:,:3]!=expected32,axis=1)))
if identity_mismatch:
 print('FEATURE_ROW_MISMATCH',identity_mismatch,flush=True)
 raise RuntimeError('grouper feature row identity differs; no evidence joined')
# Compute the full-map evidence with the same max/mean definitions as official gather.
def full_evidence(note):
 a,b,p=note; lane=int(p)-21; T=maps['onset'].shape[0]; hop=transcriber.hop
 t0=int(np.clip(round(a/hop),0,T-1))
 te=int(min(T,max(int(np.ceil(b/hop)),t0+1)))
 def val(name):
  m=maps[name][:,lane]
  return m
 def mx3(m,i):
  return float(max(m[np.clip([i-1,i,i+1],0,T-1)]))
 out={}
 for v,suffix in ((1,''),(2,'2')):
  on,fr,off=val('onset'+suffix),val('frame'+suffix),val('offset'+suffix)
  out[f'voice{v}']={'onset_max_pm1':mx3(on,t0),'frame_at_onset':float(fr[t0]),'frame_mean':float(fr[t0:te].mean()),'offset_max_pm1':mx3(off,te-1)}
 return out
print('FEATURES_READY',{'row_count':len(meta),'identity_mismatch':identity_mismatch,'elapsed_s':round(time.monotonic()-t,3)},flush=True)
pred=grp.predict(_Song(x,meta,feat,fsc))
probs=pred['probs']
coverage=np.zeros(len(meta),int)
for _,sel,_,_ in pred['wins']:coverage[sel]+=1
assert probs.shape==(len(meta),len(INSTRUMENTS))
assert np.isfinite(probs).all() and (probs>=0).all()
assert np.allclose(probs[coverage>0].sum(1),1,atol=1e-5)
assert np.all(probs[coverage==0]==0)
# Store original raw tuples in original row order. No note is dropped or adjusted.
rows=[None]*len(notes)
for j,i in enumerate(order):
 i=int(i);a,b,p=keys[i];z=meta[j];pv=probs[j]
 observed=bool(coverage[j])
 if observed:
  ids=np.argsort(-pv,kind='stable')[:2]
  top=[{'instrument':INSTRUMENTS[k],'program':int(PROGRAM[k]),'p':float(pv[k])} for k in ids]
  nz=pv[pv>0].astype(np.float64);entropy=float(-np.sum(nz*np.log(nz)));norm_entropy=entropy/np.log(len(INSTRUMENTS))
 else:
  top=[None,None];entropy=norm_entropy=None
 rows[i]={'raw_id':i,'onset':a,'offset':b,'pitch':p,'raw_conf':float(raw['conf'][i]),'raw_slot':int(raw['slot'][i]),
          'transcriber_full_probs':full_evidence(keys[i]),
          'grouper_feature':{'meta_onset':float(z[0]),'meta_offset':float(z[1]),'meta_pitch':int(round(z[2])),'meta_slot_zero_based':int(round(z[3])),
           'voice1':{'onset_max_pm1':float(z[4]),'frame_at_onset':float(z[6]),'frame_mean':float(z[8]),'offset_max_pm1':float(z[10])},
           'voice2':{'onset_max_pm1':float(z[5]),'frame_at_onset':float(z[7]),'frame_mean':float(z[9]),'offset_max_pm1':float(z[11])}},
          'instrument_probs':pv.tolist() if observed else None,'top1':top[0],'top2':top[1],'entropy_nats':entropy,'entropy_normalized':norm_entropy,
          'grouper_window_count':int(coverage[j]),'instrument_state':'hypothesis_only' if observed else 'unobserved_no_window',
          'role':'unknown','register':'unknown'}
assert all(r is not None for r in rows)
assert [(r['onset'],r['offset'],r['pitch']) for r in rows]==expected_keys
gmeta_shift=np.abs(meta[:,:2].astype(np.float64)-notes[order,:2])
summary={'notes':len(rows),'unique_raw_ids':len({r['raw_id'] for r in rows}),'raw_tuple_mismatches':0,'grouper_identity_mismatches':identity_mismatch,
 'grouper_feature_onset_diff_gt_1us':int((gmeta_shift[:,0]>1e-6).sum()),'grouper_feature_offset_diff_gt_1us':int((gmeta_shift[:,1]>1e-6).sum()),
 'grouper_feature_max_time_roundoff_s':float(gmeta_shift.max()),'grouper_feature_slot_diff_vs_raw':int(sum(r['grouper_feature']['meta_slot_zero_based']!=r['raw_slot']-1 for r in rows)),
 'grouper_observed':int((coverage>0).sum()),'grouper_unobserved':int((coverage==0).sum()),'negative_onset_unobserved':int(sum(r['onset']<0 and not r['grouper_window_count'] for r in rows)),
 'top1_hypothesis_counts':dict(collections.Counter(r['top1']['instrument'] for r in rows if r['top1'] is not None)),
 'top1_p_median':float(np.median([r['top1']['p'] for r in rows if r['top1'] is not None])),
 'entropy_nats_median':float(np.median([r['entropy_nats'] for r in rows if r['entropy_nats'] is not None])),
 'role_unknown':len(rows),'register_unknown':len(rows),'removed':0,'added':0,'changed_raw_tuples':0,'elapsed_s':round(time.monotonic()-t,3)}
data={'coordinate':'clip_local_seconds','source_start_s':20,'source_stop_s':50,'clip_pcm_sha256':clip_sha,'raw_file_sha256':hashlib.file_digest(open(raw_path,'rb'),'sha256').hexdigest(),
      'instrument_vocabulary':INSTRUMENTS,'instrument_programs':PROGRAM.tolist(),'summary':summary,'records':rows}
with open(dst,'w') as f:json.dump(data,f,allow_nan=False)
print('MEASURED',json.dumps(summary),flush=True)
