/* @refresh reset */
import React from "react";
import { state, useComponent, eventHandler, Anchor } from "$lib/reactivity";
import BackButton from "$lib/components/BackButton";
import Confetti from "$lib/components/Confetti";
import StatCard from "$lib/components/StatCard";
import { api } from "$lib/api";
interface ExportStats {
  recordingCount: number;
  tagCount: number;
  totalDurationSeconds: number;
}
export type ExportPageHandle = {};
export default function ExportPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<ExportPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let downloading = state(false);
    let done = state(false);
    let error = state("");
    let stats = state<ExportStats | null>(null);
    function formatDurationStat(totalSeconds: number) {
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      if (hours > 0) return `${hours}h ${minutes}m`;
      if (minutes > 0) return `${minutes}m`;
      return `${Math.round(totalSeconds)}s`;
    }
    async function download() {
      error.value = "";
      downloading.value = true;
      try {
        const [exportRes, statsRes] = await Promise.all([
          api.fetch("/api/export", { credentials: "include" }),
          api.fetch("/api/export/stats", { credentials: "include" }),
        ]);
        if (!exportRes.ok) throw new Error("Something went wrong");
        const disposition = exportRes.headers.get("Content-Disposition") ?? "";
        const match = disposition.match(/filename="([^"]+)"/);
        const filename = match?.[1] ?? "recoral-export.zip";
        const blob = await exportRes.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        if (statsRes.ok) stats.value = await statsRes.json();
        done.value = true;
      } catch (err) {
        error.value = (err as Error).message;
      } finally {
        downloading.value = false;
      }
    }
    function startOver() {
      done.value = false;
      stats.value = null;
    }
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Export data"}</title>{" "}
          </>{" "}
          <div className={["mx-auto max-w-xl"].filter(Boolean).join(" ")}>
            {" "}
            <div
              className={["mb-6 flex items-center gap-3"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <BackButton href={"/settings"} label={"Back to settings"} />{" "}
              <h1
                className={[
                  "text-lg font-semibold text-gray-900 dark:text-gray-100",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {"Export data"}
              </h1>{" "}
            </div>{" "}
            {!done.value ? (
              <>
                {" "}
                <div
                  className={["card flex flex-col gap-3 p-6"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <p
                    className={["text-sm text-gray-600 dark:text-gray-300"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" Downloads your whole recoral library as one "}
                    <code>{".zip"}</code>
                    {
                      " file: every recording's audio, title, description, tags (with their colors), favourite/archived state, and transcript if it has one. "
                    }
                  </p>{" "}
                  <p
                    className={["text-sm text-gray-600 dark:text-gray-300"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {
                      " Anything sitting in your Bin is left out. This is a backup of your active library, not a way to bring back recordings you've already deleted. "
                    }
                  </p>{" "}
                  <p
                    className={["text-sm text-gray-600 dark:text-gray-300"]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" The file can be brought straight back in through "}
                    <Anchor
                      href={"/settings/import"}
                      className={[
                        "text-accent-600 hover:underline dark:text-accent-400",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {"Import"}
                    </Anchor>
                    {
                      ", either on this server or a different recoral server entirely, and into this account or a different one. "
                    }
                  </p>{" "}
                </div>{" "}
                {error.value ? (
                  <>
                    {" "}
                    <p
                      className={["mt-4 text-sm text-red-600 dark:text-red-400"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {error.value}
                    </p>{" "}
                  </>
                ) : null}{" "}
                <div
                  className={["mt-6 flex justify-center"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <button
                    disabled={downloading.value}
                    className={[
                      "relative flex items-center gap-2 rounded-full bg-accent-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-90",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(download)}
                  >
                    {" "}
                    {downloading.value ? (
                      <>
                        {" "}
                        <span
                          className={[
                            "size-4.5 shrink-0 animate-spin rounded-full border-2 border-white/30 border-t-white",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        ></span>
                        {" Preparing your download… "}
                      </>
                    ) : (
                      <>
                        {" "}
                        <svg
                          viewBox={"0 0 24 24"}
                          fill={"none"}
                          stroke={"currentColor"}
                          strokeWidth={"1.8"}
                          className={["size-4.5"].filter(Boolean).join(" ")}
                        >
                          {" "}
                          <path
                            strokeLinecap={"round"}
                            strokeLinejoin={"round"}
                            d={
                              "M12 4v12m0 0 4-4m-4 4-4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"
                            }
                          ></path>{" "}
                        </svg>
                        {" Download export "}
                      </>
                    )}{" "}
                  </button>{" "}
                </div>{" "}
              </>
            ) : (
              <>
                {" "}
                <div className={["card p-6"].filter(Boolean).join(" ")}>
                  {" "}
                  <Confetti />{" "}
                  <div
                    className={[
                      "flex flex-col items-center gap-1 pb-4 text-center",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {" "}
                    <span className={["text-4xl"].filter(Boolean).join(" ")}>
                      {"🎉"}
                    </span>{" "}
                    <h2
                      className={[
                        "text-lg font-semibold text-gray-900 dark:text-gray-100",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {"Export complete!"}
                    </h2>{" "}
                    <p
                      className={["text-sm text-gray-500 dark:text-gray-400"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {
                        "Your download should already be sitting in your browser's downloads."
                      }
                    </p>{" "}
                  </div>{" "}
                  {stats.value ? (
                    <>
                      {" "}
                      <div
                        className={["grid grid-cols-2 gap-3"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <StatCard
                          value={stats.value.recordingCount}
                          label={"recordings backed up"}
                        />{" "}
                        <StatCard
                          value={formatDurationStat(
                            stats.value.totalDurationSeconds,
                          )}
                          label={"of you, now safe forever"}
                        />{" "}
                        {stats.value.tagCount > 0 ? (
                          <>
                            {" "}
                            <StatCard
                              value={stats.value.tagCount}
                              label={"tags included"}
                            />{" "}
                          </>
                        ) : null}{" "}
                      </div>{" "}
                    </>
                  ) : null}{" "}
                  <div
                    className={["mt-6 flex gap-2"].filter(Boolean).join(" ")}
                  >
                    {" "}
                    <Anchor
                      href={"/settings"}
                      className={[
                        "rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" Back to settings "}
                    </Anchor>{" "}
                    <button
                      className={[
                        "rounded-full px-4 py-2 text-sm font-medium text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(startOver)}
                    >
                      {" Export again "}
                    </button>{" "}
                  </div>{" "}
                </div>{" "}
              </>
            )}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
