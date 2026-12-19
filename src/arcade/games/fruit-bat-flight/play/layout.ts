/**
 * Where the flight's words and buttons stand, at every text size and on every screen (spec: Controls and access;
 * #195 "Larger text"). Pure: the screen, the header's measured height and the forest's own view go in; text caps
 * and places come out, so the boards and the tests use the same rules.
 *
 * - The HUD's text grows with the child's text size only as far as the HUD still leaves the flight clear: in
 *   portrait its rows end above the highest the playfield can start (three/view.ts keeps 70% of the height for it
 *   and the leaves below); on its side its column ends left of the Islander. Its cap is the largest that fits at
 *   that cap, so any smaller text fits too.
 * - Endless's Finish is a button in the HUD itself, there the whole flight, so it is sized and kept clear with it.
 * - "Tap to fly" and the 3, 2, 1 count show only while the forest stands still, and each takes the nearest spot
 *   that covers neither the Islander nor the opening they are in or flying to next, nor the HUD (Finish included).
 *
 * Text widths come from the system font's own advances at the weight the HUD draws (`SF_BLACK`), a little widened,
 * every other character counted as the widest glyph, so an estimate is never narrower than what is drawn. Where a
 * row at text size 1 would still wrap too far (the smallest phone), the pills drop their words and keep their
 * numbers, as Crab Crossing's HUD drops "ROWS"; the spoken labels keep every word.
 */
import { WORLD_H, LEAVES_MIN_SCREEN, projectFlightPoint, type FlightView as ScreenView } from '../three/view';
import { RIDER_BOX } from '../three/tavi';
import { STILL_CUE_PILL } from './stillCueLook';

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Insets = { top: number; bottom: number; left: number; right: number };

/** Today's caps: the most the HUD (Endless's Finish with it), "Tap to fly" and the count may grow. */
export const HUD_TEXT_MAX = 1.3;
export const CALLOUT_TEXT_MAX = 1.6;
export const COUNT_TEXT_MAX = 1.2;
/** A line's height over its size for the system font (San Francisco draws 1.19). */
const LINE = 1.2;
/** The caps the HUD may take, largest first. */
const CAPS = [1.3, 1.25, 1.2, 1.15, 1.1, 1.05, 1] as const;
/** Room kept between anything placed and what it keeps clear of (points). */
export const KEEP = 6;

/** The HUD's own sizes (Board.tsx and CanopyBoard.tsx styles), in points at text size 1. */
export const HUD_STYLE = { top: 6, left: 10, below: 4, padX: 12, padY: 4, gap: 6, columnGap: 8, rowGap: 6, big: 20, small: 12, heart: 18, gold: 14, sum: 24, sumPadX: 18, sumPadY: 6, sumBorder: 2 } as const;
/** The callout ("Tap to fly"), the count and Finish (Board.tsx styles; Finish is the shared compact quiet button: its padding 13 by 9, its border 1 with 2 below). */
export const CALLOUT_STYLE = { size: 26, padX: 22, padY: 12, words: 'Tap to fly' } as const;
export const COUNT_STYLE = { size: 72, digit: '3' } as const;
export const FINISH_STYLE = { size: 15, padX: 13, padY: 9, minHeight: 44, border: 2, words: 'Finish' } as const;

/**
 * San Francisco's advances at the black weight (fontWeight '900'), per 1,000 units of size, read with CoreText on
 * macOS 26 (NSFont.systemFont(ofSize:weight: .black)); digits are tabular (fontVariant 'tabular-nums').
 */
