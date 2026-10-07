/* @refresh reset */
import React from "react";
import { onMount, useComponent, eventHandler } from "$lib/reactivity";
import { goto } from "$lib/router";
import { applyAccentHue, cacheAccentHue } from "$lib/accent";
import LogoWordmark from "$lib/components/LogoWordmark";
import { onboarding } from "$lib/onboarding";
import { isNativePlatform } from "$lib/platform";
import { systemAccentStore } from "$lib/systemAccent";
export type OfflineSetupPageHandle = {};
export default function OfflineSetupPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<OfflineSetupPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    function connectInstead() {
      onboarding.reset();
      goto("/setup");
    }
    onMount(() => {
      if (isNativePlatform()) {
        void systemAccentStore.init().then(() => {
          if (!systemAccentStore.enabled || !systemAccentStore.available)
            return;
          const hue = systemAccentStore.effectiveHue(0);
          applyAccentHue(hue);
          cacheAccentHue(hue);
        });
      }
    });
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"Offline mode"}</title>{" "}
          </>{" "}
          <section
            className={[
              "flex min-h-dvh items-center justify-center bg-white px-4 dark:bg-black",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <div
              className={["card w-full max-w-sm p-8 text-center"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                className={["mb-4 flex flex-col items-center gap-2"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <LogoWordmark
                  size={"size-12"}
                  textSize={"text-2xl"}
                  colored={true}
                />{" "}
                <h1
                  className={[
                    "text-lg font-semibold text-gray-900 dark:text-gray-100",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Offline mode isn't ready yet"}
                </h1>{" "}
              </div>{" "}
              <p
                className={["mb-6 text-sm text-gray-500 dark:text-gray-400"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {
                  " Fully offline recording (on-device storage, no server, no account, ever) is planned but not built yet. Right now recoral needs a server to record to. "
                }
              </p>{" "}
              <button
                className={[
                  "w-full rounded-full bg-accent-500 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-600",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={eventHandler(connectInstead)}
              >
                {" Connect to a server instead "}
              </button>{" "}
            </div>{" "}
          </section>
        </>
      ),
      exposed: {},
    };
  });
}
