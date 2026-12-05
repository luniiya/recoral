/* @refresh reset */
import React from "react";
import { prop, useComponent, eventHandler, textValue } from "$lib/reactivity";
interface Props {
  checked: boolean;
  onchange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
}
export type ToggleHandle = {};
export default function Toggle(
  __incoming: Props & {
    ref?: React.Ref<ToggleHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let checked = prop<Props["checked"]>(__props, "checked", undefined, false),
      onchange = prop<Props["onchange"]>(__props, "onchange", undefined, false),
      disabled = prop<Exclude<Props["disabled"], undefined>>(
        __props,
        "disabled",
        false,
        false,
      ),
      label = prop<Props["label"]>(__props, "label", undefined, false);
    return {
      render: () => (
        <>
          {" "}
          <button
            type={"button"}
            role={"switch"}
            aria-checked={checked.value}
            aria-label={label.value}
            disabled={disabled.value}
            className={[
              "relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 " +
                textValue(
                  checked.value
                    ? "bg-accent-500"
                    : "bg-gray-300 dark:bg-white/15",
                ),
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={eventHandler(() => onchange.value(!checked.value))}
          >
            {" "}
            <span
              className={[
                "absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]",
                checked.value ? "translate-x-5" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            ></span>{" "}
          </button>
        </>
      ),
      exposed: {},
    };
  });
}
