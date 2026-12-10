import { PianoAudio } from "./audio.js";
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
  PLAYBACK,
  buildExerciseState,
  clampStartMidi,
  clampTopRepeats,
  exerciseStartBounds,
  getExercise,
  normalizeDirection,
} from "./exercises.js";
import { buildNote, midiToNoteName, NOTE_NAMES_FLAT } from "./music.js";

const STORAGE_KEY = "vocalpractice-preferences-v1";
const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

const state = {
  exerciseId: DEFAULT_EXERCISE_ID,
  startMidi: DEFAULT_START_MIDI,
  topRepeats: DEFAULT_TOP_REPEATS,
  direction: DEFAULT_DIRECTION,
  freeNote: null,
  step: 0,
  exercise: null,
  keyboardRangeKey: "",
  sequenceKey: "",
  topRepeatOptionsKey: "",
  lastScrolledStart: null,
  pressedMidis: new Set(),
  pressedTimers: new Map(),
  visualTimers: new Set(),
  playbackToken: 0,
  audioReady: false,
  audioStatus: "loading",
  audioLoadPromise: null,
};

const audio = new PianoAudio();

const elements = {
  toolbar: document.getElementById("toolbar"),
  practiceCard: document.getElementById("practice-card"),
  audioStatus: document.getElementById("audio-status"),
  audioStatusText: document.getElementById("audio-status-text"),
  exerciseSelect: document.getElementById("exercise-select"),
  topRepeatField: document.getElementById("top-repeat-field"),
  topRepeatSelect: document.getElementById("top-repeat-select"),
  directionField: document.getElementById("direction-field"),
  directionUp: document.getElementById("direction-up"),
  directionDown: document.getElementById("direction-down"),
  startField: document.getElementById("start-field"),
  startFieldLabel: document.getElementById("start-field-label"),
  startNoteLabel: document.getElementById("start-note-label"),
  startHint: document.getElementById("start-hint"),
  patternLabel: document.getElementById("pattern-label"),
  patternName: document.getElementById("pattern-name"),
  currentNote: document.getElementById("current-note"),
  currentFrequency: document.getElementById("current-frequency"),
  stepLabel: document.getElementById("step-label"),
  stageRange: document.getElementById("stage-range"),
  progressFill: document.getElementById("progress-fill"),
  exerciseTitle: document.getElementById("exercise-title"),
  exerciseDescription: document.getElementById("exercise-description"),
  stageHint: document.getElementById("stage-hint"),
  actions: document.getElementById("actions"),
  sequencePanel: document.getElementById("sequence-panel"),
  progressTrack: document.getElementById("progress-track"),
  playButton: document.getElementById("play-button"),
  nextButton: document.getElementById("next-button"),
  restartButton: document.getElementById("restart-button"),
  message: document.getElementById("message"),
  sequence: document.getElementById("sequence"),
  sequenceSummary: document.getElementById("sequence-summary"),
  sequenceMeta: document.getElementById("sequence-meta"),
  keyboard: document.getElementById("keyboard"),
  keyboardHint: document.querySelector(".keyboard-hint"),
  keyboardLegend: document.getElementById("keyboard-legend"),
};

function isFreeMode() {
  return state.exerciseId === FREE_PRACTICE_ID;
}

function loadPreferences() {
  let stored = null;
  try {
    stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
  } catch (_error) {
    stored = null;
  }

  const storedIsFree = Boolean(stored && stored.exerciseId === FREE_PRACTICE_ID);
  const exerciseId =
    stored &&
    (storedIsFree || EXERCISES.some((item) => item.id === stored.exerciseId))
      ? stored.exerciseId
      : DEFAULT_EXERCISE_ID;
  // Free practice has no start note, but we still keep a valid start value for
  // when the user switches back to an exercise.
  const selectedExercise = getExercise(
    storedIsFree ? DEFAULT_EXERCISE_ID : exerciseId,
  );
  const direction =
    stored && (stored.direction === "up" || stored.direction === "down")
      ? stored.direction
      : DEFAULT_DIRECTION;
  const startMidi =
    stored && Number.isFinite(Number(stored.startMidi))
      ? clampStartMidi(stored.startMidi, selectedExercise, direction)
      : DEFAULT_START_MIDI;
  // Keep the raw repeat preference (1-4) even when the selected exercise only
  // offers one option. Switching back to the octave arpeggio restores it.
  const topRepeats =
    stored && Number.isFinite(Number(stored.topRepeats))
      ? clampTopRepeats(stored.topRepeats)
      : DEFAULT_TOP_REPEATS;

  state.exerciseId = exerciseId;
  state.startMidi = startMidi;
  state.topRepeats = topRepeats;
  state.direction = direction;
}

