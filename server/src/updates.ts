// Asks GitHub for the newest recoral release every few hours and keeps the
// answer, so /api/health can tell clients when an update is out. Done here
// instead of in each app so phones and browsers never contact GitHub
// themselves. Turn off with RECORAL_UPDATE_CHECK=false.
const REPO = "luniiya/recoral";
const EVERY_MS = 6 * 60 * 60 * 1000;

export interface LatestRelease {
	version: string; // without the leading "v"
	url: string;
}

let latest: LatestRelease | null = null;

async function check() {
	try {
		const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
			headers: { Accept: "application/vnd.github+json", "User-Agent": "recoral-server" },
			signal: AbortSignal.timeout(10_000),
		});
		if (!res.ok) return;
		const body = (await res.json()) as { tag_name?: string; html_url?: string; draft?: boolean; prerelease?: boolean };
		if (!body.tag_name || body.draft || body.prerelease) return;
		latest = {
			version: body.tag_name.replace(/^v/, ""),
			url: body.html_url ?? `https://github.com/${REPO}/releases/latest`,
		};
	} catch {
		// Offline or rate limited: keep the last answer, try again later.
	}
}

export function startUpdateChecks() {
	if (process.env.RECORAL_UPDATE_CHECK === "false") return;
	void check();
	setInterval(check, EVERY_MS).unref?.();
}

export function latestRelease(): LatestRelease | null {
	return latest;
}
