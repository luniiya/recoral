import { unlinkSync } from "node:fs";

export class RecordingFileError extends Error {
	constructor(cause: unknown) {
		super("Could not remove recording audio", { cause });
	}
}

export function removeFiles(row: { file_path: string; original_path: string | null }) {
	for (const path of [row.file_path, row.original_path]) {
		if (path === null) continue;
		try {
			unlinkSync(path);
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw new RecordingFileError(err);
		}
	}
}
