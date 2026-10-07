/* @refresh reset */
import React from "react";
import { prop, useComponent, textValue } from "$lib/reactivity";
import RecoralAccentLogo from "./RecoralAccentLogo";
import RecoralColoredLogo from "./RecoralColoredLogo";
interface Props {
  size?: string;
  textSize?: string;
  // See RecoralAccentLogo/RecoralColoredLogo for which to reach for.
  colored?: boolean;
}
export type LogoWordmarkHandle = {};
export default function LogoWordmark(
  __incoming: Props & {
    ref?: React.Ref<LogoWordmarkHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let size = prop<Exclude<Props["size"], undefined>>(
        __props,
        "size",
        "size-7",
        false,
      ),
      textSize = prop<Exclude<Props["textSize"], undefined>>(
        __props,
        "textSize",
        "text-base",
        false,
      ),
      colored = prop<Exclude<Props["colored"], undefined>>(
        __props,
        "colored",
        false,
        false,
      );
    return {
      render: () => (
        <>
          {" "}
          <div
            className={["flex items-center gap-3 self-center"]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {colored.value ? (
              <>
                {" "}
                <RecoralColoredLogo size={size.value} />{" "}
              </>
            ) : (
              <>
                {" "}
                <RecoralAccentLogo size={size.value} />{" "}
              </>
            )}{" "}
            <span
              className={[
                "font-wordmark " +
                  textValue(textSize.value) +
                  " font-semibold text-gray-900 dark:text-gray-100",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {"recoral"}
            </span>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
