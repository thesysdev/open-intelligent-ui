// Repairs common mistakes in model-written OpenUI Lang before it is rendered.
//
// The model sometimes calls array functions with loose arguments
// (`@Min($qi, 4)` instead of `@Min([$qi, 4])`), references a $state variable
// without its prefix (`tiles[i]` instead of `$tiles[i]`), or asks for a column
// of rows as `rows[$field]`. They fail silently at runtime (the call returns 0
// or null), which makes a generated quiz, game or chart look broken. The
// rewrites below are conservative and idempotent, and they never touch string
// literals or comments.

/** True at every character that is code (outside string literals and comments). */
function codeMask(src: string): boolean[] {
  const mask = new Array<boolean>(src.length).fill(true);
  let quote = "";
  let escaped = false;
  for (let i = 0; i < src.length; i++) {
    const char = src[i]!;
    if (quote) {
      mask[i] = false;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      mask[i] = false;
      continue;
    }
    if (char === "#" || (char === "/" && src[i + 1] === "/")) {
      // Comment to end of line, as the parser treats it.
      const newline = src.indexOf("\n", i);
      const end = newline === -1 ? src.length : newline;
      for (let j = i; j < end; j++) mask[j] = false;
      i = end - 1;
    }
  }
  return mask;
}

interface CallSpan {
  /** Index of the opening parenthesis. */
  open: number;
  /** Index of the matching closing parenthesis. */
  close: number;
  args: string[];
  /** Absolute index where each argument's raw text starts (mirrors `args`). */
  argStarts: number[];
}

/** Finds a call's argument span starting at its opening parenthesis. */
function callSpan(src: string, mask: boolean[], open: number): CallSpan | null {
  let depth = 0;
  const args: string[] = [];
  const argStarts: number[] = [];
  let argStart = open + 1;
  for (let i = open; i < src.length; i++) {
    if (!mask[i]) continue;
    const char = src[i];
    if (char === "(" || char === "[" || char === "{") {
      depth += 1;
    } else if (char === ")" || char === "]" || char === "}") {
      depth -= 1;
      if (depth === 0) {
        if (char !== ")") return null;
        args.push(src.slice(argStart, i));
        argStarts.push(argStart);
        return { open, close: i, args, argStarts };
      }
    } else if (char === "," && depth === 1) {
      args.push(src.slice(argStart, i));
      argStarts.push(argStart);
      argStart = i + 1;
    }
  }
  return null;
}

/**
 * Array functions called with several loose arguments — `@Min(a, b)` — become
 * one array argument: `@Min([a, b])`. A single argument (an array variable or
 * literal) is left alone.
 */
function repairArrayCalls(src: string, mask: boolean[]): string {
  const callRe = /@(Min|Max)\(/g;
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = callRe.exec(src)) !== null) {
    if (!mask[match.index]) continue;
    const open = match.index + match[0].length - 1;
    const call = callSpan(src, mask, open);
    if (!call) continue;
    const args = call.args.map((arg) => repairArrayCalls(arg, codeMask(arg)));
    const inner = args.length >= 2 ? `[${args.map((arg) => arg.trim()).join(", ")}]` : args.join(",");
    out += src.slice(last, open + 1) + inner;
    last = call.close;
    callRe.lastIndex = call.close + 1;
  }
  return out + src.slice(last);
}

function declaredNames(src: string, prefix: string): Set<string> {
  const names = new Set<string>();
  const re = new RegExp(`^[ \\t]*${prefix}([A-Za-z_][A-Za-z0-9_]*)[ \\t]*=`, "gm");
  let match: RegExpExecArray | null;
  while ((match = re.exec(src)) !== null) names.add(match[1]!);
  return names;
}

