import { removeFiles, RecordingFileError } from "./recordingFiles";
import { cleanEdits, type Recording, type RecordingEdits, type TranscriptStatus } from "@recoral/shared";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import { audioMimeForExtension, remuxWebM, convertAudioFile, formatInfo, isAlreadyFormat, isServableAudioMime, probeDurationSeconds, renderEdits, renderEffectsPreview } from "./audioExport";
import { db } from "./db";
import { broadcast } from "./realtime";
import { getSettings } from "./settings";

const dataDir = process.env.DATA_DIR ?? "./data";
const RECORDINGS_DIR = `${dataDir}/recordings`;
const TRASH_RETENTION_DAYS = 30;

interface RecordingRow {
	id: string;
	user_id: string;
	title: string;
	description: string;
	file_path: string;
	content_hash: string;
	duration_seconds: number;
	file_size_bytes: number;
	mime_type: string;
	favorite: number;
	archived_at: string | null;
	trashed_at: string | null;
	created_at: string;
	transcript: string | null;
	transcript_status: string;
	original_path: string | null;
	original_mime_type: string | null;
	original_duration_seconds: number | null;
	original_size_bytes: number;
	edits: string | null;
	audio_version: number;
}

export class DuplicateError extends Error {
	existing: Recording;
	constructor(existing: Recording) {
		super(`"${existing.title}" is already in your library`);
		this.existing = existing;
	}
}

export class QuotaError extends Error {}

// The upload isn't audio at all (by its name and type), so it's refused
// outright instead of being kept "as uploaded" (see storeInLibraryFormat).
export class NotAudioError extends Error {
	constructor() {
		super("That file isn't a supported audio file");
	}
}

// A recording can't be longer than this, whatever the client (or a crafted
// file header) claims; it bounds how long the transcription queue will wait
// on one file (see transcription.ts).
const MAX_CLIENT_DURATION_SECONDS = 24 * 60 * 60;

function clampDuration(value: number): number {
	if (!Number.isFinite(value) || value < 0) return 0;
	return Math.min(value, MAX_CLIENT_DURATION_SECONDS);
}

// A user's own limit (if set) caps them individually. Otherwise everyone draws
// from the one shared server-wide pool.
export function checkStorageQuota(userId: string, userStorageLimitMb: number | null, incomingBytes: number) {
	if (userStorageLimitMb !== null) {
		if (userStorageBytes(userId) + incomingBytes > userStorageLimitMb * 1024 * 1024) {
			throw new QuotaError("You've reached your storage limit");
		}
		return;
	}

	const serverLimitMb = getSettings().serverStorageLimitMb;
	if (serverLimitMb !== null && globalStorageBytes() + incomingBytes > serverLimitMb * 1024 * 1024) {
		throw new QuotaError("The server has reached its storage limit");
	}
}

function tagIdsFor(recordingId: string): string[] {
	const rows = db
		.query<{ tag_id: string }, [string]>("SELECT tag_id FROM recording_tags WHERE recording_id = ?")
		.all(recordingId);
	return rows.map((r) => r.tag_id);
}

// tagIds is optional so single-row lookups (getRecording, etc.) can keep
// falling back to a single tagIdsFor() query, while listRecordings (below)
// passes in a batch-fetched map instead of triggering one query per row.
function toRecording(row: RecordingRow, tagIds?: string[]): Recording {
	return {
		id: row.id,
		title: row.title,
		description: row.description,
		createdAt: row.created_at,
		durationSeconds: row.duration_seconds,
		transcript: row.transcript,
		transcriptStatus: (row.transcript_status as TranscriptStatus) || "none",
		favorite: row.favorite === 1,
		archivedAt: row.archived_at,
		trashedAt: row.trashed_at,
		tagIds: tagIds ?? tagIdsFor(row.id),
		audioVersion: row.audio_version ?? 0,
		edits: parseEdits(row.edits),
		originalDurationSeconds: row.original_path ? row.original_duration_seconds : null
	};
}

function parseEdits(raw: string | null): RecordingEdits | null {
	if (!raw) return null;
	try {
		return JSON.parse(raw) as RecordingEdits;
	} catch {
		return null;
	}
}