function savePreferences() {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        exerciseId: state.exerciseId,
        startMidi: state.startMidi,
        topRepeats: state.topRepeats,
        direction: state.direction,
      }),
    );
  } catch (_error) {
    // Private mode may reject storage; the in-memory state still works.
  }
}

function refreshExercise() {
  state.exercise = buildExerciseState({
    exerciseId: state.exerciseId,
    startMidi: state.startMidi,
    topRepeats: state.topRepeats,
    step: state.step,
    direction: state.direction,
  });
  state.exerciseId = state.exercise.exercise.id;
  state.startMidi = state.exercise.startMidi;
  state.step = state.exercise.step;
  state.direction = state.exercise.direction;
  return state.exercise;
}

function populateExerciseSelect() {
  const freeOption = document.createElement("option");
  freeOption.value = FREE_PRACTICE_ID;
  freeOption.textContent = "自由练习";
  elements.exerciseSelect.appendChild(freeOption);

  for (const exercise of EXERCISES) {
    const option = document.createElement("option");
    option.value = exercise.id;
    option.textContent = exercise.name;
    elements.exerciseSelect.appendChild(option);
  }
}

function syncTopRepeatOptions(exercise) {
  const options = exercise.exercise.topNoteRepeatOptions;
  const key = options.join(",");
  if (state.topRepeatOptionsKey !== key) {
    elements.topRepeatSelect.innerHTML = "";
    for (const value of options) {
      const option = document.createElement("option");
      option.value = String(value);
      option.textContent = `${value} 次`;
      elements.topRepeatSelect.appendChild(option);
    }
    state.topRepeatOptionsKey = key;
  }
  elements.topRepeatSelect.disabled = options.length <= 1;
  elements.topRepeatSelect.value = String(exercise.topRepeats);
}

function syncDirectionButtons(exercise) {
  for (const [button, value] of [
    [elements.directionUp, "up"],
    [elements.directionDown, "down"],
  ]) {
    const isActive = exercise.direction === value;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  }
}

function render() {
  if (isFreeMode()) {
    renderFree();
    return;
  }

  const exercise = refreshExercise();
  elements.toolbar.classList.remove("free-mode");
  elements.practiceCard.classList.remove("free-mode");
  elements.actions.classList.remove("hidden");
  elements.sequencePanel.classList.remove("hidden");
  elements.progressTrack.classList.remove("hidden");
  elements.startField.classList.remove("hidden");
  elements.startFieldLabel.textContent = "起始音";
  elements.startHint.textContent = "点击琴键移调";
  elements.keyboardHint.textContent =
    "点击 C2–C6 选择起始音；键盘可用方向键移动。";
  elements.keyboardLegend.classList.remove("hidden");

  elements.exerciseSelect.value = exercise.exercise.id;
  syncTopRepeatOptions(exercise);
  elements.startNoteLabel.textContent = exercise.startName;

  elements.currentNote.textContent = exercise.current.name;
  elements.currentNote.classList.remove("free-empty");
  elements.currentFrequency.textContent =
    `钢琴 ${exercise.current.frequencyHz.toFixed(2)} Hz`;
  elements.stepLabel.textContent = `第 ${exercise.step + 1} / ${exercise.total} 音`;
  elements.stageRange.textContent =
    `音域 ${midiToNoteName(exercise.lowMidi)}–${midiToNoteName(exercise.highMidi)}`;
  elements.progressFill.style.width = `${((exercise.step + 1) / exercise.total) * 100}%`;

  elements.exerciseTitle.textContent = exercise.exercise.name;
  elements.exerciseDescription.textContent =
    exercise.topRepeats > 1
      ? `${exercise.exercise.description}（最高音重复 ${exercise.topRepeats} 次）`
      : exercise.exercise.description;
  elements.patternLabel.textContent = exercise.patternLabel;
  elements.patternName.textContent = exercise.patternHint;

  const directionMode = exercise.supportsDirection;
  elements.playButton.textContent = directionMode ? "和弦 + 音阶" : "和弦 + 琶音";
  elements.stageHint.textContent = directionMode
    ? "播放时琴键会同步亮起；最后一个音会延长为 1 秒。"
    : "播放时琴键会同步亮起，跟着亮起的琴键依次演唱。";
  elements.topRepeatField.classList.toggle("hidden", directionMode);
  elements.directionField.classList.toggle("hidden", !directionMode);
  syncDirectionButtons(exercise);

  renderSequence(exercise);
  renderKeyboard(exercise);
  maybeScrollKeyboardToStart(exercise.startMidi);
}

