Offline only, no changes to app. Requires NumPy, SciPy and Node. Use the same 22050 Hz mono f32le mix for the audio and the time-aligned note candidates. Run in a fresh directory. Supply the tempo used for the reference and a new output prefix.

    python experiments/ridge.py mix.raw detected.json > lanes.json
    node experiments/render-ridge.mjs lanes.json 130 Sample

Compare with arrangeScore using three lanes and the same notes, standard rhythm and dynamics. This prototype uses register clustering, harmonic peaks and continuity. It cannot recover undetected notes. Lower leads and long rests need independent evaluation. The MML is a three-lane experiment. Do not enable it by default.
