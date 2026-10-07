import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures";

const routes = [
  "/",
  "/tags",
  "/library",
  "/favourites",
  "/archive",
  "/bin",
  "/account",
  "/settings",
  "/settings/appearance",
  "/settings/sessions",
  "/settings/import",
  "/settings/import/confetti-test",
  "/settings/export",
  "/admin",
  "/admin/users",
  "/admin/login",
  "/admin/transcription",
  "/setup",
  "/setup/offline",
];

test("every existing route renders without runtime errors", async ({
  page,
}) => {
  await fixture(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      /Cannot update a component|must not schedule updates|uncontrolled input|validateDOMNesting/.test(
        message.text(),
      )
    )
      errors.push(message.text());
  });
  for (const route of routes) {
    await page.goto(route);
    await expect(page.locator("body")).not.toBeEmpty();
    await page.waitForTimeout(250);
    expect(errors, route).toEqual([]);
  }
});

test("recording detail, playback, editing and client navigation", async ({
  page,
}) => {
  const { requests } = await fixture(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      /Cannot update a component|must not schedule updates|uncontrolled input|validateDOMNesting/.test(
        message.text(),
      )
    )
      errors.push(message.text());
  });
  await page.goto("/");
  await page.locator('[data-recording-id="recording-0"]').click();
  await expect(page.getByLabel("Recording title")).toHaveValue("Recording 1");
  await page.getByLabel("Recording title").fill("Renamed recording");
  expect(
    requests.filter((r) => r === "PATCH /api/recordings/recording-0"),
  ).toHaveLength(0);
  await page.getByLabel("Recording title").blur();
  await expect
    .poll(
      () =>
        requests.filter((r) => r === "PATCH /api/recordings/recording-0")
          .length,
    )
    .toBe(1);
  await expect(page.getByLabel("Recording title")).toHaveValue(
    "Renamed recording",
  );
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("link", { name: "Tags", exact: true }).first().click();
  await expect(page).toHaveURL(/\/tags$/);
  expect(
    requests.filter((r) => r === "GET /api/auth/me").length,
  ).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("login bindings and cached authentication", async ({ page }) => {
  await fixture(page, { signedIn: false });
  await page.goto("/login");
  await page.locator('input[autocomplete="username"]').fill("parity");
  await page
    .locator('input[autocomplete="current-password"]')
    .fill("Password123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('[data-recording-id="recording-0"]')).toBeVisible();
});

test("large library remains windowed and keyboard navigation scrolls", async ({
  page,
}) => {
  await fixture(page, { count: 1000 });
  await page.goto("/");
  await expect(page.locator("[data-recording-id]").first()).toBeVisible();
  expect(await page.locator("[data-recording-id]").count()).toBeLessThan(100);
  await page.keyboard.press("Shift+G");
  await expect(
    page.locator('[data-recording-id="recording-999"]'),
  ).toBeVisible();
  expect(await page.locator("[data-recording-id]").count()).toBeLessThan(100);
});

test("filters use a body portal, update results, and close on Escape", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/");
  await page.getByRole("searchbox").first().fill("Recording 1");
  await expect(page.locator("[data-recording-id]")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Filter", exact: true })
    .first()
    .click();
  await expect(
    page
      .getByRole("button", { name: "Close filter panel", exact: true })
      .first(),
  ).toBeVisible();
  expect(
    await page
      .getByRole("button", { name: "Close filter panel", exact: true })
      .first()
      .evaluate(
        (node) => node.closest(".fixed")?.parentElement === document.body,
      ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Close filter panel", exact: true }),
  ).toHaveCount(0);
});

test("tag mutations immediately update the recording snapshot", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/");
  await page.locator('[data-recording-id="recording-2"]').click();
  await page.getByRole("button", { name: "+ tag", exact: true }).click();
  const picker = page.locator(".absolute.top-full");
  await picker.getByRole("button", { name: "Ideas", exact: true }).click();
  await expect(
    picker.getByRole("button", { name: "Remove Ideas", exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-recording-id="recording-2"]')).toContainText(
    "Ideas",
  );
});

test("desktop modifier selection and mobile hold selection stay intact", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/");
  await page
    .locator('[data-recording-id="recording-0"]')
    .click({ modifiers: ["Control"] });
  await expect(page.locator("header")).toContainText("1 selected");
  await page
    .locator('[data-recording-id="recording-2"]')
    .click({ modifiers: ["Shift"] });
  await expect(page.locator("header")).toContainText("3 selected");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  const card = page.locator('[data-recording-id="recording-0"]');
  await card.dispatchEvent("pointerdown", {
    pointerType: "touch",
    clientX: 50,
    clientY: 100,
  });
  await expect(page.locator("header")).toContainText("1 selected");
  await card.dispatchEvent("pointerup", { pointerType: "touch" });
});