function renderFree() {
  const freeNote = state.freeNote;
  state.exercise = null;

  elements.toolbar.classList.add("free-mode");
  elements.practiceCard.classList.add("free-mode");
  elements.exerciseSelect.value = FREE_PRACTICE_ID;
  elements.topRepeatField.classList.add("hidden");
  elements.directionField.classList.add("hidden");

  elements.startField.classList.remove("hidden");
  elements.startFieldLabel.textContent = "当前音";
  elements.startNoteLabel.textContent = freeNote ? freeNote.name : "—";
  elements.startHint.textContent = freeNote ? "点击琴键继续" : "点击琴键播放";

  elements.currentNote.textContent = freeNote ? freeNote.name : "♪";
  elements.currentNote.classList.toggle("free-empty", !freeNote);
  elements.currentFrequency.textContent = freeNote
    ? `钢琴 ${freeNote.frequencyHz.toFixed(2)} Hz`
    : "点击琴键播放";
  elements.stepLabel.textContent = "自由练习";
  elements.stageRange.textContent =
    `音域 ${midiToNoteName(FREE_PRACTICE_KEYBOARD_LOW_MIDI)}–${midiToNoteName(FREE_PRACTICE_KEYBOARD_HIGH_MIDI)}`;
  elements.progressTrack.classList.add("hidden");
  elements.stageHint.textContent = "点击任意琴键，立即播放对应音高。";

  elements.exerciseTitle.textContent = "自由练习";
  elements.exerciseDescription.textContent =
    "点击任意琴键即可试听音高；聚焦琴键后可用方向键移动，按 Enter 播放。";
  elements.patternLabel.textContent = "自由弹奏";
  elements.patternName.textContent = "free play";
  elements.actions.classList.add("hidden");
  elements.sequencePanel.classList.add("hidden");
  elements.keyboardHint.textContent =
    "点击任意琴键播放；琴键可左右滑动，方向键移动。";
  elements.keyboardLegend.classList.add("hidden");
  elements.message.textContent = freeNote
    ? `最近播放：${freeNote.name}。`
    : "点击下方琴键开始。";
  elements.message.dataset.kind = "info";

  renderFreeKeyboard();
}

function renderFreeKeyboard() {
  const rangeKey = `free:${FREE_PRACTICE_KEYBOARD_LOW_MIDI}-${FREE_PRACTICE_KEYBOARD_HIGH_MIDI}`;
  if (state.keyboardRangeKey !== rangeKey) {
    buildKeyboard(
      FREE_PRACTICE_KEYBOARD_LOW_MIDI,
      FREE_PRACTICE_KEYBOARD_HIGH_MIDI,
    );
    state.keyboardRangeKey = rangeKey;
    state.lastScrolledStart = null;
  }
  updateKeyboardClasses();
  maybeScrollKeyboardToStart(state.freeNote ? state.freeNote.midi : 60);
}

