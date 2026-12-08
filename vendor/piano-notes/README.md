# Piano samples used by VocalPractice

The files here are trimmed copies of
[wilson428/Piano-Notes](https://github.com/wilson428/Piano-Notes), which derives
its samples from the University of Iowa Electronic Music Studios Steinway B
recordings. The upstream samples are MIT licensed; see `LICENSE.md`.

`tools/build_samples.py` in the repository root keeps only the notes this page
can play (MIDI 36–96, C2–C7) and leaves the original MP3 bytes untouched:

| File | Notes | Size |
| --- | --- | --- |
| `audio_500.json` | C2–C7, 0.5 s samples | ~690 KiB |
| `audio_1000.json` | C2–C7, 1 s samples | ~1.3 MiB |

The arpeggio notes use the 0.5 second samples; the opening chord uses the 1
second samples. Both files are fetched lazily by the browser and then decoded
with the Web Audio API.

Regenerate from a local PitchTraining checkout:

```bash
python3 tools/build_samples.py --source ../PitchTraining/web/vendor/piano-notes
```
