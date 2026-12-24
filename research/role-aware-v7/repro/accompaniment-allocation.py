"""Lossless interval allocation diagnostic; does not synthesize any notes/audio.
Run: python allocation.py EXISTING.mml
A 3/6-part existing MML is a *post-allocation* ledger, not the original detections.
All notes, velocity, durations and silence are retained; no candidate if overflow.
"""
import re,sys,json,statistics,itertools
from dataclasses import dataclass
from collections import Counter
from fractions import Fraction

PC=dict(zip("cdefgab",[0,2,4,5,7,9,11]))
NAMES=['c','c+','d','d+','e','f','f+','g','g+','a','a+','b']
# Exact 192 ticks per quarter: dotted and triplet lengths representable.
WHOLE=768
TOKEN=re.compile(r'[a-gr][+#-]?\d*\.*|[tolv]\d+|[<>]|&',re.I)
@dataclass(frozen=True)
class Note:
    id:tuple
    t:int
    end:int
    p:int
    v:int
    source:int
def parse(s,source):
    s=re.sub(r'\s+','',s).lower()
    tokens=TOKEN.findall(s)
    if ''.join(tokens)!=s: raise ValueError('unsupported MML syntax')
    t=0;o=4;l=4;v=15;tempo=None;notes=[];tie=False
    for x in tokens:
        c=x[0]
        if c=='&':
            if tie or not notes: raise ValueError('invalid tie')
            tie=True;continue
        if c in 'tolv' or c in '<>':
            if c=='t':
                b=int(x[1:])
                if tempo is not None and b!=tempo: raise ValueError('variable tempo unsupported')
                tempo=b
            elif c=='o':o=int(x[1:])
            elif c=='l':l=int(x[1:])
            elif c=='v':
                v=int(x[1:])
                if not 0<=v<=15:raise ValueError('unsupported velocity')
            elif c=='>':o+=1
            else:o-=1
            continue
        m=re.fullmatch(r'([a-gr])([+#-]?)(\d*)(\.*)',x)
        c,acc,den,dots=m.groups(); q=Fraction(WHOLE,int(den or l))*sum(Fraction(1,2)**i for i in range(len(dots)+1))
        if q.denominator!=1:raise ValueError('non-integral duration')
        d=int(q)
        if c=='r':
            if tie:raise ValueError('tie across rest')
        else:
            p=(o+1)*12+PC[c]+(1 if acc in '+#' and acc else -1 if acc=='-' else 0)
            if tie:
                n=notes[-1]
                if (n.p,n.end,n.v)!=(p,t,v):raise ValueError('tie pitch/time/velocity mismatch')
                notes[-1]=Note(n.id,n.t,t+d,p,v,source)
            else:notes.append(Note((source,len(notes)),t,t+d,p,v,source))
        t+=d;tie=False
    if tie:raise ValueError('dangling tie')
    return tempo,t,notes

def required_lanes(notes):
    active=0;peak=0
    for t,d in sorted([(n.t,1) for n in notes]+[(n.end,-1) for n in notes]):
        active+=d;peak=max(peak,active)
    return peak

def allocate(notes,k):
    # Keep the lowest feasible active lane count so we do not invent extra voices.
    # For simultaneous onsets, solve one-to-one assignment to available lanes.
    # Stable source, minimum pitch motion, then lane id; no time/pitch edits.
    peak=required_lanes(notes)
    if peak>k:raise ValueError(f'overflow: need {peak} lanes, have {k}')
    lanes=[[] for _ in range(peak)]
    for t,group in itertools.groupby(sorted(notes,key=lambda n:(n.t,n.p,n.id)),key=lambda n:n.t):
        group=list(group)
        free=[i for i,a in enumerate(lanes) if not a or a[-1].end<=t]
        def cost(ix):
            # Objective lexicographic: keep a known source on a continuing lane,
            # then minimize motion, then deterministic ordering.
            changes=leaps=0
            for n,i in zip(group,ix):
                prev=lanes[i][-1] if lanes[i] else None
                if prev:
                    changes+=prev.source!=n.source
                    leaps+=abs(prev.p-n.p)
            return changes,leaps,ix
        choice=min(itertools.permutations(free,len(group)),key=cost)
        for n,i in zip(group,choice):lanes[i].append(n)
    return lanes+[[] for _ in range(k-peak)]