async function hashBuffer(buffer: ArrayBuffer): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", buffer);
	return Array.from(new Uint8Array(digest))
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

function extensionFor(mimeType: string, filename: string): string {
	const fromName = filename.includes(".") ? filename.split(".").pop() : undefined;
	if (fromName && fromName.length <= 5 && /^[a-z0-9]+$/i.test(fromName)) return fromName.toLowerCase();
	const fromMime = mimeType.split(";")[0]?.split("/")[1]?.toLowerCase() ?? "";
	return /^[a-z0-9]{1,8}$/.test(fromMime) ? fromMime : "bin";
}

function getRow(userId: string, id: string): RecordingRow | null {
	return db.query<RecordingRow, [string, string]>("SELECT * FROM recordings WHERE id = ? AND user_id = ?").get(id, userId);
}

export function getRecording(userId: string, id: string): Recording | null {
	const row = getRow(userId, id);
	return row ? toRecording(row) : null;
}

// One query for every recording's tags instead of one query per recording:
// with a four-figure library, that N+1 made bun:sqlite's synchronous calls
// block the whole server (single JS thread) for the entire list fetch,
// confirmed via a real profile (4.62s LCP) after seeding ~1000 test
// recordings. Joined by user_id directly rather than an IN(...) of every
// recording id, which risks hitting SQLite's bound-parameter limit on a
// large enough library. Shared by listRecordings and searchRecordings, both
// need the same batch fetch.
function tagsByRecordingForUser(userId: string): Map<string, string[]> {
	const tagRows = db
		.query<{ recording_id: string; tag_id: string }, [string]>(
			"SELECT rt.recording_id, rt.tag_id FROM recording_tags rt JOIN recordings r ON r.id = rt.recording_id WHERE r.user_id = ?"
		)
		.all(userId);

	const tagsByRecording = new Map<string, string[]>();
	for (const { recording_id, tag_id } of tagRows) {
		const list = tagsByRecording.get(recording_id);
		if (list) list.push(tag_id);
		else tagsByRecording.set(recording_id, [tag_id]);
	}
	return tagsByRecording;
}

export function listRecordings(userId: string): Recording[] {
	const rows = db
		.query<RecordingRow, [string]>("SELECT * FROM recordings WHERE user_id = ? ORDER BY created_at DESC")
		.all(userId);
	const tagsByRecording = tagsByRecordingForUser(userId);
	return rows.map((row) => toRecording(row, tagsByRecording.get(row.id)));
}

// Escapes SQLite LIKE wildcards (% and _) in the user's own query text, so
// typing a literal "%" or "_" searches for that character instead of acting
// as a wildcard.
function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, "\\$&");
}

export interface SearchFields {
	title: boolean;
	description: boolean;
	transcript: boolean;
}

// Plain LIKE, chronological (not relevance) order, matching how the client's
// own local fallback search already behaves, see recordingFilter.ts. A real
// ranked full-text search (SQLite FTS5) is a known future upgrade, not
// needed yet, see TODO.md. `fields` scopes which column(s) get matched,
// mirroring the same toggles the filter panel exposes client-side, so
// switching one off means the same thing whether the local match or this
// endpoint ends up answering.
export function searchRecordings(userId: string, query: string, fields: SearchFields): Recording[] {
	const pattern = `%${escapeLike(query)}%`;
	const conditions: string[] = [];
	const params: string[] = [userId];
	if (fields.title) {
		conditions.push("title LIKE ? ESCAPE '\\'");
		params.push(pattern);
	}
	if (fields.description) {
		conditions.push("description LIKE ? ESCAPE '\\'");
		params.push(pattern);
	}
	if (fields.transcript) {
		conditions.push("transcript LIKE ? ESCAPE '\\'");
		params.push(pattern);
	}
	if (conditions.length === 0) return [];

	const rows = db
		.query<RecordingRow, string[]>(
			`SELECT * FROM recordings WHERE user_id = ? AND (${conditions.join(" OR ")}) ORDER BY created_at DESC`
		)
		.all(...params);
	const tagsByRecording = tagsByRecordingForUser(userId);
	return rows.map((row) => toRecording(row, tagsByRecording.get(row.id)));
}

