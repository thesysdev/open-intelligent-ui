import { createParser, type LibrarySpec } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import spec from "@/generated/spec.json";
import { repairProgram } from "@/lib/program-repair";

const parser = createParser((spec as LibrarySpec).schema!, (spec as LibrarySpec).root);

describe("repairProgram output against the 1.0 parser", () => {
  it("accepts the repaired Card gap slot and CJK plural form", () => {
    const program = [
      "$n = 9",
      'codeCard = Card([Row([Label("MultiplicationTable.java")], 2), Code("int x = 1;", "java")], 2)',
      'previewCard = Card([Caption(@Plural($n, "行"))], 2)',
      "root = Col([codeCard, previewCard])",
    ].join("\n");

    const repaired = repairProgram(program);
    expect(repaired).toContain("Card([Row([Label(");
    expect(repaired).toContain('Code("int x = 1;", "java")], null, 2)');
    expect(repaired).toContain('Card([Caption(@Plural($n, "行", "行"))], null, 2)');

    const result = parser.parse(repaired);
    expect(result.root).not.toBeNull();
    expect(result.meta.errors).toEqual([]);
    expect(result.meta.unresolved).toEqual([]);
    expect(result.meta.orphaned).toEqual([]);
  });

  it("leaves valid Card variants untouched and still parsing", () => {
    const program = [
      'soft = Card([Title("x")], "soft")',
      "gapped = Card([Title(\"y\")], null, 2)",
      "root = Col([soft, gapped])",
    ].join("\n");
    expect(repairProgram(program)).toBe(program);
    const result = parser.parse(program);
    expect(result.meta.errors).toEqual([]);
  });
});
