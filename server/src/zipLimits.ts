import type { Entry } from "yauzl";

// Caps for reading an uploaded .zip (Takeout or recoral export), so a small
// archive that unpacks to something huge (a "zip bomb") can't fill the disk
// or memory. Audio barely compresses, so a real archive unpacks to about its
// own size; anything far past that is refused.
//
// Each entry is charged its declared uncompressed size before it's read, and
// yauzl's validateEntrySizes (on by default) aborts a stream that produces
// more bytes than that declared size, so the declared sizes are a real bound.
const MAX_ENTRIES = 100_000;
const UNCOMPRESSED_FACTOR = 2;
const UNCOMPRESSED_SLACK = 256 * 1024 * 1024;
// Text read straight into memory (manifest.json, transcript .txt files).
export const MAX_TEXT_ENTRY_BYTES = 64 * 1024 * 1024;

export class ZipLimitError extends Error {}

export interface ZipBudget {
	entries: number;
	totalBytes: number;
	maxTotalBytes: number;
}

export function createZipBudget(archiveBytes: number): ZipBudget {
	return { entries: 0, totalBytes: 0, maxTotalBytes: archiveBytes * UNCOMPRESSED_FACTOR + UNCOMPRESSED_SLACK };
}

// Throws ZipLimitError once the archive goes past any cap.
export function chargeEntry(budget: ZipBudget, entry: Entry, isText = false) {
	budget.entries += 1;
	if (budget.entries > MAX_ENTRIES) throw new ZipLimitError(`The archive has more than ${MAX_ENTRIES} files`);
	if (isText && entry.uncompressedSize > MAX_TEXT_ENTRY_BYTES) {
		throw new ZipLimitError(`${entry.fileName} is too large`);
	}
	budget.totalBytes += entry.uncompressedSize;
	if (budget.totalBytes > budget.maxTotalBytes) {
		throw new ZipLimitError("The archive unpacks to far more data than its own size, refusing to import it");
	}
}
