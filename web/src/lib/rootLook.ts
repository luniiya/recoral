import { state } from "$lib/reactivity";
// Canvas drawings (Voice graph, waveform) read their colours from the page
// once per draw, so they need to redraw when the theme or accent changes.
// This bumps whenever <html>'s class (dark) or style (accent variables)
// changes; read `rootLook.version` inside a draw effect.
let version = state(0);
if (typeof document !== "undefined") {
  new MutationObserver(() => {
    version.value++;
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
}
export const rootLook = {
  get version() {
    return version.value;
  },
};
