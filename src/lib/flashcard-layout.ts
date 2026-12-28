// Layout math for flashcards whose backs hold display formulas.
//
// The library's Flashcard/MinHeight and Carousel itemWidth do not know how
// wide a rendered formula is. These helpers decide the width every card in a
// flashcard carousel shares, and how much a formula that still does not fit
// must shrink. Pure so the vitest node environment can cover the edge cases.

/** Matches the library's `.openui-intelligent-carousel-item { max-width: 85% }`. */
export const FLASHCARD_ROW_CAP_RATIO = 0.85;

/** Carousel's default itemWidth when the model did not pass one. */
export const DEFAULT_FLASHCARD_WIDTH = 240;

/**
 * The width shared by every card in a flashcard carousel: the model's
 * itemWidth widened to the widest card (so formulas fit at full size), capped
 * at 85% of the track (so a card never covers its neighbours and the next card
 * always peeks). Returns 0 when the track has no measurable width.
 */
export function sharedCardWidth(
  baseWidth: number,
  naturalWidths: readonly number[],
  trackWidth: number,
): number {
  if (!Number.isFinite(trackWidth) || trackWidth <= 0) return 0;
  const cap = Math.floor(trackWidth * FLASHCARD_ROW_CAP_RATIO);
  if (cap <= 0) return 0;
  let widest = Number.isFinite(baseWidth) && baseWidth > 0 ? baseWidth : DEFAULT_FLASHCARD_WIDTH;
  for (const width of naturalWidths) {
    if (Number.isFinite(width) && width > widest) widest = width;
  }
  return Math.max(1, Math.min(cap, widest));
}

/**
 * Font-size factor that fits `natural` px of formula content into `available`
 * px. 1 when it already fits (a half-pixel tolerance avoids shrinking for a
 * rounding difference); never grows the formula.
 */
export function fitScale(available: number, natural: number): number {
  if (!Number.isFinite(available) || available <= 0) return 1;
  if (!Number.isFinite(natural) || natural <= available + 0.5) return 1;
  return available / natural;
}
