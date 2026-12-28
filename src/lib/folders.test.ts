import { describe, expect, it } from "vitest";
import {
  EMPTY_FOLDER_STATE,
  foldersReducer,
  normalizeFolderState,
  partitionThreads,
  type FolderState,
} from "./folders";

const f1 = { id: "f1", name: "工作", createdAt: "2026-01-01T00:00:00.000Z" };
const f2 = { id: "f2", name: "Travel", createdAt: "2026-01-02T00:00:00.000Z" };

function stateWith(partial: Partial<FolderState>): FolderState {
  return { ...EMPTY_FOLDER_STATE, ...partial };
}

describe("normalizeFolderState", () => {
  it.each([undefined, null, "nope", 42, true, []])("falls back to empty for %p", (raw) => {
    expect(normalizeFolderState(raw)).toEqual(EMPTY_FOLDER_STATE);
  });

  it("round-trips a valid state", () => {
    const raw = {
      folders: [f1, f2],
      membership: { t1: "f1", t2: "f2" },
      collapsed: { f2: true },
    };
    expect(normalizeFolderState(raw)).toEqual(raw);
  });

  it("drops invalid folders, dedupes ids keeping the first, and trims names", () => {
    const raw = {
      folders: [
        f1,
        { id: "f1", name: "duplicate" },
        { id: "", name: "no id" },
        { id: "x", name: "   " },
        { id: "y" },
        { id: "z", name: "  spaced  " },
      ],
    };
    const normalized = normalizeFolderState(raw);
    expect(normalized.folders.map((f) => f.id)).toEqual(["f1", "z"]);
    expect(normalized.folders[1]?.name).toBe("spaced");
    expect(normalized.folders[0]?.createdAt).toBe(f1.createdAt);
  });

  it("keeps only membership pointing at known string folder ids", () => {
    const normalized = normalizeFolderState({
      folders: [f1],
      membership: { a: "f1", b: "missing", c: 42, f1: "f1" },
    });
    expect(normalized.membership).toEqual({ a: "f1", f1: "f1" });
  });

  it("keeps only true collapsed flags for known folders", () => {
    const normalized = normalizeFolderState({
      folders: [f1, f2],
      collapsed: { f1: true, f2: false, f3: true, x: 1 },
    });
    expect(normalized.collapsed).toEqual({ f1: true });
  });
});

