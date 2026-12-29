import { currentAccount, onAccountChange } from "./auth";
import { accountKey, type Account } from "./localCache";
import { onboarding } from "./onboarding";
import { derived, state } from "$lib/reactivity";
import { Filesystem } from "@capacitor/filesystem";
import { localDb } from "./localDb";
// Local-first recording queue (mobile only): a recording made offline (or
// where the immediate upload attempt fails) is never lost, it's saved here
// first and retried whenever the app can reach the server. The audio file
// itself already lives in the native recorder's own persistent storage
// (RecorderService writes to getFilesDir(), not cache), this just tracks the
// metadata needed to upload it later and to show it in the list meanwhile.
export interface PendingRecording {
  // Missing fields mean unknown legacy ownership. Only explicit nulls are offline.
  serverUrl?: string | null;
  userId?: string | null;
  localId: string;
  filePath: string;
  mimeType: string;
  title: string;
  description: string;
  durationSeconds: number;
  createdAt: string;
  // Produced on-device while recording (live transcription), sent along
  // with the upload so the server doesn't need to transcribe it again.
  // Optional: items queued before this existed don't have it.
  transcript?: string | null;
  // The rest of a recording's state, so recordings that only live on the
  // phone (offline mode, or not uploaded yet) can be favourited, archived,
  // binned and tagged like server ones. sync.ts applies them on upload.
  favorite?: boolean;
  archivedAt?: string | null;
  trashedAt?: string | null;
  tagIds?: string[];
}
export type PendingMeta = Partial<
  Pick<
    PendingRecording,
    | "title"
    | "description"
    | "transcript"
    | "favorite"
    | "archivedAt"
    | "trashedAt"
    | "tagIds"
  >
>;
const TRASH_RETENTION_DAYS = 30;
let pending = state<PendingRecording[]>([]);
// The pending item actively being pushed right now, if any: drives a
// pulsing ring around that one card so uploading is visible, not just a
// silent icon flip once it's done. Not persisted, purely a live UI cue.
let uploadingId = state<string | null>(null);
// Registry of "this server recording also has a playable file on this
// device", keyed by the real server id. Populated two ways: automatically
// once a recording made on this device finishes syncing (still local, just
// no longer only local), or explicitly via downloadForOffline(). Used to
// prefer local playback over a network request, and to show the
// cloud+checkmark ("both") icon instead of plain cloud ("server only").
let localFiles = state<Record<string, string>>({});
// Set every time a pending item's id resolves to a real server id, so a page
// holding onto the old local id (e.g. the just-opened RecordingDetail panel
// for a recording still mid-upload) can follow it instead of losing track of
// the recording once it's no longer in `pending` under the old id.
let lastRemap = state<{
  from: string;
  to: string;
} | null>(null);
export function isOfflineItem(item: PendingRecording) {
  return item.serverUrl === null && item.userId === null;
}
export function belongsTo(item: PendingRecording, account: Account) {
  return item.serverUrl === account.serverUrl && item.userId === account.userId;
}
const visible = derived(() => {
  const account = currentAccount();
  return pending.value.filter((item) =>
    account ? belongsTo(item, account) : onboarding.isOffline && isOfflineItem(item),
  );
});
const visibleFiles = derived(() => {
  const account = currentAccount();
  if (!account) return {};
  const prefix = accountKey(account);
  return Object.fromEntries(Object.entries(localFiles.value)
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, path]) => [key.slice(prefix.length), path]));
});

