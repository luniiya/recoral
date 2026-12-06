/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  onMount,
  prop,
  useComponent,
  eventHandler,
  elementRef,
} from "$lib/reactivity";
import {
  GAIN_DB_LIMIT,
  NO_EDITS,
  keptSegments,
  tidyCuts,
  type NoiseReduction,
  type Recording,
  type RecordingEdits,
} from "@recoral/shared";
import { recordingsStore } from "$lib/recordings";
import { recordingDisplayTitle } from "$lib/format";
import { rootLook } from "$lib/rootLook";
import { segmentedIndicator } from "$lib/motion";
import Toggle from "$lib/components/Toggle";

// Recording editor (server recordings only). Works on the untouched
// original: the Timeline tab removes parts (cuts are shaded and skipped while
// listening), the Effects tab sets noise reduction and loudness, which the
// server previews on request. Saving sends the whole recipe and the server
// renders the new audio from the original, so edits can be changed or
// reverted later without losing anything.

interface Props {
  recording: Recording;
  onclose: () => void;
}
export type RecordingEditorHandle = {};

type Tab = "timeline" | "effects";
const PEAKS_PER_SECOND = 50;
const HANDLE_HIT_PX = 14;
const OVERVIEW_H = 40; // overview canvas: wave on top, scrollbar below
const SCROLL_H = 14;
const KNOB_R = 5;
const NOISE_LABELS: Record<NoiseReduction, string> = {
  off: "Off",
  light: "Light",
  medium: "Medium",
  strong: "Strong",
};

function fmt(t: number, precise = false) {
  // Round first so 6.97 shows as 0:07.0, not 0:06.
  t = precise ? Math.round(t * 10) / 10 : Math.round(t);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return precise ? `${m}:${s.toFixed(1).padStart(4, "0")}` : `${m}:${Math.floor(s).toString().padStart(2, "0")}`;
}
function cloneEdits(e: RecordingEdits): RecordingEdits {
  return { ...e, cuts: e.cuts.map(([a, b]) => [a, b] as [number, number]) };
}
function sameEdits(a: RecordingEdits, b: RecordingEdits) {
  return JSON.stringify(a) === JSON.stringify(b);
}
/** Removes [s0, s1] from the cuts, so that part plays again. */
function uncut(cuts: [number, number][], [s0, s1]: [number, number]): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of cuts) {
    if (b <= s0 || a >= s1) out.push([a, b]);
    else {
      if (a < s0) out.push([a, s0]);
      if (b > s1) out.push([s1, b]);
    }
  }
  return out;
}
const keptTotal = (cuts: [number, number][], d: number) =>
  keptSegments(cuts, d).reduce((s, [a, b]) => s + b - a, 0);
/** Pointer x relative to the element, reliable while the pointer is captured. */
const localX = (e: React.PointerEvent) =>
  e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left;

/** Loudest peak between t0 and t1 (seconds), interpolated when the range is
 * narrower than one stored peak so zoomed-in waves stay smooth. */
function peakBetween(data: Float32Array, t0: number, t1: number) {
  const a = t0 * PEAKS_PER_SECOND, b = t1 * PEAKS_PER_SECOND;
  if (b - a < 1) {
    const m = (a + b) / 2 - 0.5;
    const i = Math.max(0, Math.min(data.length - 1, Math.floor(m)));
    const j = Math.min(data.length - 1, i + 1);
    const f = Math.max(0, Math.min(1, m - i));
    return (data[i] ?? 0) * (1 - f) + (data[j] ?? 0) * f;
  }
  let p = 0;
  for (let k = Math.max(0, Math.floor(a)); k < Math.ceil(b) && k < data.length; k++) if (data[k] > p) p = data[k];
  return p;
}
/** A filled, mirrored, smoothed wave across the width for [vs, vs + vl]. */
function wavePath(data: Float32Array, vs: number, vl: number, w: number, mid: number, amp: number, step = 2) {
  const n = Math.max(2, Math.ceil(w / step) + 1);
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = vs + ((i * step) / w) * vl;
    const half = (step / w) * vl;
    ys.push(Math.max(0.75, peakBetween(data, t - half, t + half) * amp));
  }
  const path = new Path2D();
  const trace = (sign: 1 | -1, forward: boolean) => {
    const idx = forward ? [...ys.keys()] : [...ys.keys()].reverse();
    idx.forEach((i, k) => {
      const x = i * step, y = mid - sign * ys[i];
      if (k === 0) {
        if (forward) path.moveTo(x, y);
        else path.lineTo(x, y);
        return;
      }
      const pi = idx[k - 1];
      const px = pi * step, py = mid - sign * ys[pi];
      path.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
    });
    const last = idx[idx.length - 1];
    path.lineTo(last * step, mid - sign * ys[last]);
  };
  trace(1, true);
  trace(-1, false);
  path.closePath();
  return path;
}

