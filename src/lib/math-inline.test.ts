import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { renderMathInline, unicodeMathToTex } from "@/lib/components/math-inline";

const html = (text: string) => renderToStaticMarkup(renderMathInline(text) as never);

describe("math inline renderer", () => {
  it("typesets Unicode formulas written in plain prose", () => {
    const output = html("公式：∫₀^b x²dx = b³/3。b = 2 时正好是 8/3 ≈ 2.667");
    expect(output).toContain('class="katex"');
    expect(output).not.toContain("∫₀");
    expect(output).toContain("公式：");
    expect(output).toContain("时正好是");
    // The formula, the substituted value and the numeric result are all real math.
    expect(output.match(/class="katex"/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });

  it("converts Unicode operators and scripts to LaTeX", () => {
    expect(unicodeMathToTex("∫₀^b x²dx = b³/3")).toBe("\\int _{0}^{b} x^{2}dx = b^{3}/3");
    expect(unicodeMathToTex("√(x+1) ≤ x² + 1")).toBe("\\sqrt{x+1} \\le x^{2} + 1");
    expect(unicodeMathToTex("H₂O")).toBe("H_{2}O");
  });

  it("renders LaTeX delimiters as KaTeX, including display math", () => {
    const inline = html("Area is $\\frac{b^3}{3}$ exactly.");
    expect(inline).toContain('class="katex"');
    expect(inline).not.toContain("$");
    expect(inline).not.toContain('oiu-math--raw');

    const display = html("$$\\int_0^b x^2\\,dx = \\frac{b^3}{3}$$");
    expect(display).toContain("katex-display");

    const parens = html("\\(E = mc^2\\)");
    expect(parens).toContain('class="katex"');

    const brackets = html("\\[x^2\\]");
    expect(brackets).toContain("katex-display");
  });

  it("keeps bold, italic, code, strike and links working", () => {
    const output = html("**bold** *em* `code` ~~gone~~ [site](https://example.com)");
    expect(output).toContain("<strong");
    expect(output).toContain("<em>em</em>");
    expect(output).toContain("oiu-inline-code");
    expect(output).toContain("<s>gone</s>");
    expect(output).toContain('href="https://example.com"');
  });

  it("does not typeset prices or plain prose between dollar signs", () => {
    const price = html("It costs $5-$10 today");
    expect(price).not.toContain("katex");
    expect(price).toContain("$5-$10");

    const prose = html("The ranges $5 and $10 differ");
    expect(prose).not.toContain("katex");
  });

  it("falls back to raw text when a formula cannot be parsed", () => {
    const output = html("$\\frac{1}{$");
    expect(output).not.toContain("katex");
    expect(output).toContain("\\frac{1}{");
  });

  it("is installed as the inline renderer used by iui Text/Caption/Markdown", async () => {
    const file = path.join(
      process.cwd(),
      "node_modules/@openuidev/intelligent-ui-library/dist/components/Markdown/markdownBlocks.mjs",
    );
    const { inline } = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as {
      inline: (text: string, key?: string) => unknown;
    };
    const output = renderToStaticMarkup(inline("公式：∫₀^b x²dx = b³/3") as never);
    expect(output).toContain('class="katex"');
    expect(output).toContain("公式：");
  });
});
