"""Three independent supervised diagnostic heads. No deployment or note edits.
Only explicit verified labels with authorized data-use scope; no teacher from generated/estimated score.
Track families are disjoint; whole families are held out. No weighting/threshold sweep.
"""
import argparse,json,pathlib,collections
import numpy as np
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import balanced_accuracy_score, f1_score
HEADS={
 'source': {'feature':'source_features','label':'source_label','provenance':'verified_synchronous_stem'},
 'role': {'feature':'role_features','label':'role_label','provenance':'human_role_annotation'},
 'register': {'feature':'register_features','label':'register_label','provenance':'human_verified_note_correspondence'},
}
def audit(manifest,base=pathlib.Path('.')):
 tracks=manifest['tracks']
 families={}
 for t in tracks:
  if t['split'] not in ('train','holdout'):raise ValueError('Unrecognized split')
  family=t['family']
  if family in families and families[family]!=t['split']:raise ValueError('Family leakage: '+family)
  families[family]=t['split']
 data=[]
 for t in tracks:
  # only true rights-approved material; evaluation-only cannot be trained.
  if t['split']=='train' and t.get('training_rights')!='verified':continue
  if t['split']=='holdout' and t.get('evaluation_rights')!='verified':continue
  doc=json.loads((base/t['feature_file']).read_text())
  if doc.get('schema')!='erinn.factorized-evidence/v1':raise ValueError('Feature schema mismatch')
  for r in doc['rows']:
   data.append((t,r))
 summary={}
 for head,cfg in HEADS.items():
  subsets={'train':[],'holdout':[]}
  for t,r in data:
   y=r.get(cfg['label']);provenance=r.get(head+'_provenance')
   if y is None or provenance!=cfg['provenance']:continue
   if head=='register' and y not in (-24,-12,0,12,24):raise ValueError('Register label must be explicitly verified octave offset')
   x=np.asarray(r[cfg['feature']],dtype=float)
   if x.ndim!=1 or not np.isfinite(x).all():raise ValueError('Invalid features')
   subsets[t['split']].append((t['family'],x,y))
  tr,te=subsets['train'],subsets['holdout']
  tf=set(v[0] for v in tr);ef=set(v[0] for v in te)
  classfamilies=collections.defaultdict(set)
  for family,_,label in tr:classfamilies[label].add(family)
  trclasses=set(classfamilies);testclasses=set(v[2] for v in te)
  report={'verified_train_events':len(tr),'verified_holdout_events':len(te),'train_families':len(tf),'holdout_families':len(ef),'classes':len(trclasses),'status':'abstain','predictions_applied':0}
  if len(tf)<2 or len(ef)<1 or len(trclasses)<2 or any(len(v)<2 for v in classfamilies.values()) or not testclasses<=trclasses:
   report['reason']='Independent verified families/classes insufficient; no model fit'
  else:
   # Fixed logistic baseline, no hyperparameter tuning, metrics only.
   model=make_pipeline(StandardScaler(),LogisticRegression(max_iter=1000,C=1.0,class_weight='balanced',random_state=0))
   model.fit(np.stack([v[1] for v in tr]),[v[2] for v in tr]);pred=model.predict(np.stack([v[1] for v in te]));true=[v[2] for v in te]
   report.update(status='diagnostic_model_fit_not_deployed',balanced_accuracy=float(balanced_accuracy_score(true,pred)),macro_f1=float(f1_score(true,pred,average='macro',zero_division=0)))
  summary[head]=report
 return {'heads':summary,'families':len(families),'notes_deleted':0,'notes_added':0,'register_changes_applied':0,'role_assignments_applied':0}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('manifest');a=p.parse_args();path=pathlib.Path(a.manifest);print(json.dumps(audit(json.loads(path.read_text()),path.parent),indent=2))
