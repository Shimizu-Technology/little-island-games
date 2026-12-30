/**
 * Tall Order's view seam: one pure function from the screen to the view (spec-tall-order L84–L89, L251; design note
 * order p1.01, sections 3, 4 and 6). The screen's size, safe areas and text size go in; the playfield, the play
 * envelope, the header band, Back, Pause, Finish, the order card and the face's box come out, in points from the
 * screen's top-left. The stand-in board draws from it, and the 3D beach (`order p1.09`) draws against it. It imports
 * no React and no three.
 *
 * - **The tray's line** sits the bottom safe inset plus 0.06 H above the screen's bottom edge, and after the climb the
 *   tray's shadow is drawn on that same line, the playfield's bottom. The sand below it reaches the screen's edges.
 *   Where the screen gives little or no bottom inset (a web view), the line sits higher still, so the drawn tray, which
 *   reaches TRAY_BELOW under its line, has a little sand under it (order p1.27b, three/view.ts TRAY_SAND), on every
 *   screen whose fill floor leaves the room.
 * - **Upright,** the playfield is as tall as 75% of the screen allows with the header, the card and Finish above it,
 *   never taller. On a phone the card sits in the controls bar's open middle, or under the bar where the middle is too
 *   narrow; on an upright tablet, under the usual header. Larger text grows only the card's numbers and lowers the fill.
 * - **Landscape,** the playfield reaches up to the top safe inset plus 4 pt, and the card and Finish stand beside the
 *   envelope, over beach that doesn't matter to play.
 * - **A view too narrow** for the 0.52 H envelope scales the playfield down and keeps the envelope whole.
 * - **Fruit come into view** through the playfield's top edge: falling fruit are drawn only below it (`fruitShown`),
 *   so none is ever drawn into the top inset, the header or the card, even while the camera eases.
 * - **The face** (the Islander's front face, beside the first fruit or two) stays inside the envelope at both ends of
 *   the tray's range, on whichever side the Islander holds the tray, so it never lowers the fill.
 */
import { finishSize, HUD_TEXT_MAX, KEEP } from '../../fruit-bat-flight/play/layout';
import { FRUIT_SIZE, TRAY_RANGE } from '../order/tuning';
import { EDGE_CLEAR, ENVELOPE_WIDTH, FACE_CLEARANCE, FACE_REACH, FACE_TOP, fieldFits, TRAY_BELOW, TRAY_SAND } from '../three/view';
import { BOTTOM_INSET_MAX, HEADER_TEXT_MAX, orderHeaderMode, usualHeaderHeight, type OrderHeaderMode, type OrderHeaderView } from './header';

export { KEEP };
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Insets = { top: number; bottom: number; left: number; right: number };

/** The upright fill: at most 75% of the screen's height, and never under 70% (66% at the largest text sizes). */
export const FILL_MAX = 0.75;
export const FILL_FLOOR = 0.7;
export const FILL_FLOOR_LARGEST_TEXT = 0.66;
/** The text size the card's numbers and the header stop growing at; from here the spec's largest-text floor applies. */
export const LARGEST_TEXT = HEADER_TEXT_MAX;
/** On a landscape view the playfield reaches up to the top safe inset plus this (design note section 3). */
export const LANDSCAPE_TOP = 4;
/** The least share of a landscape view's height its playfield fills with the card beside the envelope (spec L84). */
export const LANDSCAPE_FILL = 0.8;
/** The controls bar below the top safe area (ArcadeScreen's ARCADE_CONTROLS_BAR), its buttons and their side room. */
export const CONTROLS_BAR = 48;
export const BUTTON = 44;
const SIDE = 14, GAP = 8;
/** Finish's text stops at Fruit Bat's HUD cap, so it always fits the 48 pt bar. */
export const FINISH_TEXT_MAX = HUD_TEXT_MAX;

/**
 * The order card: Rio's picture and one picture per kind in a row, and under them the numbers' row: the score under Rio
 * and each kind's count under its picture (`cardSlots`). The pictures keep their size at every text size; only the
 * numbers grow, up to 2x.
 */
