/* @refresh reset */
// Voice tab: pitch / resonance / gender graphs that scroll with the player,
// same centered playhead and zoom feel as Waveform. Always curves, never
// verdict text: this is a training tool, the user reads the shape.
import React from "react";
import { rootLook } from "$lib/rootLook";
import type { LiveVoice } from "$lib/voice/liveVoice";
import {
  state,
  derived,
  reactiveEffect,
  prop,
  useComponent,
  eventHandler,
  elementRef,
} from "$lib/reactivity";
import { analyzeRecording, type VoiceResult } from "$lib/voice/voiceAnalysis";
import { recordingsStore } from "$lib/recordings";
import { pitchRanges } from "$lib/voice/pitchRanges";

interface Props {
  recordingId?: string;
  /** While recording: draw this live analysis instead, "now" near the right. */
  live?: LiveVoice | null;
  currentTime?: number;
  playing?: boolean;
  audioEl?: HTMLAudioElement;
}

type Metric = "pitch" | "resonance" | "gender" | "weight" | "breathiness";
const METRICS: { id: Metric; label: string }[] = [
  { id: "pitch", label: "Pitch" },
  { id: "resonance", label: "Resonance" },
  { id: "gender", label: "Gender" },
  { id: "weight", label: "Weight" },
  { id: "breathiness", label: "Breathiness" },
];

// Weight and breathiness as 0..1 scores, like gender, so all the score
// views read the same way. Ranges calibrated on ~70 real recordings (see
// analyze.ts): weight from H1*-H2* (-2 dB heaviest .. 18 dB lightest),
// breathiness from CPP (24 dB clear .. 10 dB breathy).
const lightness = (h1h2: number) => Math.min(1, Math.max(0, (h1h2 + 2) / 20));
const breathiness = (cpp: number) => Math.min(1, Math.max(0, (24 - cpp) / 14));
// Gradient background, bottom to top, and the band labels on the right.
// Neutral colours on purpose: weight and breathiness aren't male/female.
type ScoreScale = {
  stops: [string, string, string][]; // [light theme, dark theme, label colour]
  labels: { lo: number; hi: number; label: string; color: string }[];
};
const SCORE_SCALES: Record<"weight" | "breathiness", ScoreScale> = {
  weight: {
    stops: [
      ["rgba(245,158,11,0.28)", "rgba(245,158,11,0.18)", ""],
      ["rgba(140,140,150,0.20)", "rgba(160,160,170,0.16)", ""],
      ["rgba(45,212,191,0.30)", "rgba(45,212,191,0.18)", ""],
    ],
    labels: [
      { lo: 0.55, hi: 1, label: "Light", color: "#14a38f" },
      { lo: 0.25, hi: 0.55, label: "Medium", color: "#8a8a96" },
      { lo: 0, hi: 0.25, label: "Heavy", color: "#c27c0e" },
    ],
  },
  breathiness: {
    stops: [
      ["rgba(52,211,153,0.26)", "rgba(52,211,153,0.16)", ""],
      ["rgba(140,140,150,0.20)", "rgba(160,160,170,0.16)", ""],
      ["rgba(167,139,250,0.32)", "rgba(167,139,250,0.20)", ""],
    ],
    labels: [
      { lo: 0.7, hi: 1, label: "Breathy", color: "#8b5cf6" },
      { lo: 0.4, hi: 0.7, label: "Some air", color: "#8a8a96" },
      { lo: 0, hi: 0.4, label: "Clear", color: "#10a36d" },
    ],
  },
};
const METRIC_KEY = "recoral-voice-metric";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const PX_PER_SECOND = 50; // at zoom 1, matches Waveform's bar pitch
// Linear Hz axis, like the usual voice-training pitch charts.
const PITCH_LO = 0;
const PITCH_HI = 450;
const FORMANT_HI = 4000;
const FORMANT_COLORS = ["#f59e0b", "#0ea5e9", "#a855f7"];

// Gender score thresholds for the bands and the summary verdict.
const GENDER_FEM = 0.6;
const GENDER_MASC = 0.4;

