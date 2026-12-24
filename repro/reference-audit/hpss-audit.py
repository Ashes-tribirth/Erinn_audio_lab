"""Fixed median-filter harmonic/percussive split, from existing user audio only.
Same documented HPSS defaults (2048 FFT, hop 512, kernel 31, power 2, margin 1). No training, no note synthesis.
"""
import subprocess,sys,time,json
import numpy as np
from scipy.signal import stft,istft
from scipy.ndimage import median_filter
from scipy.io.wavfile import write
source=sys.argv[1];start=float(sys.argv[2]);duration=float(sys.argv[3]);sr=44100;n=int(duration*sr)
pcm=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-ss',str(start),'-i',source,'-t',str(duration),'-ar',str(sr),'-ac','2','-f','f32le','-']),np.float32).reshape(-1,2).copy();assert len(pcm)==n
harmonic=[];percussive=[];t=time.monotonic()
for x in pcm.T:
 f,tm,z=stft(x,fs=sr,nperseg=2048,noverlap=1536,window='hann',boundary='zeros',padded=True)
 a=np.abs(z); hm=median_filter(a,size=(1,31),mode='reflect'); pm=median_filter(a,size=(31,1),mode='reflect');den=hm*hm+pm*pm
 mask=np.divide(hm*hm,den,out=np.full_like(den,.5),where=den>0)
 for result,m in [(harmonic,mask),(percussive,1-mask)]:
  _,wave=istft(z*m,fs=sr,nperseg=2048,noverlap=1536,window='hann',boundary=True);result.append(wave[:n].astype(np.float32))
h=np.stack(harmonic,axis=1);p=np.stack(percussive,axis=1);assert h.shape==p.shape==pcm.shape and np.isfinite(h).all() and np.isfinite(p).all()
write('mix.private.wav',sr,pcm);write('harmonic.private.wav',sr,h);write('percussive.private.wav',sr,p)
print(json.dumps({'runtimeSeconds':time.monotonic()-t,'duration':duration,'reconstructionRMSE':float(np.sqrt(np.mean((pcm-h-p)**2))),'mixRMS':float(np.sqrt(np.mean(pcm**2))),'harmonicRMS':float(np.sqrt(np.mean(h**2))),'percussiveRMS':float(np.sqrt(np.mean(p**2)))}))
