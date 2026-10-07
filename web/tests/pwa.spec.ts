import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures";

test("production PWA replaces the old shell cache and reloads offline", async ({
  page,
  context,
}) => {
  test.skip(
    !process.env.RECORAL_PRODUCTION_TEST,
    "Requires the production SPA server.",
  );
  await fixture(page, { signedIn: false });
  await page.goto("/manifest.json");
  await page.evaluate(async () => {
    const old = await caches.open("recoral-v1");
    await old.put("/legacy-asset", new Response("old shell"));
  });
  await page.goto("/login");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Log in", exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const cache = await caches.open("recoral-react-v1");
        const paths = (await cache.keys()).map(
          (request) => new URL(request.url).pathname,
        );
        return (
          paths.includes("/login") &&
          paths.some((path) => path.endsWith(".js")) &&
          paths.some((path) => path.endsWith(".css"))
        );
      }),
    )
    .toBe(true);
  expect(await page.evaluate(() => caches.keys())).toEqual([
    "recoral-react-v1",
  ]);
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Log in", exact: true }),
  ).toBeVisible();
  await context.setOffline(false);
});
