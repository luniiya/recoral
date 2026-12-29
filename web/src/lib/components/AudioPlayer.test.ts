/// <reference types="bun" />
import { expect, test } from "bun:test";
import { resolveDuration } from "./AudioPlayer";

test("uses the element's duration when it's real", () => {
  expect(resolveDuration(42.5, 40)).toBe(42.5);
});

test("falls back for Chrome WebM's Infinity / NaN", () => {
  expect(resolveDuration(Infinity, 40)).toBe(40);
  expect(resolveDuration(NaN, 40)).toBe(40);
  expect(resolveDuration(0, 40)).toBe(40);
});

test("never returns a non-finite value", () => {
  expect(resolveDuration(Infinity)).toBe(0);
  expect(resolveDuration(NaN, NaN)).toBe(0);
  expect(resolveDuration(Infinity, Infinity)).toBe(0);
  expect(resolveDuration(NaN, -3)).toBe(0);
});
