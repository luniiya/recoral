import { APP_VERSION } from "@recoral/shared";
import { isNativePlatform } from "$lib/platform";

export const REPO_URL = "https://github.com/luniiya/recoral";

/** True if version `a` is newer than `b` ("0.10.0" > "0.9.2"). */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

/**
 * A new GitHub issue with versions and platform filled in, so reports say
 * what they're about. Nothing personal: no username, server address or
 * recordings.
 */
export function bugReportUrl(serverVersion?: string): string {
  const platform = isNativePlatform() ? "Android app" : "Web";
  const body = [
    "**What happened?**",
    "",
    "",
    "**Steps to reproduce**",
    "1. ",
    "",
    "**What did you expect instead?**",
    "",
    "",
    "---",
    `Platform: ${platform}`,
    `App version: ${APP_VERSION}`,
    serverVersion ? `Server version: ${serverVersion}` : "Server: none (offline mode)",
  ].join("\n");
  const q = new URLSearchParams({ labels: "bug", body });
  return `${REPO_URL}/issues/new?${q}`;
}