export default function RecordingEditor(
  __incoming: Props & { ref?: React.Ref<RecordingEditorHandle> },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const recording = prop<Props["recording"]>(__props, "recording", undefined as never, false);
    const onclose = prop<Props["onclose"]>(__props, "onclose", () => {}, false);
    const rec = recording.value;
    const startEdits = cloneEdits(rec.edits ?? NO_EDITS);

    let tab = state<Tab>("timeline");
    let edits = state<RecordingEdits>(cloneEdits(startEdits));
    let undoStack: RecordingEdits[] = [];
    let redoStack: RecordingEdits[] = [];
    let historyTick = state(0);
    function commit(next: RecordingEdits) {
      undoStack.push(cloneEdits(edits.value));
      redoStack = [];
      edits.value = next;
      historyTick.value++;
    }
    function undo() {
      const prev = undoStack.pop();
      if (!prev) return;
      redoStack.push(cloneEdits(edits.value));
      edits.value = prev;
      historyTick.value++;
    }
    function redo() {
      const next = redoStack.pop();
      if (!next) return;
      undoStack.push(cloneEdits(edits.value));
      edits.value = next;
      historyTick.value++;
    }

    let duration = state(rec.originalDurationSeconds ?? rec.durationSeconds);
    let peaks = state<Float32Array>(new Float32Array(0));
    let loading = state(true);
    let loadError = state<string | null>(null);
    let keptLength = derived(() =>
      keptSegments(edits.value.cuts, duration.value).reduce((s, [a, b]) => s + b - a, 0),
    );
    // Saving makes a new "<title> edited" recording, so there's something to
    // save as soon as the edits do anything at all.
    let dirty = derived(() => !sameEdits(edits.value, NO_EDITS));

    // ---- audio --------------------------------------------------------------
    const url = recordingsStore.originalAudioUrl(rec.id);
    const audio = new Audio();
    audio.preload = "auto";
    let playing = state(false);
    let time = state(0);
    audio.addEventListener("play", () => (playing.value = true));
    audio.addEventListener("pause", () => (playing.value = false));
    audio.addEventListener("ended", () => (playing.value = false));
    audio.addEventListener("loadedmetadata", () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) duration.value = audio.duration;
    });
    // While playing: follow the audio, and jump over the parts that are cut.
    reactiveEffect(() => {
      if (!playing.value) return;
      let frame = requestAnimationFrame(function loop() {
        let t = audio.currentTime;
        const cut = edits.value.cuts.find(([a, b]) => t >= a && t < b - 0.01);
        if (cut) {
          if (cut[1] >= duration.value - 0.02) {
            audio.pause();
            t = cut[0];
          } else {
            audio.currentTime = cut[1];
            t = cut[1];
          }
        }
        time.value = t;
        frame = requestAnimationFrame(loop);
      });
      return () => cancelAnimationFrame(frame);
    });
    function seek(t: number) {
      const clamped = Math.max(0, Math.min(duration.value, t));
      audio.currentTime = clamped;
      time.value = clamped;
    }
    /** Seek and scroll the view so the playhead stays on screen. */
    function seekInView(t: number) {
      seek(t);
      const at = time.value;
      if (at < viewStart.value) clampView(at, viewLen.value);
      else if (at > viewStart.value + viewLen.value) clampView(at - viewLen.value, viewLen.value);
    }
    function togglePlay() {
      stopPreview();
      if (audio.paused) {
        // Start from audio that is kept: skip forward out of a cut, or back to
        // the first kept part when there's nothing kept after the playhead.
        const d = duration.value;
        const kept = keptSegments(edits.value.cuts, d);
        const t = time.value;
        const inKept = kept.some(([a, b]) => t >= a && t < b - 0.05);
        if (!inKept) {
          const next = kept.find(([a]) => a >= t);
          seek(next ? next[0] : (kept[0]?.[0] ?? 0));
        }
        void audio.play().catch(() => {});
      } else audio.pause();
    }

    async function loadPeaks() {
      loading.value = true;
      loadError.value = null;
      try {
        const res = await fetch(url, { credentials: "include" });
        if (!res.ok) throw new Error(`Couldn't load the audio (${res.status})`);
        // Decoding at 8 kHz keeps long recordings light on memory.
        const ctx = new OfflineAudioContext(1, 1, 8000);
        const buf = await ctx.decodeAudioData(await res.arrayBuffer());
        const data = buf.getChannelData(0);
        const per = Math.max(1, Math.round(buf.sampleRate / PEAKS_PER_SECOND));
        const out = new Float32Array(Math.ceil(data.length / per));
        let max = 1e-4;
        for (let i = 0; i < out.length; i++) {
          let p = 0;
          const end = Math.min(data.length, (i + 1) * per);
          for (let j = i * per; j < end; j++) {
            const v = data[j] < 0 ? -data[j] : data[j];
            if (v > p) p = v;
          }
          out[i] = p;
          if (p > max) max = p;
        }
        for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(out[i] / max);
        peaks.value = out;
        if (buf.duration > 0) duration.value = buf.duration;
      } catch (e) {
        loadError.value = (e as Error).message || "Couldn't load the audio";
      } finally {
        loading.value = false;
      }
    }

    // ---- view (zoom / pan) --------------------------------------------------
    let viewStart = state(0);
    let viewLen = state(rec.originalDurationSeconds ?? rec.durationSeconds);
    reactiveEffect(() => {
      // Once the real length is known, start fully zoomed out.
      const d = duration.value;
      if (d > 0 && viewLen.value > d) viewLen.value = d;
    });
    let width = state(0);
    let height = state(0);
    // Browser zoom changes the pixel density: redraw sharp when it does.
    // Pinch zoom (visualViewport.scale) magnifies without changing
    // devicePixelRatio, so both count. Capped to keep the canvas memory sane.
    const pixelDensity = () =>
      Math.min(6, (window.devicePixelRatio || 1) * (window.visualViewport?.scale ?? 1));
    let dprState = state(pixelDensity());
    const MIN_VIEW = 1;
    function clampView(start: number, len: number) {
      const d = duration.value || 1;
      const l = Math.max(Math.min(MIN_VIEW, d), Math.min(d, len));
      viewLen.value = l;
      viewStart.value = Math.max(0, Math.min(d - l, start));
    }
    function zoomAt(factor: number, around = time.value) {
      const len = viewLen.value * factor;
      const frac = viewLen.value > 0 ? (around - viewStart.value) / viewLen.value : 0.5;
      clampView(around - frac * Math.min(duration.value, Math.max(MIN_VIEW, len)), len);
    }
    // Keep the playhead in view while playing.
    reactiveEffect(() => {
      const t = time.value;
      if (!playing.value) return;
      if (t < viewStart.value || t > viewStart.value + viewLen.value) clampView(t - viewLen.value * 0.1, viewLen.value);
    });
    const xOf = (t: number) => ((t - viewStart.value) / viewLen.value) * width.value;
    const tOf = (x: number) => viewStart.value + (x / Math.max(1, width.value)) * viewLen.value;

    // ---- selection ----------------------------------------------------------
    let selection = state<[number, number] | null>(null);
    let focusedCut = state<number | null>(null); // index into edits.cuts
    type Drag =
      | { kind: "select"; anchor: number; x0: number; moved: boolean }
      | { kind: "handle"; side: 0 | 1 }
      | { kind: "cutEdge"; index: number; side: 0 | 1; before: RecordingEdits }
      | null;
    let drag: Drag = null;

    /** The draggable edge of a cut part under x (edges at the very start or
     * end of the recording are not edges you can move). */
    function cutEdgeAt(x: number): { index: number; side: 0 | 1 } | null {
      const d = duration.value;
      let best: { index: number; side: 0 | 1; dist: number } | null = null;
      edits.value.cuts.forEach((c, index) => {
        for (const side of [0, 1] as const) {
          if ((side === 0 && c[0] <= 0.001) || (side === 1 && c[1] >= d - 0.001)) continue;
          const dist = Math.abs(xOf(c[side]) - x);
          if (dist <= HANDLE_HIT_PX && (!best || dist < best.dist)) best = { index, side, dist };
        }
      });
      return best;
    }
    function selectionHandleAt(x: number): 0 | 1 | null {
      const sel = selection.value;
      if (!sel) return null;
      for (const side of [0, 1] as const) if (Math.abs(xOf(sel[side]) - x) <= HANDLE_HIT_PX) return side;
      return null;
    }
    function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const x = localX(e);
      const side = selectionHandleAt(x);
      if (side !== null) {
        drag = { kind: "handle", side };
        return;
      }
      const edge = cutEdgeAt(x);
      if (edge) {
        drag = { kind: "cutEdge", ...edge, before: cloneEdits(edits.value) };
        focusedCut.value = edge.index;
        return;
      }
      drag = { kind: "select", anchor: tOf(x), x0: x, moved: false };
    }
    function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
      const x = localX(e);
      if (!drag) {
        e.currentTarget.style.cursor =
          selectionHandleAt(x) !== null || cutEdgeAt(x) ? "ew-resize" : "";
        return;
      }
      const t = Math.max(0, Math.min(duration.value, tOf(x)));
      if (drag.kind === "cutEdge") {
        // Move one edge of a cut part, never past its neighbours or the other edge.
        const d = duration.value;
        const cuts = drag.before.cuts.map(([a, b]) => [a, b] as [number, number]);
        const c = cuts[drag.index];
        const MIN = 0.1;
        if (drag.side === 0) {
          const lo = drag.index > 0 ? cuts[drag.index - 1][1] : 0;
          c[0] = Math.max(lo, Math.min(c[1] - MIN, t));
        } else {
          const hi = drag.index < cuts.length - 1 ? cuts[drag.index + 1][0] : d;
          c[1] = Math.min(hi, Math.max(c[0] + MIN, t));
        }
        if (keptTotal(cuts, d) < 0.5) return;
        edits.value = { ...edits.value, cuts };
        return;
      }
      if (drag.kind === "handle") {
        const sel = selection.value!;
        const next: [number, number] = drag.side === 0 ? [t, sel[1]] : [sel[0], t];
        if (next[0] > next[1]) {
          next.reverse();
          drag = { kind: "handle", side: drag.side === 0 ? 1 : 0 };
        }
        selection.value = next;
        return;
      }
      if (!drag.moved && Math.abs(x - drag.x0) < 4) return;
      drag.moved = true;
      focusedCut.value = null;
      selection.value = drag.anchor < t ? [drag.anchor, t] : [t, drag.anchor];
    }
    function onPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
      const d = drag;
      drag = null;
      if (d?.kind === "cutEdge") {
        // One undo step for the whole drag. Neighbouring cuts that now touch merge.
        if (!sameEdits(d.before, edits.value)) {
          const merged = tidyCuts(edits.value.cuts, duration.value);
          if (merged.length !== edits.value.cuts.length) focusedCut.value = null;
          edits.value = { ...edits.value, cuts: merged };
          undoStack.push(d.before);
          redoStack = [];
          historyTick.value++;
        }
        return;
      }
      if (!d || d.kind !== "select" || d.moved) return;
      // A tap: move the playhead there, or pick the cut part under it.
      const t = tOf(localX(e));
      selection.value = null;
      const idx = edits.value.cuts.findIndex(([a, b]) => t >= a && t <= b);
      focusedCut.value = idx >= 0 ? idx : null;
      seek(idx >= 0 ? edits.value.cuts[idx][1] : t);
    }
    // Native, non-passive listener: React's onWheel can't stop the browser
    // from scrolling or ctrl/pinch-zooming the whole page at the same time.
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const x = e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        clampView(viewStart.value + (e.deltaX / Math.max(1, width.value)) * viewLen.value, viewLen.value);
      } else {
        // Pinch on a trackpad comes as small ctrl+wheel steps: zoom smoothly.
        const f = Math.exp(Math.max(-1, Math.min(1, e.deltaY * (e.ctrlKey ? 0.01 : 0.002))));
        zoomAt(f, tOf(x));
      }
    }

    function cutSelection() {
      const sel = selection.value;
      if (!sel) return;
      const next = cloneEdits(edits.value);
      next.cuts = tidyCuts([...next.cuts, sel], duration.value);
      if (keptSegments(next.cuts, duration.value).reduce((s, [a, b]) => s + b - a, 0) < 0.5) return;
      commit(next);
      selection.value = null;
      seek(sel[1]);
    }
    // Keep only this would swallow cuts made earlier (outside the selection,
    // or inside it when the selection was already cut), so it asks first.
    let confirmKeepOnly = state(false);
    reactiveEffect(() => {
      void selection.value;
      confirmKeepOnly.value = false;
    });
    function keepOnlyLosesCuts(sel: [number, number]) {
      return selectionFullyCut.value || edits.value.cuts.some(([a, b]) => a < sel[0] - 0.001 || b > sel[1] + 0.001);
    }
    function keepOnlySelection() {
      const sel = selection.value;
      if (!sel) return;
      if (!confirmKeepOnly.value && keepOnlyLosesCuts(sel)) {
        confirmKeepOnly.value = true;
        return;
      }
      confirmKeepOnly.value = false;
      const d = duration.value;
      const next = cloneEdits(edits.value);
      // Cuts inside the selection stay, unless that leaves nothing at all
      // (the selection was already cut): then the selection comes back.
      const outside: [number, number][] = [[0, sel[0]], [sel[1], d]];
      next.cuts = tidyCuts([...next.cuts, ...outside], d);
      if (keptTotal(next.cuts, d) < 0.5) next.cuts = tidyCuts(outside, d);
      if (keptTotal(next.cuts, d) < 0.5) return;
      commit(next);
      selection.value = null;
      seek(sel[0]);
    }
    /** Brings the selected part back (removes it from the cuts). */
    function restoreSelection() {
      const sel = selection.value;
      if (!sel) return;
      const next = cloneEdits(edits.value);
      next.cuts = tidyCuts(uncut(next.cuts, sel), duration.value);
      commit(next);
      selection.value = null;
      focusedCut.value = null;
    }
    let selectionTouchesCut = derived(() => {
      const sel = selection.value;
      return !!sel && edits.value.cuts.some(([a, b]) => a < sel[1] && b > sel[0]);
    });
    let selectionFullyCut = derived(() => {
      const sel = selection.value;
      return !!sel && edits.value.cuts.some(([a, b]) => a <= sel[0] + 0.001 && b >= sel[1] - 0.001);
    });
    function restoreCut() {
      const idx = focusedCut.value;
      if (idx === null) return;
      const next = cloneEdits(edits.value);
      next.cuts.splice(idx, 1);
      commit(next);
      focusedCut.value = null;
    }
    let selectionCutsAll = derived(() => {
      const sel = selection.value;
      if (!sel) return false;
      const cuts = tidyCuts([...edits.value.cuts, sel], duration.value);
      return keptSegments(cuts, duration.value).reduce((s, [a, b]) => s + b - a, 0) < 0.5;
    });

    // ---- drawing ------------------------------------------------------------
    let canvas = state<HTMLCanvasElement | null>(null);
    reactiveEffect(() => {
      const el = canvas.value;
      const w = width.value, h = height.value;
      const data = peaks.value;
      const vs = viewStart.value, vl = viewLen.value;
      const cuts = edits.value.cuts;
      const sel = selection.value;
      const focused = focusedCut.value;
      const t = time.value;
      void rootLook.version;
      if (!el || !w || !h) return;
      const dpr = dprState.value;
      if (el.width !== Math.round(w * dpr)) el.width = Math.round(w * dpr);
      if (el.height !== Math.round(h * dpr)) el.height = Math.round(h * dpr);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const css = getComputedStyle(el);
      const dark = document.documentElement.classList.contains("dark");
      const accent = css.getPropertyValue(dark ? "--accent-400" : "--accent-600").trim() || "#e2664a";
      const muted = dark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.18)";
      const label = dark ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.45)";
      const x = (tt: number) => ((tt - vs) / vl) * w;
      const top = 18; // time labels
      const mid = top + (h - top) / 2;
      const amp = (h - top) / 2 - 4;

      // Time labels.
      const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
      const step = steps.find((s) => (s / vl) * w >= 70) ?? 3600;
      ctx.font = "10px system-ui, sans-serif";
      ctx.fillStyle = label;
      ctx.textBaseline = "top";
      for (let s = Math.ceil(vs / step) * step; s <= vs + vl; s += step) {
        const px = x(s);
        ctx.fillText(fmt(s, step < 1), px + 3, 2);
        ctx.fillRect(px, 0, 1, 10);
      }

      // Cut parts: shaded background.
      for (let i = 0; i < cuts.length; i++) {
        const [a, b] = cuts[i];
        const x0 = Math.max(0, x(a)), x1 = Math.min(w, x(b));
        if (x1 <= 0 || x0 >= w) continue;
        ctx.fillStyle = i === focused
          ? (dark ? "rgba(248,113,113,0.22)" : "rgba(239,68,68,0.16)")
          : (dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)");
        ctx.fillRect(x0, top, x1 - x0, h - top);
        if (x1 - x0 > 44) {
          ctx.fillStyle = label;
          ctx.textAlign = "center";
          ctx.fillText("Cut", (x0 + x1) / 2, top + 4);
          ctx.textAlign = "left";
        }
      }
      // Cut edges you can drag: a thin line with a small grip.
      ctx.fillStyle = dark ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.35)";
      for (const [a, b] of cuts) {
        for (const tt of [a, b]) {
          if (tt <= 0.001 || tt >= duration.value - 0.001) continue;
          const ex = x(tt);
          if (ex < -6 || ex > w + 6) continue;
          ctx.fillRect(ex - 0.5, top, 1, h - top);
          ctx.beginPath();
          ctx.roundRect(ex - 3, mid - 10, 6, 20, 3);
          ctx.fill();
        }
      }

      // Waveform bars.
      if (data.length) {
        const BAR = 3, GAP = 1.5;
        const n = Math.floor(w / (BAR + GAP));
        const secPerBar = vl / n;
        for (let i = 0; i < n; i++) {
          const t0 = vs + i * secPerBar, t1 = t0 + secPerBar;
          const p = peakBetween(data, t0, t1);
          const isCut = cuts.some(([a, b]) => (t0 + t1) / 2 >= a && (t0 + t1) / 2 < b);
          const bh = Math.max(2, p * amp * 2);
          ctx.fillStyle = isCut ? muted : accent;
          ctx.globalAlpha = isCut ? 1 : (t0 + t1) / 2 < t ? 1 : 0.55;
          const bx = i * (BAR + GAP);
          ctx.beginPath();
          ctx.roundRect(bx, mid - bh / 2, BAR, bh, 1.5);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Selection with drag handles.
      if (sel) {
        const x0 = x(sel[0]), x1 = x(sel[1]);
        ctx.fillStyle = dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.07)";
        ctx.fillRect(x0, top, x1 - x0, h - top);
        ctx.fillStyle = accent;
        for (const hx of [x0, x1]) {
          ctx.fillRect(hx - 1, top, 2, h - top);
          ctx.beginPath();
          ctx.roundRect(hx - 5, mid - 14, 10, 28, 5);
          ctx.fill();
        }
      }

      // Playhead.
      const px = x(t);
      if (px >= 0 && px <= w) {
        ctx.fillStyle = dark ? "#fff" : "#111";
        ctx.fillRect(Math.round(px) - 0.5, top, 1.5, h - top);
        ctx.beginPath();
        ctx.arc(px, top, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // Overview strip: the whole recording, with the visible part outlined.
    let overview = state<HTMLCanvasElement | null>(null);
    let overviewWidth = state(0);
    reactiveEffect(() => {
      const el = overview.value;
      const w = overviewWidth.value, h = OVERVIEW_H;
      const data = peaks.value;
      const d = duration.value;
      const vs = viewStart.value, vl = viewLen.value;
      const cuts = edits.value.cuts;
      void rootLook.version;
      if (!el || !w || !d) return;
      const dpr = dprState.value;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const dark = document.documentElement.classList.contains("dark");
      const accent = getComputedStyle(el).getPropertyValue(dark ? "--accent-400" : "--accent-600").trim() || "#e2664a";
      const muted = dark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)";
      const waveH = h - SCROLL_H;
      const mid = waveH / 2;
      if (data.length) {
        const wave = wavePath(data, 0, d, w, mid, mid - 2, 2);
        const fillRange = (x0: number, x1: number, color: string) => {
          if (x1 <= x0) return;
          ctx.save();
          ctx.beginPath();
          ctx.rect(x0, 0, x1 - x0, waveH);
          ctx.clip();
          ctx.fillStyle = color;
          ctx.fill(wave);
          ctx.restore();
        };
        for (const [a, b] of keptSegments(cuts, d)) fillRange((a / d) * w, (b / d) * w, accent);
        for (const [a, b] of cuts) fillRange((a / d) * w, (b / d) * w, muted);
      }
      // Dim the wave outside the visible part.
      const x0 = (vs / d) * w, x1 = ((vs + vl) / d) * w;
      if (vl < d - 0.01) {
        const bg = dark ? "rgba(17,17,27,0.6)" : "rgba(245,246,255,0.65)";
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, x0, waveH);
        ctx.fillRect(x1, 0, w - x1, waveH);
      }
      // Scrollbar (Blender style): a thin track, a pill thumb for the visible
      // part, and round knobs at both ends to resize it (zoom).
      const r = KNOB_R;
      const cy = h - SCROLL_H / 2;
      ctx.fillStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)";
      ctx.beginPath();
      ctx.roundRect(0, cy - 3, w, 6, 3);
      ctx.fill();
      const tx0 = Math.max(r, x0 + r), tx1 = Math.min(w - r, Math.max(tx0, x1 - r));
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.roundRect(tx0 - r, cy - 3, tx1 - tx0 + 2 * r, 6, 3);
      ctx.fill();
      ctx.globalAlpha = 1;
      for (const kx of [tx0, tx1]) {
        ctx.beginPath();
        ctx.arc(kx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = dark ? "rgba(17,17,27,0.9)" : "#fff";
        ctx.stroke();
      }
    });
    // Dragging keeps the same spot of the outlined box under the pointer;
    // pressing outside the box first centres it there.
    let overviewGrab: number | null = null; // seconds from viewStart to the pointer
    let overviewEdge: 0 | 1 | null = null; // dragging a side = zooming
    let overviewDownX = 0;
    let overviewEdgeMoved = false;
    const overviewT = (e: React.PointerEvent<HTMLCanvasElement>) =>
      (localX(e) / Math.max(1, e.currentTarget.clientWidth)) * duration.value;
    function overviewEdgeAt(e: React.PointerEvent<HTMLCanvasElement>): 0 | 1 | null {
      const d = duration.value;
      const w = Math.max(1, e.currentTarget.clientWidth);
      const x = localX(e);
      const x0 = (viewStart.value / d) * w, x1 = ((viewStart.value + viewLen.value) / d) * w;
      const k0 = Math.max(KNOB_R, x0 + KNOB_R), k1 = Math.min(w - KNOB_R, Math.max(k0, x1 - KNOB_R));
      const d0 = Math.abs(x - k0), d1 = Math.abs(x - k1);
      if (Math.min(d0, d1) > 10) return null;
      return d0 <= d1 ? 0 : 1;
    }
    function overviewDown(e: React.PointerEvent<HTMLCanvasElement>) {
      e.currentTarget.setPointerCapture(e.pointerId);
      overviewEdge = overviewEdgeAt(e);
      overviewDownX = localX(e);
      overviewEdgeMoved = false;
      if (overviewEdge !== null) return;
      const t = overviewT(e);
      const inBox = t >= viewStart.value && t <= viewStart.value + viewLen.value;
      overviewGrab = inBox ? t - viewStart.value : viewLen.value / 2;
      clampView(t - overviewGrab, viewLen.value);
    }
    function overviewMove(e: React.PointerEvent<HTMLCanvasElement>) {
      const t = overviewT(e);
      if (overviewEdge !== null) {
        if (!overviewEdgeMoved && Math.abs(localX(e) - overviewDownX) < 3) return;
        overviewEdgeMoved = true;
        const d = duration.value;
        const end = viewStart.value + viewLen.value;
        const minLen = Math.min(MIN_VIEW, d);
        if (overviewEdge === 0) {
          const start = Math.max(0, Math.min(end - minLen, t));
          clampView(start, end - start);
        } else {
          const stop = Math.min(d, Math.max(viewStart.value + minLen, t));
          clampView(viewStart.value, stop - viewStart.value);
        }
        // The playhead rides the knob being dragged.
        seek(overviewEdge === 0 ? viewStart.value : viewStart.value + viewLen.value);
        return;
      }
      if (overviewGrab === null) {
        const edge = overviewEdgeAt(e);
        const inBox = t >= viewStart.value && t <= viewStart.value + viewLen.value;
        e.currentTarget.style.cursor = edge !== null ? "ew-resize" : inBox && viewLen.value < duration.value - 0.01 ? "grab" : "pointer";
        return;
      }
      e.currentTarget.style.cursor = "grabbing";
      clampView(t - overviewGrab, viewLen.value);
    }
    function overviewUp(e: React.PointerEvent<HTMLCanvasElement>) {
      // A click or drag on a knob: playhead to that edge of the view.
      if (overviewEdge !== null) {
        seek(overviewEdge === 0 ? viewStart.value : viewStart.value + viewLen.value);
      }
      overviewGrab = null;
      overviewEdge = null;
      e.currentTarget.style.cursor = "";
    }

    // ---- effects preview ----------------------------------------------------
    let previewing = state<"idle" | "loading" | "playing">("idle");
    let previewError = state<string | null>(null);
    let previewAudio: HTMLAudioElement | null = null;
    let previewUrl: string | null = null;
    function stopPreview() {
      previewAudio?.pause();
      previewAudio = null;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null;
      if (previewing.value !== "idle") previewing.value = "idle";
    }
    async function playPreview() {
      if (previewing.value !== "idle") return stopPreview();
      audio.pause();
      previewError.value = null;
      previewing.value = "loading";
      try {
        const blob = await recordingsStore.previewEffects(rec.id, { ...edits.value, cuts: [] }, time.value);
        if (previewing.value !== "loading") return;
        previewUrl = URL.createObjectURL(blob);
        previewAudio = new Audio(previewUrl);
        previewAudio.addEventListener("ended", stopPreview);
        previewing.value = "playing";
        await previewAudio.play();
      } catch (e) {
        previewError.value = (e as Error).message;
        stopPreview();
      }
    }
    function setEffect(patch: Partial<RecordingEdits>) {
      stopPreview();
      commit({ ...cloneEdits(edits.value), ...patch });
    }

    // ---- save ---------------------------------------------------------------
    let saving = state(false);
    let saveError = state<string | null>(null);
    let confirmRevert = state(false);
    async function save(next: RecordingEdits | null) {
      if (saving.value) return;
      stopPreview();
      audio.pause();
      saving.value = true;
      saveError.value = null;
      try {
        // An untitled recording shows its date: the copy is named after that.
        await recordingsStore.saveEdits(rec.id, next, recordingDisplayTitle(rec));
        onclose.value();
      } catch (e) {
        saveError.value = (e as Error).message;
      } finally {
        saving.value = false;
      }
    }
    let transcriptWillRedo = derived(() => rec.transcriptStatus === "done" && edits.value.cuts.length > 0);

    onMount(() => {
      // Set here, not at setup: the unmount cleanup below strips the source,
      // and dev mode (StrictMode) mounts, unmounts and mounts again.
      audio.src = url;
      void loadPeaks();
      const onKey = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest("input, textarea, [contenteditable=true]")) return;
        if (e.key === " ") {
          e.preventDefault();
          togglePlay();
        } else if ((e.key === "Delete" || e.key === "Backspace") && selection.value) {
          e.preventDefault();
          cutSelection();
        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          // Step scales with the zoom: 1% of what's visible, 10% with Shift.
          e.preventDefault();
          const step = Math.max(0.02, viewLen.value * (e.shiftKey ? 0.1 : 0.01));
          seekInView(time.value + (e.key === "ArrowLeft" ? -step : step));
        } else if (e.key === "Home" || e.key === "End") {
          e.preventDefault();
          seekInView(e.key === "Home" ? 0 : duration.value);
        } else if (e.key === "Escape") {
          if (confirmKeepOnly.value) {
            confirmKeepOnly.value = false;
            return;
          }
          selection.value = null;
          focusedCut.value = null;
        }
      };
      window.addEventListener("keydown", onKey);
      const onResize = () => {
        const next = pixelDensity();
        if (Math.abs(next - dprState.value) > 0.01) dprState.value = next;
      };
      window.addEventListener("resize", onResize);
      window.visualViewport?.addEventListener("resize", onResize);
      return () => {
        window.removeEventListener("keydown", onKey);
        window.removeEventListener("resize", onResize);
        window.visualViewport?.removeEventListener("resize", onResize);
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
        stopPreview();
      };
    });

    const tabsIndicator = segmentedIndicator();
    const roundBtn =
      "flex size-8 items-center justify-center rounded-full bg-black/5 text-gray-600 transition hover:bg-black/10 disabled:opacity-40 dark:bg-white/10 dark:text-gray-200 dark:hover:bg-white/20";
    const pill =
      "h-8 rounded-full bg-black/5 px-3 text-xs font-medium text-gray-700 transition hover:bg-black/10 disabled:opacity-40 dark:bg-white/10 dark:text-gray-200 dark:hover:bg-white/20";
    const pillOn = "h-8 rounded-full bg-accent-500 px-3 text-xs font-medium text-white transition";

    const playIcon = () =>
      playing.value ? (
        <svg viewBox="0 0 24 24" fill="currentColor" className="size-4"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="currentColor" className="size-4"><path d="M8 5.5v13l11-6.5z" /></svg>
      );

    return {
      render: () => {
        void historyTick.value;
        const sel = selection.value;
        const e = edits.value;
        return (
          <div className="flex min-h-0 flex-1 flex-col">
            <div
              data-voice-card
              className="mx-5 my-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-accent-50 dark:bg-accent-500/10"
            >
              <div className="flex items-center justify-between gap-2 px-3 pt-3 md:px-5 md:pt-4">
                <div className="flex items-baseline gap-2 text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-medium text-gray-800 dark:text-gray-100">{fmt(time.value, true)}</span>
                  <span>
                    {"length "}
                    {fmt(keptLength.value)}
                    {e.cuts.length ? ` (was ${fmt(duration.value)})` : ""}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button aria-label="Undo" title="Undo" className={roundBtn} disabled={undoStack.length === 0} onClick={eventHandler(undo)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
                  </button>
                  <button aria-label="Redo" title="Redo" className={roundBtn} disabled={redoStack.length === 0} onClick={eventHandler(redo)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4"><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>
                  </button>
                </div>
              </div>

              <div key={tab.value} className="flex min-h-0 flex-1 flex-col animate-fade-in px-3 py-3 md:px-5">
                {tab.value === "timeline" ? (
                  <>
                    <div
                      className="relative min-h-36 w-full flex-1 overflow-hidden"
                      ref={__scope.ref(1, (el) =>
                        elementRef(el, "clientWidth", (v) => {
                          width.value = v;
                          height.value = (el as HTMLElement | null)?.clientHeight ?? 0;
                        }),
                      )}
                    >
                      <canvas
                        className="absolute inset-0 h-full w-full touch-none select-none"
                        ref={__scope.ref(2, (node: HTMLCanvasElement | null) => {
                          canvas.value = node;
                          if (!node) return;
                          height.value = node.clientHeight;
                          node.addEventListener("wheel", onWheel, { passive: false });
                          return () => node.removeEventListener("wheel", onWheel);
                        })}
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={() => (drag = null)}
                      />
                      {loading.value ? (
                        <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-400">{"Loading audio…"}</div>
                      ) : loadError.value ? (
                        <div className="absolute inset-0 flex items-center justify-center text-sm text-red-500">{loadError.value}</div>
                      ) : null}
                    </div>
                    <canvas
                      className="mt-2 h-10 w-full cursor-pointer touch-none"
                      ref={__scope.ref(3, (node: HTMLCanvasElement | null) => {
                        overview.value = node;
                        return elementRef(node, "clientWidth", (v) => (overviewWidth.value = v));
                      })}
                      onPointerDown={overviewDown}
                      onPointerMove={overviewMove}
                      onPointerUp={overviewUp}
                      onPointerCancel={overviewUp}
                    />
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <button aria-label={playing.value ? "Pause" : "Play"} className={roundBtn} onClick={eventHandler(togglePlay)}>
                        {playIcon()}
                      </button>
                      <button aria-label="Zoom out" title="Zoom out" className={roundBtn} onClick={eventHandler(() => zoomAt(2))}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5"><path strokeLinecap="round" d="M5 12h14" /></svg>
                      </button>
                      <button aria-label="Zoom in" title="Zoom in" className={roundBtn} onClick={eventHandler(() => zoomAt(0.5))}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
                      </button>
                      <div className="flex-1" />
                      {focusedCut.value !== null ? (
                        <button className={pill} onClick={eventHandler(restoreCut)}>{"Restore this part"}</button>
                      ) : sel ? (
                        <>
                          <span className="mr-1 text-xs text-gray-500 dark:text-gray-400">{`${fmt(sel[0], true)} – ${fmt(sel[1], true)}`}</span>
                          {selectionTouchesCut.value ? (
                            <button className={pill} onClick={eventHandler(restoreSelection)}>{"Restore"}</button>
                          ) : null}
                          <button
                            className={confirmKeepOnly.value ? "h-8 rounded-full px-3 text-xs font-medium text-red-600 ring-1 ring-red-200 transition hover:bg-red-50 dark:text-red-400 dark:ring-red-500/30 dark:hover:bg-red-500/10" : pill}
                            onClick={eventHandler(keepOnlySelection)}
                          >
                            {confirmKeepOnly.value ? "Yes, replace cuts" : "Keep only this"}
                          </button>
                          {selectionFullyCut.value ? null : (
                            <button className={pillOn} disabled={selectionCutsAll.value} onClick={eventHandler(cutSelection)}>{"Cut"}</button>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-gray-400">{"Drag across the waveform to select a part"}</span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col gap-5 overflow-y-auto pb-2">
                    <section>
                      <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">{"Background noise"}</h3>
                      <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{"Removes steady hiss, hum and room noise. Stronger can make voices sound a little watery."}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(["off", "light", "medium", "strong"] as NoiseReduction[]).map((level) => (
                          <button key={level} className={e.noise === level ? pillOn : pill} onClick={eventHandler(() => setEffect({ noise: level }))}>
                            {NOISE_LABELS[level]}
                          </button>
                        ))}
                      </div>
                    </section>
                    <section className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">{"Normalize"}</h3>
                        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{"Brings the whole recording to a standard, comfortable loudness."}</p>
                      </div>
                      <Toggle checked={e.normalize} onchange={(v) => setEffect({ normalize: v })} label="Normalize" />
                    </section>
                    <section>
                      <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">{"Volume"}</h3>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button aria-label="Quieter" className={roundBtn} disabled={e.gainDb <= -GAIN_DB_LIMIT} onClick={eventHandler(() => setEffect({ gainDb: Math.max(-GAIN_DB_LIMIT, e.gainDb - 1) }))}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5"><path strokeLinecap="round" d="M5 12h14" /></svg>
                        </button>
                        <span className="w-16 text-center text-sm font-medium tabular-nums text-gray-800 dark:text-gray-100">
                          {e.gainDb > 0 ? `+${e.gainDb} dB` : `${e.gainDb} dB`}
                        </span>
                        <button aria-label="Louder" className={roundBtn} disabled={e.gainDb >= GAIN_DB_LIMIT} onClick={eventHandler(() => setEffect({ gainDb: Math.min(GAIN_DB_LIMIT, e.gainDb + 1) }))}>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
                        </button>
                        {e.gainDb !== 0 ? (
                          <button className={pill} onClick={eventHandler(() => setEffect({ gainDb: 0 }))}>{"Reset"}</button>
                        ) : null}
                      </div>
                    </section>
                    <section className="flex flex-wrap items-center gap-2">
                      <button className={previewing.value === "idle" ? pill : pillOn} onClick={eventHandler(playPreview)}>
                        {previewing.value === "loading" ? "Preparing…" : previewing.value === "playing" ? "Stop" : "Hear it with these effects"}
                      </button>
                      <span className="text-xs text-gray-400">{`A few seconds from ${fmt(time.value)}`}</span>
                      {previewError.value ? <span className="text-xs text-red-500">{previewError.value}</span> : null}
                    </section>
                  </div>
                )}
              </div>

              <div className="flex justify-center pb-3">
                <div ref={tabsIndicator} className="relative inline-flex shrink-0 rounded-full bg-black/5 p-1 dark:bg-white/10">
                  <span className="tab-indicator pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-accent-500 shadow-sm" />
                  {(["timeline", "effects"] as Tab[]).map((t) => (
                    <button
                      key={t}
                      data-active={tab.value === t || undefined}
                      className={[
                        "relative z-10 rounded-full px-4 py-1.5 text-sm font-medium transition",
                        tab.value === t ? "text-white" : "text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white",
                      ].join(" ")}
                      onClick={eventHandler(() => {
                        tab.value = t;
                      })}
                    >
                      {t === "timeline" ? "Timeline" : "Effects"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 px-5 pt-1 pb-[calc(1rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))] md:pb-4">
              {saveError.value ? <p className="text-center text-xs text-red-500">{saveError.value}</p> : null}
              {transcriptWillRedo.value ? (
                <p className="text-center text-xs text-gray-500 dark:text-gray-400">{"The copy will be transcribed again without the cut parts."}</p>
              ) : null}
              <div className="flex items-center gap-2">
                {rec.edits ? (
                  confirmRevert.value ? (
                    <button className="h-10 rounded-full px-4 text-sm font-medium text-red-600 ring-1 ring-red-200 transition hover:bg-red-50 dark:text-red-400 dark:ring-red-500/30 dark:hover:bg-red-500/10" disabled={saving.value} onClick={eventHandler(() => save(null))}>
                      {"Yes, revert"}
                    </button>
                  ) : (
                    <button className="h-10 rounded-full px-4 text-sm font-medium text-gray-600 transition hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/10" disabled={saving.value} onClick={eventHandler(() => (confirmRevert.value = true))}>
                      {"Revert to original"}
                    </button>
                  )
                ) : null}
                <div className="flex-1" />
                <button className="h-10 rounded-full px-4 text-sm font-medium text-gray-600 transition hover:bg-black/5 dark:text-gray-300 dark:hover:bg-white/10" disabled={saving.value} onClick={eventHandler(() => onclose.value())}>
                  {"Cancel"}
                </button>
                <button
                  className="h-10 rounded-full bg-accent-500 px-5 text-sm font-semibold text-white transition hover:bg-accent-600 disabled:opacity-50"
                  disabled={!dirty.value || saving.value}
                  onClick={eventHandler(() => save(edits.value))}
                >
                  {saving.value ? "Saving…" : "Save as copy"}
                </button>
              </div>
            </div>
          </div>
        );
      },
      exposed: {},
    };
  });
}
