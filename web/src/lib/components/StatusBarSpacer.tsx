/* @refresh reset */
import React from "react";
import { useComponent } from "$lib/reactivity";
import { isNativePlatform } from "$lib/platform";
export type StatusBarSpacerHandle = {};
export default function StatusBarSpacer(
  __incoming: Record<string, never> & {
    ref?: React.Ref<StatusBarSpacerHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    return {
      render: () => (
        <>
          {" "}
          {isNativePlatform() ? (
            <>
              {" "}
              <div
                aria-hidden={"true"}
                className={[
                  "bg-white pt-[var(--safe-area-inset-top,env(safe-area-inset-top))] dark:bg-black",
                ]
                  .filter(Boolean)
                  .join(" ")}
              ></div>{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
