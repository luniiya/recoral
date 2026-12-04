/* @refresh reset */
import React from "react";
import { state, useComponent, eventHandler, textValue } from "$lib/reactivity";
import { auth } from "$lib/auth";
import ColorPicker from "$lib/components/ColorPicker";
import Toggle from "$lib/components/Toggle";
import { systemAccentStore } from "$lib/systemAccent";
import { themeStore, type ThemePreference } from "$lib/theme";
import { vimPreference } from "$lib/vimPreference";
import { liveTranscriptionPreference } from "$lib/liveTranscriptionPreference";
import { isNativePlatform } from "$lib/platform";
import { wavySeekStore } from "$lib/wavySeek";
export type AppearancePageHandle = {};
export default function AppearancePage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<AppearancePageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const themeOptions: {
      value: ThemePreference;
      label: string;
    }[] = [
      { value: "system", label: "Auto" },
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
    ];
    let saving = state(false);
    let error = state("");
    async function onHueSelected(hue: number) {
      error.value = "";
      saving.value = true;
      try {
        await auth.updateAccount({ accentHue: hue });
      } catch (err) {
        error.value = (err as Error).message;
      } finally {
        saving.value = false;
      }
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Appearance"}</title>{" "}
          </>{" "}
          <h1
            className={[
              "mb-6 text-lg font-semibold text-gray-900 dark:text-gray-100",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {"Appearance"}
          </h1>{" "}
          {auth.user ? (
            <>
              {" "}
              <div className={["card mb-6 p-6"].filter(Boolean).join(" ")}>
                {" "}
                <h2
                  className={[
                    "mb-1 text-sm font-semibold text-gray-900 dark:text-gray-100",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Accent color"}
                </h2>{" "}
                <p
                  className={["mb-4 text-sm text-gray-500 dark:text-gray-400"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Applies across the whole app, on every device."}
                </p>{" "}
                {systemAccentStore.available ? (
                  <>
                    {" "}
                    <div
                      className={[
                        "mb-5 flex items-center justify-between gap-4 border-b border-gray-100 pb-5 dark:border-white/10",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <div>
                        {" "}
                        <p
                          className={[
                            "text-sm text-gray-900 dark:text-gray-100",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {"Use device color"}
                        </p>{" "}
                        <p
                          className={[
                            "text-sm text-gray-500 dark:text-gray-400",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {
                            " Match this phone's own system accent color, on this device only. "
                          }
                        </p>{" "}
                      </div>{" "}
                      <Toggle
                        checked={systemAccentStore.enabled}
                        onchange={(checked) => systemAccentStore.set(checked)}
                      />{" "}
                    </div>{" "}
                    {systemAccentStore.enabled ? (
                      <>
                        {" "}
                        <p
                          className={[
                            "mb-4 text-sm text-gray-500 dark:text-gray-400",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {
                            ' Your own color below applies once "Use device color" is off. '
                          }
                        </p>{" "}
                      </>
                    ) : null}{" "}
                  </>
                ) : null}{" "}
                <ColorPicker
                  value={auth.user.accentHue}
                  onselect={onHueSelected}
                />{" "}
              </div>{" "}
              <div className={["card p-6"].filter(Boolean).join(" ")}>
                {" "}
                <h2
                  className={[
                    "mb-4 text-sm font-semibold text-gray-900 dark:text-gray-100",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Appearance"}
                </h2>{" "}
                <div
                  className={["mb-5 flex items-center justify-between gap-4"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <p
                    className={["text-sm text-gray-900 dark:text-gray-100"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Theme"}
                  </p>{" "}
                  <div
                    className={[
                      "flex gap-1 rounded-full bg-gray-100 p-1 dark:bg-white/5",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    {themeOptions.map((option, __index) => (
                      <React.Fragment key={option.value}>
                        {
                          <>
                            {" "}
                            <button
                              className={[
                                "rounded-full px-3.5 py-1.5 text-sm font-medium transition\n\t\t\t\t\t\t\t" +
                                  textValue(
                                    themeStore.preference === option.value
                                      ? "bg-accent-500 text-white"
                                      : "text-gray-600 hover:bg-gray-200 dark:text-gray-300 dark:hover:bg-white/10",
                                  ),
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(() =>
                                themeStore.set(option.value),
                              )}
                            >
                              {" "}
                              {option.label}{" "}
                            </button>{" "}
                          </>
                        }
                      </React.Fragment>
                    ))}{" "}
                  </div>{" "}
                </div>{" "}
                <div
                  className={[
                    "flex items-center justify-between gap-4 border-t border-gray-100 pt-5 dark:border-white/10",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <div>
                    {" "}
                    <p
                      className={["text-sm text-gray-900 dark:text-gray-100"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {"Wavy playback indicator"}
                    </p>{" "}
                    <p
                      className={["text-sm text-gray-500 dark:text-gray-400"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {
                        " Wobble the seek bar's played portion while audio is playing. "
                      }
                    </p>{" "}
                  </div>{" "}
                  <Toggle
                    checked={wavySeekStore.enabled}
                    onchange={(checked) => wavySeekStore.set(checked)}
                  />{" "}
                </div>{" "}
                <div
                  className={[
                    "flex items-center justify-between gap-4 border-t border-gray-100 pt-5 dark:border-white/10",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <div>
                    {" "}
                    <p
                      className={["text-sm text-gray-900 dark:text-gray-100"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {"Vim-style shortcuts"}
                    </p>{" "}
                    <p
                      className={["text-sm text-gray-500 dark:text-gray-400"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {
                        " Lets j/k/l/h and a few other vim-style keys browse recordings without the mouse. Nothing happens until you actually press one, so this is safe to leave on either way, it's here for if you'd rather those keys never do anything at all. "
                      }
                    </p>{" "}
                  </div>{" "}
                  <Toggle
                    checked={vimPreference.allowed}
                    onchange={(checked) => vimPreference.set(checked)}
                  />{" "}
                </div>{" "}
                {isNativePlatform() ? (
                  <div className="flex items-center justify-between gap-4 border-t border-gray-100 pt-5 dark:border-white/10">
                    <div>
                      <p className="text-sm text-gray-900 dark:text-gray-100">
                        {"Live transcription"}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        {
                          "Show text as you speak while recording. Runs entirely on this phone, works offline, in English and most other languages."
                        }
                      </p>
                    </div>
                    <Toggle
                      checked={liveTranscriptionPreference.enabled}
                      onchange={(checked) =>
                        liveTranscriptionPreference.set(checked)
                      }
                    />
                  </div>
                ) : null}
              </div>{" "}
              {error.value ? (
                <>
                  {" "}
                  <p
                    className={["mt-4 text-sm text-red-600 dark:text-red-400"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {error.value}
                  </p>{" "}
                </>
              ) : null}{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
