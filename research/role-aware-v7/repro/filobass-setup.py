"""Local independent FiloBass research setup. Downloads only official code and model weights, never recordings.
Run in a private working directory beside filobass-run.py. Use an existing CPU PyTorch environment.
"""
from pathlib import Path
import hashlib,sys,urllib.request
FILES={"__init__.py":"bd6d133fa877ad633427d6ff7c143d41cff50b54","inference.py":"8b54801f727bb00638681d55ee3dc86ba6172b11","config.py":"cee1a8e579efeb50020437a12a4c07c389f3c822","utilities.py":"fb11abbe38384e93c06e97b24794fcd80edeb888","models.py":"77bb8aa139fb489ff944ccb78f50de72617fbe94","pytorch_utils.py":"f0a3c6414c00a052d3fe9aacd0ec3b38c6f8414b","piano_vad.py":"a9dc9ea52c78195370b732bbd0c74bad05022564"}
root=Path(__file__).resolve().parent
def fetch(url,path,check):
    if path.is_file() and check(path.read_bytes()):return
    data=urllib.request.urlopen(url,timeout=60).read()
    if not check(data):raise ValueError('upstream checksum mismatch: '+path.name)
    path.write_bytes(data)
def sha_blob(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
def sha256(data):return hashlib.sha256(data).hexdigest()
try:
    import torch, numpy, librosa, torchlibrosa, matplotlib, resampy, mido
except ImportError as e:
    raise SystemExit('Missing local dependency; do not rerun a previously blocked installation route: '+str(e))
pkg=root/'piano_transcription_inference';pkg.mkdir(exist_ok=True)
for name,sha in FILES.items():
    path=pkg/name
    if name=='inference.py':
        # Original upstream file kept only locally, verified each time.
        source=root/'inference.official.py'
        fetch('https://raw.githubusercontent.com/xavriley/piano_transcription_inference/master/piano_transcription_inference/'+name,source,lambda b:sha_blob(b)==sha)
        text=source.read_text()
        a=text.index('        if not os.path.exists(checkpoint_path):')
        b=text.index("        print('Using",a)
        text=text[:a]+"        if not os.path.isfile(checkpoint_path):\n            raise FileNotFoundError('Verified model checkpoint is required')\n\n"+text[b:]
        text=text.replace('weights_only=False','weights_only=True').replace("load_state_dict(checkpoint['model'], strict=False)","load_state_dict(checkpoint['model'], strict=True)").replace('Model = eval(model_type)','Model = {"Regress_onset_offset_frame_velocity_CRNN": Regress_onset_offset_frame_velocity_CRNN, "Note_pedal": Note_pedal}[model_type]')
        path.write_text(text)
    else:
        fetch('https://raw.githubusercontent.com/xavriley/piano_transcription_inference/master/piano_transcription_inference/'+name,path,lambda b:sha_blob(b)==sha)
weight=root/'filobass.pth'
fetch('https://huggingface.co/xavriley/midi-transcription-models/resolve/main/filobass_20000_iterations.pth',weight,lambda b:sha256(b)=='cbc792a1b6b6002a73ee0a433c0fe5e097ee728034fe2ea70b24bd06b5026e84')
print('Verified published code and model checkpoint. Local research only; no user audio uploaded.')
