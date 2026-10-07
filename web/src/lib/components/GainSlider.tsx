/* @refresh reset */
import React from "react";
import {
  derived,
  prop,
  useComponent,
  eventHandler,
  textValue,
  Input,
} from "$lib/reactivity";
import "./GainSlider.css";
interface Props {
  value: number; // 0-100
  oninput: (event: Event) => void;
  orientation?: "horizontal" | "vertical";
  class?: string;
}
export type GainSliderHandle = {};
export default function GainSlider(
  __incoming: Props & {
    ref?: React.Ref<GainSliderHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let value = prop<Props["value"]>(__props, "value", undefined, false),
      oninput = prop<Props["oninput"]>(__props, "oninput", undefined, false),
      orientation = prop<Exclude<Props["orientation"], undefined>>(
        __props,
        "orientation",
        "horizontal",
        false,
      ),
      className = prop<Exclude<Props["class"], undefined>>(
        __props,
        "class",
        "",
        false,
      );
    let gradientDirection = derived(() =>
      orientation.value === "vertical" ? "to top" : "to right",
    );
    let trackBackground = derived(
      () => `linear-gradient(${gradientDirection.value},
			var(--accent-500) 0%, var(--accent-500) ${value.value}%,
			rgba(107,114,128,0.25) ${value.value}%, rgba(107,114,128,0.25) 100%)`,
    );
    return {
      render: () => (
        <>
          {" "}
          <Input
            type={"range"}
            min={"0"}
            max={"100"}
            value={value.value}
            aria-label={"Volume"}
            className={[
              "gain-slider " +
                textValue(
                  orientation.value === "vertical"
                    ? "gain-slider-vertical"
                    : "",
                ) +
                " " +
                textValue(className.value),
              "rc-eml9ut",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ background: trackBackground.value } as React.CSSProperties}
            onInput={eventHandler(oninput.value)}
          />{" "}
        </>
      ),
      exposed: {},
    };
  });
}
