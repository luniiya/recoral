/* @refresh reset */
import React from "react";
import { morphFromOrigin } from "$lib/motion";
import { prop, useComponent, eventHandler, Input, state, reactiveEffect } from "$lib/reactivity";
import { voicePreference } from "$lib/voicePreference";
import VoiceGraph from "./VoiceGraph";
import { liveRecordingStore } from "$lib/liveRecording";
import LiveTranscript from "./LiveTranscript";
import Tabs from "./Tabs";
import LiveWaveform from "./LiveWaveform";
import StatusBarSpacer from "./StatusBarSpacer";
interface Props {
  stream: MediaStream | null;
  amplitude?: number;
  elapsedSeconds: number;
  saving: boolean;
  onStop: () => void;
}
export type LiveRecordingPanelHandle = {};
export default function LiveRecordingPanel(
  __incoming: Props & {
    ref?: React.Ref<LiveRecordingPanelHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let stream = prop<Props["stream"]>(__props, "stream", undefined, false),
      amplitude = prop<Exclude<Props["amplitude"], undefined>>(
        __props,
        "amplitude",
        0,
        false,
      ),
      elapsedSeconds = prop<Props["elapsedSeconds"]>(
        __props,
        "elapsedSeconds",
        undefined,
        false,
      ),
      saving = prop<Props["saving"]>(__props, "saving", undefined, false),
      onStop = prop<Props["onStop"]>(__props, "onStop", undefined, false);
    type LiveTab = "audio" | "transcription" | "voice";
    let liveTab = state<LiveTab>("audio");
    // Only compute what's on screen: Whisper runs while Transcription is
    // open (and catches up when opened), the voice analysis while Voice is.
    reactiveEffect(() => {
      const tab = liveTab.value;
      void liveRecordingStore.isRecording;
      liveRecordingStore.setTranscriptionActive(tab === "transcription");
      void liveRecordingStore.setLiveVoice(tab === "voice" && voicePreference.enabled);
    });
    reactiveEffect(() => () => {
      liveRecordingStore.setTranscriptionActive(false);
      void liveRecordingStore.setLiveVoice(false);
    });
    function formatDuration(totalSeconds: number) {
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = Math.floor(totalSeconds % 60);
      return `${minutes}:${seconds.toString().padStart(2, "0")}`;
    }
    return {
      render: () => (
        <>
          {" "}
          <div className={["flex h-full flex-col"].filter(Boolean).join(" ")}>
            {" "}
            <div className={["md:hidden"].filter(Boolean).join(" ")}>
              {" "}
              <StatusBarSpacer />{" "}
            </div>{" "}
            <div
              className={["flex flex-col gap-3 px-5 py-4"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <Input
                placeholder={"Untitled recording"}
                value={liveRecordingStore.title}
                aria-label={"Recording title"}
                disabled={saving.value}
                className={[
                  "min-w-0 truncate bg-transparent text-lg font-semibold text-gray-900 outline-none disabled:opacity-60 dark:text-gray-100",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onInput={eventHandler((e) =>
                  liveRecordingStore.setTitle(e.currentTarget.value),
                )}
              />{" "}
              <Input
                placeholder={"Add a description…"}
                value={liveRecordingStore.description}
                aria-label={"Recording description"}
                disabled={saving.value}
                className={[
                  "w-full bg-transparent text-sm text-gray-500 outline-none disabled:opacity-60 dark:text-gray-400",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onInput={eventHandler((e) =>
                  liveRecordingStore.setDescription(e.currentTarget.value),
                )}
              />{" "}
            </div>{" "}
            {!saving.value ? (
              <>
                {" "}
                <div
                  className={[
                    "flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <span
                    className={["size-2 animate-pulse rounded-full bg-red-500"]
                      .filter(Boolean)
                      .join(" ")}
                  ></span>{" "}
                  <span className={["tabular-nums"].filter(Boolean).join(" ")}>
                    {formatDuration(elapsedSeconds.value)}
                  </span>{" "}
                </div>{" "}
              </>
            ) : null}{" "}
            <div
              data-voice-card
              className={[
                "mx-5 my-4 flex min-h-0 flex-1 flex-col items-center gap-4 overflow-hidden rounded-2xl bg-accent-50 dark:bg-accent-500/10",
                !saving.value && (liveRecordingStore.liveStatus !== "off" || voicePreference.enabled)
                  ? "justify-between"
                  : "justify-center",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              {saving.value ? (
                <>
                  {" "}
                  <div
                    aria-label={"Saving"}
                    className={[
                      "size-8 animate-spin rounded-full border-2 border-accent-500 border-t-transparent",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  ></div>{" "}
                  <p
                    className={["text-sm text-gray-500 dark:text-gray-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Saving…"}
                  </p>{" "}
                </>
              ) : liveRecordingStore.liveStatus !== "off" || voicePreference.enabled ? (
                <>
                  {/* Same Audio / Transcription split as a saved recording's
                      detail panel (RecordingDetail), switcher at the bottom. */}
                  {liveTab.value === "audio" ? (
                    <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-4">
                      <LiveWaveform
                        stream={stream.value}
                        amplitude={amplitude.value}
                      />
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        {"Recording…"}
                      </p>
                    </div>
                  ) : liveTab.value === "voice" ? (
                    <div className="flex min-h-0 w-full flex-1 px-3 pt-4 md:px-5">
                      <VoiceGraph live={liveRecordingStore.liveVoice} />
                    </div>
                  ) : (
                    <div className="flex min-h-0 w-full flex-1 flex-col pt-5">
                      <LiveTranscript />
                    </div>
                  )}
                  <div className="shrink-0 pb-5">
                    <Tabs
                      tabs={[
                        { value: "audio", label: "Audio" },
                        ...(liveRecordingStore.liveStatus !== "off"
                          ? [{ value: "transcription", label: "Transcription" }]
                          : []),
                        ...(voicePreference.enabled ? [{ value: "voice", label: "Voice" }] : []),
                      ]}
                      active={liveTab.value}
                      onselect={(value) =>
                        (liveTab.value = value as LiveTab)
                      }
                    />
                  </div>
                </>
              ) : (
                <>
                  {" "}
                  <LiveWaveform
                    stream={stream.value}
                    amplitude={amplitude.value}
                  />{" "}
                  <p
                    className={["text-sm text-gray-500 dark:text-gray-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Recording…"}
                  </p>{" "}
                </>
              )}{" "}
            </div>{" "}
            {!saving.value ? (
              <>
                {" "}
                <div
                  className={[
                    "flex justify-center pb-[calc(2rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))] md:pb-8",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <button
                    ref={morphFromOrigin}
                    aria-label={"Stop recording"}
                    title={"Stop recording"}
                    className={[
                      "flex size-16 items-center justify-center rounded-full bg-red-500 text-white shadow-sm transition hover:bg-red-600",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(onStop.value)}
                  >
                    {" "}
                    <span
                      className={["size-5 rounded-sm bg-white"]
                        .filter(Boolean)
                        .join(" ")}
                    ></span>{" "}
                  </button>{" "}
                </div>{" "}
              </>
            ) : null}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
