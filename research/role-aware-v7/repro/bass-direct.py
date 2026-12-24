"""Research trial: source-specific bass transcription directly from existing stem.

No mixed-source melody selection, no joining detected notes. A monophonic pYIN
trajectory supplies pitch and voicing; independent onset detector supplies
re-articulation even if pitch stays the same. Unvoiced frames remain silent.
Not an annotated reference or production candidate. Only use authorized input.
"""
import sys,json,time
import numpy as np
import librosa
from scipy.signal import butter,sosfiltfilt

def segment(midi,voiced,onsets,dt,duration):
    onset=set(int(i) for i in onsets)
    note=[]
    begin=None; pitch=None
    for i in range(len(midi)+1):
        p=int(midi[i]) if i<len(midi) and voiced[i] and np.isfinite(midi[i]) else None
        # A true onset is an independent boundary; pitch and voiced state can
        # also create boundaries. No retrospective merge or gap fill.
        if begin is not None and (p!=pitch or i in onset):
            a=begin*dt; b=min(i*dt,duration)
            if b>a: note.append({'onset':a,'offset':b,'pitch':pitch,'program':33,'is_drum':False})
            begin=None
        if p is not None and begin is None:
            begin=i;pitch=p
    return note

def selftest():
    # Feature arrays only; no audio, score, or composition.
    midi=np.array([40]*100,float); voiced=np.ones(100,bool)
    assert len(segment(midi,voiced,[],.01,1.))==1
    assert len(segment(midi,voiced,[20,40,60,80],.01,1.))==5
    voiced[40:60]=False
    z=segment(midi,voiced,[],.01,1.)
    assert len(z)==2 and z[0]['offset']==.4 and z[1]['onset']==.6
    print('feature controls passed (held, deliberate repeated, silence)')
if sys.argv[1]=='--self-test':selftest();sys.exit(0)
src,out=sys.argv[1:3];start=time.monotonic()
y,sr=librosa.load(src,sr=16000,mono=True);hop=160;win=2048;dt=hop/sr
# pYIN published/default probabilistic voicing and temporal transition model.
# Full 20–84 MIDI range prevents octave cutoff from deciding the musical role.
freq,voice,_=librosa.pyin(y,fmin=librosa.midi_to_hz(20),fmax=librosa.midi_to_hz(84),sr=sr,frame_length=win,hop_length=hop)
midi=np.rint(librosa.hz_to_midi(freq))
print('pYIN completed',round(time.monotonic()-start,1),flush=True)
# Independent onset detection from bass-body spectrum, high-frequency bleeding
# excluded by a fixed 800Hz filter. Use library default adaptive peak picker.
low=sosfiltfilt(butter(4,800,btype='lowpass',fs=sr,output='sos'),y)
env=librosa.onset.onset_strength(y=low,sr=sr,hop_length=hop,n_fft=1024)
att=librosa.onset.onset_detect(onset_envelope=env,sr=sr,hop_length=hop,backtrack=False)
z=segment(midi,voice,att,dt,len(y)/sr)
json.dump(z,open(out,'w'))
print(json.dumps({'note_count':len(z),'voiced_s':float(voice.sum()*dt),'independent_onset_count':len(att),'seconds':round(time.monotonic()-start,1)}),flush=True)
