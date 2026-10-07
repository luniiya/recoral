/* @refresh reset */
import React from "react";
import { prop, useComponent, textValue } from "$lib/reactivity";

type Props = {
  value: string | number;
  label: string;
  tone?: "accent" | "gray";
};
export type StatCardHandle = {};
export default function StatCard(
  __incoming: Props & {
    ref?: React.Ref<StatCardHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let value = prop<Props["value"]>(__props, "value", undefined, false),
      label = prop<Props["label"]>(__props, "label", undefined, false),
      tone = prop<Exclude<Props["tone"], undefined>>(
        __props,
        "tone",
        "accent",
        false,
      );
    return {
      render: () => (
        <>
          {" "}
          <div
            className={[
              "rounded-xl p-4 text-center " +
                textValue(
                  tone.value === "accent"
                    ? "bg-accent-50 dark:bg-accent-500/10"
                    : "bg-gray-50 dark:bg-white/5",
                ),
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <p
              className={[
                "text-2xl font-semibold " +
                  textValue(
                    tone.value === "accent"
                      ? "text-accent-600 dark:text-accent-400"
                      : "text-gray-500 dark:text-gray-400",
                  ),
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              {value.value}{" "}
            </p>{" "}
            <p
              className={["text-xs text-gray-500 dark:text-gray-400"]
                .filter(Boolean)
                .join(" ")}
            >
              {label.value}
            </p>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