export function findByHash(userId: string, hash: string): Recording | null {
	const row = db
		.query<RecordingRow, [string, string]>(
			"SELECT * FROM recordings WHERE user_id = ? AND content_hash = ? AND trashed_at IS NULL"
		)
		.get(userId, hash);
	return row ? toRecording(row) : null;
}

// Writes an incoming recording to disk in the server's storage format (the
// admin's `storageFormat` setting, FLAC by default), so the whole library is
// one format no matter what the upload was (phone, browser, Takeout import).
// The duplicate check hashes the *uploaded* bytes, not the converted file,
// so re-uploading the same file is still recognized.
//
// If ffmpeg can't read a non-WebM audio upload it's kept as uploaded rather than
// rejected: a phone's outbox would otherwise retry a rejected upload forever.
// That only applies to files that are audio by name or type (everything the
// phone records is); anything else is refused, and a kept file is always
// stored (and later served) with an audio MIME type picked here, never the
// type the client claimed. A client-chosen type like text/html served back
// from this origin would be stored XSS.
async function storeInLibraryFormat(
	userDir: string,
	id: string,
	uploadExt: string,
	uploadMimeType: string,
	buffer: ArrayBuffer
): Promise<{ path: string; mimeType: string; sizeBytes: number }> {
	const format = getSettings().storageFormat;
	const target = formatInfo(format);
	const finalPath = `${userDir}/${id}.${target.extension}`;
	const keptMimeType =
		audioMimeForExtension(uploadExt) ?? (isServableAudioMime(uploadMimeType) ? uploadMimeType.split(";")[0]!.trim().toLowerCase() : null);
	if (!keptMimeType) throw new NotAudioError();
	// Browser MediaRecorder streams may lack duration and cues. Never keep
	// those bytes unchanged, even if the filename or MIME type is misleading.
	const webm = uploadExt === "webm" || /^(audio|video)\/webm\b/i.test(uploadMimeType)
		|| (buffer.byteLength >= 4 && new DataView(buffer).getUint32(0) === 0x1a45dfa3);
	if (!webm && isAlreadyFormat(`x.${uploadExt}`, uploadMimeType, format)) {
		await Bun.write(finalPath, buffer);
		return { path: finalPath, mimeType: target.mimeType, sizeBytes: buffer.byteLength };
	}
	const uploadPath = `${userDir}/${id}.upload.${uploadExt}`;
	await Bun.write(uploadPath, buffer);
	try {
		await convertAudioFile(uploadPath, finalPath, format);
		return { path: finalPath, mimeType: target.mimeType, sizeBytes: Bun.file(finalPath).size };
	} catch (err) {
		rmSync(finalPath, { force: true });
		if (webm) {
			const path = `${userDir}/${id}.webm`;
			try {
				await remuxWebM(uploadPath, path);
				return { path, mimeType: "audio/webm", sizeBytes: Bun.file(path).size };
			} catch (remuxError) {
				rmSync(path, { force: true });
				throw remuxError;
			}
		}
		console.error(`[storage] Couldn't convert recording ${id} to ${format}, keeping it as uploaded:`, err);
		const keptPath = `${userDir}/${id}.${uploadExt}`;
		renameSync(uploadPath, keptPath);
		return { path: keptPath, mimeType: keptMimeType, sizeBytes: buffer.byteLength };
	} finally {
		rmSync(uploadPath, { force: true });
	}
}