/** Loop variable names passed as the second argument of @Each. */
function loopVariables(src: string, mask: boolean[]): Set<string> {
  const names = new Set<string>();
  const eachRe = /@Each\(/g;
  let match: RegExpExecArray | null;
  while ((match = eachRe.exec(src)) !== null) {
    if (!mask[match.index]) continue;
    const call = callSpan(src, mask, match.index + 4);
    if (!call) continue;
    const name = /^\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*$/.exec(call.args[1] ?? "");
    if (name) names.add(name[1]!);
    eachRe.lastIndex = call.close;
  }
  return names;
}

function isIdentChar(char: string | undefined): boolean {
  return !!char && /[A-Za-z0-9_$]/.test(char);
}

/**
 * A bare reference to a name that exists only as a $state variable — the model
 * wrote `tiles[i]` for `$tiles[i]` — gets the prefix. Names declared as plain
 * statements, loop variables, property names and object keys are left alone.
 */
function repairStateRefs(src: string, mask: boolean[]): string {
  const states = declaredNames(src, "\\$");
  const plain = declaredNames(src, "");
  const loops = loopVariables(src, mask);
  const candidates = new Set([...states].filter((name) => !plain.has(name) && !loops.has(name)));
  if (candidates.size === 0) return src;

  let out = "";
  let i = 0;
  while (i < src.length) {
    const char = src[i]!;
    if (!mask[i] || !/[A-Za-z_]/.test(char) || isIdentChar(src[i - 1]) || src[i - 1] === "." || src[i - 1] === "@") {
      out += char;
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end < src.length && /[A-Za-z0-9_]/.test(src[end]!)) end += 1;
    const word = src.slice(i, end);
    if (candidates.has(word) && !isObjectKey(src, mask, i, end)) {
      out += `$${word}`;
    } else {
      out += word;
    }
    i = end;
  }
  return out;
}

/** `{name: ...}` / `, name: ...` inside an object literal, not `cond ? name : other`. */
function isObjectKey(src: string, mask: boolean[], start: number, end: number): boolean {
  let next = end;
  while (next < src.length && /\s/.test(src[next]!)) next += 1;
  if (src[next] !== ":") return false;
  let prev = start - 1;
  while (prev >= 0 && /\s/.test(src[prev]!)) prev -= 1;
  // The parser only masks code; a property key follows `{` or `,`.
  return prev >= 0 && (src[prev] === "{" || (src[prev] === "," && mask[prev]));
}

/** Repairs model-written OpenUI Lang before rendering. Safe to run twice. */
export function repairProgram(program: string): string {
  if (!program) return program;
  let out = program;
  out = repairCardSpacing(out, codeMask(out));
  out = repairSegmentedControl(out, codeMask(out));
  out = repairColorProps(out, codeMask(out));
  out = repairColumnAggregates(out, codeMask(out));
  out = repairArrayCalls(out, codeMask(out));
  out = repairCjkPlural(out, codeMask(out));
  out = repairMathStrings(out, codeMask(out));
  return repairStateRefs(out, codeMask(out));
}

/**
 * `Card(children, 2)` — Col and Row take gap as their second argument, but
 * Card's positional order is `(children, variant?, gap?, padding?)`. The
 * number lands on the `variant` enum and the parser reports
 * `field "/variant" expects one of ["outline", "soft"] but got 2` (the debug
 * panel lists one per Card, e.g. mapCard/howCard). Insert an explicit null
 * variant so the number reaches `gap`; a second trailing number then reaches
 * `padding`. Only a numeric literal in the variant slot is rewritten, so
 * `Card(children, "soft")` and already-correct calls are left alone.
 */
function repairCardSpacing(src: string, mask: boolean[]): string {
  const callRe = /\bCard\(/g;
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = callRe.exec(src)) !== null) {
    if (!mask[match.index]) continue;
    const open = match.index + match[0].length - 1;
    const call = callSpan(src, mask, open);
    if (!call || call.args.length < 2) continue;
    const variant = call.args[1]!.trim();
    if (!/^-?\d+(?:\.\d+)?$/.test(variant)) continue;
    const args = [call.args[0]!.trim(), "null", ...call.args.slice(1).map((arg) => arg.trim())];
    out += src.slice(last, open + 1) + args.join(", ");
    last = call.close;
    callRe.lastIndex = call.close + 1;
  }
  return out + src.slice(last);
}

