import { afterAll, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "recoral-test-"));
const oldDir = process.env.DATA_DIR;
const oldToken = process.env.RECORAL_SETUP_TOKEN;
process.env.DATA_DIR = root;
const { db, migrateTags } = await import("./db");
const { register, deleteUser } = await import("./auth");
const { createRecording, deleteRecording, emptyTrashedRecordings, purgeExpiredTrash } = await import("./recordings");

beforeEach(() => {
	delete process.env.RECORAL_SETUP_TOKEN;
	db.exec("DELETE FROM recording_tags; DELETE FROM recordings; DELETE FROM tags; DELETE FROM sessions; DELETE FROM users");
});

afterAll(() => {
	db.close();
	rmSync(root, { recursive: true, force: true });
	if (oldDir === undefined) delete process.env.DATA_DIR;
	else process.env.DATA_DIR = oldDir;
	if (oldToken === undefined) delete process.env.RECORAL_SETUP_TOKEN;
	else process.env.RECORAL_SETUP_TOKEN = oldToken;
});

function checkSchema(database: Database) {
	expect(database.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
	expect(database.query("PRAGMA foreign_key_check").all()).toEqual([]);
	expect(database.query("SELECT \"table\" FROM pragma_foreign_key_list('recording_tags') WHERE \"from\"='tag_id'").get())
		.toEqual({ table: "tags" });
}

test("fresh database enforces valid foreign keys", () => checkSchema(db));

for (const mode of ["legacy", "broken", "orphan"]) {
	test(`tag migration preserves links or rolls back: ${mode}`, () => {
		const fixture = new Database(":memory:");
		try {
			fixture.exec(`
				PRAGMA foreign_keys = OFF;
				CREATE TABLE users(id TEXT PRIMARY KEY);
				CREATE TABLE recordings(id TEXT PRIMARY KEY);
				CREATE TABLE tags(id TEXT PRIMARY KEY, user_id TEXT, name TEXT, hue INTEGER, created_at TEXT
					${mode === "broken" ? ", trashed_at TEXT" : ", UNIQUE(user_id, name)"});
				CREATE TABLE recording_tags(recording_id TEXT REFERENCES recordings(id),
					tag_id TEXT REFERENCES ${mode === "broken" ? "tags_old" : "tags"}(id));
				INSERT INTO users VALUES ('u');
				INSERT INTO recordings VALUES ('r');
				INSERT INTO tags(id,user_id,name,hue,created_at) VALUES ('t','u','test',42,'today');
				INSERT INTO recording_tags VALUES ('r','${mode === "orphan" ? "missing" : "t"}');
			`);
			if (mode === "orphan") {
				expect(() => migrateTags(fixture)).toThrow("foreign key check");
				expect(fixture.query("SELECT sql FROM sqlite_master WHERE name='tags'").get())
					.toMatchObject({ sql: expect.stringContaining("UNIQUE") });
				expect(fixture.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
				return;
			}
			migrateTags(fixture);
			migrateTags(fixture);
			checkSchema(fixture);
			expect(fixture.query("SELECT * FROM recording_tags").all()).toEqual([{ recording_id: "r", tag_id: "t" }]);
			fixture.exec("UPDATE tags SET trashed_at='today'; INSERT INTO tags VALUES ('new','u','test',42,'today',NULL)");
		} finally {
			fixture.close();
		}
	});
}

const password = "Strong-Test-42!pass";
test("parallel signups return and persist exactly one admin", async () => {
	const results = await Promise.all(["alice", "bob", "carol"].map(name => register(name, password, null)));
	expect(results.filter(result => result.user.isAdmin)).toHaveLength(1);
	expect(db.query("SELECT id FROM users WHERE is_admin=1").all()).toEqual(
		[{ id: results.find(result => result.user.isAdmin)!.user.id }]
	);
});

test("setup token gates only the initial admin", async () => {
	process.env.RECORAL_SETUP_TOKEN = "secret";
	const signup = (token?: string) => register("alice", password, null, undefined, null, token);
	await expect(signup()).rejects.toThrow("setup token");
	await expect(signup("wrong")).rejects.toThrow("setup token");
	expect((await signup("secret")).user.isAdmin).toBe(true);
	expect((await register("bob", password, null)).user.isAdmin).toBe(false);
});

function seedUser() {
	db.exec("INSERT INTO users(id,username,password_hash,created_at) VALUES ('u','alice','test','today')");
}

for (const [name, remove] of Object.entries({
	single: () => deleteRecording("u", "r"),
	empty: () => emptyTrashedRecordings("u"),
	expired: purgeExpiredTrash,
	account: () => deleteUser("u")
})) {
	test(`${name} retains rows on unlink failure and accepts ENOENT on retry`, () => {
		seedUser();
		// Unlinking a directory fails even when the suite runs as root.
		db.run(`INSERT INTO recordings(id,user_id,title,file_path,content_hash,duration_seconds,
			file_size_bytes,mime_type,created_at,trashed_at) VALUES ('r','u','title',?,'hash',1,1,'audio/mpeg','2000','2000')`, [root]);
		expect(remove).toThrow("Could not remove");
		expect(db.query("SELECT id FROM recordings").get()).toEqual({ id: "r" });
		expect(db.query("SELECT id FROM users").get()).toEqual({ id: "u" });
		db.run("UPDATE recordings SET file_path=?", [join(root, "absent")]);
		remove();
		expect(db.query("SELECT id FROM recordings").get()).toBeNull();
	});
}

async function upload(data: Uint8Array<ArrayBuffer>) {
	seedUser();
	const file = new File([data], "test.webm", { type: "audio/webm" });
	await createRecording({ userId: "u", title: "test", durationSeconds: 1, file });
	const row = db.query<{file_path: string; file_size_bytes: number}, []>("SELECT * FROM recordings").get()!;
	const bytes = await Bun.file(row.file_path).bytes();
	expect(bytes.length).toBe(row.file_size_bytes);
	expect(readdirSync(join(root, "recordings/u")).some(name => name.endsWith(".tmp.webm"))).toBe(false);
	return Buffer.from(bytes);
}

test("failed remux retains original bytes", async () => {
	const input = new TextEncoder().encode("invalid webm");
	expect((await upload(input)).toString()).toBe("invalid webm");
});

test.skipIf(!Bun.which("ffmpeg"))("streaming WebM gains duration and cues", async () => {
	const input = Bun.spawnSync(["ffmpeg", "-f", "lavfi", "-i", "sine=duration=1", "-c:a", "libopus", "-f", "webm", "pipe:1"]);
	expect(input.exitCode).toBe(0);
	const output = await upload(new Uint8Array(input.stdout));
	for (const hex of ["4489", "1c53bb6b"]) {
		const marker = Buffer.from(hex, "hex");
		expect(input.stdout.includes(marker)).toBe(false);
		expect(output.includes(marker)).toBe(true);
	}
});
