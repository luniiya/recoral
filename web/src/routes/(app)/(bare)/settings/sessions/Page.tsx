/* @refresh reset */
import React from "react";
import { state, onMount, useComponent, eventHandler } from "$lib/reactivity";
import type { SessionSummary } from "@recoral/shared";
import { api } from "$lib/api";
export type SessionsPageHandle = {};
export default function SessionsPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<SessionsPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let sessions = state<SessionSummary[]>([]);
    let loading = state(true);
    let error = state("");
    let revokingId = state<string | null>(null);
    onMount(async () => {
      const res = await api.fetch("/api/account/sessions", {
        credentials: "include",
      });
      if (res.ok) sessions.value = await res.json();
      loading.value = false;
    });
    async function revoke(id: string) {
      error.value = "";
      revokingId.value = id;
      try {
        const res = await api.fetch(`/api/account/sessions/${id}`, {
          method: "DELETE",
          credentials: "include",
        });
        if (res.ok || res.status === 204) {
          sessions.value = sessions.value.filter((s) => s.id !== id);
        } else {
          const body = await res.json().catch(() => ({}));
          error.value = body.error ?? "Something went wrong";
        }
      } finally {
        revokingId.value = null;
      }
    }
    function lastActive(session: SessionSummary) {
      return new Date(session.lastSeenAt ?? session.createdAt).toLocaleString();
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Sessions"}</title>{" "}
          </>{" "}
          {!loading.value ? (
            <>
              {" "}
              <div className={["card p-5"].filter(Boolean).join(" ")}>
                {" "}
                <h2
                  className={[
                    "mb-1 text-sm font-semibold text-gray-900 dark:text-gray-100",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Sessions"}
                </h2>{" "}
                <p
                  className={["mb-5 text-sm text-gray-500 dark:text-gray-400"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"Every device currently signed into your account."}
                </p>{" "}
                {error.value ? (
                  <>
                    {" "}
                    <p
                      className={["mb-3 text-sm text-red-600 dark:text-red-400"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {error.value}
                    </p>{" "}
                  </>
                ) : null}{" "}
                <ul
                  className={["flex flex-col gap-1"].filter(Boolean).join(" ")}
                >
                  {" "}
                  {sessions.value.map((session, __index) => (
                    <React.Fragment key={session.id}>
                      {
                        <>
                          {" "}
                          <li
                            className={[
                              "flex items-center gap-3 rounded-lg p-2",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <span
                              className={[
                                "flex size-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              {session.device === "mobile" ? (
                                <>
                                  {" "}
                                  <svg
                                    viewBox={"0 0 24 24"}
                                    fill={"none"}
                                    stroke={"currentColor"}
                                    strokeWidth={"1.8"}
                                    className={["size-4.5"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {" "}
                                    <rect
                                      x={"7"}
                                      y={"2.5"}
                                      width={"10"}
                                      height={"19"}
                                      rx={"2"}
                                    ></rect>{" "}
                                    <path
                                      strokeLinecap={"round"}
                                      d={"M11 18.5h2"}
                                    ></path>{" "}
                                  </svg>{" "}
                                </>
                              ) : (
                                <>
                                  {" "}
                                  <svg
                                    viewBox={"0 0 24 24"}
                                    fill={"none"}
                                    stroke={"currentColor"}
                                    strokeWidth={"1.8"}
                                    className={["size-4.5"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {" "}
                                    <rect
                                      x={"4"}
                                      y={"4.5"}
                                      width={"16"}
                                      height={"11"}
                                      rx={"1.5"}
                                    ></rect>{" "}
                                    <path
                                      strokeLinecap={"round"}
                                      strokeLinejoin={"round"}
                                      d={"M2.5 19.5h19"}
                                    ></path>{" "}
                                  </svg>{" "}
                                </>
                              )}{" "}
                            </span>{" "}
                            <div
                              className={["min-w-0 flex-1"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <p
                                className={[
                                  "flex items-center gap-1.5 truncate text-sm text-gray-900 dark:text-gray-100",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                {session.label}{" "}
                                {session.current ? (
                                  <>
                                    {" "}
                                    <span
                                      className={[
                                        "rounded-full bg-accent-50 px-1.5 py-0.5 text-[10px] font-medium text-accent-700 dark:bg-accent-500/15 dark:text-accent-400",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                    >
                                      {" This device "}
                                    </span>{" "}
                                  </>
                                ) : null}{" "}
                              </p>{" "}
                              <p
                                className={["truncate text-xs text-gray-400"]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {"Last active "}
                                {lastActive(session)}
                              </p>{" "}
                            </div>{" "}
                            {!session.current ? (
                              <>
                                {" "}
                                <button
                                  disabled={revokingId.value === session.id}
                                  className={[
                                    "shrink-0 rounded-full border border-gray-200 px-3.5 py-1.5 text-xs text-gray-600 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-60 dark:border-white/10 dark:text-gray-300 dark:hover:bg-red-500/10 dark:hover:text-red-400",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                  onClick={eventHandler(() =>
                                    revoke(session.id),
                                  )}
                                >
                                  {" "}
                                  {revokingId.value === session.id
                                    ? "Signing out…"
                                    : "Sign out"}{" "}
                                </button>{" "}
                              </>
                            ) : null}{" "}
                          </li>{" "}
                        </>
                      }
                    </React.Fragment>
                  ))}{" "}
                </ul>{" "}
              </div>{" "}
            </>
          ) : null}
        </>
      ),
      exposed: {},
    };
  });
}
