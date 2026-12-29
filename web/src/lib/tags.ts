import { state, derived } from "$lib/reactivity";
import type { Tag } from "@recoral/shared";
import { api } from "./api";
import { currentAccount, onAccountChange } from "./auth";
import { accountKey, readLocalCache, writeLocalCache } from "./localCache";
import { onboarding } from "./onboarding";
const TAG_TRASH_RETENTION_DAYS = 30;
const CACHED_TAGS_KEY = "recoral_cached_tags";
// Offline mode: the tags live only here, ids prefixed "local-tag-". Kept
// after connecting a server until every local recording using them has
// uploaded (sync.ts maps them to server tags by name).
const LOCAL_TAGS_KEY = "recoral_local_tags";
const localTags = state<Tag[]>([]);
function localTagsKey() {
  const account = currentAccount();
  return account ? LOCAL_TAGS_KEY + accountKey(account) : LOCAL_TAGS_KEY;
}
const loaded = state(false);
const all = state<Tag[]>([]);
onAccountChange(() => {
  const account = currentAccount();
  const offline = readLocalCache<Tag[]>(LOCAL_TAGS_KEY, []);
  if (account) {
    // Keep tag names with the first account until its offline uploads finish.
    localTags.value = [...readLocalCache<Tag[]>(localTagsKey(), []), ...offline];
    if (offline.length) {
      writeLocalCache(localTagsKey(), localTags.value);
      writeLocalCache(LOCAL_TAGS_KEY, []);
    }
  } else {
    localTags.value = onboarding.isOffline ? offline : [];
  }
  loaded.value = false;
  all.value = account
    ? readLocalCache<Tag[]>(CACHED_TAGS_KEY + accountKey(account), [])
    : onboarding.isOffline ? localTags.value : [];
});
function saveLocal(next: Tag[]) {
  localTags.value = next;
  all.value = next;
  writeLocalCache(LOCAL_TAGS_KEY, next);
}
function clearLocalTags() {
  localTags.value = [];
  writeLocalCache(localTagsKey(), []);
}
// A tag and its subtags ("a" covers "a/b", "a/b/c"), the same cascade the
// server applies when trashing/restoring/deleting.
function withSubtags(id: string): string[] {
  const tag = all.value.find((t) => t.id === id);
  if (!tag) return [id];
  return all.value
    .filter((t) => t.id === id || t.name.startsWith(tag.name + "/"))
    .map((t) => t.id);
}
function purgeLocalTrash() {
  const cutoff = Date.now() - TAG_TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const kept = localTags.value.filter(
    (t) => !t.trashedAt || new Date(t.trashedAt).getTime() > cutoff,
  );
  if (kept.length !== localTags.value.length) saveLocal(kept);
}

