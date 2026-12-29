/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { formatBytes, formatDuration, monthLabel, recordingDisplayTitle } from "./format";

describe("formatDuration", () => {
  test("m:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(5.9)).toBe("0:05");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3600)).toBe("60:00");
  });
});

describe("formatBytes", () => {
  test("picks a unit", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(50 * 1024 * 1024)).toBe("50 MB");
    expect(formatBytes(3 * 1024 ** 4)).toBe("3.0 TB");
  });
});

describe("monthLabel / recordingDisplayTitle", () => {
  const now = new Date(2026, 11, 29);
  test("year only for other years", () => {
    expect(monthLabel(new Date(2026, 6, 1), now)).not.toMatch(/2026/);
    expect(monthLabel(new Date(2025, 6, 1), now)).toStartWith("2025 ");
  });
  test("blank title falls back to the date", () => {
    expect(recordingDisplayTitle({ title: "Hi", createdAt: now.toISOString() })).toBe("Hi");
    expect(recordingDisplayTitle({ title: "", createdAt: now.toISOString() })).not.toBe("");
  });
});
