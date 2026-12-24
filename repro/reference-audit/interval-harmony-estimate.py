"""Private interval-only NNLS harmonic evidence. Chordino not installed.
No note generation, rendering, score input, learning, or reference access.
Fixed half-second bins within caller-supplied time interval; intermediate rows private and never publish. Dictionary is a spectral analysis basis only.
"""
import argparse,json,sys,subprocess
import numpy as np
from scipy.optimize import nnls
from scipy.signal import find_peaks
from pathlib import Path
SR=16000;N=8192;BIN=0.5
parser=argparse.ArgumentParser();parser.add_argument('audio');parser.add_argument('output');parser.add_argument('--start',type=float,default=20);parser.add_argument('--stop',type=float,default=50);args=parser.parse_args();lo,hi=args.start,args.stop
if lo<0 or hi<=lo or abs((hi-lo)/BIN-round((hi-lo)/BIN))>1e-9:raise ValueError('Use positive span in 0.5-second increments')
src=Path(args.audio);out=Path(args.output)
p=subprocess.run(['ffmpeg','-nostdin','-v','error','-ss',str(lo),'-i',str(src),'-t',str(hi-lo),'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True)
x=np.frombuffer(p.stdout,dtype='<f4')
assert len(x)>=SR*(hi-lo)-SR/10
f=np.fft.rfftfreq(N,1/SR)
pitches=np.arange(28,96)
# Analytic fixed dictionary: six harmonics, decaying 1/h, one FFT-bin minimum width.
# This is a numerical basis for analyzing an existing recording, not synthesized music.
D=[]
for pitch in pitches:
 hz=440*2**((pitch-69)/12)
 z=np.zeros(len(f))
 for h in range(1,7):
  target=hz*h
  z+=np.exp(-.5*((f-target)/max(2.0,.004*target))**2)/h
 D.append(z/(np.linalg.norm(z)+1e-12))
D=np.array(D).T
fitmask=(f>=30)&(f<=5000)
D=D[fitmask]
rows=[]
for b in range(round((hi-lo)/BIN)):
 a=int(b*BIN*SR);z=x[a:a+int(BIN*SR)]
 if len(z)<int(BIN*SR):z=np.pad(z,(0,int(BIN*SR)-len(z)))
 spec=np.abs(np.fft.rfft(z*np.hanning(len(z)),n=N))
 weights,_=nnls(D,spec[fitmask])
 chroma=np.array([sum(weights[pitches%12==i]) for i in range(12)])
 total=chroma.sum(); chroma/=max(total,1e-10)
 classes=sorted(range(12),key=lambda i:chroma[i],reverse=True)
 # Every interval gets a best *candidate* 24-class triad; report margin and fit, not a validated chord label.
 choices=sorted([(sum(chroma[i] for i in c),root,quality,c) for root in range(12) for quality,interval in [('maj',4),('min',3)] for c in [(root,(root+interval)%12,(root+7)%12)]],reverse=True)
 best=choices[0]
 peak,_=find_peaks(spec)
 peak=sorted([k for k in peak if 30<=f[k]<=250],key=lambda k:spec[k],reverse=True)[:3]
 bp=[]
 for k in peak:
  y=np.log(np.maximum(spec[k-1:k+2],1e-12));den=y[0]-2*y[1]+y[2]
  delta=.5*(y[0]-y[2])/den if abs(den)>1e-12 else 0
  freq=f[k]+delta*SR/N
  bp.append(round(69+12*np.log2(freq/440)))
 # Diagnostic silence gates are absolute energy, never role label; mixture silence is not accompaniment silence.
 rms=np.sqrt(np.mean(z*z));low_spec=spec[(f>=30)&(f<=250)]
 low_fraction=float(np.sum(low_spec**2)/max(np.sum(spec**2),1e-20))
 rms_db=20*np.log10(max(rms,1e-12));low_db=rms_db+10*np.log10(max(low_fraction,1e-20))
 rows.append({'a':lo+b*BIN,'b':lo+(b+1)*BIN,'candidate_classes':best[3],'chroma_top3':classes[:3],'fit_mass':float(best[0]),'margin':float(best[0]-choices[1][0]),'low_peak_pitches':bp,'rms_db':float(rms_db),'low_rms_proxy_db':float(low_db)})
out.write_text(json.dumps({'schema':'interval-only-private/v1','rows':rows}))
print(json.dumps({'bins':len(rows),'bin_s':BIN,'chord_mass_median':float(np.median([r['fit_mass'] for r in rows])),'chord_margin_median':float(np.median([r['margin'] for r in rows])),'observable_low_bins':sum(bool(r['low_peak_pitches']) for r in rows),'mix_rms_under_minus45_db_bins':sum(r['rms_db']<-45 for r in rows),'low_proxy_under_minus45_db_bins':sum(r['low_rms_proxy_db']<-45 for r in rows)}))
