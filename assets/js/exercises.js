import { buildNote, clamp, PIANO_MAX_MIDI, PIANO_MIN_MIDI } from "./music.js";

export const DEFAULT_EXERCISE_ID = "octave_arpeggio";
export const DEFAULT_START_MIDI = 48; // C3, matching the desktop app's default.
// The desktop app defaults to one top-note repeat, but its saved preference in
// this project is the octave arpeggio with the top note repeated four times.
// Starting there makes the web page match the usual desktop session.
export const DEFAULT_TOP_REPEATS = 4;
export const MAX_TOP_NOTE_REPEATS = 4;

// The start-note picker stays inside a comfortable singing range, exactly like
// the desktop app. Every exercise is still clamped to the 88-key piano.
export const EXERCISE_START_MIN_MIDI = 36; // C2
export const EXERCISE_START_MAX_MIDI = 84; // C6

// Exercise playback is deliberately fixed so the piano samples overlap slightly
// and the arpeggio keeps flowing between notes.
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
]);

const EXERCISE_BY_ID = new Map(EXERCISES.map((exercise) => [exercise.id, exercise]));

export function getExercise(exerciseId) {
  return EXERCISE_BY_ID.get(exerciseId) || EXERCISE_BY_ID.get(DEFAULT_EXERCISE_ID);
}

export function normalizeTopRepeats(value, exercise) {
  const raw = Number(value);
  const rounded = Number.isFinite(raw) ? Math.round(raw) : 1;
  const bounded = clamp(rounded, 1, MAX_TOP_NOTE_REPEATS);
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

export function exerciseStartBounds(exercise) {
  const low = Math.max(
    EXERCISE_START_MIN_MIDI,
    PIANO_MIN_MIDI - Math.min(...exercise.intervals),
  );
  const high = Math.min(
    EXERCISE_START_MAX_MIDI,
    PIANO_MAX_MIDI - Math.max(...exercise.intervals),
  );
  return [low, Math.max(low, high)];
}

export function exerciseKeyboardBounds(exercise) {
  const [startLow, startHigh] = exerciseStartBounds(exercise);
  return [
    Math.max(PIANO_MIN_MIDI, startLow + Math.min(...exercise.intervals)),
    Math.min(PIANO_MAX_MIDI, startHigh + Math.max(...exercise.intervals)),
  ];
}

export function clampStartMidi(midi, exercise) {
  const [low, high] = exerciseStartBounds(exercise);
  const value = Number(midi);
  return clamp(Number.isFinite(value) ? Math.round(value) : DEFAULT_START_MIDI, low, high);
}

export function buildExerciseState({
  exerciseId,
  startMidi,
  topRepeats,
  step = 0,
}) {
  const exercise = getExercise(exerciseId);
  const start = clampStartMidi(startMidi, exercise);
  const effectiveRepeats = normalizeTopRepeats(topRepeats, exercise);
  const intervals = intervalsWithTopRepeats(exercise.intervals, effectiveRepeats);
  const notes = intervals.map((interval) => buildNote(start + interval));

  const seen = new Set();
  const uniqueNotes = [];
  for (const note of notes) {
    if (!seen.has(note.midi)) {
      seen.add(note.midi);
      uniqueNotes.push(note);
    }
  }
  const chordNotes =
    exercise.chordNoteCount > 0
      ? uniqueNotes.slice(0, exercise.chordNoteCount)
      : uniqueNotes;

  const total = notes.length;
  const safeStep = clamp(Math.round(Number(step) || 0), 0, Math.max(0, total - 1));
  const midis = notes.map((note) => note.midi);

  return {
    exercise,
    notes,
    chordNotes,
    intervals,
    startMidi: start,
    startName: buildNote(start).name,
    topRepeats: effectiveRepeats,
    step: safeStep,
    total,
    current: notes[safeStep],
    lowMidi: Math.min(...midis),
    highMidi: Math.max(...midis),
    keyboardLowMidi: exerciseKeyboardBounds(exercise)[0],
    keyboardHighMidi: exerciseKeyboardBounds(exercise)[1],
    signature: `${exercise.id}:${start}:${effectiveRepeats}:${midis.join(",")}`,
  };
}
