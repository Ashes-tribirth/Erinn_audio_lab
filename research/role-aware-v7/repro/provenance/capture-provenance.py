"""Bind a reviewed local detector's existing-media input and raw event output.

No audio generation, no network, no publication. The command must accept
{audio} and {events} argv placeholders. Output is local and may contain
private transcription events; never commit or share it.
"""
import argparse, hashlib, json, os, subprocess, tempfile
from pathlib import Path

SCHEMA = "erinn-detection-capture/v1"
def digest(p):
    h=hashlib.sha256()
    with open(p,"rb") as f:
        for block in iter(lambda:f.read(1048576),b""):h.update(block)
    return h.hexdigest()
def valid_events(obj):
    if not isinstance(obj,list) or not all(isinstance(row,dict) for row in obj):
        raise ValueError("detector must write JSON event list")
    return obj
def capture(audio,out,detector_revision,cmd,stage="raw_detector"):
    audio=Path(audio).resolve();out=Path(out).resolve()
    if out.exists():raise FileExistsError(out)
    if stage!="raw_detector":raise ValueError("capture requires pre-allocation raw detector")
    if not detector_revision.strip():raise ValueError("reviewed detector revision required")
    if not any("{audio}" in x for x in cmd) or not any("{events}" in x for x in cmd):
        raise ValueError("explicit input and output argv placeholders required")
    pre=digest(audio)
    with tempfile.TemporaryDirectory() as tmp:
        ev=Path(tmp)/"events.json"
        argv=[x.replace("{audio}",str(audio)).replace("{events}",str(ev)) for x in cmd]
        result=subprocess.run(argv,check=True,capture_output=True)
        if not ev.is_file():raise RuntimeError("detector did not produce event output")
        if pre!=digest(audio):raise RuntimeError("detector input mutated")
        obj=valid_events(json.loads(ev.read_text()))
        # The binding protects against accidental misassociation, not a
        # malicious program that deliberately generates false output.
        event_text=json.dumps(obj,sort_keys=True,separators=(",",":"),allow_nan=False)
        header={"schema":SCHEMA,"stage":stage,"audio_sha256":pre,"detector_revision":detector_revision,
                "events_sha256":hashlib.sha256(event_text.encode()).hexdigest(),"events":obj}
        with open(out,"x",encoding="utf-8") as f:json.dump(header,f,ensure_ascii=False)
        return {"captured":True,"event_count":len(obj),"stage":stage}
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--audio",required=True);p.add_argument("--out",required=True)
    p.add_argument("--detector-revision",required=True)
    p.add_argument("command",nargs=argparse.REMAINDER)
    a=p.parse_args();cmd=a.command[1:] if a.command[:1]==["--"] else a.command
    print(json.dumps(capture(a.audio,a.out,a.detector_revision,cmd)))
if __name__=="__main__":main()
