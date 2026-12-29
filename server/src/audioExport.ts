import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keptSegments, type ExportFormat, type NoiseReduction, type RecordingEdits, type StorageFormat } from "@recoral/shared";

// Every format recoral reads or writes, by the name the API uses for it.
//
// Storage: every new recording is converted on arrival to the admin's
// chosen storage format (FLAC by default, lossless WAV as the other choice,
// see the `storageFormat` setting), so the library is always one format.
// FLAC was picked after benchmarking real recordings (2026-12-04): within
// 1-2% of the best lossless ratio (WavPack), fast, and the only compressed
// lossless format every browser and Android plays natively.
//
// Export: a download can be any of these, converted on the fly.
interface FormatInfo {
	extension: string;
	mimeType: string;
	// ffmpeg output arguments, after `-vn`.
	ffmpegArgs: string[];
	// Lossless formats are never re-encoded when the source already is one.
	matches: (extension: string, mimeType: string) => boolean;
}

const FORMATS: Record<StorageFormat | Exclude<ExportFormat, "original">, FormatInfo> = {
	flac: {
		extension: "flac",
		mimeType: "audio/flac",
		ffmpegArgs: ["-c:a", "flac", "-compression_level", "8"],
		matches: (ext, mime) => ext === "flac" || mime === "audio/flac" || mime === "audio/x-flac"
	},
	wav: {
		extension: "wav",
		mimeType: "audio/wav",
		// Lossy sources decode to float, 16-bit is already beyond what they
		// carry. A WAV source is kept untouched (see `matches`), so a 24-bit
		// original stays 24-bit.
		ffmpegArgs: ["-c:a", "pcm_s16le"],
		matches: (ext, mime) => ext === "wav" || mime === "audio/wav" || mime === "audio/x-wav" || mime === "audio/wave"
	},
	m4a: {
		extension: "m4a",
		mimeType: "audio/mp4",
		// +faststart moves the index to the front, so players can start
		// before the whole file has arrived.
		ffmpegArgs: ["-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart"],
		matches: (ext, mime) => ext === "m4a" || mime === "audio/mp4" || mime === "audio/x-m4a"
	},
	mp3: {
		extension: "mp3",
		mimeType: "audio/mpeg",
		ffmpegArgs: ["-c:a", "libmp3lame", "-q:a", "2"],
		matches: (ext, mime) => ext === "mp3" || mime === "audio/mpeg"
	},
	opus: {
		extension: "opus",
		mimeType: "audio/ogg",
		ffmpegArgs: ["-c:a", "libopus", "-b:a", "96k"],
		matches: (ext) => ext === "opus"
	}
};

// Every audio type the server will ever store or serve a recording as. User
// files are only ever served with one of these (see servedAudioMime), never
// with whatever type the uploading client claimed.
const AUDIO_MIME_BY_EXTENSION: Record<string, string> = {
	flac: "audio/flac",
	wav: "audio/wav",
	m4a: "audio/mp4",
	mp4: "audio/mp4",
	aac: "audio/aac",
	mp3: "audio/mpeg",
	ogg: "audio/ogg",
	oga: "audio/ogg",
	opus: "audio/ogg",
	webm: "audio/webm",
	"3gp": "audio/3gpp",
	amr: "audio/amr"
};
const SERVABLE_AUDIO_MIME_TYPES = new Set([
	...Object.values(AUDIO_MIME_BY_EXTENSION),
	"audio/x-flac",
	"audio/x-wav",
	"audio/wave",
	"audio/x-m4a",
	"audio/mp3",
	"audio/opus",
	"audio/x-aac"
]);

export function audioMimeForExtension(extension: string): string | null {
	return AUDIO_MIME_BY_EXTENSION[extension.toLowerCase()] ?? null;
}

export function isServableAudioMime(mimeType: string): boolean {
	return SERVABLE_AUDIO_MIME_TYPES.has(mimeType.split(";")[0]!.trim().toLowerCase());
}

// The Content-Type a stored recording is served with. Rows stored before
// uploads were checked could carry any client-supplied type (even
// text/html), so anything outside the allowlist goes out as an opaque
// download instead.
export function servedAudioMime(mimeType: string): string {
	return isServableAudioMime(mimeType) ? mimeType.split(";")[0]!.trim().toLowerCase() : "application/octet-stream";
}

