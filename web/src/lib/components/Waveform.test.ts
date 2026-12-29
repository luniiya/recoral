/// <reference types="bun" />
import { expect, test } from "bun:test";
import { computePeaks } from "./Waveform";

test("one normalised peak per bar", () => {
  const peaks = computePeaks([0.1, -0.5, 0.2, 0.25, 0, -0.1], 2);
  expect(Array.from(peaks)).toEqual([1, 0.5, 0.2].map((v) => Math.fround(v)));
});

test("empty input gives no bars", () => {
  expect(computePeaks(new Float32Array(0), 800).length).toBe(0);
});

test("silence doesn't divide by zero", () => {
  const peaks = computePeaks(new Float32Array(10), 3);
  expect(peaks.length).toBe(4);
  for (const p of peaks) expect(p).toBe(0);
});

test("handles very long recordings without blowing the stack", () => {
  // ~3 hours at 8 kHz.
  const data = new Float32Array(8000 * 60 * 60 * 3);
  data[data.length - 1] = -0.8;
  const peaks = computePeaks(data, 800);
  expect(peaks.length).toBe(108000);
  expect(peaks[peaks.length - 1]).toBe(1);
});
