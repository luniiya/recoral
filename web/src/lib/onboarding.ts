import { state } from "$lib/reactivity";
import { api } from "./api";
import { isNativePlatform } from "./platform";
// Only meaningful on mobile: the desktop webUI always talks to its own
// origin, so there's nothing to pick. Persisted so the choice sticks across
// app restarts, exactly once, not re-asked every launch.
//
// "offline": no server and no account, the whole library lives on the
// phone (outbox.ts holds it, nothing ever uploads). Connecting a server
// later (connectServer) keeps that library and uploads it after login.
const STORAGE_KEY = "recoral_onboarding_mode";
type OnboardingMode = "server" | "offline";
function readStored(): OnboardingMode | null {
  if (typeof localStorage === "undefined") return null;
  const value = localStorage.getItem(STORAGE_KEY);
  return value === "server" || value === "offline" ? value : null;
}
// Offline first: a fresh install on the phone starts straight in offline
// mode, connecting a server is opt-in from the Account tab.
let initial = readStored();
if (initial === null && isNativePlatform()) {
  initial = "offline";
  if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, initial);
}
let mode = state<OnboardingMode | null>(initial);
api.setOffline(mode.value === "offline");
function setMode(next: OnboardingMode | null) {
  mode.value = next;
  api.setOffline(next === "offline");
  if (typeof localStorage === "undefined") return;
  if (next) localStorage.setItem(STORAGE_KEY, next);
  else localStorage.removeItem(STORAGE_KEY);
}
function completeWithServer(serverUrl: string) {
  api.setBaseUrl(serverUrl);
  setMode("server");
}
function completeOffline() {
  api.setBaseUrl(null);
  setMode("offline");
}
function reset() {
  setMode(null);
  api.setBaseUrl(null);
}
export const onboarding = {
  get mode() {
    return mode.value;
  },
  get isOffline() {
    return mode.value === "offline";
  },
  get needsSetup() {
    return isNativePlatform() && mode.value === null;
  },
  completeWithServer,
  completeOffline,
  reset,
};
