# Sustained-note regression, 2026-12-16

At the default sensitivity 0.3, the Basic Pitch postprocessor is tested with
paired synthetic 22,050 Hz TimGM6mb/FluidSynth sounds: MIDI pitch 60 held for
3 seconds, and six separate 0.42 second notes 0.5 seconds apart. Both use GM
flute. Model inference was run through TensorFlow.js CPU, not an iPhone.

With sensitivity 0.5, before the change a held note produced 14 same-pitch
events and six repeated notes produced 12. Afterwards the same source produced
one and six respectively. At sensitivity 0.3 after the change, there was one
and six respectively. In the latter case the output was also encoded as MML
and parsed back: one and six events. The single note ended about 0.45 seconds
late due to the input instrument's release, so note-off accuracy is unresolved.

On the existing 28-second BEGANSing little_star vocal sample with its MIDI
reference, sensitivity 0.3, within 50 ms and identical pitch: before 23 of 42
matched, 59 detections, F1 0.455; afterwards 23 matched, 51 detections, F1
0.495. Median matched duration error changed from 82.0 to 72.2 ms. This one
sample does not establish general vocal accuracy. Repeated attacks much weaker
than the initial attack can be missed; mixtures and the user's actual song
need further testing. Existing single, chord, piano and ensemble benchmarks
were also run; the latter used WAV, so it is not directly comparable to the
older MP3 result.

Spotify notes the ambiguity of deciding where notes begin and end:
https://engineering.atspotify.com/2022/06/meet-basic-pitch
