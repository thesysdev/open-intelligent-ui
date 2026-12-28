import { readFileSync } from "node:fs";
import { createParser, createStore, evaluateRoot, type LibrarySpec } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import spec from "@/generated/spec.json";
import { library } from "@/lib/library";
import { repairProgram } from "@/lib/program-repair";

const code = readFileSync(`${process.cwd()}/scripts/repro/multiplication.oui`, "utf8");
const parser = createParser((spec as LibrarySpec).schema!, (spec as LibrarySpec).root);

describe("multiplication repro after fix", () => {
  it("parses and evaluates without diagnostics", () => {
    const repaired = repairProgram(code);
    // The two Card(..., 2) calls move 2 into the gap slot.
    expect(repaired).toMatch(/codeCard = Card\([\s\S]*?, null, 2\)/);
    expect(repaired).toMatch(/previewCard = Card\([\s\S]*?, null, 2\)/);
    // CJK plural gets an identical plural form.
    expect(repaired).toContain('@Plural($n, "行", "行")');

    const result = parser.parse(repaired);
    expect(result.root).not.toBeNull();
    expect(result.meta.errors).toEqual([]);
    expect(result.meta.unresolved).toEqual([]);
    expect(result.meta.orphaned).toEqual([]);

    const schema = library.toJSONSchema();
    const functions = Object.fromEntries(
      Object.entries(schema.functions ?? {}).flatMap(([name, s]) => {
        const fn = library.functions?.[name]?.fn;
        return typeof fn === "function" ? [[name, { ...s, fn }]] : [];
      }),
    );
    const store = createStore();
    store.initialize(result.stateDeclarations ?? {}, {});
    const reported: string[] = [];
    const evalCtx = {
      ctx: {
        getState: (name: string) => store.get(name),
        resolveRef: () => undefined,
        functions: functions as never,
        actions: schema.actions,
        reportError: (m: string) => reported.push(m),
      },
      library,
      store,
      errors: [] as never[],
    };
    const tree = evaluateRoot(result, evalCtx) as { props?: { children?: unknown[] } };
    expect(reported).toEqual([]);
    const json = JSON.stringify(tree);
    expect(json).toContain("9 行");
    expect(json).not.toContain("行s");
    // All 45 cells of the 9x9 lower triangle (the Slider label also contains ×).
    expect((json.match(/\d+×\d+=\d+/g) ?? []).length).toBe(45);
  });
});
