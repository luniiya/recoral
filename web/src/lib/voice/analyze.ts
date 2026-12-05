// Voice analysis core: pure functions over mono PCM, no DOM, so it runs in a
// Web Worker on both the web app and the Android WebView (same code).
//
// Everything is computed per frame on a fixed hop (HOP_SECONDS) so the graph
// can map frame index straight to time.

export const ANALYSIS_RATE = 11025; // Hz: enough for formants up to ~5.5 kHz
export const HOP_SECONDS = 0.01;

export interface VoiceTrack {
  hop: number; // seconds per frame
  /** Fundamental frequency in Hz, NaN where unvoiced/silent. */
  pitch: Float32Array;
  /** First three formants in Hz, NaN where unvoiced. */
  f1: Float32Array;
  f2: Float32Array;
  f3: Float32Array;
  /** Loudness in dBFS per frame. */
  loudness: Float32Array;
  /** Vocal weight as H1*-H2* in dB (formant-corrected): higher = lighter. */
  weight: Float32Array;
  /** Cepstral peak prominence in dB: higher = clearer, lower = breathier. */
  clarity: Float32Array;
}

const PITCH_MIN = 60;
const PITCH_MAX = 500;

// --------------------------------------------------------------- pitch (YIN)
// de Cheveigné & Kawahara 2002: cumulative mean normalized difference, first
// dip under the threshold, parabolic interpolation. Returns 0 if unvoiced.
function yin(x: Float32Array, start: number, w: number, rate: number, d: Float32Array): number {
  const tauMin = Math.floor(rate / PITCH_MAX);
  const tauMax = Math.min(Math.floor(rate / PITCH_MIN), w - 1);
  d[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let i = 0; i < w - tau; i++) {
      const diff = x[start + i] - x[start + i + tau];
      sum += diff * diff;
    }
    running += sum;
    d[tau] = running > 0 ? (sum * tau) / running : 1;
  }
  // First dip under the threshold (avoids octave errors); if none, the
  // deepest dip as long as it's still clearly periodic.
  const threshold = 0.15;
  let tau = -1;
  let best = tauMin;
  for (let t = tauMin; t <= tauMax; t++) {
    if (d[t] < d[best]) best = t;
    if (d[t] < threshold) {
      while (t + 1 <= tauMax && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0 && d[best] < 0.35) tau = best;
  if (tau < 0) return 0;
  // Parabolic interpolation around the dip for sub-sample precision.
  const a = d[tau - 1] ?? d[tau], b = d[tau], c = d[tau + 1] ?? d[tau];
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  return rate / (tau + Math.max(-1, Math.min(1, shift)));
}

// ------------------------------------------------------------ formants (LPC)
// Autocorrelation LPC (Levinson-Durbin), then peaks of the LPC spectral
// envelope. Peak picking on the envelope is simpler and steadier than
// polynomial root finding for a live-ish graph.
const LPC_ORDER = 12;
const ENVELOPE_BINS = 256;

function lpc(frame: Float32Array, order: number, out: Float64Array): boolean {
  const r = new Float64Array(order + 1);
  for (let lag = 0; lag <= order; lag++) {
    let s = 0;
    for (let i = lag; i < frame.length; i++) s += frame[i] * frame[i - lag];
    r[lag] = s;
  }
  if (r[0] <= 0) return false;
  r[0] *= 1 + 1e-9;
  out.fill(0);
  out[0] = 1;
  let err = r[0];
  const tmp = new Float64Array(order + 1);
  for (let i = 1; i <= order; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += out[j] * r[i - j];
    const k = -acc / err;
    tmp.set(out);
    for (let j = 1; j < i; j++) out[j] = tmp[j] + k * tmp[i - j];
    out[i] = k;
    err *= 1 - k * k;
    if (err <= 0) return false;
  }
  return true;
}

const cosTable: Float64Array[] = [];
const sinTable: Float64Array[] = [];
function tables(rate: number) {
  if (cosTable.length) return;
  for (let b = 0; b < ENVELOPE_BINS; b++) {
    const w = (Math.PI * b) / ENVELOPE_BINS; // 0..Nyquist
    const c = new Float64Array(LPC_ORDER + 1), s = new Float64Array(LPC_ORDER + 1);
    for (let k = 0; k <= LPC_ORDER; k++) { c[k] = Math.cos(w * k); s[k] = Math.sin(w * k); }
    cosTable.push(c); sinTable.push(s);
  }
  void rate;
}

function formants(frame: Float32Array, rate: number, a: Float64Array): [number, number, number] {
  if (!lpc(frame, LPC_ORDER, a)) return [NaN, NaN, NaN];
  tables(rate);
  const env = new Float64Array(ENVELOPE_BINS);
  for (let b = 0; b < ENVELOPE_BINS; b++) {
    let re = 0, im = 0;
    const c = cosTable[b], s = sinTable[b];
    for (let k = 0; k <= LPC_ORDER; k++) { re += a[k] * c[k]; im -= a[k] * s[k]; }
    env[b] = -Math.log(re * re + im * im + 1e-12);
  }
  const peaks: number[] = [];
  const binHz = rate / 2 / ENVELOPE_BINS;
  for (let b = 1; b < ENVELOPE_BINS - 1; b++) {
    if (env[b] > env[b - 1] && env[b] >= env[b + 1]) {
      const denom = env[b - 1] - 2 * env[b] + env[b + 1];
      const shift = denom !== 0 ? (0.5 * (env[b - 1] - env[b + 1])) / denom : 0;
      peaks.push((b + shift) * binHz);
    }
  }
  // Assign by plausible range so a missed peak leaves a gap instead of
  // shifting F3 into F2's slot (which shows as vertical spikes).
  const pick = (lo: number, hi: number, after: number) =>
    peaks.find((hz) => hz > lo && hz < hi && hz > after + 150) ?? NaN;
  const a1 = pick(200, 1100, 0);
  const a2 = pick(600, 3000, Number.isNaN(a1) ? 600 : a1);
  const a3 = pick(1800, 4500, Number.isNaN(a2) ? 1800 : a2);
  return [a1, a2, a3];
}

// ------------------------------------------------- weight and breathiness
// Weight: how loud the pitch note (H1) is next to the next harmonic up
// (H2). Firm, long fold closure (heavy, buzzy) pushes energy into the
// overtones, so H2 catches up; light, gentle closure leaves almost
// everything in H1. Measured with a Hann-windowed DFT over exactly 4 pitch
// periods, which puts every other harmonic on a null of the window, so
// neighbours don't leak in. A formant sitting on a harmonic boosts it and
// would fake the reading, so both are corrected for F1/F2 (Iseli & Alwan
// 2004): that's the "*" in H1*-H2*.
function harmonicDb(x: Float32Array, start: number, n: number, freq: number, rate: number): number {
  let re = 0, im = 0;
  const w = (2 * Math.PI * freq) / rate;
  for (let i = 0; i < n; i++) {
    const v = x[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    re += v * Math.cos(w * i);
    im -= v * Math.sin(w * i);
  }
  return 10 * Math.log10(re * re + im * im + 1e-20);
}
function formantGainDb(f: number, formant: number, bandwidth: number, rate: number): number {
  const r = Math.exp((-Math.PI * bandwidth) / rate);
  const wi = (2 * Math.PI * formant) / rate, w = (2 * Math.PI * f) / rate;
  const num = 1 - 2 * r * Math.cos(wi) + r * r;
  const den = Math.sqrt((1 - 2 * r * Math.cos(w + wi) + r * r) * (1 - 2 * r * Math.cos(w - wi) + r * r));
  return 20 * Math.log10(num / den);
}
function weightAt(pcm: Float32Array, centre: number, f0: number, f1: number, f2: number, rate: number): number {
  const n = Math.round((4 * rate) / f0);
  const start = centre - (n >> 1);
  if (start < 0 || start + n > pcm.length) return NaN;
  let h1 = harmonicDb(pcm, start, n, f0, rate);
  let h2 = harmonicDb(pcm, start, n, 2 * f0, rate);
  // Capped at ±4 dB: on high voices the formant estimate is shaky and the
  // full correction overshot, making light high voices read heavy. Tuned on
  // ~70 real recordings: capped was the steadiest within a recording
  // (5.5 dB spread vs 6.4 uncapped, 8.1 uncorrected).
  let correction = 0;
  for (const [F, B] of [[f1, 80], [f2, 120]] as const) {
    if (Number.isNaN(F)) continue;
    correction += formantGainDb(f0, F, B, rate) - formantGainDb(2 * f0, F, B, rate);
  }
  return h1 - h2 - Math.max(-4, Math.min(4, correction));
}

// Breathiness: air leaking past the folds adds whisper-like noise, which
// blurs how cleanly the voice repeats each period. Cepstral peak
// prominence (CPP, Hillenbrand 1994) measures exactly that: the log
// spectrum of a clear voice is a regular comb of harmonics, which shows
// as a sharp peak in the cepstrum at the pitch period; noise flattens it.
// Reported as the peak's height above the cepstrum's trend line, in dB.
const CPP_N = 1024;
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len >> 1; k++) {
        const a = i + k, b = a + (len >> 1);
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
const cppRe = new Float64Array(CPP_N), cppIm = new Float64Array(CPP_N);
function clarityAt(pcm: Float32Array, start: number, len: number, f0: number, rate: number): number {
  if (start < 0 || start + len > pcm.length) return NaN;
  cppRe.fill(0); cppIm.fill(0);
  for (let i = 0; i < len; i++) cppRe[i] = pcm[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1)));
  fft(cppRe, cppIm);
  for (let i = 0; i < CPP_N; i++) {
    cppRe[i] = 10 * Math.log10(cppRe[i] * cppRe[i] + cppIm[i] * cppIm[i] + 1e-20);
    cppIm[i] = 0;
  }
  fft(cppRe, cppIm);
  // Cepstrum in dB over quefrencies 2 ms .. N/2 (the pitch-period range).
  const q0 = Math.round(rate * 0.002), q1 = CPP_N >> 1;
  const c = (q: number) => 10 * Math.log10(cppRe[q] * cppRe[q] + cppIm[q] * cppIm[q] + 1e-20);
  let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0;
  for (let q = q0; q < q1; q++) { const y = c(q); sx += q; sy += y; sxx += q * q; sxy += q * y; n++; }
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx), icept = (sy - slope * sx) / n;
  // Peak near the known period (±12%).
  const period = rate / f0;
  let best = -Infinity, bestQ = -1;
  for (let q = Math.max(q0, Math.floor(period * 0.88)); q <= Math.min(q1 - 1, Math.ceil(period * 1.12)); q++) {
    const y = c(q);
    if (y > best) { best = y; bestQ = q; }
  }
  return bestQ < 0 ? NaN : best - (slope * bestQ + icept);
}

