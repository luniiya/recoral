import { state } from "$lib/reactivity";
// Whether the mobile recorder transcribes on-device while recording
// (sherpa-onnx + Whisper tiny, fully offline, see LiveTranscriber.java).
// Device-local (localStorage), not synced to the account: it's about this
// phone's CPU/battery, not a property of the user. Defaults to on. Read
// lazily on each access so there's no init() call to forget.
const STORAGE_KEY = "recoral-live-transcription";
let enabled = state(
  typeof localStorage !== "undefined"
    ? localStorage.getItem(STORAGE_KEY) !== "false"
    : true,
);
function set(value: boolean) {
  enabled.value = value;
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(STORAGE_KEY, String(value));
  }
}
export const liveTranscriptionPreference = {
  get enabled() {
    return enabled.value;
  },
  set,
};
