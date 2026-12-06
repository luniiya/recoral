/* @refresh reset */
import React from "react";
import { useComponent, eventHandler, Anchor, state } from "$lib/reactivity";
import { api } from "$lib/api";
import { auth } from "$lib/auth";
import Avatar from "$lib/components/Avatar";
import PhoneStorageCard from "$lib/components/PhoneStorageCard";
import ServerStatus from "$lib/components/ServerStatus";
import { onboarding } from "$lib/onboarding";
import { isNativePlatform } from "$lib/platform";
import { goto } from "$lib/router";
import { APP_VERSION } from "@recoral/shared";
import { REPO_URL, bugReportUrl } from "$lib/about";
import { readLocalCache } from "$lib/localCache";
export type AccountPageHandle = {};
export default function AccountPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<AccountPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    // First tap arms it, second tap signs out; it disarms on its own.
    let confirmSignOut = state(false);
    let disarm: ReturnType<typeof setTimeout> | undefined;
    function signOut() {
      if (!confirmSignOut.value) {
        confirmSignOut.value = true;
        clearTimeout(disarm);
        disarm = setTimeout(() => (confirmSignOut.value = false), 4000);
        return;
      }
      clearTimeout(disarm);
      void auth.logout();
    }
    // Offline -> server: pick the server and log in; the phone's library
    // stays put and uploads once logged in (sync.ts).
    // Stays offline until a server actually connects (setup page), so
    // backing out of it just returns here.
    function connectServer() {
      goto("/setup");
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Account"}</title>{" "}
          </>{" "}
          {auth.user ? (
            <>
              {" "}
              <div
                className={["flex h-full flex-col"].filter(Boolean).join(" ")}
              >
                {" "}
                <div
                  className={[
                    "mx-auto w-full max-w-xl flex-1 overflow-y-auto px-6 pt-10",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <div
                    className={[
                      "mb-8 flex flex-col items-center gap-2 text-center",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <Avatar
                      name={auth.user.username}
                      avatar={auth.user.avatar}
                      size={"size-16"}
                    />{" "}
                    <span
                      className={[
                        "text-sm font-medium text-gray-900 dark:text-gray-100",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {auth.user.username}
                    </span>{" "}
                    {auth.user.email ? (
                      <>
                        {" "}
                        <span
                          className={["-mt-1 text-xs text-gray-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {auth.user.email}
                        </span>{" "}
                      </>
                    ) : null}{" "}
                    {onboarding.isOffline ? (
                      <span className="-mt-1 text-xs text-gray-400">
                        {"Offline mode, everything stays on this phone"}
                      </span>
                    ) : null}{" "}
                    {api.baseUrl ? (
                      <>
                        {" "}
                        <span
                          className={["-mt-1 text-xs text-gray-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {api.baseUrl}
                        </span>{" "}
                      </>
                    ) : null}{" "}
                  </div>{" "}
                  <div
                    className={["flex flex-col gap-3"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <Anchor
                      href={"/settings"}
                      className={[
                        "card flex w-full items-center gap-3 p-4 text-left transition hover:bg-gray-50 dark:hover:bg-white/5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"1.8"}
                        className={[
                          "size-5 shrink-0 text-gray-500 dark:text-gray-400",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <circle cx={"12"} cy={"12"} r={"3"}></circle>{" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={
                            "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H4a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 5.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
                          }
                        ></path>{" "}
                      </svg>{" "}
                      <span
                        className={[
                          "text-sm font-medium text-gray-900 dark:text-gray-100",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"Settings"}
                      </span>{" "}
                    </Anchor>{" "}
                    {auth.user.isAdmin ? (
                      <>
                        {" "}
                        <Anchor
                          href={"/admin"}
                          className={[
                            "card flex w-full items-center gap-3 p-4 text-left transition hover:bg-gray-50 dark:hover:bg-white/5",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            stroke={"currentColor"}
                            strokeWidth={"1.8"}
                            className={[
                              "size-5 shrink-0 text-gray-500 dark:text-gray-400",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <path
                              strokeLinecap={"round"}
                              strokeLinejoin={"round"}
                              d={
                                "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94Z"
                              }
                            ></path>{" "}
                          </svg>{" "}
                          <span
                            className={[
                              "text-sm font-medium text-gray-900 dark:text-gray-100",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {"Administration"}
                          </span>{" "}
                        </Anchor>{" "}
                      </>
                    ) : null}{" "}
                    {isNativePlatform() && !onboarding.isOffline ? (
                      <PhoneStorageCard />
                    ) : null}{" "}
                    <div className="card flex flex-col gap-3 p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                          {"About recoral"}
                        </span>
                        <span className="text-xs text-gray-400">{`v${APP_VERSION}`}</span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {"A self-hostable voice recorder: a free and open Google Recorder alternative. Your server, your data."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={REPO_URL}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-200 dark:bg-white/10 dark:text-gray-200 dark:hover:bg-white/15"
                        >
                          <svg viewBox="0 0 24 24" fill="currentColor" className="size-3.5" aria-hidden="true">
                            <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.4-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
                          </svg>
                          {"GitHub"}
                        </a>
                        <a
                          href={bugReportUrl(
                            onboarding.isOffline
                              ? undefined
                              : readLocalCache<{ version?: string } | null>("recoral_cached_server_status", null)?.version || undefined,
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-200 dark:bg-white/10 dark:text-gray-200 dark:hover:bg-white/15"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
                            <path d="M8 2l1.9 1.9M16 2l-1.9 1.9M9 7.1V6a3 3 0 0 1 6 0v1.1M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6ZM12 20v-9M6.5 13H3M21 13h-3.5M6 17l-3 1.5M18 17l3 1.5M6 9L3 7.5M18 9l3-1.5" />
                          </svg>
                          {"Report a bug"}
                        </a>
                      </div>
                    </div>{" "}
                    {onboarding.isOffline ? (
                      <button
                        className="card w-full p-4 text-left transition hover:bg-gray-50 dark:hover:bg-white/5"
                        onClick={eventHandler(connectServer)}
                      >
                        <span className="block text-sm font-medium text-accent-600 dark:text-accent-400">
                          {"Connect to a server"}
                        </span>
                        <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                          {"Back up and sync your recordings. Everything on this phone gets uploaded after you log in."}
                        </span>
                      </button>
                    ) : (
                      <button
                      className={[
                        "card w-full p-4 text-left text-sm font-medium transition",
                        confirmSignOut.value
                          ? "bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:text-white"
                          : "text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(signOut)}
                    >
                      {confirmSignOut.value ? "Tap again to sign out" : "Sign out"}
                    </button>
                    )}{" "}
                  </div>{" "}
                </div>{" "}
                <div
                  className={["mx-auto w-full max-w-xl px-6 pb-[calc(6rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))] md:pb-6"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {onboarding.isOffline ? null : <ServerStatus />}{" "}
                </div>{" "}
              </div>{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
