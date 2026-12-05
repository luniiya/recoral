import { state } from "$lib/reactivity";
import { Filesystem } from "@capacitor/filesystem";
import { Preferences } from "@capacitor/preferences";
// Local-first recording queue (mobile only): a recording made offline (or
// where the immediate upload attempt fails) is never lost, it's saved here
// first and retried whenever the app can reach the server. The audio file
// itself already lives in the native recorder's own persistent storage
// (RecorderService writes to getFilesDir(), not cache), this just tracks the
// metadata needed to upload it later and to show it in the list meanwhile.
export interface PendingRecording {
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
const PENDING_KEY = "recoral_outbox";
const LOCAL_FILES_KEY = "recoral_local_files";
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
let loaded = false;
// Set every time a pending item's id resolves to a real server id, so a page
// holding onto the old local id (e.g. the just-opened RecordingDetail panel
// for a recording still mid-upload) can follow it instead of losing track of
// the recording once it's no longer in `pending` under the old id.
let lastRemap = state<{
  from: string;
  to: string;
} | null>(null);
async function persist() {
  await Promise.all([
    Preferences.set({ key: PENDING_KEY, value: JSON.stringify(pending.value) }),
    Preferences.set({
      key: LOCAL_FILES_KEY,
      value: JSON.stringify(localFiles.value),
    }),
  ]);
}
async function init() {
  if (loaded) return;
  loaded = true;
  const [pendingRes, localFilesRes] = await Promise.all([
    Preferences.get({ key: PENDING_KEY }),
    Preferences.get({ key: LOCAL_FILES_KEY }),
  ]);
  if (pendingRes.value) {
    try {
      pending.value = JSON.parse(pendingRes.value);
    } catch {
      pending.value = [];
    }
  }
  if (localFilesRes.value) {
    try {
      localFiles.value = JSON.parse(localFilesRes.value);
    } catch {
      localFiles.value = {};
    }
  }
  await purgeExpiredTrash();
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
  entry: Omit<PendingRecording, "localId">,
): Promise<PendingRecording> {
  const item: PendingRecording = {
    ...entry,
    localId: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  };
  pending.value = [item, ...pending.value];
  await persist();
  return item;
}
// Deletes a recording that only lives on this phone, audio file included.
async function remove(localId: string) {
  const item = pending.value.find((p) => p.localId === localId);
  pending.value = pending.value.filter((p) => p.localId !== localId);
  await persist();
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
// One persist for a whole multi-select action instead of one per item.
function updateMetaMany(
  localIds: string[],
  updates: (item: PendingRecording) => PendingMeta,
) {
  if (localIds.length === 0) return;
  pending.value = pending.value.map((p) =>
    localIds.includes(p.localId) ? { ...p, ...updates(p) } : p,
  );
  void persist();
}
function setUploading(localId: string | null) {
  uploadingId.value = localId;
}
// A pending item just finished uploading successfully: it's no longer
// unsynced, but the on-device file it was recorded to is still sitting
// right there, so it becomes a "both" (local-and-synced) entry under its
// real server id instead of just disappearing from local storage.
async function markSynced(localId: string, serverId: string, filePath: string) {
  pending.value = pending.value.filter((p) => p.localId !== localId);
  localFiles.value = { ...localFiles.value, [serverId]: filePath };
  lastRemap.value = { from: localId, to: serverId };
  await persist();
}
function cacheLocalFile(serverId: string, filePath: string) {
  localFiles.value = { ...localFiles.value, [serverId]: filePath };
  void persist();
}
function removeLocalFile(serverId: string) {
  if (!(serverId in localFiles.value)) return;
  const next = { ...localFiles.value };
  delete next[serverId];
  localFiles.value = next;
  void persist();
}
export const outboxStore = {
  get pending() {
    return pending.value;
  },
  get localFiles() {
    return localFiles.value;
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
