import { state } from "$lib/reactivity";
import { outboxStore } from "./outbox";
import type { PluginListenerHandle } from "@capacitor/core";
import {
  RecoralRecorder,
  type LiveTranscriptStatus,
  type TranscriptSegment,
} from "./nativeRecorder";
import { liveTranscriptionPreference } from "./liveTranscriptionPreference";
import { isNativePlatform } from "./platform";
import { recordingsStore } from "./recordings";
import { syncStore } from "./sync";
import { createLiveVoice, tapStream, type LiveVoice } from "./voice/liveVoice";
// Shared so both the desktop record button (on the Recordings page itself)
// and the mobile floating record button (in the layout, next to the search
// bar) drive the exact same in-progress recording, not two separate ones.
let isRecording = state(false);
let elapsedSeconds = state(0);
let recordingStream = state<MediaStream | null>(null);
// Native has no raw MediaStream to analyse client-side (the native plugin
// owns the mic), so the live waveform is driven by this instead, updated by
// polling the plugin's getCurrentAmplitude() while recording.
let nativeAmplitude = state(0);
let savingRecording = state(false);
let lastRecordingId = state<string | null>(null);
// Typeable while still recording (mirrors the detail panel's own fields),
// applied to the recording the moment it actually saves.
let title = state("");
let description = state("");
// On-device live transcription (native only): settled segments in order,
// plus the current in-progress guess for speech that's still going, which
// the next event either replaces (another partial) or settles (a final).
let liveSegments = state<TranscriptSegment[]>([]);
let livePartial = state("");
let liveStatus = state<LiveTranscriptStatus | "off">("off");
let transcriptListeners: PluginListenerHandle[] = [];
// Live voice analysis, only while the recording panel's Voice tab is open.
// One per recording: closing the tab stops the audio feed, reopening jumps
// ahead to the current time, so the graph keeps the recording's timeline.
let liveVoice = state<LiveVoice | null>(null);
let voiceOn = false;
let voiceFeedStop: (() => void) | null = null;

function base64ToFloat(data: string): Float32Array {
  const bin = atob(data);
  const out = new Float32Array(bin.length >> 1);
  for (let i = 0; i < out.length; i++) {
    let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8);
    if (v & 0x8000) v -= 0x10000;
    out[i] = v / 32768;
  }
  return out;
}

async function setLiveVoice(on: boolean) {
  if (on === voiceOn) return;
  voiceOn = on;
  if (!on) {
    voiceFeedStop?.();
    voiceFeedStop = null;
    return;
  }
  if (!isRecording.value) {
    voiceOn = false;
    return;
  }
  if (!liveVoice.value) liveVoice.value = createLiveVoice();
  const lv = liveVoice.value;
  lv.skipTo(elapsedSeconds.value);
  if (isNativePlatform()) {
    const handle = await RecoralRecorder.addListener("voicePcm", (ev) => lv.push(base64ToFloat(ev.data), ev.rate));
    await RecoralRecorder.setLiveVoice({ enabled: true });
    voiceFeedStop = () => {
      void handle.remove();
      void RecoralRecorder.setLiveVoice({ enabled: false });
    };
  } else if (recordingStream.value) {
    voiceFeedStop = await tapStream(recordingStream.value, (s, rate) => lv.push(s, rate));
  }
  if (!voiceOn) {
    // turned off while starting
    voiceFeedStop?.();
    voiceFeedStop = null;
  }
}

function endLiveVoice() {
  voiceFeedStop?.();
  voiceFeedStop = null;
  voiceOn = false;
  liveVoice.value?.dispose();
  liveVoice.value = null;
}

