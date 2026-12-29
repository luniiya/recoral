import { state, derived } from "$lib/reactivity";
import type { ExportFormat, Recording, RecordingEdits } from "@recoral/shared";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { api } from "./api";
import { bulkJobStore } from "./bulkJob";
import { currentAccount, onAccountChange } from "./auth";
import { accountKey, readLocalCache, writeLocalCache } from "./localCache";
import { onboarding } from "./onboarding";
import { outboxStore } from "./outbox";
import { localDb } from "./localDb";
import { isNativePlatform } from "./platform";
import type { SearchFields } from "./recordingFilter";
import { ancestorTagIds } from "./tagPath";
import { tagsStore } from "./tags";
const TRASH_RETENTION_DAYS = 30;
// Mobile only. 'local': still in the outbox, not on the server at all yet
// (device-only icon). 'uploading': actively being pushed right now (pulsing
// ring on its card). 'local-and-synced': on the server AND this device still
// has a playable local copy (cloud+check icon). Anything without this field
// is server-only, no local copy on this device (plain cloud icon).
export interface DisplayRecording extends Recording {
  syncStatus?: "local" | "uploading" | "local-and-synced";
}
function isLocalId(id: string) {
  return id.startsWith("local-");
}
function withSyncStatus(r: Recording): DisplayRecording {
  return outboxStore.localFiles[r.id]
    ? { ...r, syncStatus: "local-and-synced" }
    : r;
}
// Desktop web keeps its last-known list in localStorage. The phone keeps it
// in SQLite (localDb.ts), which has no 5 MB cap for transcripts.
const CACHED_RECORDINGS_KEY = "recoral_cached_recordings";
// Server recordings (offline mode has none, everything is in the outbox).
const all = state<Recording[]>([]);
const loaded = state(false);
let haveServerList = false;
function saveServerCache(list: Recording[]) {
  const account = currentAccount();
  if (!account) return;
  const prefix = accountKey(account);
  if (isNativePlatform()) void localDb.replaceServerRecordings(prefix, list);
  else writeLocalCache(CACHED_RECORDINGS_KEY + prefix, list);
}
let search = state("");
// Which fields count as a match, toggleable in the filter panel. Transcript
// defaults off (a transcript is a big loose blob of text, a hit there is
// less "intentional" than a title/description match), title/description
// default on.
let searchFields = state<SearchFields>({
  title: true,
  description: true,
  transcript: false,
});
// Ids the server confirmed match the current `search` + `searchFields`
// combination, once it answers, or null if there's no server answer yet for
// that exact combination (still debouncing, in flight, offline, or timed
// out). See recordingFilter.ts's matchesSearch(): the local substring match
// (already covering title/description/transcript, the whole library is
// always loaded client-side today) is what's shown instantly and what's used
// whenever this is null, this is purely a reconcile-when-available layer on
// top, forward-looking for whenever search needs to cover data the client
// doesn't have loaded, see TODO.md.
let serverSearchIds = state<string[] | null>(null);
let serverSearchKey = state<string | null>(null);
let searchDebounce: ReturnType<typeof setTimeout> | null = null;
function searchKey(query: string, fields: SearchFields): string {
  return `${query}|${fields.title ? 1 : 0}|${fields.description ? 1 : 0}|${fields.transcript ? 1 : 0}`;
}
let selectedTagIds = state<string[]>([]);
// yyyy-mm-dd (native <input type="date"> format), inclusive on both ends,
// either end can be open (null) for a one-sided range. Combines with
// selectedTagIds and search as an AND, same as they combine with each other,
// see recordingFilter.ts.
let dateFrom = state<string | null>(null);
let dateTo = state<string | null>(null);
let importError = state<string | null>(null);
onAccountChange(() => {
  all.value = [];
  loaded.value = false;
  haveServerList = false;
  importError.value = null;
  clearFilters();
  setSearch("");
  const account = currentAccount();
  if (!account) return;
  const prefix = accountKey(account);
  if (!isNativePlatform()) {
    all.value = readLocalCache<Recording[]>(CACHED_RECORDINGS_KEY + prefix, []);
    return;
  }
  void localDb.serverRecordings(prefix).then((cached) => {
    if (account === currentAccount() && !haveServerList) all.value = cached;
  }).catch((err) => console.error("[recordings] cache read failed:", err));
});
function pendingAsRecordings(): DisplayRecording[] {
  return outboxStore.pending.map((p) => ({
    id: p.localId,
    title: p.title,
    description: p.description,
    createdAt: p.createdAt,
    durationSeconds: p.durationSeconds,
    transcript: p.transcript ?? null,
    transcriptStatus: p.transcript ? "done" : "none",
    favorite: p.favorite ?? false,
    archivedAt: p.archivedAt ?? null,
    trashedAt: p.trashedAt ?? null,
    tagIds: p.tagIds ?? [],
    syncStatus: p.localId === outboxStore.uploadingId ? "uploading" : "local",
  }));
}
// Every recording this device knows about: the ones only on the phone
// (outbox) first, then the server's.
let everything = derived<DisplayRecording[]>(() => [
  ...pendingAsRecordings(),
  ...all.value.map(withSyncStatus),
]);
let active = derived(() =>
  everything.value.filter((r) => r.trashedAt === null && r.archivedAt === null),
);
let archived = derived(() =>
  everything.value.filter((r) => r.trashedAt === null && r.archivedAt !== null),
);
let trashed = derived(() =>
  everything.value.filter((r) => r.trashedAt !== null),
);
let favorites = derived(() =>
  everything.value.filter((r) => r.trashedAt === null && r.favorite),
);
function audioUrl(id: string) {
  // Not uploaded yet, or on the server but this device also still has the
  // file (either it was recorded here, or explicitly downloaded for
  // offline use): play straight from that local file rather than the
  // network. Capacitor.convertFileSrc() (not fetch(), which hangs
  // indefinitely for this app's own internal storage on this WebView, see
  // liveRecording.ts) is the standard way to hand a native file to
  // an <audio>/<video> element. Preferring it even when online avoids an
  // unnecessary network request and guarantees offline playback works.
  const pendingItem = outboxStore.pending.find((p) => p.localId === id);
  if (pendingItem) return Capacitor.convertFileSrc(pendingItem.filePath);
  const localPath = outboxStore.localFiles[id];
  if (localPath) return Capacitor.convertFileSrc(localPath);
  // <audio src> loads directly, with no way to attach an Authorization
  // header, so the token (when auth is token-based, i.e. mobile) has to
  // ride along as a query param instead.
  // ?v= changes when the audio is edited, so nothing plays a cached old copy.
  return serverAudioUrl(id, `v=${audioVersion(id)}`);
}
function serverAudioUrl(id: string, query: string) {
  const path = `/api/recordings/${id}/audio?${query}`;
  return api.token
    ? api.url(`${path}&token=${encodeURIComponent(api.token)}`)
    : api.url(path);
}
/** Bumps whenever the recording's audio file changes (edit saved / reverted). */
function audioVersion(id: string): number {
  return all.value.find((r) => r.id === id)?.audioVersion ?? 0;
}
// ---- Editing (server recordings only) --------------------------------------
/** The untouched original, which the editor always works on. */
function originalAudioUrl(id: string) {
  return serverAudioUrl(id, `original=1&v=${audioVersion(id)}`);
}
async function editError(res: Response, fallback: string): Promise<Error> {
  const body = await res.json().catch(() => ({}));
  return new Error((body as { error?: string }).error ?? fallback);
}
/** Saves edits as a new "<title> edited" recording (the original is left
 * as it is) and returns the copy. null reverts a recording that the first
 * version of the editor changed in place; this phone's copy of the old audio
 * is dropped then. */