// Real duration of an audio file, or null when ffprobe can't tell.
export async function probeDurationSeconds(path: string): Promise<number | null> {
	try {
		const proc = Bun.spawn(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path], {
			stdout: "pipe",
			stderr: "ignore"
		});
		const output = await new Response(proc.stdout).text();
		await proc.exited;
		const value = Number(JSON.parse(output).format?.duration);
		return Number.isFinite(value) && value >= 0 ? value : null;
	} catch {
		return null;
	}
}

export const STORAGE_FORMATS: StorageFormat[] = ["flac", "wav"];
export const EXPORT_FORMATS: ExportFormat[] = ["original", "flac", "wav", "m4a", "mp3", "opus"];

function extensionOf(path: string): string {
	return path.split(".").pop()?.toLowerCase() ?? "";
}

export function formatInfo(format: Exclude<ExportFormat, "original">): { extension: string; mimeType: string } {
	return FORMATS[format];
}

// Lossy formats are only skipped when the source is that exact format: a
// re-encode would just lose quality for nothing.
export function isAlreadyFormat(path: string, mimeType: string, format: Exclude<ExportFormat, "original">): boolean {
	return FORMATS[format].matches(extensionOf(path), mimeType);
}

async function ffmpeg(args: string[]) {
	const proc = Bun.spawn(["ffmpeg", "-nostdin", "-v", "error", "-y", ...args], { stdout: "ignore", stderr: "pipe" });
	const exitCode = await proc.exited;
	if (exitCode !== 0) {
		const stderr = await new Response(proc.stderr).text();
		throw new Error(`ffmpeg exited with ${exitCode}: ${stderr.trim()}`);
	}
}

// Converts `inputPath` into `outputPath` (whose extension must match the
// format). Metadata such as the creation date is carried over.
export async function convertAudioFile(
	inputPath: string,
	outputPath: string,
	format: Exclude<ExportFormat, "original">
): Promise<void> {
	await ffmpeg(["-i", inputPath, "-vn", "-map_metadata", "0", ...FORMATS[format].ffmpegArgs, outputPath]);
}

