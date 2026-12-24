"""Abstract label-feature contract tests; no music generated."""
import tempfile,pathlib,json
from fit_heads import audit
def make(f,rows):f.write_text(json.dumps({'schema':'erinn.factorized-evidence/v1','rows':rows}))
with tempfile.TemporaryDirectory() as d:
 d=pathlib.Path(d)
 # verified labels are separate; estimated model programs never allowed as labels.
 row={'event_id':0,'source_features':[1,0],'role_features':[0,1],'register_features':[1,1],'source_label':'x','source_provenance':'estimated_model','role_label':'melody','role_provenance':'human_role_annotation','register_label':12,'register_provenance':'unverified'}
 make(d/'a.json',[row])
 s=audit({'tracks':[{'family':'f1','split':'holdout','evaluation_rights':'verified','feature_file':'a.json'}]},d)
 assert s['heads']['source']['verified_holdout_events']==0
 assert s['heads']['role']['verified_holdout_events']==1
 assert s['heads']['register']['verified_holdout_events']==0
 assert all(v['status']=='abstain' for v in s['heads'].values())
 assert s['notes_deleted']==s['notes_added']==s['register_changes_applied']==s['role_assignments_applied']==0
 try:audit({'tracks':[{'family':'same','split':'train'},{'family':'same','split':'holdout'}]},d)
 except ValueError:pass
 else:raise AssertionError('family leakage not rejected')
 # abstract train/test labels with sufficient independent groups; each track carries two classes.
 for name in ['a','b','c']:
  make(d/(name+'.json'),[{'source_features':[v,0],'source_label':label,'source_provenance':'verified_synchronous_stem'} for v,label in [(0.,'a'),(1.,'b')]])
 tracks=[{'family':name,'split':('holdout' if name=='c' else 'train'),'training_rights':'verified','evaluation_rights':'verified','feature_file':name+'.json'} for name in ['a','b','c']]
 s=audit({'tracks':tracks},d)
 assert s['heads']['source']['status']=='diagnostic_model_fit_not_deployed' and s['heads']['source']['macro_f1']==1
 assert s['heads']['role']['status']==s['heads']['register']['status']=='abstain'
 print('8 factorized contract checks passed')
