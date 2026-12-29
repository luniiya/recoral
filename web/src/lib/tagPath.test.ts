/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { Tag } from "@recoral/shared";
import {
  ancestorTagIds,
  buildTagTree,
  collectTagIds,
  groupTrashedTags,
  parentTag,
  subtagIds,
  tagBreadcrumb,
  tagLeafLabel,
  tagSegments,
  visibleTags,
} from "./tagPath";

function tag(id: string, name: string, trashedAt: string | null = null): Tag {
  return { id, name, hue: 0, createdAt: "2026-01-01T00:00:00.000Z", trashedAt };
}

const work = tag("work", "work");
const meetings = tag("meetings", "work/meetings");
const standup = tag("standup", "work/meetings/standup");
const music = tag("music", "music");
const all = [work, meetings, standup, music];

describe("segments and labels", () => {
  test("tagSegments trims and drops empty parts", () => {
    expect(tagSegments(" a / b //c/ ")).toEqual(["a", "b", "c"]);
    expect(tagSegments("")).toEqual([]);
  });
  test("tagBreadcrumb and tagLeafLabel", () => {
    expect(tagBreadcrumb("work/meetings/standup")).toBe("work › meetings › standup");
    expect(tagLeafLabel("work/meetings/standup")).toBe("standup");
    expect(tagLeafLabel("solo")).toBe("solo");
    expect(tagLeafLabel("")).toBe("");
  });
});

describe("hierarchy", () => {
  test("parentTag", () => {
    expect(parentTag(standup, all)).toBe(meetings);
    expect(parentTag(work, all)).toBeNull();
    expect(parentTag(tag("x", "missing/child"), all)).toBeNull();
  });
  test("ancestorTagIds walks to the root", () => {
    expect(ancestorTagIds(standup, all)).toEqual(["meetings", "work"]);
    expect(ancestorTagIds(work, all)).toEqual([]);
  });
  test("subtagIds includes itself and descendants only", () => {
    expect(subtagIds(work, all).sort()).toEqual(["meetings", "standup", "work"]);
    // "work2" shares a prefix but isn't nested.
    expect(subtagIds(work, [...all, tag("w2", "work2")])).not.toContain("w2");
  });
  test("visibleTags hides ancestors covered by a more specific tag", () => {
    expect(visibleTags(["work", "meetings", "music"], all).map((t) => t.id).sort()).toEqual([
      "meetings",
      "music",
    ]);
    expect(visibleTags([], all)).toEqual([]);
  });
});

describe("buildTagTree", () => {
  test("nests by path, creating placeholder nodes for missing parents", () => {
    const tree = buildTagTree([standup, music]);
    expect(tree.map((n) => n.label)).toEqual(["music", "work"]);
    const workNode = tree[1];
    expect(workNode.tag).toBeNull();
    expect(workNode.children[0].path).toBe("work/meetings");
    expect(workNode.children[0].children[0].tag).toBe(standup);
    expect(collectTagIds(workNode)).toEqual(["standup"]);
  });
});

describe("groupTrashedTags", () => {
  test("groups by nearest trashed ancestor", () => {
    const t = "2026-02-01T00:00:00.000Z";
    const groups = groupTrashedTags([
      tag("meetings", "work/meetings", t),
      tag("standup", "work/meetings/standup", t),
      tag("music", "music", t),
    ]);
    expect(groups.map((g) => g.root.id)).toEqual(["meetings", "music"]);
    expect(groups[0].descendants.map((d) => d.id)).toEqual(["standup"]);
    expect(groups[1].descendants).toEqual([]);
  });
});
