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
import { auth } from "$lib/auth";
import { mobileBack } from "$lib/mobileBack";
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
    // Addresses to try, in order. With no scheme typed: https first (a
    // domain behind a reverse proxy, whose http->https redirect fails inside
    // the app), then plain http (a bare LAN host:port).
    function candidateUrls(raw: string): string[] {
      const trimmed = raw.trim().replace(/\/+$/, "");
      if (!trimmed) return [];
      if (/^https?:\/\//i.test(trimmed)) return [trimmed];
      return [`https://${trimmed}`, `http://${trimmed}`];
    }
    async function reachable(url: string) {
      try {
        const res = await fetch(`${url}/api/health`, {
          signal: AbortSignal.timeout(8000),
        });
        return res.ok;
      } catch {
        return false;
      }
    }
    async function connect(event: SubmitEvent) {
      event.preventDefault();
      error.value = "";
      const urls = candidateUrls(serverUrl.value);
      if (!urls.length) {
        error.value = "Enter a server address";
        return;
      }
      connecting.value = true;
      try {
        let url: string | undefined;
        for (const candidate of urls) {
          if (await reachable(candidate)) {
            url = candidate;
            break;
          }
        }
        if (!url) throw new Error(`no response from ${urls.join(" or ")}`);
        // Leaving offline mode: the phone's library uploads after login.
        if (onboarding.isOffline) auth.leaveOfflineProfile();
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
    // Back to the app, offline. Also when the server was reset from the
    // login page ("change server"): offline is the default.
    function goBack() {
      // No account on a server yet (or the server was reset): offline.
      if (!onboarding.isOffline && !auth.user) onboarding.completeOffline();
      if (window.history.length > 1) window.history.back();
      else goto("/");
    }
    onMount(() => {
      mobileBack.set(goBack);
      return () => mobileBack.clear();
    });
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
            <title>{"Connect to a server"}</title>{" "}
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
              <button
                type={"button"}
                aria-label={"Back"}
                onClick={eventHandler(goBack)}
                className="absolute top-4 left-4 flex size-9 items-center justify-center rounded-full text-gray-600 transition hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/10"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" />
                </svg>
              </button>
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
                  {"Connect to a server"}
                </h1>{" "}
                <p
                  className={[
                    "text-center text-sm text-gray-500 dark:text-gray-400",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {
                    "Back up and sync your recordings. Everything on this phone gets uploaded after you log in."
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

            </div>{" "}
          </section>
        </>
      ),
      exposed: {},
    };
  });
}
