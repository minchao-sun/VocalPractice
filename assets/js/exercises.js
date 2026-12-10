import { buildNote, clamp, PIANO_MAX_MIDI, PIANO_MIN_MIDI } from "./music.js";

export const DEFAULT_EXERCISE_ID = "octave_arpeggio";
export const DEFAULT_START_MIDI = 48; // C3, matching the desktop app's default.
// The desktop app defaults to one top-note repeat, but its saved preference in
// this project is the octave arpeggio with the top note repeated four times.
// Starting there makes the web page match the usual desktop session.
export const DEFAULT_TOP_REPEATS = 4;
export const DEFAULT_DIRECTION = "up";
export const MAX_TOP_NOTE_REPEATS = 4;

// Free practice is a mode rather than a sequence exercise. It uses the full
// keyboard range covered by the bundled samples and lets each note ring for
// one second.
export const FREE_PRACTICE_ID = "free_practice";
export const FREE_PRACTICE_KEYBOARD_LOW_MIDI = 36; // C2
export const FREE_PRACTICE_KEYBOARD_HIGH_MIDI = 96; // C7
export const FREE_PRACTICE_NOTE_DURATION_MS = 1000;

// The start-note picker stays inside a comfortable singing range, exactly like
// the desktop app. Every exercise is still clamped to the 88-key piano.
export const EXERCISE_START_MIN_MIDI = 36; // C2
export const EXERCISE_START_MAX_MIDI = 84; // C6

// Exercise playback is deliberately fixed so the piano samples overlap slightly
// and the exercise keeps flowing between notes.
export const PLAYBACK = Object.freeze({
  sampleDurationMs: 500,
  noteIntervalMs: 300,
  chordSampleDurationMs: 1000,
  chordHoldMs: 1000,
  chordGapMs: 200,
  leadSeconds: 0.08,
});

export const EXERCISES = Object.freeze([
  Object.freeze({
    id: "octave_arpeggio",
    name: "八度琶音",
    description: "从起始音开始的主和弦琶音，上行再下行：1-3-5-8-5-3-1。",
    patternLabel: "1 · 3 · 5 · 8",
    patternHint: "octave arpeggio",
    intervals: Object.freeze([0, 4, 7, 12, 7, 4, 0]),
    chordNoteCount: 3,
    topNoteRepeatOptions: Object.freeze([1, 4]),
  }),
  Object.freeze({
    id: "short_arpeggio",
    name: "短琶音",
    description: "从起始音开始的主和弦短琶音：1-3-5-3-1。",
    patternLabel: "1 · 3 · 5",
    patternHint: "short arpeggio",
    intervals: Object.freeze([0, 4, 7, 4, 0]),
    chordNoteCount: 3,
    topNoteRepeatOptions: Object.freeze([1]),
  }),
  Object.freeze({
    id: "basic_scale",
    name: "基础音阶",
    description:
      "从起始音开始的上行或下行五音音阶：1-2-3-4-5 / 5-4-3-2-1。最后一个音延长为 1 秒。",
    patternLabel: "1 · 2 · 3 · 4 · 5",
    patternHint: "scale up",
    patternLabels: Object.freeze({
      up: "1 · 2 · 3 · 4 · 5",
      down: "5 · 4 · 3 · 2 · 1",
    }),
    patternHints: Object.freeze({
      up: "scale up",
      down: "scale down",
    }),
    // `intervals` is the default (ascending) pattern. Direction-specific
    // patterns are read through exerciseIntervals().
    intervals: Object.freeze([0, 2, 4, 5, 7]),
    directionIntervals: Object.freeze({
      up: Object.freeze([0, 2, 4, 5, 7]),
      down: Object.freeze([7, 5, 4, 2, 0]),
    }),
    // A scale is introduced by its tonic triad (1-3-5), not by its first
    // three scale degrees.
    chordIntervals: Object.freeze([0, 4, 7]),
    chordNoteCount: 3,
    topNoteRepeatOptions: Object.freeze([1]),
    finalNoteDurationMs: 1000,
  }),
]);

const EXERCISE_BY_ID = new Map(EXERCISES.map((exercise) => [exercise.id, exercise]));

export function getExercise(exerciseId) {
  return EXERCISE_BY_ID.get(exerciseId) || EXERCISE_BY_ID.get(DEFAULT_EXERCISE_ID);
}

export function normalizeDirection(value) {
  return value === "down" ? "down" : "up";
}

export function exerciseIntervals(exercise, direction = DEFAULT_DIRECTION) {
  if (exercise.directionIntervals) {
    return (
      exercise.directionIntervals[normalizeDirection(direction)] ||
      exercise.intervals
    );
  }
  return exercise.intervals;
}

export function clampTopRepeats(value) {
  const raw = Number(value);
  const rounded = Number.isFinite(raw) ? Math.round(raw) : 1;
  return clamp(rounded, 1, MAX_TOP_NOTE_REPEATS);
}