const SF_BLACK: Record<string, number> = {
  '0': 690, '1': 690, '2': 690, '3': 690, '4': 690, '5': 690, '6': 690, '7': 690, '8': 690, '9': 690, '/': 327, ' ': 191, '+': 690, '−': 690, '×': 690, '÷': 690, '-': 454, '=': 690, '?': 579, '♥': 1034,
  A: 750, B: 675, C: 739, D: 722, E: 594, F: 569, G: 748, H: 760, I: 305, J: 621, K: 706, L: 562, M: 892, N: 730, O: 774, P: 658, Q: 773, R: 682, S: 669, T: 623, U: 719, V: 726, W: 1007, X: 736, Y: 718, Z: 646,
  a: 593, b: 640, c: 589, d: 638, e: 598, f: 408, g: 638, h: 630, i: 276, j: 276, k: 591, l: 281, m: 924, n: 625, o: 615, p: 638, q: 637, r: 420, s: 564, t: 410, u: 625, v: 574, w: 865, x: 587, y: 592, z: 543,
};
const SF_WIDEST = 1034;
/** Room for a renderer's rounding and kerning: every estimate is this much wider. */
const WIDEN = 1.03;
/** Text's drawn width in points at `size`. */
export const textWidth = (text: string, size: number) => ([...text].reduce((sum, c) => sum + (SF_BLACK[c] ?? SF_WIDEST), 0) / 1000) * size * WIDEN;
const width = textWidth;
const lineOf = (size: number) => size * LINE;

/**
 * One HUD item under text cap `cap` at the device's text size `font`, with its words or (`bare`) only its number:
 * its width and height in points.
 */
export type HudItem = (cap: number, bare: boolean, font: number) => { w: number; h: number };
const pill = (inner: (s: number, bare: boolean) => number): HudItem => (cap, bare, font) => {
  const s = Math.min(cap, font);
  return { w: 2 * HUD_STYLE.padX + inner(s, bare), h: 2 * HUD_STYLE.padY + lineOf(HUD_STYLE.big * s) };
};
/** A pill's word after its number (or before it), or nothing when the pills go bare. */
const word = (text: string, s: number, bare: boolean) => (bare ? 0 : HUD_STYLE.gap + width(text, HUD_STYLE.small * s));
/** Reduce Motion's still cue (play/StillCue.tsx): a fixed slot of its own, never wrapped. */
export const STILL_SLOT = { w: STILL_CUE_PILL.width, h: STILL_CUE_PILL.height } as const;

/** Endless's Finish button under the HUD's cap (it keeps the shared button's 44 pt height at least). */
export const finishItem: HudItem = (cap, _bare, font) => finishSize(Math.min(cap, font));

/**
 * The flying worlds' HUD at its widest (trees against the target, golden fruit, score and every heart, and Endless's
 * Finish last): under Reduce Motion the still cue's slot stands beside them (`hudBox`).
 */
export function flightHudItems(o: { target: number | null; fruitGoal: number | null; maxHearts: number; finish?: boolean }): HudItem[] {
  const S = HUD_STYLE;
  const items: HudItem[] = [];
  if (o.target !== null) items.push(pill((s, bare) => width(`${o.target}/${o.target}`, S.big * s) + word('TREES', s, bare)));
  if (o.fruitGoal !== null) items.push(pill((s) => S.gold + S.gap + width(`${o.fruitGoal}/${o.fruitGoal}`, S.big * s)));
  // Endless scores run long; a level's never reaches three figures.
  items.push(pill((s, bare) => width(o.target === null ? '8888' : '888', S.big * s) + word('SCORE', s, bare)));
  // Every heart, each with its letter spacing.
  items.push(pill((s) => o.maxHearts * (width('♥', S.heart * s) + 1)));
  if (o.finish) items.push(finishItem);
  return items;
}

/** Number Canopy's HUD: answers against the target, the sum (its own larger cap, at `sumSize`) and the score. */
export function canopyHudItems(o: { target: number; widestSum: string; sumSize?: number }): HudItem[] {
  const S = HUD_STYLE, size = o.sumSize ?? S.sum;
  return [
    pill((s, bare) => width(`${o.target}/${o.target}`, S.big * s) + word('ANSWERS', s, bare)),
    (cap, _bare, font) => {
      const t = Math.min(canopySumCap(cap), font);
      return { w: 2 * (S.sumPadX + S.sumBorder) + width(o.widestSum, size * t), h: 2 * (S.sumPadY + S.sumBorder) + lineOf(size * t) };
    },
    pill((s, bare) => width('88', S.big * s) + word('SCORE', s, bare)),
  ];
}
/**
 * The sum's type sizes, largest first: today's 24, and smaller where even text size 1 would reach the Islander (a
 * long sum on the smallest phone on its side).
 */
