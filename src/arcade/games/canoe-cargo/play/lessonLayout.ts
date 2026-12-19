/**
 * How tall the "Show me" picture is, and where its thumb and row sums go, so its words and "Hear how to play" show
 * without scrolling on a phone, above the start button the sheet pins at its bottom (on the smallest phones that
 * button's last few points are cut off). The picture keeps its tall 3:4 shape where the screen has room for it, and turns
 * into a wide one where it does not: a wide picture draws a bigger hold than a tall one squeezed to that height.
 *
 * The sheet and the frame round the picture are shared by every game (components/ui.tsx `Sheet`,
 * arcade/PlayTeaching.tsx and TeachStart.tsx), so their sizes are added up here from what they draw.
 */
import { FRAME_CELLS, SUM_BAND_PT, type HarborFraming, type Rect } from '../three/view';
import { wrapLines } from './layout';
import type { CargoLessonScript, LessonThumb } from './lesson';

/** The tallest the picture is, and the shortest it stays readable at (pt). */
export const LESSON_MAX_H = 440;
export const LESSON_MIN_H = 180;
/**
 * A tall picture is at least this many times its width, and a wide one's harbor at most this many. A taller wide one
 * would draw a bigger hold, but leave the pier beside it too narrow for the Islander and Poko to stand side by side.
 */
const TALL = 1.2, WIDE = 0.62;

/** The shared sheet and frame (pt): a screen this wide gets the centred sheet, and what stands round the picture. */
const SHEET = {
  wideFrom: 600, wideMax: 560, wideMargin: 24, gutter: 22 + 16,
  /** Over the sheet, its grabber and title row, and the paddings down to the picture. */
  above: 12, title: 67, paddings: 16 + 16,
  /** The gaps between the picture, the goal, the words and "Hear how to play", and a little room under that button. */
  gaps: 3 * 16, below: 8,
  /** Round the pinned start button: its line and padding on top, and the padding under it, at least this much on a phone and always this much on the centred sheet. */
  footer: { top: 1 + 12, phone: 14, wide: 18 },
  heading: { size: 23, line: 32 }, words: { size: 16, line: 25 },
  /** The sheet's rounded font is this much narrower than the heavy glyphs `wrapLines` measures with. */
  glyph: 0.8, button: { text: 20, padding: 28, min: 48, startScale: 2 },
} as const;

export type LessonScreen = {
  readonly width: number;
  readonly height: number;
  readonly insets: { readonly top: number; readonly bottom: number };
  /** The system's text size (1 is the usual size). */
  readonly fontScale: number;
  /** The goal over the words, and the words, as the sheet shows them under the picture. */
  readonly goal: string;
  readonly words: string;
};
export type LessonBox = {
  readonly width: number;
  readonly height: number;
  /** Room under the harbor for Number Voyage's row sums in a wide picture, whose dock is too narrow for them (pt). */
  readonly band: number;
};

/** The picture's size on this screen. */
export function lessonBox(s: LessonScreen, learning: boolean): LessonBox {
  const wide = s.width >= SHEET.wideFrom;
  const width = Math.max(1, (wide ? Math.min(SHEET.wideMax, s.width - 2 * SHEET.wideMargin) : s.width) - 2 * SHEET.gutter);
  const scale = Math.max(1, s.fontScale);
  const text = (words: string, t: { readonly size: number; readonly line: number }) => (words ? wrapLines(words, t.size * SHEET.glyph * scale, width) * t.line * scale : 0);
  const button = (by: number) => Math.max(SHEET.button.min, SHEET.button.text * by + SHEET.button.padding);
  // The start button's text stops growing at twice its size.
  const footer = SHEET.footer.top + button(Math.min(scale, SHEET.button.startScale)) + (wide ? SHEET.footer.wide + s.insets.bottom + SHEET.above : Math.max(s.insets.bottom, SHEET.footer.phone));
  const rest = SHEET.above + SHEET.title + SHEET.paddings + SHEET.gaps + SHEET.below + text(s.goal, SHEET.heading) + text(s.words, SHEET.words) + button(scale);
  const room = s.height - s.insets.top - rest - footer;
  const tall = Math.min(LESSON_MAX_H, (width * 4) / 3);
  if (tall >= width * TALL && room >= width * TALL) return { width, height: Math.floor(Math.min(tall, room)), band: 0 };
  const band = learning ? SUM_BAND_PT : 0;
  const height = Math.floor(Math.max(LESSON_MIN_H, Math.min(LESSON_MAX_H, width * WIDE + band, room)));
  return { width, height, band };
}

/** Where Number Voyage's row sums go in a wide picture: the band under the harbor, laid out as the board's own band under its hold. */
export function lessonSums(f: HarborFraming, band: number): HarborFraming {
  if (f.orientation === 'portrait') return f;
  const sumBand: Rect = { x: 8, y: f.height, width: f.width - 16, height: band };
  return { ...f, orientation: 'portrait', sumBand };
}
/** How far a flick carries the thumb down (pt). */
export const FLICK_PT = 36;
/** The thumb's touch-point ring reaches this far from its middle (pt, ShowMe.tsx). */
export const THUMB_PT = 26;

/** The columns a lesson's slides reach on either side of where the finger came down. */
export function lessonReach(lesson: CargoLessonScript): { readonly min: number; readonly max: number } {
  const slides = lesson.steps.flatMap(([, g]) => (g.type === 'slide' ? [g.columns] : []));
  return { min: Math.min(0, ...slides), max: Math.max(0, ...slides) };
}

/**
 * Where the thumb's touch point is drawn. In a tall picture it rests in the clear thumb room under the hold (and
 * under Number Voyage's sum band), under the bundle it steers. A wide picture has no room there, so the thumb works
 * in the clear room beside the hold, as a child's may anywhere on the screen, and slides as far as the bundle does
 * while there is room.
 */
export function lessonThumb(f: HarborFraming, t: LessonThumb, reach: { readonly min: number; readonly max: number }): { x: number; y: number } {
  if (f.orientation === 'portrait') {
    const restY = f.hold.y + f.hold.height + (f.sumBand ? f.sumBand.height : 0) + f.bottom * 0.45;
    return { x: Math.round(f.hold.x + (t.col + 0.5) * f.cell), y: Math.round(restY + t.down * FLICK_PT) };
  }
  const left = f.hold.x + f.hold.width + FRAME_CELLS * f.cell, width = f.width - left;
  const middle = (reach.min + reach.max) / 2, half = (reach.max - reach.min) / 2;
  const step = half > 0 ? Math.min(f.cell, Math.max(0, width / 2 - THUMB_PT * 0.75) / half) : f.cell;
  return { x: Math.round(left + width / 2 + (t.columns - middle) * step), y: Math.round(f.hold.y + f.hold.height / 2 + t.down * FLICK_PT) };
}
