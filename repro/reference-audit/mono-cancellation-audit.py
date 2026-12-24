import numpy as np,json,subprocess,sys
from scipy.signal import stft
# Decode existing local user-owned stereo; no audio written, no score output.
path=sys.argv[1]; sr=22050
b=subprocess.check_output(['ffmpeg','-v','error','-i',path,'-f','f32le','-ar',str(sr),'-ac','2','-'])
x=np.frombuffer(b,dtype='<f4').reshape(-1,2)
def r(a,b):return 10*np.log10(max(a,1e-30)/max(b,1e-30))
def section(x):
 l=x[:,0].astype('float64');r0=x[:,1].astype('float64')
 m=(l+r0)/2; s=(l-r0)/2
 avg=(np.mean(l*l)+np.mean(r0*r0))/2
 loss=10*np.log10(max(np.mean(m*m),1e-30)/max(avg,1e-30))
 cor=float(np.corrcoef(l,r0)[0,1])
 # 1s nonoverlap energy, ignore exact digital silence
 rows=[]
 for i in range(0,len(l),sr):
  a,b=l[i:i+sr],r0[i:i+sr];en=(np.mean(a*a)+np.mean(b*b))/2
  if en<1e-10:continue
  mm=(a+b)/2;rows.append(10*np.log10(max(np.mean(mm*mm),1e-30)/en))
 # 4096 fft, ~93ms hop, aggregate ratios over positive frequency bands
 bands=[(55,250),(250,1000),(1000,4000),(4000,10000)]
 f,t,L=stft(l,sr,nperseg=4096,noverlap=2048, boundary=None,padded=False)
 _,_,R=stft(r0,sr,nperseg=4096,noverlap=2048,boundary=None,padded=False)
 mix=np.abs((L+R)*.5)**2; total=(np.abs(L)**2+np.abs(R)**2)/2
 out=[]
 for lo,hi in bands:
  mask=(f>=lo)&(f<hi)
  e=total[mask];m=mix[mask];rat=m/np.maximum(e,1e-30)
  out.append({'band_hz':[lo,hi],'mono_energy_ratio':float(m.sum()/e.sum()),'energy_share_bins_below_minus6dB':float(e[rat<.2511886432].sum()/e.sum()),'energy_share_bins_below_minus12dB':float(e[rat<.06309573445].sum()/e.sum())})
 return {'duration_s':len(l)/sr,'lr_correlation':cor,'mono_loss_db':loss,'side_energy_share':float(np.mean(s*s)/avg),'one_second_windows':len(rows),'one_second_loss_db_min_median_max':[float(min(rows)),float(np.median(rows)),float(max(rows))],'windows_below_minus6dB':int(np.sum(np.array(rows)<-6)), 'bands':out}
d={'samplerate':sr,'all':section(x),'20_50s':section(x[20*sr:50*sr])}
print(json.dumps(d,indent=2))
