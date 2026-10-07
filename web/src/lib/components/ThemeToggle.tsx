/* @refresh reset */
import React from "react";
import { useComponent, eventHandler } from "$lib/reactivity";
import { themeStore } from "$lib/theme";
export type ThemeToggleHandle = {};
export default function ThemeToggle(
  __incoming: Record<string, never> & {
    ref?: React.Ref<ThemeToggleHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const labels = {
      system: "System theme",
      light: "Light theme",
      dark: "Dark theme",
    } as const;
    return {
      render: () => (
        <>
          {" "}
          <button
            aria-label={`${labels[themeStore.preference]}, click to switch`}
            title={labels[themeStore.preference]}
            className={[
              "flex size-8 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={eventHandler(() => themeStore.cycle())}
          >
            {" "}
            {themeStore.preference === "system" ? (
              <>
                {" "}
                <svg
                  viewBox={"0 0 24 24"}
                  fill={"none"}
                  stroke={"currentColor"}
                  strokeWidth={"1.8"}
                  className={["size-4"].filter(Boolean).join(" ")}
                >
                  {" "}
                  <rect
                    x={"3"}
                    y={"4"}
                    width={"18"}
                    height={"13"}
                    rx={"2"}
                  ></rect>{" "}
                  <path
                    d={"M8 21h8M12 17v4"}
                    strokeLinecap={"round"}
                  ></path>{" "}
                </svg>{" "}
              </>
            ) : (
              <>
                {themeStore.preference === "light" ? (
                  <>
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"1.8"}
                      className={["size-4"].filter(Boolean).join(" ")}
                    >
                      {" "}
                      <circle cx={"12"} cy={"12"} r={"4"}></circle>{" "}
                      <path
                        strokeLinecap={"round"}
                        d={
                          "M12 3v1.5M12 19.5V21M4.6 4.6l1.1 1.1M18.3 18.3l1.1 1.1M3 12h1.5M19.5 12H21M4.6 19.4l1.1-1.1M18.3 5.7l1.1-1.1"
                        }
                      ></path>{" "}
                    </svg>{" "}
                  </>
                ) : (
                  <>
                    {" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"currentColor"}
                      className={["size-4"].filter(Boolean).join(" ")}
                    >
                      {" "}
                      <path
                        d={
                          "M20.7 14.6A8.5 8.5 0 1 1 9.4 3.3a1 1 0 0 1 1.2 1.3 6.5 6.5 0 0 0 8.8 8.8 1 1 0 0 1 1.3 1.2Z"
                        }
                      ></path>{" "}
                    </svg>{" "}
                  </>
                )}
              </>
            )}{" "}
          </button>
        </>
      ),
      exposed: {},
    };
  });
}
