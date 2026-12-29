import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";

const dataDir = process.env.DATA_DIR ?? "./data";
mkdirSync(dataDir, { recursive: true });

export const db = new Database(`${dataDir}/recoral.sqlite`);
db.exec("PRAGMA journal_mode = WAL;");

db.run(`
	CREATE TABLE IF NOT EXISTS users (
		id TEXT PRIMARY KEY,
		username TEXT UNIQUE NOT NULL,
		email TEXT UNIQUE,
		password_hash TEXT NOT NULL,
		created_at TEXT NOT NULL,
		accent_hue INTEGER NOT NULL DEFAULT 26,
		avatar TEXT
	)
`);

// bun:sqlite has no ADD COLUMN IF NOT EXISTS, so migrate old databases by
// probing for the column and adding it once.
function ensureColumn(table: string, column: string, ddl: string) {
	const columns = db.query<{ name: string }, []>(`PRAGMA table_info(${table})`).all();
	if (!columns.some((c) => c.name === column)) db.run(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}
ensureColumn("users", "accent_hue", "accent_hue INTEGER NOT NULL DEFAULT 26");
ensureColumn("users", "avatar", "avatar TEXT");
ensureColumn("users", "is_admin", "is_admin INTEGER NOT NULL DEFAULT 0");
ensureColumn("users", "storage_limit_mb", "storage_limit_mb INTEGER");
// Null until the user's first self-service username change (signup doesn't
// count), then reset on every subsequent change; see USERNAME_CHANGE_COOLDOWN_DAYS.
ensureColumn("users", "username_changed_at", "username_changed_at TEXT");

db.run(`
	CREATE TABLE IF NOT EXISTS sessions (
		token TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id),
		created_at TEXT NOT NULL
	)
`);
// The session list shown to a user must never re-serialize a live, reusable
// bearer token back into a response body, so listing/revoking needs a
// separate client-facing id distinct from `token`. Existing rows have no safe
// way to backfill that id without briefly reusing their real token value as
// the id, so this invalidates all pre-existing sessions once instead (a
// one-time forced re-login) rather than risk exposing a real token.
{
	const sessionColumns = db.query<{ name: string }, []>(`PRAGMA table_info(sessions)`).all();
	if (!sessionColumns.some((c) => c.name === "id")) {
		db.run("DELETE FROM sessions");
		db.run("ALTER TABLE sessions ADD COLUMN id TEXT");
	}
}
ensureColumn("sessions", "user_agent", "user_agent TEXT");
ensureColumn("sessions", "last_seen_at", "last_seen_at TEXT");
db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_id ON sessions(id)");
// Session tokens are stored as their SHA-256 hex digest (2026-12-05), so a
// leaked database or backup holds no usable logins. Tokens issued before
// that are plain UUIDs (36 chars, with dashes); hash them in place so
// everyone stays logged in. A digest is 64 hex chars, so this only ever
// touches each old row once.
{
	const plain = db
		.query<{ token: string }, []>("SELECT token FROM sessions WHERE length(token) != 64 OR token GLOB '*[^0-9a-f]*'")
		.all();
	if (plain.length > 0) {
		const update = db.prepare("UPDATE sessions SET token = ? WHERE token = ?");
		db.transaction(() => {
			for (const { token } of plain) {
				update.run(new Bun.CryptoHasher("sha256").update(token).digest("hex"), token);
			}
		})();
	}
}

db.run(`
	CREATE TABLE IF NOT EXISTS settings (
		id INTEGER PRIMARY KEY CHECK (id = 1),
		default_accent_hue INTEGER,
		signup_enabled INTEGER NOT NULL DEFAULT 1,
		background_image TEXT,
		server_storage_limit_mb INTEGER DEFAULT 204800,
		max_import_size_mb INTEGER NOT NULL DEFAULT 1024,
		transcription_enabled INTEGER NOT NULL DEFAULT 1,
		transcription_model TEXT NOT NULL DEFAULT 'tiny',
		require_strong_passwords INTEGER NOT NULL DEFAULT 1,
		require_email INTEGER NOT NULL DEFAULT 0
	)
`);
db.run("INSERT OR IGNORE INTO settings (id, default_accent_hue, signup_enabled) VALUES (1, NULL, 1)");
ensureColumn("settings", "background_image", "background_image TEXT");
// 204800 MB = 200 GiB, the default total pool shared across every user on the server.
ensureColumn("settings", "server_storage_limit_mb", "server_storage_limit_mb INTEGER DEFAULT 204800");
// 1024 MB = 1 GiB, the default cap on a single Takeout/import upload.
ensureColumn("settings", "max_import_size_mb", "max_import_size_mb INTEGER NOT NULL DEFAULT 1024");
// On by default (an admin can flip it off in /admin). If the transcription
// Docker service isn't actually running, jobs just sit failed rather than
// breaking anything else.
ensureColumn("settings", "transcription_enabled", "transcription_enabled INTEGER NOT NULL DEFAULT 1");
ensureColumn("settings", "transcription_model", "transcription_model TEXT NOT NULL DEFAULT 'tiny'");
// On by default; an admin can allow weaker passwords server-wide in /admin.
// Applies globally to every password-setting path (register, admin-create,
// self-service change, admin reset), not just new accounts.
ensureColumn("settings", "require_strong_passwords", "require_strong_passwords INTEGER NOT NULL DEFAULT 1");
// Off by default (email stays optional/"complementary"); an admin can turn
// this on in /admin to make email mandatory on every signup/account form.
ensureColumn("settings", "require_email", "require_email INTEGER NOT NULL DEFAULT 0");
// Format every new recording is converted to on arrival (2026-12-04).
ensureColumn("settings", "storage_format", "storage_format TEXT NOT NULL DEFAULT 'flac'");

db.run(`
	CREATE TABLE IF NOT EXISTS recordings (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id),
		title TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		file_path TEXT NOT NULL,
		content_hash TEXT NOT NULL,
		duration_seconds REAL NOT NULL,
		file_size_bytes INTEGER NOT NULL,
		mime_type TEXT NOT NULL,
		favorite INTEGER NOT NULL DEFAULT 0,
		archived_at TEXT,
		trashed_at TEXT,
		created_at TEXT NOT NULL,
		transcript TEXT
	)
`);
ensureColumn("recordings", "transcript_status", "transcript_status TEXT NOT NULL DEFAULT 'none'");
// How many times the queue has started transcribing this recording since it
// was last (re)queued on purpose. Counted when a job *starts*, so a job that
// takes the whole server down with it (and so never gets to write "failed")
// still counts, see MAX_TRANSCRIPTION_ATTEMPTS in transcription.ts.
ensureColumn("recordings", "transcript_attempts", "transcript_attempts INTEGER NOT NULL DEFAULT 0");
// Recording editing (2026-12-05): the first saved edit moves the untouched
// upload to original_path; file_path then points at the rendered edit.
// `edits` is the JSON recipe (RecordingEdits) applied to the original.
// audio_version bumps whenever file_path's contents change, so clients refetch.
ensureColumn("recordings", "original_path", "original_path TEXT");
ensureColumn("recordings", "original_mime_type", "original_mime_type TEXT");
ensureColumn("recordings", "original_duration_seconds", "original_duration_seconds REAL");
ensureColumn("recordings", "original_size_bytes", "original_size_bytes INTEGER NOT NULL DEFAULT 0");
ensureColumn("recordings", "edits", "edits TEXT");
ensureColumn("recordings", "audio_version", "audio_version INTEGER NOT NULL DEFAULT 0");
// Backfill: rows that already carry a transcript (e.g. from a Takeout import
// done before this column existed) should read as done, not none.
db.run("UPDATE recordings SET transcript_status = 'done' WHERE transcript IS NOT NULL AND transcript_status = 'none'");

const createTags = `
	CREATE TABLE IF NOT EXISTS tags (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id),
		name TEXT NOT NULL,
		hue INTEGER NOT NULL,
		created_at TEXT NOT NULL,
		trashed_at TEXT
	)
`;

const createLinks = `
	CREATE TABLE IF NOT EXISTS recording_tags (
		recording_id TEXT NOT NULL REFERENCES recordings(id),
		tag_id TEXT NOT NULL REFERENCES tags(id),
		PRIMARY KEY (recording_id, tag_id)
	)
`;

// SQLite rewrites child references on ALTER TABLE RENAME even with FK
// enforcement disabled. Rebuild both tables together, including on databases
// where an older migration already dropped the referenced tags_old table.
export function initializeTags(db: Database) {
	db.run("PRAGMA foreign_keys = OFF");
	try {
		db.transaction(() => {
			db.run(createTags);
			db.run(createLinks);
			const { sql } = db.query<{ sql: string }, []>("SELECT sql FROM sqlite_master WHERE name = 'tags' AND type = 'table'").get()!;
			const legacy = /UNIQUE\s*\(\s*user_id\s*,\s*name\s*\)/i.test(sql);
			const broken = db.query<{ table: string }, []>("PRAGMA foreign_key_list(recording_tags)")
				.all().some((fk) => fk.table.toLowerCase() === "tags_old");
			const columns = db.query<{ name: string }, []>("PRAGMA table_info(tags)").all();
			if (!columns.some((c) => c.name === "trashed_at")) db.run("ALTER TABLE tags ADD COLUMN trashed_at TEXT");

			if (legacy) {
				db.run("ALTER TABLE tags RENAME TO tags_old");
				db.run(createTags);
				const fields = "id, user_id, name, hue, created_at, trashed_at";
				db.run(`INSERT INTO tags (${fields}) SELECT ${fields} FROM tags_old`);
			}
			if (legacy || broken) {
				db.run("ALTER TABLE recording_tags RENAME TO recording_tags_old");
				db.run(createLinks);
				db.run("INSERT INTO recording_tags SELECT recording_id, tag_id FROM recording_tags_old");
				db.run("DROP TABLE recording_tags_old");
				if (legacy) db.run("DROP TABLE tags_old");
				if (db.query("PRAGMA foreign_key_check").get()) throw new Error("Foreign key violation during tag migration");
			}
			db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_tags_active_name ON tags(user_id, name) WHERE trashed_at IS NULL");
		}).immediate();
	} finally {
		db.run("PRAGMA foreign_keys = ON");
	}
}

initializeTags(db);
