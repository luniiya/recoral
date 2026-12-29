import { registerPlugin } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import type { Recording } from "@recoral/shared";
import type { PendingRecording } from "./outbox";
// The phone's own library store (native only, on the LocalDb plugin:
// mobile/android/.../localdb/LocalDbPlugin.java, Android's built-in SQLite): recordings that only live on
// this phone, which server recordings have a local copy, and the last-known
// server list so the app opens instantly with no network. Replaces the old
// Preferences/localStorage JSON blobs, which rewrote everything on every
// change and silently stopped caching once localStorage (about 5 MB) filled
// up with transcripts. Tags and the profile are small and stay in
// localStorage.
//
// Every row keeps the full object as JSON next to the columns we sort or look
// up by, so a new Recording field needs no schema change.
const DB_NAME = "recoral";
const SCHEMA_VERSION = 1;
// One statement per entry: the plugin compiles each on its own.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pending_recordings (
    local_id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    data TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS local_files (
    server_id TEXT PRIMARY KEY NOT NULL,
    file_path TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS server_recordings (
    id TEXT PRIMARY KEY NOT NULL,
    created_at TEXT NOT NULL,
    data TEXT NOT NULL
  )`,
];
// Where the same data lived before this store existed.
const LEGACY_PENDING_KEY = "recoral_outbox";
const LEGACY_LOCAL_FILES_KEY = "recoral_local_files";
const LEGACY_SERVER_CACHE_KEY = "recoral_cached_recordings";

type Statement = { sql: string; values: unknown[] };
interface LocalDbPlugin {
  run(options: { statements: Statement[] }): Promise<void>;
  query(options: {
    sql: string;
    values?: unknown[];
  }): Promise<{ rows: Record<string, unknown>[] }>;
}
const plugin = registerPlugin<LocalDbPlugin>("LocalDb");

let ready: Promise<void> | null = null;
// Writes are fired without awaiting by the stores (the in-memory state is
// already updated), so they're chained to land in the order they were made.
let writeChain: Promise<unknown> = Promise.resolve();

async function open(): Promise<void> {
  const { rows } = await plugin.query({ sql: "PRAGMA user_version" });
  const version = Number(rows[0]?.user_version ?? 0);
  if (version >= SCHEMA_VERSION) return;
  await plugin.run({
    statements: SCHEMA.map((sql) => ({ sql, values: [] })),
  });
  if (version === 0) await migrateLegacy();
  await plugin.run({
    statements: [{ sql: `PRAGMA user_version = ${SCHEMA_VERSION}`, values: [] }],
  });
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// One-time copy of the old JSON blobs into the tables. The old keys are only
// removed after the copy committed, so a crash halfway just redoes it next
// launch (INSERT OR REPLACE makes that harmless).
async function migrateLegacy() {
  const [pendingRes, filesRes] = await Promise.all([
    Preferences.get({ key: LEGACY_PENDING_KEY }),
    Preferences.get({ key: LEGACY_LOCAL_FILES_KEY }),
  ]);
  const pending = parseJson<PendingRecording[]>(pendingRes.value, []);
  const files = parseJson<Record<string, string>>(filesRes.value, {});
  const server =
    typeof localStorage === "undefined"
      ? []
      : parseJson<Recording[]>(localStorage.getItem(LEGACY_SERVER_CACHE_KEY), []);
  const set: Statement[] = [
    ...pending.map(pendingUpsert),
    ...Object.entries(files).map(([id, path]) => localFileUpsert(id, path)),
    ...server.map((r) => serverUpsert(r, "")),
  ];
  if (set.length > 0) await plugin.run({ statements: set });
  await Promise.all([
    Preferences.remove({ key: LEGACY_PENDING_KEY }),
    Preferences.remove({ key: LEGACY_LOCAL_FILES_KEY }),
  ]);
  if (typeof localStorage !== "undefined")
    localStorage.removeItem(LEGACY_SERVER_CACHE_KEY);
  console.log(
    `[localDb] migrated ${pending.length} phone recordings, ${Object.keys(files).length} local copies, ${server.length} cached server recordings`,
  );
}

function ensureReady(): Promise<void> {
  if (!ready) {
    ready = open().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

function write(statements: Statement[]): Promise<void> {
  if (statements.length === 0) return Promise.resolve();
  const next = writeChain.then(async () => {
    await ensureReady();
    await plugin.run({ statements });
  });
  writeChain = next.catch((err) => {
    console.error("[localDb] write failed:", err);
  });
  return next;
}

async function rows<T>(sql: string, values: unknown[] = []): Promise<T[]> {
  await ensureReady();
  // Reads wait for queued writes, so a read right after a write sees it.
  await writeChain;
  const result = await plugin.query({ sql, values });
  return result.rows as T[];
}

function pendingUpsert(item: PendingRecording): Statement {
  return {
    sql:
      "INSERT OR REPLACE INTO pending_recordings (local_id, created_at, data) VALUES (?, ?, ?);",
    values: [item.localId, item.createdAt, JSON.stringify(item)],
  };
}
function localFileUpsert(serverId: string, filePath: string): Statement {
  return {
    sql:
      "INSERT OR REPLACE INTO local_files (server_id, file_path) VALUES (?, ?);",
    values: [serverId, filePath],
  };
}
function serverUpsert(r: Recording, prefix: string): Statement {
  return {
    sql:
      "INSERT OR REPLACE INTO server_recordings (id, created_at, data) VALUES (?, ?, ?);",
    values: [prefix + r.id, r.createdAt, JSON.stringify(r)],
  };
}

export const localDb = {
  async pending(): Promise<PendingRecording[]> {
    const result = await rows<{ data: string }>(
      "SELECT data FROM pending_recordings ORDER BY created_at DESC;",
    );
    return result
      .map((r) => parseJson<PendingRecording | null>(r.data, null))
      .filter((r): r is PendingRecording => r !== null);
  },
  savePending(items: PendingRecording[]) {
    return write(items.map(pendingUpsert));
  },
  deletePending(localId: string) {
    return write([
      {
        sql: "DELETE FROM pending_recordings WHERE local_id = ?;",
        values: [localId],
      },
    ]);
  },
  async localFiles(): Promise<Record<string, string>> {
    const result = await rows<{ server_id: string; file_path: string }>(
      "SELECT server_id, file_path FROM local_files;",
    );
    return Object.fromEntries(result.map((r) => [r.server_id, r.file_path]));
  },
  saveLocalFile(serverId: string, filePath: string) {
    return write([localFileUpsert(serverId, filePath)]);
  },
  deleteLocalFiles(serverIds: string[]) {
    return write(
      serverIds.map((id) => ({
        sql: "DELETE FROM local_files WHERE server_id = ?;",
        values: [id],
      })),
    );
  },
  // A pending recording finished uploading: it leaves the outbox and its
  // file becomes the local copy of the new server recording, in one
  // transaction so a crash can't lose track of the file.
  markSynced(localId: string, serverId: string, filePath: string) {
    return write([
      {
        sql: "DELETE FROM pending_recordings WHERE local_id = ?;",
        values: [localId],
      },
      localFileUpsert(serverId, filePath),
    ]);
  },
  async serverRecordings(prefix: string): Promise<Recording[]> {
    const result = await rows<{ data: string }>(
      "SELECT data FROM server_recordings WHERE substr(id, 1, length(?)) = ? ORDER BY created_at DESC;",
      [prefix, prefix],
    );
    return result
      .map((r) => parseJson<Recording | null>(r.data, null))
      .filter((r): r is Recording => r !== null);
  },
  // The server's full list replaces the cached one.
  replaceServerRecordings(prefix: string, list: Recording[]) {
    return write([
      {
        sql: "DELETE FROM server_recordings WHERE substr(id, 1, length(?)) = ?;",
        values: [prefix, prefix],
      },
      ...list.map((r) => serverUpsert(r, prefix)),
    ]);
  },
  clearServerRecordings() {
    return write([{ sql: "DELETE FROM server_recordings;", values: [] }]);
  },
};
