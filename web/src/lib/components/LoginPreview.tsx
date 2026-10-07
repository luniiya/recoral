/* @refresh reset */
import React from "react";
import { prop, useComponent, styleObject, textValue } from "$lib/reactivity";
import "./LoginPreview.css";
interface Props {
  backgroundImage: string | null;
  randomAccent: boolean;
  accentHue: number;
}
export type LoginPreviewHandle = {};
export default function LoginPreview(
  __incoming: Props & {
    ref?: React.Ref<LoginPreviewHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let backgroundImage = prop<Props["backgroundImage"]>(
        __props,
        "backgroundImage",
        undefined,
        false,
      ),
      randomAccent = prop<Props["randomAccent"]>(
        __props,
        "randomAccent",
        undefined,
        false,
      ),
      accentHue = prop<Props["accentHue"]>(
        __props,
        "accentHue",
        undefined,
        false,
      );
    return {
      render: () => (
        <>
          {" "}
          <div
            className={[
              "relative h-56 w-full overflow-hidden rounded-lg bg-gray-100 dark:bg-neutral-800",
              "rc-1q7mply",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {backgroundImage.value ? (
              <>
                {" "}
                <img
                  src={backgroundImage.value}
                  alt={""}
                  className={[
                    "absolute inset-0 size-full object-cover",
                    "rc-1q7mply",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />{" "}
                <div
                  className={["absolute inset-0 bg-black/60", "rc-1q7mply"]
                    .filter(Boolean)
                    .join(" ")}
                ></div>{" "}
              </>
            ) : null}{" "}
            <div
              className={[
                "absolute inset-0 flex items-center justify-center",
                "rc-1q7mply",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                className={[
                  "flex w-36 flex-col items-center gap-2 rounded-xl bg-white/95 p-4 dark:bg-neutral-900/95",
                  "rc-1q7mply",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div
                  className={[
                    "size-4.5 rounded-full " +
                      textValue(randomAccent.value ? "preview-rainbow" : ""),
                    "rc-1q7mply",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={
                    {
                      ...styleObject(
                        randomAccent.value
                          ? ""
                          : `background: oklch(69% 0.17 ${accentHue.value})`,
                      ),
                    } as React.CSSProperties
                  }
                ></div>{" "}
                <div
                  className={[
                    "h-2 w-24 rounded-full bg-gray-200 dark:bg-white/10",
                    "rc-1q7mply",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                ></div>{" "}
                <div
                  className={[
                    "h-2 w-24 rounded-full bg-gray-200 dark:bg-white/10",
                    "rc-1q7mply",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                ></div>{" "}
                <div
                  className={[
                    "mt-1.5 h-3.5 w-28 rounded-full " +
                      textValue(randomAccent.value ? "preview-rainbow" : ""),
                    "rc-1q7mply",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={
                    {
                      ...styleObject(
                        randomAccent.value
                          ? ""
                          : `background: oklch(69% 0.17 ${accentHue.value})`,
                      ),
                    } as React.CSSProperties
                  }
                ></div>{" "}
              </div>{" "}
            </div>{" "}
          </div>{" "}
        </>
      ),
      exposed: {},
    };
  });
}
