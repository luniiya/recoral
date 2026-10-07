/* @refresh reset */
import React from "react";
import {
  state,
  onMount,
  useComponent,
  eventHandler,
  Transition,
  Presence,
  textValue,
  Input,
} from "$lib/reactivity";
import type { Settings } from "@recoral/shared";
import ColorPicker from "$lib/components/ColorPicker";
import LoginPreview from "$lib/components/LoginPreview";
import Toggle from "$lib/components/Toggle";
import { api } from "$lib/api";
import { readAsDataUrl } from "$lib/file";
export type AdminLoginPageHandle = {};
export default function AdminLoginPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<AdminLoginPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let settings = state<Settings | null>(null);
    let loading = state(true);
    let lastPickedHue = state(26);
    let bgFileInput = state<HTMLInputElement | undefined>();
    let bgUploading = state(false);
    let bgError = state("");
    let previewOpen = state(true);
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
    async function onBackgroundSelected(event: Event) {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file) return;
      bgError.value = "";
      bgUploading.value = true;
      try {
        const dataUrl = await readAsDataUrl(file);
        const res = await api.fetch("/api/admin/settings", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ backgroundImage: dataUrl }),
        });
        const body = await res.json();
        if (!res.ok) {
          bgError.value = body.error ?? "Something went wrong";
          return;
        }
        settings.value = body;
      } catch {
        bgError.value = "Upload failed, check your connection and try again";
      } finally {
        bgUploading.value = false;
        if (bgFileInput.value) bgFileInput.value.value = "";
      }
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Login page"}</title>{" "}
          </>{" "}
          <div
            className={[
              "mx-auto h-full w-full max-w-xl overflow-y-auto px-6 pb-24 md:pb-10",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <Presence
              present={Boolean(!loading.value && settings.value)}
              render={() => (
                <>
                  {" "}
                  <div
                    className={["card mb-6 overflow-hidden"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <button
                      type={"button"}
                      className={[
                        "flex w-full items-center justify-between px-5 py-3.5 text-sm font-semibold text-gray-900 dark:text-gray-100",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(
                        () => (previewOpen.value = !previewOpen.value),
                      )}
                    >
                      {" Preview "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"2"}
                        className={[
                          "size-4 shrink-0 transition-transform " +
                            textValue(previewOpen.value ? "rotate-180" : ""),
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={"m6 9 6 6 6-6"}
                        ></path>{" "}
                      </svg>{" "}
                    </button>{" "}
                    <Presence
                      present={Boolean(previewOpen.value)}
                      render={() => (
                        <>
                          {" "}
                          <Transition kind="slide" options={{ duration: 200 }}>
                            <div
                              className={["px-5 pb-5"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <LoginPreview
                                backgroundImage={
                                  settings.value!.backgroundImage
                                }
                                randomAccent={
                                  settings.value!.defaultAccentHue === null
                                }
                                accentHue={
                                  settings.value!.defaultAccentHue ??
                                  lastPickedHue.value
                                }
                              />{" "}
                            </div>
                          </Transition>{" "}
                        </>
                      )}
                    />{" "}
                  </div>{" "}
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
                      {"Login page"}
                    </h2>{" "}
                    <div
                      className={["flex flex-col gap-3"]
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
                            {"Random login page color"}
                          </p>{" "}
                          <p
                            className={["text-xs text-gray-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {
                              "Off uses a fixed accent color instead of a random one each visit."
                            }
                          </p>{" "}
                        </div>{" "}
                        <Toggle
                          checked={settings.value!.defaultAccentHue === null}
                          onchange={(checked) =>
                            patchSettings({
                              defaultAccentHue: checked
                                ? null
                                : lastPickedHue.value,
                            })
                          }
                          label={"Random login page color"}
                        />{" "}
                      </div>{" "}
                      {settings.value!.defaultAccentHue !== null ? (
                        <>
                          {" "}
                          <ColorPicker
                            value={settings.value!.defaultAccentHue}
                            onselect={(hue) => {
                              lastPickedHue.value = hue;
                              patchSettings({ defaultAccentHue: hue });
                            }}
                          />{" "}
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
                            {"Login page background"}
                          </p>{" "}
                          <p
                            className={["text-xs text-gray-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {
                              "Shown behind the login card instead of a plain background."
                            }
                          </p>{" "}
                        </div>{" "}
                        {settings.value!.backgroundImage ? (
                          <>
                            {" "}
                            <button
                              type={"button"}
                              aria-label={"Remove login page background"}
                              className={[
                                "group relative block size-16 shrink-0 overflow-hidden rounded-lg",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(() =>
                                patchSettings({ backgroundImage: null }),
                              )}
                            >
                              {" "}
                              <img
                                src={settings.value!.backgroundImage}
                                alt={"Login background"}
                                className={[
                                  "size-full object-cover transition group-hover:brightness-50",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              />{" "}
                              <span
                                className={[
                                  "absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <svg
                                  viewBox={"0 0 24 24"}
                                  fill={"none"}
                                  stroke={"white"}
                                  strokeWidth={"1.8"}
                                  className={["size-5"]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  <path
                                    strokeLinecap={"round"}
                                    strokeLinejoin={"round"}
                                    d={
                                      "M6 6.5h12M9.5 6.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M7.5 6.5 8 19a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1l.5-12.5"
                                    }
                                  ></path>{" "}
                                </svg>{" "}
                              </span>{" "}
                            </button>{" "}
                          </>
                        ) : (
                          <>
                            {" "}
                            <button
                              type={"button"}
                              disabled={bgUploading.value}
                              className={[
                                "flex size-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-gray-300 text-xs text-gray-500 transition hover:bg-gray-100 disabled:opacity-60 dark:border-white/15 dark:text-gray-400 dark:hover:bg-white/5",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(() =>
                                bgFileInput.value?.click(),
                              )}
                            >
                              {" "}
                              {bgUploading.value ? "…" : "Upload"}{" "}
                            </button>{" "}
                          </>
                        )}{" "}
                      </div>{" "}
                      {bgError.value ? (
                        <>
                          {" "}
                          <p
                            className={[
                              "text-sm text-red-600 dark:text-red-400",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {bgError.value}
                          </p>{" "}
                        </>
                      ) : null}{" "}
                      <Input
                        type={"file"}
                        accept={"image/*"}
                        className={["hidden"].filter(Boolean).join(" ")}
                        ref={__scope.ref(5568, (__el) => {
                          bgFileInput.value = __el ?? undefined;
                        })}
                        onNativeChange={eventHandler(onBackgroundSelected)}
                      />{" "}
                    </div>{" "}
                  </div>{" "}
                </>
              )}
            />{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