export const CARD = { pad: 6, rio: 36, picture: 40, gap: 6, below: 2, scoreLine: 15, bottom: 3, widest: 300, textMax: 2 } as const;
/** The card's height with its numbers at text size `s`: 66 pt at 1, 81 pt at 2. */
export const cardHeight = (s: number) => CARD.pad + CARD.picture + CARD.below + CARD.scoreLine * Math.min(Math.max(s, 1), CARD.textMax) + CARD.bottom;
/** The narrowest card that holds Rio and `kinds` pictures: World 1 asks for one kind, Free Play for up to two. */
export const cardLeast = (kinds: number) => CARD.pad + CARD.rio + kinds * (CARD.gap + CARD.picture) + CARD.pad;

/**
 * The card's numbers (order p1.16): each kind's count (got/need) and the score, at 12 pt, growing with the text size up
 * to 2x. The widths are a bold digit's and a slash's widths in ems, set a little over the system font's own (about 0.6
 * and 0.33), so a number measured here is never narrower than it draws.
 */
export const CARD_NUMBER = { size: 12, digit: 0.64, slash: 0.4 } as const;
/** How wide a number on the card draws at text size `s` and `size` pt: its digits and any slash. */
export const cardTextWidth = (text: string, s: number, size: number = CARD_NUMBER.size) =>
  [...text].reduce((w, ch) => w + (ch === '/' ? CARD_NUMBER.slash : CARD_NUMBER.digit), 0) * size * Math.min(Math.max(s, 1), CARD.textMax);

export type CardSlots = {
  /** Rio's picture, in the pictures' row. */
  readonly rio: Box;
  /** Each kind's picture, CARD.picture square at every text size, in the pictures' row. */
  readonly pictures: readonly Box[];
  /** Each kind's count, under its own picture in the numbers' row, as wide as its picture and half the gap each side. */
  readonly counts: readonly Box[];
  /** The score, under Rio in the numbers' row. */
  readonly score: Box;
};

/**
 * Where everything on a card with `kinds` pictures stands at text size `s`, in points from the card's top-left. The
 * pictures' row comes first, then the numbers' row under it: so a count is never drawn over a picture, and the pictures
 * keep their size while the numbers grow. The card is no wider for it (`cardLeast`) and no taller (`cardHeight`).
 */
export function cardSlots(kinds: number, s: number): CardSlots {
  const line = CARD.scoreLine * Math.min(Math.max(s, 1), CARD.textMax), row = CARD.pad + CARD.picture + CARD.below, half = CARD.gap / 2;
  const rioTop = CARD.pad + (CARD.picture - CARD.rio) / 2;
  const pictures = Array.from({ length: kinds }, (_, i) => {
    const x0 = CARD.pad + CARD.rio + CARD.gap + i * (CARD.picture + CARD.gap);
    return box(x0, CARD.pad, x0 + CARD.picture, CARD.pad + CARD.picture);
  });
  return {
    rio: box(CARD.pad, rioTop, CARD.pad + CARD.rio, rioTop + CARD.rio),
    pictures,
    counts: pictures.map(p => box(p.x0 - half, row, p.x1 + half, row + line)),
    score: box(CARD.pad, row, CARD.pad + CARD.rio + half, row + line),
  };
}

/** The score's size in points: 12, or smaller where a long score would run past its place under Rio at this text size. */
export const cardScoreSize = (score: number, s: number) => {
  const room = CARD.rio + CARD.gap / 2, w = cardTextWidth(`${score}`, s);
  return w <= room ? CARD_NUMBER.size : (CARD_NUMBER.size * room) / w;
};

