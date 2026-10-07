import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fixture } from "./fixtures";
const referenceURL = process.env.RECORAL_REFERENCE_URL;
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
  "/settings/export",
  "/admin",
  "/admin/users",
  "/admin/login",
  "/admin/transcription",
  "/setup",
  "/setup/offline",
  "/?detail=1",
];
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  for (const theme of ["light", "dark"]) {
    for (const route of routes) {
      test(`${viewport.width} ${theme} ${route}`, async ({
        page,
        browser,
      }, testInfo) => {
        test.skip(
          !referenceURL && !process.env.RECORAL_COMPARE_SNAPSHOTS,
          "Set RECORAL_REFERENCE_URL to compare with the pre-migration app.",
        );
        const reference = referenceURL
          ? await browser.newPage({
              viewport,
              locale: "en-US",
              timezoneId: "Europe/Paris",
            })
          : null;
        await page.setViewportSize(viewport);
        for (const target of reference ? [reference, page] : [page]) {
          await fixture(target);
          await target.addInitScript(
            (theme) => localStorage.setItem("recoral-theme", theme),
            theme,
          );
        }
        const name = `${viewport.width}-${theme}-${route.replaceAll("/", "-") || "home"}.png`;
        const path = testInfo.snapshotPath(name);
        if (reference) {
          await reference.goto(`${referenceURL}${route}`);
          if (route.startsWith("/?") || route === "/")
            await reference.locator("[data-recording-id]").first().waitFor();
          if (route === "/?detail=1") {
            await reference
              .locator('[data-recording-id="recording-0"]')
              .click();
            await reference.getByLabel("Recording title").waitFor();
          }
          await reference.waitForTimeout(500);
          await reference.waitForFunction(
            () => document.body.innerText.trim().length > 50,
          );
          await expect(reference.locator(".animate-pulse")).toHaveCount(0);
          await reference.evaluate(() => document.fonts.ready);
          await reference.waitForFunction(() =>
            Array.from(document.querySelectorAll("audio")).every(
              (a) => a.readyState >= 1,
            ),
          );
          await mkdir(dirname(path), { recursive: true });
          await reference.screenshot({
            path,
            animations: "disabled",
            caret: "hide",
          });
          await reference.close();
        }
        await page.goto(route);
        if (route === "/?detail=1") {
          await page.locator('[data-recording-id="recording-0"]').click();
          await page.getByLabel("Recording title").waitFor();
        }
        await page.waitForTimeout(500);
        await page.waitForFunction(
          () => document.body.innerText.trim().length > 50,
        );
        await expect(page.locator(".animate-pulse")).toHaveCount(0);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForFunction(() =>
          Array.from(document.querySelectorAll("audio")).every(
            (a) => a.readyState >= 1,
          ),
        );
        await expect(page).toHaveScreenshot(name, {
          animations: "disabled",
          caret: "hide",
          maxDiffPixels: 0,
        });
      });
    }
  }
}