// Halve the sample rate for pitch: YIN cost grows with window x lag, so
// this is ~4x faster, and voice pitch (< 500 Hz) is nowhere near the new
// Nyquist. 31-tap windowed-sinc low-pass first so nothing aliases.
function decimate2(x: Float32Array, rate: number): Float32Array {
  const taps = 31, half = 15, cutoff = 2000 / rate;
  const h = new Float32Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i++) {
    const n = i - half;
    const sinc = n === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * n) / (Math.PI * n);
    h[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (taps - 1)));
    sum += h[i];
  }
  for (let i = 0; i < taps; i++) h[i] /= sum;
  const out = new Float32Array(Math.floor(x.length / 2));
  for (let o = 0; o < out.length; o++) {
    const c = o * 2;
    let acc = 0;
    for (let k = 0; k < taps; k++) {
      const v = x[c + k - half];
      if (v !== undefined) acc += v * h[k];
    }
    out[o] = acc;
  }
  return out;
}

// ---------------------------------------------------------------- driver
// Incremental so long recordings show up progressively: step() analyses the
// next block of frames and reports the range whose smoothed values and
// gender score are final (they need a few neighbours on each side).
const PITCH_MEDIAN = 2;
// Octave cleanup context: ±0.4 s. Wide enough that a phrase's fading tail
// (where YIN slips to half the real pitch) can't outvote the phrase itself.
const OCTAVE_RADIUS = 40;
// Voiced runs shorter than this (40 ms) are noise blips, not speech.
const MIN_RUN = 4;
const FORMANT_MEDIAN = 6;
// Weight and clarity describe how the voice is being used, which holds over
// a phrase, while the raw measures also shift with every vowel and
// consonant. So: median (drops outliers) then a rolling mean over ~1 s of
// voiced frames, like the gender score's window. Tested on a real
// recording: much steadier, same averages.
const QUALITY_MEDIAN = 6;
const QUALITY_MEAN = 50;
const GENDER_WINDOW_SECONDS = 1.5;

