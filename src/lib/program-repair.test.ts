import { describe, expect, it } from "vitest";
import { repairProgram } from "./program-repair";

describe("repairProgram", () => {
  it("wraps loose @Min and @Max arguments in an array", () => {
    expect(repairProgram("q = questions[@Min($qi, 4)]")).toBe("q = questions[@Min([$qi, 4])]");
    expect(repairProgram('Text(@Max($a, $b, 0) + "")')).toBe('Text(@Max([$a, $b, 0]) + "")');
  });

  it("leaves single-argument and already-array calls alone", () => {
    expect(repairProgram("Text(@Min([$qi, 4]))")).toBe("Text(@Min([$qi, 4]))");
    expect(repairProgram("Text(@Min($scores))")).toBe("Text(@Min($scores))");
    expect(repairProgram("Text(@Max(items))")).toBe("Text(@Max(items))");
  });

  it("repairs nested calls", () => {
    expect(repairProgram("Text(@Min(@Count(xs), 4))")).toBe("Text(@Min([@Count(xs), 4]))");
    expect(repairProgram("Text(@Max(@Min(a, b), 3))")).toBe("Text(@Max([@Min([a, b]), 3]))");
  });

  it("is idempotent", () => {
    const once = repairProgram('root = Text("第 " + @Min($qi, 4))');
    expect(repairProgram(once)).toBe(once);
  });

  it("never rewrites inside strings or comments", () => {
    const program = 'Text("@Min(a, b)") # @Min(a, b)\n// @Max(1, 2)';
    expect(repairProgram(program)).toBe(program);
  });

  it("adds the $ prefix to bare references of a state variable", () => {
    const program = [
      "$tiles = [{id: \"sun\"}, {id: \"cat\"}]",
      "tilesBase = $tiles",
      "board = Grid(@Each(@Range(0, 2), \"i\", Text(tiles[i].id)), 2)",
    ].join("\n");
    const repaired = repairProgram(program);
    expect(repaired).toContain("$tiles[i].id");
    expect(repaired).toContain("tilesBase = $tiles");
    expect(repaired).toContain("$tiles = [{id: \"sun\"}, {id: \"cat\"}]");
  });

  it("does not touch object keys, loop variables, plain statements or member access", () => {
    const program = [
      "$tiles = [1]",
      "tiles = [2]",
      "$x = 10",
      "row = {tiles: $tiles}",
      "loop = @Each($tiles, \"x\", Text(x + $x))",
      "member = foo.tiles",
      'note = Text("tiles[0]")',
    ].join("\n");
    expect(repairProgram(program)).toBe(program);
  });

  it("skips @Each loop variables that share a state variable's name", () => {
    const program = [
      "$x = 1",
      "row = @Each($x, \"x\", Text(x))",
    ].join("\n");
    expect(repairProgram(program)).toBe(program);
  });

  it("keeps ternary branches that end with a colon", () => {
    const program = ["$tiles = [1]", "pick = $a ? tiles : $b"].join("\n");
    expect(repairProgram(program)).toContain("pick = $a ? $tiles : $b");
  });

  it("drops a skipped null before SegmentedControl's block flag", () => {
    expect(repairProgram("SegmentedControl($picked, options, null, true)")).toBe(
      "SegmentedControl($picked, options, true)",
    );
    const repaired = repairProgram("SegmentedControl($picked, options, null, true)");
    expect(repairProgram(repaired)).toBe(repaired);
  });

  it("leaves other calls with null arguments alone", () => {
    const program = [
      'Input($ans, "答案", "text", null, {required: true})',
      'SegmentedControl($picked, options, "block", null)',
    ].join("\n");
    expect(repairProgram(program)).toBe(program);
  });

  it("turns rows[$field] aggregates into @Each column reads", () => {
    const program = [
      "$series = \"sales\"",
      'display = @Each($sales, "r", {m: r.m, sales: r.sales})',
      'Badge("总计 " + @Sum(display[$series]))',
      'Badge("峰值 " + @Max(display[$series]))',
    ].join("\n");
    const repaired = repairProgram(program);
    expect(repaired).toContain('@Sum(@Each(display, "__row", __row[$series]))');
    expect(repaired).toContain('@Max(@Each(display, "__row", __row[$series]))');
    expect(repairProgram(repaired)).toBe(repaired);
  });

  it("leaves aggregates over plain lists and loop items alone", () => {
    const program = [
      "$series = \"sales\"",
      "rows = [1, 2, 3]",
      "total = @Sum(rows)",
      'cell = @Each(rows, "r", @Sum(r[$series]))',
      "second = @Sum(rows[0])",
    ].join("\n");
    expect(repairProgram(program)).toBe(program);
  });

  it("escapes LaTeX backslashes inside Math(...) string literals", () => {
    // A lone backslash is a JSON escape in OpenUI Lang strings (\f becomes a
    // form feed), so the LaTeX must arrive doubled.
    const single = 'root = Math("\\frac{b^3}{3}")';
    const doubled = 'root = Math("\\\\frac{b^3}{3}")';
    expect(repairProgram(single)).toBe(doubled);
    expect(repairProgram(doubled)).toBe(doubled);

    const spaced = 'root = Math("\\int_0^b x^2 \\, dx = \\frac{b^3}{3}", true)';
    const spacedExpected = 'root = Math("\\\\int_0^b x^2 \\\\, dx = \\\\frac{b^3}{3}", true)';
    expect(repairProgram(spaced)).toBe(spacedExpected);
    expect(repairProgram(spacedExpected)).toBe(spacedExpected);

    const singleQuoted = "root = Math('\\frac{1}{2}')";
    const singleQuotedExpected = "root = Math('\\\\frac{1}{2}')";
    expect(repairProgram(singleQuoted)).toBe(singleQuotedExpected);
    expect(repairProgram(singleQuotedExpected)).toBe(singleQuotedExpected);
  });

  it("does not touch backslashes outside Math(...) string literals", () => {
    const program = 'root = Text("C:\\\\Users\\\\me") + Math("x^2")';
    expect(repairProgram(program)).toBe(program);
  });

  it("moves a numeric Card second argument into the gap slot", () => {
    // Card's order is (children, variant?, gap?, padding?); Col/Row use gap
    // second, so the model writes Card(children, 2) and 2 hits the variant enum.
    expect(repairProgram("codeCard = Card([Row([Title(\"x\")])], 2)")).toBe(
      "codeCard = Card([Row([Title(\"x\")])], null, 2)",
    );
    expect(repairProgram("root = Card([Title(\"x\")], 2, 8)")).toBe(
      "root = Card([Title(\"x\")], null, 2, 8)",
    );
    const repaired = repairProgram("a = Card([1], 2)\nb = Card([3], 4)");
    expect(repaired).toBe("a = Card([1], null, 2)\nb = Card([3], null, 4)");
    expect(repairProgram(repaired)).toBe(repaired);
  });

  it("leaves valid Card variants and non-numeric second arguments alone", () => {
    const program = [
      'control = Card([Slider($n, 3, 12)], "soft")',
      "plain = Card([Title(\"x\")])",
      "gapped = Card([Title(\"x\")], null, 2)",
      "flash = Flashcard([Title(\"x\")], 2)",
    ].join("\n");
    expect(repairProgram(program)).toBe(program);
  });

  it("does not rewrite Card-like calls or numbers inside strings", () => {
    const program = 'x = "Card([a], 2)"\n// Card([b], 3)';
    expect(repairProgram(program)).toBe(program);
  });

  it("supplies the unchanged plural form for CJK @Plural words", () => {
    expect(repairProgram('Caption(@Plural($n, "行"))')).toBe('Caption(@Plural($n, "行", "行"))');
    expect(repairProgram('Text(@Plural(3, "个苹果"))')).toBe('Text(@Plural(3, "个苹果", "个苹果"))');
    // English words keep the built-in "word + s" behavior.
    expect(repairProgram('Caption(@Plural($n, "row"))')).toBe('Caption(@Plural($n, "row"))');
    // An explicit plural is respected.
    expect(repairProgram('Caption(@Plural($n, "child", "children"))')).toBe(
      'Caption(@Plural($n, "child", "children"))',
    );
    const repaired = repairProgram('Caption(@Plural($n, "行"))');
    expect(repairProgram(repaired)).toBe(repaired);
  });
});
