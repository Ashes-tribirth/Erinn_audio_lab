"""Raw inventory interval capacity audit. Never edits/deletes notes.
Exact input seconds; no quantization. Peak capacity and maximum-cardinality
interval scheduling hypothetical lower bound only. Roles remain unknown.
"""
import json,sys,collections,statistics,heapq
from pathlib import Path
d=json.loads(Path(sys.argv[1]).read_text()); a=d['events']
valid=[n for n in a if n['duration']>0]
assert len(valid)==len(a)
times=collections.defaultdict(int)
for n in a:
 times[n['start']]+=1
 times[n['start']+n['duration']]-=1
peak=occ=0;last=0;over={}
for t,delta in sorted(times.items()):
 for k in [5,6]:
  if occ>k:over[k]=over.get(k,0)+(t-last)
 occ+=delta;peak=max(peak,occ);last=t

def bound(k):
 # Max number of interval jobs on k identical machines: drop active job
 # with latest end upon any conflict. Count only, no candidate exported.
 active=[];drops=0
 for n in sorted(a,key=lambda n:(n['start'],n['start']+n['duration'])):
  active=[e for e in active if e>n['start']]
  active.append(n['start']+n['duration'])
  if len(active)>k:active.remove(max(active));drops+=1
 return drops
print(json.dumps({'raw_events':len(a),'known_roles':sum(n.get('role') not in ('unknown',None) for n in a),'unknown_roles':sum(n.get('role') in ('unknown',None) for n in a),'raw_peak_overlapping_intervals':peak,'seconds_over_5':round(over.get(5,0),3),'seconds_over_6':round(over.get(6,0),3),'minimum_unplaceable_events_5_lanes':bound(5),'minimum_unplaceable_events_6_lanes':bound(6),'pitch_outside_game_28_101':sum(n['pitch']<28 or n['pitch']>101 for n in a),'actual_deleted':0,'candidate_emitted':False},ensure_ascii=False))
