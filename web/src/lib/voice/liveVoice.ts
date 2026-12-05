// Live voice analysis during a recording: feeds mic audio to liveWorker.ts
// and collects the results into a growing VoiceResult, the same shape the
// Voice graph draws for saved recordings.
import type { VoiceResult } from "./voiceAnalysis";
import { HOP_SECONDS } from "./analyze";

export interface LiveVoice {
  result: VoiceResult;
  /** Seconds of audio analysed so far (the graph's "now"). */
  readonly now: number;
  push(samples: Float32Array, rate: number): void;
  /** Continue from this many seconds into the recording (after a gap). */
  skipTo(seconds: number): void;
  dispose(): void;
}

export function createLiveVoice(): LiveVoice {
  const worker = new Worker(new URL("./liveWorker.ts", import.meta.url), { type: "module" });
  let cap = 0;
  const listeners = new Set<() => void>();
  const result: VoiceResult = {
    track: {
      hop: HOP_SECONDS, pitch: new Float32Array(0), f1: new Float32Array(0), f2: new Float32Array(0),
      f3: new Float32Array(0), loudness: new Float32Array(0), weight: new Float32Array(0), clarity: new Float32Array(0),
    },
    gender: new Float32Array(0),
    ready: 0,
    done: false,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  const keys = ["pitch", "f1", "f2", "f3", "gender", "weight", "clarity", "loudness"] as const;
  const get = (k: (typeof keys)[number]) => (k === "gender" ? result.gender : result.track[k]);
  const put = (k: (typeof keys)[number], a: Float32Array) => {
    if (k === "gender") result.gender = a;
    else result.track[k] = a;
  };
  function grow(need: number) {
    if (need <= cap) return;
    const next = Math.max(need, cap * 2, 6000); // 60 s, then doubling
    for (const k of keys) {
      const a = new Float32Array(next).fill(NaN);
      a.set(get(k));
      put(k, a);
    }
    cap = next;
  }
  let now = 0;
  worker.onmessage = (e) => {
    const { from, parts, now: t } = e.data as { from: number; parts: Float32Array[]; now: number };
    grow(from + parts[0].length);
    keys.forEach((k, i) => get(k).set(parts[i], from));
    result.ready = Math.max(result.ready, from + parts[0].length);
    now = t;
    listeners.forEach((fn) => fn());
  };
  worker.postMessage({ type: "reset" });
  return {
    result,
    get now() {
      return now;
    },
    push(samples, rate) {
      worker.postMessage({ type: "pcm", samples, rate }, [samples.buffer]);
    },
    skipTo(seconds) {
      worker.postMessage({ type: "skip", seconds });
    },
    dispose() {
      worker.terminate();
      listeners.clear();
    },
  };
}

/** Browser recording: pulls PCM out of the mic stream with an AudioWorklet. */
export async function tapStream(stream: MediaStream, push: (s: Float32Array, rate: number) => void): Promise<() => void> {
  const ctx = new AudioContext();
  const code = `registerProcessor("voice-tap", class extends AudioWorkletProcessor {
    constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
    process(inputs) {
      const ch = inputs[0] && inputs[0][0];
      if (ch) {
        if (this.n + ch.length > this.buf.length) { this.port.postMessage(this.buf.slice(0, this.n)); this.n = 0; }
        this.buf.set(ch, this.n); this.n += ch.length;
      }
      return true;
    }
  });`;
  const url = URL.createObjectURL(new Blob([code], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, "voice-tap");
  node.port.onmessage = (e) => push(e.data as Float32Array, ctx.sampleRate);
  src.connect(node);
  // Silent path to the output so the browser keeps the node running.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  node.connect(mute).connect(ctx.destination);
  return () => {
    src.disconnect();
    node.disconnect();
    void ctx.close();
  };
}