/**
 * `@Plural($n, "行")` — the built-in Plural forms the plural as `word + "s"`,
 * so a Chinese measure word renders "9 行s". CJK nouns and measure words do
 * not inflect; when the singular word is a CJK literal and no explicit plural
 * was supplied, pass the same literal as the plural form.
 */
function repairCjkPlural(src: string, mask: boolean[]): string {
  const callRe = /@Plural\(/g;
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = callRe.exec(src)) !== null) {
    if (!mask[match.index]) continue;
    const open = match.index + match[0].length - 1;
    const call = callSpan(src, mask, open);
    if (!call || call.args.length !== 2) continue;
    const word = call.args[1]!.trim();
    const literal = /^(["'])([\s\S]*)\1$/.exec(word);
    if (!literal || !cjk.test(literal[2]!)) continue;
    const args = [call.args[0]!.trim(), word, word];
    out += src.slice(last, open + 1) + args.join(", ");
    last = call.close;
    callRe.lastIndex = call.close + 1;
  }
  return out + src.slice(last);
}

/**
 * `Math("\frac{b^3}{3}")` — OpenUI Lang double-quoted strings are JSON, so a
 * lone backslash starts an escape (`\f` is a form feed, `\n` a newline) and the
 * LaTeX reaches KaTeX mangled; single-quoted strings drop it too. Inside a
 * Math(...) string literal every backslash that is not already doubled is a
 * LaTeX command, so double it. Already-correct `\\frac` is left alone.
 */
function escapeTexLiteral(literal: string): string | null {
  const quote = literal[0];
  if ((quote !== '"' && quote !== "'") || literal.length < 2 || literal[literal.length - 1] !== quote) {
    return null;
  }
  const inner = literal.slice(1, -1);
  let out = "";
  for (let i = 0; i < inner.length; i++) {
    const char = inner[i]!;
    if (char === quote) return null;
    if (char !== "\\") {
      out += char;
      continue;
    }
    const next = inner[i + 1];
    if (next === undefined) {
      out += "\\\\";
      continue;
    }
    if (next === "\\") {
      out += "\\\\";
      i += 1;
      continue;
    }
    if (next === quote) {
      out += `\\${quote}`;
      i += 1;
      continue;
    }
    out += `\\\\${next}`;
    i += 1;
  }
  return `${quote}${out}${quote}`;
}

function repairMathStrings(src: string, mask: boolean[]): string {
  const callRe = /\bMath\(/g;
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = callRe.exec(src)) !== null) {
    if (!mask[match.index]) continue;
    if (isIdentChar(src[match.index - 1]) || src[match.index - 1] === ".") continue;
    const open = match.index + match[0].length - 1;
    const call = callSpan(src, mask, open);
    if (!call || call.args.length === 0) continue;
    const rawArg = call.args[0]!;
    const trimmed = rawArg.trim();
    const repaired = escapeTexLiteral(trimmed);
    if (!repaired || repaired === trimmed) continue;
    const offset = rawArg.indexOf(trimmed);
    const leading = rawArg.slice(0, offset);
    const trailing = rawArg.slice(offset + trimmed.length);
    const argStart = open + 1;
    const argEnd = argStart + rawArg.length;
    out += src.slice(last, argStart) + leading + repaired + trailing;
    last = argEnd;
    callRe.lastIndex = call.close + 1;
  }
  return out + src.slice(last);
}

/**
 * `@Sum(rows[$field])` — the model indexing a list of objects by a field name,
 * which yields undefined — becomes an @Each that reads the field from each row:
 * `@Sum(@Each(rows, "__row", __row[$field]))`. Only plain-statement lists
 * (e.g. `display = @Each(...)`) indexed by a declared name are rewritten.
 */
