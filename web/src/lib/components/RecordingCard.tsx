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
import { formatTimestamp } from "$lib/format";
import type { DisplayRecording } from "$lib/recordings";
import { rangeBetween, selectionStore } from "$lib/selection";
import { parentTag, visibleTags as computeVisibleTags } from "$lib/tagPath";
import { tagsStore } from "$lib/tags";
import { viewportStore } from "$lib/viewport";
import RecordingCardHeader from "./RecordingCardHeader";
import TagChip from "./TagChip";
import "./RecordingCard.css";

type Props = {
  recording: DisplayRecording;
  selected?: boolean;
  onselect: () => void;
  orderedIds?: string[];
  cursor?: boolean;
};
export type RecordingCardHandle = {};
export default function RecordingCard(
  __incoming: Props & {
    ref?: React.Ref<RecordingCardHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let recording = prop<Props["recording"]>(
        __props,
        "recording",
        undefined,
        false,
      ),
      selected = prop<Exclude<Props["selected"], undefined>>(
        __props,
        "selected",
        false,
        false,
      ),
      onselect = prop<Props["onselect"]>(__props, "onselect", undefined, false),
      // The current visible list's id order, for shift+click range-select and
      // its hover preview. Only the page knows this (it owns the filtered/
      // sorted list), so it's threaded down rather than computed in here.
      orderedIds = prop<Exclude<Props["orderedIds"], undefined>>(
        __props,
        "orderedIds",
        [],
        false,
      ),
      // vimNav.ts's j/k cursor: a distinct, lighter outline from
      // `selected` (which means "this one's actually open in the detail
      // panel"), since the cursor can sit on a card without opening it.
      cursor = prop<Exclude<Props["cursor"], undefined>>(
        __props,
        "cursor",
        false,
        false,
      );
    let visibleTags = derived(() =>
      computeVisibleTags(recording.value.tagIds, tagsStore.list),
    );
    const HOLD_MS = 550;
    const MOVE_CANCEL_PX = 10;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let held = false;
    let armCancelled = false;
    let cancelArm: (() => void) | null = null;
    function onPointerDown(event: PointerEvent) {
      cancelHold();
      // Desktop never gets the hold-to-select gesture at all, mouse users
      // select via plain click and shift/ctrl+click only (see handleClick
      // below).
      if (viewportStore.isDesktop) return;
      // Already selecting: further selection is deliberately plain-tap-only
      // now (see the findings above), nothing left to arm on a hold here.
      if (selectionStore.active) return;
      held = false;
      armCancelled = false;
      const startX = event.clientX;
      const startY = event.clientY;
      function onEarlyMove(moveEvent: PointerEvent) {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        const dist = Math.hypot(dx, dy);
        if (dist <= MOVE_CANCEL_PX) return;
        // This was an ordinary scroll, not a hold: nothing to do here,
        // touch-action:pan-y already let native scrolling start running in
        // parallel the instant the OS itself recognized the pan, with full
        // native momentum. Just stop listening.
        armCancelled = true;
        cleanupArm();
      }
      function onEarlyRelease() {
        armCancelled = true;
        cleanupArm();
      }
      function cleanupArm() {
        cancelArm = null;
        if (holdTimer) clearTimeout(holdTimer);
        holdTimer = null;
        window.removeEventListener("pointermove", onEarlyMove);
        window.removeEventListener("pointerup", onEarlyRelease);
        window.removeEventListener("pointercancel", onEarlyRelease);
      }
      cancelArm = cleanupArm;
      window.addEventListener("pointermove", onEarlyMove, { passive: true });
      window.addEventListener("pointerup", onEarlyRelease);
      window.addEventListener("pointercancel", onEarlyRelease);
      holdTimer = setTimeout(() => {
        holdTimer = null;
        cleanupArm();
        if (armCancelled) return;
        held = true;
        navigator.vibrate?.(2);
        selectionStore.enter(recording.value.id);
      }, HOLD_MS);
    }
    function cancelHold() {
      cancelArm?.();
      if (holdTimer) clearTimeout(holdTimer);
      holdTimer = null;
    }
    onDestroy(cancelHold);
    function handleClick(event: MouseEvent) {
      if (held) {
        held = false;
        return;
      }
      if (selectionStore.active && event.shiftKey && selectionStore.anchorId) {
        navigator.vibrate?.(2);
        selectionStore.selectRange(
          rangeBetween(
            orderedIds.value,
            selectionStore.anchorId,
            recording.value.id,
          ),
        );
        return;
      }
      if (selectionStore.active) {
        // held stays false here, meaning the arm timer never fired (this
        // was a plain quick tap, not a press-and-pause-to-drag), so nothing
        // pre-added this card yet, a plain toggle is exactly right.
        navigator.vibrate?.(2);
        selectionStore.toggle(recording.value.id);
        return;
      }
      // Ctrl/Cmd+click is the desktop mouse shortcut for toggling a card into
      // selection instantly, same idea as a file manager, without waiting out
      // the hold (which still works with a mouse too, held-mousedown, but
      // feels sluggish compared to touch where it's the natural gesture).
      if (event.ctrlKey || event.metaKey) {
        navigator.vibrate?.(2);
        selectionStore.toggle(recording.value.id);
        return;
      }
      onselect.value();
    }
    let multiSelected = derived(() =>
      selectionStore.isSelected(recording.value.id),
    );
    let previewed = derived(
      () =>
        selectionStore.active &&
        selectionStore.shiftHeld &&
        selectionStore.anchorId !== null &&
        !multiSelected.value &&
        rangeBetween(
          orderedIds.value,
          selectionStore.anchorId,
          selectionStore.hoveredId ?? "",
        ).includes(recording.value.id),
    );
    return {
      render: () => (
        <>
          {" "}
          <button
            data-recording-id={recording.value.id}
            className={[
              "press-soft card relative w-full p-4 text-left transition\n\t\t" +
                textValue(viewportStore.isDesktop ? "" : "touch-pan-y") +
                "\n\t\t" +
                textValue(
                  selected.value || multiSelected.value
                    ? "border-accent-400 bg-accent-50 dark:bg-accent-500/10"
                    : previewed.value
                      ? "border-accent-200 bg-accent-50/50 dark:border-accent-500/20 dark:bg-accent-500/5"
                      : "hover:bg-gray-50 dark:hover:bg-white/5",
                ) +
                "\n\t\t" +
                textValue(
                  recording.value.syncStatus === "uploading"
                    ? "syncing-ring"
                    : "",
                ),
              "rc-1yr2ja6",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={eventHandler(handleClick)}
            onPointerDown={eventHandler(onPointerDown)}
            onPointerUp={eventHandler(cancelHold)}
            onPointerEnter={eventHandler(() =>
              selectionStore.setHovered(recording.value.id),
            )}
            onPointerLeave={eventHandler(() => {
              cancelHold();
              if (selectionStore.hoveredId === recording.value.id)
                selectionStore.setHovered(null);
            })}
            onPointerCancel={eventHandler(cancelHold)}
          >
            {" "}
            {cursor.value && !selected.value ? (
              <>
                {" "}
                {/*  The vim nav cursor (vimNav.ts): a short gutter-marker pill
                                 instead of a ring around the whole card, which fought with the
                                 card's own border and read as heavy-handed. A full-height bar with
                                 rounded corners doesn't work either, a corner radius this size
                                 can't render on something this narrow, so it comes out as a tight
                                 cap that pokes out past the card's own much wider corner curve;
                                 inset and vertically centered sidesteps that entirely. Green, not
                                 the app's accent color, since green is already "vim mode"
                                 everywhere else in this feature (the Sidebar's NORMAL badge),
                                 keeping it visually distinct from the accent-colored "this one's
                                 actually open" fill above. Shows through multi-select mode too
                                 (checkbox-selected or not), the cursor is a separate concept from
                                 what's bulk-selected.  */}{" "}
                <span
                  className={[
                    "absolute top-1/2 left-1.5 h-8 w-1 -translate-y-1/2 rounded-full bg-green-500",
                    "rc-1yr2ja6",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                ></span>{" "}
              </>
            ) : null}{" "}
            {selectionStore.active ? (
              <>
                {" "}
                <span
                  className={[
                    "absolute top-4 left-4 flex size-5 items-center justify-center rounded-full border-2 transition-colors\n\t\t\t\t" +
                      textValue(
                        multiSelected.value
                          ? "border-accent-500 bg-accent-500 text-white"
                          : "border-gray-300 bg-white dark:border-gray-600 dark:bg-neutral-900",
                      ),
                    "rc-1yr2ja6",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {multiSelected.value ? (
                    <>
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"3"}
                        className={["size-3", "rc-1yr2ja6"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={"m5 13 4 4L19 7"}
                          className={["rc-1yr2ja6"].filter(Boolean).join(" ")}
                        ></path>{" "}
                      </svg>{" "}
                    </>
                  ) : null}{" "}
                </span>{" "}
              </>
            ) : null}{" "}
            <div
              className={[selectionStore.active ? "pl-8" : "", "rc-1yr2ja6"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <RecordingCardHeader recording={recording.value} />{" "}
              {recording.value.title ? (
                <>
                  {" "}
                  <p
                    className={["mt-1 text-xs text-gray-400", "rc-1yr2ja6"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {formatTimestamp(recording.value.createdAt)}
                  </p>{" "}
                </>
              ) : null}{" "}
              {visibleTags.value.length > 0 ? (
                <>
                  {" "}
                  <div
                    className={["mt-2 flex flex-wrap gap-1", "rc-1yr2ja6"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {visibleTags.value.map((tag, __index) => (
                      <React.Fragment key={tag.id}>
                        {
                          <>
                            {" "}
                            <TagChip
                              tag={tag}
                              interactive={false}
                              parentHue={
                                parentTag(tag, tagsStore.list)?.hue ?? null
                              }
                            />{" "}
                          </>
                        }
                      </React.Fragment>
                    ))}{" "}
                  </div>{" "}
                </>
              ) : null}{" "}
            </div>{" "}
          </button>{" "}
        </>
      ),
      exposed: {},
    };
  });
}
