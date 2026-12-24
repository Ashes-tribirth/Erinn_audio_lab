"""Source-role teacher evidence from EXISTING, synchronized authorized stems.

Input manifest lists song families explicitly, preventing clip/mix leakage
across train/validation/test. Source attribution is evidence, not note or
melody truth. Pitched candidate events are never edited or deleted.
By default prints aggregate results only; no source data is shared.
"""
import argparse,hashlib,json,math
from pathlib import Path
from collections import Counter,defaultdict
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly,stft

SR=16000;HOP=160;WIN=2048;FFT=4096
SPLITS={'train','validation','test'}
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def loadwav(path):
    sr,x=wavfile.read(path)
    if x.dtype.kind=='i':x=x.astype(np.float32)/float(max(abs(int(np.iinfo(x.dtype).min)),int(np.iinfo(x.dtype).max)))
    elif x.dtype.kind=='u':x=(x.astype(np.float32)-2**(x.dtype.itemsize*8-1))/2**(x.dtype.itemsize*8-1)
    else:x=x.astype(np.float32)
    if x.ndim>1:x=x.mean(axis=1)
    if sr!=SR:
        g=math.gcd(sr,SR);x=resample_poly(x,SR//g,sr//g)
    return x

def validate_splits(songs):
    families={};hashes={}
    for s in songs:
        fid=s['family_id'];split=s['split']
        if split not in SPLITS:raise ValueError('invalid split')
        if fid in families and families[fid]!=split:raise ValueError('song family leakage: '+fid)
        families[fid]=split
        if s.get('event_audio_sha256'):
            h=s['event_audio_sha256']
            if h in hashes and hashes[h]!=split:raise ValueError('same event audio across splits')
            hashes[h]=split
    return families

def event_envelope(s,actual_audio_sha):
    doc=json.load(open(s['events']))
    if isinstance(doc,list):
        return doc,False,"legacy_or_unbound_event_list"
    if not isinstance(doc,dict) or not isinstance(doc.get('events'),list):
        raise ValueError("event envelope must contain a list")
    ns=doc['events']
    canonical=json.dumps(ns,sort_keys=True,separators=(",",":"),allow_nan=False)
    ok=(doc.get('schema')=='erinn-detection-capture/v1' and
        doc.get('stage')=='raw_detector' and
        bool(doc.get('detector_revision')) and
        doc.get('audio_sha256')==actual_audio_sha and
        doc.get('events_sha256')==hashlib.sha256(canonical.encode()).hexdigest())
    return ns,ok,"capture_binding_verified" if ok else "capture_binding_not_verified"

def load_events(ns):
    out=[]
    for n in ns:
        if n.get('is_drum'):continue
        a=n.get('onset',n.get('start'))
        b=n['offset'] if 'offset' in n else a+n['duration']
        p=int(n['pitch'])
        if a is None or not(0<=a<b and 0<=p<=127):continue
        out.append((float(a),float(b),p,n))
    return out

def spectral(x):
    f,t,z=stft(x,SR,nperseg=WIN,noverlap=WIN-HOP,nfft=FFT)
    return f,t,(np.abs(z)**2).astype(np.float32)

def evidence_arrays(f,powers,pitches):
    # Same pitch/harmonic windows per source; local sidebands compensate broad
    # noise. Harmonic evidence is distinct from fundamental evidence.
    by={}
    for p in pitches:
        hz=440*2**((p-69)/12)
        e=[]
        for h in range(1,9):
            fc=h*hz
            if fc>=SR/2:break
            w=max(SR/FFT*1.5,fc*.022)
            near=np.flatnonzero(np.abs(f-fc)<=w)
            side=np.flatnonzero((np.abs(f-fc)>=2*w)&(np.abs(f-fc)<=4*w))
            if len(near) and len(side):
                vals=np.maximum(powers[:,near,:].mean(axis=1)-powers[:,side,:].mean(axis=1),0)
                e.append(vals)
            else:e.append(np.zeros((len(powers),powers.shape[-1]),np.float32))
        fund=e[0] if e else np.zeros((len(powers),powers.shape[-1]))
        harmonic=sum((v/(i+1) for i,v in enumerate(e[1:],1)),np.zeros_like(fund))
        by[p]=(fund,harmonic)
    return by

def share(a):
    total=a.sum()
    return (a/total) if total>1e-16 else np.zeros_like(a)
def audit(s,private_targets=None):
    mixture=loadwav(s['mixture']);actual_audio_sha=sha(s['mixture']);hash_ok=actual_audio_sha==s.get('event_audio_sha256')
    event_rows,event_bound,binding_status=event_envelope(s,actual_audio_sha)
    labels=[];roles=[];waves=[]
    for stem in s['stems']:
        waves.append(loadwav(stem['wav']));labels.append(stem['source_id'])
        roles.append(None) # Source metadata cannot establish musical melody role.
    if len(set(labels))!=len(labels):raise ValueError('duplicate source id')
    if not waves:raise ValueError('missing stems')
    lengths=[len(w) for w in waves]
    aligned=all(n==len(mixture) for n in lengths)
    # Never silently pad/crop to claim a synchronized teacher.
    if not aligned:raise ValueError(f'PCM length mismatch: mixed={len(mixture)}, stems={lengths}')
    true=s['stem_kind']=='true_synchronized'
    if s.get('derive_residual'):
        if true:raise ValueError('residual source is a prediction, not a true stem')
        waves.append(mixture-sum(waves));labels.append('other_residual_proxy');roles.append(None)
    reconstruction=sum(waves)
    den=np.linalg.norm(mixture)
    scale=float(np.dot(mixture,reconstruction)/max(float(np.dot(reconstruction,reconstruction)),1e-12))
    ratio=float(np.linalg.norm(mixture-scale*reconstruction)/max(den,1e-12))
    corr=float(np.corrcoef(mixture,reconstruction)[0,1]) if den>0 and np.std(reconstruction)>0 else None
    valid_truth=true and hash_ok and event_bound and s.get('mixture_origin')=='local_aligned_stem_sum' and s.get('alignment_verified') is True and den>0 and scale>0 and ratio<=.01
    ns=load_events(event_rows)
    nt=math.ceil(len(mixture)/HOP)+1
    bounds=[(min(nt,math.ceil(a*SR/HOP-1e-9)),min(nt,math.ceil(b*SR/HOP-1e-9))) for a,b,p,n in ns]
    fsum=np.zeros((len(ns),len(labels)),float);hsum=np.zeros_like(fsum)
    # Chunk with STFT window context; avoid materializing every full-length spectrum.
    for i in range(0,nt,2000):
        j=min(nt,i+2000);ctx=max(0,i-8);stop=min(len(mixture),(j+8)*HOP)
        active=[k for k,(l,h) in enumerate(bounds) if l<j and h>i and h>l]
        if not active:continue
        pw=[]
        for wave in waves:
            f,_,z=spectral(wave[ctx*HOP:stop])
            pw.append(z[:,i-ctx:j-ctx])
        ev=evidence_arrays(f,np.stack(pw),{ns[k][2] for k in active})
        for k in active:
            l,h=bounds[k];l=max(l,i)-i;h=min(h,j)-i
            fund,har=ev[ns[k][2]]
            fsum[k]+=fund[:,l:h].sum(axis=1,dtype=float)
            hsum[k]+=har[:,l:h].sum(axis=1,dtype=float)
    eligible_truth=valid_truth and s.get('source_use_verified') is True
    counts=Counter();melody=Counter();matrix=defaultdict(Counter);total_support=np.zeros(len(labels),float)
    for k,(a,b,p,n) in enumerate(ns):
        l,h=bounds[k]
        if h<=l:
            counts['no_frame']+=1;melody['unverified']+=1;continue
        fs=share(fsum[k]);hs=share(hsum[k])
        soft=(fs+hs)/2;total_support+=soft
        # An acoustic source teacher is supported only when independent
        # fundamental and harmonic views agree on a strict majority.
        # Not a learned threshold or claim of exact intended note boundary.
        u=int(fs.argmax());v=int(hs.argmax())
        winner=labels[u] if u==v and fs[u]>.5 and hs[v]>.5 else 'unknown'
        counts[winner]+=1
        if private_targets is not None and eligible_truth:
            # Local-only soft evidence. Unknown rows retained but masked.
            private_targets.append(dict(song_id=s['song_id'],family_id=s['family_id'],
                split=s['split'],event_index=k,source_ids=labels,
                source_probability=soft.tolist(),source_mask=winner!='unknown',
                melody_mask=False))
        declared=n.get('role',n.get('track',str(n.get('program','unknown'))))
        matrix[str(declared)][winner]+=1
        if winner!='unknown':
            role=roles[u]
            if role is None or not valid_truth:melody['unverified']+=1
            else:melody[role]+=1
        else:melody['unverified']+=1
    return dict(song_id=s['song_id'],family_id=s['family_id'],split=s['split'],
                events=len(ns),duration_s=len(mixture)/SR,aligned_length=aligned,
                event_audio_hash_verified=hash_ok,event_origin_bound=event_bound,event_binding_status=binding_status,reconstruction_relative_rms=ratio,reconstruction_gain=scale,
                reconstruction_corr=corr,stem_kind=s['stem_kind'],source_teacher_eligible=eligible_truth,
                source_evidence_counts=dict(counts),melody_role_evidence_counts=dict(melody),
                source_soft_mass={k:float(v) for k,v in zip(labels,total_support)},
                declared_role_vs_source_evidence={k:dict(v) for k,v in matrix.items()},
                removed=0,note='Acoustic attribution evidence only; ambiguous or unverified is never false. Estimated stems cannot be training truth.')
def main():
    p=argparse.ArgumentParser();p.add_argument('manifest',nargs='?');p.add_argument('--self-test',action='store_true');p.add_argument('--private-targets',help='Optional local-only teacher file; never upload or commit');a=p.parse_args()
    if a.self_test:
        healthy=[{'family_id':'A','split':'train'},{'family_id':'B','split':'train'},{'family_id':'C','split':'validation'},{'family_id':'D','split':'test'}]
        assert len(validate_splits(healthy))==4
        try:validate_splits(healthy+[{'family_id':'A','split':'test'}]);raise AssertionError('leakage check failed')
        except ValueError:pass
        try:validate_splits([{'family_id':'A','split':'train','event_audio_sha256':'one'},{'family_id':'B','split':'test','event_audio_sha256':'one'}]);raise AssertionError('hash leakage check failed')
        except ValueError:pass
        print(json.dumps({'metadata_controls':'pass','no_audio_generated':True}));return
    songs=json.load(open(a.manifest))['songs'];validate_splits(songs)
    targets=[] if a.private_targets else None
    res=[audit(s,targets) for s in songs];eligible=defaultdict(set)
    if a.private_targets:
        with open(a.private_targets,'x') as out:json.dump({'private':True,'targets':targets},out)
    for s in res:
        if s['source_teacher_eligible'] and s['events']>0:eligible[s['split']].add(s['family_id'])
    ready=len(eligible['train'])>=2 and len(eligible['validation'])>=1 and len(eligible['test'])>=1
    print(json.dumps({'audit':res,'eligible_families':{k:len(eligible[k]) for k in sorted(SPLITS)},'source_training_gate':ready,
                      'melody_training_gate':'separate annotated phrase labels required; source identity alone is not melody',
                      'trained':False},indent=2,ensure_ascii=False))
if __name__=='__main__':main()

