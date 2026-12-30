import { createParser, type LibrarySpec } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import spec from "@/generated/spec.json";
import { repairProgram } from "./program-repair";

const schema = (spec as LibrarySpec).schema!;
const root = (spec as LibrarySpec).root;
const parse = (program: string) => createParser(schema, root).parse(program);
const colorErrors = (program: string) => parse(program).meta.errors.filter((e) => e.path === "/color");

describe("repairColorProps", () => {
  it("replaces a numeric literal in Caption's color slot with null", () => {
    const input = 'root = Caption("Hi", 2)';
    expect(repairProgram(input)).toBe('root = Caption("Hi", null)');
  });

  it("replaces a numeric literal in Title's color slot with null", () => {
    expect(repairProgram('root = Title("Total", "lg", 3)')).toBe('root = Title("Total", "lg", null)');
  });

  it("replaces a numeric literal in Text's color slot while keeping later args", () => {
    // weight follows color and must stay in position.
    expect(repairProgram('root = Text("Hi", "sm", 2, "medium")')).toBe(
      'root = Text("Hi", "sm", null, "medium")',
    );
  });

  it("replaces a numeric literal in Icon's color slot with null", () => {
    expect(repairProgram('root = Icon("star", "sm", 1)')).toBe('root = Icon("star", "sm", null)');
  });

  it("repairs nested calls without disturbing siblings", () => {
    const input = 'root = Row([Caption("A", 1), Icon("x", "sm", 2)])';
    expect(repairProgram(input)).toBe('root = Row([Caption("A", null), Icon("x", "sm", null)])');
  });

  it("is idempotent", () => {
    for (const input of [
      'root = Caption("Hi", 2)',
      'root = Title("Total", "lg", 3)',
      'root = Text("Hi", "sm", 2, "medium")',
      'root = Icon("star", "sm", 1)',
    ]) {
      const once = repairProgram(input);
      expect(repairProgram(once)).toBe(once);
    }
  });

  it("leaves valid string colors and explicit nulls alone", () => {
    const program = [
      'a = Caption("Hi", "muted")',
      'b = Title("T", "lg", "success")',
      'c = Text("T", "sm", null, "medium")',
      'd = Icon("i", "sm", "danger")',
      'e = Text("T", "md", "chart2")',
    ].join("\n");
    expect(repairProgram(program)).toBe(program);
  });

  it("leaves variables and expressions in the color slot alone", () => {
    const program = ['a = Caption("Hi", $tone)', 'b = Title("T", "lg", $n)'].join("\n");
    expect(repairProgram(program)).toBe(program);
  });

  it("does not touch numbers in other positional slots", () => {
    // 16 is Icon's size slot (an enum), not its color slot; color is absent.
    expect(repairProgram('root = Icon("star", 16)')).toBe('root = Icon("star", 16)');
    // 3 is Text's maxLines slot (index 7); the color slot is the null at index 2.
    const text = 'root = Text("Long", "md", null, null, null, null, null, 3)';
    expect(repairProgram(text)).toBe(text);
  });

  it("never rewrites inside strings or comments", () => {
    const program = "note = \"Caption('Hi', 2)\" # Title('T', 'lg', 3)";
    expect(repairProgram(program)).toBe(program);
  });

  it("clears the parser's /color type-mismatch diagnostic", () => {
    const cases = [
      'root = Caption("Hi", 2)',
      'root = Title("Total", "lg", 3)',
      'root = Text("Hi", "sm", 2, "medium")',
      'root = Icon("star", "sm", 1)',
      'root = Row([Caption("A", 1), Icon("x", "sm", 2)])',
    ];
    for (const input of cases) {
      const before = colorErrors(input);
      expect(before.length, `expected a /color error for ${input}`).toBeGreaterThan(0);
      expect(before[0]!.message).toMatch(/expects string but got number/);

      const repaired = repairProgram(input);
      const result = parse(repaired);
      expect(result.root, repaired).not.toBeNull();
      expect(result.meta.errors, repaired).toEqual([]);
    }
  });
});
