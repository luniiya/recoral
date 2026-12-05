// Loads a recording, decodes it at the analysis rate and runs the worker.
// Results stream in block by block (see worker.ts) and are cached per
// recording for the session, so switching tabs or recordings and back is
// instant, and a half-finished analysis carries on in the background.
import { ANALYSIS_RATE, type VoiceTrack } from "./analyze";

export interface VoiceResult {
  track: VoiceTrack;
  /** 0..1, how feminine the voice reads, NaN where unvoiced. */
  gender: Float32Array;
  /** Frames [0, ready) are analysed. */
  ready: number;
  done: boolean;
  /** Called after each new block; returns an unsubscribe function. */
  subscribe(fn: () => void): () => void;
}

const cache = new Map<string, Promise<VoiceResult>>();
let worker: Worker | null = null;
let nextId = 1;
type Job = {
  resolve: (r: VoiceResult) => void;
  reject: (e: Error) => void;
  result?: VoiceResult & { listeners: Set<() => void> };
};
const jobs = new Map<number, Job>();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e) => {
    const msg = e.data;
    const job = jobs.get(msg.id);
    if (!job) return;
    if (msg.type === "init") {
      const nan = () => new Float32Array(msg.frames).fill(NaN);
      const listeners = new Set<() => void>();
      job.result = {
        track: {
          hop: msg.hop, pitch: nan(), f1: nan(), f2: nan(), f3: nan(),
          loudness: msg.loudness, weight: nan(), clarity: nan(),
        },
        gender: nan(),
        ready: 0,
        done: false,
        listeners,
        subscribe(fn) {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
      };
      job.resolve(job.result);
    } else if (msg.type === "block" && job.result) {
      const r = job.result;
      const targets = [r.track.pitch, r.track.f1, r.track.f2, r.track.f3, r.gender, r.track.weight, r.track.clarity];
      targets.forEach((arr, k) => arr.set(msg.parts[k], msg.from));
      r.ready = msg.to;
      r.listeners.forEach((fn) => fn());
    } else if (msg.type === "done" && job.result) {
      job.result.done = true;
      job.result.ready = job.result.track.pitch.length;
      job.result.listeners.forEach((fn) => fn());
      jobs.delete(msg.id);
    } else if (msg.type === "error") {
      jobs.delete(msg.id);
      job.reject(new Error(msg.error));
    }
  };
  return worker;
}

async function decode(data: ArrayBuffer): Promise<Float32Array> {
  // decodeAudioData resamples to its context's rate, so decoding on an
  // OfflineAudioContext at the analysis rate avoids ever holding the
  // full-rate PCM (about 4x smaller), and unlike a realtime AudioContext it
  // doesn't touch audio output / Android audio focus while playing.
  const ctx = new OfflineAudioContext(1, 1, ANALYSIS_RATE);
  const buf = await ctx.decodeAudioData(data);
  const out = buf.getChannelData(0).slice();
  for (let c = 1; c < buf.numberOfChannels; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += ch[i];
  }
  if (buf.numberOfChannels > 1) {
    const k = 1 / buf.numberOfChannels;
    for (let i = 0; i < out.length; i++) out[i] *= k;
  }
  return out;
}

/** `key` identifies the audio for caching (the recording id); `load`
 * returns its file bytes, so the phone can read local files its own way.
 * Resolves as soon as analysis starts; watch `ready` / subscribe(). */
export function analyzeRecording(key: string, load: () => Promise<ArrayBuffer>): Promise<VoiceResult> {
  const hit = cache.get(key);
  if (hit) return hit;
  const job = (async () => {
    const pcm = await decode(await load());
    const id = nextId++;
    return new Promise<VoiceResult>((resolve, reject) => {
      jobs.set(id, { resolve, reject });
      getWorker().postMessage({ id, pcm, rate: ANALYSIS_RATE }, [pcm.buffer]);
    });
  })();
  cache.set(key, job);
  job.catch(() => cache.delete(key));
  return job;
}
