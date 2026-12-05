// Live voice analysis while recording. Audio arrives in ~50 ms chunks; on
// each one the last 1.5 s is analysed with the same engine as saved
// recordings (analyze.ts) and the results are sent back, so the newest
// point shows up about as fast as the audio does. Each frame is rewritten
// by a few runs as more audio comes in after it (in practice it stops
// changing ~0.2 s later) and frozen once it has 0.8 s of audio on its left.
// 1.5 s matched the full analysis as well as 2.5 s did (pitch p90 0.02 st)
// at a third of the cost.
import { ANALYSIS_RATE, HOP_SECONDS, analyze } from "./analyze";

const RATE = ANALYSIS_RATE;
const HOP = Math.round(RATE * HOP_SECONDS);
const WINDOW = Math.round(RATE * 1.5);
const KEEP = WINDOW + RATE; // samples held
const STEP = Math.round(RATE / 20); // 50 ms
// On a slow phone, space runs out so analysis takes at most about half of
// one core, instead of piling up behind the audio.
let step = STEP;
const SETTLED = 80; // frames of left context before a frame is final
const RMS_WIN = Math.round(RATE * 0.04);

let buf = new Float32Array(KEEP * 2);
let bufStart = 0; // absolute index of buf[0]
let total = 0; // absolute samples received
let lastRun = 0;
let frozen = 0; // frames [0, frozen) won't be sent again
// Loudness history (dB histogram of 40 ms RMS every 10 ms) for the gate:
// tells the voice from the room over the whole recording so far.
const BINS = 240; // -120..0 dB in 0.5 dB steps
const hist = new Uint32Array(BINS);
let histCount = 0;
let nextLevelAt = 0;
// resampler
let srcPos = 0;
let srcPrev = 0;

function reset() {
  bufStart = 0; total = 0; lastRun = 0; frozen = 0;
  hist.fill(0); histCount = 0; nextLevelAt = 0;
  srcPos = 0; srcPrev = 0;
}

function append(x: Float32Array) {
  if (total - bufStart + x.length > buf.length) {
    // drop everything older than KEEP
    const keepFrom = Math.max(bufStart, total + x.length - KEEP);
    buf.copyWithin(0, keepFrom - bufStart, total - bufStart);
    bufStart = keepFrom;
    if (total - bufStart + x.length > buf.length) {
      const bigger = new Float32Array((total - bufStart + x.length) * 2);
      bigger.set(buf.subarray(0, total - bufStart));
      buf = bigger;
    }
  }
  buf.set(x, total - bufStart);
  total += x.length;
  while (nextLevelAt + RMS_WIN <= total) {
    let e = 0;
    for (let i = nextLevelAt; i < nextLevelAt + RMS_WIN; i++) {
      const v = buf[i - bufStart];
      e += v * v;
    }
    const db = 20 * Math.log10(Math.sqrt(e / RMS_WIN) + 1e-9);
    hist[Math.max(0, Math.min(BINS - 1, Math.floor((db + 120) * 2)))]++;
    histCount++;
    nextLevelAt += HOP;
  }
}

function percentile(p: number) {
  let want = histCount * p, acc = 0;
  for (let b = 0; b < BINS; b++) {
    acc += hist[b];
    if (acc >= want) return Math.pow(10, (b / 2 - 120 + 0.25) / 20);
  }
  return 0;
}

function resample(x: Float32Array, rate: number): Float32Array {
  if (rate === RATE) return x;
  const step = rate / RATE;
  const out = new Float32Array(Math.ceil((x.length - srcPos) / step) + 1);
  let n = 0, t = srcPos;
  while (t + 1 < x.length) {
    const i = Math.floor(t), f = t - i;
    const a = i < 0 ? srcPrev : x[i];
    out[n++] = a + (x[i + 1] - a) * f;
    t += step;
  }
  srcPos = t - x.length;
  srcPrev = x[x.length - 1];
  return out.subarray(0, n);
}

function run() {
  lastRun = total;
  const started = performance.now();
  const avail = total - bufStart;
  if (total < RATE * 0.5) return;
  const len = Math.min(WINDOW, avail);
  const startAbs = Math.ceil((total - len) / HOP) * HOP;
  const pcm = buf.slice(startAbs - bufStart, total - bufStart);
  const levels = { loud: percentile(0.95), floor: percentile(0.1) };
  const t = analyze(pcm, RATE, { levels });
  const f0 = startAbs / HOP;
  const from = Math.max(frozen, f0);
  const n = t.pitch.length;
  if (f0 + n <= from) return;
  const s = from - f0;
  const parts = [t.pitch, t.f1, t.f2, t.f3, t.gender, t.weight, t.clarity, t.loudness].map((a) => a.slice(s));
  frozen = Math.max(frozen, f0 + SETTLED);
  (self as unknown as Worker).postMessage({ type: "frames", from, parts, now: total / RATE }, parts.map((p) => p.buffer));
  const took = (performance.now() - started) / 1000;
  step = Math.max(STEP, Math.round(took * 2 * RATE));
}

// Jump ahead to `seconds` into the recording without audio (the Voice tab
// was closed meanwhile), so the graph's time stays the recording's time.
function skipTo(seconds: number) {
  const target = Math.ceil((seconds * RATE) / HOP) * HOP;
  if (target <= total) return;
  total = bufStart = lastRun = nextLevelAt = target;
  frozen = Math.max(frozen, target / HOP);
  srcPos = 0;
}

self.onmessage = (
  e: MessageEvent<{ type: "reset" } | { type: "skip"; seconds: number } | { type: "pcm"; samples: Float32Array; rate: number }>,
) => {
  const msg = e.data;
  if (msg.type === "reset") return reset();
  if (msg.type === "skip") return skipTo(msg.seconds);
  append(resample(msg.samples, msg.rate));
  if (total - lastRun >= step) run();
};
