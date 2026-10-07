/* @refresh reset */
import React from "react";
import { prop, useComponent, type Snippet } from "$lib/reactivity";
import SettingsNav from "$lib/components/SettingsNav";

type Props = { children: Snippet };
export type SettingsLayoutHandle = {};
export default function SettingsLayout(
  __incoming: Props & {
    ref?: React.Ref<SettingsLayoutHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let children = prop<Snippet>(__props, "children", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          <div
            className={["flex min-h-0 flex-1 flex-col md:flex-row"]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <SettingsNav />{" "}
            <main
              className={["min-h-0 flex-1 overflow-y-auto"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                className={[
                  "mx-auto w-full max-w-xl px-6 pt-6 pb-24 md:pt-10 md:pb-10",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {children.value()}{" "}
              </div>{" "}
            </main>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
