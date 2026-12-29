import { afterAll, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "recoral-test-"));
const previousDir = process.env.DATA_DIR;
const previousToken = process.env.RECORAL_SETUP_TOKEN;
process.env.DATA_DIR = dir;
const { db, initializeTags } = await import("./db");
if (db.filename !== join(dir, "recoral.sqlite")) throw new Error("Expected isolated test database");
const { register, deleteUser } = await import("./auth");
const { createRecording, deleteRecording, emptyTrashedRecordings } = await import("./recordings");
const { remuxWebM, probeDurationSeconds } = await import("./audioExport");

afterAll(() => {
	db.close();
	rmSync(dir, { recursive: true, force: true });
	if (previousDir === undefined) delete process.env.DATA_DIR;
	else process.env.DATA_DIR = previousDir;
	if (previousToken === undefined) delete process.env.RECORAL_SETUP_TOKEN;
	else process.env.RECORAL_SETUP_TOKEN = previousToken;
});

beforeEach(() => {
	delete process.env.RECORAL_SETUP_TOKEN;
	db.exec("DELETE FROM recording_tags; DELETE FROM recordings; DELETE FROM tags; DELETE FROM sessions; DELETE FROM users;");
});

function checkKeys(database: Database) {
	expect(database.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
	expect(database.query("PRAGMA foreign_key_check").all()).toEqual([]);
	expect(database.query("SELECT * FROM pragma_foreign_key_list('recording_tags') WHERE [table]='tags'").get()).toBeTruthy();
}

test("fresh schema enforces foreign keys", () => checkKeys(db));

function fixture(legacy: boolean) {
	const database = new Database(":memory:");
	database.exec(`
		PRAGMA foreign_keys = OFF;
		CREATE TABLE users(id TEXT PRIMARY KEY);
		CREATE TABLE recordings(id TEXT PRIMARY KEY);
		CREATE TABLE tags(id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), name TEXT,
			hue INTEGER, created_at TEXT, ${legacy ? "UNIQUE(user_id, name)" : "trashed_at TEXT"});
		CREATE TABLE recording_tags(recording_id TEXT REFERENCES recordings(id),
			tag_id TEXT REFERENCES ${legacy ? "tags" : "tags_old"}(id), PRIMARY KEY(recording_id, tag_id));
		INSERT INTO users VALUES ('u');
		INSERT INTO recordings VALUES ('r');
		INSERT INTO tags(id,user_id,name,hue,created_at) VALUES ('t','u','work',1,'today');
		INSERT INTO recording_tags VALUES ('r','t');
	`);
	return database;
}

for (const legacy of [true, false]) {
	test(legacy ? "migrates legacy unique tags" : "repairs dangling tags_old references", () => {
		using database = fixture(legacy);
		initializeTags(database);
		initializeTags(database);
		checkKeys(database);
		expect(database.query("SELECT * FROM recording_tags").all()).toEqual([{ recording_id: "r", tag_id: "t" }]);
		database.exec("UPDATE tags SET trashed_at='now'; INSERT INTO tags VALUES ('new','u','work',2,'today',NULL)");
		expect(() => database.run("INSERT INTO tags VALUES ('dup','u','work',3,'today',NULL)")).toThrow();
	});
}

test("failed foreign key check rolls back tag migration", () => {
	using database = fixture(true);
	database.run("DELETE FROM recordings");
	expect(() => initializeTags(database)).toThrow("Foreign key violation");
	expect(database.query("SELECT sql FROM sqlite_master WHERE name='tags'").get()).toMatchObject({
		sql: expect.stringContaining("UNIQUE(user_id, name)")
	});
	expect(database.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
});

const signup = (name: string, token?: string) => register(name, "A-valid-Test-42!", null, 26, null, token);

test("simultaneous registrations create exactly one admin without a setup token", async () => {
	const results = await Promise.all([signup("alice"), signup("bob")]);
	expect(results.filter(({ user }) => user.isAdmin)).toHaveLength(1);
	expect(db.query("SELECT is_admin FROM users WHERE is_admin = 1").all()).toHaveLength(1);
});

test("setup token gates only the first registration", async () => {
	process.env.RECORAL_SETUP_TOKEN = "private";
	await expect(signup("alice")).rejects.toThrow("setup token");
	await expect(signup("alice", "wrong")).rejects.toThrow("setup token");
	expect(db.query("SELECT id FROM users").all()).toHaveLength(0);
	expect((await signup("alice", "private")).user.isAdmin).toBe(true);
	expect((await signup("bob")).user.isAdmin).toBe(false);
});

function seedUser() {
	db.run("INSERT INTO users(id,username,password_hash,created_at) VALUES ('u','alice','hash','today')");
}

for (const [name, remove] of [
	["recording", () => deleteRecording("u", "r")],
	["bin", () => emptyTrashedRecordings("u")],
	["account", () => deleteUser("u")]
] as const) {
	test(`${name} deletion retains rows on unlink failure and tolerates missing files on retry`, async () => {
		seedUser();
		db.run(`INSERT INTO recordings(id,user_id,title,file_path,original_path,content_hash,duration_seconds,
			file_size_bytes,mime_type,created_at,trashed_at) VALUES ('r','u','test',?,?,'hash',1,1,'audio/flac','today','now')`,
			[join(dir, "missing"), dir]);
		expect(remove).toThrow("Could not remove recording audio");
		expect(db.query("SELECT id FROM recordings").get()).toEqual({ id: "r" });
		expect(db.query("SELECT id FROM users").get()).toEqual({ id: "u" });
		const original = join(dir, "original");
		await Bun.write(original, "audio");
		db.run("UPDATE recordings SET original_path=?", [original]);
		remove();
		expect(existsSync(original)).toBe(false);
		expect(db.query("SELECT id FROM recordings").get()).toBeNull();
	});
}

test.skipIf(!Bun.which("ffmpeg") || !Bun.which("ffprobe"))("streaming WebM gains duration via transcode and remux", async () => {
	seedUser();
	const input = join(dir, "live.webm");
	const output = join(dir, "fixed.webm");
	const proc = Bun.spawnSync(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=duration=1", "-c:a", "libopus", "-live", "1", input]);
	expect(proc.exitCode).toBe(0);
	expect(await probeDurationSeconds(input)).toBeNull();
	await remuxWebM(input, output);
	expect(await probeDurationSeconds(output)).toBeCloseTo(1, 1);
	const file = new File([await Bun.file(input).arrayBuffer()], "live.webm", { type: "audio/webm;codecs=opus" });
	const result = await createRecording({ userId: "u", title: "test", file, durationSeconds: 999 });
	expect(result.durationSeconds).toBeCloseTo(1, 1);
	expect(db.query("SELECT mime_type FROM recordings").get()).toEqual({ mime_type: "audio/flac" });
});