function renderSequence(exercise) {
  if (state.sequenceKey !== exercise.signature) {
    const fragment = document.createDocumentFragment();
    exercise.notes.forEach((note, index) => {
      const chip = document.createElement("div");
      chip.className = "sequence-note";
      chip.dataset.index = String(index);

      const isFinal = index === exercise.notes.length - 1;
      const hasLongFinalNote =
        isFinal && exercise.finalNoteDurationMs > PLAYBACK.sampleDurationMs;
      if (hasLongFinalNote) {
        chip.classList.add("final");
        chip.title = `最后一个音，延长为 ${exercise.finalNoteDurationMs / 1000} 秒`;
      } else {
        chip.title = note.name;
      }

      const position = document.createElement("small");
      position.textContent = hasLongFinalNote
        ? `${index + 1} · ${exercise.finalNoteDurationMs / 1000}s`
        : String(index + 1);
      const name = document.createElement("strong");
      name.textContent = note.name;

      chip.appendChild(position);
      chip.appendChild(name);
      fragment.appendChild(chip);
    });
    elements.sequence.innerHTML = "";
    elements.sequence.appendChild(fragment);
    state.sequenceKey = exercise.signature;
  }

  for (const chip of elements.sequence.querySelectorAll(".sequence-note")) {
    const index = Number(chip.dataset.index);
    chip.classList.toggle("active", index === exercise.step);
    chip.classList.toggle("past", index < exercise.step);
  }

  elements.sequenceSummary.textContent =
    `第 ${exercise.step + 1} / ${exercise.total} 音 · ${exercise.current.name}`;
  elements.sequenceMeta.textContent = `共 ${exercise.total} 个音`;
}

function renderKeyboard(exercise) {
  const rangeKey = `${exercise.keyboardLowMidi}-${exercise.keyboardHighMidi}`;
  if (state.keyboardRangeKey !== rangeKey) {
    buildKeyboard(exercise.keyboardLowMidi, exercise.keyboardHighMidi);
    state.keyboardRangeKey = rangeKey;
    state.lastScrolledStart = null;
  }
  updateKeyboardClasses(exercise);
}

function buildKeyboard(lowMidi, highMidi) {
  elements.keyboard.innerHTML = "";
  const notes = [];
  for (let midi = lowMidi; midi <= highMidi; midi += 1) {
    notes.push(buildNote(midi));
  }
  const whiteNotes = notes.filter(
    (note) => !BLACK_PITCH_CLASSES.has(note.midi % 12),
  );
  const whiteIndexByMidi = new Map(
    whiteNotes.map((note, index) => [note.midi, index]),
  );

  const whiteRow = document.createElement("div");
  whiteRow.className = "white-keys";
  whiteRow.style.setProperty(
    "--white-key-count",
    String(Math.max(1, whiteNotes.length)),
  );

  for (const note of whiteNotes) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "key white";
    button.dataset.midi = String(note.midi);
    button.title = note.name;
    button.tabIndex = -1;
    button.setAttribute("aria-label", `钢琴键 ${note.name}`);
    button.addEventListener("click", () => handleKeyClick(note.midi));

    if (NOTE_NAMES_FLAT[note.midi % 12] === "C") {
      const label = document.createElement("span");
      label.className = "key-label";
      label.textContent = note.name;
      button.appendChild(label);
    }
    whiteRow.appendChild(button);
  }

  elements.keyboard.appendChild(whiteRow);

  for (const note of notes) {
    if (!BLACK_PITCH_CLASSES.has(note.midi % 12)) {
      continue;
    }
    const previousWhiteIndex = whiteIndexByMidi.get(note.midi - 1);
    if (previousWhiteIndex === undefined) {
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "key black";
    button.dataset.midi = String(note.midi);
    button.title = note.name;
    button.tabIndex = -1;
    button.setAttribute("aria-label", `钢琴键 ${note.name}`);
    button.style.left = `${((previousWhiteIndex + 1) / whiteNotes.length) * 100}%`;
    button.addEventListener("click", () => handleKeyClick(note.midi));
    whiteRow.appendChild(button);
  }
}