// Bind the entire offline library before the first upload, including items
// behind a network failure. They must never follow a subsequent login.
let claiming = Promise.resolve();
let initialOwner: Account | null = null;
let initPromise: Promise<void> | null = null;
function claimOffline(account: Account) {
  const changed: PendingRecording[] = [];
  pending.value = pending.value.map((item) => {
    if (!isOfflineItem(item)) return item;
    const owned = { ...item, ...account };
    changed.push(owned);
    return owned;
  });
  if (changed.length) {
    initialOwner = account;
    claiming = localDb.savePending(changed);
    void claiming.catch(() => {
      // Retry the ownership write before allowing a future flush.
      initPromise = null;
      claiming = Promise.resolve();
    });
  }
}
onAccountChange(() => {
  lastRemap.value = null;
  uploadingId.value = null;
  const account = currentAccount();
  if (account) {
    initialOwner ??= account;
    claimOffline(account);
  }
});
// Loads the phone's library from SQLite (localDb.ts). Every change after
// this is written row by row as it happens.
function init(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const [items, files] = await Promise.all([
        localDb.pending(),
        localDb.localFiles(),
      ]);
      pending.value = items;
      const account = initialOwner ?? currentAccount();
      if (account) claimOffline(account);
      localFiles.value = files;
      await purgeExpiredTrash();
    })().catch((err) => {
      console.error("[outbox] couldn't load the phone library:", err);
      initPromise = null;
    });
  }
  return initPromise.then(() => claiming);
}
// Same 30-day bin as the server, for recordings that only live here.
async function purgeExpiredTrash() {
  const cutoff = Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const expired = pending.value.filter(
    (p) => p.trashedAt && new Date(p.trashedAt).getTime() < cutoff,
  );
  for (const item of expired) await remove(item.localId);
}
async function add(
  entry: Omit<PendingRecording, "localId" | "serverUrl" | "userId">,
): Promise<PendingRecording> {
  const account = currentAccount();
  const ownership = account ?? (onboarding.isOffline ? { serverUrl: null, userId: null } : {});
  await init();
  const item: PendingRecording = {
    ...entry,
    ...ownership,
    localId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  };
  pending.value = [item, ...pending.value];
  await localDb.savePending([item]);
  return item;
}
// Deletes a recording that only lives on this phone, audio file included.
async function remove(localId: string) {
  const item = pending.value.find((p) => p.localId === localId);
  pending.value = pending.value.filter((p) => p.localId !== localId);
  await localDb.deletePending(localId);
  if (item) {
    try {
      await Filesystem.deleteFile({ path: item.filePath });
    } catch {
      // already gone
    }
  }
}
function updateMeta(localId: string, updates: PendingMeta) {
  updateMetaMany([localId], () => updates);
}
// One write for a whole multi-select action instead of one per item.
function updateMetaMany(
  localIds: string[],
  updates: (item: PendingRecording) => PendingMeta,
) {
  if (localIds.length === 0) return;
  const changed: PendingRecording[] = [];
  pending.value = pending.value.map((p) => {
    if (!localIds.includes(p.localId) || !visible.value.includes(p)) return p;
    const next = { ...p, ...updates(p) };
    changed.push(next);
    return next;
  });
  void localDb.savePending(changed);
}
function setUploading(localId: string | null) {
  uploadingId.value = localId;
}
// A pending item just finished uploading successfully: it's no longer
// unsynced, but the on-device file it was recorded to is still sitting
// right there, so it becomes a "both" (local-and-synced) entry under its
// real server id instead of just disappearing from local storage.
async function markSynced(localId: string, serverId: string, filePath: string) {
  const account = currentAccount();
  if (!account) return;
  const key = accountKey(account) + serverId;
  pending.value = pending.value.filter((p) => p.localId !== localId);
  localFiles.value = { ...localFiles.value, [key]: filePath };
  lastRemap.value = { from: localId, to: serverId };
  await localDb.markSynced(localId, key, filePath);
}
function cacheLocalFile(serverId: string, filePath: string) {
  const account = currentAccount();
  if (!account) return;
  serverId = accountKey(account) + serverId;
  localFiles.value = { ...localFiles.value, [serverId]: filePath };
  void localDb.saveLocalFile(serverId, filePath);
}
function removeLocalFile(serverId: string) {
  const account = currentAccount();
  if (!account) return;
  serverId = accountKey(account) + serverId;
  if (!(serverId in localFiles.value)) return;
  const next = { ...localFiles.value };
  delete next[serverId];
  localFiles.value = next;
  void localDb.deleteLocalFiles([serverId]);
}
export const outboxStore = {
  get pending() {
    return visible.value;
  },
  get localFiles() {
    return visibleFiles.value;
  },
  get hasLocalTags() {
    return visible.value.some((item) => item.tagIds?.some((id) => id.startsWith("local-tag-")));
  },
  get uploadingId() {
    return uploadingId.value;
  },
  get lastRemap() {
    return lastRemap.value;
  },
  init,
  add,
  remove,
  updateMeta,
  updateMetaMany,
  markSynced,
  cacheLocalFile,
  removeLocalFile,
  setUploading,
};
