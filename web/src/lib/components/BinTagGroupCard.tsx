/* @refresh reset */
import React from "react";
import {
  onDestroy,
  prop,
  useComponent,
  eventHandler,
  textValue,
} from "$lib/reactivity";
import type { TrashedTagGroup } from "$lib/tagPath";
import { tagsStore } from "$lib/tags";
import TagChip from "./TagChip";
interface Props {
  group: TrashedTagGroup;
  onrestore: () => void;
  ondelete: () => void;
  selectionActive: boolean;
  selected: boolean;
  onholdselect: () => void;
  onclickselect: (event: MouseEvent) => void;
}
export type BinTagGroupCardHandle = {};
export default function BinTagGroupCard(
  __incoming: Props & {
    ref?: React.Ref<BinTagGroupCardHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let group = prop<Props["group"]>(__props, "group", undefined, false),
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
              className={[
                textValue(selectionActive.value ? "pl-7" : "") +
                  " flex flex-wrap items-center gap-1.5",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <TagChip tag={group.value.root} interactive={false} />{" "}
              {group.value.descendants.map((descendant, __index) => (
                <React.Fragment key={descendant.id}>
                  {
                    <>
                      {" "}
                      <TagChip
                        tag={descendant}
                        interactive={false}
                        parentHue={group.value.root.hue}
                      />{" "}
                    </>
                  }
                </React.Fragment>
              ))}{" "}
            </div>{" "}
            <p
              className={[
                "mt-1 text-xs text-gray-400 " +
                  textValue(selectionActive.value ? "pl-7" : ""),
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              {tagsStore.daysLeft(group.value.root)}
              {" day"}
              {tagsStore.daysLeft(group.value.root) === 1 ? "" : "s"}
              {" left "}
            </p>{" "}
            <div
              className={["mt-3 flex gap-2"].filter(Boolean).join(" ")}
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
