# Source-stem evidence audit (research only)
`evaluate.py` accepts an **existing authorized WAV**, optionally an already-detected private note-event JSON (list with onset/offset/pitch or start/duration/pitch, optional program and is_drum). It never creates/edits notes or sound. Output is aggregate JSON only. Python 3 + NumPy/SciPy. Work locally. No media/score/event lists may be sent to the other evaluator or posted publicly.

```
python evaluate.py unused --kind isolated-stem --self-test
python evaluate.py LOCAL_LEAD.wav --kind isolated-stem --block-seconds 10
python evaluate.py LOCAL_LEAD.wav --kind isolated-stem --notes LOCAL_EXISTING_NOTES.json --block-seconds 10
python evaluate.py LOCAL_MIX.wav --kind mixed-proxy --notes LOCAL_MODEL_NOTES.json --program 100 --block-seconds 10
```

Use aligned stem and note events with the exact same start/sample timing. For the 12-stem comparison, combine the existing aligned stems locally, not a different mix. When the available original MP3 and 12-stem mix are only fingerprint-matched and not confirmed wave-identical, do not report alignment-based note precision/recall across them.

Fixed sensitivity grid: mono 16kHz, 10ms RMS dBFS (-50/-45/-40/-35); YIN-type cumulative normalized difference, 64ms window, 10ms steps, lag13–320; first local minimum below .10/.20; not supervised ground truth. Quiet gaps >=13 frames (130ms, conservative discretization of 125ms). Log spectral positive flux percentile 90/95/98, peaks separated by >=30ms; for repeated candidate onset only count support if the isolated stem pitch also matches near +/-50ms and flux exceeds threshold. Loud nonperiodic time remains unclassified; absence of evidence is not false-note proof. No deletes.

The optional 10-second duration counts represent coarse totals only (100 frames/s, **no pitch or individual note timings**). For corresponding complete blocks i, source periodic frames P_i vs candidate-occupied C_i give lower bound sum(max(0,P_i-C_i)) on periodic-but-missed frames. Source audible A_i gives lower bound on audible-but-absent frames, NOT missed musical notes (breath, reverb, leakage etc). Conversely sum(max(0,C_i-A_i)) is minimum candidate occupancy in source-quiet frames. The true overlap cannot be calculated from these totals; no exact F1 claim. Ignore the incomplete terminal block if durations differ. Better: use all exact frame masks locally where the evaluator has both matched inputs and export only count totals.

Smoke tests: feature-array control passes (no audio created); original 242.28s mixed PCM (not isolated stem) is audible 241.00–241.56s across the RMS grid; quiet gaps >=130ms total 0.68–1.17s, only 2. Periodicity 6.72–6.79s under .10 and 33.44–33.63s under .20, so mixed-source pitch evidence is plainly not a usable source-specific reference. Flux peak count 1136/715/323 at 90/95/98 percentiles. Actual 30-second mixed clip with detected notes tested, 8 sensitivity rows valid; 10s block coverage totals sum to full occupancy. This is a diagnostic protocol, not a passing model or new production candidate. No original recording, event list or score included.

Pitch-trajectory continuity is measured separately: uninterrupted periodic runs, exact rounded MIDI runs, and runs within one semitone of the first frame, without filling gaps. Report counts, medians, >=130/250/500ms counts; not note count. Mixed source: exact MIDI run count 166–167 at .10 or 953–956 at .20, median 30ms or 20ms, >=130ms only 4 or 20–21. The isolated-stem equivalent is the next required comparison. These results explicitly disqualify using mixed-source YIN trajectories as truth.