export interface VoiceAnalyzer {
  frames: number;
  track: VoiceTrack;
  gender: Float32Array;
  /** Analyse up to `count` more frames; returns the newly final range. */
  step(count: number): { from: number; to: number; done: boolean };
}

export interface AnalyzerOptions {
  /** Loudness reference (frame RMS) from outside: live analysis looks at a
   * few seconds at a time, too little to tell the voice from the room. */
  levels?: { loud: number; floor: number };
}

export function createAnalyzer(pcm: Float32Array, rate: number, opts: AnalyzerOptions = {}): VoiceAnalyzer {
  const hop = Math.round(rate * HOP_SECONDS);
  const frames = Math.max(0, Math.floor((pcm.length - 1) / hop) + 1);
  const pitchWin = Math.round(rate * 0.04); // 40 ms: two periods of 50 Hz
  const lpcWin = Math.round(rate * 0.025);
  const nan = () => new Float32Array(frames).fill(NaN);
  const raw = { pitch: nan(), f1: nan(), f2: nan(), f3: nan() };
  const fixedPitch = nan();
  const track: VoiceTrack = {
    hop: hop / rate, pitch: nan(), f1: nan(), f2: nan(), f3: nan(),
    loudness: new Float32Array(frames), weight: nan(), clarity: nan(),
  };
  const rawWeight = nan(), rawClarity = nan();
  const gender = nan();
  const half = Math.max(1, Math.round(GENDER_WINDOW_SECONDS / track.hop / 2));

  // Gate: frames quieter than 40 dB under the recording's loud parts are
  // treated as silence (no pitch/formants there). Cheap, so done up front.
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const s0 = f * hop, s1 = Math.min(pcm.length, s0 + pitchWin);
    let e = 0;
    for (let i = s0; i < s1; i++) e += pcm[i] * pcm[i];
    rms[f] = Math.sqrt(e / Math.max(1, s1 - s0));
    track.loudness[f] = 20 * Math.log10(rms[f] + 1e-9);
  }
  // Plus the recording's own noise floor: background hum (mains at 50/60
  // Hz, fans) is perfectly periodic, so YIN happily reads it as a very low
  // voice in every pause. The quietest 10% of frames is the noise; anything
  // under 6 dB above it is ignored. Capped at 20 dB under the loud parts so
  // quiet speech always stays in, even when there's little silence.
  const sorted = Array.from(rms).sort((x, y) => x - y);
  const loud = opts.levels?.loud ?? (sorted[Math.floor(sorted.length * 0.95)] || 0);
  const floor = opts.levels?.floor ?? (sorted[Math.floor(sorted.length * 0.1)] || 0);
  const gate = Math.max(loud * 0.01, Math.min(floor * 2, loud * 0.1));

  const qualityWin = Math.round(rate * 0.08);
  const medWeight = nan(), medClarity = nan();
  const low = decimate2(pcm, rate);
  const lowRate = rate / 2;
  const lowWin = Math.floor(pitchWin / 2);
  const d = new Float32Array(lowWin + 1);
  const a = new Float64Array(LPC_ORDER + 1);
  const win = new Float32Array(lpcWin);
  const hamming = new Float32Array(lpcWin);
  for (let i = 0; i < lpcWin; i++) hamming[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (lpcWin - 1));

  let analysed = 0; // raw values done for [0, analysed)
  let fixed = 0; // octave-cleaned pitch final for [0, fixed)
  let smoothed = 0; // medians final for [0, smoothed)
  let medDone = 0; // weight/clarity medians final for [0, medDone)
  let scored = 0; // gender final for [0, scored)

  function analyseFrame(f: number) {
    if (rms[f] < gate || rms[f] === 0) return;
    const s0 = f * hop;
    if (s0 + pitchWin + 1 >= pcm.length) return;
    const hz = yin(low, s0 >> 1, lowWin, lowRate, d);
    if (!hz) return;
    raw.pitch[f] = hz;
    // Formants from a pre-emphasised, windowed 25 ms slice at the frame centre.
    const c0 = s0 + Math.floor((pitchWin - lpcWin) / 2);
    for (let i = 0; i < lpcWin; i++) {
      const cur = pcm[c0 + i], prev = c0 + i > 0 ? pcm[c0 + i - 1] : 0;
      win[i] = (cur - 0.97 * prev) * hamming[i];
    }
    const [a1, a2, a3] = formants(win, rate, a);
    raw.f1[f] = a1; raw.f2[f] = a2; raw.f3[f] = a3;
  }

  return {
    frames,
    track,
    gender,
    step(count) {
      const end = Math.min(frames, analysed + count);
      for (let f = analysed; f < end; f++) analyseFrame(f);
      analysed = end;
      const done = analysed >= frames;
      const fixTo = done ? frames : Math.max(fixed, analysed - OCTAVE_RADIUS);
      octaveFix(raw.pitch, fixedPitch, fixed, fixTo);
      // Weight and clarity need the octave-checked pitch (a halved f0 would
      // measure the wrong harmonics), so they run right behind the fix.
      for (let f = fixed; f < fixTo; f++) {
        const f0 = fixedPitch[f];
        if (Number.isNaN(f0)) continue;
        const centre = f * hop + (pitchWin >> 1);
        rawWeight[f] = weightAt(pcm, centre, f0, raw.f1[f], raw.f2[f], rate);
        // 80 ms slices (steadier than 40), and only reasonably loud frames:
        // the soft starts and ends of sounds are mostly noise to CPP.
        if (rms[f] >= loud * 0.1) rawClarity[f] = clarityAt(pcm, centre - (qualityWin >> 1), qualityWin, f0, rate);
      }
      fixed = fixTo;
      const smoothTo = done
        ? frames
        : Math.max(smoothed, Math.min(analysed - FORMANT_MEDIAN, fixed - QUALITY_MEDIAN - QUALITY_MEAN));
      // Pitch median removes single-frame jumps; formant median steadies
      // the lines.
      medianRange(fixedPitch, track.pitch, smoothed, smoothTo, PITCH_MEDIAN);
      medianRange(raw.f1, track.f1, smoothed, smoothTo, FORMANT_MEDIAN);
      medianRange(raw.f2, track.f2, smoothed, smoothTo, FORMANT_MEDIAN);
      medianRange(raw.f3, track.f3, smoothed, smoothTo, FORMANT_MEDIAN);
      const medTo = done ? frames : Math.max(medDone, fixed - QUALITY_MEDIAN);
      medianRange(rawWeight, medWeight, medDone, medTo, QUALITY_MEDIAN);
      medianRange(rawClarity, medClarity, medDone, medTo, QUALITY_MEDIAN);
      medDone = medTo;
      meanRange(medWeight, track.weight, fixedPitch, smoothed, smoothTo, QUALITY_MEAN);
      meanRange(medClarity, track.clarity, fixedPitch, smoothed, smoothTo, QUALITY_MEAN);
      smoothed = smoothTo;
      const scoreTo = done ? frames : Math.max(scored, smoothed - half);
      genderRange(track, gender, scored, scoreTo, half);
      const from = scored;
      scored = scoreTo;
      return { from, to: scoreTo, done };
    },
  };
}

