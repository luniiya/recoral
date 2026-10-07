import { test, expect } from "@playwright/test";
import { fixture, recordings } from "./fixtures";

test("browser microphone recording uploads metadata and opens the saved take", async ({
  page,
  context,
}) => {
  await fixture(page);
  await context.grantPermissions(["microphone"]);
  let upload = "";
  const saved = {
    ...recordings(1)[0],
    id: "browser-take",
    title: "Browser take",
    description: "Recorded in React",
    tagIds: [],
  };
  await page.route("**/api/recordings", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    upload = route.request().postDataBuffer()?.toString() ?? "";
    await route.fulfill({ json: saved });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  await expect(page.getByLabel("Recording title")).toBeVisible();
  await page.getByLabel("Recording title").fill(saved.title);
  await page.getByLabel("Recording description").fill(saved.description);
  await page.waitForTimeout(500);
  await page
    .getByRole("button", { name: "Stop recording", exact: true })
    .last()
    .click();
  await expect(page.getByLabel("Recording title")).toHaveValue(saved.title);
  await expect(
    page.locator('[data-recording-id="browser-take"]'),
  ).toBeVisible();
  expect(upload).toContain(saved.title);
  expect(upload).toContain(saved.description);
  expect(upload).toContain('filename="recording.webm"');
});

test("library export produces a download and completion screen", async ({
  page,
}) => {
  await fixture(page);
  await page.route("**/api/export", (route) =>
    route.fulfill({
      contentType: "application/zip",
      headers: {
        "Content-Disposition": 'attachment; filename="recoral-test.zip"',
      },
      body: Buffer.from("zip fixture"),
    }),
  );
  await page.goto("/settings/export");
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download export", exact: true })
    .click();
  expect((await downloading).suggestedFilename()).toBe("recoral-test.zip");
  await expect(
    page.getByRole("heading", { name: "Export complete!" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Export again", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Download export", exact: true }),
  ).toBeVisible();
});
