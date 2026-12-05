/* @refresh reset */
import React from "react";
import {
  state,
  prop,
  useComponent,
  eventHandler,
  type Snippet,
} from "$lib/reactivity";
interface Props {
  label?: string;
  menu: Snippet<[() => void]>;
}
export type OverflowMenuHandle = {};
export default function OverflowMenu(
  __incoming: Props & {
    ref?: React.Ref<OverflowMenuHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let label = prop<Exclude<Props["label"], undefined>>(
        __props,
        "label",
        "More options",
        false,
      ),
      menu = prop<Props["menu"]>(__props, "menu", undefined, false);
    let open = state(false);
    function close() {
      open.value = false;
    }
    return {
      render: () => (
        <>
          {" "}
          <div className={["relative"].filter(Boolean).join(" ")}>
            {" "}
            <button
              type={"button"}
              aria-label={label.value}
              className={[
                "flex size-8 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/5 dark:hover:text-gray-300",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={eventHandler(() => (open.value = !open.value))}
            >
              {" "}
              <svg
                viewBox={"0 0 24 24"}
                fill={"currentColor"}
                className={["size-4.5"].filter(Boolean).join(" ")}
              >
                {" "}
                <circle cx={"12"} cy={"5"} r={"1.8"}></circle>{" "}
                <circle cx={"12"} cy={"12"} r={"1.8"}></circle>{" "}
                <circle cx={"12"} cy={"19"} r={"1.8"}></circle>{" "}
              </svg>{" "}
            </button>{" "}
            {open.value ? (
              <>
                {" "}
                <button
                  aria-label={"Close menu"}
                  className={["fixed inset-0 z-10 cursor-default"]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={eventHandler(close)}
                ></button>{" "}
                <div
                  className={[
                    "origin-top-right animate-pop-in card absolute top-full right-0 z-20 mt-1 w-48 overflow-hidden p-1.5",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {menu.value(close)}{" "}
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