export type OrderFraming = {
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
  readonly mode: OrderHeaderMode;
  /** The card and Finish stand beside the envelope (a wide view), not above the playfield. */
  readonly landscape: boolean;
  /** Points in one playfield height, and that height over the screen's. */
  readonly H: number;
  readonly fill: number;
  /** The lowest fill the spec allows at this text size (upright views). */
  readonly floor: number;
  /** The envelope's middle (x) and the tray's line (y): the playfield's bottom, and the tray's shadow after the climb. */
  readonly middle: number;
  readonly line: number;
  /** The playfield's top: fruit come into view through it. */
  readonly fieldTop: number;
  /** The play envelope on screen: 0.52 H wide, centred, from the playfield's top to the tray's line. */
  readonly envelope: Box;
  /** The header's band at the top: the controls bar, or the usual header laid over the sand. */
  readonly band: Box;
  readonly back: Box;
  readonly pause: Box;
  /** Free Play's Finish, at its capped text size; null in a level. */
  readonly finish: Box | null;
  readonly card: Box;
  /** The card sits under the controls bar, because the bar's open middle is too narrow for it. */
  readonly cardUnderBar: boolean;
  /** The card's numbers and Finish's word are drawn at these text sizes. */
  readonly cardText: number;
  readonly finishText: number;
  /** A fruit's width across, in points. */
  readonly fruit: number;
  /** The face's box at both ends of the tray's range, with the face on either side of the tray. */
  readonly faces: readonly { tray: number; side: -1 | 1; box: Box }[];
};

const box = (x0: number, y0: number, x1: number, y1: number): Box => ({ x0, y0, x1, y1 });
const finite = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? Math.max(0, v) : 0);

/** The lowest upright fill at text size `fontScale`. */
export const fillFloor = (fontScale: number) => (fontScale >= LARGEST_TEXT ? FILL_FLOOR_LARGEST_TEXT : FILL_FLOOR);

/** Whether the card fits under a header band ending at `bandBottom` with the playfield at the lowest fill allowed. */
function cardFitsUnder(width: number, height: number, bottom: number, fontScale: number, bandBottom: number) {
  const H = Math.min(fillFloor(fontScale) * height, width / ENVELOPE_WIDTH);
  return bandBottom + KEEP + cardHeight(fontScale) + KEEP <= height - bottom - (1 + EDGE_CLEAR) * H + 1e-9;
}

/**
 * The header a round gets on this window (the play entry's `headerMode`). The screen gives no bottom safe area, so this
 * works with the tallest a home indicator takes, and the board's framing uses the same rule.
 */
export const orderRoundHeaderMode = (view: OrderHeaderView): OrderHeaderMode => {
  const s = Math.max(view.fontScale ?? 1, 1);
  return orderHeaderMode(view, band => cardFitsUnder(Math.max(1, view.width - Math.max(0, view.sideInsets ?? 0)), view.height, BOTTOM_INSET_MAX, s, band));
};

/**
 * The view for a screen `width` by `height` with safe areas `insets`, at text size `fontScale`, for a level or Free Play.
 *
 * `overlayTop` is where the screen's header ends, as the screen passes it to the board: the top inset plus the 48 pt
 * bar for "controls", the usual header's measured bottom for "overlay". Where it is given, the board follows the
 * header the screen actually drew, never deciding again from its own size; without it, the header is chosen here by the
 * same rule as the play entry's, and the usual header's height is estimated.
 *
 * Everything that matters stays inside the side safe areas: the envelope is centred on the safe band between them and
 * never wider than it, and the card, Finish, Back and Pause keep inside it too.
 *
 * A view wider than tall puts the card and Finish beside the envelope where that leaves the larger playfield (a
 * landscape iPad, a wide web window). A small near-square window, whose beaches are too narrow for the card, keeps the
 * upright layout instead, with the card above the playfield, so the playfield never collapses (`side` says which).
 */