function setTranscriptionActive(on: boolean) {
  if (isNativePlatform() && isRecording.value) void RecoralRecorder.setTranscriptionActive({ active: on });
}
let mediaRecorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let timerHandle: ReturnType<typeof setInterval> | null = null;
let amplitudeHandle: ReturnType<typeof setInterval> | null = null;
let recordingStart = 0;
// True from the moment Record is pressed until the recorder is actually
// running (or failed to start): getUserMedia can take a while (permission
// prompt), and a second click in that window must not start a second,
// concurrent MediaRecorder on another mic stream.
let starting = state(false);
// Why the last attempt to start recording failed (mic denied, no mic,
// insecure page...), shown until dismissed or the next attempt.
let startError = state<string | null>(null);
// A browser take whose upload failed: kept in memory (with everything typed
// for it) so the user can retry the save or download the audio instead of
// losing it.
export interface FailedRecording {
  blob: Blob;
  durationSeconds: number;
  createdAt: string;
  error: string;
}
let failedRecording = state<FailedRecording | null>(null);

// Maps a getUserMedia / MediaRecorder failure to something the user can act
// on. Exported for tests.
export function micErrorMessage(err: unknown, secureContext: boolean): string {
  if (!secureContext)
    return "Recording in the browser needs a secure connection. Open Recoral over HTTPS (or on localhost) to use the microphone.";
  const name = (err as { name?: string } | null)?.name;
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "Microphone access was blocked. Allow the microphone for this site in your browser settings, then try again.";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "No microphone was found. Connect one and try again.";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "The microphone couldn't be started. It may be in use by another app, close it and try again.";
    case "NotSupportedError":
      return "This browser can't record audio.";
    default: {
      const message = (err as { message?: string } | null)?.message;
      return message ? `Couldn't start recording: ${message}` : "Couldn't start recording.";
    }
  }
}