/** Whole-recording convenience wrapper (tests, small inputs). */
export function analyze(pcm: Float32Array, rate: number, opts?: AnalyzerOptions): VoiceTrack & { gender: Float32Array } {
  const an = createAnalyzer(pcm, rate, opts);
  while (!an.step(1 << 30).done) {}
  return { ...an.track, gender: an.gender };
}
export function genderCurve(t: VoiceTrack & { gender?: Float32Array }): Float32Array {
  if (t.gender) return t.gender;
  const out = new Float32Array(t.pitch.length).fill(NaN);
  genderRange(t, out, 0, t.pitch.length, Math.max(1, Math.round(GENDER_WINDOW_SECONDS / t.hop / 2)));
  return out;
}

// YIN's classic failure: at the end of a phrase (voice fading, creaky) it
// locks onto twice the period and reads half the pitch, which drew a cliff
// after every phrase. Each frame is checked against the median of its
// surroundings: about half or double gets folded back, anything else far
// off is dropped, as are tiny isolated voiced blips.
function octaveFix(src: Float32Array, out: Float32Array, from: number, to: number) {
  const buf: number[] = [];
  for (let i = from; i < to; i++) {
    const hz = src[i];
    out[i] = NaN;
    if (Number.isNaN(hz)) continue;
    let left = i, right = i;
    while (left > 0 && i - left < MIN_RUN && !Number.isNaN(src[left - 1])) left--;
    while (right + 1 < src.length && right - i < MIN_RUN && !Number.isNaN(src[right + 1])) right++;
    if (right - left + 1 < MIN_RUN) continue;
    buf.length = 0;
    for (let k = Math.max(0, i - OCTAVE_RADIUS); k <= Math.min(src.length - 1, i + OCTAVE_RADIUS); k++) {
      if (!Number.isNaN(src[k])) buf.push(src[k]);
    }
    buf.sort((x, y) => x - y);
    const ref = buf[buf.length >> 1];
    const ratio = hz / ref;
    if (ratio > 0.7 && ratio < 1.45) out[i] = hz;
    else if (Math.abs(ratio * 2 - 1) < 0.2) out[i] = hz * 2;
    else if (Math.abs(ratio / 2 - 1) < 0.2) out[i] = hz / 2;
  }
}