let list = derived(() => all.value.filter((t) => t.trashedAt === null));
let trashed = derived(() => all.value.filter((t) => t.trashedAt !== null));
async function load() {
  if (onboarding.isOffline) {
    all.value = localTags.value;
    purgeLocalTrash();
    loaded.value = true;
    return;
  }
  const account = currentAccount();
  if (!account) return;
  try {
    // Bounded: an unreachable server otherwise leaves `loaded` (and
    // whatever's waiting on it) hanging for however long the OS network
    // stack takes to give up, observed anywhere from milliseconds to
    // minutes, see auth.ts's refresh() for the same fix.
    const res = await api.fetch("/api/tags", {
      credentials: "include",
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const tags = await res.json();
      if (account !== currentAccount()) return;
      all.value = tags;
      writeLocalCache(CACHED_TAGS_KEY + accountKey(account), tags);
    }
  } catch {
    // Offline: keep showing whatever was cached from the last successful load.
  } finally {
    if (account === currentAccount()) loaded.value = true;
  }
}
async function create(name: string, hue: number): Promise<Tag> {
  if (onboarding.isOffline) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Tag name is required");
    if (all.value.some((t) => t.name === trimmed && t.trashedAt === null))
      throw new Error("A tag with that name already exists");
    const tag: Tag = {
      id: `local-tag-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: trimmed,
      hue: Math.round(((hue % 360) + 360) % 360),
      createdAt: new Date().toISOString(),
      trashedAt: null,
    };
    saveLocal([...all.value, tag]);
    return tag;
  }
  const account = currentAccount();
  const res = await api.fetch("/api/tags", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name, hue }),
  });
  const body = await res.json();
  if (!account || account !== currentAccount()) throw new Error("Session changed");
  if (!res.ok) throw new Error(body.error ?? "Something went wrong");
  all.value = [...all.value, body];
  return body;
}
async function update(
  id: string,
  updates: {
    name?: string;
    hue?: number;
  },
): Promise<Tag> {
  if (onboarding.isOffline) {
    const current = all.value.find((t) => t.id === id);
    if (!current) throw new Error("Tag not found");
    const name = updates.name?.trim();
    if (
      name &&
      all.value.some(
        (t) => t.id !== id && t.name === name && t.trashedAt === null,
      )
    )
      throw new Error("A tag with that name already exists");
    // Renaming a parent renames the path of its subtags too.
    const oldPrefix = current.name + "/";
    const next = all.value.map((t) => {
      if (t.id === id)
        return {
          ...t,
          name: name || t.name,
          hue: updates.hue ?? t.hue,
        };
      if (name && t.name.startsWith(oldPrefix))
        return { ...t, name: name + "/" + t.name.slice(oldPrefix.length) };
      return t;
    });
    saveLocal(next);
    return next.find((t) => t.id === id)!;
  }
  const account = currentAccount();
  const res = await api.fetch(`/api/tags/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(updates),
  });
  const body = await res.json();
  if (!account || account !== currentAccount()) throw new Error("Session changed");
  if (!res.ok) throw new Error(body.error ?? "Something went wrong");
  all.value = all.value.map((t) => (t.id === id ? body : t));
  return body;
}
// Trashing/restoring/deleting a tag cascades to its subtags server-side, so a
// single-row local patch can't keep the client in sync; just reload the list.
async function trash(id: string) {
  if (onboarding.isOffline) {
    const ids = withSubtags(id);
    const now = new Date().toISOString();
    saveLocal(
      all.value.map((t) => (ids.includes(t.id) ? { ...t, trashedAt: now } : t)),
    );
    return;
  }
  await api.fetch(`/api/tags/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ trashed: true }),
  });
  await load();
}
async function restore(id: string) {
  if (onboarding.isOffline) {
    const ids = withSubtags(id);
    saveLocal(
      all.value.map((t) =>
        ids.includes(t.id) ? { ...t, trashedAt: null } : t,
      ),
    );
    return;
  }
  const res = await api.fetch(`/api/tags/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ trashed: false }),
  });
  const body = await res.json();
  if (!res.ok) {
    await load();
    throw new Error(body.error ?? "Something went wrong");
  }
  await load();
}
async function deleteForever(id: string) {
  if (onboarding.isOffline) {
    const ids = withSubtags(id);
    saveLocal(all.value.filter((t) => !ids.includes(t.id)));
    return;
  }
  await api.fetch(`/api/tags/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
  await load();
}
function daysLeft(tag: Tag) {
  if (!tag.trashedAt) return null;
  const elapsedDays =
    (Date.now() - new Date(tag.trashedAt).getTime()) / (1000 * 60 * 60 * 24);
  return Math.max(0, Math.ceil(TAG_TRASH_RETENTION_DAYS - elapsedDays));
}
export const tagsStore = {
  get list() {
    return list.value;
  },
  get trashed() {
    return trashed.value;
  },
  get loaded() {
    return loaded.value;
  },
  // Offline-mode tags, also read by sync.ts after connecting a server.
  get localTags() {
    return localTags.value;
  },
  clearLocalTags,
  load,
  create,
  update,
  trash,
  restore,
  deleteForever,
  daysLeft,
};
