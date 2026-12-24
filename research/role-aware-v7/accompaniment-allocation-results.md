# Additional existing-score comparison (closed)

Both authorized Library inputs contain exactly one MML@...; container with 6 comma-separated tracks and no page concatenation necessary. Tempo 131, extents 150.0000 s and 149.4275 s respectively. They are distinct finished arrangements and must not be combined. Neither establishes actual instrument identity; original lane #2 is preserved mechanically, not asserted to be the true bass. All original lanes contain broad pitch ranges. The same source-continuity allocator (no parameter change) allocated the four upper lanes, whose interval overlap peaks at 4.

| Metric | Christmas Dance | Christmas BasicPitch |
|---|---:|---:|
| Existing total attacks -> after | 3187 -> 3187 | 2020 -> 2020 |
| Accompaniment attacks -> after | 2738 -> 2738 | 1571 -> 1571 |
| Missing, added, unknown deleted | 0 / 0 / 0 | 0 / 0 / 0 |
| Accompaniment same-pitch onset recurrence <= 250ms | 88 -> 88 | 372 -> 372 |
| Accompaniment consecutive leaps > 12 semitones | 1004 -> 1004 | 176 -> 176 |
| Within-lane interval collisions | 0 -> 0 | 0 -> 0 |
| Accompaniment total chars | 11244 -> 12977 | 8015 -> 10285 |
| Max per-track chars | 2387 -> 3268 | 2152 -> 2485 |
| Melody (incl. rests) bytes | unchanged | unchanged |

Roundtrip preserves event multiset exactly, but the candidate is rejected: existing source-lane labels are post-arrangement, so the source-continuity assignment simply reorders lanes, and re-encoding increases MML length beyond 2400 chars. No improvement; no candidate emitted. Actual role-labelled raw detector events (and genuine onset evidence) are needed for meaningful line allocation and repair. Existing scores, source files and individual notes should not be shared externally. No app/game playback or production change.

Reproduce with `python allocation.py 'クリスマスダンス！.mml'` and `python allocation.py Christmas-BasicPitch.mml`.

App parser cross-check: initial velocity corrected to v15, range 28–101, velocity 0–15, and source-ID multiset equality checked. Run python -B app_parser_check.py. Actual arrange.js parseMML returns the identical full event multiset (pitch, start/end at 192ticks/Q, velocity) for originals and candidates, counts 996 / 3187 / 2020. UI/game playback not tested.
