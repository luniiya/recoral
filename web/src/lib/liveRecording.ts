import { state } from "$lib/reactivity";
import { outboxStore } from "./outbox";
import { RecoralRecorder } from "./nativeRecorder";
import { isNativePlatform } from "./platform";
import { recordingsStore } from "./recordings";
import { syncStore } from "./sync";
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
let mediaRecorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let timerHandle: ReturnType<typeof setInterval> | null = null;
let amplitudeHandle: ReturnType<typeof setInterval> | null = null;
let recordingStart = 0;
async function start() {
  if (isNativePlatform()) return startNative();
  return startWeb();
}
async function startWeb() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  recordingStream.value = stream;
  chunks = [];
  title.value = "";
  description.value = "";
  mediaRecorder = new MediaRecorder(stream);
  mediaRecorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  mediaRecorder.onstop = async () => {
    const blob = new Blob(chunks, {
      type: mediaRecorder?.mimeType ?? "audio/webm",
    });
    const durationSeconds = (Date.now() - recordingStart) / 1000;
    for (const track of stream.getTracks()) track.stop();
    recordingStream.value = null;
    savingRecording.value = true;
    const recording = await recordingsStore.addRecording(
      blob,
      title.value,
      durationSeconds,
      description.value,
    );
    savingRecording.value = false;
    lastRecordingId.value = recording?.id ?? null;
  };
  recordingStart = Date.now();
  mediaRecorder.start();
  isRecording.value = true;
  elapsedSeconds.value = 0;
  timerHandle = setInterval(() => {
    elapsedSeconds.value = (Date.now() - recordingStart) / 1000;
  }, 200);
}
async function startNative() {
  title.value = "";
  description.value = "";
  await RecoralRecorder.startRecording();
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
  mediaRecorder?.stop();
  isRecording.value = false;
  if (timerHandle) clearInterval(timerHandle);
}
async function stopNative() {
  isRecording.value = false;
  if (timerHandle) clearInterval(timerHandle);
  if (amplitudeHandle) clearInterval(amplitudeHandle);
  nativeAmplitude.value = 0;
  savingRecording.value = true;
  try {
    const { uri, duration } = await RecoralRecorder.stopRecording();
    // Local-first: queued to the on-device outbox before any network
    // attempt, so the take is never lost even if the upload below fails
    // or the app gets killed before it finishes. The queued item shows
    // in the list immediately (recordings.ts merges the outbox
    // in), synced.flush() then tries to push it in the background.
    const item = await outboxStore.add({
      filePath: uri,
      mimeType: "audio/mp4",
      title: title.value,
      description: description.value,
      durationSeconds: duration / 1000,
      createdAt: new Date().toISOString(),
    });
    lastRecordingId.value = item.localId;
    void syncStore.flush();
  } catch (err) {
    // Surfaced so a real failure here is visible instead of leaving the
    // panel stuck on "Saving..." forever with no explanation.
    console.error("[liveRecording] Failed to queue native recording:", err);
  } finally {
    savingRecording.value = false;
  }
}
function toggle() {
  if (isRecording.value) stop();
  else start();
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
  get lastRecordingId() {
    return lastRecordingId.value;
  },
  get title() {
    return title.value;
  },
  get description() {
    return description.value;
  },
  start,
  stop,
  toggle,
  setTitle,
  setDescription,
  consumeLastRecordingId,
};
