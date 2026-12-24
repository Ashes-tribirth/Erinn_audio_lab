# Independent source, musical-role, and playable-register heads
Research only. No music creation, no notes inserted, removed or moved, no model deployment.
- **Source**: physical sound-maker/instrument identity, with true synchronized stem labels. Predicted instrument programs are not labels.
- **Role**: musical foreground/countermelody/bass/harmony/etc., human-annotated independent of source type. A singer or guitar need not be the foreground.
- **Register**: position for the intended performance instrument; explicit human-verified same-note correspondence and octave offset required. Unverified lower pitch is not an error; no transposition applied.

`build_features.py` reads a local authorized 16kHz mono existing recording and raw detector events and creates **private** feature records. Source features use local energy/flux/harmonic evidence, role features use duration/relative pitch/context/overlap, register features use original pitch/relative pitch and alternative-octave spectral evidence. No teacher inferred automatically. All three labels are unknown by default. Any externally supplied labels require independently documented verified provenance and legal training/evaluation scope. No individual rows or source files are shared.

`fit_heads.py` checks family-disjoint training/holdout, verifies label type/provenance and permitted use, and fits separate fixed logistic diagnostic baselines only with >=2 independently labelled training families, >=1 independent held-out family, all test classes seen in train and each class represented in >=2 training families. The baselines never alter or output a score, only metrics, and abstain until the requirements are met. This is an executable contract, not a validated transcriber. Threshold/weight optimization against a single real song is prohibited. `test_heads.py` uses abstract nonmusical feature/label fixtures to verify provenance, no cross-head leakage, family split, and abstention.

Usage:
```
python build_features.py AUTHORIZED_PRIVATE.wav RAW_PRIVATE.json FEATURES_PRIVATE.json
python fit_heads.py PRIVATE_FAMILY_MANIFEST.json
python test_heads.py
```
Manifest tracks: family, split (train or holdout), feature_file (local relative path), training_rights / evaluation_rights (verified only when authorized). A user-approved third-party MML may be an evaluation reference, not ground truth of source identity, role attachment, or register correspondence. A generated score is never a teacher. A single set of stems is one family no matter how many stems. Share aggregate results only.
