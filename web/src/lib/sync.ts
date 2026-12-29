import { Filesystem } from "@capacitor/filesystem";
import type { Tag } from "@recoral/shared";
import { api } from "./api";
import { base64ToBlob } from "./base64";
import { currentAccount } from "./auth";
import type { Account } from "./localCache";
import { belongsTo, outboxStore, type PendingRecording } from "./outbox";
import { isNativePlatform } from "./platform";
import { recordingsStore } from "./recordings";
import { tagsStore } from "./tags";

// Tags made in offline mode have "local-tag-" ids. Once a server is
// connected they're matched to the server's tags by name, creating any
// that don't exist yet, so uploaded recordings keep their tags.
async function serverTagIdsFor(account: Account, localIds: string[]): Promise<string[]> {
  const wanted = localIds
    .map((id) => tagsStore.localTags.find((t) => t.id === id))
    .filter((t): t is Tag => !!t && t.trashedAt === null);
  if (wanted.length === 0) return localIds.filter((id) => !id.startsWith("local-tag-"));
  const res = await request(account, "/api/tags", { credentials: "include" });
  const serverTags: Tag[] = await res.json();
  const ids: string[] = localIds.filter((id) => !id.startsWith("local-tag-"));
  for (const tag of wanted) {
    let match = serverTags.find((t) => t.name === tag.name && t.trashedAt === null);
    if (!match) {
      const created = await request(account, "/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: tag.name, hue: tag.hue }),
      });
      match = (await created.json()) as Tag;
      serverTags.push(match);
    }
    ids.push(match.id);
  }
  return [...new Set(ids)];
}

// Favourite / archive / bin / tags set while the recording was only on the
// phone, applied to the freshly uploaded server copy.
async function applyLocalState(account: Account, item: PendingRecording, serverId: string) {
  const updates: Record<string, boolean> = {};
  if (item.favorite) updates.favorite = true;
  if (item.archivedAt) updates.archived = true;
  if (item.trashedAt) updates.trashed = true;
  if (Object.keys(updates).length > 0) {
    await request(account, `/api/recordings/${serverId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(updates),
    });
  }
  const tagIds = await serverTagIdsFor(account, item.tagIds ?? []);
  for (const tagId of tagIds) {
    await request(account, `/api/recordings/${serverId}/tags/${tagId}`, {
      method: "POST",
      credentials: "include",
    });
  }
}
async function request(account: Account, path: string, init: RequestInit) {
  if (currentAccount() !== account) throw new Error("Session changed");
  const response = await api.fetch(path, init);
  if (!response.ok) throw response;
  return response;
}

function permanent(status: number) {
  return status >= 400 && status < 500 && ![401, 403, 408, 425, 429].includes(status);
}

// Keep rejected recordings on the phone. Skip them for this pass so a
// single invalid file can't starve the queue. Stop on transient failures.
let flushing: Account | null = null;
async function flush() {
  const account = currentAccount();
  if (!isNativePlatform() || !account?.serverUrl || !api.token || flushing === account) return;
  flushing = account;
  let uploadedAny = false;
  try {
    await outboxStore.init();
    for (const item of [...outboxStore.pending].reverse()) {
      if (currentAccount() !== account) return;
      if (!belongsTo(item, account)) continue;
      outboxStore.setUploading(item.localId);
      try {
        const { data } = await Filesystem.readFile({ path: item.filePath });
        if (currentAccount() !== account) return;
        const result = await recordingsStore.uploadRecording(
          base64ToBlob(data as string, item.mimeType),
          item.title,
          item.durationSeconds,
          item.description,
          item.transcript,
          item.createdAt,
        );
        if (currentAccount() !== account) return;
        // A 409 with an existing recording can follow an interrupted upload.
        const recording = result.recording ?? result.duplicate;
        if (!recording) {
          if (result.status && permanent(result.status)) continue;
          break;
        }
        await applyLocalState(account, item, recording.id);
        if (currentAccount() !== account) return;
        uploadedAny = true;
        await outboxStore.markSynced(item.localId, recording.id, item.filePath);
        if (currentAccount() !== account) return;
        if (item.trashedAt) await recordingsStore.removeLocalCopies([recording.id]);
      } catch (err) {
        if (currentAccount() !== account) return;
        if (err instanceof Response && permanent(err.status)) continue;
        console.error("[sync] Failed to push queued recording, will retry later:", err);
        break;
      } finally {
        if (flushing === account) outboxStore.setUploading(null);
      }
    }
  } finally {
    if (flushing === account) flushing = null;
  }
  if (uploadedAny && currentAccount() === account) {
    if (!outboxStore.hasLocalTags) tagsStore.clearLocalTags();
    await Promise.all([recordingsStore.load(), tagsStore.load()]);
  }
}
let initialized = false;
async function init() {
  if (!isNativePlatform() || initialized) return;
  initialized = true;
  // The browser 'online' event is unreliable inside a WebView (confirmed:
  // toggling airplane mode off did not resume a stalled sync), Network
  // asks Android's own ConnectivityManager instead, which actually fires.
  const { Network } = await import("@capacitor/network");
  Network.addListener("networkStatusChange", (status) => {
    if (status.connected) void flush();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flush();
  });
  void flush();
}
export const syncStore = { flush, init };
