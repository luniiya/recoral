import { state } from "$lib/reactivity";
import { isNativePlatform } from "./platform";
export type ThemePreference = "light" | "dark" | "system";
const STORAGE_KEY = "recoral-theme";
const ORDER: ThemePreference[] = ["system", "light", "dark"];
let preference = state<ThemePreference>("system");
function prefersDark() {
  return matchMedia("(prefers-color-scheme: dark)").matches;
}
function resolve(pref: ThemePreference): "light" | "dark" {
  return pref === "system" ? (prefersDark() ? "dark" : "light") : pref;
}
// Status bar icons default to light (made for a dark app background), which
// is invisible against this app's white light-mode background. Overlay stays
// on (not opaque, doesn't push content down), only the icon color changes.
async function syncStatusBar(resolved: "light" | "dark") {
  if (!isNativePlatform()) return;
  const { StatusBar, Style } = await import("@capacitor/status-bar");
  await StatusBar.setOverlaysWebView({ overlay: true });
  await StatusBar.setStyle({
    style: resolved === "dark" ? Style.Dark : Style.Light,
  });
}
// The installed PWA's window chrome/titlebar (desktop) reads this, and it
// used to be a hardcoded accent color left over from before the page
// background/top bar convention settled on pure white/black (never a fixed
// accent, see CLAUDE.md), which is why it showed up as a jarring orange
// titlebar regardless of the app's actual light/dark state.
function syncThemeColorMeta(resolved: "light" | "dark") {
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", resolved === "dark" ? "#000000" : "#ffffff");
}
function applyClass(pref: ThemePreference) {
  const resolved = resolve(pref);
  document.documentElement.classList.toggle("dark", resolved === "dark");
  syncThemeColorMeta(resolved);
  syncStatusBar(resolved);
}
function set(pref: ThemePreference) {
  preference.value = pref;
  if (pref === "system") localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, pref);
  applyClass(pref);
}
let initialized = false;
function init() {
  const stored = localStorage.getItem(STORAGE_KEY);
  preference.value =
    stored === "light" || stored === "dark" ? stored : "system";
  applyClass(preference.value);
  if (initialized) return;
  initialized = true;
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (preference.value === "system") applyClass("system");
  });
}
function cycle() {
  set(ORDER[(ORDER.indexOf(preference.value) + 1) % ORDER.length]);
}
// Applies the system theme visually without touching the stored preference,
// for the native app's pre-login screen (no per-user setting exists yet
// there). Call restore() to reapply the real stored preference afterwards.
function previewSystem() {
  applyClass("system");
}
function restore() {
  applyClass(preference.value);
}
export const themeStore = {
  get preference() {
    return preference.value;
  },
  init,
  set,
  cycle,
  previewSystem,
  restore,
};
