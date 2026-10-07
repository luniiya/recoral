import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const externalURL = process.env.RECORAL_TEST_URL;
export default defineConfig({
  testDir: "./tests",
  snapshotPathTemplate: join(
    tmpdir(),
    "recoral-react-baselines/{testFilePath}/{arg}{ext}",
  ),
  timeout: 30000,
  fullyParallel: false,
  workers: 1,
  outputDir: join(tmpdir(), "recoral-react-tests"),
  webServer: externalURL
    ? undefined
    : {
        command: "bun run dev --host 127.0.0.1 --port 5174 --strictPort",
        url: "http://127.0.0.1:5174",
        reuseExistingServer: !process.env.CI,
      },
  use: {
    baseURL: externalURL ?? "http://127.0.0.1:5174",
    viewport: { width: 1440, height: 900 },
    locale: "en-US",
    timezoneId: "Europe/Paris",
    launchOptions: {
      executablePath: process.env.RECORAL_CHROMIUM,
      args: [
        "--no-sandbox",
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    },
  },
});
