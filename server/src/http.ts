import { createHash } from "node:crypto";
import { createWriteStream, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Request body limits. Bun only has one server-wide `maxRequestBodySize`,
// and it has to stay big enough for a full Takeout import, so every route
// reads its body through these helpers instead, which stop reading (and
// answer 413) as soon as a body passes the route's own limit. Bun never
// buffers a body the handler doesn't read, so an oversized request to a
// small JSON route costs at most the limit below, not the whole upload.
export const SMALL_JSON_LIMIT = 64 * 1024; // login, register, tags, ...
export const DEFAULT_JSON_LIMIT = 1024 * 1024;

export class PayloadTooLargeError extends Error {
	constructor(message = "Request body is too large") {
		super(message);
	}
}

export function payloadTooLargeResponse(err: PayloadTooLargeError) {
	return Response.json({ error: err.message }, { status: 413 });
}

function declaredLength(req: Request): number | null {
	const header = req.headers.get("content-length");
	if (header === null) return null;
	const value = Number(header);
	return Number.isFinite(value) ? value : null;
}

// Reads the whole body into memory, but never more than `maxBytes` of it.
export async function readBodyCapped(req: Request, maxBytes: number, message?: string): Promise<Uint8Array> {
	const length = declaredLength(req);
	if (length !== null && length > maxBytes) throw new PayloadTooLargeError(message);
	if (!req.body) return new Uint8Array();

	const reader = req.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel().catch(() => {});
			throw new PayloadTooLargeError(message);
		}
		chunks.push(value);
	}
	const out = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		out.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return out;
}

// Drop-in for `await req.json()` with a size limit. Invalid JSON throws a
// plain SyntaxError, same as req.json() did.
export async function readJson(req: Request, maxBytes = DEFAULT_JSON_LIMIT): Promise<any> {
	const bytes = await readBodyCapped(req, maxBytes);
	return JSON.parse(new TextDecoder().decode(bytes));
}

// Drop-in for `await req.formData()` on the big upload routes (recordings,
// imports). The body is streamed to a temp file first, counting bytes as it
// goes, so a chunked upload with no Content-Length still can't go past
// `maxBytes`. Only call this after the user is authenticated.
export async function readFormDataCapped(req: Request, maxBytes: number, message?: string): Promise<FormData> {
	const length = declaredLength(req);
	if (length !== null && length > maxBytes) throw new PayloadTooLargeError(message);
	if (!req.body) throw new Error("A file is required");

	const tempPath = join(tmpdir(), `recoral-upload-${crypto.randomUUID()}`);
	try {
		const out = createWriteStream(tempPath);
		const finished = new Promise<void>((resolve, reject) => {
			out.on("finish", resolve);
			out.on("error", reject);
		});
		const reader = req.body.getReader();
		let total = 0;
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;
				total += value.byteLength;
				if (total > maxBytes) {
					await reader.cancel().catch(() => {});
					throw new PayloadTooLargeError(message);
				}
				if (!out.write(value)) await new Promise((resolve) => out.once("drain", resolve));
			}
		} finally {
			out.end();
			await finished.catch(() => {});
		}

		const contentType = req.headers.get("content-type") ?? "";
		// Read into memory before the temp file is removed below, so nothing
		// in the parsed form can still point at it.
		const bytes = await Bun.file(tempPath).arrayBuffer();
		return await new Response(bytes, { headers: { "Content-Type": contentType } }).formData();
	} finally {
		rmSync(tempPath, { force: true });
	}
}

// ---------------------------------------------------------------------------
// Response headers

// Applied to every response the server sends.
export function applySecurityHeaders(res: Response, kind: "api" | "page" | "static") {
	const headers = res.headers;
	headers.set("X-Content-Type-Options", "nosniff");
	headers.set("X-Frame-Options", "DENY");
	// Media/download URLs carry ?token=, so never leak a full URL in Referer.
	if (!headers.has("Referrer-Policy")) headers.set("Referrer-Policy", kind === "api" ? "no-referrer" : "same-origin");
	// No CSP on the web app's own static assets: a CSP header on a script
	// applies to it when it runs as a worker, and would cut the service
	// worker off from the network. Those files are ours, not user content.
	if (!headers.has("Content-Security-Policy") && kind !== "static") {
		if (kind === "page") headers.set("Content-Security-Policy", pageCsp());
		else headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox");
	}
	return res;
}

// The web app's own index.html has an inline bootstrap script (theme and
// accent before first paint), allowed by hash, computed from whatever
// index.html is actually being served so a rebuild never needs a code change.
let cachedScriptHashes: string[] | null = null;
export function setInlineScriptSources(html: string) {
	const hashes: string[] = [];
	const pattern = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
	for (const match of html.matchAll(pattern)) {
		const body = match[1] ?? "";
		if (!body.trim()) continue;
		hashes.push(`'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`);
	}
	cachedScriptHashes = hashes;
}

function pageCsp(): string {
	const scriptSrc = ["'self'", ...(cachedScriptHashes ?? [])].join(" ");
	return [
		"default-src 'self'",
		`script-src ${scriptSrc}`,
		// Inline style attributes (e.g. #root's style="display: contents").
		"style-src 'self' 'unsafe-inline'",
		// Avatars and the login background are data: URLs.
		"img-src 'self' data: blob:",
		"media-src 'self' data: blob:",
		"font-src 'self' data:",
		"connect-src 'self'",
		"worker-src 'self'",
		"manifest-src 'self'",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'"
	].join("; ");
}

// ---------------------------------------------------------------------------
// CORS

// Origins allowed to call the API cross-origin with credentials. Same-origin
// requests (the web app served by this server, or Vite's dev proxy) never
// need CORS at all. The Android app loads from its own WebView origin
// (capacitor.config.json's androidScheme, "http" today, so http://localhost),
// the others cover a future scheme change and iOS. Extra origins can be added
// with CORS_ORIGINS (comma-separated, e.g. "http://localhost:5173").
const DEFAULT_ALLOWED_ORIGINS = ["http://localhost", "https://localhost", "capacitor://localhost"];
const allowedOrigins = new Set([
	...DEFAULT_ALLOWED_ORIGINS,
	...(process.env.CORS_ORIGINS ?? "")
		.split(",")
		.map((o) => o.trim().replace(/\/+$/, ""))
		.filter(Boolean)
]);

export function isAllowedOrigin(origin: string | null): origin is string {
	return origin !== null && allowedOrigins.has(origin);
}

// ---------------------------------------------------------------------------
// Client IP, for login throttling

// Off by default: X-Forwarded-For is trivially spoofable unless a reverse
// proxy you control overwrites it. Set TRUST_PROXY=1 when recoral runs
// behind one, otherwise every login looks like it comes from the proxy.
const TRUST_PROXY = /^(1|true|yes)$/i.test(process.env.TRUST_PROXY ?? "");

export function clientIp(req: Request, socketIp: string | null): string {
	if (TRUST_PROXY) {
		const forwarded = req.headers.get("x-forwarded-for");
		if (forwarded) {
			// The rightmost entry is the one the nearest proxy appended.
			const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
			const last = parts[parts.length - 1];
			if (last) return last;
		}
		const real = req.headers.get("x-real-ip");
		if (real) return real.trim();
	}
	return socketIp ?? "unknown";
}