export const SUM_SIZES = [24, 22, 20, 18, 16] as const;
/** The sum may grow a little past the other pills, as today (1.5 against 1.3): scaled with the HUD's cap. */
export const canopySumCap = (hudCap: number) => (hudCap * 1.5) / HUD_TEXT_MAX;

/** Greedy rows, as flex-wrap lays them: each row's height and the whole height. */
function rows(items: { w: number; h: number }[], across: number, gap: number, rowGap: number) {
  let total = 0, rowW = 0, rowH = 0, count = 0;
  for (const it of items) {
    if (count > 0 && rowW + gap + it.w > across) {
      total += rowH + rowGap;
      rowW = 0;
      rowH = 0;
      count = 0;
    }
    rowW += (count ? gap : 0) + it.w;
    rowH = Math.max(rowH, it.h);
    count++;
  }
  return total + rowH;
}

export type HudScreen = {
  width: number;
  height: number;
  insets: Insets;
  /** The shared header's measured height. */
  overlayTop: number;
  /** The forest's view for this screen (three/view.ts). */
  view: Pick<ScreenView, 'landscape' | 'playfieldFillY' | 'islanderScreenX'>;
  /** Reduce Motion's still cue has its slot in the HUD (flying worlds only). */
  slot?: boolean;
  /** The device's text size (1 is the default); left out, the largest there is. */
  fontScale?: number;
};
/** How the HUD's text is drawn: its cap, whether the pills keep their words, and whether that fits at all. */
export type HudFit = { cap: number; bare: boolean; fits: boolean };

/**
 * The HUD's box under text cap `s`: a row under the header in portrait, a column at the left on its side. Upright,
 * the pills wrap; under Reduce Motion the still cue's slot stands first and Endless's Finish last, each fixed, with
 * the pills wrapping in their own box between. On its side the slot and then Finish end the column.
 */
export function hudBox(items: readonly HudItem[], scr: HudScreen, s: number, bare = false): Box {
  const S = HUD_STYLE, font = scr.fontScale ?? Infinity;
  const pills = items.filter((it) => it !== finishItem).map((it) => it(s, bare, font));
  const finish = items.includes(finishItem) ? finishItem(s, bare, font) : null;
  const x0 = scr.insets.left + S.left, y0 = scr.overlayTop + S.top;
  if (scr.view.landscape) {
    const sized = [...pills, ...(scr.slot ? [STILL_SLOT] : []), ...(finish ? [finish] : [])];
    const w = Math.max(...sized.map((it) => it.w)), h = sized.reduce((a, it) => a + it.h, 0) + S.rowGap * (sized.length - 1);
    return { x0, y0, x1: x0 + w, y1: y0 + h };
  }
  const across = scr.width - scr.insets.left - scr.insets.right - 2 * S.left;
  const fixed = [...(scr.slot ? [STILL_SLOT] : []), ...(finish ? [finish] : [])];
  const h = Math.max(...fixed.map((it) => it.h), rows(pills, across - fixed.reduce((a, it) => a + it.w + S.columnGap, 0), S.columnGap, S.rowGap));
  return { x0, y0, x1: x0 + across, y1: y0 + h };
}

/** Where Endless's Finish stands in the HUD's box: at the row's right end upright, at the column's foot on its side. */
export function finishSpot(hud: Box, finish: { w: number; h: number }, landscape: boolean): Box {
  return landscape ? { x0: hud.x0, y0: hud.y1 - finish.h, x1: hud.x0 + finish.w, y1: hud.y1 } : { x0: hud.x1 - finish.w, y0: hud.y0, x1: hud.x1, y1: hud.y0 + finish.h };
}

