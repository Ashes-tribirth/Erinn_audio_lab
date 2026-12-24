"""Private evaluation of published Mega53 lead mask; user-provided audio only; no score during separation."""
import hashlib, json, sys, time, subprocess, types, os
from pathlib import Path
import numpy as np
import torch
from safetensors.torch import load_file
from scipy.io.wavfile import write
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root/'third_party/MEGA53'))
# Do not import unused model variants, which require librosa. Identical BSRoformer module.
pkg=types.ModuleType('models.bs_roformer'); pkg.__path__=[str(root/'third_party/MEGA53/models/bs_roformer')];sys.modules[pkg.__name__]=pkg
from models.bs_roformer.bs_roformer import BSRoformer
p=root/'models/mega53_lead_v1'; manifest=json.loads((p/'manifest.json').read_text()); state={}
for shard in manifest['shards']:
 f=p/shard['file']; assert hashlib.sha256(f.read_bytes()).hexdigest()==shard['sha256']; state.update(load_file(str(f),device='cpu'))
# exact published architecture/config. Float32 CPU as documented.
torch.set_num_threads(4); torch.set_num_interop_threads(1); cfg=json.loads((p/'config.json').read_text()); cfg={k:tuple(v) if isinstance(v,list) else v for k,v in cfg.items()}; model=BSRoformer(**cfg); model.load_state_dict(state,strict=True); model.eval();del state
print('strict load OK',flush=True)
sr=44100; n=30*sr; chunk=20*sr; hop=chunk//2;win=np.maximum(np.hanning(chunk).astype(np.float32),1e-5)
# same existing fixed 20–50 s audio as previous UMX test, no source uploads.
audio=np.frombuffer(subprocess.check_output(['ffmpeg','-v','error','-ss','20','-i',sys.argv[1],'-t','30','-ar',str(sr),'-ac','2','-f','f32le','-']),np.float32).reshape(-1,2).copy(); assert len(audio)==n
out=np.zeros_like(audio);weight=np.zeros(n,np.float32);begin=time.monotonic()
for at in range(0,n,hop):
 x=np.zeros((1,2,chunk),np.float32);length=min(chunk,n-at);x[0,:,:length]=audio[at:at+length].T;t=time.monotonic()
 with torch.inference_mode(): pred=model(torch.from_numpy(x))[0,0].float().numpy().T
 assert pred.shape==(chunk,2) and np.isfinite(pred).all();out[at:at+length]+=pred[:length]*win[:length,None];weight[at:at+length]+=win[:length]
 print('window at',at/sr,'seconds runtime',round(time.monotonic()-t,3),flush=True)
 if at+chunk>=n: break
out/=np.maximum(weight[:,None],1e-5); assert np.isfinite(out).all()
write(root/'lead.private.wav',sr,out);write(root/'mix.private.wav',sr,audio)
print(json.dumps({'execution_seconds':time.monotonic()-begin,'shape':list(out.shape),'rms_lead':float(np.sqrt(np.mean(out**2))),'rms_mix':float(np.sqrt(np.mean(audio**2))),'license':'MIT weights; training corpus legality not established','weight_shards_verified':len(manifest['shards'])}),flush=True)
