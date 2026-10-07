/* @refresh reset */
import React from "react";
import {
  state,
  onMount,
  useComponent,
  eventHandler,
  Input,
} from "$lib/reactivity";
import { goto } from "$lib/router";
import { applyAccentHue, cacheAccentHue } from "$lib/accent";
import LogoWordmark from "$lib/components/LogoWordmark";
import { onboarding } from "$lib/onboarding";
import { isNativePlatform } from "$lib/platform";
import { systemAccentStore } from "$lib/systemAccent";
import { themeStore } from "$lib/theme";
export type SetupPageHandle = {};
export default function SetupPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<SetupPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let serverUrl = state("");
    let connecting = state(false);
    let error = state("");
    function normalizeUrl(raw: string): string {
      const trimmed = raw.trim().replace(/\/+$/, "");
      if (!trimmed) return "";
      // Bare host:port (no scheme) is almost always a local/self-hosted server
      // reached directly without a reverse proxy in front of it, so plain http
      // is the sane default, not https.
      return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    }
    async function connect(event: SubmitEvent) {
      event.preventDefault();
      error.value = "";
      const url = normalizeUrl(serverUrl.value);
      if (!url) {
        error.value = "Enter a server address";
        return;
      }
      connecting.value = true;
      try {
        const res = await fetch(`${url}/api/health`, {
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error();
        onboarding.completeWithServer(url);
        goto("/login");
      } catch (err) {
        console.error("Failed to reach server:", err);
        error.value =
          "Couldn't reach that server. Check the address and try again.";
      } finally {
        connecting.value = false;
      }
    }
    function goOffline() {
      onboarding.completeOffline();
      goto("/setup/offline");
    }
    onMount(() => {
      if (isNativePlatform()) {
        void systemAccentStore.init().then(() => {
          if (!systemAccentStore.enabled || !systemAccentStore.available)
            return;
          const hue = systemAccentStore.effectiveHue(0);
          applyAccentHue(hue);
          cacheAccentHue(hue);
        });
      }
    });
    onMount(() => {
      themeStore.previewSystem();
      return () => themeStore.restore();
    });
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"Set up recoral"}</title>{" "}
          </>{" "}
          <section
            className={[
              "relative flex min-h-dvh items-center justify-center bg-white px-4 dark:bg-black",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            <div
              className={["card relative z-10 w-full max-w-sm p-8"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                className={["mb-8 flex flex-col items-center gap-2"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <LogoWordmark
                  size={"size-12"}
                  textSize={"text-2xl"}
                  colored={true}
                />{" "}
                <h1
                  className={[
                    "text-lg font-semibold text-gray-900 dark:text-gray-100",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Welcome"}
                </h1>{" "}
                <p
                  className={[
                    "text-center text-sm text-gray-500 dark:text-gray-400",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {
                    " Connect to your recoral server, or record fully offline with no account, ever. "
                  }
                </p>{" "}
              </div>{" "}
              <form
                className={["flex flex-col gap-4"].filter(Boolean).join(" ")}
                onSubmit={eventHandler(connect)}
              >
                {" "}
                {error.value ? (
                  <>
                    {" "}
                    <p
                      className={[
                        "rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 dark:bg-red-950/40 dark:text-red-400",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      {error.value}{" "}
                    </p>{" "}
                  </>
                ) : null}{" "}
                <label
                  className={["flex flex-col gap-1.5"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <span className={["form-label"].filter(Boolean).join(" ")}>
                    {"Server address"}
                  </span>{" "}
                  <Input
                    value={serverUrl.value}
                    placeholder={"recoral.example.com"}
                    autoCapitalize={"off"}
                    autoCorrect={"off"}
                    required={true}
                    className={["form-input"].filter(Boolean).join(" ")}
                    onChange={eventHandler((event: any) => {
                      serverUrl.value = event.currentTarget.value;
                    })}
                  />{" "}
                </label>{" "}
                <button
                  type={"submit"}
                  disabled={connecting.value}
                  className={[
                    "mt-2 rounded-full bg-accent-500 py-2.5 text-sm font-semibold text-white transition hover:bg-accent-600 disabled:opacity-60",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {connecting.value ? "Connecting…" : "Connect"}{" "}
                </button>{" "}
              </form>{" "}
              <div
                className={["my-6 flex items-center gap-3"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <div
                  className={["h-px flex-1 bg-gray-200 dark:bg-white/10"]
                    .filter(Boolean)
                    .join(" ")}
                ></div>{" "}
                <span
                  className={["text-xs text-gray-400"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"or"}
                </span>{" "}
                <div
                  className={["h-px flex-1 bg-gray-200 dark:bg-white/10"]
                    .filter(Boolean)
                    .join(" ")}
                ></div>{" "}
              </div>{" "}
              <button
                type={"button"}
                className={[
                  "w-full rounded-full px-4 py-2.5 text-sm font-medium text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={eventHandler(goOffline)}
              >
                {" Go offline "}
              </button>{" "}
            </div>{" "}
          </section>
        </>
      ),
      exposed: {},
    };
  });
}