# Exact duration emitter: candidate is accepted only after parse/encode round trip.
DUR=sorted([(WHOLE//d,d,'') for d in (1,2,4,8,16,32,64)] + [(WHOLE*3//(2*d),d,'.') for d in (1,2,4,8,16,32,64)],reverse=True)
def encode_dur(symbol,d,join):
    out=[]
    for q,den,dot in DUR:
        while d>=q:
            out.append(symbol+str(den)+dot);d-=q
    if d:raise ValueError('duration not representable by supported lengths')
    return join.join(out)
def encode(notes,tempo,extent):
    out=[f't{tempo}']; t=0; octv=4;v=15
    for n in notes:
        if n.t<t:raise ValueError('collision')
        if n.t>t:out.append(encode_dur('r',n.t-t,''))
        o=n.p//12-1
        if o!=octv:out.append('o'+str(o));octv=o
        if n.v!=v:out.append('v'+str(n.v));v=n.v
        out.append(encode_dur(NAMES[n.p%12],n.end-n.t,'&'));t=n.end
    if t<extent:out.append(encode_dur('r',extent-t,''))
    return ''.join(out)
def signature(notes):return Counter((n.t,n.end,n.p,n.v) for n in notes)
def metrics(notes,tempo):
    consecutive=list(zip(notes,notes[1:]))
    return dict(notes=len(notes),repeats_250ms=sum(a.p==b.p and (b.t-a.t)*60/(192*tempo)<=.2500001 for a,b in consecutive),leaps_gt_octave=sum(abs(a.p-b.p)>12 for a,b in consecutive),median_leap=statistics.median([abs(a.p-b.p) for a,b in consecutive]) if consecutive else None,collisions=sum(a.end>b.t for a,b in consecutive),pitch_range=[min(n.p for n in notes),max(n.p for n in notes)] if notes else None)

def main(path):
    s=open(path).read().strip()
    assert s[:4].upper()=='MML@' and s[-1]==';'
    orig=s[4:-1].split(',')
    parsed=[parse(x,i) for i,x in enumerate(orig)]
    tempo=parsed[0][0]; assert all((x[0] if x[0] is not None else 120)==tempo for x in parsed)
    base=[x[2] for x in parsed];extent=max(x[1] for x in parsed)
    # Existing explicit lower accompaniment lane is preserved (not a pitch filter).
    # No evidence for extra notes/parts: existing source roles must come from caller.
    bass=base[1]
    upper=[n for a in base[2:] for n in a]
    upperlanes=allocate(upper,4)
    cand=[base[0],bass]+upperlanes
    assert Counter([n for a in base for n in a])==Counter([n for a in cand for n in a])
    assert all(28<=n.p<=101 and 0<=n.v<=15 for a in cand for n in a)
    # Preserve unchanged source text if a lane's note list is identical.
    enc=[]
    for i,a in enumerate(cand):
        if i<len(base) and a==base[i]:enc.append(orig[i])
        elif not a:enc.append('')
        else:enc.append(encode(a,tempo,extent))
    again=[parse(x,i)[2] for i,x in enumerate(enc)]
    old=signature([n for a in base for n in a]);new=signature([n for a in again for n in a])
    assert old==new
    assert signature(base[0])==signature(again[0]) and enc[0]==orig[0]
    assert all(required_lanes(a)<=1 for a in again)
    print(json.dumps(dict(tempo=tempo,span_seconds=extent*60/(192*tempo),input_lanes=len(base),output_lanes=len(cand),upper_peak=required_lanes(upper),retained=sum((old&new).values()),missing=sum((old-new).values()),added=sum((new-old).values()),unknown_deleted=0,melody_and_rest_byte_identical=enc[0]==orig[0],before=[dict(metrics(a,tempo),chars=len(x)) for a,x in zip(base,orig)],after=[dict(metrics(a,tempo),chars=len(x)) for a,x in zip(again,enc)],maximum_chars=max(map(len,enc)),within_2400=all(len(x)<=2400 for x in enc)),ensure_ascii=False,indent=2))
if __name__=='__main__':main(sys.argv[1])
