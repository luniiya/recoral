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
import type { Tag } from "@recoral/shared";
import { chipDot } from "$lib/tagColor";
import { tagLeafLabel } from "$lib/tagPath";
import "./TagChip.css";
interface Props {
  tag: Tag;
  // Hue of the nearest parent tag, if this is a subtag. Renders the dot
  // as a hard-cut diagonal split (parent | own hue) and the border as a
  // left-to-right gradient between the two, instead of solid.
  parentHue?: number | null;
  label?: string;
  selected?: boolean;
  interactive?: boolean;
  // 'trash' for destructive removal (deleting the tag itself), 'cross'
  // for a lighter-weight action (detaching a tag from a recording).
  deleteIcon?: "trash" | "cross";
  onclick?: () => void;
  ondelete?: () => void;
  // Alternative to the hover-only corner delete icon (no hover on touch):
  // holding the chip down for HOLD_MS calls this instead of onclick, so a
  // mistimed tap can't remove something a real press-and-hold would.
  onholddelete?: () => void;
}
export type TagChipHandle = {};
export default function TagChip(
  __incoming: Props & {
    ref?: React.Ref<TagChipHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let tag = prop<Props["tag"]>(__props, "tag", undefined, false),
      parentHue = prop<Exclude<Props["parentHue"], undefined>>(
        __props,
        "parentHue",
        null,
        false,
      ),
      label = prop<Props["label"]>(__props, "label", undefined, false),
      selected = prop<Exclude<Props["selected"], undefined>>(
        __props,
        "selected",
        false,
        false,
      ),
      interactive = prop<Exclude<Props["interactive"], undefined>>(
        __props,
        "interactive",
        true,
        false,
      ),
      deleteIcon = prop<Exclude<Props["deleteIcon"], undefined>>(
        __props,
        "deleteIcon",
        "trash",
        false,
      ),
      onclick = prop<Props["onclick"]>(__props, "onclick", undefined, false),
      ondelete = prop<Props["ondelete"]>(__props, "ondelete", undefined, false),
      onholddelete = prop<Props["onholddelete"]>(
        __props,
        "onholddelete",
        undefined,
        false,
      );
    const HOLD_MS = 550;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let held = false;
    function onPointerDown() {
      if (!onholddelete.value) return;
      held = false;
      holdTimer = setTimeout(() => {
        held = true;
        holdTimer = null;
        navigator.vibrate?.(2);
        onholddelete.value?.();
      }, HOLD_MS);
    }
    function cancelHold() {
      if (holdTimer) clearTimeout(holdTimer);
      holdTimer = null;
    }
    onDestroy(cancelHold);
    function handleClick() {
      // The hold already fired ondelete's replacement above, a released tap
      // on top of that shouldn't also count as a normal click.
      if (held) {
        held = false;
        return;
      }
      onclick.value?.();
    }
    let displayLabel = derived(
      () => label.value ?? tagLeafLabel(tag.value.name),
    );
    let ringColor = derived(() =>
      parentHue.value !== null
        ? `linear-gradient(115deg, ${chipDot(parentHue.value)}, ${chipDot(tag.value.hue)})`
        : chipDot(tag.value.hue),
    );
    let dotBackground = derived(() =>
      parentHue.value !== null
        ? `linear-gradient(115deg, ${chipDot(parentHue.value)} 50%, ${chipDot(tag.value.hue)} 50%)`
        : chipDot(tag.value.hue),
    );
    let fill = derived(() =>
      selected.value
        ? `color-mix(in oklch, ${chipDot(tag.value.hue)} 18%, transparent)`
        : "transparent",
    );
    return {
      render: () =>
        (() => {
          const dot = () => (
            <>
              {" "}
              <span
                className={[
                  "relative inline-flex size-2.5 shrink-0 items-center justify-center",
                  "rc-1slvtld",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <span
                  className={[
                    "size-2.5 rounded-full transition-opacity " +
                      textValue(ondelete.value ? "group-hover:opacity-0" : ""),
                    "rc-1slvtld",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={
                    { background: dotBackground.value } as React.CSSProperties
                  }
                ></span>{" "}
                {ondelete.value ? (
                  <>
                    {" "}
                    <span
                      role={"button"}
                      tabIndex={0}
                      aria-label={
                        deleteIcon.value === "trash"
                          ? `Move ${displayLabel.value} to bin`
                          : `Remove ${displayLabel.value}`
                      }
                      className={[
                        "absolute inset-0 -m-1 flex items-center justify-center rounded-full text-gray-500 opacity-0 transition-opacity group-hover:opacity-100 hover:text-red-500 dark:text-gray-300",
                        "rc-1slvtld",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler((e) => {
                        e.stopPropagation();
                        ondelete.value?.();
                      })}
                      onKeyDown={eventHandler((e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.stopPropagation();
                          ondelete.value?.();
                        }
                      })}
                    >
                      {" "}
                      {deleteIcon.value === "trash" ? (
                        <>
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            stroke={"currentColor"}
                            strokeWidth={"2"}
                            className={["size-3.5", "rc-1slvtld"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <path
                              strokeLinecap={"round"}
                              strokeLinejoin={"round"}
                              d={
                                "M4 7h16M9 7V4h6v3m-8 0 .8 12.4a2 2 0 0 0 2 1.6h4.4a2 2 0 0 0 2-1.6L18 7"
                              }
                              className={["rc-1slvtld"]
                                .filter(Boolean)
                                .join(" ")}
                            ></path>{" "}
                          </svg>{" "}
                        </>
                      ) : (
                        <>
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            stroke={"currentColor"}
                            strokeWidth={"2.5"}
                            className={["size-3", "rc-1slvtld"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <path
                              strokeLinecap={"round"}
                              d={"M5 5l14 14M19 5 5 19"}
                              className={["rc-1slvtld"]
                                .filter(Boolean)
                                .join(" ")}
                            ></path>{" "}
                          </svg>{" "}
                        </>
                      )}{" "}
                    </span>{" "}
                  </>
                ) : null}{" "}
              </span>{" "}
            </>
          );
          return (
            <>
              {" "}
              {interactive.value ? (
                <>
                  {" "}
                  <button
                    type={"button"}
                    className={[
                      "tag-chip group relative flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1.5 text-xs font-medium text-gray-700 transition dark:text-gray-200",
                      "rc-1slvtld",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={
                      {
                        "--chip-ring": ringColor.value,
                        "--chip-ring-width": selected.value ? "2px" : "1.5px",
                        backgroundColor: fill.value,
                      } as React.CSSProperties
                    }
                    onClick={eventHandler(handleClick)}
                    onPointerDown={eventHandler(onPointerDown)}
                    onPointerUp={eventHandler(cancelHold)}
                    onPointerLeave={eventHandler(cancelHold)}
                    onPointerCancel={eventHandler(cancelHold)}
                  >
                    {" "}
                    {dot()} {displayLabel.value}{" "}
                  </button>{" "}
                </>
              ) : (
                <>
                  {" "}
                  <span
                    className={[
                      "tag-chip relative flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1.5 text-xs font-medium text-gray-700 dark:text-gray-200",
                      "rc-1slvtld",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={
                      { "--chip-ring": ringColor.value } as React.CSSProperties
                    }
                  >
                    {" "}
                    {dot()} {displayLabel.value}{" "}
                  </span>{" "}
                </>
              )}{" "}
            </>
          );
        })(),
      exposed: {},
    };
  });
}