function updateKeyboardClasses(exercise = state.exercise) {
  if (isFreeMode()) {
    let hasTabStop = false;
    for (const button of elements.keyboard.querySelectorAll(".key")) {
      const midi = Number(button.dataset.midi);
      const isCurrent = Boolean(
        state.freeNote && midi === state.freeNote.midi,
      );
      const isPressed = state.pressedMidis.has(midi);
      button.classList.remove("start-note", "preview-only");
      button.classList.toggle("current", isCurrent);
      button.classList.toggle("pressed", isPressed);
      button.setAttribute("aria-pressed", String(isCurrent || isPressed));

      const suffix = [
        isCurrent ? "最近播放" : "",
        isPressed ? "正在播放" : "",
      ]
        .filter(Boolean)
        .join("，");
      button.setAttribute(
        "aria-label",
        `钢琴键 ${midiToNoteName(midi)}${suffix ? `，${suffix}` : ""}`,
      );

      if (isCurrent) {
        button.tabIndex = 0;
        hasTabStop = true;
      } else {
        button.tabIndex = -1;
      }
    }
    if (!hasTabStop) {
      const preferredKey =
        elements.keyboard.querySelector('.key[data-midi="60"]') ||
        elements.keyboard.querySelector(".key");
      if (preferredKey) {
        preferredKey.tabIndex = 0;
      }
    }
    return;
  }

  if (!exercise) {
    return;
  }
  const [startLow, startHigh] = exerciseStartBounds(
    exercise.exercise,
    exercise.direction,
  );
  let hasTabStop = false;
  for (const button of elements.keyboard.querySelectorAll(".key")) {
    const midi = Number(button.dataset.midi);
    const isStart = midi === exercise.startMidi;
    const isCurrent = midi === exercise.current.midi;
    const isPressed = state.pressedMidis.has(midi);
    const previewOnly = midi < startLow || midi > startHigh;
    button.classList.toggle("start-note", isStart);
    button.classList.toggle("current", isCurrent);
    button.classList.toggle("pressed", isPressed);
    button.classList.toggle("preview-only", previewOnly);
    button.setAttribute("aria-pressed", String(isStart || isCurrent || isPressed));

    const suffix = [
      isStart ? "起始音" : "",
      isCurrent ? "当前音" : "",
      isPressed ? "正在播放" : "",
      previewOnly ? "不可作为起始音" : "",
    ]
      .filter(Boolean)
      .join("，");
    button.setAttribute(
      "aria-label",
      `钢琴键 ${midiToNoteName(midi)}${suffix ? `，${suffix}` : ""}`,
    );

    if (isStart) {
      button.tabIndex = 0;
      hasTabStop = true;
    } else {
      button.tabIndex = -1;
    }
  }
  if (!hasTabStop) {
    const firstKey = elements.keyboard.querySelector(".key");
    if (firstKey) {
      firstKey.tabIndex = 0;
    }
  }
}

function maybeScrollKeyboardToStart(midi) {
  if (state.lastScrolledStart === midi) {
    return;
  }
  state.lastScrolledStart = midi;
  window.requestAnimationFrame(() => {
    const key = elements.keyboard.querySelector(`.key[data-midi="${midi}"]`);
    if (!key) {
      return;
    }
    const keyboardRect = elements.keyboard.getBoundingClientRect();
    const keyRect = key.getBoundingClientRect();
    if (keyRect.left >= keyboardRect.left && keyRect.right <= keyboardRect.right) {
      return;
    }
    const delta =
      keyRect.left -
      keyboardRect.left -
      (keyboardRect.width - keyRect.width) / 2;
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    elements.keyboard.scrollTo({
      left: Math.max(0, elements.keyboard.scrollLeft + delta),
      behavior: reduceMotion ? "auto" : "smooth",
    });
  });
}

function setMessage(text, kind = "info") {
  elements.message.textContent = text;
  elements.message.dataset.kind = kind;
}

