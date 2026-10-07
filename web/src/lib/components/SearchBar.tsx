/* @refresh reset */
import React from "react";
import {
  prop,
  useComponent,
  eventHandler,
  textValue,
  Input,
} from "$lib/reactivity";
import { recordingsStore } from "$lib/recordings";
import FilterPanel from "./FilterPanel";

type Props = { class?: string };
export type SearchBarHandle = {};
export default function SearchBar(
  __incoming: Props & {
    ref?: React.Ref<SearchBarHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let className = prop<Exclude<Props["class"], undefined>>(
      __props,
      "class",
      "",
      false,
    );
    return {
      render: () => (
        <>
          {" "}
          <div
            className={[
              "flex min-w-0 items-center gap-2 rounded-full py-1.5 pr-1.5 pl-3.5 transition focus-within:ring-2 focus-within:ring-accent-500 " +
                textValue(className.value),
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <svg
              viewBox={"0 0 24 24"}
              fill={"none"}
              stroke={"currentColor"}
              strokeWidth={"2"}
              className={["size-4 shrink-0 text-gray-400"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <circle cx={"11"} cy={"11"} r={"7"}></circle>{" "}
              <path strokeLinecap={"round"} d={"m20 20-3.5-3.5"}></path>{" "}
            </svg>{" "}
            <Input
              type={"search"}
              placeholder={"Search your recordings"}
              value={recordingsStore.search}
              className={[
                "min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400",
              ]
                .filter(Boolean)
                .join(" ")}
              onInput={eventHandler((e) =>
                recordingsStore.setSearch(e.currentTarget.value),
              )}
              onKeyDown={eventHandler((e) => {
                if (e.key !== "Escape") return;
                // type="search" natively clears the value on Escape in some
                // browsers; this should just stop focusing/typing, not also wipe
                // out whatever was already typed.
                e.preventDefault();
                e.currentTarget.blur();
              })}
            />{" "}
            <FilterPanel />{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