async function saveEdits(id: string, edits: RecordingEdits | null, displayTitle?: string): Promise<Recording> {
  const account = currentAccount();
  const res = await api.fetch(`/api/recordings/${id}/edits`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ edits, displayTitle }),
  });
  if (!res.ok) throw await editError(res, "Couldn't save the edits");
  const recording: Recording = await res.json();
  if (account !== currentAccount()) throw new Error("Session changed");
  if (recording.id === id) {
    all.value = all.value.map((r) => (r.id === id ? recording : r));
    if (isNativePlatform()) await removeLocalCopies([id]);
  } else if (!all.value.some((r) => r.id === recording.id)) {
    all.value = [recording, ...all.value];
  }
  saveServerCache(all.value);
  return recording;
}
/** A few seconds from `at` (original timeline) with the effects applied. */
async function previewEffects(id: string, edits: RecordingEdits, at: number): Promise<Blob> {
  const res = await api.fetch(`/api/recordings/${id}/edits/preview`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ edits, at }),
  });
  if (!res.ok) throw await editError(res, "Couldn't preview the effects");
  return res.blob();
}
// The recording's raw file bytes, for in-app analysis (Voice tab). Local
// files are read through Filesystem rather than fetch() on their
// convertFileSrc() URL, which hangs on this WebView for the app's own
// storage (see audioUrl() above).
async function audioBytes(id: string): Promise<ArrayBuffer> {
  const localPath =
    outboxStore.pending.find((p) => p.localId === id)?.filePath ??
    outboxStore.localFiles[id];
  if (localPath && isNativePlatform()) {
    const { data } = await Filesystem.readFile({ path: localPath });
    if (data instanceof Blob) return data.arrayBuffer();
    const chars = atob(data);
    const bytes = new Uint8Array(chars.length);
    for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
    return bytes.buffer;
  }
  const res = await fetch(audioUrl(id), { credentials: "include" });
  if (!res.ok) throw new Error(`Couldn't load audio (${res.status})`);
  return res.arrayBuffer();
}
// Download/share go through the server's /export route, which converts to
// whichever format the user picked in ExportFormatDialog ("original" = the
// stored file as-is), named after the recording's display title via
// Content-Disposition.
function exportPath(id: string, name: string, format: ExportFormat) {
  return `/api/recordings/${id}/export?name=${encodeURIComponent(name)}&format=${format}`;
}
function exportUrl(id: string, name: string, format: ExportFormat) {
  const path = exportPath(id, name, format);
  return api.token
    ? api.url(`${path}&token=${encodeURIComponent(api.token)}`)
    : api.url(path);
}
// Native only: fetches the export into the app's cache directory under the
// recording's real name, so whoever it's shared with gets "My title.flac",
// not an internal "downloaded-<uuid>.webm".
async function exportForShare(
  id: string,
  name: string,
  format: ExportFormat,
): Promise<string> {
  const res = await api.fetch(exportPath(id, name, format));
  if (!res.ok) throw new Error("Failed to export recording");
  const blob = await res.blob();
  const extension = extensionForMime(
    res.headers.get("Content-Type") ?? blob.type,
    "audio",
  );
  const base64 = await blobToBase64(blob);
  const { uri } = await Filesystem.writeFile({
    path: `share/${name.replace(/[\\/:*?"<>|]/g, "_")}.${extension}`,
    data: base64,
    directory: Directory.Cache,
    recursive: true,
  });
  return uri;
}
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      resolve((reader.result as string).split(",")[1] ?? "");
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
// `audio/mp4` is audio-only MPEG-4/AAC content, conventionally `.m4a`, and
// `audio/mpeg` is `.mp3`; the raw MIME subtype is wrong for both.
function extensionForMime(mimeType: string, fallback: string) {
  const subtype = mimeType.split("/")[1]?.split(";")[0];
  if (subtype === "mp4" || subtype === "x-m4a") return "m4a";
  if (subtype === "mpeg") return "mp3";
  if (subtype === "ogg") return "opus";
  if (subtype === "x-flac") return "flac";
  if (subtype === "x-wav" || subtype === "wave") return "wav";
  return subtype || fallback;
}
// The actual on-device file path for a recording, if it has one (still
// pending upload, or synced-with-local-copy, or explicitly downloaded).
// Native only, used for sharing an actual file rather than a URL (which
// would need to embed the bearer token, leaking it to whoever it's shared
// with) and for showing "already downloaded" state in the detail panel.
function localFilePath(id: string): string | null {
  const pendingItem = outboxStore.pending.find((p) => p.localId === id);
  if (pendingItem) return pendingItem.filePath;
  return outboxStore.localFiles[id] ?? null;
}
// Mobile only: "Download" puts a real file in the phone's Downloads folder
// (DownloadsPlugin.java copies it there; it also shows the "Saved" toast).
// `format` null = the recording's own local file as-is (not uploaded yet,
// so there's no server copy to convert).
const Downloads = registerPlugin<{
  save(options: { path: string; name: string; mime: string }): Promise<{ name: string }>;
}>("Downloads");
const MIME_FOR_EXTENSION: Record<string, string> = {
  m4a: "audio/mp4", mp3: "audio/mpeg", opus: "audio/ogg", ogg: "audio/ogg",
  flac: "audio/flac", wav: "audio/wav", webm: "audio/webm", aac: "audio/aac",
};
async function saveToDownloads(id: string, name: string, format: ExportFormat | null): Promise<string> {
  const exported = format !== null;
  const path = exported ? await exportForShare(id, name, format) : localFilePath(id);
  if (!path) throw new Error("No local file to save");
  const extension = path.split(".").pop()?.toLowerCase() ?? "audio";
  const safeName = `${name.replace(/[\\/:*?"<>|]/g, "_")}.${extension}`;
  try {
    const { name: saved } = await Downloads.save({
      path,
      name: safeName,
      mime: MIME_FOR_EXTENSION[extension] ?? "application/octet-stream",
    });
    return saved;
  } finally {
    // The export was only a temporary copy in the cache.
    if (exported) void Filesystem.deleteFile({ path }).catch(() => {});
  }
}
// Mobile only: fetches the audio from the server once and writes it to the
// app's own internal storage, so it plays back with no network afterwards
// (audioUrl() above then prefers this local copy automatically).
async function downloadForOffline(id: string): Promise<void> {
  const account = currentAccount();
  // api.fetch() already resolves the path against the base URL and attaches
  // the Authorization header itself (it's a real fetch() call, unlike
  // <audio src> which can't attach headers, hence that path's ?token= trick
  // in audioUrl() above). Passing an already-absolute URL in here would
  // double up the base URL on top of itself.
  const res = await api.fetch(`/api/recordings/${id}/audio`);
  if (!res.ok) throw new Error("Failed to download recording");
  const blob = await res.blob();
  const base64 = await blobToBase64(blob);
  const ext = extensionForMime(blob.type, "bin");
  const { uri } = await Filesystem.writeFile({
    path: `recordings/downloaded-${id}-${crypto.randomUUID()}.${ext}`,
    data: base64,
    directory: Directory.Data,
    recursive: true,
  });
  if (account !== currentAccount()) return;
  outboxStore.cacheLocalFile(id, uri);
}
function stripExtension(filename: string) {
  return filename.replace(/\.[^./]+$/, "");
}
function readDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio(url);
    audio.addEventListener("loadedmetadata", () =>
      resolve(audio.duration || 0),
    );
    audio.addEventListener("error", () => resolve(0));
  });
}
async function load() {
  if (onboarding.isOffline) {
    all.value = [];
    loaded.value = true;
    return;
  }
  const account = currentAccount();
  if (!account) return;
  try {
    // Bounded, see tags.ts's load() / auth.ts's refresh() for
    // why: an unreachable server otherwise leaves this hanging for however
    // long the OS network stack takes to give up on its own.
    const res = await api.fetch("/api/recordings", {
      credentials: "include",
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const list: Recording[] = await res.json();
      if (account !== currentAccount()) return;
      haveServerList = true;
      const before = new Map(all.value.map((r) => [r.id, r.audioVersion ?? 0]));
      all.value = list;
      saveServerCache(all.value);
      void cleanUpLocalCopies(all.value);
      // Edited elsewhere since this phone saved its copy: that copy is stale.
      if (isNativePlatform()) {
        void removeLocalCopies(
          list
            .filter((r) => before.has(r.id) && before.get(r.id) !== (r.audioVersion ?? 0))
            .map((r) => r.id),
        );
      }
    }
  } catch {
    // Offline: keep showing whatever was cached from the last successful load.
  } finally {
    if (account === currentAccount()) loaded.value = true;
  }
}
async function upload(
  file: File | Blob,
  filename: string,
  title: string,
  durationSeconds: number,
  description?: string,
  transcript?: string | null,
  createdAt?: string,
) {
  const form = new FormData();
  form.append("file", file, filename);
  form.append("title", title);
  form.append("durationSeconds", String(durationSeconds));
  if (description) form.append("description", description);
  if (transcript) form.append("transcript", transcript);
  if (createdAt) form.append("createdAt", createdAt);
  const account = currentAccount();
  if (!account) throw new Error("No active account");
  const res = await api.fetch("/api/recordings", {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (account !== currentAccount()) throw new Error("Session changed");
    return {
      status: res.status,
      duplicate: res.status === 409 ? body.existing as Recording | undefined : undefined,
      error: (body.error as string) ?? "Something went wrong",
    };
  }
  const recording: Recording = await res.json();
  if (account !== currentAccount()) throw new Error("Session changed");
  all.value = [recording, ...all.value];
  return { recording };
}
// Offline mode: an imported file is copied into the app's own storage and
// becomes a phone-only recording, like one recorded here.
async function importLocally(file: File, durationSeconds: number) {
  const ext = file.name.match(/\.([^./]+)$/)?.[1]?.toLowerCase()
    ?? extensionForMime(file.type, "bin");
  const { uri } = await Filesystem.writeFile({
    path: `recordings/import-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`,
    data: await blobToBase64(file),
    directory: Directory.Data,
    recursive: true,
  });
  if (!onboarding.isOffline) return;
  await outboxStore.add({
    filePath: uri,
    mimeType: file.type || "application/octet-stream",
    title: stripExtension(file.name),
    description: "",
    durationSeconds,
    createdAt: new Date(file.lastModified || Date.now()).toISOString(),
    transcript: null,
  });
}
async function importFiles(files: FileList | File[]) {
  const account = currentAccount();
  const errors: string[] = [];
  for (const file of Array.from(files)) {
    if (!file.type.startsWith("audio/")) continue;
    const objectUrl = URL.createObjectURL(file);
    const durationSeconds = await readDuration(objectUrl);
    URL.revokeObjectURL(objectUrl);
    if (account !== currentAccount()) return;
    if (onboarding.isOffline && isNativePlatform()) {
      try {
        await importLocally(file, durationSeconds);
      } catch {
        errors.push(`Couldn't import ${file.name}`);
      }
      continue;
    }
    const result = await upload(
      file,
      file.name,
      stripExtension(file.name),
      durationSeconds,
    );
    if (result.error) errors.push(result.error);
  }
  if (account !== currentAccount()) return;
  if (errors.length > 0) {
    importError.value =
      errors.length === 1
        ? errors[0]
        : `${errors.length} files weren't imported`;
  }
}
async function uploadRecording(
  blob: Blob,
  title: string,
  durationSeconds: number,
  description?: string,
  transcript?: string | null,
  createdAt?: string,
) {
  // Filename extension matters server-side (extensionFor() in recordings.ts
  // prefers it over the blob's own MIME type), so a hardcoded .webm here
  // would mislabel native recordings, which are real .m4a/AAC content.
  // `audio/mp4` (what the native recorder's blob is tagged as, see
  // liveRecording.ts) maps to `.m4a` specifically, not the literal
  // `.mp4` MIME subtype: it's audio-only MPEG-4/AAC content, the same file
  // the native side already saved on-device with a `.m4a` name, `.mp4`
  // conventionally implies a video-capable container even though the box
  // format is technically identical.
  const ext = extensionForMime(blob.type, "webm");
  return upload(
    blob,
    `recording.${ext}`,
    title,
    durationSeconds,
    description,
    transcript,
    createdAt,
  );
}
async function addRecording(...args: Parameters<typeof uploadRecording>): Promise<Recording | null> {
  const account = currentAccount();
  const result = await uploadRecording(...args);
  if (account !== currentAccount()) return null;
  if (result.error) {
    importError.value = result.error;
    return null;
  }
  return result.recording ?? null;
}
function dismissImportError() {
  importError.value = null;
}
async function patch(
  id: string,
  updates: Partial<{
    title: string;
    description: string;
    favorite: boolean;
    archived: boolean;
    trashed: boolean;
  }>,
) {
  const account = currentAccount();
  // Favorite/archive/trash need a recording that actually exists server-side.
  // Title/description on a still-local one are handled by their own
  // functions below before ever reaching here.
  if (isLocalId(id)) return;
  const res = await api.fetch(`/api/recordings/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(updates),
  });
  if (res.ok) {
    const updated: Recording = await res.json();
    if (account !== currentAccount()) return;
    all.value = all.value.map((r) => (r.id === id ? updated : r));
  }
}
function updateTitle(id: string, title: string) {
  if (isLocalId(id)) return outboxStore.updateMeta(id, { title });
  patch(id, { title });
}
function updateDescription(id: string, description: string) {
  if (isLocalId(id)) return outboxStore.updateMeta(id, { description });
  patch(id, { description });
}
function pendingItem(id: string) {
  return outboxStore.pending.find((p) => p.localId === id);
}
function toggleFavorite(id: string) {
  if (isLocalId(id)) {
    const item = pendingItem(id);
    if (item) outboxStore.updateMeta(id, { favorite: !item.favorite });
    return;
  }
  const recording = all.value.find((r) => r.id === id);
  if (recording) patch(id, { favorite: !recording.favorite });
}
const nowIso = () => new Date().toISOString();
function archive(id: string) {
  if (isLocalId(id)) return outboxStore.updateMeta(id, { archivedAt: nowIso() });
  patch(id, { archived: true });
}
function unarchive(id: string) {
  if (isLocalId(id)) return outboxStore.updateMeta(id, { archivedAt: null });
  patch(id, { archived: false });
}
function trash(id: string) {
  if (isLocalId(id)) return outboxStore.updateMeta(id, { trashedAt: nowIso() });
  // Goes to the server's bin, so the phone's copy isn't needed any more.
  void removeLocalCopies([id]);
  patch(id, { trashed: true });
}
function restore(id: string) {
  if (isLocalId(id)) return outboxStore.updateMeta(id, { trashedAt: null });
  patch(id, { trashed: false });
}
async function deleteForever(id: string) {
  const account = currentAccount();
  if (isLocalId(id)) {
    await outboxStore.remove(id);
    return;
  }
  await removeLocalCopies([id]);
  if (account !== currentAccount()) return;
  all.value = all.value.filter((r) => r.id !== id);
  await api.fetch(`/api/recordings/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
}
// Deletes this phone's copy of server recordings. The server copy is
// untouched, playback streams it from then on. Ids without a local copy are
// skipped.
async function removeLocalCopies(ids: string[]) {
  const account = currentAccount();
  const withCopy = ids.filter((id) => outboxStore.localFiles[id]);
  for (const id of withCopy) {
    if (account !== currentAccount()) return;
    const path = outboxStore.localFiles[id];
    outboxStore.removeLocalFile(id);
    try {
      await Filesystem.deleteFile({ path });
    } catch {
      // already gone, nothing to clean up
    }
  }
}
// A recording binned on the server (from here, the web app or another
// phone) doesn't keep a copy on this phone: the server's bin has it.
async function cleanUpLocalCopies(list: Recording[]) {
  if (!isNativePlatform()) return;
  await removeLocalCopies(
    list.filter((r) => r.trashedAt !== null).map((r) => r.id),
  );
}
// "Free up space": drops the phone copy of everything that's safely on the
// server. Phone-only recordings (not uploaded yet) are never touched.
async function freeUpSpace(): Promise<number> {
  const onServer = new Set(all.value.map((r) => r.id));
  const ids = Object.keys(outboxStore.localFiles).filter((id) =>
    onServer.has(id),
  );
  await removeLocalCopies(ids);
  return ids.length;
}
export interface PhoneStorage {
  backedUp: { count: number; bytes: number };
  phoneOnly: { count: number; bytes: number };
}
async function fileSize(path: string): Promise<number> {
  try {
    return (await Filesystem.stat({ path })).size;
  } catch {
    return 0;
  }
}
// How much of the phone the recordings take, split into what "Free up
// space" can remove (backed up) and what it can't (only on this phone).
async function phoneStorage(): Promise<PhoneStorage> {
  await outboxStore.init();
  const onServer = new Set(all.value.map((r) => r.id));
  const backedUpPaths = Object.entries(outboxStore.localFiles)
    .filter(([id]) => onServer.has(id))
    .map(([, path]) => path);
  const phoneOnlyPaths = outboxStore.pending.map((p) => p.filePath);
  const sum = async (paths: string[]) =>
    (await Promise.all(paths.map(fileSize))).reduce((a, b) => a + b, 0);
  const [backedUpBytes, phoneOnlyBytes] = await Promise.all([
    sum(backedUpPaths),
    sum(phoneOnlyPaths),
  ]);
  return {
    backedUp: { count: backedUpPaths.length, bytes: backedUpBytes },
    phoneOnly: { count: phoneOnlyPaths.length, bytes: phoneOnlyBytes },
  };
}
// Bin's own bulk restore/delete-forever (a selected subset of already-
// trashed recordings, not "everything", that's Empty Bin's own dedicated
// /api/bin endpoint instead): same batched-job treatment as trashMany etc.
// below, one request instead of one per selected recording.
// Multi-select on a mix of phone-only and server recordings: the phone-only
// ones are updated right here, the rest go to the server's batch job.
function splitIds(ids: string[]) {
  return {
    localIds: ids.filter(isLocalId),
    remoteIds: ids.filter((id) => !isLocalId(id)),
  };
}
function startBulk(
  kind: Parameters<typeof bulkJobStore.start>[0],
  path: string,
  body: Record<string, unknown> & { ids: string[] },
) {
  if (body.ids.length === 0) return;
  void bulkJobStore.start(kind, path, body, body.ids.length, load);
}
function restoreMany(ids: string[]) {
  const { localIds, remoteIds } = splitIds(ids);
  outboxStore.updateMetaMany(localIds, () => ({ trashedAt: null }));
  startBulk("restore", "/api/recordings/bulk", { ids: remoteIds, trashed: false });
}
function deleteManyForever(ids: string[]) {
  const { localIds, remoteIds } = splitIds(ids);
  for (const id of localIds) void outboxStore.remove(id);
  startBulk("delete", "/api/recordings/bulk-delete", { ids: remoteIds });
}
// The bin's "Empty bin": phone-only recordings in the bin are deleted here,
// the server empties its own.
async function emptyLocalBin() {
  for (const item of outboxStore.pending.filter((p) => p.trashedAt))
    await outboxStore.remove(item.localId);
}
// Bulk delete from multi-select: local-only recordings have no bin to go to
// (never uploaded, same reasoning as the single-recording delete button in
// RecordingDetail), everything else is a real server-side batch job, not
// this client looping trash() once per id (confirmed a real problem at
// real scale: a selection of hundreds/thousands of recordings meant
// hundreds/thousands of individual PATCH requests piling up, some measured
// taking 3+ seconds to resolve once queued behind each other), see
// bulkJob.ts and server/src/bulkJobs.ts.
function trashMany(ids: string[]) {
  const { localIds, remoteIds } = splitIds(ids);
  const now = nowIso();
  outboxStore.updateMetaMany(localIds, () => ({ trashedAt: now }));
  void removeLocalCopies(remoteIds);
  startBulk("trash", "/api/recordings/bulk", { ids: remoteIds, trashed: true });
}
// Bulk archive/favourite from multi-select: always sets the target state
// rather than toggling, same reasoning as addTagToMany below, some selected
// recordings may already be archived/favourited and a toggle would
// incorrectly flip those back off. Local-only (never-uploaded) recordings
// have no server row to patch yet, same as trashMany above.
function archiveMany(ids: string[]) {
  const { localIds, remoteIds } = splitIds(ids);
  const now = nowIso();
  outboxStore.updateMetaMany(localIds, (p) => ({
    archivedAt: p.archivedAt ?? now,
  }));
  startBulk("archive", "/api/recordings/bulk", { ids: remoteIds, archived: true });
}
function favoriteMany(ids: string[]) {
  const { localIds, remoteIds } = splitIds(ids);
  outboxStore.updateMetaMany(localIds, () => ({ favorite: true }));
  startBulk("favorite", "/api/recordings/bulk", { ids: remoteIds, favorite: true });
}
// Adding a tag also adds all of its ancestor tags as real membership (not
// just something the filter panel cascades at query time), so a recording
// tagged only with "voiceacting/certainvoice" genuinely belongs to
// "voiceacting" too everywhere tagIds gets checked directly, e.g. exports.
// Removing a tag never removes ancestors, a deliberate one-way rule with no
// reference-counting against sibling subtags, see toggleRecordingTag.
async function addTagWithAncestors(recording: Recording, tagId: string) {
  const tag = tagsStore.list.find((t) => t.id === tagId);
  const missing = (tag ? ancestorTagIds(tag, tagsStore.list) : []).filter(
    (id) => !recording.tagIds.includes(id),
  );
  const newIds = [...missing, tagId];
  all.value = all.value.map((r) =>
    r.id === recording.id ? { ...r, tagIds: [...r.tagIds, ...newIds] } : r,
  );
  await Promise.all(
    newIds.map((id) =>
      api.fetch(`/api/recordings/${recording.id}/tags/${id}`, {
        method: "POST",
        credentials: "include",
      }),
    ),
  );
}
// Bulk-add from multi-select's "+ tag": always adds, never removes, unlike
// toggleRecordingTag, since some selected recordings may already carry the
// tag and a toggle would incorrectly strip it back off those. The ancestor
// set only depends on the one target tag, not on which recording is being
// tagged, so it's computed once here and sent as a flat tagIds list to the
// bulk endpoint, real server-side batching instead of this client looping
// one (or, per recording, several, one per ancestor) requests itself.
function addTagToMany(ids: string[], tagId: string) {
  const tag = tagsStore.list.find((t) => t.id === tagId);
  const tagIds = [...(tag ? ancestorTagIds(tag, tagsStore.list) : []), tagId];
  const { localIds, remoteIds } = splitIds(ids);
  outboxStore.updateMetaMany(localIds, (p) => ({
    tagIds: [...new Set([...(p.tagIds ?? []), ...tagIds])],
  }));
  startBulk("addTag", "/api/recordings/bulk-tag", { ids: remoteIds, tagIds });
}
async function toggleRecordingTag(recordingId: string, tagId: string) {
  if (isLocalId(recordingId)) {
    const item = pendingItem(recordingId);
    if (!item) return;
    const current = item.tagIds ?? [];
    if (current.includes(tagId)) {
      outboxStore.updateMeta(recordingId, {
        tagIds: current.filter((id) => id !== tagId),
      });
      return;
    }
    // Same rule as server recordings: adding a subtag adds its ancestors.
    const tag = tagsStore.list.find((t) => t.id === tagId);
    const ancestors = tag ? ancestorTagIds(tag, tagsStore.list) : [];
    outboxStore.updateMeta(recordingId, {
      tagIds: [...new Set([...current, ...ancestors, tagId])],
    });
    return;
  }
  const recording = all.value.find((r) => r.id === recordingId);
  if (!recording) return;
  if (recording.tagIds.includes(tagId)) {
    all.value = all.value.map((r) =>
      r.id === recordingId
        ? { ...r, tagIds: r.tagIds.filter((id) => id !== tagId) }
        : r,
    );
    await api.fetch(`/api/recordings/${recordingId}/tags/${tagId}`, {
      method: "DELETE",
      credentials: "include",
    });
    return;
  }
  await addTagWithAncestors(recording, tagId);
}
// Used to poll a single recording while its transcript is pending/processing
// (see RecordingDetail.tsx), rather than re-fetching the whole list.
async function refreshOne(id: string) {
  const account = currentAccount();
  if (isLocalId(id)) return;
  const res = await api.fetch(`/api/recordings/${id}`, {
    credentials: "include",
  });
  if (!res.ok) return;
  const updated: Recording = await res.json();
  if (account !== currentAccount()) return;
  all.value = all.value.map((r) => (r.id === id ? updated : r));
}
// "Retranscribe > On this phone": runs the on-device Whisper over the
// recording's audio file (downloading it first if this phone only has the
// server copy), then saves the result: into the outbox item for a
// not-yet-uploaded recording, or to the server otherwise. One at a time,
// `phoneTranscription` drives the progress shown in the detail panel.
let phoneTranscription = state<{ id: string; progress: number } | null>(null);
async function transcribeOnDevice(id: string): Promise<{ error?: string }> {
  const account = currentAccount();
  if (phoneTranscription.value) {
    return { error: "Another recording is already being transcribed" };
  }
  const { RecoralRecorder } = await import("./nativeRecorder");
  phoneTranscription.value = { id, progress: 0 };
  const listener = await RecoralRecorder.addListener(
    "fileTranscriptProgress",
    ({ progress }) => {
      if (phoneTranscription.value?.id === id)
        phoneTranscription.value = { id, progress };
    },
  );
  try {
    let path = localFilePath(id);
    if (!path) {
      await downloadForOffline(id);
      path = localFilePath(id);
    }
    if (!path) return { error: "Couldn't get this recording's audio" };
    const { transcript } = await RecoralRecorder.transcribeFile({ path });
    if (account !== currentAccount()) return {};
    const text = transcript.trim();
    if (!text) return { error: "No speech was found in this recording" };
    if (isLocalId(id)) {
      outboxStore.updateMeta(id, { transcript: text });
      return {};
    }
    const res = await api.fetch(`/api/recordings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ transcript: text }),
    });
    if (!res.ok) return { error: "Couldn't save the transcript to the server" };
    const updated = (await res.json()) as Recording;
    if (account !== currentAccount()) return {};
    all.value = all.value.map((r) => (r.id === id ? updated : r));
    return {};
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { error: message || "Transcription failed" };
  } finally {
    void listener.remove();
    phoneTranscription.value = null;
  }
}
function cancelOnDeviceTranscription() {
  void import("./nativeRecorder").then(({ RecoralRecorder }) =>
    RecoralRecorder.cancelFileTranscription(),
  );
}
async function retryTranscription(id: string): Promise<{
  error?: string;
}> {
  const account = currentAccount();
  if (isLocalId(id)) return {};
  const res = await api.fetch(`/api/recordings/${id}/transcribe`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    return { error: (body.error as string) ?? "Something went wrong" };
  }
  if (account !== currentAccount()) return {};
  all.value = all.value.map((r) =>
    r.id === id ? { ...r, transcriptStatus: "pending" } : r,
  );
  return {};
}
function toggleFilterTag(tagId: string) {
  selectedTagIds.value = selectedTagIds.value.includes(tagId)
    ? selectedTagIds.value.filter((id) => id !== tagId)
    : [...selectedTagIds.value, tagId];
}
// Used by the filter panel to select/deselect a tag together with all of its
// subtags in one click (ids computed by the caller via tagPath.ts's
// subtagIds()). Adds every id if any are missing, so a partially-selected
// subtree becomes fully selected in one click rather than toggling into a
// confusing mixed state; only removes them all once every one is already
// selected.
function toggleFilterTagGroup(ids: string[]) {
  const allSelected = ids.every((id) => selectedTagIds.value.includes(id));
  selectedTagIds.value = allSelected
    ? selectedTagIds.value.filter((id) => !ids.includes(id))
    : [...new Set([...selectedTagIds.value, ...ids])];
}
function setDateRange(from: string | null, to: string | null) {
  dateFrom.value = from;
  dateTo.value = to;
}
function clearFilters() {
  selectedTagIds.value = [];
  dateFrom.value = null;
  dateTo.value = null;
}
// Tapping a tag chip on a recording (RecordingDetail) to browse everything
// with that tag: an exclusive filter, not additive like toggleFilterTag
// (used by the Tags page's own multi-select chips), since "search this tag"
// reads as a fresh lookup, not "also include this one too".
function setTagFilter(tagId: string) {
  selectedTagIds.value = [tagId];
}
// Debounced so typing doesn't fire a request per keystroke; the local
// substring match (recordingFilter.ts) already shows instant results the
// whole time this is in flight, so there's no rush.
const SEARCH_DEBOUNCE_MS = 300;
async function searchServer(query: string, fields: SearchFields) {
  const account = currentAccount();
  try {
    const params = new URLSearchParams({
      q: query,
      title: fields.title ? "1" : "0",
      description: fields.description ? "1" : "0",
      transcript: fields.transcript ? "1" : "0",
    });
    const res = await api.fetch(`/api/recordings/search?${params}`, {
      credentials: "include",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return;
    const results: Recording[] = await res.json();
    if (account !== currentAccount()) return;
    // The query or field toggles could've changed again while this was in
    // flight; only apply it if it's still the exact combination currently
    // active.
    if (
      searchKey(query, fields) !==
      searchKey(search.value.trim().toLowerCase(), searchFields.value)
    )
      return;
    serverSearchIds.value = results.map((r) => r.id);
    serverSearchKey.value = searchKey(query, fields);
  } catch {
    // Offline or timed out: nothing to do, the local match already covers
    // this today (see the comment on serverSearchIds above), so no error
    // state is needed here.
  }
}
function setSearch(value: string) {
  search.value = value;
  if (searchDebounce) clearTimeout(searchDebounce);
  const query = value.trim().toLowerCase();
  if (!query) {
    serverSearchIds.value = null;
    serverSearchKey.value = null;
    return;
  }
  searchDebounce = setTimeout(
    () => searchServer(query, searchFields.value),
    SEARCH_DEBOUNCE_MS,
  );
}
// Toggling a search field is a discrete click, not rapid typing, so this
// fires immediately rather than debouncing like setSearch above.
function setSearchFields(fields: SearchFields) {
  searchFields.value = fields;
  if (searchDebounce) clearTimeout(searchDebounce);
  const query = search.value.trim().toLowerCase();
  if (!query) return;
  void searchServer(query, fields);
}
function daysLeft(recording: Recording) {
  if (!recording.trashedAt) return null;
  const elapsedDays =
    (Date.now() - new Date(recording.trashedAt).getTime()) /
    (1000 * 60 * 60 * 24);
  return Math.max(0, Math.ceil(TRASH_RETENTION_DAYS - elapsedDays));
}
// Non-trashed recordings only, so a tag's count reflects what's actually
// browsable right now, not recordings sitting in the bin. Accepts multiple
// tag ids so a parent tag's count can include its subtags without
// double-counting a recording that carries both.
function taggedCount(tagIds: string | string[]) {
  const ids = Array.isArray(tagIds) ? tagIds : [tagIds];
  return everything.value.filter(
    (r) => r.trashedAt === null && r.tagIds.some((id) => ids.includes(id)),
  ).length;
}
export const recordingsStore = {
  get active() {
    return active.value;
  },
  get archived() {
    return archived.value;
  },
  get trashed() {
    return trashed.value;
  },
  get favorites() {
    return favorites.value;
  },
  get search() {
    return search.value;
  },
  get searchFields() {
    return searchFields.value;
  },
  // null unless the server has actually answered for this exact current
  // query + field-toggle combination (see setSearch/searchServer above), so
  // a stale answer for a query/scope the user has since changed never gets
  // applied.
  get serverSearchIds() {
    return serverSearchKey.value ===
      searchKey(search.value.trim().toLowerCase(), searchFields.value)
      ? serverSearchIds.value
      : null;
  },
  get selectedTagIds() {
    return selectedTagIds.value;
  },
  get dateFrom() {
    return dateFrom.value;
  },
  get dateTo() {
    return dateTo.value;
  },
  get importError() {
    return importError.value;
  },
  uploadRecording,
  get loaded() {
    return loaded.value;
  },
  audioUrl,
  audioBytes,
  audioVersion,
  originalAudioUrl,
  saveEdits,
  previewEffects,
  saveToDownloads,
  exportUrl,
  exportForShare,
  downloadForOffline,
  removeLocalCopies,
  freeUpSpace,
  phoneStorage,
  localFilePath,
  load,
  importFiles,
  addRecording,
  dismissImportError,
  updateTitle,
  updateDescription,
  refreshOne,
  retryTranscription,
  transcribeOnDevice,
  cancelOnDeviceTranscription,
  get phoneTranscription() {
    return phoneTranscription.value;
  },
  toggleRecordingTag,
  toggleFilterTag,
  toggleFilterTagGroup,
  setTagFilter,
  setDateRange,
  clearFilters,
  setSearch,
  setSearchFields,
  toggleFavorite,
  archive,
  unarchive,
  trash,
  trashMany,
  archiveMany,
  favoriteMany,
  restore,
  restoreMany,
  deleteForever,
  deleteManyForever,
  emptyLocalBin,
  addTagToMany,
  daysLeft,
  taggedCount,
};