// Rolling mean of `src` over ±radius frames, written only where the voice
// is (`where` not NaN), so the line still breaks in pauses.
function meanRange(src: Float32Array, out: Float32Array, where: Float32Array, from: number, to: number, radius: number) {
  for (let i = from; i < to; i++) {
    if (Number.isNaN(where[i])) continue;
    let sum = 0, n = 0;
    for (let k = Math.max(0, i - radius); k <= Math.min(src.length - 1, i + radius); k++) {
      const v = src[k];
      if (!Number.isNaN(v)) { sum += v; n++; }
    }
    if (n >= 5) out[i] = sum / n;
  }
}

function medianRange(src: Float32Array, out: Float32Array, from: number, to: number, radius: number) {
  const buf: number[] = [];
  for (let i = from; i < to; i++) {
    if (Number.isNaN(src[i])) continue;
    buf.length = 0;
    for (let k = -radius; k <= radius; k++) {
      const v = src[i + k];
      if (v !== undefined && !Number.isNaN(v)) buf.push(v);
    }
    buf.sort((x, y) => x - y);
    out[i] = buf[buf.length >> 1];
  }
}

// ------------------------------------------------------------ gender score
// How feminine the voice reads, 0..1, as a curve. A transparent heuristic
// from the two things listeners rely on most: pitch and resonance (formant
// height, i.e. vocal tract size). Rolling window so vowel changes don't make
// it jump around. Not a model: it's a guide for training, like the graphs.
// Scored on a 50 ms grid (the window is 1.5 s, so finer adds nothing) and
// each voiced frame takes its grid point's value.
const GENDER_GRID = 5;
function genderRange(t: VoiceTrack, out: Float32Array, from: number, to: number, half: number) {
  let gridAt = -1, gridValue = NaN;
  for (let i = from; i < to; i++) {
    if (Number.isNaN(t.pitch[i])) continue;
    const g = i - (i % GENDER_GRID);
    if (g !== gridAt) { gridAt = g; gridValue = genderAt(t, g, half); }
    out[i] = gridValue;
  }
}
function genderAt(t: VoiceTrack, i: number, half: number): number {
  const n = t.pitch.length;
  const p: number[] = [], r: number[] = [];
  {
    for (let k = Math.max(0, i - half); k < Math.min(n, i + half); k++) {
      if (Number.isNaN(t.pitch[k])) continue;
      p.push(t.pitch[k]);
      // F3 tracks vocal tract length and moves least with the vowel; F2
      // adds a little brightness information.
      if (!Number.isNaN(t.f2[k]) && !Number.isNaN(t.f3[k])) r.push(0.8 * t.f3[k] + 0.2 * t.f2[k]);
    }
    if (p.length < 5) return NaN;
    p.sort((x, y) => x - y); r.sort((x, y) => x - y);
    const f0 = p[p.length >> 1];
    const zPitch = Math.log2(f0 / 160) / 0.35; // 160 Hz ~ the overlap point
    let z = 1.6 * zPitch;
    if (r.length >= 5) {
      const res = r[r.length >> 1];
      z += 1.2 * ((res - 2550) / 300); // ~midpoint of typical male/female averages
    }
    return 1 / (1 + Math.exp(-z));
  }
}
