#!/usr/bin/env bash
# Local-only diagnostic on an authorized source. No media is sent to any service.
# Usage: run-separation-trial.sh local-source.mp3 start_seconds bpm private-workdir
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
source="$(realpath "$1")"; start="$2"; bpm="$3"; mkdir -p "$4"; work="$(realpath "$4")"
context_start=$((start-5)); [ "$context_start" -ge 0 ]
export TORCH_HOME="$here/cache-torch" OMP_NUM_THREADS=4 MKL_NUM_THREADS=4 OPENBLAS_NUM_THREADS=1 WANDB_MODE=disabled
ffmpeg -hide_banner -loglevel error -y -ss "$context_start" -i "$source" -t 40 -ar 44100 -ac 2 -c:a pcm_s16le "$work/context.wav"
ffmpeg -hide_banner -loglevel error -y -ss "$start" -i "$source" -t 30 -ar 16000 -ac 1 -c:a pcm_s16le "$work/mixed.wav"
"$here/ymt-venv/bin/python" -m demucs -n htdemucs -d cpu -j 1 --shifts 0 --two-stems vocals -o "$work/sep" "$work/context.wav"
ffmpeg -hide_banner -loglevel error -y -ss 5 -i "$work/sep/htdemucs/context/vocals.wav" -t 30 -ar 16000 -ac 1 -c:a pcm_s16le "$work/separated.wav"
(cd "$here/yourmt3"; "$here/ymt-venv/bin/python" -u run_local.py "$work/mixed.wav" "$work/separated.wav")
for f in "$work/mixed.wav" "$work/separated.wav"; do
 "$here/ymt-venv/bin/python" "$here/role-metrics.py" "$f.notes.json" > "$f.role-aggregate.jsonl"
 "$here/ymt-venv/bin/python" - "$f" <<'PY'
import json,sys
p=sys.argv[1]
data=json.load(open(p+'.notes.json'))
lead=[{'pitch':a['pitch'],'start':a['onset'],'duration':a['offset']-a['onset'],'velocity':.7,'track':'lead vocal'} for a in data if not a['is_drum'] and a['program']==100]
lead.sort(key=lambda a:a['start'])
json.dump(lead,open(p+'.private-lead.json','w'))
print('lead event count',len(lead))
PY
 if "$here/ymt-venv/bin/python" -c "import json,sys;sys.exit(not bool(json.load(open(sys.argv[1]))))" "$f.private-lead.json"; then
   node "$here/timing-measure-class.mjs" "$f.private-lead.json" "$bpm" > "$f.lead-aggregate.jsonl"
   # Use same separated PCM for both event lists. Bias toward separated route
   # explicitly reported; this is NOT an annotated reference.
   "$here/ymt-venv/bin/python" "$here/stem-evidence.py" "$work/separated.wav" --kind isolated-stem --notes "$f.notes.json" --program 100 > "$f.shared-proxy-aggregate.json"
 else
   printf '{"lead":0,"route":"not applicable"}\n' > "$f.lead-aggregate.jsonl"
 fi
done