/** The lowest a portrait playfield can start (three/view.ts): the HUD must end above it. */
export const playfieldTopLimit = (scr: HudScreen) => (1 - LEAVES_MIN_SCREEN - scr.view.playfieldFillY) * scr.height;
/** Points per world unit at the playfield's depth. */
export const pointsPerWorld = (scr: Pick<HudScreen, 'height' | 'view'>) => (scr.height * scr.view.playfieldFillY) / WORLD_H;
/** The Islander's back edge on the screen, glider and all (points from the left). */
export const riderBackX = (scr: HudScreen) => scr.view.islanderScreenX * scr.width - RIDER_BOX.back * pointsPerWorld(scr);

/** Whether the HUD under text cap `s` leaves the flight clear. */
export function hudFits(items: readonly HudItem[], scr: HudScreen, s: number, bare = false): boolean {
  const b = hudBox(items, scr, s, bare);
  if (scr.view.landscape) return b.x1 + KEEP <= riderBackX(scr) && b.y1 <= scr.height - scr.insets.bottom;
  return b.y1 <= playfieldTopLimit(scr) + 1e-9;
}

/**
 * How the HUD's text is drawn on this screen, under this header: the largest cap, up to today's 1.3, at which it
 * still leaves the flight clear with its words; else the largest at which it does with numbers alone. Never below
 * text size 1: where even that can't fit (the smallest phone under the largest header), the header itself already
 * reaches into the playfield and nothing the HUD does can help.
 */
export function hudFit(items: readonly HudItem[], scr: HudScreen): HudFit {
  for (const bare of [false, true]) for (const c of CAPS) if (hudFits(items, scr, c, bare)) return { cap: c, bare, fits: true };
  return { cap: 1, bare: true, fits: false };
}

/** Number Canopy's HUD fitted: the largest sum size at which it fits, else the smallest. */
export function canopyHudFit(o: { target: number; widestSum: string }, scr: HudScreen): HudFit & { sumSize: number } {
  let last: HudFit = { cap: 1, bare: true, fits: false };
  for (const sumSize of SUM_SIZES) {
    last = hudFit(canopyHudItems({ ...o, sumSize }), scr);
    if (last.fits) return { ...last, sumSize };
  }
  return { ...last, sumSize: SUM_SIZES[SUM_SIZES.length - 1] };
}

/**
 * "Tap to fly" under text cap `cap` (today's 1.6 unless no spot is clear) and the count at its cap: the largest they
 * are ever drawn (points). Finish at text size `s`.
 */
export const calloutSize = (cap: number = CALLOUT_TEXT_MAX) => ({ w: 2 * CALLOUT_STYLE.padX + width(CALLOUT_STYLE.words, CALLOUT_STYLE.size * cap), h: 2 * CALLOUT_STYLE.padY + lineOf(CALLOUT_STYLE.size * cap) });
/** The caps "Tap to fly" may take, largest first. */
const CALLOUT_CAPS = [CALLOUT_TEXT_MAX, 1.45, 1.3, 1.15, 1] as const;
export const countSize = () => ({ w: width(COUNT_STYLE.digit, COUNT_STYLE.size * COUNT_TEXT_MAX) + 8, h: lineOf(COUNT_STYLE.size * COUNT_TEXT_MAX) });
export const finishSize = (s: number) => ({ w: 2 * (FINISH_STYLE.padX + FINISH_STYLE.border) + width(FINISH_STYLE.words, FINISH_STYLE.size * s), h: Math.max(FINISH_STYLE.minHeight, 2 * FINISH_STYLE.padY + 3 + lineOf(FINISH_STYLE.size * s)) });

/** What the flight shows that nothing may cover: the Islander (rules' place, H) and the openings that matter (H). */
export type FlightKeep = {
  x: number;
  y: number;
  openings: readonly { x: number; width: number; mid: number; open: number }[];
};

const pt = { screenX: 0, screenY: 0 };
/** A playfield box (H) on the screen, in points. */
function boxOnScreen(view: ScreenView, riderX: number, x0: number, x1: number, y0: number, y1: number, w: number, h: number): Box {
  projectFlightPoint(view, riderX, x0, y1, pt);
  const a = { x: pt.screenX * w, y: pt.screenY * h };
  projectFlightPoint(view, riderX, x1, y0, pt);
  return { x0: Math.min(a.x, pt.screenX * w), x1: Math.max(a.x, pt.screenX * w), y0: Math.min(a.y, pt.screenY * h), y1: Math.max(a.y, pt.screenY * h) };
}

