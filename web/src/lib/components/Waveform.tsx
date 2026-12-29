/* @refresh reset */
import React from "react";
import { rootLook } from "$lib/rootLook";
import {
  state,
  derived,
  reactiveEffect,
  tick,
  prop,
  useComponent,
  eventHandler,
  elementRef,
  textValue,
} from "$lib/reactivity";
// One normalised (0..1) peak per bar of `samplesPerBar` samples. Plain
// loops, no Math.max(...array) spread (that overflows the call stack on
// long recordings). Exported for tests.
export function computePeaks(
  channelData: ArrayLike<number>,
  samplesPerBar: number,
): Float32Array {
  const per = Math.max(1, Math.floor(samplesPerBar));
  const barCount = Math.ceil(channelData.length / per);
  const raw = new Float32Array(barCount);
  let max = 0.0001;
  for (let i = 0; i < barCount; i++) {
    const end = Math.min(channelData.length, (i + 1) * per);
    let peak = 0;
    for (let j = i * per; j < end; j++) {
      const abs = Math.abs(channelData[j]);
      if (abs > peak) peak = abs;
    }
    raw[i] = peak;
    if (peak > max) max = peak;
  }
  for (let i = 0; i < barCount; i++) raw[i] /= max;
  return raw;
}
interface Props {
  src: string;
  currentTime?: number;
  playing?: boolean;
  audioEl?: HTMLAudioElement;
}
export type WaveformHandle = {};
export default function Waveform(
  __incoming: Props & {
    ref?: React.Ref<WaveformHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let src = prop<Props["src"]>(__props, "src", undefined, false),
      currentTime = prop<Exclude<Props["currentTime"], undefined>>(
        __props,
        "currentTime",
        0,
        false,
      ),
      playing = prop<Exclude<Props["playing"], undefined>>(
        __props,
        "playing",
        false,
        false,
      ),
      audioEl = prop<Props["audioEl"]>(__props, "audioEl", undefined, false);
    const BAR_DURATION = 0.1;
    const BASE_BAR_WIDTH = 3;
    const BASE_GAP = 2;
    const MIN_ZOOM = 0.5;
    const MAX_ZOOM = 4;
    let peaks = state<Float32Array>(new Float32Array(0));
    let loading = state(true);
    let viewportWidth = state(0);
    let zoom = state(1.6);
    // Bumped per load, so a slow decode for a recording the user already
    // switched away from can never overwrite the current one's waveform.
    let generation = 0;
    async function loadWaveform(url: string, signal: AbortSignal) {
      const id = ++generation;
      const current = () => id === generation && !signal.aborted;
      loading.value = true;
      peaks.value = new Float32Array(0);
      try {
        const res = await fetch(url, { credentials: "include", signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arrayBuffer = await res.arrayBuffer();
        if (!current()) return;
        // Offline at 8 kHz: a waveform needs no more, it's ~6x less memory
        // than the realtime context's 48 kHz, and it never touches the
        // audio device (so there's no realtime AudioContext to close).
        const ctx = new OfflineAudioContext(1, 1, 8000);
        const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
        if (!current()) return;
        const result = computePeaks(
          audioBuffer.getChannelData(0),
          Math.max(1, Math.floor(BAR_DURATION * audioBuffer.sampleRate)),
        );
        if (current()) peaks.value = result;
      } catch {
        if (current()) peaks.value = new Float32Array(0);
      } finally {
        if (id === generation) loading.value = false;
      }
    }
    reactiveEffect(() => {
      const controller = new AbortController();
      void loadWaveform(src.value, controller.signal);
      return () => controller.abort();
    });
    let smoothTime = state(0);
    reactiveEffect(() => {
      // Read (not use) `currentTime` so this effect actually re-runs when a
      // seek happens while paused. `audioEl`/`playing` alone don't change on
      // a seek, so without this the effect never re-fires and the waveform
      // stays frozen on the pre-seek position even though the real audio
      // element (shared with AudioPlayer) did move. Still assigning from
      // the live element value below, not straight from the prop, since
      // `currentTime` only updates via the sparse `timeupdate` event and
      // can lag a moment behind where the rAF loop had already tracked to.
      void currentTime.value;
      if (!playing.value) {
        smoothTime.value = audioEl.value
          ? audioEl.value.currentTime
          : currentTime.value;
        return;
      }
      if (!audioEl.value) return;
      let frame = requestAnimationFrame(function tick() {
        smoothTime.value = audioEl.value!.currentTime;
        frame = requestAnimationFrame(tick);
      });
      return () => cancelAnimationFrame(frame);
    });
    let barWidth = derived(() => BASE_BAR_WIDTH * zoom.value);
    let gap = derived(() => BASE_GAP * zoom.value);
    let pitch = derived(() => barWidth.value + gap.value);
    let playheadPx = derived(() => viewportWidth.value / 2);
    let offsetPx = derived(
      () => playheadPx.value - (smoothTime.value / BAR_DURATION) * pitch.value,
    );
    // Drawn on a canvas, only the bars on screen: the old one-element-
    // per-bar version re-rendered thousands of elements every animation
    // frame while playing, which lagged on long recordings.
    let canvas = state<HTMLCanvasElement | null>(null);
    reactiveEffect(() => {
      const el = canvas.value;
      const data = peaks.value;
      const width = viewportWidth.value;
      const offset = offsetPx.value;
      const bw = barWidth.value, step = pitch.value, head = playheadPx.value;
      if (!el || !width || data.length === 0) return;
      const height = el.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      if (el.width !== Math.round(width * dpr)) el.width = Math.round(width * dpr);
      if (el.height !== Math.round(height * dpr)) el.height = Math.round(height * dpr);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const css = getComputedStyle(el);
      void rootLook.version; // redraw on theme / accent change
      const dark = document.documentElement.classList.contains("dark");
      const played = css.getPropertyValue("--accent-500").trim() || "#e2664a";
      const upcoming = dark ? "#4b5563" : "#d1d5db"; // gray-600 / gray-300
      const first = Math.max(0, Math.floor(-offset / step));
      const last = Math.min(data.length - 1, Math.ceil((width - offset) / step));
      const r = bw / 2;
      for (const [color, clipFrom, clipTo] of [[played, 0, head], [upcoming, head, width]] as const) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(clipFrom, 0, clipTo - clipFrom, height);
        ctx.clip();
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = first; i <= last; i++) {
          const x = offset + i * step;
          if (x + bw < clipFrom || x > clipTo) continue;
          const h = Math.max(height * 0.04, data[i] * height);
          ctx.roundRect(x, (height - h) / 2, bw, h, r);
        }
        ctx.fill();
        ctx.restore();
      }
    });
    function zoomIn() {
      zoom.value = Math.min(MAX_ZOOM, zoom.value * 1.25);
    }
    function zoomOut() {
      zoom.value = Math.max(MIN_ZOOM, zoom.value / 1.25);
    }
    return {
      render: () =>
        (() => {
          return (
            <>
              {" "}
              <div
                className={[
                  "relative flex h-full w-full items-center justify-center",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div
                  className={["relative h-24 w-full overflow-hidden"]
                    .filter(Boolean)
                    .join(" ")}
                  ref={__scope.ref(4288, (__el) =>
                    elementRef(__el, "clientWidth", (__value) => {
                      viewportWidth.value = __value;
                    }),
                  )}
                >
                  {" "}
                  {loading.value ? (
                    <>
                      {" "}
                      <div
                        className={[
                          "absolute inset-0 flex items-center justify-center",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <div
                          className={[
                            "size-1.5 animate-pulse rounded-full bg-gray-300 dark:bg-gray-600",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        ></div>{" "}
                      </div>{" "}
                    </>
                  ) : (
                    <>
                      {peaks.value.length === 0 ? (
                        <>
                          {" "}
                          <div
                            className={[
                              "absolute inset-0 flex items-center justify-center",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <svg
                              viewBox={"0 0 24 24"}
                              fill={"none"}
                              stroke={"currentColor"}
                              strokeWidth={"1.3"}
                              className={[
                                "size-16 text-gray-300 dark:text-gray-600",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <path
                                strokeLinecap={"round"}
                                d={"M4 12h2l2-6 3 14 2-10 2 6h5"}
                              ></path>{" "}
                            </svg>{" "}
                          </div>{" "}
                        </>
                      ) : (
                        <>
                          {" "}
                          <canvas
                            className="absolute inset-0 h-full w-full"
                            ref={__scope.ref(4289, (node: HTMLCanvasElement | null) => {
                              canvas.value = node;
                            })}
                          />
                          <div
                            className={[
                              "pointer-events-none absolute inset-y-0 w-px bg-gray-400 dark:bg-white/30",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            style={
                              {
                                left: textValue(playheadPx.value) + "px",
                              } as React.CSSProperties
                            }
                          ></div>{" "}
                        </>
                      )}
                    </>
                  )}{" "}
                </div>{" "}
                {!loading.value && peaks.value.length > 0 ? (
                  <>
                    {" "}
                    <div
                      className={[
                        "absolute top-0 right-0 flex items-center gap-1",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <button
                        aria-label={"Zoom out"}
                        className={[
                          "flex size-6 items-center justify-center rounded-full bg-black/5 text-gray-500 transition hover:bg-black/10 dark:bg-white/10 dark:text-gray-300 dark:hover:bg-white/20",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={eventHandler(zoomOut)}
                      >
                        {" "}
                        <svg
                          viewBox={"0 0 24 24"}
                          fill={"none"}
                          stroke={"currentColor"}
                          strokeWidth={"2"}
                          className={["size-3"].filter(Boolean).join(" ")}
                        >
                          {" "}
                          <path
                            strokeLinecap={"round"}
                            d={"M5 12h14"}
                          ></path>{" "}
                        </svg>{" "}
                      </button>{" "}
                      <button
                        aria-label={"Zoom in"}
                        className={[
                          "flex size-6 items-center justify-center rounded-full bg-black/5 text-gray-500 transition hover:bg-black/10 dark:bg-white/10 dark:text-gray-300 dark:hover:bg-white/20",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={eventHandler(zoomIn)}
                      >
                        {" "}
                        <svg
                          viewBox={"0 0 24 24"}
                          fill={"none"}
                          stroke={"currentColor"}
                          strokeWidth={"2"}
                          className={["size-3"].filter(Boolean).join(" ")}
                        >
                          {" "}
                          <path
                            strokeLinecap={"round"}
                            d={"M12 5v14M5 12h14"}
                          ></path>{" "}
                        </svg>{" "}
                      </button>{" "}
                    </div>{" "}
                  </>
                ) : null}{" "}
              </div>
            </>
          );
        })(),
      exposed: {},
    };
  });
}
