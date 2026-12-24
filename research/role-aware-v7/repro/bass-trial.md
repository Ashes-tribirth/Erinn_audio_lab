# Bass role trial: direct isolated source vs instrument-labelled transcription

This is a local research diagnostic on authorized existing recordings, not a candidate for deployment. Use the code-only v7 ZIP, pinned setup and htdemucs described in separation-trial.md. Copy role-compare.mjs and bass-direct.py to the extracted v7 folder next to erinn-mml-engine.mjs, and stem-evidence/evaluate.py as stem-evidence.py. The direct branch uses librosa 0.11 pYIN (probabilistic voicing), 16k mono, 128 ms frame, 10 ms hop, MIDI20–84, independent 800Hz-lowpass spectral onset detector with library default peak picking, no post-hoc note joining. A feature control of continuous hold, known repeat boundaries and silence passed. It is not an annotated score or ground truth.

Exact 20–50s of a local authorized music recording, htdemucs 4.0.1 CPU shifts0, 40s context from 15–55s and crop 5–35s, --two-stems bass. The same v7 on mixed PCM and predicted isolated bass yields raw existing note events. Role-compare accepts `bass` (program32–39) or `all` (all pitched events from the isolated estimated Bass source), then uses the unchanged monophonic arrangement. Read only aggregate output; do not publish any source material or individual event list.

```
python -m demucs -n htdemucs -d cpu -j 1 --shifts 0 --two-stems bass -o PRIVATE_DIR PRIVATE_CONTEXT.wav
# decode and crop existing separated bass to 30s as in the voice experiment
# obtain raw event JSON from pinned v7 on paired mixed and isolated input
node role-compare.mjs PRIVATE_MIXED_EVENTS.json 81 bass PRIVATE_MIXED
node role-compare.mjs PRIVATE_BASS_EVENTS.json 81 bass PRIVATE_LABEL_BASS
node role-compare.mjs PRIVATE_BASS_EVENTS.json 81 all PRIVATE_FIXED_ROLE_BASS
python bass-direct.py PRIVATE_BASS.wav PRIVATE_DIRECT_EVENTS.json
node role-compare.mjs PRIVATE_DIRECT_EVENTS.json 81 bass PRIVATE_DIRECT
python stem-evidence.py PRIVATE_BASS.wav --kind isolated-stem --notes PRIVATE_DIRECT.output.private.json
```

Observed on the authorized 30s Kaze excerpt, at 81 BPM:
| route | raw events/repeat/short | final events/repeat/short/chars | duration s | common estimated Bass proxy .20 pitch match s | missed s | wrong or overlap s | quiet playback s |
|---|---|---|---:|---:|---:|---:|---:|
| mixed YMT3+ bass label |55/19/5|55/20/0/151|21.48|4.26|6.32–6.33|6.58–6.59|2.90–3.02|
| isolated estimated bass YMT3+ label |49/33/1|49/33/0/128|11.48|4.76|10.85–10.86|1.55–1.56|0–.09|
| isolated fixed source role, YMT3+ all pitched |132/74/5|106/68/0/237|23.51|12.01|2.64|2.51–2.53|0–.12|
| isolated direct source pYIN+onsets |180/126/57|163/123/27/531|27.83|15.77|0|1.39–1.41|.91–1.08|

Support for repeats (estimated source, flux90/95/98 plus .20 pitch evidence): mixed final 7/5/2 of20; isolated label13/9/5 of33; fixed source role26/14/6 of68; direct52/30/13 of123. None can be classified as false simply for lack of evidence. The same estimated source was used for evaluation of all input branches, so the result favors source-specific extraction, especially the YIN-based direct path. The direct route produced 161 independent onset candidates, notes fragmented into 180 events, despite good pitch coverage. **Reject all direct substitution approaches**, not threshold-tune them. Source identity improves pitch coverage but a dedicated attack/duration model is required; no evidence of accepted playable output. Actual isolated Bass stem conditions on a different authorized 242s recording are independently documented by Muse in Issue 8018586514, not the same waveform as this predicted source. Deployment, main instrument melody, and accompaniment quality remain open.