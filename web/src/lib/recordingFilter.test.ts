/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { DisplayRecording } from "./recordings";
import {
  hasActiveRecordingFilter,
  matchesRecordingFilter,
  type RecordingFilterState,
} from "./recordingFilter";

function rec(overrides: Partial<DisplayRecording> = {}): DisplayRecording {
  return {
    id: "r1",
    title: "Team Standup",
    description: "Weekly sync",
    createdAt: new Date(2026, 5, 15, 23, 30).toISOString(),
    durationSeconds: 60,
    transcript: "We talked about the roadmap",
    transcriptStatus: "done",
    favorite: false,
    archivedAt: null,
    trashedAt: null,
    tagIds: ["t1"],
    ...overrides,
  } as DisplayRecording;
}

function filter(overrides: Partial<RecordingFilterState> = {}): RecordingFilterState {
  return {
    search: "",
    searchFields: { title: true, description: true, transcript: true },
    tagIds: [],
    dateFrom: null,
    dateTo: null,
    ...overrides,
  };
}

describe("matchesRecordingFilter", () => {
  test("empty filter matches everything", () => {
    expect(matchesRecordingFilter(rec(), filter())).toBe(true);
  });

  test("search is case-insensitive and trimmed", () => {
    expect(matchesRecordingFilter(rec(), filter({ search: "  STANDUP " }))).toBe(true);
    expect(matchesRecordingFilter(rec(), filter({ search: "nope" }))).toBe(false);
  });

  test("search respects field toggles", () => {
    const transcriptOnly = { title: false, description: false, transcript: true };
    expect(matchesRecordingFilter(rec(), filter({ search: "roadmap", searchFields: transcriptOnly }))).toBe(true);
    expect(matchesRecordingFilter(rec(), filter({ search: "standup", searchFields: transcriptOnly }))).toBe(false);
    const descriptionOnly = { title: false, description: true, transcript: false };
    expect(matchesRecordingFilter(rec(), filter({ search: "weekly", searchFields: descriptionOnly }))).toBe(true);
  });

  test("null transcript doesn't throw", () => {
    expect(matchesRecordingFilter(rec({ transcript: null }), filter({ search: "roadmap" }))).toBe(false);
  });

  test("server search ids are authoritative when present", () => {
    expect(matchesRecordingFilter(rec(), filter({ search: "nope", serverSearchIds: ["r1"] }))).toBe(true);
    expect(matchesRecordingFilter(rec(), filter({ search: "standup", serverSearchIds: ["other"] }))).toBe(false);
    // Ignored without a query.
    expect(matchesRecordingFilter(rec(), filter({ serverSearchIds: [] }))).toBe(true);
  });

  test("tags match if any selected tag is present", () => {
    expect(matchesRecordingFilter(rec(), filter({ tagIds: ["t2", "t1"] }))).toBe(true);
    expect(matchesRecordingFilter(rec(), filter({ tagIds: ["t2"] }))).toBe(false);
  });

  test("date range is inclusive and uses the local calendar day", () => {
    expect(matchesRecordingFilter(rec(), filter({ dateFrom: "2026-06-15", dateTo: "2026-06-15" }))).toBe(true);
    expect(matchesRecordingFilter(rec(), filter({ dateFrom: "2026-06-16" }))).toBe(false);
    expect(matchesRecordingFilter(rec(), filter({ dateTo: "2026-06-14" }))).toBe(false);
  });
});

describe("hasActiveRecordingFilter", () => {
  test("only tags and dates count", () => {
    expect(hasActiveRecordingFilter({ tagIds: [], dateFrom: null, dateTo: null })).toBe(false);
    expect(hasActiveRecordingFilter({ tagIds: ["t"], dateFrom: null, dateTo: null })).toBe(true);
    expect(hasActiveRecordingFilter({ tagIds: [], dateFrom: "2026-01-01", dateTo: null })).toBe(true);
    expect(hasActiveRecordingFilter({ tagIds: [], dateFrom: null, dateTo: "2026-01-01" })).toBe(true);
  });
});
