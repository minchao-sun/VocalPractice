#!/usr/bin/env python3
"""Trim the upstream Piano-Notes JSON files to the keys this site can play.

The upstream files contain 88 base64-encoded MP3 samples (one per piano key).
VocalPractice only exposes C2-C7, so shipping the whole keyboard would make the
initial download roughly three times larger than necessary.  This script keeps
the original MP3 bytes untouched and only removes unused keys.

Usage (from the repository root):

    python3 tools/build_samples.py \
        --source ../PitchTraining/web/vendor/piano-notes

The output is written to vendor/piano-notes/.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import shutil


# C2-C7.  The arpeggio needs at most C7 (start C6 + octave), and the keyboard
# shows the same span.
MIDI_MIN = 36
MIDI_MAX = 96
DURATIONS_MS = (500, 1000)
NOTE_NAMES_FLAT = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")


def midi_to_note_name(midi: int) -> str:
    return f"{NOTE_NAMES_FLAT[midi % 12]}{midi // 12 - 1}"


def build_subset(source: Path, duration_ms: int) -> dict[str, str]:
    source_file = source / f"audio_{duration_ms}.json"
    with source_file.open("r", encoding="utf-8") as handle:
        samples = json.load(handle)

    selected: dict[str, str] = {}
    missing: list[str] = []
    for midi in range(MIDI_MIN, MIDI_MAX + 1):
        name = midi_to_note_name(midi)
        if name not in samples:
            missing.append(name)
            continue
        selected[name] = samples[name]

    if missing:
        raise SystemExit(
            f"{source_file} is missing {len(missing)} required notes: {', '.join(missing)}"
        )
    return selected


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--source",
        type=Path,
        default=Path("../PitchTraining/web/vendor/piano-notes"),
        help="Directory containing the upstream audio_500.json / audio_1000.json files.",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("vendor/piano-notes"),
        help="Output directory (default: vendor/piano-notes).",
    )
    args = parser.parse_args()

    source = args.source.resolve()
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)

    for duration_ms in DURATIONS_MS:
        samples = build_subset(source, duration_ms)
        destination = out / f"audio_{duration_ms}.json"
        with destination.open("w", encoding="utf-8") as handle:
            # Compact JSON keeps the shipped file as small as possible.
            json.dump(samples, handle, ensure_ascii=False, separators=(",", ":"))
        size_kb = destination.stat().st_size / 1024
        print(f"{destination.name}: {len(samples)} notes, {size_kb:.0f} KiB")

    for name in ("LICENSE.md", "SOURCE.md"):
        shutil.copy2(source / name, out / name)
    print(f"Copied LICENSE.md and SOURCE.md to {out}")


if __name__ == "__main__":
    main()
