# v7 reproducibility and failure gates (2026-12-24)
Research only. Main/production unchanged. All examples use the owner's authorized local recordings; no input media, note arrays, MML output, or weights are included.

## Repeatable commands
Decode and unpack the original code-only ZIP into a directory named `v7-code-only`. Put `repro/accompaniment-evidence` and `repro/deepsalience` alongside it as sibling directories. Run the pinned v7 local workflow under the original README (same PCM, SHA-verified checkpoint, forced 81 BPM). The note JSON remains private.
- `node v7-code-only/timing-measure-class.mjs PRIVATE_LEAD_EVENTS.json 81`
- `node v7-code-only/six-lane-metrics.mjs PRIVATE_MODEL_EVENTS.json 81`
- `python accompaniment-evidence/signal_control.py`
- `python accompaniment-evidence/attack_evidence.py LOCAL_PCM.wav PRIVATE_MODEL_EVENTS.json`
- `node accompaniment-evidence/parse_existing_lanes.mjs PRIVATE_MODEL_EVENTS.json 81 PRIVATE_LANE_EVENTS.json`
- `python accompaniment-evidence/attack_evidence.py LOCAL_PCM.wav PRIVATE_LANE_EVENTS.json`
Only publish the aggregate outputs. The single-carrier signal control creates no audio file. For the DeepSalience probe, obtain the upstream `predict/weights/melody1.h5` from [rabitt/ismir2017-deepsalience](https://github.com/rabitt/ismir2017-deepsalience), SHA256 7fc1daf6250933f96e5b753dfc8bb830ae7a2711f4883efd653c97b1b21f8e94. Run `python deepsalience/probe.py LOCAL_EXCERPT.wav melody1.h5` with Python 3.12, librosa 0.11, torch 2.5.1 CPU, h5py 3.16, numpy 1.26, scipy, Essentia 2.1b6.dev1389. Original Keras inference ported to PyTorch; not a bitwise comparison to legacy runtime. Repository MIT license included in probe; weight-specific/training data rights and dependency license review remain open.

## Measured
New-song full 316.12 s: pinned YMT3+ checkpoint, same PCM and 81 BPM. Sequential 155 windows/688.1 s on CPU, 6920 events including 644 lead. Raw lead repeat 37, short 11, 120 gaps >=125ms. Ordinary quantization 644/41/0/118/1877, loses 20 meaningful gaps. Class-preserving path at cost8 **644/39/11/175/2344**, all 120/120 meaningful gaps retained, same as prior run. Six lanes total 7773 chars, every lane <=2400. Not a human listening or game acceptance. The rest-symbol target 200 remains unmet; true gap preservation separately measured.

Christmas 20–50 s, dedicated DeepSalience melody1 standard threshold .3: reference voiced 20.509s; model voiced 10.658s, exact MIDI agreement 4.159s = 20.28% reference coverage, precision 39.03%; voicing miss 12.205s and wrong-pitch 4.145s, extra voiced 2.354s. Independent Melodia contour is a proxy, not annotated ground truth. Earlier YPTF single instrument 43.5%, phrase-level 51.2%. Reject this route before full-song note conversion; note count etc intentionally unmeasured. No threshold tuning.

Accompaniment full new song: numeric single carrier deliberate attacks including weak 6/6 distinguishable from sustain, AUC 1.0. On mixed PCM pseudo-controls:
- Bass raw: repeat144, separated-gap controls222 / sustain107, AUC .871, supported14, unknown130.
- Bass quantized: repeat144, controls219/99, AUC .805, supported15, unknown129.
- Keys raw: repeat98, controls686/341, AUC .738, unknown98 (no reliable cutoff).
- Keys quantized: repeat165, controls407/65, AUC .612, unknown165 (no reliable cutoff).
Require both pseudo-control counts >=20 and AUC >=.8. Lack of support is not proof of false attack. Removal count 0 for all. No accompaniment adoption. All ordinary defaults remain unchanged; no new public UI candidate.

## Next trunk
Do not use independent heuristic contours as the only ground truth. Benchmark against the existing synchronized source-role stems on the 242s song (same fixed93 BPM, private local data on evaluator's side) and establish which real note boundaries/attacks correspond to the source, using source-role ground truth rather than an optimizer over rough detected events. Separate instrument source identity from phrase selection, preserving true gaps and genuine attacks. Do not rerun rejected models with tweaked thresholds. Only proceed to a new candidate when it improves a held-out test and full-song numbers. Listener/game quality and production-compatible licensing remain unresolved.
