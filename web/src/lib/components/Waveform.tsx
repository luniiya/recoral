/* @refresh reset */
import React from "react";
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
    let peaks = state<number[]>([]);
    let loading = state(true);
    let viewportWidth = state(0);
    let zoom = state(1.6);
    async function loadWaveform(url: string) {
      loading.value = true;
      peaks.value = [];
      try {
        const res = await fetch(url, { credentials: "include" });
        const arrayBuffer = await res.arrayBuffer();
        const AudioContextCtor =
          window.AudioContext ??
          (
            window as unknown as {
              webkitAudioContext: typeof AudioContext;
            }
          ).webkitAudioContext;
        const audioCtx = new AudioContextCtor();
        const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
        const channelData = audioBuffer.getChannelData(0);
        const samplesPerBar = Math.max(
          1,
          Math.floor(BAR_DURATION * audioBuffer.sampleRate),
        );
        const barCount = Math.max(
          1,
          Math.ceil(channelData.length / samplesPerBar),
        );
        const raw: number[] = [];
        for (let i = 0; i < barCount; i++) {
          const start = i * samplesPerBar;
          let peak = 0;
          for (
            let j = start;
            j < start + samplesPerBar && j < channelData.length;
            j++
          ) {
            const abs = Math.abs(channelData[j]);
            if (abs > peak) peak = abs;
          }
          raw.push(peak);
        }
        const max = Math.max(...raw, 0.0001);
        peaks.value = raw.map((p) => p / max);
        await audioCtx.close();
      } catch {
        peaks.value = [];
      } finally {
        loading.value = false;
      }
    }
    reactiveEffect(() => {
      loadWaveform(src.value);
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
    function zoomIn() {
      zoom.value = Math.min(MAX_ZOOM, zoom.value * 1.25);
    }
    function zoomOut() {
      zoom.value = Math.max(MIN_ZOOM, zoom.value / 1.25);
    }
    return {
      render: () =>
        (() => {
          const barsRow = (colorClass: string) => (
            <>
              {" "}
              <div
                className={["flex h-full items-center"]
                  .filter(Boolean)
                  .join(" ")}
                style={
                  {
                    gap: textValue(gap.value) + "px",
                    transform:
                      "translateX(" + textValue(offsetPx.value) + "px)",
                  } as React.CSSProperties
                }
              >
                {" "}
                {peaks.value.map((amplitude, i) => (
                  <React.Fragment key={i}>
                    {
                      <>
                        {" "}
                        <span
                          className={[
                            "shrink-0 rounded-full " + textValue(colorClass),
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          style={
                            {
                              width: textValue(barWidth.value) + "px",
                              height:
                                textValue(Math.max(4, amplitude * 100)) + "%",
                            } as React.CSSProperties
                          }
                        ></span>{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
              </div>{" "}
            </>
          );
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
                          {/*  Everything behind the playhead is masked to a fixed-width accent
                                             overlay instead of coloring bars by data index, so the played/
                                             unplayed boundary always lines up exactly with the playhead, even
                                             mid-transition.  */}{" "}
                          <div
                            className={["absolute inset-0 top-0"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            {barsRow("bg-gray-300 dark:bg-gray-600")}{" "}
                          </div>{" "}
                          <div
                            className={[
                              "absolute inset-y-0 left-0 overflow-hidden",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            style={
                              {
                                width: textValue(playheadPx.value) + "px",
                              } as React.CSSProperties
                            }
                          >
                            {" "}
                            {barsRow("bg-accent-500")}{" "}
                          </div>{" "}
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