export function orderFraming(width: number, height: number, insetsIn: Partial<Insets>, fontScale: number, freePlay: boolean, overlayTop?: number): OrderFraming {
  const insets: Insets = { top: finite(insetsIn.top), bottom: finite(insetsIn.bottom), left: finite(insetsIn.left), right: finite(insetsIn.right) };
  const { top, bottom, left, right } = insets;
  const s = Math.max(Number.isFinite(fontScale) ? fontScale : 1, 1);
  const given = overlayTop !== undefined && Number.isFinite(overlayTop) && overlayTop > 0;
  const mode: OrderHeaderMode = given
    ? (overlayTop as number) > top + CONTROLS_BAR + 0.5 ? 'overlay' : 'controls'
    : orderRoundHeaderMode({ width, height, fontScale: s, topInset: top, sideInsets: left + right });
  const cardText = Math.min(s, CARD.textMax), finishText = Math.min(s, FINISH_TEXT_MAX);
  const cardH = cardHeight(cardText), least = cardLeast(freePlay ? 2 : 1);
  const bandBottom = mode === 'overlay' ? (given ? (overlayTop as number) : usualHeaderHeight(width, s, top, left + right)) : top + CONTROLS_BAR;
  // Back and Pause stand centred in the controls bar, or in the usual header's row (8 pt inside it, top and bottom).
  const buttonTop = mode === 'overlay' ? (top + bandBottom) / 2 - BUTTON / 2 : top + (CONTROLS_BAR - BUTTON) / 2;
  const back = box(left + SIDE, buttonTop, left + SIDE + BUTTON, buttonTop + BUTTON);
  const pause = box(width - right - SIDE - BUTTON, buttonTop, width - right - SIDE, buttonTop + BUTTON);
  const band = box(0, 0, width, bandBottom);
  const fw = finishSize(finishText);
  // The safe band between the side safe areas, and its middle: the envelope's middle.
  const safe = Math.max(1, width - left - right), middle = left + safe / 2;
  const lo = left + SIDE, hi = width - right - SIDE;
  /** A box `w` wide, centred on the middle as far as the range [r0, r1] allows. */
  const centred = (w: number, r0: number, r1: number) => Math.max(r0, Math.min(middle - w / 2, r1 - w));

  /** `room`: the points from the playfield's highest top to the screen's bottom edge. */
  type Layout = { finish: Box | null; card: Box; cardUnderBar: boolean; H: number; room: number };
  const beside = (): Layout => {
    // The card on the left beach and Finish on the right, both under the header.
    const below = bandBottom + KEEP;
    const finish = freePlay ? box(hi - fw.w, below, hi, below + fw.h) : null;
    const leftRoom = middle - (lo + least + KEEP), rightRoom = (finish ? finish.x0 : pause.x0) - KEEP - middle;
    const room = height - top - LANDSCAPE_TOP;
    const H = Math.max(1, Math.min((room - bottom) / (1 + EDGE_CLEAR), leftRoom / (ENVELOPE_WIDTH / 2), rightRoom / (ENVELOPE_WIDTH / 2), safe / ENVELOPE_WIDTH));
    const x1 = Math.max(lo + least, Math.min(lo + CARD.widest, middle - (ENVELOPE_WIDTH / 2) * H - KEEP));
    return { finish, card: box(lo, below, x1, below + cardH), cardUnderBar: false, H, room };
  };
  const above = (): Layout => {
    let finish: Box | null = null, card: Box, cardUnderBar = false;
    if (mode === 'controls') {
      // Finish sits in the bar, 8 pt from Pause, unless the bar is too narrow for it beside Back: then under the bar.
      const inBar = pause.x0 - GAP - fw.w >= back.x1 + GAP;
      if (freePlay) finish = inBar ? box(pause.x0 - GAP - fw.w, top + (CONTROLS_BAR - fw.h) / 2, pause.x0 - GAP, top + (CONTROLS_BAR + fw.h) / 2) : box(hi - fw.w, top + CONTROLS_BAR + KEEP, hi, top + CONTROLS_BAR + KEEP + fw.h);
      const m0 = back.x1 + GAP, m1 = (finish && inBar ? finish.x0 : pause.x0) - GAP;
      if (m1 - m0 >= least) {
        const w = Math.min(CARD.widest, m1 - m0), x0 = centred(w, m0, m1);
        card = box(x0, top + 4, x0 + w, top + 4 + cardH);
      } else {
        cardUnderBar = true;
        const w = Math.max(least, Math.min(CARD.widest, hi - lo)), y0 = (finish && !inBar ? finish.y1 : top + CONTROLS_BAR) + KEEP, x0 = centred(w, lo, hi);
        card = box(x0, y0, x0 + w, y0 + cardH);
      }
    } else {
      const y0 = bandBottom + KEEP;
      if (freePlay) finish = box(hi - fw.w, y0, hi, y0 + fw.h);
      const r1 = finish ? finish.x0 - KEEP : hi, w = Math.max(least, Math.min(CARD.widest, r1 - lo)), x0 = centred(w, lo, r1);
      card = box(x0, y0, x0 + w, y0 + cardH);
    }
    // The playfield starts below everything above it, and fills at most 75% of the height.
    const need = Math.max(band.y1, card.y1, finish ? finish.y1 : 0) + KEEP;
    return { finish, card, cardUnderBar, H: Math.max(1, Math.min(FILL_MAX * height, (height - bottom - need) / (1 + EDGE_CLEAR), safe / ENVELOPE_WIDTH)), room: height - need };
  };
  let layout = above(), landscape = false;
  // Beside the envelope only under the controls corners: a usual header laid across the top would cover it.
  if (width > height && mode === 'controls') { const b = beside(); if (b.H >= layout.H) { layout = b; landscape = true; } }
  const { finish, card, cardUnderBar, room } = layout;
  // The drawn tray reaches TRAY_BELOW under its line; with little or no bottom inset the line rises so a little sand
  // (TRAY_SAND) shows under it (order p1.27b). That room comes from the playfield's spare height first, then from the
  // playfield itself, but never below the spec's fill floor for this view: a tiny window keeps its playfield.
  const floorH = (landscape ? LANDSCAPE_FILL : fillFloor(s)) * height;
  const H = Math.max(Math.min(layout.H, fieldFits(room, bottom)), Math.min(layout.H, floorH));
  const clear = Math.max(bottom + EDGE_CLEAR * H, Math.min((TRAY_BELOW + TRAY_SAND) * H, room - H));
  const line = height - clear, fieldTop = line - H, half = (ENVELOPE_WIDTH / 2) * H;
  const faces: { tray: number; side: -1 | 1; box: Box }[] = [];
  for (const tray of [-TRAY_RANGE, TRAY_RANGE]) for (const side of [-1, 1] as const) {
    const a = middle + (tray + side * FACE_CLEARANCE) * H, b = middle + (tray + side * FACE_REACH) * H;
    faces.push({ tray, side, box: box(Math.min(a, b), line - FACE_TOP * H, Math.max(a, b), line) });
  }
  return {
    width, height, insets, mode, landscape, H, fill: H / height, floor: fillFloor(s), middle, line, fieldTop,
    envelope: box(middle - half, fieldTop, middle + half, line), band, back, pause, finish, card, cardUnderBar, cardText, finishText,
    fruit: FRUIT_SIZE * H, faces,
  };
}

