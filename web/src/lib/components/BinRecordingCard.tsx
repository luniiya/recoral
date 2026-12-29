/* @refresh reset */
import React from "react";
import {
  onDestroy,
  derived,
  prop,
  useComponent,
  eventHandler,
  textValue,
} from "$lib/reactivity";
import type { DisplayRecording } from "$lib/recordings";
import { recordingDisplayTitle } from "$lib/format";
import { recordingsStore } from "$lib/recordings";
import AudioPlayer from "./AudioPlayer";
import RecordingCardHeader from "./RecordingCardHeader";
interface Props {
  recording: DisplayRecording;
  onrestore: () => void;
  ondelete: () => void;
  selectionActive: boolean;
  selected: boolean;
  onholdselect: () => void;
  onclickselect: (event: MouseEvent) => void;
}
export type BinRecordingCardHandle = {};
export default function BinRecordingCard(
  __incoming: Props & {
    ref?: React.Ref<BinRecordingCardHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let recording = prop<Props["recording"]>(
        __props,
        "recording",
        undefined,
        false,
      ),
      onrestore = prop<Props["onrestore"]>(
        __props,
        "onrestore",
        undefined,
        false,
      ),
      ondelete = prop<Props["ondelete"]>(__props, "ondelete", undefined, false),
      selectionActive = prop<Props["selectionActive"]>(
        __props,
        "selectionActive",
        undefined,
        false,
      ),
      selected = prop<Props["selected"]>(__props, "selected", undefined, false),
      onholdselect = prop<Props["onholdselect"]>(
        __props,
        "onholdselect",
        undefined,
        false,
      ),
      onclickselect = prop<Props["onclickselect"]>(
        __props,
        "onclickselect",
        undefined,
        false,
      );
    let daysLeft = derived(() => recordingsStore.daysLeft(recording.value));
    const HOLD_MS = 550;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let held = false;
    function onPointerDown() {
      held = false;
      holdTimer = setTimeout(() => {
        held = true;
        holdTimer = null;
        navigator.vibrate?.(2);
        onholdselect.value();
      }, HOLD_MS);
    }
    function cancelHold() {
      if (holdTimer) clearTimeout(holdTimer);
      holdTimer = null;
    }
    onDestroy(cancelHold);
    function handleClick(event: MouseEvent) {
      if (held) {
        held = false;
        return;
      }
      if (selectionActive.value) onclickselect.value(event);
    }
    function stop(event: Event) {
      event.stopPropagation();
    }
    return {
      render: () => (
        <>
          {" "}
          <div
            role={selectionActive.value ? "button" : undefined}
            tabIndex={selectionActive.value ? 0 : undefined}
            className={[
              "relative -m-1 rounded-lg p-1 " +
                textValue(selectionActive.value ? "cursor-pointer" : ""),
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={eventHandler(handleClick)}
            onPointerDown={eventHandler(onPointerDown)}
            onPointerUp={eventHandler(cancelHold)}
            onPointerLeave={eventHandler(cancelHold)}
            onPointerCancel={eventHandler(cancelHold)}
          >
            {" "}
            {selectionActive.value ? (
              <>
                {" "}
                <span
                  className={[
                    "absolute top-1 left-1 flex size-5 items-center justify-center rounded-full border-2 transition-colors\n\t\t\t\t" +
                      textValue(
                        selected.value
                          ? "border-accent-500 bg-accent-500 text-white"
                          : "border-gray-300 bg-white dark:border-gray-600 dark:bg-neutral-900",
                      ),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {selected.value ? (
                    <>
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"3"}
                        className={["size-3"].filter(Boolean).join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={"m5 13 4 4L19 7"}
                        ></path>{" "}
                      </svg>{" "}
                    </>
                  ) : null}{" "}
                </span>{" "}
              </>
            ) : null}{" "}
            <div
              className={[selectionActive.value ? "pl-7" : ""]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <RecordingCardHeader
                recording={recording.value}
                backupIconAfterTitle={true}
                rightSlot={() => (
                  <>
                    {" "}
                    <span
                      className={["shrink-0 text-xs text-gray-400"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {daysLeft.value}
                      {" day"}
                      {daysLeft.value === 1 ? "" : "s"}
                      {" left"}
                    </span>{" "}
                  </>
                )}
              />{" "}
            </div>{" "}
            <div
              className={["mt-3 mb-3"].filter(Boolean).join(" ")}
              onClick={eventHandler(stop)}
              onPointerDown={eventHandler(stop)}
            >
              {" "}
              <AudioPlayer
                src={recordingsStore.audioUrl(recording.value.id)}
                title={recordingDisplayTitle(recording.value)}
                fallbackDuration={recording.value.durationSeconds}
                showTotalTime={true}
                hideVolumeControl={true}
              />{" "}
            </div>{" "}
            <div
              className={["flex gap-2"].filter(Boolean).join(" ")}
              onClick={eventHandler(stop)}
              onPointerDown={eventHandler(stop)}
            >
              {" "}
              <button
                className={[
                  "flex-1 rounded-full bg-accent-500 py-1.5 text-xs font-semibold text-white transition hover:bg-accent-600",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={eventHandler(onrestore.value)}
              >
                {" Restore "}
              </button>{" "}
              <button
                className={[
                  "flex-1 rounded-full py-1.5 text-xs font-semibold text-red-600 ring-1 ring-red-200 transition hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950/40",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={eventHandler(ondelete.value)}
              >
                {" Delete forever "}
              </button>{" "}
            </div>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
