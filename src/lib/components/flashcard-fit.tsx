"use client";

// Makes flashcards adapt to the formulas they show, without clipping or overlap:
//  - a flashcard-only carousel marks itself `.oiu-flashcard-adaptive` and shares
//    one card width, widened to the widest formula in the row (capped at 85% of
//    the track, the library's own item max-width);
//  - a display formula still wider than its card is scaled down (via font-size,
//    which KaTeX sizes are relative to) so the whole formula stays visible.
//
// The Flashcard and Math components are the library's, so like builtin-i18n
// this observes the rendered DOM and adjusts inline styles. It never edits the
// DOM tree, only the row's CSS variable and a math block's font-size.

import { useEffect } from "react";
import { DEFAULT_FLASHCARD_WIDTH, fitScale, sharedCardWidth } from "@/lib/flashcard-layout";

const TRACK = ".openui-intelligent-carousel-track";
const ITEM = "openui-intelligent-carousel-item";
const CARD = "openui-intelligent-flashcard";
const ADAPTIVE = "oiu-flashcard-adaptive";
const ROW_WIDTH_VAR = "--oiu-flashcard-row-width";
const MATH_BLOCK = ".openui-intelligent-math--block";

function fitMathBlock(block: HTMLElement) {
  // Measure at full size, then shrink only when the content is still wider.
  block.style.fontSize = "";
  const base = parseFloat(getComputedStyle(block).fontSize) || 16;
  const scale = fitScale(block.clientWidth, block.scrollWidth);
  const next = scale < 1 ? `${(base * scale).toFixed(2)}px` : "";
  if (block.style.fontSize !== next) block.style.fontSize = next;
}

function fitTrack(track: HTMLElement) {
  const items = Array.from(track.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.classList.contains(ITEM),
  );
  const allFlashcards =
    items.length > 0 && items.every((item) => item.firstElementChild?.classList.contains(CARD));
  if (!allFlashcards) {
    track.classList.remove(ADAPTIVE);
    track.style.removeProperty(ROW_WIDTH_VAR);
    return;
  }
  if (track.clientWidth <= 0) return;

  // Measure each card's natural width at full formula size: `auto` lets the
  // item size to its content (the library's max-width: 85% still caps it).
  const blocks = Array.from(track.querySelectorAll<HTMLElement>(MATH_BLOCK));
  for (const block of blocks) block.style.fontSize = "";
  track.classList.add(ADAPTIVE);
  track.style.setProperty(ROW_WIDTH_VAR, "auto");
  const naturalWidths = items.map((item) => Math.ceil(item.getBoundingClientRect().width));
  const baseWidth = parseFloat(items[0]!.style.width) || DEFAULT_FLASHCARD_WIDTH;
  const width = sharedCardWidth(baseWidth, naturalWidths, track.clientWidth);
  track.style.setProperty(ROW_WIDTH_VAR, `${width}px`);

  // Formulas that still do not fit the shared width (e.g. a narrow phone) shrink.
  for (const block of blocks) fitMathBlock(block);
}

function fitAll() {
  for (const track of document.querySelectorAll<HTMLElement>(TRACK)) fitTrack(track);
  // Formulas in cards outside an adapted carousel (grids, standalone cards).
  for (const block of document.querySelectorAll<HTMLElement>(`.${CARD} ${MATH_BLOCK}`)) {
    const track = block.closest<HTMLElement>(TRACK);
    if (!track || !track.classList.contains(ADAPTIVE)) fitMathBlock(block);
  }
}

/** Watches the page for flashcards and formulas and keeps them fitted. */
export function FlashcardFit() {
  useEffect(() => {
    let frame = 0;
    const resizeObserver = new ResizeObserver(schedule);
    const mutationObserver = new MutationObserver(schedule);

    const observeSizes = () => {
      for (const track of document.querySelectorAll<HTMLElement>(TRACK)) resizeObserver.observe(track);
      for (const card of document.querySelectorAll<HTMLElement>(`.${CARD}`)) resizeObserver.observe(card);
    };

    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!document.querySelector(`.${CARD}`)) return;
        fitAll();
        observeSizes();
      });
    }

    mutationObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    schedule();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, []);
  return null;
}