// For downloads: the bytes of the recording in `format`, converted on the
// fly unless it's already stored that way.
export async function exportAudio(path: string, mimeType: string, format: ExportFormat): Promise<Uint8Array> {
	if (format === "original" || isAlreadyFormat(path, mimeType, format)) {
		return new Uint8Array(await readFile(path));
	}
	const dir = mkdtempSync(join(tmpdir(), "recoral-export-"));
	const outPath = join(dir, `out.${FORMATS[format].extension}`);
	try {
		await convertAudioFile(path, outPath, format);
		return new Uint8Array(await readFile(outPath));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

// Extension and MIME type a download in `format` will have.
export function exportTarget(path: string, mimeType: string, format: ExportFormat): { extension: string; mimeType: string } {
	if (format === "original") return { extension: extensionOf(path) || "audio", mimeType: servedAudioMime(mimeType) };
	return FORMATS[format];
}

// A safe download filename from the client-supplied display name (the
// client owns "blank title shows the date", see recordingDisplayTitle()).
export function exportFilename(name: string | null, extension: string): string {
	const base = (name ?? "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim().slice(0, 150) || "recording";
	return `${base}.${extension}`;
}

export function contentDisposition(filename: string): string {
	// Plain ASCII fallback plus RFC 5987 filename* for non-ASCII titles.
	const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "_");
	return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

// ---- Recording editing ------------------------------------------------------
// Turns a RecordingEdits recipe into one ffmpeg run over the untouched
// original: cuts first (each kept part gets an 8 ms fade in and out so the
// joins don't click), then noise reduction, loudness, gain and a limiter so a
// boost can't clip.

// afftdn only removes what sits below its noise floor setting (nf), so that
// has to follow each recording's actual background level: with a fixed
// -50 dB it barely touched a typical -41 dB background (measured: 1 dB
// less noise). Setting nf this many dB above the measured background gave
// about 6 / 10 / 15 dB less noise on synthetic speech + noise at three noise
// levels, with the voice itself within 1 dB.
const NOISE_FLOOR_OFFSET_DB: Record<Exclude<NoiseReduction, "off">, number> = { light: 5, medium: 10, strong: 15 };
const NOISE_REDUCTION_DB: Record<Exclude<NoiseReduction, "off">, number> = { light: 15, medium: 20, strong: 25 };
const JOIN_FADE = 0.008;

export async function probeSampleRate(path: string): Promise<number | null> {
	try {
		const proc = Bun.spawn(
			["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=sample_rate", "-of", "json", path],
			{ stdout: "pipe", stderr: "ignore" }
		);
		const output = await new Response(proc.stdout).text();
		await proc.exited;
		const value = Number(JSON.parse(output).streams?.[0]?.sample_rate);
		return Number.isFinite(value) && value > 0 ? value : null;
	} catch {
		return null;
	}
}

// Background level of a file: the 10th percentile of 50 ms RMS windows, in
// dB (the quiet bits between words). Streamed, so long files don't need the
// whole decode in memory; cached per file since previews ask repeatedly.
const noiseFloorCache = new Map<string, number>();
export async function measureNoiseFloorDb(path: string): Promise<number> {
	const hit = noiseFloorCache.get(path);
	if (hit !== undefined) return hit;
	const RATE = 16000;
	const WIN = RATE / 20;
	const proc = Bun.spawn(["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], {
		stdout: "pipe",
		stderr: "ignore"
	});
	const hist = new Uint32Array(1000); // 0.1 dB bins from -100 dB
	let sum = 0, n = 0, windows = 0, carry: number | null = null;
	for await (const chunk of proc.stdout as unknown as AsyncIterable<Uint8Array>) {
		let i = 0;
		if (carry !== null && chunk.length > 0) {
			const v = ((chunk[0]! << 8) | carry) << 16 >> 16;
			sum += (v / 32768) ** 2; n++; carry = null; i = 1;
		}
		for (; i + 1 < chunk.length; i += 2) {
			const v = ((chunk[i + 1]! << 8) | chunk[i]!) << 16 >> 16;
			sum += (v / 32768) ** 2;
			if (++n === WIN) {
				const db = 10 * Math.log10(sum / n + 1e-12);
				hist[Math.max(0, Math.min(999, Math.round((db + 100) * 10)))]!++;
				windows++; sum = 0; n = 0;
			}
		}
		if (i < chunk.length) carry = chunk[i]!;
	}
	await proc.exited;
	let floor = -60;
	if (windows > 0) {
		let seen = 0;
		for (let b = 0; b < hist.length; b++) {
			seen += hist[b]!;
			if (seen >= windows * 0.1) {
				floor = b / 10 - 100;
				break;
			}
		}
	}
	noiseFloorCache.set(path, floor);
	return floor;
}

// Normalizing = one fixed volume change that brings the whole recording to
// this loudness, plus the limiter below for peaks. Not ffmpeg's one-pass
// loudnorm: that keeps riding the volume, which lifts the background between
// words (measured: 1.4 dB less gap between voice and noise).
const TARGET_LUFS = -16;

function denoiseFilter(edits: RecordingEdits, noiseFloorDb: number): string | null {
	if (edits.noise === "off") return null;
	const nf = Math.round(Math.max(-80, Math.min(-20, noiseFloorDb + NOISE_FLOOR_OFFSET_DB[edits.noise])));
	return `afftdn=nr=${NOISE_REDUCTION_DB[edits.noise]}:nf=${nf}`;
}

function effectFilters(edits: RecordingEdits, sampleRate: number, noiseFloorDb: number, normalizeDb: number): string[] {
	const f: string[] = [];
	const dn = denoiseFilter(edits, noiseFloorDb);
	if (dn) f.push(dn);
	const gain = (edits.normalize ? normalizeDb : 0) + edits.gainDb;
	if (gain !== 0) f.push(`volume=${gain.toFixed(2)}dB`);
	if (gain > 0) f.push("alimiter=limit=0.95:level=false");
	f.push(`aresample=${sampleRate}`);
	return f;
}

// Integrated loudness (LUFS) of `input` run through `graph` (a
// -filter_complex ending in [m]), via ffmpeg's EBU R128 meter.
async function measureLoudness(input: string, graph: string): Promise<number | null> {
	const proc = Bun.spawn(
		["ffmpeg", "-nostdin", "-hide_banner", "-i", input, "-filter_complex", `${graph};[m]ebur128=framelog=quiet[x]`, "-map", "[x]", "-f", "null", "-"],
		{ stdout: "ignore", stderr: "pipe" }
	);
	const err = await new Response(proc.stderr).text();
	await proc.exited;
	const matches = [...err.matchAll(/I:\s+(-?[\d.]+) LUFS/g)];
	const value = Number(matches[matches.length - 1]?.[1]);
	return Number.isFinite(value) ? value : null;
}

/** Volume change (dB) that normalizing applies, measured after cuts and
 * noise reduction so it reflects what's actually saved. Cached per recipe. */
const loudnessCache = new Map<string, number>();
async function normalizeGainDb(originalPath: string, edits: RecordingEdits, duration: number, noiseFloorDb: number): Promise<number> {
	if (!edits.normalize) return 0;
	const key = JSON.stringify([originalPath, edits.cuts, edits.noise]);
	const hit = loudnessCache.get(key);
	if (hit !== undefined) return hit;
	const pre = cutGraph(edits, duration, "[c]");
	const dn = denoiseFilter(edits, noiseFloorDb);
	const graph = `${pre};[c]${dn ?? "anull"}[m]`;
	const lufs = await measureLoudness(originalPath, graph);
	// Silence measures as -70: leave it alone rather than boosting hiss.
	const gain = lufs === null || lufs <= -69 ? 0 : Math.max(-20, Math.min(30, TARGET_LUFS - lufs));
	loudnessCache.set(key, gain);
	return gain;
}

/** Graph that applies just the cuts to [0:a], output label `out`. */
function cutGraph(edits: RecordingEdits, duration: number, out: string): string {
	const kept = keptSegments(edits.cuts, duration);
	if (edits.cuts.length === 0 || kept.length === 0) return `[0:a]anull${out}`;
	const parts: string[] = [];
	parts.push(`[0:a]asplit=${kept.length}${kept.map((_, i) => `[i${i}]`).join("")}`);
	kept.forEach(([a, b], i) => {
		const len = b - a;
		const fade = Math.min(JOIN_FADE, len / 4);
		parts.push(
			`[i${i}]atrim=start=${a.toFixed(4)}:end=${b.toFixed(4)},asetpts=PTS-STARTPTS,` +
				`afade=t=in:st=0:d=${fade.toFixed(4)},afade=t=out:st=${(len - fade).toFixed(4)}:d=${fade.toFixed(4)}[s${i}]`
		);
	});
	parts.push(`${kept.map((_, i) => `[s${i}]`).join("")}concat=n=${kept.length}:v=0:a=1${out}`);
	return parts.join(";");
}

/** Renders the edited recording from the original into `outputPath`. */
export async function renderEdits(
	originalPath: string,
	outputPath: string,
	edits: RecordingEdits,
	duration: number,
	format: StorageFormat
): Promise<void> {
	const rate = (await probeSampleRate(originalPath)) ?? 48000;
	const floor = edits.noise === "off" ? 0 : await measureNoiseFloorDb(originalPath);
	const norm = await normalizeGainDb(originalPath, edits, duration, floor);
	const graph = `${cutGraph(edits, duration, "[c]")};[c]${effectFilters(edits, rate, floor, norm).join(",")}[out]`;
	await ffmpeg([
		"-i", originalPath,
		"-filter_complex", graph,
		"-map", "[out]", "-vn", "-map_metadata", "0",
		...FORMATS[format].ffmpegArgs,
		outputPath
	]);
}

/** A short WAV of the original from `at` seconds with the effects applied
 * (not the cuts: the editor previews those itself by skipping them). */
export async function renderEffectsPreview(
	originalPath: string,
	edits: RecordingEdits,
	at: number,
	seconds: number
): Promise<Uint8Array> {
	const rate = (await probeSampleRate(originalPath)) ?? 48000;
	// Measured on the whole recording, so the preview matches the real save.
	const floor = edits.noise === "off" ? 0 : await measureNoiseFloorDb(originalPath);
	const norm = await normalizeGainDb(originalPath, edits, await probeDurationSeconds(originalPath) ?? 0, floor);
	const dir = mkdtempSync(join(tmpdir(), "recoral-preview-"));
	const outPath = join(dir, "preview.wav");
	try {
		await ffmpeg([
			"-ss", Math.max(0, at).toFixed(3), "-t", seconds.toFixed(3), "-i", originalPath,
			"-af", effectFilters(edits, rate, floor, norm).join(","),
			"-vn", "-c:a", "pcm_s16le", outPath
		]);
		return new Uint8Array(await readFile(outPath));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

export async function remuxWebM(input: string, output: string) {
	await ffmpeg(["-i", input, "-map", "0:a:0", "-c", "copy", output]);
	if (!(await probeDurationSeconds(output))) throw new Error("WebM has no usable duration");
}
