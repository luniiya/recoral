export const APP_VERSION = "0.5.0";

// Letters/digits/underscore/dot/hyphen, 3-32 chars: matches the pattern/
// minlength/maxlength already live on the signup form's username input, just
// now also enforced server-side and on the admin create-user form. No '@' or
// whitespace, so a username can never collide with the "login accepts either
// username or email" lookup (auth.ts's login() queries
// `WHERE username = ? OR email = ?` against the same typed value, undefined
// which row wins if a username ever equalled a different user's email).
//
// The character class lives here, once, specifically so every <input
// pattern="..."> using it (three separate web/ files used to each hand-type
// their own copy of this exact string) stays in sync automatically instead
// of drifting. The hyphen is escaped (\\-) even though it doesn't need to be
// for a plain RegExp literal like USERNAME_PATTERN below: browsers parse an
// <input pattern> attribute's regex under the newer, stricter "v" flag
// (Unicode Sets) rules, which do require it, confirmed via a real browser
// throwing "Invalid regular expression: ...: Invalid character in character
// class" on the unescaped version. USERNAME_HTML_PATTERN has no ^/$ or
// {3,32}: HTML pattern attributes already fully anchor the match on their
// own, and length is already covered separately by minlength/maxlength on
// those same inputs.
const USERNAME_CHARS = "a-zA-Z0-9_.\\-";
const USERNAME_PATTERN = new RegExp(`^[${USERNAME_CHARS}]{3,32}$`);
export const USERNAME_HTML_PATTERN = `[${USERNAME_CHARS}]+`;

export function isValidUsername(username: string): boolean {
	return USERNAME_PATTERN.test(username);
}

export const MIN_PASSWORD_LENGTH = 8;

export interface PasswordCheckResult {
	valid: boolean;
	reason?: string;
}

function passwordClassCount(password: string): number {
	return [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
}

// Single source of truth for both the server (real enforcement) and every
// client form (instant feedback, identical wording), same precedent as
// isValidUsername above. requireStrong=false only enforces non-empty,
// matching the previous zero-validation behavior for servers that opted out
// via Settings.requireStrongPasswords.
export function validatePassword(password: string, requireStrong: boolean): PasswordCheckResult {
	if (!password) return { valid: false, reason: "Password is required" };
	if (!requireStrong) return { valid: true };
	if (password.length < MIN_PASSWORD_LENGTH || passwordClassCount(password) < 2) {
		return {
			valid: false,
			reason: "Password must be at least 8 characters and include at least 2 of: uppercase, lowercase, numbers, symbols"
		};
	}
	return { valid: true };
}

export type TranscriptStatus = "none" | "pending" | "processing" | "done" | "failed";

export type TranscriptionModel = "tiny" | "base" | "small" | "medium" | "large";

export interface Recording {
	id: string;
	title: string;
	description: string;
	createdAt: string;
	durationSeconds: number;
	transcript: string | null;
	transcriptStatus: TranscriptStatus;
	favorite: boolean;
	archivedAt: string | null;
	trashedAt: string | null;
	tagIds: string[];
	/** Bumps every time the audio file itself changes (an edit is saved or
	 * reverted), so players and caches know to fetch it again. */
	audioVersion?: number;
	/** The edits applied to this recording, or null if it's untouched. */
	edits?: RecordingEdits | null;
	/** Length of the untouched original, when the recording has edits. */
	originalDurationSeconds?: number | null;
}

// ---- Recording editing ------------------------------------------------------
// Edits are a recipe applied to the untouched original (which the server
// keeps), never to the previous edit, so they can always be changed or
// reverted without losing anything.

export type NoiseReduction = "off" | "light" | "medium" | "strong";
export const NOISE_REDUCTION_LEVELS: NoiseReduction[] = ["off", "light", "medium", "strong"];

export interface RecordingEdits {
	/** Parts removed, as [start, end] seconds on the original's timeline. */
	cuts: [number, number][];
	/** Even out the volume (EBU R128 loudness normalization). */
	normalize: boolean;
	/** Extra volume change in dB, applied after normalizing. */
	gainDb: number;
	noise: NoiseReduction;
}

export const GAIN_DB_LIMIT = 12;
export const MAX_CUTS = 200;
/** Cuts shorter than this are dropped (a stray click, not an edit). */
export const MIN_CUT_SECONDS = 0.05;
/** What's left after cutting can't be shorter than this. */
export const MIN_KEPT_SECONDS = 0.5;

export const NO_EDITS: RecordingEdits = { cuts: [], normalize: false, gainDb: 0, noise: "off" };

/** Sorts, clamps and merges cuts so they're non-overlapping and inside the
 * recording. */
export function tidyCuts(cuts: [number, number][], duration: number): [number, number][] {
	const clean = cuts
		.map(([a, b]) => [Math.max(0, Math.min(a, b)), Math.min(duration, Math.max(a, b))] as [number, number])
		.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b - a >= MIN_CUT_SECONDS)
		.sort((x, y) => x[0] - y[0]);
	const out: [number, number][] = [];
	for (const c of clean) {
		const last = out[out.length - 1];
		if (last && c[0] <= last[1] + 0.001) last[1] = Math.max(last[1], c[1]);
		else out.push([c[0], c[1]]);
	}
	return out;
}

