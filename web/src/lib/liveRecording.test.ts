/// <reference types="bun" />
import { expect, test } from "bun:test";

// liveRecording's imports read device preferences at load time; give them a
// throwaway store so the pure helper can be imported outside a browser.
if (!("localStorage" in globalThis)) {
  const data = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
    },
  });
}
const { micErrorMessage } = await import("./liveRecording");

const err = (name: string, message = "") => Object.assign(new Error(message), { name });

test("insecure pages explain HTTPS / localhost", () => {
  const msg = micErrorMessage(new TypeError("x"), false);
  expect(msg).toContain("HTTPS");
  expect(msg).toContain("localhost");
});

test("maps getUserMedia errors to actionable messages", () => {
  expect(micErrorMessage(err("NotAllowedError"), true)).toContain("blocked");
  expect(micErrorMessage(err("NotFoundError"), true)).toContain("No microphone");
  expect(micErrorMessage(err("NotReadableError"), true)).toContain("in use");
  expect(micErrorMessage(err("NotSupportedError"), true)).toContain("can't record");
});

test("unknown errors keep their message", () => {
  expect(micErrorMessage(err("Weird", "boom"), true)).toContain("boom");
  expect(micErrorMessage(null, true)).toBe("Couldn't start recording.");
});
