"""Join separate detector, grouper, contour/arranged reference evidence by immutable raw IDs.
Supported vs not-supported by a reference is not correct/incorrect; no threshold selection or output edits.
"""
import argparse,json,statistics,collections,math
p=argparse.ArgumentParser();p.add_argument('grouper');p.add_argument('role_rest');a=p.parse_args()
g=json.load(open(a.grouper));r=json.load(open(a.role_rest));rm={e['id']:e for e in r['rows']};rows=[]
for x in g['records']:
 if x['raw_id'] not in rm:continue
 z=rm[x['raw_id']]
 if x['pitch']!=z['pitch'] or abs(x['onset']+g['source_start_s']-z['onset'])>1e-7 or abs(x['offset']+g['source_start_s']-z['offset'])>1e-7:raise ValueError('candidate identity mismatch')
 v=x['transcriber_full_probs']['voice'+str(x['raw_slot'])]
 rows.append({'reference_supported':z['reference_supported_fraction']>0,'raw_conf':x['raw_conf'],'onset_prob':v['onset_max_pm1'],'frame_mean':v['frame_mean'],'offset_prob':v['offset_max_pm1'],'top1_p':None if x['top1'] is None else x['top1']['p'],'top1':None if x['top1'] is None else x['top1']['instrument'],'entropy':x['entropy_normalized'],'contour_exact':z['predominant_pitch_support_fraction'],'contour_pitch_class':z['predominant_pitchclass_support_fraction'],'ref_fraction':z['reference_supported_fraction']})
def stat(sub):
 result={}
 for k in ('raw_conf','onset_prob','frame_mean','offset_prob','top1_p','entropy','contour_exact','contour_pitch_class','ref_fraction'):
  v=[x[k] for x in sub if x[k] is not None]
  if any(not math.isfinite(z) for z in v):raise ValueError('nonfinite')
  result[k]={'count':len(v),'median':round(statistics.median(v),6),'mean':round(statistics.mean(v),6)} if v else {'count':0}
 result['instrument_hypotheses']=dict(collections.Counter(x['top1'] or 'unobserved' for x in sub))
 return result
pos=[x for x in rows if x['reference_supported']];un=[x for x in rows if not x['reference_supported']]
print(json.dumps({'joined_rows':len(rows),'raw_rows':len(g['records']),'reference_supported_events':len(pos),'other_events_not_labeled_errors':len(un),'ref_supported_subset':stat(pos),'other_subset':stat(un),'source_truth_labels':0,'musical_role_labels':0,'register_changes':0,'notes_deleted':0,'notes_added':0},indent=2))