/** The parts that stay, as [start, end] seconds on the original's timeline. */
export function keptSegments(cuts: [number, number][], duration: number): [number, number][] {
	const kept: [number, number][] = [];
	let at = 0;
	for (const [a, b] of tidyCuts(cuts, duration)) {
		if (a > at) kept.push([at, a]);
		at = b;
	}
	if (duration > at) kept.push([at, duration]);
	return kept;
}

/** Validates edits from a client. Returns null when they change nothing (the
 * same as reverting to the original); throws a readable error when invalid. */
export function cleanEdits(raw: unknown, duration: number): RecordingEdits | null {
	if (raw === null || raw === undefined) return null;
	if (typeof raw !== "object") throw new Error("Invalid edits");
	const r = raw as Partial<RecordingEdits>;
	const cutsIn = Array.isArray(r.cuts) ? r.cuts : [];
	if (cutsIn.length > MAX_CUTS) throw new Error(`At most ${MAX_CUTS} cuts`);
	const cuts = tidyCuts(
		cutsIn.filter((c): c is [number, number] => Array.isArray(c) && c.length === 2 && c.every((v) => typeof v === "number")),
		duration
	);
	const kept = keptSegments(cuts, duration).reduce((sum, [a, b]) => sum + (b - a), 0);
	if (kept < MIN_KEPT_SECONDS) throw new Error("That would cut the whole recording");
	const gainDb = typeof r.gainDb === "number" && Number.isFinite(r.gainDb)
		? Math.round(Math.max(-GAIN_DB_LIMIT, Math.min(GAIN_DB_LIMIT, r.gainDb)) * 10) / 10
		: 0;
	const noise = NOISE_REDUCTION_LEVELS.includes(r.noise as NoiseReduction) ? (r.noise as NoiseReduction) : "off";
	const edits: RecordingEdits = { cuts, normalize: r.normalize === true, gainDb, noise };
	const changes = cuts.length > 0 || edits.normalize || gainDb !== 0 || noise !== "off";
	return changes ? edits : null;
}

export interface User {
	id: string;
	username: string;
	email: string | null;
	createdAt: string;
	accentHue: number;
	avatar: string | null;
	isAdmin: boolean;
	storageLimitMb: number | null;
	usernameChangedAt: string | null;
}

// Self-service username changes are rate-limited to once per this many days
// (see updateAccount() in server/src/auth.ts), to stop someone from
// repeatedly swapping usernames to confuse other users.
export const USERNAME_CHANGE_COOLDOWN_DAYS = 30;

// A logged-in device/browser, shown on the Sessions settings tab. `id` is a
// client-safe identifier, never the actual bearer token (see listSessions()
// in server/src/auth.ts).
export interface SessionSummary {
	id: string;
	createdAt: string;
	lastSeenAt: string | null;
	device: "mobile" | "desktop";
	label: string;
	current: boolean;
}

// Admin's user list needs storage/recording usage per user, on top of the
// plain User shape everyone else uses, so this is admin-route-only rather
// than added to User itself.
export interface AdminUserSummary extends User {
	recordingCount: number;
	storageUsedBytes: number;
}

export interface Tag {
	id: string;
	name: string;
	hue: number;
	createdAt: string;
	trashedAt: string | null;
}

// How the server stores every new recording, see server/src/audioExport.ts.
export type StorageFormat = "flac" | "wav";
// What a download can be converted to. "original" = the stored file as-is.
export type ExportFormat = "original" | "flac" | "wav" | "m4a" | "mp3" | "opus";

export interface Settings {
	defaultAccentHue: number | null;
	signupEnabled: boolean;
	backgroundImage: string | null;
	serverStorageLimitMb: number | null;
	maxImportSizeMb: number;
	transcriptionEnabled: boolean;
	transcriptionModel: TranscriptionModel;
	requireStrongPasswords: boolean;
	requireEmail: boolean;
	storageFormat: StorageFormat;
}

export interface StorageUsage {
	usedBytes: number;
	limitMb: number | null;
}