function repairColumnAggregates(src: string, mask: boolean[]): string {
  const plain = declaredNames(src, "");
  const callRe = /@(Sum|Avg|Min|Max)\(/g;
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = callRe.exec(src)) !== null) {
    if (!mask[match.index]) continue;
    const open = match.index + match[0].length - 1;
    const call = callSpan(src, mask, open);
    if (!call || call.args.length !== 1) continue;
    const column = /^([A-Za-z_][A-Za-z0-9_]*)\[(\$?[A-Za-z_][A-Za-z0-9_]*)\]$/.exec(call.args[0]!.trim());
    if (!column) continue;
    const rows = column[1]!;
    const key = column[2]!;
    if (!plain.has(rows) || (!key.startsWith("$") && !plain.has(key))) continue;
    out += src.slice(last, open + 1) + `@Each(${rows}, "__row", __row[${key}])`;
    last = call.close;
    callRe.lastIndex = call.close + 1;
  }
  return out + src.slice(last);
}

/**
 * `SegmentedControl($value, options, null, true)` — an optional argument
 * written as an explicit null shifts the `block` flag one slot too far, where
 * it is dropped as an excess argument. Drop the null so the flag lands on
 * `block`.
 */
function repairSegmentedControl(src: string, mask: boolean[]): string {
  const callRe = /SegmentedControl\(/g;
  let out = "";
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = callRe.exec(src)) !== null) {
    if (!mask[match.index]) continue;
    const open = match.index + match[0].length - 1;
    const call = callSpan(src, mask, open);
    if (!call || call.args.length < 4) continue;
    const third = call.args[2]?.trim();
    const fourth = call.args[3]?.trim();
    if (third !== "null" || (fourth !== "true" && fourth !== "false")) continue;
    const args = [call.args[0]!.trim(), call.args[1]!.trim(), fourth, ...call.args.slice(4).map((arg) => arg.trim())];
    out += src.slice(last, open + 1) + args.join(", ");
    last = call.close;
    callRe.lastIndex = call.close + 1;
  }
  return out + src.slice(last);
}

/**
 * Positional index of the `color?: Color` prop in each component that types
 * it as a free string (the shared `Color` token/CSS-color schema). Badge and
 * Button type `color` as a string enum, where a number reports a different
 * message (`expects one of [...]`), so they are intentionally absent.
 */
const COLOR_SLOT: Record<string, number> = {
  Caption: 1, // Caption(text, color?)
  Icon: 2, // Icon(name, size?, color?)
  Title: 2, // Title(text, size?, color?)
  Text: 2, // Text(text, size?, color?, weight?, …)
};

const NUMERIC_LITERAL = /^-?\d+(?:\.\d+)?$/;

/**
 * `Title("Total", "lg", 2)` — the model sometimes puts a number in a color
 * slot (a palette index, or a size/weight value shifted one position). Color
 * is a named token or a CSS string, so the parser reports
 * `field "/color" expects string but got number` and drops the prop. Replace
 * just that literal with `null`, the explicit "skip this optional slot"
 * value, which keeps later positional arguments (such as Text's weight) in
 * place. Valid string colors, variables and numbers in other slots are left
 * alone. Edits are collected against the original source and applied
 * back-to-front, so nested calls are visited as well.
 */
function repairColorProps(src: string, mask: boolean[]): string {
  const callRe = /\b(Caption|Icon|Title|Text)\(/g;
  const edits: { start: number; end: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = callRe.exec(src)) !== null) {
    const nameStart = match.index;
    if (!mask[nameStart]) continue;
    // Skip a `.Text(` method call or a longer identifier such as RichText(.
    if (isIdentChar(src[nameStart - 1]) || src[nameStart - 1] === ".") continue;
    const name = match[1]!;
    const open = nameStart + match[0].length - 1;
    const call = callSpan(src, mask, open);
    if (!call) continue;
    const slot = COLOR_SLOT[name]!;
    const raw = call.args[slot];
    const argStart = call.argStarts[slot];
    if (raw === undefined || argStart === undefined) continue;
    const trimmed = raw.trim();
    if (!NUMERIC_LITERAL.test(trimmed)) continue;
    const leading = /^\s*/.exec(raw)![0].length;
    const start = argStart + leading;
    edits.push({ start, end: start + trimmed.length });
  }
  if (edits.length === 0) return src;
  let out = src;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, edit.start) + "null" + out.slice(edit.end);
  }
  return out;
}
