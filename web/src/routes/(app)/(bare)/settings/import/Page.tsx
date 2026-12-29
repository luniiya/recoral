/* @refresh reset */
import React from "react";
import {
  state,
  derived,
  useComponent,
  eventHandler,
  styleObject,
  Anchor,
  textValue,
  Input,
  onMount,
} from "$lib/reactivity";
import BackButton from "$lib/components/BackButton";
import Confetti from "$lib/components/Confetti";
import RecoralColoredLogo from "$lib/components/RecoralColoredLogo";
import StatCard from "$lib/components/StatCard";
import { api } from "$lib/api";
type Step = "format" | "upload" | "confirm" | "progress";
type Format = "takeout" | "recoral";
interface ImportJob {
  id: string;
  status: "processing" | "done" | "failed";
  total: number;
  processed: number;
  imported: number;
  duplicates: number;
  errors: number;
  errorMessages: string[];
  quotaReached: boolean;
  totalDurationSeconds: number;
  transcribedCount: number;
  earliestDate: string | null;
  latestDate: string | null;
}
export type ImportPageHandle = {};
export default function ImportPage(
  __incoming: Record<string, never> & {
    ref?: React.Ref<ImportPageHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    function uploadLog(...args: unknown[]) {
      if (import.meta.env.DEV) console.log("[import]", ...args);
    }
    const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;
    let step = state<Step>("format");
    let format = state<Format | null>(null);
    let selectedFile = state<File | null>(null);
    let dragging = state(false);
    let fileInput = state<HTMLInputElement | undefined>();
    let uploadError = state("");
    let uploadProgress = state(0);
    let job = state<ImportJob | null>(null);
    let pollHandle: ReturnType<typeof setInterval> | null = null;
    // True while the archive itself is still being sent: closing the tab
    // then would throw the upload away, so the browser asks first. (Once
    // the server has it, the import keeps running without this page.)
    let uploading = state(false);
    let disposed = false;
    onMount(() => {
      disposed = false;
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (!uploading.value) return;
        event.preventDefault();
        event.returnValue = "";
      };
      window.addEventListener("beforeunload", onBeforeUnload);
      return () => {
        disposed = true;
        window.removeEventListener("beforeunload", onBeforeUnload);
        if (pollHandle) clearInterval(pollHandle);
        pollHandle = null;
      };
    });
    function chooseFormat(chosen: Format) {
      format.value = chosen;
      step.value = "upload";
    }
    function onFileSelected(event: Event) {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (file) {
        selectedFile.value = file;
        step.value = "confirm";
      }
      (event.target as HTMLInputElement).value = "";
    }
    function onDrop(event: DragEvent) {
      event.preventDefault();
      dragging.value = false;
      const file = event.dataTransfer?.files[0];
      if (file) {
        selectedFile.value = file;
        step.value = "confirm";
      }
    }
    function formatBytes(bytes: number) {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    function formatDurationStat(totalSeconds: number) {
      const hours = Math.floor(totalSeconds / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      if (hours > 0) return `${hours}h ${minutes}m`;
      if (minutes > 0) return `${minutes}m`;
      return `${Math.round(totalSeconds)}s`;
    }
    function formatDateStat(iso: string) {
      return new Date(iso).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
    async function confirmImport() {
      if (!selectedFile.value || !format.value) return;
      uploadError.value = "";
      uploadProgress.value = 0;
      step.value = "progress";
      uploadLog("starting upload", {
        format: format.value,
        name: selectedFile.value.name,
        size: selectedFile.value.size,
        type: selectedFile.value.type,
        baseUrl: api.baseUrl || "(same-origin)",
      });
      const form = new FormData();
      form.append("file", selectedFile.value);
      const startedAt = Date.now();
      let res: Response;
      uploading.value = true;
      try {
        res = await api.uploadWithProgress(
          `/api/import/${format.value}`,
          form,
          {
            onProgress: (fraction) => (uploadProgress.value = fraction),
            signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
          },
        );
        uploadLog(`response after ${Date.now() - startedAt}ms`, {
          status: res.status,
          ok: res.ok,
        });
      } catch (err) {
        uploadLog(`request threw after ${Date.now() - startedAt}ms`, err);
        uploadError.value =
          (err as Error).name === "TimeoutError"
            ? "Upload timed out. The file may be too large, or the connection dropped. Check your network and try again."
            : "Upload failed. Check your connection and try again.";
        step.value = "confirm";
        return;
      } finally {
        uploading.value = false;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        uploadLog("non-ok response body", body);
        uploadError.value = body.error ?? "Something went wrong";
        step.value = "confirm";
        return;
      }
      const { jobId } = await res.json();
      uploadLog("upload accepted, job started", jobId);
      pollJob(jobId);
    }
    function pollJob(jobId: string) {
      uploadLog("poll starting", jobId);
      if (pollHandle) clearInterval(pollHandle);
      pollHandle = null;
      // Left the page while the upload was finishing: nothing to show it on.
      if (disposed) return;
      // Same silent-indefinite-wait failure mode as the upload itself can hit
      // here too, just later: if the connection drops after the job already
      // started, a bare `if (!res.ok) return` polled forever with nothing ever
      // telling the user. A run of failed polls (not just one, a single blip
      // shouldn't trip this) now surfaces as a real error instead.
      let consecutiveFailures = 0;
      pollHandle = setInterval(async () => {
        let res: Response;
        try {
          res = await api.fetch(`/api/import/${format.value}/${jobId}`, {
            credentials: "include",
          });
        } catch {
          consecutiveFailures++;
          if (consecutiveFailures >= 30 && pollHandle) {
            clearInterval(pollHandle);
            pollHandle = null;
            uploadError.value =
              "Lost connection while importing. The import may still be running on the server, check back later.";
            step.value = "confirm";
          }
          return;
        }
        if (!res.ok) {
          consecutiveFailures++;
          if (consecutiveFailures >= 30 && pollHandle) {
            clearInterval(pollHandle);
            pollHandle = null;
            uploadError.value =
              "Lost connection while importing. The import may still be running on the server, check back later.";
            step.value = "confirm";
          }
          return;
        }
        consecutiveFailures = 0;
        job.value = await res.json();
        uploadLog("poll tick", job.value);
        if (job.value && job.value.status !== "processing" && pollHandle) {
          uploadLog("poll finished", job.value.status);
          clearInterval(pollHandle);
          pollHandle = null;
        }
      }, 1000);
    }
    function startOver() {
      step.value = "format";
      format.value = null;
      selectedFile.value = null;
      job.value = null;
      uploadError.value = "";
    }
    let doneSummary = derived(() => {
      if (!job.value) return "";
      let text = `Done. Imported ${job.value.imported}`;
      if (job.value.duplicates > 0) {
        text += `, skipped ${job.value.duplicates} duplicate${job.value.duplicates === 1 ? "" : "s"}`;
      }
      if (job.value.errors > 0) text += `, ${job.value.errors} failed`;
      return `${text}.`;
    });
    return {
      render: () => (
        <>
          {" "}
          <>
            {" "}
            <title>{"recoral - Import data"}</title>{" "}
          </>{" "}
          <div className={["mx-auto max-w-xl"].filter(Boolean).join(" ")}>
            {" "}
            <div
              className={["mb-6 flex items-center gap-3"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              {step.value === "format" ? (
                <>
                  {" "}
                  <BackButton
                    href={"/settings"}
                    label={"Back to settings"}
                  />{" "}
                </>
              ) : (
                <>
                  {step.value !== "progress" ? (
                    <>
                      {" "}
                      <BackButton
                        onclick={() =>
                          (step.value =
                            step.value === "confirm" ? "upload" : "format")
                        }
                      />{" "}
                    </>
                  ) : null}
                </>
              )}{" "}
              <h1
                className={[
                  "text-lg font-semibold text-gray-900 dark:text-gray-100",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {"Import data"}
              </h1>{" "}
            </div>{" "}
            {step.value === "format" ? (
              <>
                {" "}
                <p
                  className={["mb-4 text-sm text-gray-500 dark:text-gray-400"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {"What would you like to import?"}
                </p>{" "}
                <div
                  className={["flex flex-col gap-3"].filter(Boolean).join(" ")}
                >
                  {" "}
                  <button
                    className={[
                      "card flex w-full items-center gap-4 p-4 text-left transition hover:bg-gray-50 dark:hover:bg-white/5",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(() => chooseFormat("recoral"))}
                  >
                    {" "}
                    <div
                      className={[
                        "flex size-10 shrink-0 items-center justify-center",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <RecoralColoredLogo size={"size-9"} />{" "}
                    </div>{" "}
                    <div
                      className={["min-w-0 flex-1"].filter(Boolean).join(" ")}
                    >
                      {" "}
                      <p
                        className={[
                          "text-sm font-medium text-gray-900 dark:text-gray-100",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"recoral export"}
                      </p>{" "}
                      <p
                        className={["text-sm text-gray-500 dark:text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"A backup made with recoral's own Export button"}
                      </p>{" "}
                    </div>{" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"1.8"}
                      className={[
                        "size-4 shrink-0 text-gray-300 dark:text-gray-600",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        d={"M9 18l6-6-6-6"}
                      ></path>{" "}
                    </svg>{" "}
                  </button>{" "}
                  <button
                    className={[
                      "card flex w-full items-center gap-4 p-4 text-left transition hover:bg-gray-50 dark:hover:bg-white/5",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(() => chooseFormat("takeout"))}
                  >
                    {" "}
                    <div
                      className={[
                        "flex size-10 shrink-0 items-center justify-center",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <img
                        src={"/google-recorder.svg"}
                        alt={""}
                        className={["size-9"].filter(Boolean).join(" ")}
                      />{" "}
                    </div>{" "}
                    <div
                      className={["min-w-0 flex-1"].filter(Boolean).join(" ")}
                    >
                      {" "}
                      <p
                        className={[
                          "text-sm font-medium text-gray-900 dark:text-gray-100",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"Google Takeout"}
                      </p>{" "}
                      <p
                        className={["text-sm text-gray-500 dark:text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {"Google Recorder's data export"}
                      </p>{" "}
                    </div>{" "}
                    <svg
                      viewBox={"0 0 24 24"}
                      fill={"none"}
                      stroke={"currentColor"}
                      strokeWidth={"1.8"}
                      className={[
                        "size-4 shrink-0 text-gray-300 dark:text-gray-600",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <path
                        strokeLinecap={"round"}
                        strokeLinejoin={"round"}
                        d={"M9 18l6-6-6-6"}
                      ></path>{" "}
                    </svg>{" "}
                  </button>{" "}
                </div>{" "}
              </>
            ) : (
              <>
                {step.value === "upload" ? (
                  <>
                    {" "}
                    <p
                      className={[
                        "mb-4 text-sm text-gray-500 dark:text-gray-400",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      {format.value === "takeout" ? (
                        <>
                          {" Upload the "}
                          <code>{".zip"}</code>
                          {" file Google emailed you from Takeout. "}
                        </>
                      ) : (
                        <>
                          {" Upload a "}
                          <code>{".zip"}</code>
                          {
                            " file exported from recoral's own Settings > Export. "
                          }
                        </>
                      )}{" "}
                    </p>{" "}
                    <button
                      type={"button"}
                      aria-label={"Import drop zone, click or drop a file here"}
                      className={[
                        "flex w-full cursor-pointer flex-col items-center rounded-xl border-2 border-dashed text-center transition\n\t\t\t\t" +
                          textValue(
                            dragging.value
                              ? "border-accent-400 bg-accent-50 dark:bg-accent-500/10"
                              : "border-gray-200 dark:border-white/10",
                          ),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={
                        {
                          ...styleObject(
                            "padding-top: 96px; padding-bottom: 96px; padding-left: 40px; padding-right: 40px; gap: 14px;",
                          ),
                        } as React.CSSProperties
                      }
                      onClick={eventHandler(() => fileInput.value?.click())}
                      onDragOver={eventHandler((e) => {
                        e.preventDefault();
                        dragging.value = true;
                      })}
                      onDragLeave={eventHandler(() => (dragging.value = false))}
                      onDrop={eventHandler(onDrop)}
                    >
                      {" "}
                      <svg
                        width={"32"}
                        height={"32"}
                        viewBox={"0 0 24 24"}
                        fill={"none"}
                        stroke={"currentColor"}
                        strokeWidth={"1.5"}
                        className={["shrink-0 text-gray-300 dark:text-gray-600"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={
                            "M12 16V4m0 0 4 4m-4-4-4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"
                          }
                        ></path>{" "}
                      </svg>{" "}
                      <p
                        className={["text-sm text-gray-500 dark:text-gray-400"]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {" Drag your Takeout "}
                        <code>{".zip"}</code>
                        {" here, or "}
                        <span
                          className={["text-accent-600 dark:text-accent-400"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {"choose a file"}
                        </span>{" "}
                      </p>{" "}
                    </button>{" "}
                    <Input
                      type={"file"}
                      accept={".zip"}
                      className={["hidden"].filter(Boolean).join(" ")}
                      ref={__scope.ref(10673, (__el) => {
                        fileInput.value = __el ?? undefined;
                      })}
                      onNativeChange={eventHandler(onFileSelected)}
                    />{" "}
                  </>
                ) : (
                  <>
                    {step.value === "confirm" && selectedFile.value ? (
                      <>
                        {" "}
                        <p
                          className={[
                            "mb-4 text-sm text-gray-500 dark:text-gray-400",
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {"Ready to import this file?"}
                        </p>{" "}
                        <div
                          className={["card mb-4 flex items-center gap-3 p-4"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <svg
                            viewBox={"0 0 24 24"}
                            fill={"none"}
                            stroke={"currentColor"}
                            strokeWidth={"1.5"}
                            className={["size-6 shrink-0 text-gray-400"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <path
                              strokeLinecap={"round"}
                              strokeLinejoin={"round"}
                              d={
                                "M9 12.75L11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                              }
                            ></path>{" "}
                          </svg>{" "}
                          <div
                            className={["min-w-0 flex-1"]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {" "}
                            <p
                              className={[
                                "truncate text-sm font-medium text-gray-900 dark:text-gray-100",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {selectedFile.value.name}
                            </p>{" "}
                            <p
                              className={["text-xs text-gray-400"]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {formatBytes(selectedFile.value.size)}
                            </p>{" "}
                          </div>{" "}
                        </div>{" "}
                        {uploadError.value ? (
                          <>
                            {" "}
                            <p
                              className={[
                                "mb-4 text-sm text-red-600 dark:text-red-400",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {uploadError.value}
                            </p>{" "}
                          </>
                        ) : null}{" "}
                        <div
                          className={["flex gap-2"].filter(Boolean).join(" ")}
                        >
                          {" "}
                          <button
                            className={[
                              "rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onClick={eventHandler(confirmImport)}
                          >
                            {" Confirm import "}
                          </button>{" "}
                          <button
                            className={[
                              "rounded-full px-4 py-2 text-sm font-medium text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            onClick={eventHandler(
                              () => (step.value = "upload"),
                            )}
                          >
                            {" Choose a different file "}
                          </button>{" "}
                        </div>{" "}
                      </>
                    ) : (
                      <>
                        {step.value === "progress" ? (
                          <>
                            {" "}
                            <div
                              className={["card p-6"].filter(Boolean).join(" ")}
                            >
                              {" "}
                              {!job.value ||
                              job.value.status === "processing" ? (
                                <>
                                  {" "}
                                  <div
                                    className={[
                                      "mb-2 flex items-center justify-between text-sm text-gray-700 dark:text-gray-300",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {" "}
                                    <span>
                                      {job.value ? "Importing…" : "Uploading…"}
                                    </span>{" "}
                                    {job.value ? (
                                      <>
                                        {" "}
                                        <span
                                          className={["tabular-nums"]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {job.value.processed}
                                          {" / "}
                                          {job.value.total}
                                        </span>{" "}
                                      </>
                                    ) : (
                                      <>
                                        {" "}
                                        <span
                                          className={["tabular-nums"]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {Math.round(
                                            uploadProgress.value * 100,
                                          )}
                                          {"%"}
                                        </span>{" "}
                                      </>
                                    )}{" "}
                                  </div>{" "}
                                  <div
                                    className={[
                                      "h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {" "}
                                    <div
                                      className={[
                                        "h-full rounded-full bg-accent-500 transition-[width]",
                                      ]
                                        .filter(Boolean)
                                        .join(" ")}
                                      style={
                                        {
                                          width:
                                            textValue(
                                              job.value
                                                ? job.value.total
                                                  ? (job.value.processed /
                                                      job.value.total) *
                                                    100
                                                  : 0
                                                : uploadProgress.value * 100,
                                            ) + "%",
                                        } as React.CSSProperties
                                      }
                                    ></div>{" "}
                                  </div>{" "}
                                </>
                              ) : (
                                <>
                                  {job.value.status === "done" ? (
                                    <>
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
                                        <span
                                          className={["text-4xl"]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {"🎉"}
                                        </span>{" "}
                                        <h2
                                          className={[
                                            "text-lg font-semibold text-gray-900 dark:text-gray-100",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {"Import complete!"}
                                        </h2>{" "}
                                        <p
                                          className={[
                                            "text-sm text-gray-500 dark:text-gray-400",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {doneSummary.value}
                                        </p>{" "}
                                      </div>{" "}
                                      {job.value.imported > 0 ? (
                                        <>
                                          {" "}
                                          <div
                                            className={[
                                              "grid grid-cols-2 gap-3",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            {" "}
                                            <StatCard
                                              value={job.value.imported}
                                              label={"recordings rescued"}
                                            />{" "}
                                            <StatCard
                                              value={formatDurationStat(
                                                job.value.totalDurationSeconds,
                                              )}
                                              label={"of you, now safe forever"}
                                            />{" "}
                                            {job.value.transcribedCount > 0 ? (
                                              <>
                                                {" "}
                                                <StatCard
                                                  value={
                                                    job.value.transcribedCount
                                                  }
                                                  label={
                                                    "already had a transcript"
                                                  }
                                                />{" "}
                                              </>
                                            ) : null}{" "}
                                            {job.value.earliestDate &&
                                            job.value.latestDate ? (
                                              <>
                                                {" "}
                                                <div
                                                  className={[
                                                    "rounded-xl bg-accent-50 p-4 text-center dark:bg-accent-500/10",
                                                  ]
                                                    .filter(Boolean)
                                                    .join(" ")}
                                                >
                                                  {" "}
                                                  <p
                                                    className={[
                                                      "flex items-center justify-center gap-1.5 text-sm font-semibold text-accent-600 dark:text-accent-400",
                                                    ]
                                                      .filter(Boolean)
                                                      .join(" ")}
                                                  >
                                                    {" "}
                                                    <span>
                                                      {formatDateStat(
                                                        job.value.earliestDate,
                                                      )}
                                                    </span>{" "}
                                                    <svg
                                                      viewBox={"0 0 24 24"}
                                                      fill={"none"}
                                                      stroke={"currentColor"}
                                                      strokeWidth={"2"}
                                                      className={[
                                                        "size-3.5 shrink-0",
                                                      ]
                                                        .filter(Boolean)
                                                        .join(" ")}
                                                    >
                                                      {" "}
                                                      <path
                                                        strokeLinecap={"round"}
                                                        strokeLinejoin={"round"}
                                                        d={
                                                          "M4 12h16m0 0-5-5m5 5-5 5"
                                                        }
                                                      ></path>{" "}
                                                    </svg>{" "}
                                                    <span>
                                                      {formatDateStat(
                                                        job.value.latestDate,
                                                      )}
                                                    </span>{" "}
                                                  </p>{" "}
                                                  <p
                                                    className={[
                                                      "text-xs text-gray-500 dark:text-gray-400",
                                                    ]
                                                      .filter(Boolean)
                                                      .join(" ")}
                                                  >
                                                    {"oldest to newest"}
                                                  </p>{" "}
                                                </div>{" "}
                                              </>
                                            ) : null}{" "}
                                            {job.value.duplicates > 0 ? (
                                              <>
                                                {" "}
                                                <StatCard
                                                  value={job.value.duplicates}
                                                  label={
                                                    "already in your library, skipped"
                                                  }
                                                  tone={"gray"}
                                                />{" "}
                                              </>
                                            ) : null}{" "}
                                            {job.value.errors > 0 ? (
                                              <>
                                                {" "}
                                                <StatCard
                                                  value={job.value.errors}
                                                  label={"couldn't be imported"}
                                                  tone={"gray"}
                                                />{" "}
                                              </>
                                            ) : null}{" "}
                                          </div>{" "}
                                        </>
                                      ) : null}{" "}
                                      {job.value.quotaReached ? (
                                        <>
                                          {" "}
                                          <p
                                            className={[
                                              "mt-4 text-sm text-red-600 dark:text-red-400",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            {
                                              " Stopped early: storage quota reached before the whole export could be imported. "
                                            }
                                          </p>{" "}
                                        </>
                                      ) : null}{" "}
                                      <div
                                        className={[
                                          "mt-6 flex justify-center gap-2",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {" "}
                                        <Anchor
                                          href={"/"}
                                          className={[
                                            "rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        >
                                          {" View recordings "}
                                        </Anchor>{" "}
                                        <button
                                          className={[
                                            "rounded-full px-4 py-2 text-sm font-medium text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5",
                                          ]
                                            .filter(Boolean)
                                            .join(" ")}
                                          onClick={eventHandler(startOver)}
                                        >
                                          {" Import another file "}
                                        </button>{" "}
                                      </div>{" "}
                                    </>
                                  ) : (
                                    <>
                                      {job.value.status === "failed" ? (
                                        <>
                                          {" "}
                                          <p
                                            className={[
                                              "text-sm text-red-600 dark:text-red-400",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                          >
                                            {" Import failed"}
                                            {job.value.errorMessages[0] ? (
                                              <>
                                                {": "}
                                                {job.value.errorMessages[0]}
                                              </>
                                            ) : null}{" "}
                                          </p>{" "}
                                          <button
                                            className={[
                                              "mt-4 rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600",
                                            ]
                                              .filter(Boolean)
                                              .join(" ")}
                                            onClick={eventHandler(startOver)}
                                          >
                                            {" Try again "}
                                          </button>{" "}
                                        </>
                                      ) : null}
                                    </>
                                  )}
                                </>
                              )}{" "}
                            </div>{" "}
                          </>
                        ) : null}
                      </>
                    )}
                  </>
                )}
              </>
            )}{" "}
          </div>
        </>
      ),
      exposed: {},
    };
  });
}