// Pitch bands: pink feminine, grey androgynous, blue masculine.
const BANDS = [
  { key: "female", label: "Female", light: "rgba(255,120,150,0.30)", dark: "rgba(255,130,205,0.28)", text: "#e0457a" },
  { key: "androgynous", label: "Androgynous", light: "rgba(140,140,150,0.22)", dark: "rgba(160,160,170,0.18)", text: "#8a8a96" },
  { key: "male", label: "Male", light: "rgba(90,170,230,0.32)", dark: "rgba(90,170,230,0.22)", text: "#2f8bd0" },
] as const;

export default function VoiceGraph(__incoming: Props) {
  return useComponent(__incoming, (__props, __scope) => {
    let recordingId = prop<string>(__props, "recordingId", "", false),
      live = prop<LiveVoice | null>(__props, "live", null, false),
      currentTime = prop<number>(__props, "currentTime", 0, false),
      playing = prop<boolean>(__props, "playing", false, false),
      audioEl = prop<Props["audioEl"]>(__props, "audioEl", undefined, false);

    let result = state<VoiceResult | null>(null);
    let progress = state(0);
    let error = state<string | null>(null);
    // F1/F2/F3 legend pill under the mouse: that line glows, the others dim.
    let hoverSeries = state<number | null>(null);
    let metric = state<Metric>(
      (localStorage.getItem(METRIC_KEY) as Metric) || "pitch",
    );
    let menuOpen = state(false);
    let zoom = state(1.6);
    let viewportWidth = state(0);
    let canvas = state<HTMLCanvasElement | null>(null);
    let smoothTime = state(0);

    reactiveEffect(() => {
      const lv = live.value;
      if (!lv) return;
      result.value = lv.result;
      error.value = null;
      progress.value = 0;
      return lv.result.subscribe(() => {
        progress.value = (progress.value + 1) % 1e9;
      });
    });
    // Live "now": runs at a steady speed and gently speeds up or slows
    // down to stay a hair behind the newest analysed audio, instead of
    // snapping to each update (which made the scroll stutter). Big jumps
    // (tab reopened mid-recording) snap.
    reactiveEffect(() => {
      const lv = live.value;
      if (!lv) return;
      const LAG = 0.06; // s behind the newest audio, so the line meets "now"
      let lastNow = -1, at = 0, shown = -1, prev = performance.now();
      let frame = requestAnimationFrame(function loop(ts) {
        const dt = Math.min(0.1, (ts - prev) / 1000);
        prev = ts;
        if (lv.now !== lastNow) {
          lastNow = lv.now;
          at = ts;
        }
        const target = lastNow + Math.min(0.15, (ts - at) / 1000) - LAG;
        if (shown < 0 || Math.abs(target - shown) > 1) shown = Math.max(0, target);
        else shown += dt * Math.min(1.5, Math.max(0.5, 1 + (target - shown) * 4));
        smoothTime.value = shown;
        frame = requestAnimationFrame(loop);
      });
      return () => cancelAnimationFrame(frame);
    });

    reactiveEffect(() => {
      if (live.value || !recordingId.value) return;
      const id = recordingId.value;
      let alive = true;
      result.value = null;
      error.value = null;
      progress.value = 0;
      let unsubscribe = () => {};
      // Keyed by audio version too: an edited recording is analysed afresh.
      analyzeRecording(`${id}@${recordingsStore.audioVersion(id)}`, () => recordingsStore.audioBytes(id))
        .then((r) => {
          if (!alive) return;
          result.value = r;
          // Blocks stream in; each one bumps progress, which redraws.
          const sync = () => {
            progress.value = r.done ? 1 : r.ready / Math.max(1, r.track.pitch.length);
          };
          sync();
          unsubscribe = r.subscribe(sync);
        })
        .catch((e) => {
          if (alive) error.value = String(e?.message ?? e);
        });
      return () => {
        alive = false;
        unsubscribe();
      };
    });

    // Same playhead tracking as Waveform: rAF while playing, element time
    // when paused/seeking.
    reactiveEffect(() => {
      void currentTime.value;
      if (live.value) return;
      if (!playing.value) {
        smoothTime.value = audioEl.value
          ? audioEl.value.currentTime
          : currentTime.value;
        return;
      }
      if (!audioEl.value) return;
      let frame = requestAnimationFrame(function loop() {
        smoothTime.value = audioEl.value!.currentTime;
        frame = requestAnimationFrame(loop);
      });
      return () => cancelAnimationFrame(frame);
    });

    function setMetric(m: Metric) {
      metric.value = m;
      localStorage.setItem(METRIC_KEY, m);
    }

    let pps = derived(() => PX_PER_SECOND * zoom.value);

    // Whole-recording reading for the Gender view: mean score over voiced
    // frames, and how much to trust it. Confidence drops with little speech
    // (under ~20 s voiced) and when the score swings a lot within the
    // recording, and is low by nature near the androgynous middle.
    let summary = derived(() => {
      const r = result.value;
      void progress.value;
      if (!r) return null;
      let n = 0, sum = 0, sumSq = 0;
      for (let i = 0; i < r.ready; i++) {
        const v = r.gender[i];
        if (Number.isNaN(v)) continue;
        n++; sum += v; sumSq += v * v;
      }
      if (n < 50) return null; // under half a second of voice
      const mean = sum / n;
      const sd = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
      const voicedSeconds = n * r.track.hop;
      const amount = Math.min(1, voicedSeconds / 20);
      const steadiness = 1 - Math.min(1, sd / 0.35);
      const decisiveness = Math.min(1, Math.abs(mean - 0.5) / 0.3);
      const confidence = amount * (0.5 * steadiness + 0.5 * decisiveness);
      const reads = mean >= GENDER_FEM ? "Feminine" : mean <= GENDER_MASC ? "Masculine" : "Androgynous";
      const band = reads === "Feminine" ? BANDS[0] : reads === "Masculine" ? BANDS[2] : BANDS[1];
      return { mean, confidence, reads, color: band.text, voicedSeconds, partial: !r.done };
    });

    // Whole-recording pitch stats for the Pitch view: average, where the
    // middle half of the speech sits (bottom to top quartile), and the
    // standard deviation, i.e. how much the pitch moves around.
    let pitchStats = derived(() => {
      const r = result.value;
      void progress.value;
      const m = metric.value;
      if (!r || (m !== "pitch" && m !== "weight" && m !== "breathiness")) return null;
      const src = m === "pitch" ? r.track.pitch : m === "weight" ? r.track.weight : r.track.clarity;
      const f = m === "pitch" ? (x: number) => x : m === "weight" ? lightness : breathiness;
      const v: number[] = [];
      for (let i = 0; i < r.ready; i++) {
        const x = src[i];
        if (!Number.isNaN(x)) v.push(f(x));
      }
      if (v.length < 50) return null;
      v.sort((x, y) => x - y);
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / v.length);
      const q = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
      // Scores show as percentages, pitch as Hz.
      const k = m === "pitch" ? 1 : 100;
      return {
        mean: mean * k, q1: q(0.25) * k, q3: q(0.75) * k, sd: sd * k,
        unit: m === "pitch" ? " Hz" : "%",
        partial: !r.done,
      };
    });

    // The card is RecordingDetail's tab panel, marked with data-voice-card.
    let paintedCard: HTMLElement | null = null;
    let paintedCss = "";
    function paintCard(el: HTMLCanvasElement, stops: string | null) {
      const card = el.closest<HTMLElement>("[data-voice-card]");
      if (!card) return;
      let css = "";
      if (stops) {
        const shift = el.getBoundingClientRect().top - card.getBoundingClientRect().top;
        css = `linear-gradient(to bottom, ${stops.replace(/(-?[\d.]+)px/g, (_, v) => `${(Number(v) + shift).toFixed(1)}px`)})`;
      }
      paintedCard = card;
      if (css === paintedCss) return;
      paintedCss = css;
      card.style.backgroundImage = css;
    }
    reactiveEffect(() => () => {
      if (paintedCard) paintedCard.style.backgroundImage = "";
    });

    // ------------------------------------------------------------- drawing
    reactiveEffect(() => {
      const el = canvas.value;
      const r = result.value;
      void progress.value; // redraw as analysis blocks arrive
      const width = viewportWidth.value;
      const t = smoothTime.value;
      const m = metric.value;
      const hover = m === "resonance" ? hoverSeries.value : null;
      const ranges = pitchRanges.value;
      const scale = pps.value;
      if (!el || !width) return;
      const height = el.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      if (el.width !== Math.round(width * dpr)) el.width = Math.round(width * dpr);
      if (el.height !== Math.round(height * dpr)) el.height = Math.round(height * dpr);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!r) return;

      const css = getComputedStyle(el);
      void rootLook.version; // redraw on theme / accent change
      const dark = document.documentElement.classList.contains("dark");
      // The darker accent shade: the line sits on coloured bands.
      const accent =
        css.getPropertyValue(dark ? "--accent-400" : "--accent-600").trim() || "#e2664a";
      const grid = dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
      const label = dark ? "rgba(255,255,255,0.4)" : "rgba(0,0,0,0.4)";
      const pad = 6;
      const plotH = height - pad * 2;
      const mid = live.value ? width * 0.8 : width / 2;
      const hop = r.track.hop;

      // y mapping per metric
      let y: (v: number) => number;
      let ticks: { v: number; text: string }[];
      if (m === "pitch") {
        y = (v) => pad + plotH * (1 - (v - PITCH_LO) / (PITCH_HI - PITCH_LO));
        ticks = [0, 50, 100, 150, 200, 250, 300, 350, 400].map((v) => ({ v, text: `${v} Hz` }));
      } else if (m === "resonance") {
        y = (v) => pad + plotH * (1 - v / FORMANT_HI);
        ticks = [1000, 2000, 3000].map((v) => ({ v, text: `${v / 1000}k` }));
      } else {
        y = (v) => pad + plotH * (1 - v);
        ticks = [0, 0.25, 0.5, 0.75, 1].map((v) => ({ v, text: `${v * 100}%` }));
      }

      // Zone colours are painted on the whole Voice card (not just this
      // canvas), so they run edge to edge instead of sitting in a box. Stops
      // are in canvas px here, shifted to card px below.
      let bg: string | null = null;
      const pitchStops: string[] = [];

      // gender bands: same colours as the pitch ones, so the meaning carries over
      if (m === "gender") {
        ctx.font = "500 10px system-ui, sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        const gb = [
          { lo: GENDER_FEM, hi: 1, band: BANDS[0], label: "Feminine" },
          { lo: GENDER_MASC, hi: GENDER_FEM, band: BANDS[1], label: "Androgynous" },
          { lo: 0, hi: GENDER_MASC, band: BANDS[2], label: "Masculine" },
        ];
        // The score is continuous, so the background is too: one smooth
        // blue (0%) to grey (50%) to pink (100%) gradient instead of hard
        // bands. Labels still sit where each reading starts to apply.
        bg = `${dark ? BANDS[0].dark : BANDS[0].light} ${y(1)}px, ${dark ? BANDS[1].dark : BANDS[1].light} ${y(0.5)}px, ${dark ? BANDS[2].dark : BANDS[2].light} ${y(0)}px`;
        for (const g of gb) {
          const top = y(g.hi), bottom = y(g.lo);
          ctx.fillStyle = g.band.text;
          ctx.textBaseline = "middle";
          ctx.fillText(g.label, width - 6, (top + bottom) / 2);
        }
        ctx.textAlign = "left";
      }

      if (m === "weight" || m === "breathiness") {
        const sc = SCORE_SCALES[m];
        bg = [...sc.stops]
          .reverse()
          .map((st, k) => `${dark ? st[1] : st[0]} ${y(1 - k / 2)}px`)
          .join(", ");
        ctx.font = "500 10px system-ui, sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        for (const l of sc.labels) {
          ctx.fillStyle = l.color;
          ctx.fillText(l.label, width - 6, (y(l.hi) + y(l.lo)) / 2);
        }
        ctx.textAlign = "left";
      }

      // pitch bands, behind the grid
      if (m === "pitch") {
        ctx.font = "500 10px system-ui, sans-serif";
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        for (const b of BANDS) {
          const range = ranges[b.key];
          const top = y(Math.min(PITCH_HI, range.hi)), bottom = y(Math.max(PITCH_LO, range.lo));
          if (bottom <= top) continue;
          const c = dark ? b.dark : b.light;
          pitchStops.push(`transparent ${top}px, ${c} ${top}px, ${c} ${bottom}px, transparent ${bottom}px`);
          ctx.fillStyle = b.text;
          // Centred in the band so a thin band's label can't collide with
          // its neighbour's.
          if (bottom - top >= 11) {
            ctx.textBaseline = "middle";
            ctx.fillText(b.label, width - 6, (top + bottom) / 2);
          }
        }
        ctx.textAlign = "left";
      }

      if (pitchStops.length) bg = pitchStops.join(", ");
      paintCard(el, bg);

      // grid
      ctx.lineWidth = 1;
      ctx.font = "10px system-ui, sans-serif";
      ctx.textBaseline = "middle";
      for (const tk of ticks) {
        const yy = Math.round(y(tk.v)) + 0.5;
        ctx.strokeStyle = grid;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(width, yy);
        ctx.stroke();
        ctx.fillStyle = label;
        ctx.fillText(tk.text, 4, Math.min(height - 6, Math.max(6, yy - 7)));
      }

      // visible frame range
      const x = (i: number) => mid + (i * hop - t) * scale;
      const first = Math.max(0, Math.floor((t - mid / scale) / hop) - 1);
      const last = Math.min(r.track.pitch.length - 1, Math.ceil((t + mid / scale) / hop) + 1);

      const series: { data: Float32Array; color: string; map: (v: number) => number }[] =
        m === "pitch"
          ? [{ data: r.track.pitch, color: accent, map: (v) => y(Math.min(PITCH_HI, Math.max(PITCH_LO, v))) }]
          : m === "resonance"
            ? [r.track.f1, r.track.f2, r.track.f3].map((data, k) => ({
                data,
                color: FORMANT_COLORS[k],
                map: (v: number) => y(Math.min(FORMANT_HI, v)),
              }))
            : m === "weight"
              ? [{ data: r.track.weight, color: accent, map: (v: number) => y(lightness(v)) }]
              : m === "breathiness"
                ? [{ data: r.track.clarity, color: accent, map: (v: number) => y(breathiness(v)) }]
                : [{ data: r.gender, color: accent, map: y }];

      // Max gap (frames) still bridged by a line; longer gaps are breaks.
      const bridge = 8; // 80 ms
      const drawSeries = () => {
        const order = series.map((_, k) => k);
        if (hover !== null) order.push(order.splice(hover, 1)[0]); // hovered on top
        for (const k of order) {
          const s = series[k];
          ctx.save();
          if (hover !== null && k !== hover) ctx.globalAlpha *= 0.2;
          if (k === hover) {
            ctx.shadowColor = s.color;
            ctx.shadowBlur = 10;
          }
          ctx.strokeStyle = s.color;
          ctx.lineWidth = k === hover ? 3.5 : m === "resonance" ? 2 : 2.5;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          let lastIdx = -Infinity;
          let lastY = 0;
          for (let i = first; i <= last; i++) {
            const v = s.data[i];
            if (Number.isNaN(v)) continue;
            const px = x(i), py = s.map(v);
            // A jump of more than a fifth of the plot height between two
            // frames is a tracking switch, not a glide: start a new segment.
            if (i - lastIdx > bridge || Math.abs(py - lastY) > height * 0.2) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
            lastIdx = i;
            lastY = py;
          }
          ctx.stroke();
          ctx.restore();
        }
      };
      // Played part solid, upcoming part faded, split exactly at the playhead.
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, mid, height);
      ctx.clip();
      drawSeries();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.rect(mid, 0, width - mid, height);
      ctx.clip();
      ctx.globalAlpha = 0.35;
      drawSeries();
      ctx.restore();

      // playhead + current value dots
      ctx.strokeStyle = dark ? "rgba(255,255,255,0.3)" : "rgba(0,0,0,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(mid) + 0.5, 0);
      ctx.lineTo(Math.round(mid) + 0.5, height);
      ctx.stroke();
      const at = Math.round(t / hop);
      for (const s of series) {
        // nearest voiced frame within 50 ms so the dot doesn't flicker
        let v = NaN;
        for (let k = 0; k <= 5 && Number.isNaN(v); k++) {
          v = s.data[at - k] ?? NaN;
          if (Number.isNaN(v)) v = s.data[at + k] ?? NaN;
        }
        if (Number.isNaN(v)) continue;
        const py = s.map(v);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(mid, py, 4, 0, Math.PI * 2);
        ctx.fill();
        const text =
          m === "gender"
            ? `${Math.round(v * 100)}%`
            : m === "weight"
              ? `${Math.round(lightness(v) * 100)}%`
              : m === "breathiness"
                ? `${Math.round(breathiness(v) * 100)}%`
                : `${Math.round(v)}`;
        ctx.fillStyle = s.color;
        ctx.textBaseline = "middle";
        ctx.fillText(text, mid + 8, Math.min(height - 6, Math.max(6, py)));
      }
    });

    function zoomIn() {
      zoom.value = Math.min(MAX_ZOOM, zoom.value * 1.25);
    }
    function zoomOut() {
      zoom.value = Math.max(MIN_ZOOM, zoom.value / 1.25);
    }

    const roundBtn =
      "flex size-6 items-center justify-center rounded-full bg-black/5 text-gray-500 transition hover:bg-black/10 dark:bg-white/10 dark:text-gray-300 dark:hover:bg-white/20";
    const pill =
      "h-6 rounded-full bg-black/5 px-2.5 text-xs font-medium text-gray-600 outline-none transition hover:bg-black/10 dark:bg-white/10 dark:text-gray-200 dark:hover:bg-white/20";

    return {
      render: () => (
        <div className="flex h-full w-full flex-col gap-2">
          <div className="flex flex-wrap items-center justify-end gap-1">
            {metric.value === "gender" && summary.value ? (
              // Whole-recording reading, same pills as the controls.
              <div className="mr-auto flex min-w-0 items-center gap-1">
                <span
                  className={pill + " flex min-w-0 items-center gap-2"}
                  style={{ color: summary.value.color }}
                  title={summary.value.partial ? "Overall so far" : "Overall"}
                >
                  <span className="truncate">{summary.value.reads}</span>
                  {/* Where the whole recording lands, masculine left to
                      feminine right, same colours as the graph. */}
                  <span className="relative h-1 w-10 shrink-0 rounded-full bg-gradient-to-r from-[rgb(90,170,230)] via-[rgb(170,170,180)] to-[rgb(255,120,150)] @sm:w-14">
                    <span
                      className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-gray-700 dark:border-gray-900 dark:bg-white"
                      style={{ left: `${Math.min(100, Math.max(0, summary.value.mean * 100))}%` }}
                    />
                  </span>
                </span>
                <span className={pill + " flex shrink-0 items-center tabular-nums"}>
                  {`${Math.round(summary.value.confidence * 100)}% sure`}
                </span>
              </div>
            ) : null}
            {pitchStats.value ? (
              <div className="mr-auto flex flex-wrap items-center gap-1 tabular-nums">
                <span
                  className={pill + " flex items-center gap-1"}
                  title={pitchStats.value.partial ? "Average so far" : "Average over the recording"}
                >
                  <span className="opacity-60">{"avg"}</span>
                  {`${Math.round(pitchStats.value.mean)}${pitchStats.value.unit}`}
                </span>
                <span
                  className={pill + " flex items-center gap-1"}
                  title="Bottom to top quartile: the middle half of your speech is in this range (stray readings don't affect it)"
                >
                  <span className="opacity-60">{"range"}</span>
                  {`${Math.round(pitchStats.value.q1)}–${Math.round(pitchStats.value.q3)}${pitchStats.value.unit === "%" ? "%" : ""}`}
                </span>
              </div>
            ) : null}
            {metric.value === "resonance" ? (
              <div className="mr-auto flex gap-1">
                {["F1", "F2", "F3"].map((f, k) => (
                  <span
                    key={f}
                    className={pill + " flex cursor-default items-center transition-[box-shadow,opacity] duration-200"}
                    style={{
                      color: FORMANT_COLORS[k],
                      opacity: hoverSeries.value !== null && hoverSeries.value !== k ? 0.45 : 1,
                      boxShadow:
                        hoverSeries.value === k
                          ? `0 0 0 1px ${FORMANT_COLORS[k]}, 0 0 14px ${FORMANT_COLORS[k]}88`
                          : undefined,
                    }}
                    onMouseEnter={eventHandler(() => (hoverSeries.value = k))}
                    onMouseLeave={eventHandler(() => (hoverSeries.value = null))}
                  >
                    {f}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="relative">
              <button
                type="button"
                aria-label="Voice metric"
                aria-haspopup="menu"
                aria-expanded={menuOpen.value}
                className={pill + " flex items-center gap-1 pr-2"}
                onClick={eventHandler(() => (menuOpen.value = !menuOpen.value))}
              >
                {METRICS.find((mt) => mt.id === metric.value)?.label}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="size-3 opacity-60">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {menuOpen.value ? (
                <>
                  <button
                    aria-label="Close menu"
                    className="fixed inset-0 z-10 cursor-default"
                    onClick={eventHandler(() => (menuOpen.value = false))}
                  />
                  <div role="menu" className="origin-top-right animate-pop-in card absolute top-full right-0 z-20 mt-1 w-40 overflow-hidden p-1.5">
                    {METRICS.map((mt) => (
                      <button
                        key={mt.id}
                        role="menuitemradio"
                        aria-checked={metric.value === mt.id}
                        className={
                          "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-gray-100 dark:hover:bg-white/5 " +
                          (metric.value === mt.id
                            ? "font-medium text-accent-600 dark:text-accent-400"
                            : "text-gray-700 dark:text-gray-200")
                        }
                        onClick={eventHandler(() => {
                          menuOpen.value = false;
                          setMetric(mt.id);
                        })}
                      >
                        {mt.label}
                        {metric.value === mt.id ? (
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="size-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m5 12 5 5 9-10" />
                          </svg>
                        ) : null}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
            <button aria-label="Zoom out" className={roundBtn} onClick={eventHandler(zoomOut)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3">
                <path strokeLinecap="round" d="M5 12h14" />
              </svg>
            </button>
            <button aria-label="Zoom in" className={roundBtn} onClick={eventHandler(zoomIn)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3">
                <path strokeLinecap="round" d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </div>
          <div
            className="relative min-h-40 w-full flex-1 overflow-hidden"
            ref={__scope.ref(1, (__el) =>
              elementRef(__el, "clientWidth", (__value) => {
                viewportWidth.value = __value;
              }),
            )}
          >
            <canvas
              className="absolute inset-0 h-full w-full"
              ref={__scope.ref(2, (node: HTMLCanvasElement | null) => {
                canvas.value = node;
              })}
            />
            {!result.value ? (
              <div className="absolute inset-0 flex items-center justify-center">
                {error.value ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" className="size-16 text-gray-300 dark:text-gray-600">
                    <path strokeLinecap="round" d="M4 12h2l2-6 3 14 2-10 2 6h5" />
                  </svg>
                ) : (
                  <div className="size-1.5 animate-pulse rounded-full bg-gray-300 dark:bg-gray-600" />
                )}
              </div>
            ) : !live.value && progress.value < 1 ? (
              // Still analysing a long recording: the graph fills in from the
              // start, this shows how far along it is.
              <div className="absolute inset-x-0 bottom-0 h-0.5 bg-black/5 dark:bg-white/10">
                <div
                  className="h-full bg-accent-500 transition-[width]"
                  style={{ width: `${progress.value * 100}%` }}
                />
              </div>
            ) : null}
          </div>
        </div>
      ),
      exposed: {},
    };
  });
}
