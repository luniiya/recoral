/* @refresh reset */
import React from "react";
import { state, onMount, useComponent, eventHandler } from "$lib/reactivity";
import type { Settings } from "@recoral/shared";
import Toggle from "$lib/components/Toggle";
import { api } from "$lib/api";
export type AdminTranscriptionPageHandle = {};
export default function AdminTranscriptionPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<AdminTranscriptionPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let settings = state<Settings | null>(null);
    let loading = state(true);
    onMount(async () => {
      const res = await api.fetch("/api/settings");
      if (res.ok) settings.value = await res.json();
      loading.value = false;
    });
    async function patchSettings(updates: Partial<Settings>) {
      const res = await api.fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(updates),
      });
      if (res.ok) settings.value = await res.json();
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Transcription"}</title>{" "}
          </>{" "}
          <div
            className={[
              "mx-auto h-full w-full max-w-xl overflow-y-auto px-6 pb-24 md:pb-10",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {!loading.value && settings.value ? (
              <>
                {" "}
                <div
                  className={["card flex flex-col gap-5 p-5"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <h2
                    className={[
                      "text-sm font-semibold text-gray-900 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Transcription"}
                  </h2>{" "}
                  <div
                    className={["flex items-center justify-between gap-4"]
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
                        {"Transcription"}
                      </p>{" "}
                      <p
                        className={["text-xs text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {
                          " Requires the transcription service (whisper.cpp) running alongside the server. "
                        }
                      </p>{" "}
                    </div>{" "}
                    <Toggle
                      checked={settings.value.transcriptionEnabled}
                      onchange={(checked) =>
                        patchSettings({ transcriptionEnabled: checked })
                      }
                      label={"Transcription"}
                    />{" "}
                  </div>{" "}
                  {settings.value.transcriptionEnabled ? (
                    <>
                      {" "}
                      <label
                        className={[
                          "flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" Model "}
                        <select
                          value={settings.value.transcriptionModel}
                          className={[
                            "rounded-lg bg-gray-100 px-2 py-1 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-accent-500 dark:bg-white/5 dark:text-gray-100",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onChange={eventHandler((e) =>
                            patchSettings({
                              transcriptionModel: e.currentTarget
                                .value as Settings["transcriptionModel"],
                            }),
                          )}
                        >
                          {" "}
                          <option value={"tiny"}>
                            {"Tiny (fastest, least accurate)"}
                          </option>{" "}
                          <option value={"base"}>{"Base (fast)"}</option>{" "}
                          <option value={"small"}>
                            {"Small (balanced, recommended)"}
                          </option>{" "}
                          <option value={"medium"}>
                            {"Medium (slower, more accurate)"}
                          </option>{" "}
                          <option value={"large"}>
                            {"Large (slowest, most accurate)"}
                          </option>{" "}
                        </select>{" "}
                      </label>{" "}
                    </>
                  ) : null}{" "}
                </div>{" "}
              </>
            ) : null}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
