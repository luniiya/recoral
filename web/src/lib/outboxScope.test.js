import { afterAll, expect, mock, spyOn, test } from "bun:test";
import { Capacitor } from "@capacitor/core";
import { api } from "./api";
import { auth } from "./auth";
import { localDb } from "./localDb";
import { onboarding } from "./onboarding";
import { outboxStore } from "./outbox";
import { recordingsStore } from "./recordings";
import { syncStore } from "./sync";
import { tagsStore } from "./tags";

const entry = (title) => ({
  title, description: "", createdAt: new Date().toISOString(),
  filePath: title, durationSeconds: 1, mimeType: "audio/mp4",
});
const previousStorage = globalThis.localStorage;
const cache = new Map();
globalThis.localStorage = {
  getItem: (key) => cache.get(key) ?? null,
  setItem: (key, value) => cache.set(key, value),
  removeItem: (key) => cache.delete(key),
};
const native = spyOn(Capacitor, "isNativePlatform").mockReturnValue(false);
const fetch = spyOn(api, "fetch");
const mocks = [
  native, fetch,
  spyOn(localDb, "pending").mockResolvedValue([
    { ...entry("legacy"), localId: "local-legacy" },
    { ...entry("partial"), localId: "local-partial", userId: null },
  ]),
  spyOn(localDb, "localFiles").mockResolvedValue({}),
  spyOn(localDb, "savePending").mockResolvedValue(),
  spyOn(localDb, "markSynced").mockResolvedValue(),
  spyOn(localDb, "serverRecordings").mockResolvedValue([]),
  spyOn(localDb, "replaceServerRecordings").mockResolvedValue(),
];
afterAll(() => {
  for (const mock of mocks) mock.mockRestore();
  if (previousStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousStorage;
});
async function login(id, url = "https://one") {
  onboarding.completeWithServer(url);
  fetch.mockImplementation(async () => Response.json({ id, token: id }));
  await auth.login(id, "password");
}

test("logout invalidates pending list responses and auth refresh, even after re-login", async () => {
  await login("a");
  fetch.mockImplementation(async () => Response.json([{ id: "private", trashedAt: null, archivedAt: null }]));
  await Promise.all([recordingsStore.load(), tagsStore.load()]);
  expect(recordingsStore.active).toHaveLength(1);
  expect(tagsStore.list).toHaveLength(1);
  const gate = Promise.withResolvers();
  fetch.mockImplementation(async (path) => {
    await gate.promise;
    return Response.json(path.endsWith("/me") ? { id: "a" } : [{ id: "late", trashedAt: null, archivedAt: null }]);
  });
  const late = Promise.all([recordingsStore.load(), tagsStore.load(), auth.refresh()]);
  auth.logout();
  expect(recordingsStore.active).toEqual([]);
  expect(tagsStore.list).toEqual([]);
  await login("b");
  gate.resolve();
  await late;
  expect(auth.user.id).toBe("b");
  expect(recordingsStore.active).toEqual([]);
  expect(tagsStore.list).toEqual([]);
  auth.logout();
  await login("a", "https://two");
  expect(recordingsStore.active).toEqual([]);
  expect(tagsStore.list).toEqual([]);
  auth.logout();
  await login("a");
  expect(recordingsStore.active[0].id).toBe("private");
  expect(tagsStore.list[0].id).toBe("private");
  auth.logout();
});

test("only explicit offline entries follow first login, and ownership survives account switches", async () => {
  onboarding.completeOffline();
  const local = await outboxStore.add(entry("offline"));
  expect(local.userId).toBeNull();
  expect(local.serverUrl).toBeNull();
  await login("owner");
  const owned = await outboxStore.add(entry("owned"));
  expect(owned).toMatchObject({ serverUrl: "https://one", userId: "owner" });
  expect(outboxStore.pending.map((p) => p.title)).toEqual(["owned", "offline"]);
  auth.logout();
  expect(outboxStore.pending).toEqual([]);
  for (const [user, server] of [["other", "https://one"], ["owner", "https://two"]]) {
    await login(user, server);
    expect(outboxStore.pending).toEqual([]);
    auth.logout();
  }
});

test("late SQLite cache reads cannot repopulate the next account", async () => {
  native.mockReturnValue(true);
  const gate = Promise.withResolvers();
  localDb.serverRecordings.mockReturnValueOnce(gate.promise);
  await login("phone");
  auth.logout();
  await login("phone", "https://two");
  gate.resolve([{ id: "late", transcript: "secret", trashedAt: null, archivedAt: null }]);
  await gate.promise;
  expect(recordingsStore.active).toEqual([]);
  auth.logout();
});

test("a permanent rejection skips ahead, and logout during file read cancels upload", async () => {
  native.mockReturnValue(true);
  await login("sync");
  await outboxStore.add(entry("bad"));
  await outboxStore.add(entry("good"));
  const sent = [];
  fetch.mockImplementation(async (_, init) => {
    if (init?.method !== "POST") return Response.json([]);
    const title = init.body.get("title");
    sent.push(title);
    return title === "bad" ? new Response("", { status: 413 }) : Response.json({ id: "saved" });
  });
  const read = mock().mockResolvedValue({ data: "YQ==" });
  mock.module("@capacitor/filesystem", () => ({ Filesystem: { readFile: read }, Directory: {} }));
  mocks.push(read);
  await syncStore.flush();
  expect(sent).toEqual(["bad", "good"]);
  expect(outboxStore.localFiles.saved).toBe("good");
  expect(outboxStore.pending.map((p) => p.title)).toEqual(["bad"]);
  read.mockImplementation(async () => {
    auth.logout();
    await login("next");
    return { data: "YQ==" };
  });
  await syncStore.flush();
  expect(outboxStore.localFiles.saved).toBeUndefined();
  expect(fetch.mock.calls.filter(([, init]) => init?.body instanceof FormData)).toHaveLength(2);
  auth.logout();
});