/** The Islander, glider and all, and each opening that matters, on the screen (points). */
export function flightKeepBoxes(view: ScreenView, keep: FlightKeep, w: number, h: number): Box[] {
  const r = RIDER_BOX, H = WORLD_H;
  const out = [boxOnScreen(view, keep.x, keep.x - r.back / H, keep.x + r.front / H, keep.y - r.below / H, keep.y + r.above / H, w, h)];
  for (const o of keep.openings) out.push(boxOnScreen(view, keep.x, o.x - o.width / 2, o.x + o.width / 2, o.mid - o.open / 2, o.mid + o.open / 2, w, h));
  return out;
}

const meets = (a: Box, b: Box, room: number) => a.x0 < b.x1 + room && a.x1 > b.x0 - room && a.y0 < b.y1 + room && a.y1 > b.y0 - room;

/**
 * The spot for a box of `size` inside `bounds` that meets none of `avoid` (with `KEEP` points between), nearest to
 * `prefer` (the box's centre). Null when there is none.
 */
export function spotFor(size: { w: number; h: number }, bounds: Box, avoid: readonly Box[], prefer: { x: number; y: number }): Box | null {
  let best: Box | null = null, bestD = Infinity;
  const xs = Math.max(0, bounds.x1 - bounds.x0 - size.w), ys = Math.max(0, bounds.y1 - bounds.y0 - size.h);
  if (bounds.x1 - bounds.x0 < size.w || bounds.y1 - bounds.y0 < size.h) return null;
  const stepsX = Math.max(1, Math.ceil(xs / 6)), stepsY = Math.max(1, Math.ceil(ys / 6));
  for (let i = 0; i <= stepsX; i++)
    for (let j = 0; j <= stepsY; j++) {
      const x0 = bounds.x0 + (xs * i) / stepsX, y0 = bounds.y0 + (ys * j) / stepsY;
      const b = { x0, y0, x1: x0 + size.w, y1: y0 + size.h };
      if (avoid.some((a) => meets(b, a, KEEP))) continue;
      const d = Math.hypot(x0 + size.w / 2 - prefer.x, y0 + size.h / 2 - prefer.y);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
  return best;
}

export type StillSpots = { callout: Box | null; calloutCap: number; count: Box | null };

/**
 * Where "Tap to fly" and the count stand while the forest is still: inside the screen's safe area and below the
 * header, clear of the HUD (Endless's Finish with it), the Islander and the openings that matter. Both prefer the
 * middle of the screen, below the Islander's height when they can. Where "Tap to fly" at its full size finds no
 * clear spot (the smallest phone at the largest text), it takes the largest smaller cap that does, and failing that
 * lies over the HUD's pills, never over a button in it (`buttons`).
 */
export function stillSpots(o: { width: number; height: number; insets: Insets; overlayTop: number; hud: Box | null; keep: readonly Box[]; buttons?: readonly Box[] }): StillSpots {
  const bounds: Box = { x0: o.insets.left + 8, y0: o.overlayTop + 4, x1: o.width - o.insets.right - 8, y1: o.height - o.insets.bottom - 8 };
  const avoid = o.hud ? [o.hud, ...o.keep] : [...o.keep];
  const middle = { x: o.width / 2, y: o.height * 0.62 };
  let callout: Box | null = null, calloutCap: number = CALLOUT_TEXT_MAX;
  for (const cap of CALLOUT_CAPS) {
    callout = spotFor(calloutSize(cap), bounds, avoid, middle);
    calloutCap = cap;
    if (callout) break;
  }
  // Last, it may lie over the HUD's pills (never over the flight or a button): the forest and the HUD's numbers stand still under it.
  callout ??= spotFor(calloutSize(calloutCap), bounds, [...o.keep, ...(o.buttons ?? [])], middle);
  const count = spotFor(countSize(), bounds, avoid, middle);
  return { callout, calloutCap, count };
}
