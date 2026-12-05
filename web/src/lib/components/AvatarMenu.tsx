/* @refresh reset */
import React from "react";
import { state, useComponent, eventHandler } from "$lib/reactivity";
import { goto } from "$lib/router";
import { auth } from "$lib/auth";
import Avatar from "./Avatar";
export type AvatarMenuHandle = {};
export default function AvatarMenu(
  __incoming: Record<string, never> & {
    ref?: React.Ref<AvatarMenuHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let open = state(false);
    return {
      render: () => (
        <>
          {" "}
          {auth.user ? (
            <>
              {" "}
              <div className={["relative"].filter(Boolean).join(" ")}>
                {" "}
                <button
                  aria-label={"Account menu"}
                  className={["block rounded-full transition hover:opacity-80"]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={eventHandler(() => (open.value = !open.value))}
                >
                  {" "}
                  <Avatar
                    name={auth.user.username}
                    avatar={auth.user.avatar}
                  />{" "}
                </button>{" "}
                {open.value ? (
                  <>
                    {" "}
                    <button
                      aria-label={"Close menu"}
                      className={["fixed inset-0 z-10 cursor-default"]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() => (open.value = false))}
                    ></button>{" "}
                    <div
                      className={[
                        "origin-top-right animate-pop-in card absolute top-full right-0 z-20 mt-2 w-64 p-5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <div
                        className={[
                          "flex flex-col items-center gap-2 text-center",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <Avatar
                          name={auth.user.username}
                          avatar={auth.user.avatar}
                          size={"size-14"}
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
                      </div>{" "}
                      <div
                        className={["mt-5 flex flex-col gap-2"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <button
                          className={[
                            "flex w-full items-center justify-center gap-2 rounded-full border border-gray-200 py-2 text-sm text-gray-700 transition hover:bg-gray-100 dark:border-white/10 dark:text-gray-200 dark:hover:bg-white/5",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(() => {
                            open.value = false;
                            goto("/settings");
                          })}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            stroke={"currentColor"}
                            strokeWidth={"1.8"}
                            className={["size-4"].filter(Boolean).join(" ")}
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
                          </svg>
                          {" Settings "}
                        </button>{" "}
                        {auth.user.isAdmin ? (
                          <>
                            {" "}
                            <button
                              className={[
                                "flex w-full items-center justify-center gap-2 rounded-full border border-gray-200 py-2 text-sm text-gray-700 transition hover:bg-gray-100 dark:border-white/10 dark:text-gray-200 dark:hover:bg-white/5",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              onClick={eventHandler(() => {
                                open.value = false;
                                goto("/admin");
                              })}
                            >
                              {" "}
                              <svg
                                viewBox={"0 0 24 24"}
                                fill={"none"}
                                stroke={"currentColor"}
                                strokeWidth={"1.8"}
                                className={["size-4"].filter(Boolean).join(" ")}
                              >
                                {" "}
                                <path
                                  strokeLinecap={"round"}
                                  strokeLinejoin={"round"}
                                  d={
                                    "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94Z"
                                  }
                                ></path>{" "}
                              </svg>
                              {" Administration "}
                            </button>{" "}
                          </>
                        ) : null}{" "}
                        <button
                          className={[
                            "w-full rounded-full py-2 text-sm text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          onClick={eventHandler(() => auth.logout())}
                        >
                          {" Sign out "}
                        </button>{" "}
                      </div>{" "}
                    </div>{" "}
                  </>
                ) : null}{" "}
              </div>{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