export function normalizeTopRepeats(value, exercise) {
  const bounded = clampTopRepeats(value);
  return exercise.topNoteRepeatOptions.includes(bounded)
    ? bounded
    : exercise.topNoteRepeatOptions[0];
}

export function intervalsWithTopRepeats(intervals, repeats) {
  const top = Math.max(...intervals);
  const result = [];
  let inserted = false;
  for (const interval of intervals) {
    if (interval !== top) {
      result.push(interval);
    } else if (!inserted) {
      for (let index = 0; index < repeats; index += 1) {
        result.push(top);
      }
      inserted = true;
    }
  }
  return result;
}

export function exerciseStartBounds(exercise, direction = DEFAULT_DIRECTION) {
  const intervals = exerciseIntervals(exercise, direction);
  const low = Math.max(
    EXERCISE_START_MIN_MIDI,
    PIANO_MIN_MIDI - Math.min(...intervals),
  );
  const high = Math.min(
    EXERCISE_START_MAX_MIDI,
    PIANO_MAX_MIDI - Math.max(...intervals),
  );
  return [low, Math.max(low, high)];
}

export function exerciseKeyboardBounds(exercise, direction = DEFAULT_DIRECTION) {
  const intervals = exerciseIntervals(exercise, direction);
  const [startLow, startHigh] = exerciseStartBounds(exercise, direction);
  return [
    Math.max(PIANO_MIN_MIDI, startLow + Math.min(...intervals)),
    Math.min(PIANO_MAX_MIDI, startHigh + Math.max(...intervals)),
  ];
}

export function clampStartMidi(midi, exercise, direction = DEFAULT_DIRECTION) {
  const [low, high] = exerciseStartBounds(exercise, direction);
  const value = Number(midi);
  return clamp(
    Number.isFinite(value) ? Math.round(value) : DEFAULT_START_MIDI,
    low,
    high,
  );
}

export function buildExerciseState({
  exerciseId,
  startMidi,
  topRepeats,
  step = 0,
  direction = DEFAULT_DIRECTION,
}) {
  const exercise = getExercise(exerciseId);
  const normalizedDirection = normalizeDirection(direction);
  const start = clampStartMidi(startMidi, exercise, normalizedDirection);
  const effectiveRepeats = normalizeTopRepeats(topRepeats, exercise);
  const intervals = intervalsWithTopRepeats(
    exerciseIntervals(exercise, normalizedDirection),
    effectiveRepeats,
  );
  const notes = intervals.map((interval) => buildNote(start + interval));

  let chordNotes;
  if (Array.isArray(exercise.chordIntervals) && exercise.chordIntervals.length) {
    chordNotes = exercise.chordIntervals.map((interval) =>
      buildNote(start + interval),
    );
  } else {
    const seen = new Set();
    const uniqueNotes = [];
    for (const note of notes) {
      if (!seen.has(note.midi)) {
        seen.add(note.midi);
        uniqueNotes.push(note);
      }
    }
    chordNotes =
      exercise.chordNoteCount > 0
        ? uniqueNotes.slice(0, exercise.chordNoteCount)
        : uniqueNotes;
  }

  const finalNoteDurationMs =
    Number(exercise.finalNoteDurationMs) > 0
      ? Number(exercise.finalNoteDurationMs)
      : PLAYBACK.sampleDurationMs;
  const noteDurations = notes.map((_note, index) =>
    index === notes.length - 1 ? finalNoteDurationMs : PLAYBACK.sampleDurationMs,
  );

  const total = notes.length;
  const safeStep = clamp(Math.round(Number(step) || 0), 0, Math.max(0, total - 1));
  const midis = notes.map((note) => note.midi);
  const [keyboardLowMidi, keyboardHighMidi] = exerciseKeyboardBounds(
    exercise,
    normalizedDirection,
  );
  const patternLabel =
    (exercise.patternLabels && exercise.patternLabels[normalizedDirection]) ||
    exercise.patternLabel;
  const patternHint =
    (exercise.patternHints && exercise.patternHints[normalizedDirection]) ||
    exercise.patternHint;

  return {
    exercise,
    notes,
    chordNotes,
    intervals,
    direction: normalizedDirection,
    supportsDirection: Boolean(exercise.directionIntervals),
    patternLabel,
    patternHint,
    startMidi: start,
    startName: buildNote(start).name,
    topRepeats: effectiveRepeats,
    step: safeStep,
    total,
    current: notes[safeStep],
    lowMidi: Math.min(...midis),
    highMidi: Math.max(...midis),
    keyboardLowMidi,
    keyboardHighMidi,
    noteDurations,
    finalNoteDurationMs,
    signature: `${exercise.id}:${start}:${normalizedDirection}:${effectiveRepeats}:${noteDurations.join(",")}:${midis.join(",")}`,
  };
}
