"use client";

import { useState } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
import clsx from "clsx";
import { css } from "@openuidev/react-components";
import { z } from "zod";
import { defineComponent } from "@openuidev/react-lang";

/**
 * Fixed Flashcard — the library version has a bug where the front face
 * shows mirrored text after flipping because `backface-visibility: hidden`
 * doesn't work reliably with the grid layout in all browsers.
 * This version adds a `flipped` class to the root and uses CSS to hide
 * the correct face explicitly.
 *
 * Follows the library's pattern: uses `slot` schema for front/back and
 * `renderSlot` to convert to React nodes via the provided `renderNode`.
 */
const FACE_BORDER = "--_openui-flashcard-face-border";
const FLIP = "--_openui-flashcard-flip";

const names = {
  root: "openui-flashcard",
  inner: "openui-flashcard-inner",
  face: "openui-flashcard-face",
  side: {
    front: "openui-flashcard-face--side-front",
    back: "openui-flashcard-face--side-back",
  },
  word: "openui-flashcard-word",
  hint: "openui-flashcard-hint",
}

/**
 * Minimal inline markdown: **bold**, *italic*, `code`, [text](url).
 */
function inline(text: string, key = "i"): React.ReactNode {
  const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*|__[^_\n]+?__)|(~~[^~\n]+?~~)|(\*[^*\s][^*\n]*?\*|_[^_\s][^_\n]*?_)|(\[[^\]\n]+\]\([^)\s]+\))/;
  const out: React.ReactNode[] = [];
  let rest = text;
  let n = 0;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) {
      out.push(rest);
      break;
    }
    if (m.index) out.push(rest.slice(0, m.index));
    const token = m[0];
    const k = `${key}-${n++}`;
    if (m[1]) out.push(jsx("code", { className: "openui-markdown-code", children: token.slice(1, -1) }, k));
    else if (m[2]) out.push(jsx("strong", { children: inline(token.slice(2, -2), k) }, k));
    else if (m[3]) out.push(jsx("s", { children: inline(token.slice(2, -2), k) }, k));
    else if (m[4]) out.push(jsx("em", { children: inline(token.slice(1, -1), k) }, k));
    else {
      const close = token.indexOf("](");
      const label = token.slice(1, close);
      const href = token.slice(close + 2, -1);
      const safe = /^https?:\/\//.test(href) ? href : null;
      out.push(
        safe
          ? jsx("a", { className: "openui-link", href: safe, target: "_blank", rel: "noopener noreferrer", children: inline(label, k) }, k)
          : jsx("span", { children: inline(label, k) }, k),
      );
    }
    rest = rest.slice(m.index + token.length);
  }
  return out.length === 1 ? out[0] : out;
}

/**
 * Slot type: string | Node[] (matches library's `slot = z.union([z.string(), z.array(z.any())])`)
 */
const node = z.any();
const children = z.array(node);
const slot = z.union([z.string(), children]);

const FlashcardSchema = z.object({
  front: slot,
  back: slot,
  hint: z.string().optional(),
});

/**
 * Render a slot value to React nodes using the provided renderNode function.
 * Mirrors the library's `renderSlot`.
 */
function renderSlot(value: unknown, renderNode: (value: unknown) => React.ReactNode): React.ReactNode {
  if (typeof value === "string" || typeof value === "number") {
    return inline(String(value));
  }
  return renderNode(Array.isArray(value) ? value.flat() : value);
}

const styles = {
  root: css`
    font-variation-settings: normal;
    display: block;
    width: 100%;
    min-height: 168px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--openui-ink, #111);
    font: inherit;
    text-align: center;
    cursor: pointer;
    perspective: 900px;
    &:hover {
      ${FACE_BORDER}: var(--openui-border-strong, rgba(0,0,0,0.32));
    }
    &[aria-pressed="true"] {
      ${FLIP}: rotateY(180deg);
    }
    &:focus-visible {
      outline: 2px solid var(--openui-focus, #0066ff);
      outline-offset: 3px;
      border-radius: var(--openui-radius-xl, 16px);
    }
  `,
  inner: css`
    position: relative;
    display: grid;
    width: 100%;
    height: 100%;
    min-height: inherit;
    transform: var(${FLIP}, none);
    transition: transform 0.45s cubic-bezier(0.3, 0.7, 0.3, 1);
    transform-style: preserve-3d;
    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  `,
  face: css`
    box-sizing: border-box;
    grid-area: 1 / 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 20px 18px 30px;
    border: 1px solid var(${FACE_BORDER}, var(--openui-border, rgba(0,0,0,0.12)));
    border-radius: var(--openui-radius-xl, 16px);
    background: var(--_openui-flashcard-face-background, var(--openui-canvas, #fff));
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
  `,
  back: css`
    --_openui-flashcard-face-background: var(--openui-surface, #f4f4f4);
    --_openui-flashcard-word-size: 16px;
    --_openui-flashcard-word-weight: 560;
    --_openui-flashcard-word-spacing: 0;
    transform: rotateY(180deg);
  `,
  word: css`
    font-size: var(--_openui-flashcard-word-size, 21px);
    line-height: 1.3;
    font-weight: var(--_openui-flashcard-word-weight, 640);
    letter-spacing: var(--_openui-flashcard-word-spacing, -0.4px);
  `,
  hint: css`
    position: absolute;
    bottom: 10px;
    color: var(--openui-faint, #999);
    font-size: 11px;
  `,
  flippedFront: css`
    .flipped & {
      display: none;
    }
  `,
  flippedBack: css`
    :not(.flipped) & {
      display: none;
    }
  `,
};

const face = (value: React.ReactNode) =>
  typeof value === "string"
    ? jsx("span", { className: clsx(styles.word, names.word), children: inline(value) })
    : value;

function FlashcardComponent({ props, renderNode }: { props: z.infer<typeof FlashcardSchema>; renderNode: (value: unknown) => React.ReactNode }) {
  const [flipped, setFlipped] = useState(false);

  const front = renderSlot(props.front, renderNode);
  const back = renderSlot(props.back, renderNode);
  const hint = props.hint;

  return jsx(
    "button",
    {
      type: "button",
      className: clsx(styles.root, names.root, flipped && "flipped"),
      "aria-pressed": flipped,
      onClick: () => setFlipped(!flipped),
      children: jsxs("span", {
        className: clsx(styles.inner, names.inner),
        children: [
          jsxs("span", {
            className: clsx(styles.face, names.face, names.side.front, styles.flippedFront),
            "aria-hidden": flipped,
            children: [
              face(front),
              jsx("span", { className: clsx(styles.hint, names.hint), children: hint || "Tap to flip" }),
            ],
          }),
          jsx("span", {
            className: clsx(styles.face, names.face, styles.back, names.side.back, styles.flippedBack),
            "aria-hidden": !flipped,
            children: face(back),
          }),
        ],
      }),
    },
  );
}

export const Flashcard = defineComponent({
  name: "Flashcard",
  props: FlashcardSchema,
  description: "A card that flips between front and back when tapped.",
  component: FlashcardComponent,
});