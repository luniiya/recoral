import { renameSync, unlinkSync } from "node:fs";

export class AudioRemovalError extends Error {}

export function removeAudio(path: string) {
	try {
		unlinkSync(path);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
			throw new AudioRemovalError("Could not remove recording file", { cause: error });
		}
	}
}

// MediaRecorder WebM streams lack a seek index. Keep the original until
// ffmpeg has finalized a seekable container on the same filesystem.
export async function remuxWebm(path: string) {
	const temp = path + ".tmp.webm";
	try {
		const proc = Bun.spawn(["ffmpeg", "-nostdin", "-y", "-f", "matroska", "-i", path, "-c", "copy", temp], {
			stdout: "ignore",
			stderr: "ignore",
			timeout: 10000,
			killSignal: "SIGKILL"
		});
		if ((await proc.exited) === 0 && Bun.file(temp).size > 0) renameSync(temp, path);
	} catch {
		// Optional optimization, including on hosts without ffmpeg.
	} finally {
		removeAudio(temp);
	}
}
