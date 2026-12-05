import { isNativePlatform } from "./platform";

// Startup timing marks read by tools/startup-bench.sh. Unlike bootLog (dev
// only), these also fire in the production bundle the Android app ships,
// since that is the build whose cold start we actually care about. Each mark
// logs once, as an absolute epoch timestamp, so the bench script can line it
// up against the native process start logged by MainActivity. Native app
// only: a desktop browser tab never logs them.
const seen = new Set<string>();
export function startupMark(name: string) {
  if (seen.has(name) || !isNativePlatform()) return;
  seen.add(name);
  console.log(`[startup] ${name} ${Date.now()}`);
}
// Marks the frame after the current one, i.e. roughly when what was just
// committed has actually been painted.
export function startupMarkAfterPaint(name: string) {
  if (seen.has(name) || !isNativePlatform()) return;
  requestAnimationFrame(() => setTimeout(() => startupMark(name), 0));
}
