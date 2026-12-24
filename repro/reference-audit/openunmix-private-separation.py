"""Authorized local UMX-HQ vocal/residual diagnostic.
No model training, no external audio, no music synthesis or score output.
Official model checkpoint verified with author-published MD5 and filename SHA.
Temporary separated existing-audio PCM must never be shared or committed.
"""
import sys,hashlib,time,subprocess,json,argparse
from pathlib import Path
import numpy as np
from scipy.io import wavfile
import torch
from openunmix import umxhq
torch.set_num_threads(4)
torch.set_num_interop_threads(1)
p=argparse.ArgumentParser(description='Private diagnostic; no audio transfer')
p.add_argument('source');p.add_argument('weight');p.add_argument('start',type=float);p.add_argument('end',type=float);p.add_argument('private_dir',type=Path)
a=p.parse_args();src,weight=a.source,a.weight
assert 0<=a.start<a.end
a.private_dir.mkdir(parents=True,exist_ok=True)
# Official model record https://zenodo.org/records/3370489 (MIT model; data rights separate).
# Obtain exact vocals-b62c91ce.pth from the author or a verified mirror; both hashes required.
# CPU: torch/torchaudio 2.5.1, openunmix 1.3.0. Never commit private_dir or weight.
assert hashlib.file_digest(open(weight,'rb'),'md5').hexdigest()=='d918985fad0fedf6d9ce89e279aa7218'
assert hashlib.file_digest(open(weight,'rb'),'sha256').hexdigest()=='b62c91cedbc7a066f1778ead5b5cecb377aa3a46a31af1cce7c5c8769339d083'
t=time.monotonic()
separator=umxhq(targets=['vocals'],device='cpu',pretrained=False,residual=True,niter=1,filterbank='torch',wiener_win_len=300)
# Direct safe state_dict load; no torch.hub and no unsafe fallback.
state=torch.load(weight,map_location='cpu',weights_only=True)
assert isinstance(state,dict) and all(isinstance(k,str) and isinstance(v,torch.Tensor) and torch.isfinite(v).all() for k,v in state.items())
# The official 2019 checkpoint wraps STFT buffers in addition to network
# parameters. The 1.3.0 separator owns the identical buffers separately.
target=separator.target_models['vocals']
extras=set(state)-set(target.state_dict())
assert extras=={'sample_rate','stft.window','transform.0.window'},extras
assert state['sample_rate'].shape==torch.Size([]) and state['sample_rate'].item()==separator.sample_rate.item()==44100
assert torch.equal(state['stft.window'],separator.stft.window)
assert torch.equal(state['transform.0.window'],separator.istft.window)
checked={k:v for k,v in state.items() if k not in extras}
loaded=target.load_state_dict(checked,strict=True)
print('LEGACY_BUFFERS_VERIFIED',{'sample_rate':int(state['sample_rate']),'window_max_diff':0.0,'removed_nonnetwork_buffers':sorted(extras),'strict_missing':len(loaded.missing_keys),'strict_unexpected':len(loaded.unexpected_keys)},flush=True)
assert not loaded.missing_keys and not loaded.unexpected_keys
separator.freeze()
print('LOADED',{'seconds':round(time.monotonic()-t,3),'state_tensor_count':len(state),'sample_rate':float(separator.sample_rate),'niter':separator.niter,'residual':separator.residual},flush=True)
sr=44100
pcm=subprocess.check_output(['ffmpeg','-v','error','-i',src,'-ac','2','-ar',str(sr),'-f','f32le','-'])
full=np.frombuffer(pcm,dtype='<f4').reshape(-1,2)
clip=full[round(a.start*sr):round(a.end*sr)].copy()
assert len(clip)==round(a.end*sr)-round(a.start*sr) and np.isfinite(clip).all()
x=torch.from_numpy(clip.T.copy())[None]
t=time.monotonic()
with torch.inference_mode(): estimates=separator(x)
assert estimates.shape==(1,2,2,clip.shape[0])
y=estimates[0].cpu().numpy().transpose(0,2,1)
assert np.isfinite(y).all()
print('SEPARATED',{'seconds':round(time.monotonic()-t,3),'sample_rate':sr,'clip_s':len(clip)/sr,'clip_pcm_sha256':hashlib.sha256(clip.astype('<f4').tobytes()).hexdigest(),'vocal_rms':float(np.sqrt(np.mean(y[0]**2))),'residual_rms':float(np.sqrt(np.mean(y[1]**2))),'mix_rms':float(np.sqrt(np.mean(clip**2))),'reconstruction_rmse':float(np.sqrt(np.mean((clip-y.sum(0))**2)))},flush=True)
for name,wave in [('mix',clip),('vocal',y[0]),('residual',y[1])]:
 wavfile.write(a.private_dir/(name+'.private.wav'),sr,wave.astype(np.float32))