describe("foldersReducer", () => {
  it("prepends created folders without mutating inputs", () => {
    const before = stateWith({ folders: [f1] });
    const next = foldersReducer(before, { type: "folder/create", folder: f2 });
    expect(next.folders.map((f) => f.id)).toEqual(["f2", "f1"]);
    expect(before.folders.map((f) => f.id)).toEqual(["f1"]);
  });

  it("renames a folder and no-ops on unknown id, blank or identical name", () => {
    const before = stateWith({ folders: [f1] });
    expect(foldersReducer(before, { type: "folder/rename", id: "f1", name: " 项目 " }).folders[0]?.name).toBe(
      "项目",
    );
    expect(foldersReducer(before, { type: "folder/rename", id: "nope", name: "x" })).toBe(before);
    expect(foldersReducer(before, { type: "folder/rename", id: "f1", name: "   " })).toBe(before);
    expect(foldersReducer(before, { type: "folder/rename", id: "f1", name: f1.name })).toBe(before);
  });

  it("deletes a folder and cascades its membership and collapsed flag", () => {
    const before = stateWith({
      folders: [f1, f2],
      membership: { a: "f1", b: "f2", c: "f1" },
      collapsed: { f1: true, f2: false },
    });
    const next = foldersReducer(before, { type: "folder/delete", id: "f1" });
    expect(next.folders.map((f) => f.id)).toEqual(["f2"]);
    expect(next.membership).toEqual({ b: "f2" });
    expect(next.collapsed).toEqual({ f2: false });
    // Thread data is not part of this state: deleting never deletes conversations.
    expect(foldersReducer(before, { type: "folder/delete", id: "missing" })).toBe(before);
  });

  it("toggles and sets collapsed state", () => {
    const before = stateWith({ folders: [f1] });
    const collapsed = foldersReducer(before, { type: "folder/toggleCollapsed", id: "f1" });
    expect(collapsed.collapsed.f1).toBe(true);
    const expanded = foldersReducer(collapsed, { type: "folder/toggleCollapsed", id: "f1" });
    expect(expanded.collapsed.f1).toBe(false);
    const set = foldersReducer(before, { type: "folder/setCollapsed", id: "f1", collapsed: true });
    expect(set.collapsed.f1).toBe(true);
    const unset = foldersReducer(set, { type: "folder/setCollapsed", id: "f1", collapsed: false });
    expect(unset.collapsed).toEqual({});
  });

  it("moves threads into and out of folders, rejecting unknown folders", () => {
    const before = stateWith({ folders: [f1] });
    const moved = foldersReducer(before, { type: "thread/move", threadId: "t1", folderId: "f1" });
    expect(moved.membership.t1).toBe("f1");
    expect(foldersReducer(moved, { type: "thread/move", threadId: "t1", folderId: "missing" })).toBe(moved);
    const removed = foldersReducer(moved, { type: "thread/move", threadId: "t1", folderId: null });
    expect(removed.membership).toEqual({});
    // Removing an absent assignment is a no-op with the same reference.
    expect(foldersReducer(before, { type: "thread/move", threadId: "tX", folderId: null })).toBe(before);
  });

  it("forgets a single thread assignment", () => {
    const before = stateWith({ membership: { t1: "f1", t2: "f1" }, folders: [f1] });
    const next = foldersReducer(before, { type: "thread/forget", threadId: "t1" });
    expect(next.membership).toEqual({ t2: "f1" });
    expect(foldersReducer(before, { type: "thread/forget", threadId: "absent" })).toBe(before);
  });

  it("expands the destination folder when moving with expand:true", () => {
    const before = stateWith({ folders: [f1], collapsed: { f1: true } });
    const next = foldersReducer(before, {
      type: "thread/move",
      threadId: "t1",
      folderId: "f1",
      expand: true,
    });
    expect(next.collapsed).toEqual({});
  });

  it("prunes membership for missing thread ids, accepting arrays and sets", () => {
    const before = stateWith({ membership: { a: "f1", b: "f1", c: "f2" }, folders: [f1, f2] });
    const pruned = foldersReducer(before, { type: "membership/prune", existingIds: ["a", "c"] });
    expect(pruned.membership).toEqual({ a: "f1", c: "f2" });
    const viaSet = foldersReducer(before, { type: "membership/prune", existingIds: new Set(["b"]) });
    expect(viaSet.membership).toEqual({ b: "f1" });
    expect(foldersReducer(before, { type: "membership/prune", existingIds: ["a", "b", "c"] })).toBe(before);
  });

  it("replaces state and ignores unknown actions", () => {
    const replacement = stateWith({ folders: [f2] });
    expect(foldersReducer(EMPTY_FOLDER_STATE, { type: "state/replace", state: replacement })).toBe(replacement);
    // @ts-expect-error exhaustive action union in tests
    expect(foldersReducer(EMPTY_FOLDER_STATE, { type: "nope" })).toBe(EMPTY_FOLDER_STATE);
  });
});

describe("partitionThreads", () => {
  const threads = [
    { id: "t1", title: "one" },
    { id: "t2", title: "two" },
    { id: "t3", title: "three" },
    { id: "t4", title: "four" },
  ];

  it("groups by membership in folder order, preserves order and keeps empty folders", () => {
    const state = stateWith({
      folders: [f2, f1],
      membership: { t1: "f1", t3: "f1", t2: "f2" },
    });
    const { groups, unfiled } = partitionThreads(threads, state);
    expect(groups.map((g) => g.folder.id)).toEqual(["f2", "f1"]);
    expect(groups[0]?.threads.map((t) => t.id)).toEqual(["t2"]);
    expect(groups[1]?.threads.map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(unfiled.map((t) => t.id)).toEqual(["t4"]);
  });

  it("falls back to unfiled when the folder was deleted", () => {
    const state = stateWith({ folders: [f1], membership: { t1: "ghost" } });
    const { groups, unfiled } = partitionThreads(threads, state);
    expect(groups[0]?.threads).toEqual([]);
    expect(unfiled.map((t) => t.id)).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("returns every thread as unfiled for the empty state", () => {
    const { groups, unfiled } = partitionThreads(threads, EMPTY_FOLDER_STATE);
    expect(groups).toEqual([]);
    expect(unfiled).toEqual(threads);
  });
});
