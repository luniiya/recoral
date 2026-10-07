import { test, expect } from "@playwright/test";
import { fixture, recordings } from "./fixtures";
import type { Page } from "@playwright/test";

async function nativeBridge(
  page: Page,
  options: { onboarding?: boolean; permission?: "granted" | "denied" } = {},
) {
  await page.addInitScript(
    ({ onboarding, permission }) => {
      const win = window as any;
      if (onboarding) localStorage.setItem("recoral_onboarding_mode", "server");
      win.androidBridge = {};
      win.__nativeCalls = [];
      const listeners = new Map<
        string,
        { plugin: string; event: string; callback: (event: unknown) => void }
      >();
      let listenerId = 0;
      win.__nativeEmit = (plugin: string, event: string, data: unknown) => {
        for (const listener of listeners.values())
          if (listener.plugin === plugin && listener.event === event)
            listener.callback(data);
      };
      win.__nativeListenerCount = () => listeners.size;
      const methods: Record<string, string[]> = {
        App: ["addListener", "removeListener", "exitApp"],
        Network: ["getStatus", "addListener", "removeListener"],
        StatusBar: ["setOverlaysWebView", "setStyle"],
        Preferences: ["get", "set", "remove"],
        Filesystem: ["readFile", "writeFile", "deleteFile"],
        Share: ["share"],
        SystemColor: ["getAccentColor"],
        Playback: ["start", "update", "stop", "addListener", "removeListener"],
        RecoralRecorder: [
          "checkPermissions",
          "requestPermissions",
          "startRecording",
          "stopRecording",
          "getCurrentAmplitude",
        ],
      };
      win.Capacitor = {
        PluginHeaders: Object.entries(methods).map(([name, names]) => ({
          name,
          methods: names.map((name) => ({
            name,
            rtype: name === "addListener" ? "callback" : "promise",
          })),
        })),
        convertFileSrc: () => "/api/recordings/recording-0/audio",
        nativeCallback(
          plugin: string,
          method: string,
          options: any,
          callback: (data: unknown) => void,
        ) {
          const id = String(++listenerId);
          listeners.set(id, { plugin, event: options.eventName, callback });
          win.__nativeCalls.push({ plugin, method });
          return Promise.resolve(id);
        },
        async nativePromise(plugin: string, method: string, options: any) {
          win.__nativeCalls.push({ plugin, method, options });
          if (method === "removeListener") {
            listeners.delete(options.callbackId);
            return {};
          }
          if (plugin === "Preferences") {
            const key = `native-preferences-${options.key}`;
            if (method === "get") return { value: localStorage.getItem(key) };
            if (method === "set") localStorage.setItem(key, options.value);
            if (method === "remove") localStorage.removeItem(key);
            return {};
          }
          if (plugin === "Network")
            return { connected: true, connectionType: "wifi" };
          if (plugin === "SystemColor") return { hex: "#aabbcc" };
          if (plugin === "Filesystem")
            return method === "readFile"
              ? { data: btoa("audio bytes") }
              : { uri: "file:///native/recording.m4a" };
          if (plugin === "RecoralRecorder") {
            if (
              method === "checkPermissions" ||
              method === "requestPermissions"
            )
              return { recordAudio: permission };
            if (method === "stopRecording")
              return { uri: "file:///native/recording.m4a", duration: 2000 };
            if (method === "getCurrentAmplitude") return { value: 0.25 };
          }
          return {};
        },
      };
    },
    {
      onboarding: options.onboarding ?? true,
      permission: options.permission ?? "granted",
    },
  );
}

test("native recording persists before upload and survives restart, then syncs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page);
  await nativeBridge(page);
  let connected = false;
  const synced = {
    ...recordings()[0],
    id: "synced-native",
    title: "Offline take",
    tagIds: [],
  };
  await page.route("**/api/recordings", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    return connected
      ? route.fulfill({
          contentType: "application/json",
          body: JSON.stringify(synced),
        })
      : route.abort("internetdisconnected");
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page
    .getByRole("button", { name: "Start recording", exact: true })
    .click();
  await page.getByLabel("Recording title").fill("Offline take");
  await page
    .getByRole("button", { name: "Stop recording", exact: true })
    .first()
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem("native-preferences-recoral_outbox") ?? "[]",
          ).length,
      ),
    )
    .toBe(1);
  await expect(page.getByLabel("Recording title")).toHaveValue("Offline take");
  await page.reload();
  await expect(page.getByText("Offline take", { exact: true })).toBeVisible();
  connected = true;
  await page.evaluate(() =>
    (window as any).__nativeEmit("Network", "networkStatusChange", {
      connected: true,
    }),
  );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem("native-preferences-recoral_outbox") ?? "[]",
          ).length,
      ),
    )
    .toBe(0);
  expect(errors).toEqual([]);
});

test("native onboarding and account-free offline placeholder remain intact", async ({
  page,
}) => {
  await fixture(page, { signedIn: false });
  await nativeBridge(page, { onboarding: false });
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/);
  await page.getByRole("button", { name: "Go offline", exact: true }).click();
  await expect(page).toHaveURL(/\/setup\/offline$/);
  await expect(page.getByText("Offline mode isn't ready yet")).toBeVisible();
});

test("native playback listeners are removed when the detail closes", async ({
  page,
}) => {
  await fixture(page);
  await nativeBridge(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.locator('[data-recording-id="recording-0"]').click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).__nativeCalls.filter(
            (call: any) =>
              call.plugin === "Playback" && call.method === "start",
          ).length,
      ),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: /close/i }).first().click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).__nativeCalls.filter(
            (call: any) =>
              call.plugin === "Playback" && call.method === "removeListener",
          ).length,
      ),
    )
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
