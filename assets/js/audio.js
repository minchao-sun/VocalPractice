const SAMPLE_BASE_URL = "vendor/piano-notes";

function base64ToArrayBuffer(base64) {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

function decodeAudioData(context, arrayBuffer) {
  return new Promise((resolve, reject) => {
    // The callback form keeps older Safari versions happy.
    let settled = false;
    const done = (buffer) => {
      if (!settled) {
        settled = true;
        resolve(buffer);
      }
    };
    const fail = (error) => {
      if (!settled) {
        settled = true;
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
    try {
      const maybePromise = context.decodeAudioData(arrayBuffer, done, fail);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(done, fail);
      }
    } catch (error) {
      fail(error);
    }
  });
}

export class PianoAudio {
  constructor({ baseUrl = SAMPLE_BASE_URL } = {}) {
    this.baseUrl = baseUrl;
    this.context = null;
    this.sampleSets = new Map();
    this.samplePromises = new Map();
    this.buffers = new Map();
    this.bufferPromises = new Map();
    this.sources = new Set();
  }

  getContext() {
    if (this.context) {
      return this.context;
    }
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      throw new Error("当前浏览器不支持 Web Audio API");
    }
    try {
      this.context = new AudioContextClass({ latencyHint: "interactive" });
    } catch (_error) {
      this.context = new AudioContextClass();
    }
    return this.context;
  }

  get currentTime() {
    return this.context ? this.context.currentTime : 0;
  }

  get state() {
    return this.context ? this.context.state : "suspended";
  }

  async unlock() {
    const context = this.getContext();
    if (context.state === "suspended") {
      try {
        await context.resume();
      } catch (_error) {
        // The next direct user gesture will try again.
      }
    }
    return context.state === "running";
  }

  async loadSampleSet(durationMs) {
    const duration = Number(durationMs);
    if (this.sampleSets.has(duration)) {
      return this.sampleSets.get(duration);
    }
    if (this.samplePromises.has(duration)) {
      return this.samplePromises.get(duration);
    }

    const promise = (async () => {
      let response;
      try {
        response = await fetch(`${this.baseUrl}/audio_${duration}.json`);
      } catch (_error) {
        throw new Error("网络连接失败，无法加载钢琴采样");
      }
      if (!response.ok) {
        throw new Error(`无法加载钢琴采样（HTTP ${response.status}）`);
      }
      let samples;
      try {
        samples = await response.json();
      } catch (_error) {
        throw new Error("钢琴采样文件格式错误");
      }
      this.sampleSets.set(duration, samples);
      return samples;
    })();
    this.samplePromises.set(duration, promise);

    try {
      return await promise;
    } catch (error) {
      this.samplePromises.delete(duration);
      throw error;
    }
  }

  async loadAll() {
    return Promise.all([this.loadSampleSet(500), this.loadSampleSet(1000)]);
  }

  async decodeNote(durationMs, noteName) {
    const duration = Number(durationMs);
    const cacheKey = `${duration}:${noteName}`;
    if (this.buffers.has(cacheKey)) {
      return this.buffers.get(cacheKey);
    }
    if (this.bufferPromises.has(cacheKey)) {
      return this.bufferPromises.get(cacheKey);
    }

    const promise = (async () => {
      const samples = await this.loadSampleSet(duration);
      const base64 = samples[noteName];
      if (!base64) {
        throw new Error(`缺少 ${noteName} 的钢琴采样`);
      }
      const buffer = await decodeAudioData(
        this.getContext(),
        base64ToArrayBuffer(base64),
      );
      this.buffers.set(cacheKey, buffer);
      return buffer;
    })();
    this.bufferPromises.set(cacheKey, promise);

    try {
      return await promise;
    } finally {
      this.bufferPromises.delete(cacheKey);
    }
  }

  scheduleBuffer(buffer, when, volume) {
    const context = this.getContext();
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(context.destination);

    source.onended = () => {
      try {
        source.disconnect();
        gain.disconnect();
      } catch (_error) {
        // Nodes may already be disconnected.
      }
      this.sources.delete(source);
    };
    this.sources.add(source);
    source.start(when);
  }

  stopAll() {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch (_error) {
        // The source may already have finished.
      }
    }
    this.sources.clear();
  }
}
