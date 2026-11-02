import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Recordings are stored in whatever container they arrived in (browser
// MediaRecorder gives .webm/Opus, the native Android recorder gives .m4a/AAC,
// imports keep their original .mp3/.wav/etc), which is right for storage:
// no lossy re-encode of the library itself. But a downloaded/shared file
// should be predictable, so every export comes out as .m4a (AAC), the one
// audio format that plays everywhere, iOS and messaging apps included,
// unlike .webm.
export const EXPORT_EXTENSION = "m4a";
export const EXPORT_MIME_TYPE = "audio/mp4";

function isAlreadyM4a(path: string, mimeType: string): boolean {
	const ext = path.split(".").pop()?.toLowerCase();
	return ext === "m4a" || ext === "mp4" || mimeType === "audio/mp4" || mimeType === "audio/x-m4a";
}

export async function exportAudioAsM4a(path: string, mimeType: string): Promise<Uint8Array> {
	// Already AAC-in-MP4, serve the original bytes untouched rather than
	// re-encoding (which would only lose quality for no gain).
	if (isAlreadyM4a(path, mimeType)) return new Uint8Array(await readFile(path));

	const dir = mkdtempSync(join(tmpdir(), "recoral-export-"));
	const outPath = join(dir, `out.${EXPORT_EXTENSION}`);
	try {
		const proc = Bun.spawn(
			// +faststart moves the index to the front, so players can start
			// before the whole file has arrived.
			["ffmpeg", "-v", "error", "-i", path, "-vn", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", outPath],
			{ stdout: "ignore", stderr: "pipe" }
		);
		const exitCode = await proc.exited;
		if (exitCode !== 0) {
			const stderr = await new Response(proc.stderr).text();
			throw new Error(`ffmpeg exited with ${exitCode}: ${stderr.trim()}`);
		}
		return new Uint8Array(await readFile(outPath));
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

// A safe download filename from the client-supplied display name (the
// client owns "blank title shows the date", see recordingDisplayTitle()).
export function exportFilename(name: string | null): string {
	const base = (name ?? "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim().slice(0, 150) || "recording";
	return `${base}.${EXPORT_EXTENSION}`;
}

export function contentDisposition(filename: string): string {
	// Plain ASCII fallback plus RFC 5987 filename* for non-ASCII titles.
	const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "_");
	return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
