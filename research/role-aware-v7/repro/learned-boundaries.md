# Learned note boundaries: Dettato pitched chain and FiloBass (research only)

Two separate candidates were chosen by model architecture, not threshold sweeping. All runs use authorized local audio; no music examples/training recordings or user source material, MIDI, MML or weights are published. Check source rights before any use.

## Dettato (instrumental lead)
Previous browser version used transcriber-only ONNX (see issue 7864181703), not the official Python 2.0.1 pitched chain. [Official repository](https://github.com/kobimusic/dettato), [wheel](https://pypi.org/project/dettato/2.0.1/), [evidence](https://huggingface.co/kobimusic/dettato-evidence), [grouper](https://huggingface.co/kobimusic/dettato-grouper). Pitched chain alone uses note onset/frame/offset, learned evidence repair, then instrument grouping. Drum stage irrelevant here. Apache-2.0 code and model card display; the grouper's training data includes sources with research restrictions, commercial eligibility not cleared. No redistribution of weights.

In the existing v7 Python 3.12 / torch 2.5.1 CPU environment install `dettato==2.0.1` and `pretty_midi==0.2.11` without changing existing dependencies. The wheel SHA256 is `389b458f14de715bd8c3850764c80f84338062c20934529bb4e7ae89453cf6ef`. Copy the config.json and model.safetensors of each official repo `kobimusic/dettato`, `kobimusic/dettato-evidence`, `kobimusic/dettato-grouper` to separate local folders under DETTATO_WEIGHTS. Measured weights SHA256:
- dettato 696d22c5341c6e3df1bdb5670cb7945b65aa36f06811dfa5dfe73dc06cd53be5
- evidence 25f06767a6ad72a9d409701b11ae500bd54622b3d7ddde8dd51152a148a3833a
- grouper 4d46f18dc59201d4392b5ee31a3e0640ea89268cf1fa7b8b087dcd910193e07c

```
DETTATO_WEIGHTS=LOCAL_WEIGHTS HF_HUB_OFFLINE=1 python dettato-run.py EXISTING_LOCAL_16K_MONO_30S.wav PRIVATE_EVENTS.json
python dettato-score.py EXISTING_LOCAL_16K_MONO_30S.wav PRIVATE_EVENTS.json
python dettato-oracle.py EXISTING_LOCAL_16K_MONO_30S.wav PRIVATE_EVENTS.json PRIVATE_PATH_PREFIX
```
Score uses the same Essentia Melodia pitch proxy as earlier diagnostics. Oracle selects only actually detected whole notes with nonoverlap; the score is an optimistic ceiling using the proxy, NOT an automatic melody extractor or truth. Export only aggregates. Private candidate paths can be compared by class-preserving MML timing metrics.

## FiloBass (separate learned bass events)
[xavriley/hf_midi_transcription](https://github.com/xavriley/hf_midi_transcription), [official checkpoint](https://huggingface.co/xavriley/midi-transcription-models/blob/main/filobass_20000_iterations.pth), checkpoint hash `cbc792a1b6b6002a73ee0a433c0fe5e097ee728034fe2ea70b24bd06b5026e84`. The model trained on bass (mainly jazz upright), separate onset, duration/offset, frame, velocity. Model card MIT, [official dataset terms](https://aim-qmul.github.io/FiloBass/#license) research/noncommercial; commercial use remains unresolved. Do not download any training audio.

Use the author's official implementation fork [xavriley/piano_transcription_inference](https://github.com/xavriley/piano_transcription_inference) code files only. Check code before execution. For local diagnostics replace its dynamic model eval with an explicit map to the known intended CRNN, require checkpoint existence (disable fallback download), set torch.load weights_only=True and strict=True. Static pickle inspection of the SHA-verified file shows the expected NumPy types; wrapper restricts the safe globals to ndarray, dtype, int64 dtype and NumPy reconstruct only. Never revert to unrestricted loading. Dependency torchlibrosa, matplotlib, resampy, existing torch/librosa/mido and NumPy1.26.4. Use `python filobass-run.py LOCAL_VERIFIED_CHECKPOINT LOCAL_16K_MONO_BASS.wav PRIVATE_EVENTS.json`. Run existing role-compare.mjs and stem evidence evaluator; preserve raw and output counts separately. Default onset .3, offset .3, frame .1; no fine-tuning. The estimated separated Bass is an imperfect common reference, not a real Bass stem; confirm independently on true stem before acceptance.
