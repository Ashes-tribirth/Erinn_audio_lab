import tempfile,sys,json,importlib.util
from pathlib import Path
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);return mod
here=Path(__file__).parent
cap=load("capture",here/"capture-provenance.py")
audit=load("audit",here/"role-teacher-audit-v2.py")
with tempfile.TemporaryDirectory() as tmp:
    d=Path(tmp);p=d/"fixture.txt";p.write_text("nonmusical metadata fixture")
    q=d/"events.json"
    # Numeric/provenance plumbing only. Stub copies no music and returns no notes.
    cmd=[sys.executable,"-c","import sys; from pathlib import Path; assert Path(sys.argv[1]).is_file(); Path(sys.argv[2]).write_text('[]')","{audio}","{events}"]
    assert cap.capture(p,q,"unit-test",cmd)["event_count"]==0
    s={"events":str(q)}
    assert audit.event_envelope(s,cap.digest(p))[1]
    p.write_text("changed fixture")
    assert not audit.event_envelope(s,cap.digest(p))[1]
    doc=json.loads(q.read_text());doc["audio_sha256"]=cap.digest(p)
    doc["stage"]="post_mml";q.write_text(json.dumps(doc))
    assert not audit.event_envelope(s,cap.digest(p))[1]
    doc["stage"]="raw_detector";doc["events_sha256"]="000"
    q.write_text(json.dumps(doc));assert not audit.event_envelope(s,cap.digest(p))[1]
    q.write_text("[]");assert not audit.event_envelope(s,cap.digest(p))[1]
print("5 provenance controls passed; no music/audio created")
