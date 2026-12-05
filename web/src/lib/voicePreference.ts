import { state } from "$lib/reactivity";
// Whether the Voice tab (pitch / resonance / gender graphs) is shown on
// recordings. Off by default: it's an opt-in tool, mainly for voice
// training. Device-local for now, same pattern as liveTranscriptionPreference.
const STORAGE_KEY = "recoral-voice-analysis";
let enabled = state(localStorage.getItem(STORAGE_KEY) === "true");
function set(value: boolean) {
  enabled.value = value;
  localStorage.setItem(STORAGE_KEY, String(value));
}
export const voicePreference = {
  get enabled() {
    return enabled.value;
  },
  set,
};
