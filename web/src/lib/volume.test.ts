/// <reference types="bun" />
import { expect, test } from "bun:test";
import { sliderToGain } from "./volume";

test("sliderToGain is 0 at the bottom, 1 at the top, and monotonic", () => {
  expect(sliderToGain(0)).toBe(0);
  expect(sliderToGain(-1)).toBe(0);
  expect(sliderToGain(1)).toBeCloseTo(1);
  let prev = 0;
  for (let t = 0.05; t <= 1; t += 0.05) {
    const g = sliderToGain(t);
    expect(g).toBeGreaterThan(prev);
    prev = g;
  }
});
