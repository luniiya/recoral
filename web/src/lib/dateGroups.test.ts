/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { Recording } from "@recoral/shared";
import { buildScrubberSegments, buildTimeline } from "./dateGroups";

function rec(id: string, date: Date): Recording {
  return {
    id,
    title: id,
    description: "",
    createdAt: date.toISOString(),
    durationSeconds: 1,
    transcript: null,
    transcriptStatus: "none",
    favorite: false,
    archivedAt: null,
    trashedAt: null,
    tagIds: [],
  };
}

const now = new Date(2026, 11, 29, 12, 0);

describe("buildTimeline", () => {
  test("empty input", () => {
    expect(buildTimeline([], now)).toEqual([]);
  });

  test("no separator before the first recording, then day/month separators at transitions", () => {
    const rows = buildTimeline(
      [
        rec("a", new Date(2026, 11, 29, 10)),
        rec("b", new Date(2026, 11, 29, 9)),
        rec("c", new Date(2026, 11, 28, 9)),
        rec("d", new Date(2026, 10, 3, 9)),
      ],
      now,
    );
    expect(rows.map((r) => r.kind)).toEqual([
      "recording",
      "recording",
      "day",
      "recording",
      "month",
      "day",
      "recording",
    ]);
    expect(rows[2]).toMatchObject({ kind: "day", label: "Yesterday" });
    // Keys are unique.
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  test("labels other years with the year", () => {
    const rows = buildTimeline(
      [rec("a", new Date(2026, 0, 2)), rec("b", new Date(2025, 11, 30))],
      now,
    );
    const month = rows.find((r) => r.kind === "month");
    expect(month && month.kind === "month" ? month.label : "").toStartWith("2025 ");
  });
});

describe("buildScrubberSegments", () => {
  test("one segment per month, year label once per year", () => {
    const segments = buildScrubberSegments(
      [
        rec("a", new Date(2026, 11, 20)),
        rec("b", new Date(2026, 11, 2)),
        rec("c", new Date(2026, 10, 2)),
        rec("d", new Date(2025, 10, 2)),
        rec("e", new Date(2025, 9, 2)),
      ],
      now,
    );
    expect(segments.map((s) => [s.year, s.month, s.count, s.hasYearLabel])).toEqual([
      [2026, 11, 2, true],
      [2026, 10, 1, false],
      [2025, 10, 1, true],
      [2025, 9, 1, false],
    ]);
  });
});
