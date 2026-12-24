/**
 * How big the score, Free Play's Finish and the board's own Pause are drawn, at every text size, so the view (view.ts)
 * can keep them clear of the launch band. Pure: a text cap goes in, boxes in points come out, and the HUD draws each
 * control in exactly its box with its text capped at the same size.
 *
 * Widths are estimated, never measured: every character counts as the widest heavy glyph (`ADVANCE` of the size, a
 * little more than the system font's widest digit at its heaviest weight), so an estimate is never narrower than what
 * is drawn. The score keeps room for four digits.
 */

/** The text sizes the HUD may take, largest first. */
export const TEXT_CAPS = [1.4, 1.3, 1.2, 1.1, 1] as const;
export type TextCap = (typeof TEXT_CAPS)[number];
/** The widest a heavy glyph is, as a share of its size. */
const ADVANCE = 0.72;
/** A line's height over its size. */
const LINE = 1.2;

/** The score pill (Hud.tsx styles), in points at text size 1. */
export const SCORE_STYLE = { size: 24, padX: 12, padY: 4, minWidth: 56, digits: 4 } as const;
/** Finish: the shared compact quiet button (its padding 13 by 9, its border 1 with 2 below, at least 44 pt tall). */
export const FINISH_STYLE = { size: 15, padX: 13, padY: 9, border: 3, minHeight: 44, words: 'Finish' } as const;
/** The board's own Pause, drawn only when the shared header is hidden: at least 44 pt, at every text size. */
export const PAUSE_SIZE = 48;

export type Box = { readonly width: number; readonly height: number };

/** The largest cap the child's text size reaches: a size under 1 still draws at most 1. */
export const capFor = (fontScale: number): TextCap => TEXT_CAPS.find(c => c <= Math.max(1, fontScale)) ?? 1;

export const scoreBox = (cap: number): Box => ({
  width: Math.max(SCORE_STYLE.minWidth, 2 * SCORE_STYLE.padX + SCORE_STYLE.digits * ADVANCE * SCORE_STYLE.size * cap),
  height: 2 * SCORE_STYLE.padY + LINE * SCORE_STYLE.size * cap,
});

export const finishBox = (cap: number): Box => ({
  width: 2 * FINISH_STYLE.padX + 2 + FINISH_STYLE.words.length * ADVANCE * FINISH_STYLE.size * cap,
  height: Math.max(FINISH_STYLE.minHeight, 2 * FINISH_STYLE.padY + FINISH_STYLE.border + LINE * FINISH_STYLE.size * cap),
});
