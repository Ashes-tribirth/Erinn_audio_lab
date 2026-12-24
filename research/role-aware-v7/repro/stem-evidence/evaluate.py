"""Aggregate-only evidence audit for an existing, authorized recording.

Input must be an isolated source stem, or a mixed source explicitly labelled
as such. Do not call mixed-source pitch agreement a lead accuracy measure.
Candidate note events must be from the same time-aligned recording. Never
export individual pitch/time arrays or audio. Does not change note events.

YIN-type periodicity and RMS/flux provide independent acoustic *evidence*,
not an annotated score. Thresholds are fixed sensitivity bands, not tuned.
"""
import argparse,json,math
import numpy as np
from scipy.io import wavfile
from scipy.signal import resample_poly,find_peaks

def runs(mask):
    edge=np.diff(np.r_[False, mask, False].astype(np.int8))
    return np.flatnonzero(edge==1),np.flatnonzero(edge==-1)

def audio_frame_evidence(wav):
    fs,x=wavfile.read(wav)
    if x.dtype.kind=='i': x=x.astype(np.float32)/max(abs(np.iinfo(x.dtype).min),np.iinfo(x.dtype).max)
    elif x.dtype.kind=='u': x=(x.astype(np.float32)-2**(x.dtype.itemsize*8-1))/2**(x.dtype.itemsize*8-1)
    else: x=x.astype(np.float32)
    if x.ndim>1: x=x.mean(axis=1)
    if fs!=16000:
        g=math.gcd(fs,16000);x=resample_poly(x,16000//g,fs//g)
    hop=160; win=1024; n=len(x)//hop; x=x[:n*hop]
    if n<10: raise ValueError('At least 0.1 sec PCM required')
    rms=np.sqrt(np.mean(x.reshape(n,hop)**2,axis=1))
    rmsdb=20*np.log10(np.maximum(rms,1e-12))
    padded=np.pad(x,(win//2,win//2)); frames=np.lib.stride_tricks.sliding_window_view(padded,win)[hop//2::hop][:n]
    # Exact squared-difference YIN CMNDF, 64ms analysis, lag 13..320.
    # Autocorrelation via FFT, norm from both lagged windows, no learned prior.
    low,high=13,320; lags=np.arange(1,high+1)
    cmnd=np.empty((n,high+1),np.float32);flux=np.empty(n,np.float32)
    last=None
    for i in range(0,n,256):
        f=frames[i:i+256].copy(); f-=f.mean(axis=1,keepdims=True)
        sq=np.pad(np.cumsum(f*f,axis=1),((0,0),(1,0)))
        ac=np.fft.irfft(np.abs(np.fft.rfft(f,2048,axis=1))**2,2048,axis=1)[:,1:high+1]
        diff=np.maximum(sq[:,win-lags]+sq[:,-1,None]-sq[:,lags]-2*ac,0)
        cmnd[i:i+len(f),0]=1
        den=np.cumsum(diff,axis=1)
        cmnd[i:i+len(f),1:]=np.where(den>1e-12,diff*lags/np.maximum(den,1e-12),1.)
        mag=np.log1p(np.abs(np.fft.rfft(f*np.hanning(win),axis=1))*20)
        prev=np.concatenate([mag[:1] if last is None else last,mag[:-1]],axis=0)
        flux[i:i+len(f)]=np.maximum(mag-prev,0).mean(axis=1);last=mag[-1:]
    return rmsdb,cmnd,flux

def pitch_for(cmnd,tol):
    # First local minimum below specified threshold; absence means unknown.
    c=cmnd[:,13:320]; local=(c<=cmnd[:,12:319])&(c<cmnd[:,14:321])&(c<tol)
    ok=local.any(axis=1); lag=local.argmax(axis=1)+13
    midi=np.full(len(c),-1,dtype=int)
    midi[ok]=np.rint(69+12*np.log2(16000/lag[ok]/440)).astype(int)
    return midi,ok

def trajectory_stats(midi,periodic):
    # Runs of high-periodicity frames, not note events. No gap filling.
    a,b=runs(periodic); lengths=b-a
    strict=[]; tolerance=[]
    for l,h in zip(a,b):
        seg=midi[l:h]
        edges=np.flatnonzero(np.diff(seg)!=0)+1
        strict.extend(np.diff(np.r_[0,edges,len(seg)]).tolist())
        k=0
        for j in range(1,len(seg)):
            if abs(seg[j]-seg[k])>1:
                tolerance.append(j-k);k=j
        tolerance.append(len(seg)-k)
    def summary(x):
        x=np.asarray(x)
        return {'count':int(len(x)),'median_s':float(np.median(x)*.01) if len(x) else None,
                'at_least_130ms':int((x>=13).sum()),'at_least_250ms':int((x>=25).sum()),
                'at_least_500ms':int((x>=50).sum()),'total_s':float(x.sum()*.01)}
    return {'periodic_runs':summary(lengths),'exact_midi_runs':summary(strict),'within_one_semitone_runs':summary(tolerance)}

def stats(rmsdb,cmnd,flux,notes=None,block_seconds=None):
    n=len(rmsdb); out=[]
    occ=None; repeats=[]
    if notes is not None:
        occ=np.full(n,-1,dtype=int)
        events=sorted(notes,key=lambda e:(e[0],e[2]))
        for a,b,p in events:
            if not (0<=a<b and 0<=p<=127):raise ValueError('Invalid event')
            l=max(0,round(a*100));h=min(n,round(b*100))
            if h>l:occ[l:h]=np.where(occ[l:h]!=-1,-2,p)
        for q,e in zip(events,events[1:]):
            if q[2]==e[2] and 0<e[0]-q[0]<=.2500001:repeats.append(e)
    for db in [-50,-45,-40,-35]:
        audible=rmsdb>=db;a,b=runs(~audible);g=(b-a)>=13
        for tol in [.10,.20]:
            midi,ok=pitch_for(cmnd,tol);periodic=ok&audible
            row=dict(dbfs=db,yin_threshold=tol,duration_s=n*.01,audible_s=float(audible.sum()*.01),
                     confidently_periodic_s=float(periodic.sum()*.01),
                     audible_unclassified_s=float((audible&~periodic).sum()*.01),
                     quiet_gap_ge_125ms_count=int(g.sum()),quiet_gap_ge_125ms_s=float((b[g]-a[g]).sum()*.01),
                     trajectory=trajectory_stats(midi,periodic))
            if notes is not None:
                # No candidate 'note-on' confidence assigned from quiet frames.
                # Spectral flux is a sensitivity analysis, not ground truth.
                present=occ!=-1; match=periodic&(occ==midi)
                row.update(candidate_s=float(present.sum()*.01),
                    candidate_overlapping_s=float((occ==-2).sum()*.01),
                    periodic_missing_s=float((periodic&~present).sum()*.01),
                    periodic_wrong_or_overlapped_s=float((periodic&present&~match).sum()*.01),
                    periodic_match_s=float(match.sum()*.01),
                    candidate_quiet_s=float((~audible&present).sum()*.01),
                    candidate_audible_unclassified_s=float((audible&~periodic&present).sum()*.01),
                    quiet_gaps_fully_filled=int(sum(bool(present[l:h].all()) for l,h in zip(a[g],b[g]))),
                    repeat_total=len(repeats))
                # +/-50ms around actual candidate starts, with a match
                # only counted if the isolated source periodic pitch also agrees.
                att=[]
                for start,_,p in repeats:
                    center=round(start*100);l=max(0,center-5);h=min(n,center+6)
                    if h<=l:continue
                    hit=(periodic[l:h]&(midi[l:h]==p))
                    att.append((float(np.max(flux[l:h])),bool(hit.any())))
                for pct in [90,95,98]:
                    threshold=float(np.percentile(flux,pct)); row[f'repeat_flux{pct}_and_pitch_evidence']=int(sum(f>=threshold and pitch for f,pitch in att))
            # Optional coarse coverage totals (minimum block size 10 s).
            # No per-frame mask, pitch IDs, timestamped events or actual note list.
            if block_seconds is not None:
                k=int(block_seconds*100)
                row['blocks']=[{'index':i//k,'frames':min(k,n-i),'audible_frames':int(audible[i:i+k].sum()),
                                'periodic_frames':int(periodic[i:i+k].sum()),
                                **({'candidate_frames':int(present[i:i+k].sum())} if notes is not None else {})}
                               for i in range(0,n,k)]
            out.append(row)
    peaks=[]
    for pct in [90,95,98]:
        t=float(np.percentile(flux,pct)); idx,_=find_peaks(flux,height=t,distance=3)
        peaks.append({'percentile':pct,'count':len(idx)})
    return {'sensitivity':out,'flux_peaks':peaks,'deletions':0,'note':'isolated source evidence is not an annotated score; unclassified is not false'}

def main():
    p=argparse.ArgumentParser();p.add_argument('wav');p.add_argument('--kind',required=True,choices=['isolated-stem','mixed-proxy']);p.add_argument('--notes');p.add_argument('--program',type=int);p.add_argument('--self-test',action='store_true');p.add_argument('--block-seconds',type=int,choices=[10,20,30,60]);a=p.parse_args()
    if a.self_test:
        # Pure feature-array test; no synthesized audio or generated score.
        rms=np.array([-60]*20+[-15]*30+[-60]*20,float);c=np.ones((70,321));c[20:50,50]=.05;f=np.zeros(70)
        r=stats(rms,c,f,[(.2,.5,round(69+12*np.log2(320/440)))])['sensitivity'][0]
        assert r['trajectory']['exact_midi_runs']['at_least_250ms']==1
        assert r['quiet_gap_ge_125ms_count']==2 and abs(r['periodic_match_s']-.3)<1e-8 and r['periodic_missing_s']==0
        print(json.dumps({'feature_test':'pass','no_audio_generated':True}));return
    notes=None
    if a.notes:
        raw=json.load(open(a.notes));notes=[]
        for e in raw:
            if e.get('is_drum') or (a.program is not None and e.get('program')!=a.program):continue
            start=float(e.get('onset',e.get('start')))
            end=float(e['offset']) if 'offset' in e else start+float(e['duration'])
            notes.append((start,end,int(e['pitch'])))
    rms,cmnd,flux=audio_frame_evidence(a.wav)
    result=stats(rms,cmnd,flux,notes,a.block_seconds);result['input_kind']=a.kind
    print(json.dumps(result,ensure_ascii=False,indent=2))
if __name__=='__main__': main()
