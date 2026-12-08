export const A4_MIDI = 69;
export const A4_HZ = 440;
export const PIANO_MIN_MIDI = 21;
export const PIANO_MAX_MIDI = 108;

export const NOTE_NAMES_FLAT = Object.freeze([
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
]);

export function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function midiToNoteName(midi) {
  const value = clamp(Math.round(Number(midi) || 0), 0, 127);
  return `${NOTE_NAMES_FLAT[value % 12]}${Math.floor(value / 12) - 1}`;
}

export function midiToFrequency(midi, a4Hz = A4_HZ) {
  return Number(a4Hz) * 2 ** ((Number(midi) - A4_MIDI) / 12);
}

export function buildNote(midi, a4Hz = A4_HZ) {
  const value = clamp(Math.round(Number(midi) || 0), 0, 127);
  return {
    midi: value,
    name: midiToNoteName(value),
    frequencyHz: midiToFrequency(value, a4Hz),
  };
}
