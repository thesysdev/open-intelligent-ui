"use client";

import katex from "katex";
import "katex/dist/katex.min.css";
import { Fragment, type ReactNode } from "react";
import { webUrl } from "@/lib/components/style";
import "./math.css";

// Math-aware replacement for the iui library's inline markdown renderer
// (wired in by scripts/patch-openui.mjs through globalThis.__openuiMathInline).
// It keeps bold / italic / strike / code / links and adds:
//   - LaTeX math delimited by $...$, $$...$$, \(...\), \[...\]
//   - automatic KaTeX typesetting of plain Unicode formulas such as
//     `∫₀^b x²dx = b³/3` that the model wrote directly in prose.
// Formulas that fail to parse fall back to their raw text instead of an error.

const INLINE_RE =
  /(`[^`\n]+`)|((?<!\\)\$\$[\s\S]+?(?<!\\)\$\$)|(\\\[[\s\S]+?\\\])|(\\\([\s\S]+?\\\))|((?<!\\)\$(?!\s)(?:[^$\\\n]|\\.)+?(?<!\s)\$)|(\*\*[^*\n]+?\*\*|__[^_\n]+?__)|(~~[^~\n]+?~~)|(\*[^*\s][^*\n]*?\*|_[^_\s][^_\n]*?_)|(\[[^\]\n]+\]\([^)\s]+\))/;

const SUPERSCRIPT: Record<string, string> = {
  "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "⁺": "+", "⁻": "-", "⁼": "=", "⁽": "(", "⁾": ")", "ⁿ": "n", "ⁱ": "i",
};

const SUBSCRIPT: Record<string, string> = {
  "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9",
  "₊": "+", "₋": "-", "₌": "=", "₍": "(", "₎": ")", "ₐ": "a", "ₑ": "e", "ₒ": "o", "ₓ": "x",
  "ₕ": "h", "ₖ": "k", "ₗ": "l", "ₘ": "m", "ₙ": "n", "ₚ": "p", "ₛ": "s", "ₜ": "t",
};

const SYMBOLS: Record<string, string> = {
  "∫": "\\int ",
  "∑": "\\sum ",
  "∏": "\\prod ",
  "∞": "\\infty ",
  "π": "\\pi ",
  "θ": "\\theta ",
  "α": "\\alpha ",
  "β": "\\beta ",
  "γ": "\\gamma ",
  "δ": "\\delta ",
  "ε": "\\epsilon ",
  "ζ": "\\zeta ",
  "η": "\\eta ",
  "λ": "\\lambda ",
  "μ": "\\mu ",
  "ρ": "\\rho ",
  "σ": "\\sigma ",
  "τ": "\\tau ",
  "φ": "\\phi ",
  "χ": "\\chi ",
  "ψ": "\\psi ",
  "ω": "\\omega ",
  "Δ": "\\Delta ",
  "Σ": "\\Sigma ",
  "Π": "\\Pi ",
  "Ω": "\\Omega ",
  "∂": "\\partial ",
  "±": "\\pm ",
  "∓": "\\mp ",
  "×": "\\times ",
  "÷": "\\div ",
  "·": "\\cdot ",
  "≈": "\\approx ",
  "≤": "\\le ",
  "≥": "\\ge ",
  "≠": "\\neq ",
  "∈": "\\in ",
  "∉": "\\notin ",
  "⊂": "\\subset ",
  "⊆": "\\subseteq ",
  "→": "\\to ",
  "←": "\\leftarrow ",
  "↔": "\\leftrightarrow ",
  "↦": "\\mapsto ",
  "−": "-",
};

const UNICODE_MATH =
  Object.keys(SUPERSCRIPT).join("") +
  Object.keys(SUBSCRIPT).join("") +
  Object.keys(SYMBOLS).join("") +
  "√";

// A candidate "plain formula" run: letters, digits, common ASCII math
// operators, and the Unicode math symbols above. Deliberately stops at CJK
// text and newlines, so a run never swallows surrounding prose.
const MATH_RUN_RE = new RegExp("[A-Za-z0-9 \\t+*/=<>^_.,;:!?()\\[\\]|'%" + UNICODE_MATH + "-]+", "g");

// What makes a run worth typesetting: real math symbols, exponent/subscript
// notation, or an equation like `b = 2`.
const STRONG_MATH_RE = new RegExp(
  "[" +
    UNICODE_MATH.replace(/[\\\]^-]/g, "\\$&") +
    "]|\\^[A-Za-z0-9{]|[A-Za-z0-9)\\]]\\s*[=<>≈≤≥≠]\\s*[-+0-9A-Za-z(]",
);

const TEX_CACHE = new Map<string, string | null>();
const MAX_TEX_CACHE = 400;

function renderTex(tex: string, display: boolean): string | null {
  const cacheKey = (display ? "d:" : "i:") + tex;
  const cached = TEX_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  let html: string | null = null;
  try {
    html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: true,
      strict: "ignore",
      trust: false,
      output: "htmlAndMathml",
    });
  } catch {
    html = null;
  }
  if (TEX_CACHE.size >= MAX_TEX_CACHE) {
    const oldest = TEX_CACHE.keys().next().value;
    if (oldest !== undefined) TEX_CACHE.delete(oldest);
  }
  TEX_CACHE.set(cacheKey, html);
  return html;
}

function mathNode(tex: string, display: boolean, fallback: string, key: string) {
  const className = `oiu-math ${display ? "oiu-math--block" : "oiu-math--inline"}`;
  const html = renderTex(tex, display);
  if (html === null) {
    return (
      <span key={key} className={`${className} oiu-math--raw`}>
        {fallback}
      </span>
    );
  }
  return <span key={key} className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Finds the closing parenthesis matching the one at `start`, or -1. */
function matchingParen(input: string, start: number): number {
  let depth = 0;
  for (let i = start; i < input.length; i++) {
    if (input[i] === "(") depth += 1;
    else if (input[i] === ")") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Converts a run of plain Unicode math (`∫₀^b x²dx = b³/3`) to LaTeX. */
export function unicodeMathToTex(input: string): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    const char = input[i]!;

    if (char === "√") {
      let j = i + 1;
      while (j < input.length && input[j] === " ") j += 1;
      if (input[j] === "(") {
        const close = matchingParen(input, j);
        if (close !== -1) {
          out += `\\sqrt{${unicodeMathToTex(input.slice(j + 1, close))}}`;
          i = close + 1;
          continue;
        }
      }
      const token = /^[A-Za-z0-9]+/.exec(input.slice(j));
      if (token) {
        out += `\\sqrt{${unicodeMathToTex(token[0])}}`;
        i = j + token[0].length;
        continue;
      }
      out += "\\surd ";
      i += 1;
      continue;
    }

    if (SUPERSCRIPT[char]) {
      let j = i;
      let digits = "";
      while (j < input.length && SUPERSCRIPT[input[j]!]) {
        digits += SUPERSCRIPT[input[j]!];
        j += 1;
      }
      out += `^{${digits}}`;
      i = j;
      continue;
    }

    if (SUBSCRIPT[char]) {
      let j = i;
      let digits = "";
      while (j < input.length && SUBSCRIPT[input[j]!]) {
        digits += SUBSCRIPT[input[j]!];
        j += 1;
      }
      out += `_{${digits}}`;
      i = j;
      continue;
    }

    if (SYMBOLS[char]) {
      const command = SYMBOLS[char];
      out += command;
      i += 1;
      // Commands already end in a space; don't double it when the source has one.
      if (command.endsWith(" ")) {
        while (i < input.length && input[i] === " ") i += 1;
      }
      continue;
    }

    if (char === "^" || char === "_") {
      let j = i + 1;
      while (j < input.length && input[j] === " ") j += 1;
      if (input[j] === "{") {
        out += char;
        i = j;
        continue;
      }
      if (input[j] === "(") {
        const close = matchingParen(input, j);
        if (close !== -1) {
          out += `${char}{${unicodeMathToTex(input.slice(j + 1, close))}}`;
          i = close + 1;
          continue;
        }
      }
      const word = /^[A-Za-z0-9]+/.exec(input.slice(j));
      if (word) {
        // `b^2` groups the digit, `x^n` the single letter; keep digits together
        // for exponents like `10^23`, otherwise take one character.
        const digits = /^[0-9]+/.exec(word[0]);
        const token = digits && digits[0].length > 1 ? digits[0] : word[0].slice(0, 1);
        out += `${char}{${unicodeMathToTex(token)}}`;
        i = j + token.length;
        continue;
      }
      out += char;
      i += 1;
      continue;
    }

    out += char;
    i += 1;
  }
  return out;
}

function looksLikeInlineMath(content: string): boolean {
  const value = content.trim();
  if (!value) return false;
  // "$5-$10" is a price range, not math.
  if (/^\d[\d,.]*\s*[-–—]?$/.test(value)) return false;
  // Require something math-y so two stray dollar signs around prose stay text.
  return /[A-Za-z\\^_=+*/<>]|[α-ωΑ-Ω]/.test(value);
}

type MathPart = string | { tex: string; raw: string };

/** Splits plain text into text and auto-detected Unicode formula runs. */
function splitUnicodeMath(text: string): MathPart[] {
  const parts: MathPart[] = [];
  MATH_RUN_RE.lastIndex = 0;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = MATH_RUN_RE.exec(text)) !== null) {
    const run = match[0];
    if (!run) continue;
    if (match.index > last) parts.push(text.slice(last, match.index));

    const withoutLeading = run.replace(/^\s+/, "");
    const leading = run.slice(0, run.length - withoutLeading.length);
    const trailingPunctMatch = /[.,;:?]+$/.exec(withoutLeading);
    const trailingPunct = trailingPunctMatch ? trailingPunctMatch[0] : "";
    const beforePunct = trailingPunct ? withoutLeading.slice(0, -trailingPunct.length) : withoutLeading;
    const core = beforePunct.replace(/\s+$/, "");
    const trailingSpace = beforePunct.slice(core.length);

    if (core.length >= 1 && core.length <= 140 && STRONG_MATH_RE.test(core)) {
      if (leading) parts.push(leading);
      parts.push({ tex: unicodeMathToTex(core), raw: core });
      if (trailingSpace) parts.push(trailingSpace);
      if (trailingPunct) parts.push(trailingPunct);
    } else {
      parts.push(run);
    }
    last = match.index + run.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function pushPlain(out: ReactNode[], text: string, keyBase: string) {
  if (!text) return;
  const parts = splitUnicodeMath(text);
  parts.forEach((part, index) => {
    if (typeof part === "string") out.push(part);
    else out.push(mathNode(part.tex, false, part.raw, `${keyBase}-u${index}`));
  });
}

/** Math-aware inline markdown renderer (also the hook called by iui's inline()). */
export function renderMathInline(text: string, key = "i"): ReactNode {
  const source = typeof text === "string" ? text : String(text ?? "");
  const out: ReactNode[] = [];
  let rest = source;
  let n = 0;
  while (rest) {
    const match = INLINE_RE.exec(rest);
    if (!match) {
      pushPlain(out, rest, `${key}-p${n}`);
      break;
    }
    if (match.index > 0) pushPlain(out, rest.slice(0, match.index), `${key}-p${n}`);
    const token = match[0];
    const nodeKey = `${key}-${n++}`;

    if (match[1]) {
      out.push(
        <code key={nodeKey} className="oiu-inline-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (match[2] || match[3]) {
      const tex = token.slice(2, -2).trim();
      out.push(tex ? mathNode(tex, true, token, nodeKey) : token);
    } else if (match[4]) {
      const tex = token.slice(2, -2).trim();
      out.push(tex ? mathNode(tex, false, token, nodeKey) : token);
    } else if (match[5]) {
      const content = token.slice(1, -1);
      out.push(looksLikeInlineMath(content) ? mathNode(content.trim(), false, token, nodeKey) : token);
    } else if (match[6]) {
      out.push(
        <strong key={nodeKey} className="oiu-inline-strong">
          {renderMathInline(token.slice(2, -2), nodeKey)}
        </strong>,
      );
    } else if (match[7]) {
      out.push(<s key={nodeKey}>{renderMathInline(token.slice(2, -2), nodeKey)}</s>);
    } else if (match[8]) {
      out.push(<em key={nodeKey}>{renderMathInline(token.slice(1, -1), nodeKey)}</em>);
    } else {
      const close = token.indexOf("](");
      const label = token.slice(1, close);
      const href = webUrl(token.slice(close + 2, -1));
      if (href) {
        out.push(
          <a key={nodeKey} className="oiu-inline-link" href={href} target="_blank" rel="noopener noreferrer">
            {renderMathInline(label, nodeKey)}
          </a>,
        );
      } else {
        out.push(<Fragment key={nodeKey}>{renderMathInline(label, nodeKey)}</Fragment>);
      }
    }
    rest = rest.slice(match.index + token.length);
  }
  return out.length === 1 ? out[0] : out;
}

declare global {
  // Set by this module; read by the patched iui inline() renderer.
  var __openuiMathInline: ((text: string, key?: string) => ReactNode) | undefined;
}

if (typeof globalThis !== "undefined") {
  globalThis.__openuiMathInline = renderMathInline;
}
