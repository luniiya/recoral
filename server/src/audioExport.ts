import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExportFormat, StorageFormat } from "@recoral/shared";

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
	if (format === "original") return { extension: extensionOf(path) || "audio", mimeType };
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
