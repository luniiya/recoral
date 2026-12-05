/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  onMount,
  useComponent,
  textValue,
} from "$lib/reactivity";
import { APP_VERSION } from "@recoral/shared";
import { api } from "$lib/api";
import { auth } from "$lib/auth";
import { readLocalCache, writeLocalCache } from "$lib/localCache";
import { isNativePlatform } from "$lib/platform";
import { vimZone } from "$lib/vimZone";
import { isNewer } from "$lib/about";
interface CachedStatus {
  serverOnline: boolean;
  version: string;
  usedBytes: number;
  limitMb: number | null;
  latest?: { version: string; url: string } | null;
}
export type ServerStatusHandle = {};
export default function ServerStatus(
  __incoming: Record<string, never> & {
    ref?: React.Ref<ServerStatusHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    const CACHE_KEY = "recoral_cached_server_status";
    const cached = readLocalCache<CachedStatus | null>(CACHE_KEY, null);
    let version = state(cached?.version ?? "");
    let serverOnline = state<boolean | null>(cached?.serverOnline ?? null);
    let usedBytes = state(cached?.usedBytes ?? 0);
    let limitMb = state<number | null>(cached?.limitMb ?? null);
    // Newest GitHub release, as the server last saw it (server/src/updates.ts).
    let latest = state<{ version: string; url: string } | null>(cached?.latest ?? null);
    // The phone app is what the user updates on Android; on the web it's
    // the server (a docker pull).
    let update = derived(() => {
      const l = latest.value;
      const current = isNativePlatform() ? APP_VERSION : version.value;
      return l && current && isNewer(l.version, current) ? l : null;
    });
    let usedGb = derived(() => usedBytes.value / 1024 ** 3);
    let limitGb = derived(() =>
      limitMb.value !== null ? limitMb.value / 1024 : null,
    );
    let usedPercent = derived(() =>
      limitGb.value !== null && limitGb.value > 0
        ? Math.min(100, (usedGb.value / limitGb.value) * 100)
        : 0,
    );
    function persist() {
      writeLocalCache<CachedStatus>(CACHE_KEY, {
        serverOnline: serverOnline.value ?? false,
        version: version.value,
        usedBytes: usedBytes.value,
        limitMb: limitMb.value,
        latest: latest.value,
      });
    }
    onMount(async () => {
      // Bounded: otherwise an unreachable server leaves this dot showing
      // stale cached state for however long the OS network stack takes to
      // give up on its own (observed anywhere from milliseconds to minutes),
      // defeating the point of an at-a-glance status indicator.
      try {
        const res = await api.fetch("/api/health", {
          signal: AbortSignal.timeout(8000),
        });
        serverOnline.value = res.ok;
        if (res.ok) {
          const health = await res.json();
          version.value = health.version;
          latest.value = health.latest ?? null;
        }
      } catch {
        serverOnline.value = false;
      }
      try {
        const storageRes = await api.fetch("/api/storage", {
          credentials: "include",
          signal: AbortSignal.timeout(8000),
        });
        if (storageRes.ok) {
          const usage = await storageRes.json();
          usedBytes.value = usage.usedBytes;
          limitMb.value = usage.limitMb;
        }
      } catch {
        // Keep whatever storage numbers were last cached.
      }
      persist();
    });
    return {
      render: () => (
        <>
          {" "}
          {auth.user ? (
            <>
              {" "}
              <div
                className={["mb-3 rounded-lg bg-gray-100 p-3 dark:bg-white/5"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <p
                  className={["mb-1.5 text-xs text-gray-600 dark:text-gray-300"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {limitGb.value !== null ? (
                    <>
                      {" "}
                      {usedGb.value.toFixed(1)}
                      {" GB of "}
                      {limitGb.value.toFixed(1)}
                      {" GB used "}
                    </>
                  ) : (
                    <>
                      {" "}
                      {usedGb.value.toFixed(1)}
                      {" GB used, unlimited "}
                    </>
                  )}{" "}
                </p>{" "}
                <div
                  className={[
                    "h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <div
                    className={["h-full rounded-full bg-accent-500"]
                      .filter(Boolean)
                      .join(" ")}
                    style={
                      {
                        width: textValue(usedPercent.value) + "%",
                      } as React.CSSProperties
                    }
                  ></div>{" "}
                </div>{" "}
              </div>{" "}
            </>
          ) : null}{" "}
          <div
            className={[
              "flex items-center justify-between px-1 text-xs text-gray-600 dark:text-gray-300",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {" "}
            {vimZone.enabled ? (
              <>
                {" "}
                {/*  The easter egg, on purpose: this is meant to look like it crashed in
                                 from a completely different, un-flat, un-neutral UI (the real vim
                                 logo, real vim's own default Normal-mode statusline green), not
                                 blend in with the rest of this row.  */}{" "}
                <span
                  className={["flex items-center gap-1.5"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <svg
                    viewBox={"0 0 32 32"}
                    className={["size-4 shrink-0"].filter(Boolean).join(" ")}
                  >
                    {" "}
                    <path
                      fill={"#159532"}
                      d={
                        "m 15.999564,1.0000138 c -0.785749,0 -1.572023,0.2928722 -2.15939,0.8802248 L 1.8802118,13.841534 c -1.17473393,1.174704 -1.17306751,3.140583 0.00171,4.315288 L 13.841888,30.118117 c 1.174734,1.174706 3.142365,1.176372 4.317099,0.0017 L 30.11895,18.158537 c 1.174733,-1.174705 1.174734,-3.142267 0,-4.316972 L 18.158956,1.8802386 C 17.571589,1.2928861 16.785314,1.0000138 15.999564,1.0000138 Z"
                      }
                    ></path>{" "}
                    <path
                      fill={"#e4e4e4"}
                      fillRule={"evenodd"}
                      d={
                        "M 4.5,4 C 3.669,4 3,4.669 3,5.5 3,6.331 3.669,7 4.5,7 L 5,7 5,24 c 0.00105,2.671911 3.2311099,4.009763 5.121094,2.121094 C 16.510863,19.531437 23.205176,13.215584 29.539062,6.5820312 29.822998,6.3094163 30,5.9265282 30,5.5 30,4.669 29.331,4 28.5,4 l -7,0 C 20.669,4 20,4.669 20,5.5 c 0,0.6123441 0.365014,1.1355819 0.888672,1.3691406 L 11,16.757812 11,7 11.5,7 C 12.331,7 13,6.331 13,5.5 13,4.669 12.331,4 11.5,4 Z"
                      }
                    ></path>{" "}
                  </svg>{" "}
                  <span
                    className={[
                      "font-mono text-[11px] font-bold text-green-600 dark:text-green-500",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {"NORMAL"}
                  </span>{" "}
                </span>{" "}
              </>
            ) : (
              <>
                {" "}
                <span
                  className={["flex items-center gap-1.5"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <span
                    className={[
                      "size-1.5 rounded-full " +
                        textValue(
                          serverOnline.value ? "bg-green-500" : "bg-red-500",
                        ),
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  ></span>{" "}
                  {serverOnline.value
                    ? "Server online"
                    : "Server unreachable"}{" "}
                </span>{" "}
              </>
            )}{" "}
            <span
              className={["flex items-center gap-2"].filter(Boolean).join(" ")}
            >
              {" "}
              {update.value ? (
                <a
                  href={update.value.url}
                  target="_blank"
                  rel="noreferrer"
                  title={`recoral v${update.value.version} is out`}
                  className="animate-pop-in rounded-full bg-accent-500/15 px-2 py-0.5 text-[10px] font-semibold text-accent-700 transition hover:bg-accent-500/25 dark:text-accent-300"
                >
                  {"Update available"}
                </a>
              ) : null}{" "}
              {version.value ? (
                <>
                  <span>
                    {"v"}
                    {version.value}
                  </span>
                </>
              ) : null}{" "}
              {isNativePlatform() ? (
                <>
                  {" "}
                  <span
                    className={[
                      "rounded-full bg-accent-500 px-2 py-0.5 text-[10px] font-semibold text-white",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" v"}
                    {APP_VERSION}
                    {" (app) "}
                  </span>{" "}
                </>
              ) : null}{" "}
            </span>{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