/** A playfield point (x from the envelope's middle, y above the tray's line, in H) on screen, with the camera's bottom edge at `cam`. */
export const toScreen = (f: Pick<OrderFraming, 'H' | 'middle' | 'line'>, x: number, y: number, cam: number) => ({ x: f.middle + x * f.H, y: f.line - (y - cam) * f.H });

/**
 * What shows of a falling fruit whose bottom is `bottomH` (H above the tray's line), with the camera's bottom edge at
 * `cam`: its drawn box, cut at the playfield's top edge, or null while it is still wholly above it. A fruit spawns at
 * the top of the playfield as the camera will stand once any ease ends, so during an ease it slides in through the edge.
 */
export function fruitShown(f: Pick<OrderFraming, 'H' | 'middle' | 'line' | 'fieldTop' | 'fruit'>, x: number, bottomH: number, cam: number): Box | null {
  const at = toScreen(f, x, bottomH, cam), y1 = at.y, y0 = Math.max(f.fieldTop, y1 - f.fruit);
  return y1 <= f.fieldTop ? null : box(at.x - f.fruit / 2, y0, at.x + f.fruit / 2, y1);
}

/** Whether two boxes overlap (touching edges don't). */
export const overlaps = (a: Box, b: Box) => a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.y0 < b.y1 - 1e-9 && b.y0 < a.y1 - 1e-9;
/** Whether a point lies inside a box. */
export const inside = (b: Box, x: number, y: number) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
/** The controls a touch may start on: Back, Pause and Free Play's Finish. Such a touch works the control and never steers. */
export const controls = (f: OrderFraming) => [f.back, f.pause, ...(f.finish ? [f.finish] : [])];
