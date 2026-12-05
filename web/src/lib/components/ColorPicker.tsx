/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  prop,
  useComponent,
  eventHandler,
  Input,
} from "$lib/reactivity";
import { ACCENT_PRESETS } from "$lib/accent";
import "./ColorPicker.css";
interface Props {
  value: number;
  onselect: (hue: number) => void;
}
export type ColorPickerHandle = {};
export default function ColorPicker(
  __incoming: Props & {
    ref?: React.Ref<ColorPickerHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let value = prop<Props["value"]>(__props, "value", undefined, false),
      onselect = prop<Props["onselect"]>(__props, "onselect", undefined, false);
    let isPreset = derived(() =>
      ACCENT_PRESETS.some((p) => p.hue === value.value),
    );
    let open = state(false);
    return {
      render: () => (
        <>
          {" "}
          <div
            className={["grid grid-cols-9 gap-1.5", "rc-1a3v2x2"]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {ACCENT_PRESETS.map((preset, __index) => (
              <React.Fragment key={preset.hue}>
                {
                  <>
                    {" "}
                    <button
                      type={"button"}
                      title={preset.name}
                      aria-label={preset.name}
                      aria-pressed={value.value === preset.hue}
                      className={[
                        "aspect-square w-full min-w-0 rounded-full transition dark:ring-offset-neutral-900",
                        value.value === preset.hue ? "ring-2" : "",
                        value.value === preset.hue ? "ring-offset-2" : "",
                        value.value === preset.hue ? "ring-gray-400" : "",
                        "rc-1a3v2x2",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={
                        {
                          backgroundColor: `oklch(69% 0.17 ${preset.hue})`,
                        } as React.CSSProperties
                      }
                      onClick={eventHandler(() => onselect.value(preset.hue))}
                    ></button>{" "}
                  </>
                }
              </React.Fragment>
            ))}{" "}
            <div
              className={["relative aspect-square w-full min-w-0", "rc-1a3v2x2"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <button
                type={"button"}
                title={"Custom color"}
                aria-label={"Custom color"}
                aria-pressed={!isPreset.value}
                className={[
                  "flex size-full items-center justify-center rounded-full bg-gray-200 text-gray-500 transition dark:bg-white/10 dark:text-gray-400 dark:ring-offset-neutral-900",
                  !isPreset.value ? "ring-2" : "",
                  !isPreset.value ? "ring-offset-2" : "",
                  !isPreset.value ? "ring-gray-400" : "",
                  "rc-1a3v2x2",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={eventHandler(() => (open.value = !open.value))}
              >
                {" "}
                <svg
                  viewBox={"0 0 24 24"}
                  fill={"none"}
                  stroke={"currentColor"}
                  strokeWidth={"1.8"}
                  className={["size-1/2", "rc-1a3v2x2"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <path
                    strokeLinecap={"round"}
                    strokeLinejoin={"round"}
                    d={"M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"}
                    className={["rc-1a3v2x2"].filter(Boolean).join(" ")}
                  ></path>{" "}
                </svg>{" "}
              </button>{" "}
              {open.value ? (
                <>
                  {" "}
                  <button
                    aria-label={"Close custom color"}
                    className={[
                      "fixed inset-0 z-10 cursor-default",
                      "rc-1a3v2x2",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(() => (open.value = false))}
                  ></button>{" "}
                  <div
                    className={[
                      "origin-top-right animate-pop-in card absolute top-full right-0 z-20 mt-2 w-56 p-4",
                      "rc-1a3v2x2",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <label
                      className={["flex items-center gap-3", "rc-1a3v2x2"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <span
                        className={[
                          "hue-slider-wrap size-8 shrink-0 rounded-full ring-2 ring-gray-400 ring-offset-2 dark:ring-offset-neutral-900",
                          "rc-1a3v2x2",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        style={
                          {
                            backgroundColor: `oklch(69% 0.17 ${value.value})`,
                          } as React.CSSProperties
                        }
                      ></span>{" "}
                      <Input
                        type={"range"}
                        min={"0"}
                        max={"359"}
                        step={"1"}
                        value={value.value}
                        aria-label={"Custom accent color"}
                        className={["hue-slider min-w-0 flex-1", "rc-1a3v2x2"]
                          .filter(Boolean)
                          .join(" ")}
                        onInput={eventHandler((e) =>
                          onselect.value(Number(e.currentTarget.value)),
                        )}
                      />{" "}
                    </label>{" "}
                  </div>{" "}
                </>
              ) : null}{" "}
            </div>{" "}
          </div>{" "}
        </>
      ),
      exposed: {},
    };
  });
}
