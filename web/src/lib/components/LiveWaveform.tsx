/* @refresh reset */
import React from "react";
import {
  state,
  reactiveEffect,
  tick,
  untrack,
  prop,
  useComponent,
  textValue,
} from "$lib/reactivity";
interface Props {
  // Desktop/browser recording: a raw MediaStream analysed client-side.
  stream?: MediaStream | null;
  // Native recording: the mic is owned by the native plugin, not the
  // page, so there's no MediaStream to analyse here. The parent polls
  // the plugin's amplitude instead and passes each sample through this.
  amplitude?: number;
}
export type LiveWaveformHandle = {};
export default function LiveWaveform(
  __incoming: Props & {
    ref?: React.Ref<LiveWaveformHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let stream = prop<Exclude<Props["stream"], undefined>>(
        __props,
        "stream",
        null,
        false,
      ),
      amplitude = prop<Exclude<Props["amplitude"], undefined>>(
        __props,
        "amplitude",
        0,
        false,
      );
    const BAR_COUNT = 60;
    let levels = state<number[]>(Array(BAR_COUNT).fill(0));
    reactiveEffect(() => {
      if (!stream.value) return;
      const audioCtx = new (
        window.AudioContext ??
        (
          window as unknown as {
            webkitAudioContext: typeof AudioContext;
          }
        ).webkitAudioContext
      )();
      // Safari (and Chrome without a recent user gesture) can create the
      // context suspended, which leaves the analyser reading silence and
      // the waveform flat for the whole take.
      if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => {});
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const source = audioCtx.createMediaStreamSource(stream.value);
      source.connect(analyser);
      let frame = requestAnimationFrame(function tick() {
        analyser.getByteTimeDomainData(dataArray);
        let peak = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const deviation = Math.abs(dataArray[i] - 128);
          if (deviation > peak) peak = deviation;
        }
        const level = Math.min(1, peak / 90);
        levels.value = [...levels.value.slice(1), level];
        frame = requestAnimationFrame(tick);
      });
      return () => {
        cancelAnimationFrame(frame);
        source.disconnect();
        if (audioCtx.state !== "closed") void audioCtx.close().catch(() => {});
      };
    });
    reactiveEffect(() => {
      if (stream.value) return;
      // amplitude is the only thing this effect should re-run for; reading
      // levels directly here (to build the next window) makes the effect
      // depend on its own write, re-triggering itself every time it runs
      // untrack() reads the current value without registering it as a
      // dependency, keeping amplitude as the sole trigger.
      levels.value = [...untrack(() => levels.value).slice(1), amplitude.value];
    });
    return {
      render: () => (
        <>
          {" "}
          <div
            className={["flex h-24 w-full items-center justify-center gap-0.5"]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {levels.value.map((level, i) => (
              <React.Fragment key={i}>
                {
                  <>
                    {" "}
                    <span
                      className={[
                        "max-w-1.5 min-w-px flex-1 rounded-full bg-accent-500 transition-[height] duration-75",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={
                        {
                          height: textValue(Math.max(6, level * 100)) + "%",
                        } as React.CSSProperties
                      }
                    ></span>{" "}
                  </>
                }
              </React.Fragment>
            ))}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
