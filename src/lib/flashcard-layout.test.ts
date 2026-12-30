import { describe, expect, it } from "vitest";
import { DEFAULT_FLASHCARD_WIDTH, fitScale, sharedCardWidth } from "./flashcard-layout";

describe("sharedCardWidth", () => {
  it("keeps the model's width when every formula already fits", () => {
    expect(sharedCardWidth(260, [190, 230, 250], 768)).toBe(260);
  });

  it("widens the whole row to the widest card's natural width", () => {
    // The longest formula needs 508px; every card takes that width so the row
    // stays uniform and no formula is clipped.
    expect(sharedCardWidth(260, [326, 260, 508, 260], 768)).toBe(508);
  });

  it("caps at 85% of the track so cards never overlap or hide the next one", () => {
    expect(sharedCardWidth(260, [508, 900], 768)).toBe(Math.floor(768 * 0.85));
    expect(sharedCardWidth(260, [300], 358)).toBe(300);
    expect(sharedCardWidth(260, [900], 358)).toBe(Math.floor(358 * 0.85));
  });

  it("never exceeds the track even when the model's width is larger than the cap", () => {
    expect(sharedCardWidth(600, [600], 358)).toBe(Math.floor(358 * 0.85));
  });

  it("falls back to the default width when the model gave none", () => {
    expect(sharedCardWidth(Number.NaN, [100], 768)).toBe(DEFAULT_FLASHCARD_WIDTH);
  });

  it("returns 0 for a hidden or degenerate track", () => {
    expect(sharedCardWidth(260, [300], 0)).toBe(0);
    expect(sharedCardWidth(260, [300], -1)).toBe(0);
    expect(sharedCardWidth(260, [300], Number.NaN)).toBe(0);
  });

  it("ignores non-finite measurements", () => {
    expect(sharedCardWidth(260, [Number.NaN, Number.POSITIVE_INFINITY, 300], 768)).toBe(300);
  });
});

describe("fitScale", () => {
  it("leaves formulas that fit at full size", () => {
    expect(fitScale(222, 222)).toBe(1);
    expect(fitScale(222, 200)).toBe(1);
    expect(fitScale(222, 222.4)).toBe(1);
  });

  it("scales a wider formula down proportionally", () => {
    expect(fitScale(222, 444)).toBeCloseTo(0.5);
    expect(fitScale(304 - 38, 469)).toBeCloseTo(266 / 469);
  });

  it("cannot scale when the container has no width", () => {
    expect(fitScale(0, 300)).toBe(1);
    expect(fitScale(Number.NaN, 300)).toBe(1);
  });

  it("ignores non-finite content widths", () => {
    expect(fitScale(222, Number.NaN)).toBe(1);
    expect(fitScale(222, Number.POSITIVE_INFINITY)).toBe(1);
  });
});
