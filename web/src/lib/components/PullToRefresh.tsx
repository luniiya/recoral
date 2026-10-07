/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  prop,
  useComponent,
  textValue,
} from "$lib/reactivity";
import { selectionStore } from "$lib/selection";
import "./PullToRefresh.css";

type Props = {
  scrollEl: HTMLElement | undefined;
  onrefresh: () => Promise<void>;
};
export type PullToRefreshHandle = {};
export default function PullToRefresh(
  __incoming: Props & {
    ref?: React.Ref<PullToRefreshHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let scrollEl = prop<Props["scrollEl"]>(
        __props,
        "scrollEl",
        undefined,
        false,
      ),
      onrefresh = prop<Props["onrefresh"]>(
        __props,
        "onrefresh",
        undefined,
        false,
      );
    const THRESHOLD = 64;
    const MAX_PULL = 90;
    let pulling = state(false);
    let refreshing = state(false);
    let pullDistance = state(0);
    let startY = 0;
    let tracking = false;
    let hapticFired = false;
    function onTouchStart(event: TouchEvent) {
      // A card's own hold-to-select drag gesture (RecordingCard.tsx) needs
      // full control of touch movement once selection mode is active, this
      // would otherwise race it and win, since it's listening for the same
      // physical gesture independently on the scroll container.
      if (
        !scrollEl.value ||
        scrollEl.value.scrollTop > 0 ||
        refreshing.value ||
        selectionStore.active
      )
        return;
      tracking = true;
      hapticFired = false;
      startY = event.touches[0].clientY;
    }
    function onTouchMove(event: TouchEvent) {
      if (selectionStore.active) {
        tracking = false;
        pulling.value = false;
        pullDistance.value = 0;
        return;
      }
      if (!tracking || !scrollEl.value) return;
      if (scrollEl.value.scrollTop > 0) {
        tracking = false;
        pulling.value = false;
        pullDistance.value = 0;
        return;
      }
      const delta = event.touches[0].clientY - startY;
      if (delta <= 0) {
        pulling.value = false;
        pullDistance.value = 0;
        return;
      }
      pulling.value = true;
      // Resisted drag (each pixel of finger movement adds less as you pull
      // further), the standard pull-to-refresh feel, not a 1:1 follow.
      pullDistance.value = Math.min(MAX_PULL, delta * 0.5);
      if (pullDistance.value >= THRESHOLD && !hapticFired) {
        hapticFired = true;
        navigator.vibrate?.(10);
      } else if (pullDistance.value < THRESHOLD) {
        hapticFired = false;
      }
      event.preventDefault();
    }
    async function onTouchEnd() {
      if (!tracking) return;
      tracking = false;
      if (pullDistance.value >= THRESHOLD && !refreshing.value) {
        refreshing.value = true;
        pullDistance.value = THRESHOLD;
        try {
          await onrefresh.value();
        } finally {
          refreshing.value = false;
          pulling.value = false;
          pullDistance.value = 0;
        }
      } else {
        pulling.value = false;
        pullDistance.value = 0;
      }
    }
    reactiveEffect(() => {
      if (!scrollEl.value) return;
      const el = scrollEl.value;
      el.addEventListener("touchstart", onTouchStart, { passive: true });
      el.addEventListener("touchmove", onTouchMove, { passive: false });
      el.addEventListener("touchend", onTouchEnd);
      return () => {
        el.removeEventListener("touchstart", onTouchStart);
        el.removeEventListener("touchmove", onTouchMove);
        el.removeEventListener("touchend", onTouchEnd);
      };
    });
    let progress = derived(() => Math.min(1, pullDistance.value / THRESHOLD));
    return {
      render: () => (
        <>
          {" "}
          {pulling.value || refreshing.value ? (
            <>
              {" "}
              <div
                className={[
                  "pointer-events-none absolute top-0 right-0 left-0 z-20 h-[3px] overflow-hidden",
                  "rc-uiw8h6",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {refreshing.value ? (
                  <>
                    {" "}
                    <div
                      className={[
                        "loading-bar absolute inset-y-0 w-2/5 rounded-full bg-accent-500",
                        "rc-uiw8h6",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    ></div>{" "}
                  </>
                ) : (
                  <>
                    {" "}
                    {/*  Grows from the center outward as you pull, not a fixed-origin
                                         fill, so it reads as "building up toward release" rather than a
                                         progress bar counting up from one edge. No transition on width
                                         itself while actively dragging (must track the finger exactly),
                                         only the opacity gets a tiny smoothing pass.  */}{" "}
                    <div
                      className={[
                        "absolute inset-y-0 left-1/2 rounded-full bg-accent-500 transition-opacity duration-100",
                        "rc-uiw8h6",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={
                        {
                          width: textValue(progress.value * 100) + "%",
                          transform: "translateX(-50%)",
                          opacity: Math.max(0.35, progress.value),
                        } as React.CSSProperties
                      }
                    ></div>{" "}
                  </>
                )}{" "}
              </div>{" "}
            </>
          ) : null}{" "}
        </>
      ),
      exposed: {},
    };
  });
}
