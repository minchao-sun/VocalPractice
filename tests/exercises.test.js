import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

import { buildNote, midiToFrequency, midiToNoteName } from "../assets/js/music.js";
import {
  DEFAULT_DIRECTION,
  DEFAULT_EXERCISE_ID,
  DEFAULT_START_MIDI,
  DEFAULT_TOP_REPEATS,
  EXERCISES,
  FREE_PRACTICE_ID,
  FREE_PRACTICE_KEYBOARD_HIGH_MIDI,
  FREE_PRACTICE_KEYBOARD_LOW_MIDI,
  FREE_PRACTICE_NOTE_DURATION_MS,
  buildExerciseState,
  clampStartMidi,
  clampTopRepeats,
  exerciseKeyboardBounds,
  exerciseStartBounds,
  getExercise,
  normalizeDirection,
  normalizeTopRepeats,
} from "../assets/js/exercises.js";

const repoRoot = path.dirname(fileURLToPath(new URL("../package.json", import.meta.url)));

test("the personal default is the octave arpeggio with four top repeats", () => {
  assert.equal(DEFAULT_EXERCISE_ID, "octave_arpeggio");
  assert.equal(DEFAULT_START_MIDI, 48);
  assert.equal(DEFAULT_TOP_REPEATS, 4);

  const built = buildExerciseState({
    exerciseId: DEFAULT_EXERCISE_ID,
    startMidi: DEFAULT_START_MIDI,
    topRepeats: DEFAULT_TOP_REPEATS,
  });
  assert.equal(built.total, 10);
  assert.equal(built.current.name, "C3");
  assert.deepEqual(built.noteDurations, Array(10).fill(500));
  assert.equal(DEFAULT_DIRECTION, "up");
});

test("note names and frequencies match the desktop app", () => {
  assert.equal(midiToNoteName(21), "A0");
  assert.equal(midiToNoteName(48), "C3");
  assert.equal(midiToNoteName(49), "Db3");
  assert.equal(midiToNoteName(60), "C4");
  assert.equal(midiToNoteName(96), "C7");
  assert.equal(midiToNoteName(108), "C8");

  assert.equal(midiToFrequency(69), 440);
  assert.ok(Math.abs(midiToFrequency(48) - 130.81278265) < 1e-6);
  assert.equal(buildNote(60).name, "C4");
});

test("octave arpeggio expands the top note exactly like the desktop app", () => {
  const once = buildExerciseState({
    exerciseId: "octave_arpeggio",
    startMidi: 48,
    topRepeats: 1,
  });
  assert.deepEqual(
    once.notes.map((note) => note.midi),
    [48, 52, 55, 60, 55, 52, 48],
  );

  const repeated = buildExerciseState({
    exerciseId: "octave_arpeggio",
    startMidi: 48,
    topRepeats: 4,
  });
  assert.deepEqual(
    repeated.notes.map((note) => note.midi),
    [48, 52, 55, 60, 60, 60, 60, 55, 52, 48],
  );
  assert.equal(repeated.total, 10);
  assert.equal(repeated.startName, "C3");
  assert.equal(repeated.current.name, "C3");
});

test("the opening chord uses the first three distinct notes", () => {
  const exercise = buildExerciseState({
    exerciseId: "octave_arpeggio",
    startMidi: 48,
    topRepeats: 4,
  });
  assert.deepEqual(
    exercise.chordNotes.map((note) => note.name),
    ["C3", "E3", "G3"],
  );
});

test("free practice covers the sample keyboard with one-second notes", () => {
  assert.equal(FREE_PRACTICE_ID, "free_practice");
  assert.equal(FREE_PRACTICE_KEYBOARD_LOW_MIDI, 36);
  assert.equal(FREE_PRACTICE_KEYBOARD_HIGH_MIDI, 96);
  assert.equal(FREE_PRACTICE_NOTE_DURATION_MS, 1000);
  assert.equal(
    EXERCISES.some((exercise) => exercise.id === FREE_PRACTICE_ID),
    false,
  );
  assert.equal(
    FREE_PRACTICE_KEYBOARD_HIGH_MIDI - FREE_PRACTICE_KEYBOARD_LOW_MIDI + 1,
    61,
  );
});

