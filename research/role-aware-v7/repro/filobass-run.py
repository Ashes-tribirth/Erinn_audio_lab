import os,sys,json,time
os.environ.setdefault('OMP_NUM_THREADS','4')
os.environ.setdefault('OPENBLAS_NUM_THREADS','1')
import torch,librosa,numpy as np
from piano_transcription_inference import PianoTranscription
torch.set_num_threads(4);torch.set_num_interop_threads(1)
model_path,src,out=sys.argv[1:4]
start=time.monotonic()
with torch.serialization.safe_globals([np.core.multiarray._reconstruct,np.ndarray,np.dtype,type(np.dtype('int64'))]):
    p=PianoTranscription('Regress_onset_offset_frame_velocity_CRNN',device='cpu',checkpoint_path=model_path,segment_samples=160000,batch_size=1)
print('MODEL_LOADED',time.monotonic()-start,flush=True)
y,sr=librosa.load(src,sr=16000,mono=True)
r=p.transcribe(y,None)
n=[{'pitch':int(x['midi_note']),'onset':float(x['onset_time']),'offset':float(x['offset_time']),'program':33,'is_drum':False} for x in r['est_note_events'] if 0<=float(x['onset_time'])<float(x['offset_time'])<=len(y)/sr+.02]
json.dump(n,open(out,'w'))
print('MEASURED',len(n),'sec',time.monotonic()-start,flush=True)
