/* @refresh reset */
import React from "react";
import { prop, useComponent } from "$lib/reactivity";

type Props = { level: "month" | "day"; label: string };
export type DateSeparatorHandle = {};
export default function DateSeparator(
  __incoming: Props & {
    ref?: React.Ref<DateSeparatorHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let level = prop<Props["level"]>(__props, "level", undefined, false),
      label = prop<Props["label"]>(__props, "label", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          {level.value === "month" ? (
            <>
              {" "}
              <p
                className={[
                  "mt-6 mb-2 text-base font-semibold text-gray-900 dark:text-gray-100",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {label.value}
              </p>{" "}
            </>
          ) : (
            <>
              {" "}
              <p
                className={["mt-4 mb-2 text-xs font-medium text-gray-400"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {label.value}
              </p>{" "}
            </>
          )}
        </>
      ),
      exposed: {},
    };
  });
}