function setAudioStatus(status, text) {
  state.audioStatus = status;
  elements.audioStatus.dataset.state = status;
  elements.audioStatusText.textContent = text;
  elements.audioStatus.setAttribute("aria-disabled", String(status !== "error"));
  elements.audioStatus.tabIndex = status === "error" ? 0 : -1;
}

async function loadAudio() {
  if (state.audioReady) {
    return true;
  }
  if (state.audioLoadPromise) {
    return state.audioLoadPromise;
  }

  setAudioStatus("loading", "钢琴音色加载中…");
  const promise = audio
    .loadAll()
    .then(() => {
      state.audioReady = true;
      setAudioStatus("ready", "钢琴音色已就绪");
      return true;
    })
    .catch((error) => {
      state.audioReady = false;
      setAudioStatus("error", "音色加载失败 · 点击重试");
      setMessage(`钢琴音色加载失败：${error.message}`, "error");
      throw error;
    })
    .finally(() => {
      state.audioLoadPromise = null;
    });

  state.audioLoadPromise = promise;
  return promise;
}

async function ensureAudioReady() {
  if (state.audioReady) {
    return true;
  }
  try {
    await loadAudio();
    return true;
  } catch (_error) {
    return false;
  }
}

function clearVisualTimers() {
  for (const timerId of state.visualTimers) {
    window.clearTimeout(timerId);
  }
  state.visualTimers.clear();
}

function clearPressedHighlights() {
  for (const timerId of state.pressedTimers.values()) {
    window.clearTimeout(timerId);
  }
  state.pressedTimers.clear();
  state.pressedMidis.clear();
  updateKeyboardClasses();
}

function highlightKey(midi, durationMs) {
  const existing = state.pressedTimers.get(midi);
  if (existing) {
    window.clearTimeout(existing);
  }
  state.pressedMidis.add(midi);
  updateKeyboardClasses();
  const timerId = window.setTimeout(() => {
    state.pressedMidis.delete(midi);
    state.pressedTimers.delete(midi);
    updateKeyboardClasses();
  }, Math.max(120, Number(durationMs) || 500));
  state.pressedTimers.set(midi, timerId);
}

function scheduleHighlight(midis, when, durationMs, token) {
  const delayMs = Math.max(0, (when - audio.currentTime) * 1000);
  const timerId = window.setTimeout(() => {
    state.visualTimers.delete(timerId);
    if (token !== state.playbackToken) {
      return;
    }
    for (const midi of midis) {
      highlightKey(midi, durationMs);
    }
  }, delayMs);
  state.visualTimers.add(timerId);
}

function beginPlayback() {
  state.playbackToken += 1;
  audio.stopAll();
  clearVisualTimers();
  clearPressedHighlights();
  // Kick off resume inside the click handler; browsers require a gesture.
  audio.unlock().catch(() => {});
  return state.playbackToken;
}

function stopPlayback() {
  state.playbackToken += 1;
  audio.stopAll();
  clearVisualTimers();
  clearPressedHighlights();
}

