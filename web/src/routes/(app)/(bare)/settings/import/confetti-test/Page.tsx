/* @refresh reset */
import React from "react";
import { state, useComponent, eventHandler } from "$lib/reactivity";
import Confetti from "$lib/components/Confetti";
export type ConfettiTestPageHandle = {};
export default function ConfettiTestPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<ConfettiTestPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let key = state(0);
    return {
      render: () => (
        <>
          {" "}
          <div
            className={[
              "flex h-full flex-col items-center justify-center gap-4",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <React.Fragment key={key.value}>
              {
                <>
                  {" "}
                  <Confetti />{" "}
                </>
              }
            </React.Fragment>{" "}
            <button
              className={[
                "rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={eventHandler(() => key.value++)}
            >
              {" Trigger confetti again "}
            </button>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
