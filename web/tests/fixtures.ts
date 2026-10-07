import type { User, Settings, Recording, Tag } from "@recoral/shared";
import type { Page } from "@playwright/test";
export const user: User = {
  id: "test-user",
  username: "parity",
  email: "parity@example.test",
  createdAt: "2026-01-01T12:00:00Z",
  accentHue: 30,
  avatar: null,
  isAdmin: true,
  storageLimitMb: null,
  usernameChangedAt: null,
};
export const settings: Settings = {
  signupEnabled: true,
  defaultAccentHue: null,
  backgroundImage: null,
  serverStorageLimitMb: null,
  maxImportSizeMb: 1024,
  transcriptionEnabled: false,
  transcriptionModel: "tiny",
  requireStrongPasswords: true,
  requireEmail: false,
};
export const tags: Tag[] = [
  {
    id: "ideas",
    name: "Ideas",
    hue: 140,
    createdAt: "2026-01-01T12:00:00Z",
    trashedAt: null,
  },
];
export function recordings(count = 8): Recording[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `recording-${i}`,
    title: `Recording ${i + 1}`,
    description: `Description ${i + 1}`,
    createdAt: `2026-10-${String(7 - (i % 7)).padStart(2, "0")}T10:00:00Z`,
    durationSeconds: 120,
    transcript: "A deterministic transcript for parity testing.",
    transcriptStatus: "done",
    favorite: i === 1,
    archivedAt: i === 6 ? "2026-10-07T11:00:00Z" : null,
    trashedAt: i === 7 ? "2026-10-07T11:00:00Z" : null,
    tagIds: i === 0 ? ["ideas"] : [],
  }));
}
export async function fixture(
  page: Page,
  options: { signedIn?: boolean; count?: number } = {},
) {
  let signedIn = options.signedIn ?? true;
  let library = recordings(options.count);
  const requests: string[] = [];
  await page.addInitScript(
    ({ signedIn, user, library, tags }) => {
      localStorage.setItem("recoral-theme", "light");
      localStorage.setItem("recoral-accent-hue", "30");
      if (signedIn) {
        localStorage.setItem("recoral_cached_user", JSON.stringify(user));
        localStorage.setItem("recoral_session_token", "parity-token");
        localStorage.setItem(
          "recoral_cached_recordings",
          JSON.stringify(library),
        );
        localStorage.setItem("recoral_cached_tags", JSON.stringify(tags));
      }
    },
    { signedIn, user, library, tags },
  );
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    requests.push(`${req.method()} ${path}`);
    const json = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (path === "/api/auth/me") return signedIn ? json(user) : json({}, 401);
    if (path === "/api/auth/login" || path === "/api/auth/register") {
      signedIn = true;
      return json({ ...user, token: "parity-token" });
    }
    if (path === "/api/auth/logout") {
      signedIn = false;
      return json({});
    }
    if (path === "/api/settings") return json(settings);
    if (path === "/api/setup-status") return json({ needsSetup: false });
    if (path === "/api/health") return json({ status: "ok", version: "0.3.1" });
    if (path === "/api/storage")
      return json({ usedBytes: 1024 * 1024, limitMb: null });
    if (path === "/api/events")
      return route.fulfill({
        contentType: "text/event-stream",
        body: "event: connected\ndata: {}\n\n",
      });
    if (path === "/api/tags") return json(tags);
    if (path === "/api/recordings") return json(library);
    if (path === "/api/recordings/search")
      return json(
        library.filter((r) =>
          (r.title + r.description + r.transcript)
            .toLowerCase()
            .includes((url.searchParams.get("q") ?? "").toLowerCase()),
        ),
      );
    if (/\/api\/recordings\/[^/]+\/audio$/.test(path)) {
      // Two seconds of valid, silent PCM audio for real HTMLAudioElement tests.
      const audio = Buffer.alloc(44 + 32000 * 2);
      audio.write("RIFF", 0);
      audio.writeUInt32LE(audio.length - 8, 4);
      audio.write("WAVEfmt ", 8);
      audio.writeUInt32LE(16, 16);
      audio.writeUInt16LE(1, 20);
      audio.writeUInt16LE(1, 22);
      audio.writeUInt32LE(16000, 24);
      audio.writeUInt32LE(32000, 28);
      audio.writeUInt16LE(2, 32);
      audio.writeUInt16LE(16, 34);
      audio.write("data", 36);
      audio.writeUInt32LE(audio.length - 44, 40);
      return route.fulfill({ contentType: "audio/wav", body: audio });
    }
    const recording = library.find((r) => path === `/api/recordings/${r.id}`);
    if (recording) {
      if (req.method() === "PATCH")
        Object.assign(recording, req.postDataJSON());
      return json(recording);
    }
    if (path === "/api/account/sessions") return json([]);
    if (path === "/api/admin/users")
      return json([
        {
          ...user,
          recordingCount: library.length,
          storageUsedBytes: 1024 * 1024,
        },
      ]);
    if (path === "/api/export/stats")
      return json({
        recordingCount: library.length,
        tagCount: tags.length,
        totalDurationSeconds: library.length * 120,
      });
    return json({});
  });
  return { requests };
}