async function playFull() {
  const token = beginPlayback();
  const exercise = state.exercise;
  setMessage(`正在准备 ${exercise.startName} 起始的${exercise.exercise.name}…`);

  if (!(await ensureAudioReady())) {
    return;
  }
  if (token !== state.playbackToken) {
    return;
  }

  let noteBuffers;
  let chordBuffers;
  try {
    [noteBuffers, chordBuffers] = await Promise.all([
      Promise.all(
        exercise.notes.map((note, index) =>
          audio.decodeNote(exercise.noteDurations[index], note.name),
        ),
      ),
      Promise.all(
        exercise.chordNotes.map((note) =>
          audio.decodeNote(PLAYBACK.chordSampleDurationMs, note.name),
        ),
      ),
    ]);
  } catch (error) {
    setMessage(`音频准备失败：${error.message}`, "error");
    return;
  }

  if (token !== state.playbackToken) {
    return;
  }

  const running = await audio.unlock();
  if (!running) {
    setMessage("浏览器暂时阻止了音频播放，请再点一次。", "warn");
    return;
  }
  if (token !== state.playbackToken) {
    return;
  }

  const chordStart = audio.currentTime + PLAYBACK.leadSeconds;
  exercise.chordNotes.forEach((note, index) => {
    audio.scheduleBuffer(chordBuffers[index], chordStart, 0.35);
  });
  scheduleHighlight(
    exercise.chordNotes.map((note) => note.midi),
    chordStart,
    PLAYBACK.chordSampleDurationMs,
    token,
  );

  const arpeggioStart =
    chordStart + (PLAYBACK.chordHoldMs + PLAYBACK.chordGapMs) / 1000;
  exercise.notes.forEach((note, index) => {
    const when =
      arpeggioStart + (index * PLAYBACK.noteIntervalMs) / 1000;
    audio.scheduleBuffer(noteBuffers[index], when, 0.52);
    scheduleHighlight([note.midi], when, exercise.noteDurations[index], token);
  });

  setMessage(`正在播放 ${exercise.startName} 起始的${exercise.exercise.name}。`);
}

async function playSingle(
  note,
  {
    volume = 0.9,
    statusMessage = null,
    durationMs = PLAYBACK.sampleDurationMs,
  } = {},
) {
  const token = beginPlayback();
  setMessage(statusMessage || `正在准备 ${note.name}…`);

  if (!(await ensureAudioReady())) {
    return;
  }
  if (token !== state.playbackToken) {
    return;
  }

  let buffer;
  try {
    buffer = await audio.decodeNote(durationMs, note.name);
  } catch (error) {
    setMessage(`音频准备失败：${error.message}`, "error");
    return;
  }
  if (token !== state.playbackToken) {
    return;
  }

  const running = await audio.unlock();
  if (!running) {
    setMessage("浏览器暂时阻止了音频播放，请再点一次。", "warn");
    return;
  }
  if (token !== state.playbackToken) {
    return;
  }

  const when = audio.currentTime + 0.03;
  audio.scheduleBuffer(buffer, when, volume);
  scheduleHighlight([note.midi], when, durationMs, token);
  setMessage(statusMessage || `播放 ${note.name}。`);
}

async function handleNext() {
  const exercise = state.exercise;
  const wasLastNote = exercise.step >= exercise.total - 1;
  stopPlayback();

  if (wasLastNote) {
    state.step = 0;
    render();
    await playFull();
    return;
  }

  state.step += 1;
  render();
  await playSingle(state.exercise.current, {
    durationMs: state.exercise.noteDurations[state.exercise.step],
  });
}

async function handleRestart() {
  stopPlayback();
  state.step = 0;
  render();
  await playFull();
}

async function handleExerciseChange() {
  stopPlayback();
  state.exerciseId = elements.exerciseSelect.value;
  state.direction = normalizeDirection(state.direction);
  state.step = 0;
  savePreferences();
  render();
  if (!isFreeMode()) {
    await playFull();
  }
}

async function handleTopRepeatsChange() {
  stopPlayback();
  state.topRepeats = clampTopRepeats(Number(elements.topRepeatSelect.value));
  state.step = 0;
  savePreferences();
  render();
  if (!isFreeMode()) {
    await playFull();
  }
}

async function handleDirectionChange(direction) {
  const normalized = normalizeDirection(direction);
  if (state.direction === normalized) {
    return;
  }
  stopPlayback();
  state.direction = normalized;
  state.step = 0;
  savePreferences();
  render();
  if (!isFreeMode()) {
    await playFull();
  }
}