async function start() {
  if (starting.value || isRecording.value || savingRecording.value) return;
  if (failedRecording.value) {
    startError.value =
      "Save or download the unsaved recording first, or discard it.";
    return;
  }
  starting.value = true;
  startError.value = null;
  try {
    if (isNativePlatform()) await startNative();
    else await startWeb();
  } catch (err) {
    console.error("[liveRecording] Failed to start recording:", err);
    startError.value = isNativePlatform()
      ? micErrorMessage(err, true)
      : micErrorMessage(err, window.isSecureContext !== false);
  } finally {
    starting.value = false;
  }
}
async function startWeb() {
  // Browsers only expose the mic on secure origins (HTTPS or localhost);
  // over plain HTTP navigator.mediaDevices is simply undefined, which used
  // to throw a TypeError nobody saw.
  if (!window.isSecureContext) throw new Error("insecure context");
  if (!navigator.mediaDevices?.getUserMedia)
    throw Object.assign(new Error("getUserMedia unavailable"), { name: "NotSupportedError" });
  if (typeof MediaRecorder === "undefined")
    throw Object.assign(new Error("MediaRecorder unavailable"), { name: "NotSupportedError" });
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream);
  } catch (err) {
    for (const track of stream.getTracks()) track.stop();
    throw err;
  }
  recordingStream.value = stream;
  chunks = [];
  title.value = "";
  description.value = "";
  mediaRecorder = recorder;
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
    chunks = [];
    const durationSeconds = (Date.now() - recordingStart) / 1000;
    const createdAt = new Date(recordingStart).toISOString();
    for (const track of stream.getTracks()) track.stop();
    recordingStream.value = null;
    if (mediaRecorder === recorder) mediaRecorder = null;
    void saveWeb(blob, durationSeconds, createdAt);
  };
  recordingStart = Date.now();
  try {
    recorder.start();
  } catch (err) {
    for (const track of stream.getTracks()) track.stop();
    recordingStream.value = null;
    mediaRecorder = null;
    throw err;
  }
  isRecording.value = true;
  elapsedSeconds.value = 0;
  timerHandle = setInterval(() => {
    elapsedSeconds.value = (Date.now() - recordingStart) / 1000;
  }, 200);
}
// Uploads a finished browser take. Never leaves the panel stuck on
// "Saving…": any failure (server error, offline, thrown exception) keeps the
// audio in failedRecording for Retry / Download instead.
async function saveWeb(blob: Blob, durationSeconds: number, createdAt: string) {
  savingRecording.value = true;
  failedRecording.value = null;
  try {
    if (blob.size === 0) throw new Error("No audio was captured.");
    const recording = await recordingsStore.addRecording(
      blob,
      title.value,
      durationSeconds,
      description.value,
      null,
      createdAt,
    );
    // 409 duplicate: this exact audio is already on the server (e.g. a
    // retry after the first attempt saved but its response was lost), so
    // the take is safe, just open the existing one.
    const duplicate = recording ? null : recordingsStore.lastDuplicate;
    if (duplicate) {
      recordingsStore.dismissImportError();
      lastRecordingId.value = duplicate.id;
      return;
    }
    if (!recording) {
      const reason = recordingsStore.importError ?? "The server didn't accept it.";
      // Shown in the recording panel instead of the generic import toast.
      recordingsStore.dismissImportError();
      throw new Error(reason);
    }
    lastRecordingId.value = recording.id;
  } catch (err) {
    console.error("[liveRecording] Failed to save recording:", err);
    const message = err instanceof Error && err.message ? err.message : String(err);
    failedRecording.value = {
      blob,
      durationSeconds,
      createdAt,
      error:
        err instanceof TypeError
          ? "Couldn't reach the server."
          : message,
    };
  } finally {
    savingRecording.value = false;
  }
}
async function retrySave() {
  const failed = failedRecording.value;
  if (!failed || savingRecording.value) return;
  await saveWeb(failed.blob, failed.durationSeconds, failed.createdAt);
}
function failedFileName(failed: FailedRecording) {
  const ext = failed.blob.type.includes("ogg")
    ? "ogg"
    : failed.blob.type.includes("mp4")
      ? "m4a"
      : "webm";
  const base =
    title.value.trim().replace(/[\\/:*?"<>|]+/g, "_") ||
    `Recording ${failed.createdAt.slice(0, 19).replace("T", " ").replace(/:/g, "-")}`;
  return `${base}.${ext}`;
}
function downloadFailed() {
  const failed = failedRecording.value;
  if (!failed) return;
  const url = URL.createObjectURL(failed.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = failedFileName(failed);
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoked later: some browsers start the download asynchronously.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
function discardFailed() {
  failedRecording.value = null;
  title.value = "";
  description.value = "";
}
function dismissStartError() {
  startError.value = null;
}
// Closing or reloading the tab mid-take, mid-upload, or with an unsaved take
// would silently lose the audio, so ask first.
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (
      !isRecording.value &&
      !savingRecording.value &&
      !starting.value &&
      !failedRecording.value
    )
      return;
    event.preventDefault();
    // Legacy browsers only show the prompt when returnValue is set.
    event.returnValue = "";
  });
}
async function subscribeTranscript() {
  liveSegments.value = [];
  livePartial.value = "";
  liveStatus.value = "loading";
  transcriptListeners = await Promise.all([
    RecoralRecorder.addListener("liveTranscript", (event) => {
      if (event.isFinal) {
        liveSegments.value = [
          ...liveSegments.value,
          {
            text: event.text,
            startMs: event.startMs,
            endMs: event.endMs,
            lang: event.lang,
          },
        ];
        livePartial.value = "";
      } else {
        livePartial.value = event.text;
      }
    }),
    RecoralRecorder.addListener("liveTranscriptStatus", (event) => {
      liveStatus.value = event.status;
    }),
  ]);
}
function unsubscribeTranscript() {
  for (const handle of transcriptListeners) void handle.remove();
  transcriptListeners = [];
  livePartial.value = "";
  liveStatus.value = "off";
}
async function startNative() {
  title.value = "";
  description.value = "";
  const liveTranscription = liveTranscriptionPreference.enabled;
  if (liveTranscription) await subscribeTranscript();
  try {
    await RecoralRecorder.startRecording({ liveTranscription });
  } catch (err) {
    unsubscribeTranscript();
    throw err;
  }
  recordingStart = Date.now();
  isRecording.value = true;
  elapsedSeconds.value = 0;
  timerHandle = setInterval(() => {
    elapsedSeconds.value = (Date.now() - recordingStart) / 1000;
  }, 200);
  amplitudeHandle = setInterval(async () => {
    const { value } = await RecoralRecorder.getCurrentAmplitude();
    nativeAmplitude.value = value;
  }, 100);
}
async function stop() {
  // Guards against a second tap reaching native while the first stop is
  // still in flight (native correctly rejects it with "No active recording
  // to stop", but with nothing to catch that it'd surface as an unhandled
  // rejection instead of just being a harmless no-op).
  if (!isRecording.value) return;
  if (isNativePlatform()) return stopNative();
  return stopWeb();
}
function stopWeb() {
  endLiveVoice();
  isRecording.value = false;
  if (timerHandle) clearInterval(timerHandle);
  timerHandle = null;
  // Flip to "Saving…" right away; onstop (which does the actual upload)
  // fires asynchronously once the recorder has flushed its last chunk.
  savingRecording.value = true;
  try {
    if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
    else savingRecording.value = false;
  } catch (err) {
    console.error("[liveRecording] Failed to stop recorder:", err);
    savingRecording.value = false;
  }
}
async function stopNative() {
  endLiveVoice();
  isRecording.value = false;
  if (timerHandle) clearInterval(timerHandle);
  if (amplitudeHandle) clearInterval(amplitudeHandle);
  nativeAmplitude.value = 0;
  savingRecording.value = true;
  try {
    const { uri, duration, segments, transcript, mimeType } =
      await RecoralRecorder.stopRecording();
    if (segments) liveSegments.value = segments;
    // Local-first: queued to the on-device outbox before any network
    // attempt, so the take is never lost even if the upload below fails
    // or the app gets killed before it finishes. The queued item shows
    // in the list immediately (recordings.ts merges the outbox
    // in), synced.flush() then tries to push it in the background.
    const item = await outboxStore.add({
      filePath: uri,
      // Lossless FLAC since 2026-12-04; older native builds (no mimeType
      // in the result) still record AAC .m4a.
      mimeType: mimeType ?? "audio/mp4",
      title: title.value,
      description: description.value,
      durationSeconds: duration / 1000,
      createdAt: new Date().toISOString(),
      transcript: transcript?.trim() || null,
    });
    lastRecordingId.value = item.localId;
    void syncStore.flush();
  } catch (err) {
    // Surfaced so a real failure here is visible instead of leaving the
    // panel stuck on "Saving..." forever with no explanation.
    console.error("[liveRecording] Failed to queue native recording:", err);
  } finally {
    unsubscribeTranscript();
    savingRecording.value = false;
  }
}
function toggle() {
  if (isRecording.value) void stop();
  else void start();
}
function setTitle(next: string) {
  title.value = next;
}
function setDescription(next: string) {
  description.value = next;
}
// The Recordings page selects the newly-saved recording once it lands;
// consuming resets it so the same id can't get re-selected on a later visit.
function consumeLastRecordingId() {
  const id = lastRecordingId.value;
  lastRecordingId.value = null;
  return id;
}
export const liveRecordingStore = {
  get isRecording() {
    return isRecording.value;
  },
  get elapsedSeconds() {
    return elapsedSeconds.value;
  },
  get recordingStream() {
    return recordingStream.value;
  },
  get nativeAmplitude() {
    return nativeAmplitude.value;
  },
  get savingRecording() {
    return savingRecording.value;
  },
  get starting() {
    return starting.value;
  },
  get startError() {
    return startError.value;
  },
  get failedRecording() {
    return failedRecording.value;
  },
  get lastRecordingId() {
    return lastRecordingId.value;
  },
  get title() {
    return title.value;
  },
  get description() {
    return description.value;
  },
  get liveSegments() {
    return liveSegments.value;
  },
  get livePartial() {
    return livePartial.value;
  },
  get liveStatus() {
    return liveStatus.value;
  },
  get liveVoice() {
    return liveVoice.value;
  },
  setLiveVoice,
  setTranscriptionActive,
  start,
  stop,
  toggle,
  retrySave,
  downloadFailed,
  discardFailed,
  dismissStartError,
  setTitle,
  setDescription,
  consumeLastRecordingId,
};
