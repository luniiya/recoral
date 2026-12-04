/* @refresh reset */
import Tabs from "$lib/components/Tabs";
import React from "react";
import {
  state,
  onMount,
  useComponent,
  eventHandler,
  textValue,
  Input,
} from "$lib/reactivity";
import type { Settings } from "@recoral/shared";
import Toggle from "$lib/components/Toggle";
import { api } from "$lib/api";
export type AdminPageHandle = {};
export default function AdminPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<AdminPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let settings = state<Settings | null>(null);
    let serverOnline = state<boolean | null>(null);
    let serverVersion = state("");
    let loading = state(true);
    onMount(async () => {
      const [healthRes, settingsRes] = await Promise.all([
        api.fetch("/api/health"),
        api.fetch("/api/settings"),
      ]);
      if (settingsRes.ok) settings.value = await settingsRes.json();
      if (healthRes.ok) {
        const health = await healthRes.json();
        serverOnline.value = true;
        serverVersion.value = health.version;
      } else {
        serverOnline.value = false;
      }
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
            <title>{"recoral - Administration"}</title>{" "}
          </>{" "}
          <div
            className={[
              "mx-auto h-full w-full max-w-xl overflow-y-auto px-6 pb-24 md:pb-10",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {!loading.value ? (
              <>
                {" "}
                <div
                  className={["card mb-6 flex items-center justify-between p-5"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <span
                    className={[
                      "text-sm font-medium text-gray-900 dark:text-gray-100",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"Server"}
                  </span>{" "}
                  <span
                    className={[
                      "flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <span
                      className={[
                        "size-2 rounded-full " +
                          textValue(
                            serverOnline.value ? "bg-green-500" : "bg-red-500",
                          ),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    ></span>{" "}
                    {serverOnline.value ? "Online" : "Unreachable"}{" "}
                    {serverVersion.value ? (
                      <>
                        <span
                          className={["text-gray-300 dark:text-gray-600"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {"v"}
                          {serverVersion.value}
                        </span>
                      </>
                    ) : null}{" "}
                  </span>{" "}
                </div>{" "}
                {settings.value ? (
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
                        {"Settings"}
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
                            className={[
                              "text-sm text-gray-900 dark:text-gray-100",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {"Allow sign ups"}
                          </p>{" "}
                          <p
                            className={["text-xs text-gray-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {"Anyone can create an account when this is on."}
                          </p>{" "}
                        </div>{" "}
                        <Toggle
                          checked={settings.value.signupEnabled}
                          onchange={(checked) =>
                            patchSettings({ signupEnabled: checked })
                          }
                          label={"Allow sign ups"}
                        />{" "}
                      </div>{" "}
                      <div
                        className={[
                          "flex flex-col gap-3 border-t border-gray-100 pt-5 dark:border-white/10",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <div
                          className={["flex items-center justify-between gap-4"]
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
                              {"Require strong passwords"}
                            </p>{" "}
                            <p
                              className={["text-xs text-gray-400"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {
                                " Minimum 8 characters plus at least 2 of uppercase, lowercase, numbers, symbols. Applies to every account. "
                              }
                            </p>{" "}
                          </div>{" "}
                          <Toggle
                            checked={settings.value.requireStrongPasswords}
                            onchange={(checked) =>
                              patchSettings({ requireStrongPasswords: checked })
                            }
                            label={"Require strong passwords"}
                          />{" "}
                        </div>{" "}
                      </div>{" "}
                      <div
                        className={[
                          "flex flex-col gap-3 border-t border-gray-100 pt-5 dark:border-white/10",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <div
                          className={["flex items-center justify-between gap-4"]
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
                              {"Require email"}
                            </p>{" "}
                            <p
                              className={["text-xs text-gray-400"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {
                                " Off makes email optional (complementary) on signup and account forms. On makes it mandatory. "
                              }
                            </p>{" "}
                          </div>{" "}
                          <Toggle
                            checked={settings.value.requireEmail}
                            onchange={(checked) =>
                              patchSettings({ requireEmail: checked })
                            }
                            label={"Require email"}
                          />{" "}
                        </div>{" "}
                      </div>{" "}
                      <div
                        className={[
                          "flex flex-col gap-3 border-t border-gray-100 pt-5 dark:border-white/10",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <div
                          className={["flex items-center justify-between gap-4"]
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
                              {"Limit total storage"}
                            </p>{" "}
                            <p
                              className={["text-xs text-gray-400"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {
                                " Shared across every user. A user without their own limit falls back to this. "
                              }
                            </p>{" "}
                          </div>{" "}
                          <Toggle
                            checked={
                              settings.value.serverStorageLimitMb !== null
                            }
                            onchange={(checked) =>
                              patchSettings({
                                serverStorageLimitMb: checked ? 204800 : null,
                              })
                            }
                            label={"Limit total storage"}
                          />{" "}
                        </div>{" "}
                        {settings.value.serverStorageLimitMb !== null ? (
                          <>
                            {" "}
                            <label
                              className={[
                                "flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <Input
                                type={"number"}
                                min={"1"}
                                value={Math.round(
                                  settings.value.serverStorageLimitMb / 1024,
                                )}
                                className={[
                                  "w-24 rounded-lg bg-gray-100 px-2 py-1 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-accent-500 dark:bg-white/5 dark:text-gray-100",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                                onNativeChange={eventHandler((e) => {
                                  const gb = Number(e.currentTarget.value);
                                  if (gb > 0)
                                    patchSettings({
                                      serverStorageLimitMb: Math.round(
                                        gb * 1024,
                                      ),
                                    });
                                })}
                              />
                              {" GB "}
                            </label>{" "}
                          </>
                        ) : null}{" "}
                      </div>{" "}
                      <div
                        className={[
                          "flex flex-col gap-3 border-t border-gray-100 pt-5 dark:border-white/10",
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
                            {"Max import upload size"}
                          </p>{" "}
                          <p
                            className={["text-xs text-gray-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {
                              " Caps a single import upload (e.g. a Google Takeout export) for every user. Up to 10GB. "
                            }
                          </p>{" "}
                        </div>{" "}
                        <label
                          className={[
                            "flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <Input
                            type={"number"}
                            min={"1"}
                            max={"10240"}
                            value={Math.round(
                              settings.value.maxImportSizeMb / 1024,
                            )}
                            className={[
                              "w-24 rounded-lg bg-gray-100 px-2 py-1 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-accent-500 dark:bg-white/5 dark:text-gray-100",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onNativeChange={eventHandler((e) => {
                              const gb = Number(e.currentTarget.value);
                              if (gb > 0)
                                patchSettings({
                                  maxImportSizeMb: Math.round(gb * 1024),
                                });
                            })}
                          />
                          {" GB "}
                        </label>{" "}
                      </div>{" "}
                      <div className="flex flex-col gap-3 border-t border-gray-100 pt-5 dark:border-white/10">
                        <div>
                          <p className="text-sm text-gray-900 dark:text-gray-100">
                            {"Storage format"}
                          </p>
                          <p className="text-xs text-gray-400">
                            {
                              "How new recordings are saved on this server, both lossless. FLAC is compressed (about a third the size of WAV), WAV is uncompressed. Existing recordings keep their current format."
                            }
                          </p>
                        </div>
                        <div>
                          <Tabs
                            tabs={[
                              { value: "flac", label: "FLAC" },
                              { value: "wav", label: "WAV" },
                            ]}
                            active={settings.value.storageFormat}
                            onselect={(value) =>
                              patchSettings({
                                storageFormat: value as Settings["storageFormat"],
                              })
                            }
                          />
                        </div>
                      </div>{" "}
                    </div>{" "}
                  </>
                ) : null}{" "}
              </>
            ) : null}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
