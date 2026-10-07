/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  tick,
  prop,
  useComponent,
  type Snippet,
  textValue,
} from "$lib/reactivity";
import type { TimelineRow } from "$lib/dateGroups";
interface Props {
  timeline: TimelineRow[];
  scrollEl: HTMLElement | undefined;
  recordingRow: Snippet<
    [
      Extract<
        TimelineRow,
        {
          kind: "recording";
        }
      >,
    ]
  >;
  separatorRow: Snippet<
    [
      Extract<
        TimelineRow,
        {
          kind: "month" | "day";
        }
      >,
    ]
  >;
}
export type VirtualTimelineHandle = {
  scrollToRecording: (...args: any[]) => any;
};
export default function VirtualTimeline(
  __incoming: Props & {
    ref?: React.Ref<VirtualTimelineHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let timeline = prop<Props["timeline"]>(
        __props,
        "timeline",
        undefined,
        false,
      ),
      scrollEl = prop<Props["scrollEl"]>(__props, "scrollEl", undefined, false),
      recordingRow = prop<Props["recordingRow"]>(
        __props,
        "recordingRow",
        undefined,
        false,
      ),
      separatorRow = prop<Props["separatorRow"]>(
        __props,
        "separatorRow",
        undefined,
        false,
      );
    const RECORDING_HEIGHT = 90;
    const MONTH_HEIGHT = 64;
    const DAY_HEIGHT = 48;
    const OVERSCAN_PX = 800;
    function heightOf(row: TimelineRow) {
      if (row.kind === "recording") return RECORDING_HEIGHT;
      return row.kind === "month" ? MONTH_HEIGHT : DAY_HEIGHT;
    }
    let scrollTop = state(0);
    let clientHeight = state(0);
    reactiveEffect(() => {
      if (!scrollEl.value) return;
      const el = scrollEl.value;
      function sync() {
        scrollTop.value = el.scrollTop;
        clientHeight.value = el.clientHeight;
      }
      sync();
      el.addEventListener("scroll", sync, { passive: true });
      const resizeObserver = new ResizeObserver(sync);
      resizeObserver.observe(el);
      return () => {
        el.removeEventListener("scroll", sync);
        resizeObserver.disconnect();
      };
    });
    let offsets = derived(() => {
      let acc = 0;
      const result: number[] = [0];
      for (const row of timeline.value) {
        acc += heightOf(row);
        result.push(acc);
      }
      return result;
    });
    let totalHeight = derived(() => offsets.value.at(-1) ?? 0);
    let range = derived(() => {
      const top = Math.max(0, scrollTop.value - OVERSCAN_PX);
      const bottom = scrollTop.value + clientHeight.value + OVERSCAN_PX;
      let start = 0;
      while (start < timeline.value.length && offsets.value[start + 1] < top)
        start++;
      let end = start;
      while (end < timeline.value.length && offsets.value[end] < bottom) end++;
      return { start, end };
    });
    let topSpacer = derived(() => offsets.value[range.value.start] ?? 0);
    let bottomSpacer = derived(() =>
      Math.max(
        0,
        totalHeight.value -
          (offsets.value[range.value.end] ?? totalHeight.value),
      ),
    );
    let scrollRequestId = 0;
    async function scrollToRecording(id: string) {
      if (!scrollEl.value) return;
      const index = timeline.value.findIndex(
        (row) => row.kind === "recording" && row.recording.id === id,
      );
      if (index === -1) return;
      const requestId = ++scrollRequestId;
      const rowTop = offsets.value[index];
      const rowHeight = heightOf(timeline.value[index]);
      const estimatedTop = Math.max(
        0,
        rowTop - clientHeight.value / 2 + rowHeight / 2,
      );
      scrollEl.value.scrollTop = estimatedTop;
      scrollTop.value = estimatedTop;
      await tick();
      if (requestId !== scrollRequestId) return;
      scrollEl.value
        .querySelector<HTMLElement>(`[data-recording-id="${CSS.escape(id)}"]`)
        ?.scrollIntoView({
          block: "center",
          behavior: "auto",
        });
    }
    return {
      render: () => (
        <>
          {" "}
          <div
            style={
              {
                height: textValue(topSpacer.value) + "px",
              } as React.CSSProperties
            }
          ></div>{" "}
          {timeline.value
            .slice(range.value.start, range.value.end)
            .map((row, __index) => (
              <React.Fragment key={row.key}>
                {
                  <>
                    {" "}
                    <div className={["pb-3"].filter(Boolean).join(" ")}>
                      {" "}
                      {row.kind === "recording" ? (
                        <> {recordingRow.value(row)} </>
                      ) : (
                        <> {separatorRow.value(row)} </>
                      )}{" "}
                    </div>{" "}
                  </>
                }
              </React.Fragment>
            ))}{" "}
          <div
            style={
              {
                height: textValue(bottomSpacer.value) + "px",
              } as React.CSSProperties
            }
          ></div>
        </>
      ),
      exposed: { scrollToRecording },
    };
  });
}