test("basic scale ascends and descends with a one-second final note", () => {
  const up = buildExerciseState({
    exerciseId: "basic_scale",
    startMidi: 48,
    topRepeats: 1,
    direction: "up",
  });
  assert.deepEqual(
    up.notes.map((note) => note.midi),
    [48, 50, 52, 53, 55],
  );
  assert.deepEqual(up.noteDurations, [500, 500, 500, 500, 1000]);
  assert.equal(up.finalNoteDurationMs, 1000);
  assert.equal(up.total, 5);
  assert.equal(up.direction, "up");
  assert.equal(up.patternLabel, "1 · 2 · 3 · 4 · 5");
  assert.equal(up.patternHint, "scale up");
  assert.deepEqual(
    up.chordNotes.map((note) => note.name),
    ["C3", "E3", "G3"],
  );

  const down = buildExerciseState({
    exerciseId: "basic_scale",
    startMidi: 48,
    topRepeats: 4, // not offered by this exercise; it still resolves to 1
    direction: "down",
  });
  assert.deepEqual(
    down.notes.map((note) => note.midi),
    [55, 53, 52, 50, 48],
  );
  assert.deepEqual(down.noteDurations, [500, 500, 500, 500, 1000]);
  assert.deepEqual(
    down.chordNotes.map((note) => note.name),
    ["C3", "E3", "G3"],
  );
  assert.equal(down.direction, "down");
  assert.equal(down.patternLabel, "5 · 4 · 3 · 2 · 1");
  assert.equal(down.patternHint, "scale down");
  assert.equal(down.startName, "C3");
  assert.equal(down.current.name, "G3");
  assert.equal(down.total, 5);

  const fallback = buildExerciseState({
    exerciseId: "basic_scale",
    startMidi: 48,
    direction: "sideways",
  });
  assert.equal(fallback.direction, "up");
});

test("start note and keyboard bounds match the desktop app", () => {
  const octave = getExercise("octave_arpeggio");
  const short = getExercise("short_arpeggio");
  const scale = getExercise("basic_scale");
  assert.deepEqual(exerciseStartBounds(octave), [36, 84]);
  assert.deepEqual(exerciseKeyboardBounds(octave), [36, 96]);
  assert.deepEqual(exerciseKeyboardBounds(short), [36, 91]);
  assert.deepEqual(exerciseStartBounds(scale), [36, 84]);
  assert.deepEqual(exerciseKeyboardBounds(scale, "down"), [36, 91]);
  assert.equal(clampStartMidi(20, octave), 36);
  assert.equal(clampStartMidi(100, octave), 84);
  assert.equal(clampStartMidi(100, scale, "down"), 84);
});

test("repeat options are normalised per exercise", () => {
  const octave = getExercise("octave_arpeggio");
  const short = getExercise("short_arpeggio");
  assert.equal(normalizeTopRepeats(4, octave), 4);
  assert.equal(normalizeTopRepeats(9, octave), 4);
  assert.equal(normalizeTopRepeats(2, octave), 1);
  assert.equal(normalizeTopRepeats(4, short), 1);
  assert.equal(normalizeTopRepeats(4, getExercise("basic_scale")), 1);
  assert.equal(clampTopRepeats(0), 1);
  assert.equal(clampTopRepeats(2), 2);
  assert.equal(clampTopRepeats(9), 4);
});

test("direction values are normalised", () => {
  assert.equal(normalizeDirection("up"), "up");
  assert.equal(normalizeDirection("down"), "down");
  assert.equal(normalizeDirection("sideways"), "up");
  assert.equal(normalizeDirection(undefined), "up");
});

test("every exercise stays inside the trimmed sample range", () => {
  for (const exercise of EXERCISES) {
    for (const direction of ["up", "down"]) {
      for (let startMidi = 36; startMidi <= 84; startMidi += 1) {
        const built = buildExerciseState({
          exerciseId: exercise.id,
          startMidi,
          topRepeats: exercise.topNoteRepeatOptions.at(-1),
          direction,
        });
        assert.ok(built.lowMidi >= 36);
        assert.ok(built.highMidi <= 96);
        for (const duration of built.noteDurations) {
          assert.ok([500, 1000].includes(duration));
        }
      }
    }
  }
});

test("shipped sample JSON files cover every playable key", () => {
  const expected = [];
  for (let midi = 36; midi <= 96; midi += 1) {
    expected.push(midiToNoteName(midi));
  }

  for (const duration of [500, 1000]) {
    const file = path.join(repoRoot, "vendor", "piano-notes", `audio_${duration}.json`);
    const samples = JSON.parse(readFileSync(file, "utf8"));
    assert.deepEqual(Object.keys(samples), expected);

    for (const name of expected) {
      assert.equal(typeof samples[name], "string", `${duration}ms ${name} is a base64 string`);
      assert.ok(samples[name].length > 1000, `${duration}ms ${name} is not empty`);
    }
  }

  const firstBytes = Buffer.from(
    JSON.parse(
      readFileSync(
        path.join(repoRoot, "vendor", "piano-notes", "audio_500.json"),
        "utf8",
      ),
    ).C3,
    "base64",
  );
  assert.ok(
    firstBytes.subarray(0, 3).toString("ascii") === "ID3" ||
      (firstBytes[0] === 0xff && (firstBytes[1] & 0xe0) === 0xe0),
    "sample data looks like an MP3 frame",
  );
});
