import { Filesystem } from "@capacitor/filesystem";
import type { Tag } from "@recoral/shared";
import { api } from "./api";
import { base64ToBlob } from "./base64";
import { onboarding } from "./onboarding";
import { outboxStore, type PendingRecording } from "./outbox";
import { isNativePlatform } from "./platform";
import { recordingsStore } from "./recordings";
import { tagsStore } from "./tags";

// Tags made in offline mode have "local-tag-" ids. Once a server is
// connected they're matched to the server's tags by name, creating any
// that don't exist yet, so uploaded recordings keep their tags.
async function serverTagIdsFor(localIds: string[]): Promise<string[]> {
  const wanted = localIds
    .map((id) => tagsStore.localTags.find((t) => t.id === id))
    .filter((t): t is Tag => !!t && t.trashedAt === null);
  if (wanted.length === 0) return localIds.filter((id) => !id.startsWith("local-tag-"));
  const res = await api.fetch("/api/tags", { credentials: "include" });
  if (!res.ok) throw new Error("Couldn't load tags");
  const serverTags: Tag[] = await res.json();
  const ids: string[] = localIds.filter((id) => !id.startsWith("local-tag-"));
  for (const tag of wanted) {
    let match = serverTags.find((t) => t.name === tag.name && t.trashedAt === null);
    if (!match) {
      const created = await api.fetch("/api/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: tag.name, hue: tag.hue }),
      });
      if (!created.ok) throw new Error("Couldn't create tag " + tag.name);
      match = (await created.json()) as Tag;
      serverTags.push(match);
    }
    ids.push(match.id);
  }
  return [...new Set(ids)];
}

// Favourite / archive / bin / tags set while the recording was only on the
// phone, applied to the freshly uploaded server copy.
async function applyLocalState(item: PendingRecording, serverId: string) {
  const updates: Record<string, boolean> = {};
  if (item.favorite) updates.favorite = true;
  if (item.archivedAt) updates.archived = true;
  if (item.trashedAt) updates.trashed = true;
  if (Object.keys(updates).length > 0) {
    const res = await api.fetch(`/api/recordings/${serverId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(updates),
    });
    if (!res.ok) throw new Error("Couldn't apply recording state");
  }
  const tagIds = await serverTagIdsFor(item.tagIds ?? []);
  for (const tagId of tagIds) {
    const res = await api.fetch(`/api/recordings/${serverId}/tags/${tagId}`, {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) throw new Error("Couldn't tag recording");
  }
}
// Pushes whatever's in the local outbox to the server, one item at a time,
// oldest first. Stops the whole pass on the first real failure (network
// failure or a server rejection like quota) rather than hammering through the
// rest, since a failure this early usually means the rest will fail the same
// way too, best-effort per the project's sync model, not a retry-every-item
// guarantee.
let flushing = false;
async function flush() {
  // Offline mode keeps everything on the phone, nothing to push.
  if (!isNativePlatform() || flushing || onboarding.isOffline) return;
  flushing = true;
  let uploadedAny = false;
  await outboxStore.init();
  try {
    for (const item of [...outboxStore.pending].reverse()) {
      outboxStore.setUploading(item.localId);
      try {
        const { data } = await Filesystem.readFile({ path: item.filePath });
        const blob = base64ToBlob(data as string, item.mimeType);
        const recording = await recordingsStore.addRecording(
          blob,
          item.title,
          item.durationSeconds,
          item.description,
          item.transcript,
          item.createdAt,
        );
        if (!recording) {
          // A 409 (content hash already matches something on the server)
          // isn't a real failure to retry later, the content is already
          // safely up there, just under a different recording id, e.g.
          // this same file got uploaded on a previous flush and only the
          // outbox-clearing step never happened. Reconcile to the
          // existing recording and keep going instead of breaking the
          // whole pass here forever: without this, this one stuck item
          // re-fails on every single future flush (each one starting
          // from the front of the queue again) and permanently blocks
          // every real recording queued behind it too.
          const duplicate = recordingsStore.lastDuplicate;
          if (duplicate) {
            // Silently resolved, not a real error from this background
            // flush's point of view (the recording IS safely on the
            // server), so don't leave the "X is already in your
            // library" banner up for something the user never
            // actually did anything wrong in.
            recordingsStore.dismissImportError();
            await applyLocalState(item, duplicate.id);
            uploadedAny = true;
            await outboxStore.markSynced(
              item.localId,
              duplicate.id,
              item.filePath,
            );
            if (item.trashedAt) await recordingsStore.removeLocalCopies([duplicate.id]);
            continue;
          }
          break;
        }
        await applyLocalState(item, recording.id);
        uploadedAny = true;
        await outboxStore.markSynced(item.localId, recording.id, item.filePath);
        // Binned before it was uploaded: it's in the server's bin now, so
        // like any binned server recording it keeps no phone copy.
        if (item.trashedAt) await recordingsStore.removeLocalCopies([recording.id]);
      } catch (err) {
        console.error(
          "[sync] Failed to push queued recording, will retry later:",
          err,
        );
        break;
      } finally {
        outboxStore.setUploading(null);
      }
    }
  } finally {
    flushing = false;
  }
  if (uploadedAny) {
    // Every offline-mode recording is on the server now: its tags are too.
    if (outboxStore.pending.length === 0) tagsStore.clearLocalTags();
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