export async function createRecording(params: {
	userId: string;
	title: string;
	file: File;
	durationSeconds: number;
	// Overrides for imported recordings (Google Takeout or recoral's own
	// export format), which arrive with their own real creation date and
	// possibly a description/transcript already, instead of "now"/''/null
	// like a freshly-recorded upload.
	createdAt?: string;
	description?: string;
	transcript?: string | null;
}): Promise<Recording> {
	const buffer = await params.file.arrayBuffer();
	const contentHash = await hashBuffer(buffer);

	const existing = findByHash(params.userId, contentHash);
	if (existing) throw new DuplicateError(existing);

	const id = crypto.randomUUID();
	const ext = extensionFor(params.file.type, params.file.name);
	const userDir = `${RECORDINGS_DIR}/${params.userId}`;
	mkdirSync(userDir, { recursive: true });
	const stored = await storeInLibraryFormat(userDir, id, ext, params.file.type, buffer);

	// The real duration comes from the stored file, not the client: it sizes
	// the transcription timeout, so a made-up huge value could otherwise hold
	// the shared queue for days.
	const probed = await probeDurationSeconds(stored.path);
	const durationSeconds = clampDuration(probed ?? params.durationSeconds);

	const createdAt = params.createdAt ?? new Date().toISOString();
	const transcript = params.transcript ?? null;
	db.run(
		`INSERT INTO recordings
			(id, user_id, title, description, file_path, content_hash, duration_seconds, file_size_bytes, mime_type, created_at, transcript, transcript_status)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		[
			id,
			params.userId,
			params.title,
			params.description ?? "",
			stored.path,
			contentHash,
			durationSeconds,
			stored.sizeBytes,
			stored.mimeType,
			createdAt,
			transcript,
			transcript ? "done" : "none"
		]
	);

	broadcast(params.userId, "recordings");
	return toRecording(getRow(params.userId, id)!);
}

export function updateRecording(
	userId: string,
	id: string,
	updates: {
		title?: string;
		description?: string;
		favorite?: boolean;
		archived?: boolean;
		trashed?: boolean;
		transcript?: string;
	}
): Recording {
	const row = getRow(userId, id);
	if (!row) throw new Error("Recording not found");

	if (updates.title !== undefined) db.run("UPDATE recordings SET title = ? WHERE id = ?", [updates.title, id]);
	if (updates.description !== undefined) {
		db.run("UPDATE recordings SET description = ? WHERE id = ?", [updates.description, id]);
	}
	if (updates.favorite !== undefined) {
		db.run("UPDATE recordings SET favorite = ? WHERE id = ?", [updates.favorite ? 1 : 0, id]);
	}
	if (updates.archived !== undefined) {
		db.run("UPDATE recordings SET archived_at = ? WHERE id = ?", [
			updates.archived ? new Date().toISOString() : null,
			id
		]);
	}
	if (updates.trashed !== undefined) {
		db.run("UPDATE recordings SET trashed_at = ? WHERE id = ?", [
			updates.trashed ? new Date().toISOString() : null,
			id
		]);
	}

	if (updates.transcript !== undefined) {
		db.run("UPDATE recordings SET transcript = ?, transcript_status = 'done', transcript_attempts = 0 WHERE id = ?", [
			updates.transcript,
			id
		]);
	}

	broadcast(userId, "recordings");
	return toRecording(getRow(userId, id)!);
}

export function deleteRecording(userId: string, id: string) {
	const row = getRow(userId, id);
	if (!row) return;
	removeFiles(row);
	db.run("DELETE FROM recording_tags WHERE recording_id = ?", [id]);
	db.run("DELETE FROM recordings WHERE id = ?", [id]);
	broadcast(userId, "recordings");
}

// Remove files before committing the batch. A retry tolerates already removed files.
export function emptyTrashedRecordings(userId: string) {
	const rows = db
		.query<RecordingRow, [string]>("SELECT * FROM recordings WHERE user_id = ? AND trashed_at IS NOT NULL")
		.all(userId);
	if (rows.length === 0) return;

	for (const row of rows) removeFiles(row);
	const deleteAll = db.transaction(() => {
		for (const row of rows) {
			db.run("DELETE FROM recording_tags WHERE recording_id = ?", [row.id]);
			db.run("DELETE FROM recordings WHERE id = ?", [row.id]);
		}
	});
	deleteAll();

	broadcast(userId, "recordings");
}

export function purgeExpiredTrash() {
	const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
	const rows = db
		.query<RecordingRow, [string]>("SELECT * FROM recordings WHERE trashed_at IS NOT NULL AND trashed_at < ?")
		.all(cutoff);
	for (const row of rows) {
		try {
			removeFiles(row);
		} catch (err) {
			if (!(err instanceof RecordingFileError)) throw err;
			// A failed background purge must not block everyone's library reads.
			console.error("Could not purge recording", row.id, err);
			continue;
		}
		db.run("DELETE FROM recording_tags WHERE recording_id = ?", [row.id]);
		db.run("DELETE FROM recordings WHERE id = ?", [row.id]);
	}
}

export function attachTag(userId: string, recordingId: string, tagId: string) {
	if (!getRow(userId, recordingId)) throw new Error("Recording not found");
	const tag = db.query<{ id: string }, [string, string]>("SELECT id FROM tags WHERE id = ? AND user_id = ?").get(tagId, userId);
	if (!tag) throw new Error("Tag not found");
	db.run("INSERT OR IGNORE INTO recording_tags (recording_id, tag_id) VALUES (?, ?)", [recordingId, tagId]);
	broadcast(userId, "recordings");
}

export function detachTag(userId: string, recordingId: string, tagId: string) {
	if (!getRow(userId, recordingId)) throw new Error("Recording not found");
	db.run("DELETE FROM recording_tags WHERE recording_id = ? AND tag_id = ?", [recordingId, tagId]);
	broadcast(userId, "recordings");
}

export function userStorageBytes(userId: string): number {
	const row = db
		.query<{ total: number | null }, [string]>("SELECT SUM(file_size_bytes + original_size_bytes) as total FROM recordings WHERE user_id = ?")
		.get(userId);
	return row?.total ?? 0;
}

export function globalStorageBytes(): number {
	const row = db.query<{ total: number | null }, []>("SELECT SUM(file_size_bytes + original_size_bytes) as total FROM recordings").get();
	return row?.total ?? 0;
}

export function getAudioFile(userId: string, id: string): { path: string; mimeType: string } | null {
	const row = getRow(userId, id);
	return row ? { path: row.file_path, mimeType: row.mime_type } : null;
}

/** The untouched upload (the same as getAudioFile when never edited). */
export function getOriginalAudioFile(userId: string, id: string): { path: string; mimeType: string } | null {
	const row = getRow(userId, id);
	if (!row) return null;
	return row.original_path
		? { path: row.original_path, mimeType: row.original_mime_type ?? row.mime_type }
		: { path: row.file_path, mimeType: row.mime_type };
}

// ---- Editing ----------------------------------------------------------------

export class EditBusyError extends Error {
	constructor() {
		super("This recording is already being edited, try again in a moment");
	}
}
const editing = new Set<string>();

function originalOf(row: RecordingRow) {
	return {
		path: row.original_path ?? row.file_path,
		mimeType: row.original_mime_type ?? row.mime_type,
		duration: row.original_path ? (row.original_duration_seconds ?? row.duration_seconds) : row.duration_seconds,
		size: row.original_path ? row.original_size_bytes : row.file_size_bytes
	};
}

/**
 * Saves edits (or reverts to the original with `null` / no-op edits). The
 * edited file is always rendered from the untouched original. Returns the
 * updated recording and whether the spoken content changed (cuts differ), in
 * which case the caller requeues transcription.
 */
export async function saveEdits(
	userId: string,
	userStorageLimitMb: number | null,
	id: string,
	rawEdits: unknown
): Promise<{ recording: Recording; cutsChanged: boolean }> {
	const row = getRow(userId, id);
	if (!row) throw new Error("Recording not found");
	if (editing.has(id)) throw new EditBusyError();
	editing.add(id);
	try {
		const original = originalOf(row);
		const edits = cleanEdits(rawEdits, original.duration);
		const before = parseEdits(row.edits);
		const cutsChanged = JSON.stringify(before?.cuts ?? []) !== JSON.stringify(edits?.cuts ?? []);
		const oldEditedPath = row.original_path ? row.file_path : null;

		if (!edits) {
			// Revert: the original becomes the recording again.
			if (!row.original_path) return { recording: toRecording(row), cutsChanged: false };
			db.run(
				`UPDATE recordings SET file_path = ?, mime_type = ?, duration_seconds = ?, file_size_bytes = ?,
					original_path = NULL, original_mime_type = NULL, original_duration_seconds = NULL, original_size_bytes = 0,
					edits = NULL, audio_version = audio_version + 1 WHERE id = ?`,
				[original.path, original.mimeType, original.duration, original.size, id]
			);
		} else {
			const format = getSettings().storageFormat;
			const target = formatInfo(format);
			const userDir = `${RECORDINGS_DIR}/${userId}`;
			mkdirSync(userDir, { recursive: true });
			const outPath = `${userDir}/${id}.edit${row.audio_version + 1}.${target.extension}`;
			await renderEdits(original.path, outPath, edits, original.duration, format);
			const size = Bun.file(outPath).size;
			try {
				checkStorageQuota(userId, userStorageLimitMb, size - (oldEditedPath ? row.file_size_bytes : 0));
			} catch (err) {
				rmSync(outPath, { force: true });
				throw err;
			}
			const duration = clampDuration((await probeDurationSeconds(outPath)) ?? original.duration);
			db.run(
				`UPDATE recordings SET file_path = ?, mime_type = ?, duration_seconds = ?, file_size_bytes = ?,
					original_path = ?, original_mime_type = ?, original_duration_seconds = ?, original_size_bytes = ?,
					edits = ?, audio_version = audio_version + 1 WHERE id = ?`,
				[outPath, target.mimeType, duration, size, original.path, original.mimeType, original.duration, original.size, JSON.stringify(edits), id]
			);
		}
		if (oldEditedPath) rmSync(oldEditedPath, { force: true });
		broadcast(userId, "recordings");
		return { recording: toRecording(getRow(userId, id)!), cutsChanged };
	} finally {
		editing.delete(id);
	}
}

/** "<title> edited", or "<title> edited (2)", (3)... when that name is
 * taken (bin included). A copy of a copy counts from the same base name
 * instead of piling up "edited edited". */
function editedTitle(userId: string, title: string): string {
	const base = (title.trim() || "Recording").replace(/ edited(?: \(\d+\))?$/i, "");
	const taken = new Set(
		db
			.query<{ title: string }, [string]>("SELECT title FROM recordings WHERE user_id = ?")
			.all(userId)
			.map((r) => r.title.trim().toLowerCase())
	);
	let name = `${base} edited`;
	for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} edited (${n})`;
	return name;
}

/**
 * Saves edits as a NEW recording, "<title> edited", rendered from the source's
 * untouched audio. The source recording is never changed. The copy gets the
 * same date, description, favourite and tags. Its transcript is copied when
 * nothing was cut; otherwise `cutsChanged` tells the caller to transcribe it.
 */
export async function saveEditedCopy(
	userId: string,
	userStorageLimitMb: number | null,
	id: string,
	rawEdits: unknown,
	displayTitle?: string
): Promise<{ recording: Recording; cutsChanged: boolean }> {
	const row = getRow(userId, id);
	if (!row) throw new Error("Recording not found");
	if (editing.has(id)) throw new EditBusyError();
	editing.add(id);
	try {
		const original = originalOf(row);
		const edits = cleanEdits(rawEdits, original.duration);
		if (!edits) throw new Error("There are no edits to save");
		const cutsChanged = edits.cuts.length > 0;

		const format = getSettings().storageFormat;
		const target = formatInfo(format);
		const userDir = `${RECORDINGS_DIR}/${userId}`;
		mkdirSync(userDir, { recursive: true });
		const newId = crypto.randomUUID();
		const outPath = `${userDir}/${newId}.${target.extension}`;
		await renderEdits(original.path, outPath, edits, original.duration, format);
		let size: number;
		let contentHash: string;
		let duration: number;
		try {
			size = Bun.file(outPath).size;
			checkStorageQuota(userId, userStorageLimitMb, size);
			contentHash = await hashBuffer(await Bun.file(outPath).arrayBuffer());
			duration = clampDuration((await probeDurationSeconds(outPath)) ?? original.duration);
		} catch (err) {
			rmSync(outPath, { force: true });
			throw err;
		}

		const keepTranscript = !cutsChanged && row.transcript_status === "done" ? row.transcript : null;
		db.transaction(() => {
			db.run(
				`INSERT INTO recordings
					(id, user_id, title, description, file_path, content_hash, duration_seconds, file_size_bytes, mime_type,
					 favorite, created_at, transcript, transcript_status)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
					newId,
					userId,
					editedTitle(userId, row.title.trim() || displayTitle?.trim() || ""),
					row.description,
					outPath,
					contentHash,
					duration,
					size,
					target.mimeType,
					row.favorite,
					row.created_at,
					keepTranscript,
					keepTranscript ? "done" : "none"
				]
			);
			db.run("INSERT INTO recording_tags (recording_id, tag_id) SELECT ?, tag_id FROM recording_tags WHERE recording_id = ?", [
				newId,
				id
			]);
		})();
		broadcast(userId, "recordings");
		return { recording: toRecording(getRow(userId, newId)!), cutsChanged: !keepTranscript };
	} finally {
		editing.delete(id);
	}
}

/** A few seconds of the original with the effects in `rawEdits` applied. */
export async function previewEffects(userId: string, id: string, rawEdits: unknown, at: number): Promise<Uint8Array> {
	const row = getRow(userId, id);
	if (!row) throw new Error("Recording not found");
	const original = originalOf(row);
	const edits = cleanEdits({ ...(rawEdits as object), cuts: [] }, original.duration) ?? {
		cuts: [],
		normalize: false,
		gainDb: 0,
		noise: "off" as const
	};
	const start = Math.max(0, Math.min(Number(at) || 0, original.duration - 1));
	return renderEffectsPreview(original.path, edits, start, Math.min(12, original.duration - start));
}

// The transcription queue processes by recording id alone (it's a background
// worker, not a per-request handler with a logged-in user on hand), so these
// don't scope to a user_id like the rest of this file does.
function getRowById(id: string): RecordingRow | null {
	return db.query<RecordingRow, [string]>("SELECT * FROM recordings WHERE id = ?").get(id);
}

export function getRecordingForTranscription(
	id: string
): { path: string; mimeType: string; durationSeconds: number } | null {
	const row = getRowById(id);
	return row ? { path: row.file_path, mimeType: row.mime_type, durationSeconds: row.duration_seconds } : null;
}

// Marks a job as started and returns how many times it has now been tried.
export function startTranscriptionAttempt(id: string): number {
	db.run(
		"UPDATE recordings SET transcript_status = 'processing', transcript_attempts = transcript_attempts + 1 WHERE id = ?",
		[id]
	);
	const row = db
		.query<{ transcript_attempts: number }, [string]>("SELECT transcript_attempts FROM recordings WHERE id = ?")
		.get(id);
	return row?.transcript_attempts ?? 0;
}

export function getTranscriptionAttempts(id: string): number {
	const row = db
		.query<{ transcript_attempts: number }, [string]>("SELECT transcript_attempts FROM recordings WHERE id = ?")
		.get(id);
	return row?.transcript_attempts ?? 0;
}

// A deliberate retry (the user's retry button) gets a fresh set of attempts.
export function resetTranscriptionAttempts(id: string) {
	db.run("UPDATE recordings SET transcript_attempts = 0 WHERE id = ?", [id]);
}

export function setTranscriptStatus(id: string, status: TranscriptStatus) {
	db.run("UPDATE recordings SET transcript_status = ? WHERE id = ?", [status, id]);
}

export function setTranscriptResult(id: string, transcript: string) {
	db.run("UPDATE recordings SET transcript = ?, transcript_status = 'done' WHERE id = ?", [transcript, id]);
}

// Recordings that have never even been attempted (created before
// transcription was turned on, or while it was off). Deliberately NOT
// 'failed' too: a failed attempt usually means genuinely silent/corrupt
// audio whisper returned nothing useful for, and this sweep runs on every
// server boot plus every settings save, so including 'failed' here meant
// the exact same doomed recording got retried forever on every restart,
// burning real time for nothing. A failed recording now stays failed until
// the user explicitly retries it from the UI (the Retry button already
// calls enqueueTranscription() directly, bypassing this sweep entirely).
// Not trashed, since there's no point transcribing something in the bin.
export function listUntranscribed(): string[] {
	const rows = db
		.query<{ id: string }, []>("SELECT id FROM recordings WHERE transcript_status = 'none' AND trashed_at IS NULL")
		.all();
	return rows.map((r) => r.id);
}

// Recordings still marked pending/processing when the server last shut down
// (crashed mid-job, or was restarted) need requeuing on boot, otherwise
// they'd be stuck showing "transcribing…" forever with nothing actually
// working on them.
export function listStuckTranscriptions(): string[] {
	const rows = db
		.query<{ id: string }, []>("SELECT id FROM recordings WHERE transcript_status IN ('pending', 'processing')")
		.all();
	return rows.map((r) => r.id);
}