async function handleKeyClick(midi) {
  stopPlayback();

  if (isFreeMode()) {
    const note = buildNote(midi);
    state.freeNote = note;
    renderFree();
    await playSingle(note, {
      durationMs: FREE_PRACTICE_NOTE_DURATION_MS,
      volume: 0.9,
      statusMessage: `播放 ${note.name} · ${note.frequencyHz.toFixed(2)} Hz`,
    });
    return;
  }

  const exercise = state.exercise.exercise;
  const [startLow, startHigh] = exerciseStartBounds(
    exercise,
    state.exercise.direction,
  );

  if (midi >= startLow && midi <= startHigh) {
    state.startMidi = midi;
    state.step = 0;
    savePreferences();
    render();
    maybeScrollKeyboardToStart(midi);
    await playFull();
    return;
  }

  const warning = `起始音需在 ${midiToNoteName(startLow)}–${midiToNoteName(startHigh)} 之间；已试听 ${midiToNoteName(midi)}。`;
  setMessage(warning, "warn");
  await playSingle(buildNote(midi), { volume: 0.8, statusMessage: warning });
}

function handleKeyboardNavigation(event) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
    return;
  }
  const keys = Array.from(elements.keyboard.querySelectorAll(".key")).sort(
    (left, right) => Number(left.dataset.midi) - Number(right.dataset.midi),
  );
  if (!keys.length) {
    return;
  }
  const index = keys.indexOf(document.activeElement);
  const from = index === -1 ? 0 : index;
  let next = from;
  if (event.key === "ArrowLeft") {
    next = Math.max(0, from - 1);
  } else if (event.key === "ArrowRight") {
    next = Math.min(keys.length - 1, from + 1);
  } else if (event.key === "Home") {
    next = 0;
  } else if (event.key === "End") {
    next = keys.length - 1;
  }
  event.preventDefault();
  keys[next].focus();
}

function handleKeyboardFocus(event) {
  const key = event.target.closest(".key");
  if (!key) {
    return;
  }
  for (const other of elements.keyboard.querySelectorAll(".key")) {
    other.tabIndex = other === key ? 0 : -1;
  }
}

function bindEvents() {
  elements.keyboard.addEventListener("keydown", handleKeyboardNavigation);
  elements.keyboard.addEventListener("focusin", handleKeyboardFocus);

  elements.exerciseSelect.addEventListener("change", () => {
    handleExerciseChange().catch((error) => {
      setMessage(`切换练习失败：${error.message}`, "error");
    });
  });

  elements.topRepeatSelect.addEventListener("change", () => {
    handleTopRepeatsChange().catch((error) => {
      setMessage(`更新设置失败：${error.message}`, "error");
    });
  });

  elements.directionUp.addEventListener("click", () => {
    handleDirectionChange("up").catch((error) => {
      setMessage(`切换方向失败：${error.message}`, "error");
    });
  });

  elements.directionDown.addEventListener("click", () => {
    handleDirectionChange("down").catch((error) => {
      setMessage(`切换方向失败：${error.message}`, "error");
    });
  });

  elements.playButton.addEventListener("click", () => {
    playFull().catch((error) => {
      setMessage(`播放失败：${error.message}`, "error");
    });
  });

  elements.nextButton.addEventListener("click", () => {
    handleNext().catch((error) => {
      setMessage(`播放失败：${error.message}`, "error");
    });
  });

  elements.restartButton.addEventListener("click", () => {
    handleRestart().catch((error) => {
      setMessage(`播放失败：${error.message}`, "error");
    });
  });

  elements.audioStatus.addEventListener("click", () => {
    if (state.audioStatus === "error") {
      loadAudio().catch(() => {});
    }
  });

  document.addEventListener(
    "pointerdown",
    () => {
      audio.unlock().catch(() => {});
    },
    { once: true, capture: true },
  );
  document.addEventListener(
    "keydown",
    () => {
      audio.unlock().catch(() => {});
    },
    { once: true, capture: true },
  );

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopPlayback();
    }
  });
}

function init() {
  loadPreferences();
  populateExerciseSelect();
  if (!isFreeMode()) {
    refreshExercise();
  }
  render();
  bindEvents();
  loadAudio().catch(() => {});

  // A tiny read-only hook used by the browser checks. It is only created when
  // the page is opened with ?debug=1, so normal visitors never see it.
  if (new URLSearchParams(window.location.search).has("debug")) {
    window.__vocalPractice = { state, audio, playFull, playSingle, stopPlayback };
  }
}

init();
