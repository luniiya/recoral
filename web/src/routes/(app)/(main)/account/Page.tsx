/* @refresh reset */
import React from "react";
import { useComponent, eventHandler, Anchor } from "$lib/reactivity";
import { api } from "$lib/api";
import { auth } from "$lib/auth";
import Avatar from "$lib/components/Avatar";
import PhoneStorageCard from "$lib/components/PhoneStorageCard";
import ServerStatus from "$lib/components/ServerStatus";
import { onboarding } from "$lib/onboarding";
import { isNativePlatform } from "$lib/platform";
import { goto } from "$lib/router";
export type AccountPageHandle = {};
export default function AccountPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<AccountPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    // Offline -> server: pick the server and log in; the phone's library
    // stays put and uploads once logged in (sync.ts).
    function connectServer() {
      auth.leaveOfflineProfile();
      onboarding.reset();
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
                        {"Account settings"}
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
                        "card w-full p-4 text-left text-sm font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() => auth.logout())}
                    >
                      {" Sign out "}
                    </button>
                    )}{" "}
                  </div>{" "}
                </div>{" "}
                <div
                  className={["mx-auto w-full max-w-xl px-6 pb-24 md:pb-6"]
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
