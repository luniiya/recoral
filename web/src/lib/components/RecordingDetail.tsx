/* @refresh reset */
import { toastStore } from "$lib/toast";
import React from "react";
import {
  state,
  derived,
  reactiveEffect,
  prop,
  useComponent,
  eventHandler,
  styleObject,
  textValue,
  Input,
} from "$lib/reactivity";
import type { ExportFormat, Tag } from "@recoral/shared";
import { fadeInAndPlay, fadeOutAndPause } from "$lib/audioFade";
import AudioPlayer from "./AudioPlayer";
import ConfirmDialog from "./ConfirmDialog";
import Dialog from "./Dialog";
import { onboarding } from "$lib/onboarding";
import { segmentedIndicator } from "$lib/motion";
import ExportFormatDialog from "./ExportFormatDialog";
import FadeScroll from "./FadeScroll";
import TagChip from "./TagChip";
import TagChips from "./TagChips";
import TagRemoveConfirm from "./TagRemoveConfirm";
import Waveform from "./Waveform";
import { formatTimestamp, recordingDisplayTitle } from "$lib/format";
import { isNativePlatform } from "$lib/platform";
import type { DisplayRecording } from "$lib/recordings";
import { recordingsStore } from "$lib/recordings";
import { tagsStore } from "$lib/tags";
import {
  parentTag,
  tagBreadcrumb,
  visibleTags as computeVisibleTags,
} from "$lib/tagPath";
import { useEscapeToClose } from "$lib/vimEscapeToClose";
import StatusBarSpacer from "./StatusBarSpacer";
import VoiceGraph from "./VoiceGraph";
import RecordingEditor from "./RecordingEditor";
import { voicePreference } from "$lib/voicePreference";
interface Props {
  recording: DisplayRecording;
  onclose: () => void;
}
export type RecordingDetailHandle = {
  handleClose: (...args: any[]) => any;
  togglePlayback: (...args: any[]) => any;
};
export default function RecordingDetail(
  __incoming: Props & {
    ref?: React.Ref<RecordingDetailHandle>;
  },
) {
  return useComponent(__incoming, (__props, __scope) => {
    let recording = prop<Props["recording"]>(
        __props,
        "recording",
        undefined,
        false,
      ),
      onclose = prop<Props["onclose"]>(__props, "onclose", undefined, false);
    let isLocal = derived(() => recording.value.syncStatus === "local");
    let hasLocalFile = derived(
      () => !!recordingsStore.localFilePath(recording.value.id),
    );
    // Progress of "Retranscribe > On this phone" for this recording, if
    // it's the one being transcribed on the device right now.
    let phoneJob = derived(() => {
      const job = recordingsStore.phoneTranscription;
      return job && job.id === recording.value.id ? job : null;
    });
    let transcriptBusy = derived(
      () =>
        !!phoneJob.value ||
        (!isLocal.value &&
          (recording.value.transcriptStatus === "pending" ||
            recording.value.transcriptStatus === "processing")),
    );
    let visibleTags = derived(() =>
      computeVisibleTags(recording.value.tagIds, tagsStore.list),
    );
    let activeTab = state<"audio" | "transcription" | "voice">("audio");
    // Which way the tab content slides in: from the side of the tab tapped.
    const TAB_ORDER = ["audio", "transcription", "voice"] as const;
    let tabFrom = state<"left" | "right" | null>(null);
    function setTab(t: "audio" | "transcription" | "voice") {
      if (t === activeTab.value) return;
      tabFrom.value = TAB_ORDER.indexOf(t) > TAB_ORDER.indexOf(activeTab.value) ? "right" : "left";
      activeTab.value = t;
    }
    const tabsIndicator = segmentedIndicator();
    // Turning Voice analysis off in settings while on the tab falls back to Audio.
    reactiveEffect(() => {
      if (activeTab.value === "voice" && !voicePreference.enabled)
        activeTab.value = "audio";
    });
    let tagPickerOpen = state(false);
    let pendingRemoveTag = state<Tag | null>(null);
    let pendingTrash = state(false);
    // Editing happens on the server (it keeps the original), so only for
    // recordings that are uploaded, while online.
    let editing = state(false);
    let canEdit = derived(() => !isLocal.value && !onboarding.isOffline);
    reactiveEffect(() => {
      void recording.value.id;
      editing.value = false;
    });
    function openEditor() {
      playbackEl.value?.pause();
      editing.value = true;
    }
    let pendingRetranscribe = state(false);
    // On the phone, (re)transcribing asks where: on this device (offline
    // Whisper) or on the server. "replace" = there's already a transcript.
    let transcribeChooser = state<"replace" | "new" | null>(null);
    let playbackTime = state(0);
    let playbackPlaying = state(false);
    let playbackEl = state<HTMLAudioElement | undefined>(undefined);
    async function handleClose() {
      if (playbackPlaying.value && playbackEl.value)
        await fadeOutAndPause(playbackEl.value);
      onclose.value();
    }
    function togglePlayback() {
      if (!playbackEl.value) return;
      if (playbackPlaying.value) void fadeOutAndPause(playbackEl.value);
      else void fadeInAndPlay(playbackEl.value);
    }
    function searchByTag(tag: Tag) {
      recordingsStore.setTagFilter(tag.id);
      handleClose();
    }
    let transcribeError = state("");
    let retrying = state(false);
    let downloading = state(false);
    let sharing = state(false);
    let saving = state(false);
    // Which action the "save as" format picker was opened for, if any.
    let exportPicker = state<"download" | "share" | null>(null);
    let copied = state(false);
    let copyTimeout: ReturnType<typeof setTimeout> | null = null;
    function retryTranscription() {
      transcribeError.value = "";
      retrying.value = true;
      recordingsStore
        .retryTranscription(recording.value.id)
        .then((result) => {
          if (result.error) transcribeError.value = result.error;
        })
        .finally(() => (retrying.value = false));
    }
    function requestTranscription(replacing: boolean) {
      if (isNativePlatform()) {
        transcribeChooser.value = replacing ? "replace" : "new";
        return;
      }
      if (replacing) pendingRetranscribe.value = true;
      else retryTranscription();
    }
    function transcribeOnPhone() {
      transcribeError.value = "";
      activeTab.value = "transcription";
      void recordingsStore
        .transcribeOnDevice(recording.value.id)
        .then((result) => {
          if (result.error && result.error !== "Cancelled")
            transcribeError.value = result.error;
        });
    }
    // navigator.clipboard only exists on secure origins (HTTPS/localhost),
    // so over plain HTTP fall back to the legacy selection + execCommand
    // copy, and say so if even that's refused instead of failing silently.
    function legacyCopy(text: string) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        return document.execCommand("copy");
      } catch {
        return false;
      } finally {
        area.remove();
      }
    }
    async function copyTranscript() {
      const text = recording.value.transcript;
      if (!text) return;
      let ok = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          ok = true;
        } catch {
          ok = legacyCopy(text);
        }
      } else {
        ok = legacyCopy(text);
      }
      if (!ok) {
        toastStore.error(
          window.isSecureContext
            ? "Couldn't copy the transcript"
            : "Couldn't copy: the clipboard needs HTTPS. Select the text to copy it instead.",
        );
        return;
      }
      copied.value = true;
      if (copyTimeout) clearTimeout(copyTimeout);
      copyTimeout = setTimeout(() => (copied.value = false), 1500);
    }
    reactiveEffect(() => {
      if (
        recording.value.transcriptStatus !== "pending" &&
        recording.value.transcriptStatus !== "processing"
      )
        return;
      const interval = setInterval(
        () => recordingsStore.refreshOne(recording.value.id),
        3000,
      );
      return () => clearInterval(interval);
    });
    // Phone only: "Keep on this phone" (in the Download picker) caches the
    // file in the app's own storage so it plays with no network; turning it
    // off removes that copy (it streams from the server after that).
    function setKeepOnPhone(keep: boolean) {
      if (downloading.value || isLocal.value) return;
      if (!keep) {
        recordingsStore
          .removeLocalCopies([recording.value.id])
          .then(() => toastStore.show("Removed from this phone"))
          .catch(() => toastStore.error("Couldn't remove it from this phone"));
        return;
      }
      downloading.value = true;
      recordingsStore
        .downloadForOffline(recording.value.id)
        .then(() => toastStore.show("Kept on this phone"))
        .catch((err) => {
          console.error("[RecordingDetail] Failed to keep on this phone:", err);
          toastStore.error("Couldn't download it to this phone");
        })
        .finally(() => (downloading.value = false));
    }
    function downloadRecording() {
      if (saving.value) return;
      // Not uploaded yet: no server copy to convert, save the phone's own
      // file as-is (same as Share does).
      if (isNativePlatform() && isLocal.value) {
        void saveOnPhone(null);
        return;
      }
      exportPicker.value = "download";
    }
    // Phone: a real file in the Downloads folder.
    async function saveOnPhone(format: ExportFormat | null) {
      if (saving.value) return;
      saving.value = true;
      toastStore.show("Saving to Downloads…");
      try {
        const name = await recordingsStore.saveToDownloads(
          recording.value.id,
          recordingDisplayTitle(recording.value),
          format,
        );
        toastStore.show(`Saved to Downloads: ${name}`);
      } catch (err) {
        console.error("[RecordingDetail] Failed to save to Downloads:", err);
        toastStore.error("Couldn't save to Downloads");
      } finally {
        saving.value = false;
      }
    }
    function startDownload(format: ExportFormat) {
      if (isNativePlatform()) {
        void saveOnPhone(format);
        return;
      }
      // No `download` attribute: the server's Content-Disposition already
      // names it "<title>.<ext>", and the attribute would override that
      // with an extensionless name.
      const a = document.createElement("a");
      a.href = recordingsStore.exportUrl(
        recording.value.id,
        recordingDisplayTitle(recording.value),
        format,
      );
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    // Phone: one Share button for both "send to an app" and "save to files"
    // (the dialog asks where, then the format).
    function shareRecording() {
      if (sharing.value || saving.value) return;
      exportPicker.value = "share";
    }
    async function shareAs(format: ExportFormat | null) {
      if (sharing.value) return;
      sharing.value = true;
      try {
        const filePath =
          format === null
            ? recordingsStore.localFilePath(recording.value.id)
            : await recordingsStore.exportForShare(
                recording.value.id,
                recordingDisplayTitle(recording.value),
                format,
              );
        if (!filePath) throw new Error("No local file to share");
        const { Share } = await import("@capacitor/share");
        await Share.share({
          title: recordingDisplayTitle(recording.value),
          files: [filePath],
        });
      } catch (err) {
        console.error("[RecordingDetail] Failed to share recording:", err);
      } finally {
        sharing.value = false;
      }
    }
    reactiveEffect(() => {
      function onKeydown(event: KeyboardEvent) {
        if (!event.shiftKey || event.key.toLowerCase() !== "d") return;
        const target = event.target as HTMLElement;
        if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
        event.preventDefault();
        downloadRecording();
      }
      window.addEventListener("keydown", onKeydown);
      return () => window.removeEventListener("keydown", onKeydown);
    });
    // While editing, Escape belongs to the editor (clears the selection or a
    // confirm); closing the panel there would throw the edits away.
    useEscapeToClose(
      () => {
        if (!editing.value) void handleClose();
      },
      { skipWhileTyping: true },
    );
    return {
      render: () => (
        <>
          {" "}
          <div className={["flex h-full flex-col"].filter(Boolean).join(" ")}>
            {" "}
            <div className={["md:hidden"].filter(Boolean).join(" ")}>
              {" "}
              <StatusBarSpacer />{" "}
            </div>{" "}
            <div
              className={["flex items-center justify-between px-5 py-3"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <button
                aria-label={"Close"}
                className={[
                  "flex size-8 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/5",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={eventHandler(handleClose)}
              >
                {" "}
                <svg
                  viewBox={"0 0 24 24"}
                  fill={"none"}
                  stroke={"currentColor"}
                  strokeWidth={"1.8"}
                  className={["size-4 md:hidden"].filter(Boolean).join(" ")}
                >
                  {" "}
                  <path
                    strokeLinecap={"round"}
                    strokeLinejoin={"round"}
                    d={"M15 18l-6-6 6-6"}
                  ></path>{" "}
                </svg>{" "}
                <svg
                  viewBox={"0 0 24 24"}
                  fill={"none"}
                  stroke={"currentColor"}
                  strokeWidth={"1.8"}
                  className={["hidden size-4 md:block"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  <path
                    strokeLinecap={"round"}
                    strokeLinejoin={"round"}
                    d={"M18 6 6 18M6 6l12 12"}
                  ></path>{" "}
                </svg>{" "}
              </button>{" "}
              <div
                className={["flex items-center gap-1"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {!isLocal.value && !isNativePlatform() ? (
                  <>
                    {" "}
                    <button
                      aria-label={
                        recording.value.favorite ? "Unfavourite" : "Favourite"
                      }
                      title={
                        recording.value.favorite ? "Unfavourite" : "Favourite"
                      }
                      className={[
                        "flex size-8 items-center justify-center rounded-full transition hover:bg-gray-100 dark:hover:bg-white/5\n\t\t\t\t\t\t" +
                          textValue(
                            recording.value.favorite
                              ? "text-accent-500"
                              : "text-gray-400 hover:text-accent-500",
                          ),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() =>
                        recordingsStore.toggleFavorite(recording.value.id),
                      )}
                    >
                      {" "}
                      <svg
                        viewBox={"0 0 24 24"}
                        fill={
                          recording.value.favorite ? "currentColor" : "none"
                        }
                        stroke={"currentColor"}
                        strokeWidth={"1.8"}
                        className={["size-4"].filter(Boolean).join(" ")}
                      >
                        {" "}
                        <path
                          strokeLinecap={"round"}
                          strokeLinejoin={"round"}
                          d={
                            "M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z"
                          }
                        ></path>{" "}
                      </svg>{" "}
                    </button>{" "}
                  </>
                ) : null}{" "}
                {isNativePlatform() ? null : (
                <button
                  aria-label={
                    isNativePlatform()
                      ? "Download"
                      : "Download"
                  }
                  title={
                    isNativePlatform()
                      ? "Download"
                      : "Download (Shift+D)"
                  }
                  disabled={saving.value}
                  className={[
                    "flex size-8 items-center justify-center rounded-full transition hover:bg-gray-100 dark:hover:bg-white/5\n\t\t\t\t\t" +
                      textValue(
                        saving.value
                          ? "animate-pulse text-accent-500"
                          : "text-gray-400 hover:text-accent-600",
                      ),
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={eventHandler(downloadRecording)}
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
                        "M12 4v12m0 0 4-4m-4 4-4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"
                      }
                    ></path>{" "}
                  </svg>{" "}
                </button>
                )}{" "}
                {isNativePlatform() ? (
                  <>
                    {" "}
                    <button
                      aria-label={"Share"}
                      title={"Share"}
                      disabled={sharing.value}
                      className={[
                        "flex size-8 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-accent-600 dark:hover:bg-white/5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(shareRecording)}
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
                        <circle cx={"18"} cy={"5"} r={"2.5"}></circle>{" "}
                        <circle cx={"6"} cy={"12"} r={"2.5"}></circle>{" "}
                        <circle cx={"18"} cy={"19"} r={"2.5"}></circle>{" "}
                        <path
                          strokeLinecap={"round"}
                          d={"m8.2 10.7 7.6-4.4M8.2 13.3l7.6 4.4"}
                        ></path>{" "}
                      </svg>{" "}
                    </button>{" "}
                  </>
                ) : null}{" "}
                {(
                  <>
                    {" "}
                    <button
                      aria-label={
                        recording.value.archivedAt ? "Unarchive" : "Archive"
                      }
                      title={
                        recording.value.archivedAt ? "Unarchive" : "Archive"
                      }
                      className={[
                        "flex size-8 items-center justify-center rounded-full transition hover:bg-gray-100 dark:hover:bg-white/5\n\t\t\t\t\t\t" +
                          textValue(
                            recording.value.archivedAt
                              ? "text-accent-500"
                              : "text-gray-400 hover:text-accent-600",
                          ),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(() => {
                        if (recording.value.archivedAt)
                          recordingsStore.unarchive(recording.value.id);
                        else recordingsStore.archive(recording.value.id);
                        handleClose();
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
                            "M4 4h16v4H4V4Zm1 4v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 13h4"
                          }
                        ></path>{" "}
                      </svg>{" "}
                    </button>{" "}
                  </>
                )}{" "}
                {isNativePlatform() && !isLocal.value ? (
                  <button
                    aria-label={hasLocalFile.value ? "Remove from this phone" : "Keep on this phone"}
                    title={hasLocalFile.value ? "Remove from this phone" : "Keep on this phone"}
                    disabled={downloading.value}
                    className={[
                      "flex size-8 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-accent-600 dark:hover:bg-white/5",
                      downloading.value ? "animate-pulse text-accent-600" : "",
                    ].join(" ")}
                    onClick={eventHandler(() => setKeepOnPhone(!hasLocalFile.value))}
                  >
                    {hasLocalFile.value ? (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                        <path d="M13 21h-5a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8" />
                        <path d="M22 22l-5 -5" />
                        <path d="M17 22l5 -5" />
                        <path d="M11 4h2" />
                        <path d="M12 17v.01" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                        <path d="M12.5 21h-4.5a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v7" />
                        <path d="M11 4h2" />
                        <path d="M12 17v.01" />
                        <path d="M19 16v6" />
                        <path d="M22 19l-3 3l-3 -3" />
                      </svg>
                    )}
                  </button>
                ) : null}{" "}
                {canEdit.value && !editing.value ? (
                  <button
                    aria-label={"Edit"}
                    title={"Edit"}
                    className="flex size-8 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-accent-600 dark:hover:bg-white/5"
                    onClick={eventHandler(openEditor)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-4">
                      <circle cx="6" cy="6" r="2.5" />
                      <circle cx="6" cy="18" r="2.5" />
                      <path d="M8 7.5 20 17M8 16.5 20 7" />
                    </svg>
                  </button>
                ) : null}{" "}
                <button
                  aria-label={"Move to bin"}
                  title={"Move to bin"}
                  className={[
                    "flex size-8 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-red-500 dark:hover:bg-white/5",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={eventHandler(() => {
                    pendingTrash.value = true;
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
                        "M4 7h16M9 7V4h6v3m-8 0 .8 12.4a2 2 0 0 0 2 1.6h4.4a2 2 0 0 0 2-1.6L18 7"
                      }
                    ></path>{" "}
                  </svg>{" "}
                </button>{" "}
              </div>{" "}
            </div>{" "}
            <div
              className={["flex flex-col gap-3 px-5 py-4"]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                className={["flex items-baseline justify-between gap-3"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                <Input
                  placeholder={formatTimestamp(recording.value.createdAt)}
                  value={recording.value.title}
                  aria-label={"Recording title"}
                  className={[
                    "min-w-0 flex-1 truncate bg-transparent text-lg font-semibold text-gray-900 outline-none dark:text-gray-100",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onNativeChange={eventHandler((e) =>
                    recordingsStore.updateTitle(
                      recording.value.id,
                      e.currentTarget.value,
                    ),
                  )}
                />{" "}
                {recording.value.title ? (
                  <>
                    {" "}
                    <span
                      className={["shrink-0 text-xs text-gray-400"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {formatTimestamp(recording.value.createdAt)}
                    </span>{" "}
                  </>
                ) : null}{" "}
              </div>{" "}
              <Input
                placeholder={"Add a description…"}
                value={recording.value.description}
                aria-label={"Recording description"}
                className={[
                  "w-full bg-transparent text-sm text-gray-500 outline-none dark:text-gray-400",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onNativeChange={eventHandler((e) =>
                  recordingsStore.updateDescription(
                    recording.value.id,
                    e.currentTarget.value,
                  ),
                )}
              />{" "}
              <div
                className={["relative flex flex-wrap items-center gap-1.5"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {visibleTags.value.map((tag, __index) => (
                  <React.Fragment key={tag.id}>
                    {
                      <>
                        {" "}
                        <TagChip
                          tag={tag}
                          label={tagBreadcrumb(tag.name)}
                          parentHue={
                            parentTag(tag, tagsStore.list)?.hue ?? null
                          }
                          selected={true}
                          onclick={() => searchByTag(tag)}
                          onholddelete={() => (pendingRemoveTag.value = tag)}
                        />{" "}
                      </>
                    }
                  </React.Fragment>
                ))}{" "}
                {tagsStore.list.length > 0 ? (
                  <>
                    {" "}
                    <button
                      className={[
                        "rounded-full px-2.5 py-1 text-xs text-gray-400 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:ring-white/10 dark:hover:bg-white/5",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(
                        () => (tagPickerOpen.value = !tagPickerOpen.value),
                      )}
                    >
                      {" + tag "}
                    </button>{" "}
                  </>
                ) : null}{" "}
                {tagPickerOpen.value && tagsStore.list.length > 0 ? (
                  <>
                    {" "}
                    <button
                      aria-label={"Close tag picker"}
                      className={["fixed inset-0 z-10 cursor-default"]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={eventHandler(
                        () => (tagPickerOpen.value = false),
                      )}
                    ></button>{" "}
                    <div
                      className={[
                        "card accent-scrollbar absolute top-full left-0 z-20 mt-1 max-h-64 w-56 overflow-y-auto p-3",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <TagChips
                        tags={tagsStore.list}
                        allTags={tagsStore.list}
                        selected={recording.value.tagIds}
                        ontoggle={(tagId) =>
                          recordingsStore.toggleRecordingTag(
                            recording.value.id,
                            tagId,
                          )
                        }
                      />{" "}
                    </div>{" "}
                  </>
                ) : null}{" "}
              </div>{" "}
              {pendingRemoveTag.value ? (
                <>
                  {" "}
                  <TagRemoveConfirm
                    label={tagBreadcrumb(pendingRemoveTag.value.name)}
                    onconfirm={() => {
                      if (pendingRemoveTag.value)
                        recordingsStore.toggleRecordingTag(
                          recording.value.id,
                          pendingRemoveTag.value.id,
                        );
                      pendingRemoveTag.value = null;
                    }}
                    oncancel={() => (pendingRemoveTag.value = null)}
                  />{" "}
                </>
              ) : null}{" "}
              {exportPicker.value ? (
                <ExportFormatDialog
                  title={
                    exportPicker.value === "share" ? "Share as" : "Download as"
                  }
                  destinations={isNativePlatform() && exportPicker.value === "share"}
                  // Still waiting to upload: there's no server copy to convert
                  // yet, so only the recorder's own file can go out, as-is.
                  onlyOriginal={recording.value.id.startsWith("local-")}
                  onselect={(format, destination) => {
                    const action = exportPicker.value;
                    exportPicker.value = null;
                    const asIs = recording.value.id.startsWith("local-") ? null : format;
                    if (action === "share" && destination === "app") void shareAs(asIs);
                    else if (action === "share") void saveOnPhone(asIs);
                    else startDownload(format);
                  }}
                  onclose={() => (exportPicker.value = null)}
                />
              ) : null}{" "}
              {transcribeChooser.value ? (
                <Dialog
                  onclose={() => (transcribeChooser.value = null)}
                  children={() => (
                    <>
                      <p className="mb-1 text-sm font-semibold text-gray-900 dark:text-gray-100">
                        {transcribeChooser.value === "replace"
                          ? "Retranscribe"
                          : "Transcribe"}
                      </p>
                      <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
                        {transcribeChooser.value === "replace"
                          ? "This replaces the current transcript. Where should it run?"
                          : "Where should it run?"}
                      </p>
                      <div className="flex flex-col gap-2">
                        <button
                          className="rounded-full bg-accent-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-accent-600"
                          onClick={eventHandler(() => {
                            transcribeChooser.value = null;
                            transcribeOnPhone();
                          })}
                        >
                          {"On this phone"}
                        </button>
                        {!isLocal.value && !onboarding.isOffline ? (
                          <button
                            className="rounded-full px-4 py-2 text-sm font-medium text-gray-700 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-200 dark:ring-white/10 dark:hover:bg-white/5"
                            onClick={eventHandler(() => {
                              transcribeChooser.value = null;
                              retryTranscription();
                            })}
                          >
                            {"On the server"}
                          </button>
                        ) : null}
                        <p className="pt-1 text-center text-xs text-gray-400">
                          {onboarding.isOffline
                            ? "Offline mode: transcription runs on this phone."
                            : isLocal.value
                            ? "Not uploaded yet, so only this phone can transcribe it."
                            : "On this phone works offline, the server is usually more accurate."}
                        </p>
                      </div>
                    </>
                  )}
                />
              ) : null}{" "}
              {pendingRetranscribe.value ? (
                <>
                  {" "}
                  <ConfirmDialog
                    confirmLabel={"Retranscribe"}
                    onconfirm={() => {
                      pendingRetranscribe.value = false;
                      retryTranscription();
                    }}
                    onclose={() => (pendingRetranscribe.value = false)}
                    message={() => (
                      <>
                        {
                          " Retranscribe this recording? This will replace the current transcript. "
                        }
                      </>
                    )}
                  />{" "}
                </>
              ) : null}{" "}
              {pendingTrash.value ? (
                <>
                  {" "}
                  <ConfirmDialog
                    confirmLabel={"Delete"}
                    danger={true}
                    onconfirm={() => {
                      pendingTrash.value = false;
                      recordingsStore.trash(recording.value.id);
                      handleClose();
                    }}
                    onclose={() => (pendingTrash.value = false)}
                    message={() => <>{" Delete this recording? "}</>}
                  />{" "}
                </>
              ) : null}{" "}
            </div>{" "}
            {editing.value ? (
              <RecordingEditor
                key={recording.value.id}
                recording={recording.value}
                onclose={() => (editing.value = false)}
              />
            ) : (
            <>
            <div
              data-voice-card
              className={[
                "mx-5 my-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-accent-50 dark:bg-accent-500/10",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <div
                key={activeTab.value}
                className={[
                  "flex-1 overflow-y-auto px-3 py-4 md:px-5 md:py-6",
                  tabFrom.value === "right"
                    ? "animate-tab-in-right"
                    : tabFrom.value === "left"
                      ? "animate-tab-in-left"
                      : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {activeTab.value === "audio" ? (
                  <>
                    {" "}
                    <div
                      className={["flex h-full w-full items-center"]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {" "}
                      <Waveform
                        src={recordingsStore.audioUrl(recording.value.id)}
                        currentTime={playbackTime.value}
                        playing={playbackPlaying.value}
                        audioEl={playbackEl.value}
                      />{" "}
                    </div>{" "}
                  </>
                ) : activeTab.value === "voice" ? (
                  <div className="flex h-full w-full">
                    <VoiceGraph
                      recordingId={recording.value.id}
                      currentTime={playbackTime.value}
                      playing={playbackPlaying.value}
                      audioEl={playbackEl.value}
                    />
                  </div>
                ) : phoneJob.value ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 text-sm text-gray-400">
                    <p>
                      {phoneJob.value.progress > 0
                        ? `Transcribing on this phone… ${Math.round(phoneJob.value.progress * 100)}%`
                        : "Preparing transcription on this phone…"}
                    </p>
                    <div className="h-1.5 w-48 overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-accent-500 transition-[width]"
                        style={{
                          width: `${Math.round(phoneJob.value.progress * 100)}%`,
                        }}
                      />
                    </div>
                    <button
                      className="rounded-full px-4 py-1.5 text-xs font-semibold text-gray-600 ring-1 ring-gray-200 transition hover:bg-gray-100 dark:text-gray-300 dark:ring-white/10 dark:hover:bg-white/5"
                      onClick={eventHandler(() =>
                        recordingsStore.cancelOnDeviceTranscription(),
                      )}
                    >
                      {"Cancel"}
                    </button>
                  </div>
                ) : (
                  <>
                    {recording.value.transcript ? (
                      <>
                        {" "}
                        <div
                          className={["flex h-full flex-col gap-3"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          {!isLocal.value &&
                          (recording.value.transcriptStatus === "pending" ||
                            recording.value.transcriptStatus ===
                              "processing") ? (
                            <>
                              {" "}
                              <span
                                className={[
                                  "flex items-center gap-1.5 text-xs text-gray-400",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <svg
                                  viewBox={"0 0 24 24"}
                                  fill={"none"}
                                  className={[
                                    "size-3.5 animate-spin text-accent-500",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  <circle
                                    cx={"12"}
                                    cy={"12"}
                                    r={"9"}
                                    stroke={"currentColor"}
                                    strokeWidth={"3"}
                                    strokeOpacity={"0.25"}
                                  ></circle>{" "}
                                  <path
                                    d={"M21 12a9 9 0 0 0-9-9"}
                                    stroke={"currentColor"}
                                    strokeWidth={"3"}
                                    strokeLinecap={"round"}
                                  ></path>{" "}
                                </svg>
                                {" Retranscribing… "}
                              </span>{" "}
                            </>
                          ) : (
                            <>
                              {!isLocal.value && transcribeError.value ? (
                                <>
                                  {" "}
                                  <span
                                    className={[
                                      "text-xs text-red-500 dark:text-red-400",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {transcribeError.value}
                                  </span>{" "}
                                </>
                              ) : null}
                            </>
                          )}{" "}
                          <FadeScroll
                            class={"accent-scrollbar"}
                            fadeFrom={"from-accent-50 dark:from-accent-500/10"}
                            children={() => (
                              <>
                                {" "}
                                <p
                                  className={[
                                    "select-text text-sm whitespace-pre-wrap text-gray-700 dark:text-gray-300",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                  style={
                                    {
                                      ...styleObject(
                                        "-webkit-touch-callout: default;",
                                      ),
                                    } as React.CSSProperties
                                  }
                                >
                                  {" "}
                                  {recording.value.transcript}{" "}
                                </p>{" "}
                              </>
                            )}
                          />{" "}
                        </div>{" "}
                      </>
                    ) : (
                      <>
                        {recording.value.transcriptStatus === "pending" ||
                        recording.value.transcriptStatus === "processing" ? (
                          <>
                            {" "}
                            <div
                              className={[
                                "flex h-full flex-col items-center justify-center gap-2 text-sm text-gray-400",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {" "}
                              <svg
                                viewBox={"0 0 24 24"}
                                fill={"none"}
                                className={[
                                  "size-5 animate-spin text-accent-500",
                                ]
                                  .filter(Boolean)
                                  .join(" ")}
                              >
                                {" "}
                                <circle
                                  cx={"12"}
                                  cy={"12"}
                                  r={"9"}
                                  stroke={"currentColor"}
                                  strokeWidth={"2.5"}
                                  strokeOpacity={"0.25"}
                                ></circle>{" "}
                                <path
                                  d={"M21 12a9 9 0 0 0-9-9"}
                                  stroke={"currentColor"}
                                  strokeWidth={"2.5"}
                                  strokeLinecap={"round"}
                                ></path>{" "}
                              </svg>{" "}
                              {recording.value.transcriptStatus === "processing"
                                ? "Transcribing…"
                                : "Queued for transcription…"}{" "}
                            </div>{" "}
                          </>
                        ) : (
                          <>
                            {recording.value.transcriptStatus === "failed" ? (
                              <>
                                {" "}
                                <div
                                  className={[
                                    "flex h-full flex-col items-center justify-center gap-2 text-center text-sm",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  <p
                                    className={["text-gray-400"]
                                      .filter(Boolean)
                                      .join(" ")}
                                  >
                                    {"Transcription failed"}
                                  </p>{" "}
                                  {transcribeError.value ? (
                                    <>
                                      <p
                                        className={[
                                          "text-xs text-red-500 dark:text-red-400",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {transcribeError.value}
                                      </p>
                                    </>
                                  ) : null}{" "}
                                  <button
                                    disabled={retrying.value}
                                    className={[
                                      "mt-1 rounded-full px-4 py-1.5 text-xs font-semibold text-accent-600 ring-1 ring-accent-200 transition hover:bg-accent-50 disabled:opacity-60 dark:text-accent-400 dark:ring-accent-500/30 dark:hover:bg-accent-500/10",
                                    ]
                                      .filter(Boolean)
                                      .join(" ")}
                                    onClick={eventHandler(() =>
                                      requestTranscription(false),
                                    )}
                                  >
                                    {" "}
                                    {retrying.value
                                      ? "Retrying…"
                                      : "Retry"}{" "}
                                  </button>{" "}
                                </div>{" "}
                              </>
                            ) : (
                              <>
                                {" "}
                                <div
                                  className={[
                                    "flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-gray-400",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {" "}
                                  <p>{"No transcription yet"}</p>{" "}
                                  {transcribeError.value ? (
                                    <>
                                      <p
                                        className={[
                                          "text-xs text-red-500 dark:text-red-400",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                      >
                                        {transcribeError.value}
                                      </p>
                                    </>
                                  ) : null}{" "}
                                  {!isLocal.value || isNativePlatform() ? (
                                    <>
                                      {" "}
                                      <button
                                        disabled={retrying.value}
                                        className={[
                                          "mt-1 rounded-full px-4 py-1.5 text-xs font-semibold text-accent-600 ring-1 ring-accent-200 transition hover:bg-accent-50 disabled:opacity-60 dark:text-accent-400 dark:ring-accent-500/30 dark:hover:bg-accent-500/10",
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                        onClick={eventHandler(() =>
                                          requestTranscription(false),
                                        )}
                                      >
                                        {" "}
                                        {retrying.value
                                          ? "Starting…"
                                          : "Transcribe"}{" "}
                                      </button>{" "}
                                    </>
                                  ) : null}{" "}
                                </div>{" "}
                              </>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </>
                )}{" "}
              </div>{" "}
              <div
                className={["@container flex items-center gap-2 px-5 pb-3"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {" "}
                {/*  Three independent flex zones (not one crowded corner) so the tab
                                 pill always lands dead center regardless of which of these two
                                 buttons is showing, rather than fighting Copy/Retranscribe for
                                 space on a single side.  */}{" "}
                <div
                  className={["flex flex-1 items-center"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {activeTab.value === "transcription" &&
                  recording.value.transcript &&
                  (!isLocal.value || isNativePlatform()) &&
                  !transcriptBusy.value ? (
                    <>
                      {" "}
                      {/*  @container (on the row above) so this responds to the
                                             panel's own real width, not the viewport: below @lg
                                             (32rem) it collapses to an icon-only circle (same size
                                             as Copy's, size-8) since the full text pushes the tab
                                             pill/Copy off the edge well before the panel gets
                                             narrow, confirmed by an actual screenshot at a width
                                             the old @sm threshold still let through.  */}{" "}
                      <button
                        disabled={retrying.value}
                        aria-label={"Retranscribe"}
                        className={[
                          "flex size-8 items-center justify-center gap-1.5 rounded-full text-accent-600 transition hover:bg-accent-50 disabled:opacity-60 dark:text-accent-400 dark:hover:bg-accent-500/10 @lg:size-auto @lg:px-3 @lg:py-1.5",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={eventHandler(
                          () => requestTranscription(true),
                        )}
                      >
                        {" "}
                        <svg
                          viewBox={"0 0 24 24"}
                          fill={"none"}
                          stroke={"currentColor"}
                          strokeWidth={"1.8"}
                          className={["size-3.5 shrink-0"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {" "}
                          <path
                            strokeLinecap={"round"}
                            strokeLinejoin={"round"}
                            d={
                              "M16.0228 9.34841H21.0154V9.34663M2.98413 19.6444V14.6517M2.98413 14.6517L7.97677 14.6517M2.98413 14.6517L6.16502 17.8347C7.15555 18.8271 8.41261 19.58 9.86436 19.969C14.2654 21.1483 18.7892 18.5364 19.9685 14.1353M4.03073 9.86484C5.21 5.46374 9.73377 2.85194 14.1349 4.03121C15.5866 4.4202 16.8437 5.17312 17.8342 6.1655L21.0154 9.34663M21.0154 4.3558V9.34663"
                            }
                          ></path>{" "}
                        </svg>{" "}
                        <span
                          className={["hidden text-xs font-semibold @lg:inline"]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {retrying.value ? "Starting…" : "Retranscribe"}
                        </span>{" "}
                      </button>{" "}
                    </>
                  ) : null}{" "}
                </div>{" "}
                <div
                  ref={tabsIndicator}
                  className={[
                    "relative inline-flex shrink-0 rounded-full bg-black/5 p-1 dark:bg-white/10",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className="tab-indicator pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-accent-500 shadow-sm" />
                  <button
                    data-active={activeTab.value === "audio" || undefined}
                    className={[
                      "relative z-10 rounded-full px-3 py-1.5 text-sm font-medium transition @md:px-4\n\t\t\t\t\t\t" +
                        textValue(
                          activeTab.value === "audio"
                            ? "text-white"
                            : "text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white",
                        ),
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(() => setTab("audio"))}
                  >
                    {" Audio "}
                  </button>{" "}
                  <button
                    data-active={activeTab.value === "transcription" || undefined}
                    className={[
                      "relative z-10 rounded-full px-3 py-1.5 text-sm font-medium transition @md:px-4\n\t\t\t\t\t\t" +
                        textValue(
                          activeTab.value === "transcription"
                            ? "text-white"
                            : "text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white",
                        ),
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={eventHandler(() => setTab("transcription"))}
                  >
                    {" Transcription "}
                  </button>{" "}
                  {voicePreference.enabled ? (
                    <button
                      data-active={activeTab.value === "voice" || undefined}
                      className={
                        "relative z-10 rounded-full px-3 py-1.5 text-sm font-medium transition @md:px-4 " +
                        (activeTab.value === "voice"
                          ? "text-white"
                          : "text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white")
                      }
                      onClick={eventHandler(() => setTab("voice"))}
                    >
                      {"Voice"}
                    </button>
                  ) : null}
                </div>{" "}
                <div
                  className={["flex flex-1 items-center justify-end"]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {" "}
                  {activeTab.value === "transcription" &&
                  recording.value.transcript &&
                  !transcriptBusy.value ? (
                    <>
                      {" "}
                      <button
                        aria-label={"Copy transcript"}
                        className={[
                          "flex size-8 items-center justify-center rounded-full text-accent-600 transition hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-accent-500/10",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={eventHandler(copyTranscript)}
                      >
                        {" "}
                        {copied.value ? (
                          <>
                            {" "}
                            <svg
                              viewBox={"0 0 24 24"}
                              fill={"none"}
                              stroke={"currentColor"}
                              strokeWidth={"2"}
                              className={["size-4"].filter(Boolean).join(" ")}
                            >
                              {" "}
                              <path
                                strokeLinecap={"round"}
                                strokeLinejoin={"round"}
                                d={"M5 13l4.5 4.5L19 7.5"}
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
                              className={["size-4"].filter(Boolean).join(" ")}
                            >
                              {" "}
                              <rect
                                x={"8"}
                                y={"8"}
                                width={"11"}
                                height={"11"}
                                rx={"1.5"}
                              ></rect>{" "}
                              <path
                                d={"M5 15V6a1 1 0 0 1 1-1h9"}
                                strokeLinecap={"round"}
                              ></path>{" "}
                            </svg>{" "}
                          </>
                        )}{" "}
                      </button>{" "}
                    </>
                  ) : null}{" "}
                </div>{" "}
              </div>{" "}
            </div>{" "}
            <div
              className={[
                "px-5 pt-4 pb-[calc(1rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))] md:pb-4",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {" "}
              <AudioPlayer
                src={recordingsStore.audioUrl(recording.value.id)}
                title={recordingDisplayTitle(recording.value)}
                fallbackDuration={recording.value.durationSeconds}
                currentTime={playbackTime.value}
                onCurrentTimeChange={(__value) => {
                  playbackTime.value = __value;
                }}
                playing={playbackPlaying.value}
                onPlayingChange={(__value) => {
                  playbackPlaying.value = __value;
                }}
                audioEl={playbackEl.value}
                onAudioElChange={(__value) => {
                  playbackEl.value = __value;
                }}
                favorite={recording.value.favorite}
                onToggleFavorite={() =>
                  recordingsStore.toggleFavorite(recording.value.id)
                }
              />{" "}
            </div>{" "}
            </>
            )}
          </div>
        </>
      ),
      exposed: { handleClose, togglePlayback },
    };
  });
}
