import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
// Hand-written custom native plugin (mobile/android/.../recorder/), not an
// installed package: no drop-in Capacitor audio recorder plugin actually
// implements a real Android foreground service, which is the one thing that
// has to be reliable here (recording must survive the app backgrounding or
// the screen locking). See RecorderService.java for the actual mechanism.
export type PermissionState =
  "prompt" | "prompt-with-rationale" | "granted" | "denied";
export interface StartRecordingOptions {
  bitRate?: number;
  sampleRate?: number;
  // On-device live transcription (sherpa-onnx + Whisper tiny, fully offline,
  // see LiveTranscriber.java). Results arrive as "liveTranscript" events.
  liveTranscription?: boolean;
}
export interface TranscriptSegment {
  text: string;
  startMs: number;
  endMs: number;
  // Whisper's auto-detected language code for this segment, e.g. "en", "fr".
  lang: string;
}
export interface LiveTranscriptEvent extends TranscriptSegment {
  // false = an in-progress guess for speech that's still going, replaced by
  // the next event; true = settled, appended to the transcript for good.
  isFinal: boolean;
}
export type LiveTranscriptStatus = "loading" | "ready" | "unavailable";
export interface StopRecordingResult {
  uri: string;
  duration: number;
  segments?: TranscriptSegment[];
  transcript?: string;
  // "audio/flac" since 2026-12-04, absent from older native builds (AAC).
  mimeType?: string;
}
export interface RecordingStatusResult {
  status: "INACTIVE" | "RECORDING" | "PAUSED";
}
export interface AmplitudeResult {
  value: number;
}
export interface PermissionResult {
  recordAudio: PermissionState;
}
export interface RecoralRecorderPlugin {
  startRecording(options?: StartRecordingOptions): Promise<void>;
  pauseRecording(): Promise<void>;
  resumeRecording(): Promise<void>;
  stopRecording(): Promise<StopRecordingResult>;
  cancelRecording(): Promise<void>;
  getRecordingStatus(): Promise<RecordingStatusResult>;
  getCurrentAmplitude(): Promise<AmplitudeResult>;
  checkPermissions(): Promise<PermissionResult>;
  requestPermissions(): Promise<PermissionResult>;
  // Retranscribe a saved recording on the phone (FileTranscriber.java).
  // `path` is a file:// URI of the audio on this device.
  transcribeFile(options: {
    path: string;
  }): Promise<{ transcript: string; segments: TranscriptSegment[] }>;
  cancelFileTranscription(): Promise<void>;
  // Whisper only runs while the Transcription tab is open; it catches up
  // when opened (LiveTranscriber.setActive).
  setTranscriptionActive(options: { active: boolean }): Promise<void>;
  // Mic audio for the live Voice graph, as "voicePcm" events.
  setLiveVoice(options: { enabled: boolean }): Promise<void>;
  addListener(
    eventName: "voicePcm",
    listener: (event: { rate: number; data: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "fileTranscriptProgress",
    listener: (event: { progress: number }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "liveTranscript",
    listener: (event: LiveTranscriptEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "liveTranscriptStatus",
    listener: (event: { status: LiveTranscriptStatus }) => void,
  ): Promise<PluginListenerHandle>;
}
export const RecoralRecorder =
  registerPlugin<RecoralRecorderPlugin>("RecoralRecorder");
