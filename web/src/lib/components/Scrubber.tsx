/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  prop,
  useComponent,
  eventHandler,
  textValue,
} from "$lib/reactivity";
import type { ScrubberSegment } from "$lib/dateGroups";
import { isNativePlatform } from "$lib/platform";
import { scrubbingStore } from "$lib/scrubbing";

type Props = { scrollEl: HTMLElement | undefined; segments: ScrubberSegment[] };
export type ScrubberHandle = {};
export default function Scrubber(
  __incoming: Props & {
    ref?: React.Ref<ScrubberHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const nativePlatform = isNativePlatform();
    let scrollEl = prop<Props["scrollEl"]>(
        __props,
        "scrollEl",
        undefined,
        false,
      ),
      segments = prop<Props["segments"]>(__props, "segments", undefined, false);
    let trackEl = state<HTMLDivElement | undefined>();
    let trackHeight = state(0);
    let scrollTop = state(0);
    let scrollHeight = state(0);
    let clientHeight = state(0);
    let dragging = state(false);
    let hovering = state(false);
    let scrolling = state(false);
    let hoverY = state(0);
    let scrollingTimeout: ReturnType<typeof setTimeout> | null = null;
    let lastHapticSegmentKey: string | null = null;
    const totalCount = derived(() =>
      segments.value.reduce((sum, s) => sum + s.count, 0),
    );
    const positioned = derived(() => {
      let cumulative = 0;
      return segments.value.map((segment) => {
        const startFraction = totalCount.value
          ? cumulative / totalCount.value
          : 0;
        cumulative += segment.count;
        return { ...segment, startFraction };
      });
    });
    const canScroll = derived(
      () => scrollHeight.value > clientHeight.value + 1,
    );
    const scrollFraction = derived(() =>
      canScroll.value
        ? scrollTop.value / (scrollHeight.value - clientHeight.value)
        : 0,
    );
    function clamp01(n: number) {
      return Math.min(1, Math.max(0, n));
    }
    function segmentAtFraction(fraction: number) {
      let match = positioned.value[0];
      for (const segment of positioned.value) {
        if (segment.startFraction <= fraction) match = segment;
        else break;
      }
      return match;
    }
    const hoverSegment = derived(() =>
      segmentAtFraction(clamp01(hoverY.value / (trackHeight.value || 1))),
    );
    const scrollSegment = derived(() =>
      segmentAtFraction(clamp01(scrollFraction.value)),
    );
    const showLabels = derived(
      () => dragging.value || hovering.value || scrolling.value,
    );
    reactiveEffect(() => {
      if (!dragging.value && !hovering.value) {
        lastHapticSegmentKey = null;
        return;
      }
      const segment = hoverSegment.value;
      if (!segment) return;
      const key = `${segment.year}-${segment.month}`;
      if (key === lastHapticSegmentKey) return;
      const previousYear = lastHapticSegmentKey?.split("-")[0];
      if (lastHapticSegmentKey !== null) {
        navigator.vibrate?.(
          previousYear !== undefined && Number(previousYear) !== segment.year
            ? 5
            : 2,
        );
      }
      lastHapticSegmentKey = key;
    });
    const activeLabel = derived(() => {
      if (dragging.value || hovering.value) return hoverSegment.value?.label;
      if (scrolling.value) return scrollSegment.value?.label;
      return undefined;
    });
    const labelY = derived(() =>
      dragging.value || hovering.value
        ? hoverY.value
        : scrollFraction.value * Math.max(trackHeight.value - 24, 0) + 12,
    );
    function updateScrollFromClientY(clientY: number) {
      if (!trackEl.value || !scrollEl.value) return;
      const rect = trackEl.value.getBoundingClientRect();
      const fraction = clamp01((clientY - rect.top) / rect.height);
      scrollEl.value.scrollTop =
        fraction * (scrollEl.value.scrollHeight - scrollEl.value.clientHeight);
    }
    function setHoverY(clientY: number) {
      if (!trackEl.value) return;
      hoverY.value = clientY - trackEl.value.getBoundingClientRect().top;
    }
    function onPointerMove(event: PointerEvent) {
      setHoverY(event.clientY);
      updateScrollFromClientY(event.clientY);
    }
    function onPointerUp() {
      dragging.value = false;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    }
    function onPointerDown(event: PointerEvent) {
      dragging.value = true;
      setHoverY(event.clientY);
      updateScrollFromClientY(event.clientY);
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
    }
    function syncFromScrollEl() {
      if (!scrollEl.value) return;
      scrollTop.value = scrollEl.value.scrollTop;
      scrollHeight.value = scrollEl.value.scrollHeight;
      clientHeight.value = scrollEl.value.clientHeight;
    }
    function onScroll() {
      syncFromScrollEl();
      scrolling.value = true;
      if (scrollingTimeout) clearTimeout(scrollingTimeout);
      scrollingTimeout = setTimeout(() => (scrolling.value = false), 500);
    }
    let resizeSyncTimeout: ReturnType<typeof setTimeout> | null = null;
    function onResize() {
      if (resizeSyncTimeout) clearTimeout(resizeSyncTimeout);
      resizeSyncTimeout = setTimeout(syncFromScrollEl, 150);
    }
    reactiveEffect(() => {
      if (!scrollEl.value) return;
      syncFromScrollEl();
      const el = scrollEl.value;
      el.addEventListener("scroll", onScroll, { passive: true });
      const resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(el);
      return () => {
        el.removeEventListener("scroll", onScroll);
        resizeObserver.disconnect();
        if (scrollingTimeout) clearTimeout(scrollingTimeout);
        if (resizeSyncTimeout) clearTimeout(resizeSyncTimeout);
      };
    });
    reactiveEffect(() => {
      if (!trackEl.value) return;
      const el = trackEl.value;
      const resizeObserver = new ResizeObserver(
        () => (trackHeight.value = el.clientHeight),
      );
      resizeObserver.observe(el);
      trackHeight.value = el.clientHeight;
      return () => resizeObserver.disconnect();
    });
    reactiveEffect(() => {
      if (dragging.value || hovering.value || scrolling.value) {
        scrubbingStore.set(true);
        return;
      }
      const timeout = setTimeout(() => scrubbingStore.set(false), 100);
      return () => clearTimeout(timeout);
    });
    reactiveEffect(() => () => scrubbingStore.set(false));
    return {
      render: () => (
        <>
          {" "}
          {canScroll.value ? (
            <>
              {" "}
              <div
                role={"scrollbar"}
                aria-orientation={"vertical"}
                aria-controls={"scrubber-label"}
                aria-valuenow={Math.round(scrollFraction.value * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                tabIndex={0}
                className={[
                  "absolute top-0 right-0 bottom-[calc(5rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))] z-10 w-5 cursor-row-resize touch-none select-none md:bottom-0",
                ]
                  .filter(Boolean)
                  .join(" ")}
                ref={__scope.ref(7207, (__el) => {
                  trackEl.value = __el ?? undefined;
                })}
                onPointerDown={eventHandler(onPointerDown)}
                onPointerEnter={eventHandler(() => (hovering.value = true))}
                onPointerLeave={eventHandler(() => (hovering.value = false))}
                onPointerMove={eventHandler((event) =>
                  setHoverY(event.clientY),
                )}
              >
                {" "}
                {positioned.value.map((segment, __index) => (
                  <React.Fragment key={segment.year + "-" + segment.month}>
                    {
                      <>
                        {" "}
                        {segment.hasYearLabel ? (
                          <>
                            {" "}
                            <span
                              className={[
                                "pointer-events-none absolute right-2.5 font-mono text-[10px] text-gray-400 transition-opacity " +
                                  textValue(
                                    showLabels.value
                                      ? "opacity-100"
                                      : "opacity-0",
                                  ),
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              style={
                                {
                                  top:
                                    textValue(
                                      segment.startFraction * trackHeight.value,
                                    ) + "px",
                                } as React.CSSProperties
                              }
                            >
                              {" "}
                              {segment.year}{" "}
                            </span>{" "}
                          </>
                        ) : (
                          <>
                            {" "}
                            <span
                              className={[
                                "pointer-events-none absolute right-2.5 size-1 rounded-full bg-gray-300 transition-opacity dark:bg-gray-600 " +
                                  textValue(
                                    showLabels.value
                                      ? "opacity-100"
                                      : "opacity-0",
                                  ),
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              style={
                                {
                                  top:
                                    textValue(
                                      segment.startFraction * trackHeight.value,
                                    ) + "px",
                                } as React.CSSProperties
                              }
                            ></span>{" "}
                          </>
                        )}{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
                <div
                  className={[
                    "pointer-events-none absolute right-1 h-6 w-1 rounded-full bg-accent-500 transition-opacity " +
                      textValue(showLabels.value ? "opacity-100" : "opacity-0"),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={
                    {
                      top:
                        textValue(
                          scrollFraction.value *
                            Math.max(trackHeight.value - 24, 0),
                        ) + "px",
                    } as React.CSSProperties
                  }
                ></div>{" "}
                {activeLabel.value ? (
                  <>
                    {" "}
                    <div
                      id={"scrubber-label"}
                      className={[
                        "pointer-events-none absolute right-7 -translate-y-1/2 rounded-lg border border-gray-200/70 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-gray-900 shadow-sm dark:border-white/10 dark:text-gray-100\n\t\t\t\t\t" +
                          textValue(
                            nativePlatform
                              ? "bg-white dark:bg-black"
                              : "bg-white/70 backdrop-blur-lg dark:bg-black/60",
                          ),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={
                        {
                          top: textValue(labelY.value) + "px",
                        } as React.CSSProperties
                      }
                    >
                      {" "}
                      {activeLabel.value}{" "}
                    </div>{" "}
                  </>
                ) : null}{" "}
              </div>{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
