/* @refresh reset */
import React from "react";
import {
  state,
  onMount,
  prop,
  useComponent,
  eventHandler,
  type Snippet,
  textValue,
} from "$lib/reactivity";
interface Props {
  // Applied to the actual scrolling element (accent-scrollbar, text sizing, etc).
  class?: string;
  // The fade has to match whatever surface it's sitting on top of (a
  // gradient to white/black looks like a visible box when the real
  // surface behind it is tinted, e.g. RecordingDetail's bg-accent-50 /
  // dark:bg-accent-500/10 content panel), so it's caller-supplied rather
  // than hardcoded, same Tailwind from-*/dark:from-* class shape either way.
  fadeFrom?: string;
  children: Snippet;
}
export type FadeScrollHandle = {};
export default function FadeScroll(
  __incoming: Props & {
    ref?: React.Ref<FadeScrollHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let scrollClass = prop<Exclude<Props["class"], undefined>>(
        __props,
        "class",
        "",
        false,
      ),
      fadeFrom = prop<Exclude<Props["fadeFrom"], undefined>>(
        __props,
        "fadeFrom",
        "from-white dark:from-black",
        false,
      ),
      children = prop<Props["children"]>(__props, "children", undefined, false);
    let scrollEl = state<HTMLElement>();
    let contentEl = state<HTMLElement>();
    let showTop = state(false);
    let showBottom = state(false);
    const EDGE_TOLERANCE_PX = 4;
    function update() {
      if (!scrollEl.value) return;
      showTop.value = scrollEl.value.scrollTop > EDGE_TOLERANCE_PX;
      showBottom.value =
        scrollEl.value.scrollTop + scrollEl.value.clientHeight <
        scrollEl.value.scrollHeight - EDGE_TOLERANCE_PX;
    }
    onMount(() => {
      update();
      // Content growing/shrinking (e.g. a transcript arriving after the panel
      // is already open) changes scrollHeight without firing a 'scroll' event
      // and without resizing scrollEl's own border box, so a ResizeObserver on
      // scrollEl alone would miss it; watching the inner content wrapper
      // (which does grow/shrink with its content) catches that case too.
      const ro = new ResizeObserver(update);
      if (scrollEl.value) ro.observe(scrollEl.value);
      if (contentEl.value) ro.observe(contentEl.value);
      return () => ro.disconnect();
    });
    return {
      render: () => (
        <>
          {" "}
          {/*  Generic "long content that scrolls inside a fixed-height pane" wrapper:
                     fades the top/bottom edge toward the surrounding background instead of
                     text just being abruptly clipped by the scroll container, only shown
                     on the edge that actually has more content past it (not a permanent
                     decoration). Background-color-matched to whatever surface this sits on
                     via the from-white/dark:from-black default, override with class if used
                     somewhere with a different surface color.  */}{" "}
          <div
            className={["relative flex min-h-0 flex-1 flex-col"]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {showTop.value ? (
              <>
                {" "}
                <div
                  className={[
                    "pointer-events-none absolute inset-x-0 top-0 z-10 h-6 bg-linear-to-b to-transparent " +
                      textValue(fadeFrom.value),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                ></div>{" "}
              </>
            ) : null}{" "}
            <div
              className={[
                "min-h-0 flex-1 overflow-y-auto " +
                  textValue(scrollClass.value),
              ]
                .filter(Boolean)
                .join(" ")}
              ref={__scope.ref(2555, (__el) => {
                scrollEl.value = __el ?? undefined;
              })}
              onScroll={eventHandler(update)}
            >
              {" "}
              <div
                ref={__scope.ref(2655, (__el) => {
                  contentEl.value = __el ?? undefined;
                })}
              >
                {" "}
                {children.value()}{" "}
              </div>{" "}
            </div>{" "}
            {showBottom.value ? (
              <>
                {" "}
                <div
                  className={[
                    "pointer-events-none absolute inset-x-0 bottom-0 z-10 h-6 bg-linear-to-t to-transparent " +
                      textValue(fadeFrom.value),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                ></div>{" "}
              </>
            ) : null}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
