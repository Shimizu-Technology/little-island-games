/**
 * Where Number Canopy's "Show me" shows its sum, and how the lesson frames its forest round it (issue #408). Pure:
 * the picture's size and the text size go in; the sum's box, the lesson's camera and the tap cue's size come out, so
 * ShowMe.tsx and the tests use the same rule.
 *
 * One rule for every shape of picture. The sum stands in the sky at the top right, sized for its words at the text
 * size it is drawn at (at most `LESSON_SUM.maxScale`). Like the board's HUD, it keeps a band of sky above the forest:
 * the lesson's camera starts the playfield under it (the stage's `clearTop`, which three/view.ts limits in a wide
 * picture). A new question's rings come in from the right and sweep left past the glider, so wherever they would
 * still reach under the sum (an upright picture, where the sum spans most of the width), the lesson lowers its rings
 * and its glider together, inside the lesson only, until the highest of them stands clear below the sum. The forest's
 * leaves and clouds stay where the game draws them, and the rings keep their spacing.
 *
 * Every place is measured with the projection the tap cue uses (three/view.ts `projectFlightPoint`) on the view the
 * stage frames with these settings. Text widths come from play/layout.ts's `textWidth`, which is never narrower than
 * what is drawn.
 */
import { equation } from '../../scrolling/content';
import { DRIFT, GAP, RING_RADIUS, RING_Y } from '../flight/canopy';
import { RIDER_BOX } from '../three/tavi';
import { WORLD_H, flightView, projectFlightPoint } from '../three/view';
import { KEEP, textWidth, type Box } from './layout';
import { CanopyLessonRound, canopyLesson } from './lesson';

/** The sum's look (ShowMe.tsx): type size, the most it grows with the system's text size, padding, border, and its inset from the picture's corner (pt). */
export const LESSON_SUM = { size: 22, maxScale: 1.3, padX: 14, padY: 4, border: 2, inset: 8 } as const;
/** A line's height over its size for the system font (San Francisco draws 1.19). */
const LINE = 1.2;
/** A ring as drawn, from its centre (H): rim, glow, grow and pop included (three/tavi.ts measures it the same way). */
export const RING_REACH_H = 1.5 * RING_RADIUS;
/** The farthest ahead of the glider a ring ever stands (H): a new question's rings, as the glider starts to drift to them. */
const RINGS_AHEAD = DRIFT + GAP;
/** The highest anything reaches (H): the top ring's glow, or the glider waiting at the top ring. */
const TOP_REACH = Math.max(RING_Y[0] + RING_REACH_H, RING_Y[0] + RIDER_BOX.above / WORLD_H);
/** The most the lesson lowers its rings and glider (H): the bottom ring's rim stays above the leaf tops. */
export const MAX_DROP = 0.12;
/** The tap cue (ShowMe.tsx): its size where the ring is drawn large enough, and the most it grows as it fades. */
export const TAP_SIZE = 56;
export const TAP_GROW = 1.4;

export type LessonSumLayout = {
  /** The sum's box in the picture (pt), at the text size it is drawn at. */
  readonly sum: Box;
  /** The stage's clear band at the top (share of the picture's height). */
  readonly clearTop: number;
  /** How far the lesson lowers its rings and glider (H). */
  readonly drop: number;
  /** The tap cue's size (pt): at its largest it is no bigger than the ring it lands on, glow included. */
  readonly tap: number;
};

let sums: readonly string[] | null = null;
/** The sums Number Canopy's lesson shows, in order, found by playing it once. */
export function lessonSums(): readonly string[] {
  if (sums) return sums;
  const round = new CanopyLessonRound(canopyLesson()), seen: string[] = [];
  for (; !round.done; round.seek(round.tick + 1)) {
    const s = equation(round.view().question);
    if (seen[seen.length - 1] !== s) seen.push(s);
  }
  return (sums = seen);
}

/** The sum's text size at the system's text size `fontScale`, as React Native draws it under `LESSON_SUM.maxScale`. */
export const lessonSumScale = (fontScale: number) => Math.min(Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1, LESSON_SUM.maxScale);

/** The sum's box at the top right of a picture `width` wide, big enough for the widest of `texts`. */
export function lessonSumBox(texts: readonly string[], width: number, fontScale: number): Box {
  const S = LESSON_SUM, size = S.size * lessonSumScale(fontScale);
  const w = Math.max(...texts.map((t) => textWidth(t, size))) + 2 * (S.padX + S.border);
  const h = size * LINE + 2 * (S.padY + S.border);
  return { x0: width - S.inset - w, y0: S.inset, x1: width - S.inset, y1: S.inset + h };
}

const pt = { screenX: 0, screenY: 0 };
/** The sum's place and the lesson's framing for a picture of this size, at this text size. */
export function lessonSumLayout(picture: { width: number; height: number }, fontScale: number, texts: readonly string[] = lessonSums()): LessonSumLayout {
  const w = Math.max(1, picture.width), h = Math.max(1, picture.height);
  const sum = lessonSumBox(texts, w, fontScale);
  const clearTop = Math.min(0.5, (sum.y1 + KEEP) / h);
  const view = flightView(w, h, undefined, clearTop);
  const tap = Math.min(TAP_SIZE, (2 * RING_REACH_H * h * view.playfieldFillY) / TAP_GROW);
  // The rings, the glider and the tap cue all stay left of the rings' farthest reach ahead.
  projectFlightPoint(view, 0, RINGS_AHEAD + RING_REACH_H, 0, pt);
  if (pt.screenX * w + KEEP <= sum.x0) return { sum, clearTop, drop: 0, tap };
  // Otherwise they pass under the sum: lowered just far enough that the highest stands clear below it.
  projectFlightPoint(view, 0, 0, TOP_REACH, pt);
  const short = (sum.y1 + KEEP) / h - pt.screenY;
  const drop = Math.min(MAX_DROP, Math.max(0, short / view.playfieldFillY));
  return { sum, clearTop, drop, tap };
}
