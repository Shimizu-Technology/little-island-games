/**
 * One view for every screen (design note §2): a pure function from the screen's size, its safe insets, where the
 * shared header ends and the child's text size, to where the lagoon sits on screen and where every control and the
 * Islander stand. It imports nothing from React Native or GL. The board, the stand-in world, the 3D lagoon
 * (splash p1.14) and the tests map between the screen and the lagoon with `screenToLagoon` and `lagoonToScreen` only,
 * and nothing else maps between them.
 *
 * Every round draws edge to edge, so the view gets the whole screen with its insets.
 *
 * - **`side`** (width ≥ height: a phone held sideways, the sideways iPad, a wide web window). The shared header is
 *   hidden. The score and Free Play's Finish stand in the left margin, the board's own Pause at the top of the right
 *   margin, and the Islander with the basket at the foot of the right margin, feet at the waterline, 0.30 H tall.
 *   The band is centred in the safe area, so both margins inside it are equal. The fill is capped at 82%, the
 *   spec's own range for the family's phones.
 * - **`stack`** (an upright iPad or phone, a narrow window). The shared header shows only Back and Pause in a 48 pt
 *   bar (`overlayTop`); the score row (with Finish) sits under it, and the Islander stands centred under the band,
 *   top at the waterline. The fill is 71%, giving way to 70% for larger text before anything else, and goes below
 *   70% only in a window too small for the band.
 *
 * In both, the waterline sits at least the bottom inset + 0.08 H above the bottom edge and the reach top (the top of
 * Helper's highest, largest fruit) at least the top inset + 0.08 H below the top edge, so no slice at a fruit has to
 * start in a system-gesture edge. A view too narrow for the band shows the playfield smaller and keeps the band whole.
 */
import { BAND_HALF, REACH_TOP } from '../splash/tuning';
import { capFor, finishBox, PAUSE_SIZE, scoreBox, TEXT_CAPS, type TextCap } from './hudText';

/** The clearance kept below the waterline and above the highest fruit, in H (spec: "Clear of the system edges"). */
export const EDGE_CLEAR = 0.08;
/** The band's height with both clearances: 0.08 + 0.9874 + 0.08 = 1.1474. */
export const FRAMED_HEIGHT = EDGE_CLEAR + REACH_TOP + EDGE_CLEAR;
/** Sideways, the playfield fills at most this share of the screen's height (spec: 80–82% on the family's phones). */
export const SIDE_FILL = 0.82;
/** Upright, it fills this share, giving way to `STACK_FILL_MIN` for larger text (spec: 70–72% of an upright iPad). */
export const STACK_FILL = 0.71;
export const STACK_FILL_MIN = 0.7;
/** Upright, the shore under the waterline that the Islander stands on, in H: 0.9874 + 0.24 = 1.2274 with the band. */
export const SHORE = 0.24;
/** The Islander with the basket: sideways at the foot of the right margin, upright on the shore. In H. */
export const ISLANDER_SIDE = { tall: 0.3, wide: 0.24 } as const;
export const ISLANDER_STACK = { tall: 0.23, wide: 0.24 } as const;
/** Room between a control and the safe area's edge, between two controls, and between a control and the band (points). */
export const PAD = 8;
export const KEEP = 8;
/** Room kept either side of the band in a narrow upright window (points). */
const SIDE_ROOM = 16;

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
export type Insets = { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number };
export const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
export type SplashLayout = 'side' | 'stack';

export type SplashView = {
  readonly layout: SplashLayout;
  readonly width: number;
  readonly height: number;
  readonly insets: Insets;
  /** Points in one playfield height. */
  readonly H: number;
  /** The screen point of the lagoon point (0, 0): the band's centre on the waterline. */
  readonly origin: { readonly x: number; readonly y: number };
  /** The launch band on screen: 0.84 H wide, from the waterline up to the reach top. */
  readonly band: Rect;
  /** The shared header's bar upright ("controls"), or null sideways, where it is hidden. */
  readonly header: Rect | null;
  /** The score, Free Play's Finish (its place is kept in every round) and, sideways only, the board's own Pause. */
  readonly score: Rect;
  readonly finish: Rect;
  readonly pause: Rect | null;
  /** The largest text size the score and Finish are drawn at. */
  readonly textCap: TextCap;
  /** The Islander with the basket, on screen. */
  readonly islander: Rect;
  /** Where halves glide to, as a lagoon point: the basket the Islander holds. */
  readonly basket: { readonly x: number; readonly y: number };
  /** The whole screen in lagoon units, for the cameras. */
  readonly camera: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
};

/**
 * Sideways when the screen is at least as wide as it is tall and no shared header shows over it (`overlayTop` 0): the
 * same line the play entry's header mode draws from the window. The board's own Pause exists only sideways, so it is
 * drawn only when `overlayTop` is 0, as Beach Ball's is. A near-square board under a live "controls" header (an arena
 * measured a little shorter than its window, or one under an error banner) frames upright under that header, with one
 * Pause, the header's.
 */
export const splashLayout = (width: number, height: number, overlayTop = 0): SplashLayout => width >= height && overlayTop === 0 ? 'side' : 'stack';

/**
 * The view for a screen `width` × `height` points with its safe `insets`. `overlayTop` is where the shared header
 * ends (the top inset + 48 pt upright, 0 sideways), and `fontScale` the child's text size. `hud` false is for a
 * picture that draws no score, Finish or Pause (the "Show me" lesson): sideways, the band then needs only the usual
 * pad and keep beside it, not room for those buttons. A round always has its HUD.
 */
export function splashView(width: number, height: number, insets: Insets = NO_INSETS, overlayTop = 0, fontScale = 1, hud = true): SplashView {
  return splashLayout(width, height, overlayTop) === 'side' ? sideView(width, height, insets, fontScale, hud) : stackView(width, height, insets, overlayTop, fontScale);
}

/** The text caps the child's text size allows, largest first, down to 1. */
const capsUpTo = (fontScale: number) => TEXT_CAPS.filter(c => c <= capFor(fontScale));

function sideView(width: number, height: number, insets: Insets, fontScale: number, hud: boolean): SplashView {
  const { top, bottom, left, right } = insets;
  const safeW = width - left - right, safeH = height - top - bottom;
  const sizeAt = (cap: number) => {
    const score = scoreBox(cap), finish = finishBox(cap);
    const leftNeed = PAD + (hud ? Math.max(score.width, finish.width) : 0) + KEEP, pauseNeed = PAD + (hud ? PAUSE_SIZE : 0) + KEEP;
    // The Islander's width is a share of H, so its margin's term solves for H on its own.
    const H = Math.min(SIDE_FILL * height, safeH / FRAMED_HEIGHT, (safeW - 2 * Math.max(leftNeed, pauseNeed)) / (2 * BAND_HALF),
      (safeW - 2 * (PAD + KEEP)) / (2 * BAND_HALF + 2 * ISLANDER_SIDE.wide));
    return { score, finish, H: Math.max(1, H) };
  };
  // Larger text never makes the playfield smaller sideways.
  const caps = capsUpTo(fontScale), smallest = sizeAt(1).H;
  const textCap = caps.find(c => sizeAt(c).H >= smallest - 1e-9) ?? 1;
  const { score, finish, H } = sizeAt(textCap);
  const spare = safeH - FRAMED_HEIGHT * H;
  const origin = { x: left + safeW / 2, y: height - bottom - EDGE_CLEAR * H - Math.max(0, spare) / 2 };
  const band = bandOf(origin, H);
  // The right margin, from the band's keep to the safe area's edge.
  const marginLeft = band.x + band.width + KEEP, marginRight = width - right - PAD;
  const wide = ISLANDER_SIDE.wide * H, tall = ISLANDER_SIDE.tall * H;
  const islander = { x: (marginLeft + marginRight) / 2 - wide / 2, y: origin.y - tall, width: wide, height: tall };
  return {
    layout: 'side', width, height, insets, H, origin, band, header: null, textCap, islander,
    score: { x: left + PAD, y: top + PAD, ...score },
    finish: { x: left + PAD, y: top + PAD + score.height + PAD, ...finish },
    pause: { x: marginRight - PAUSE_SIZE, y: top + PAD, width: PAUSE_SIZE, height: PAUSE_SIZE },
    // The basket hangs at the Islander's band side, at the waist, its rim inside the Islander's place.
    basket: { x: (islander.x + 0.28 * wide - origin.x) / H, y: 0.1 },
    camera: cameraOf(width, height, origin, H),
  };
}

function stackView(width: number, height: number, insets: Insets, overlayTop: number, fontScale: number): SplashView {
  const { top, bottom, left, right } = insets;
  const safeW = width - left - right, safeH = height - top - bottom;
  const sizeAt = (cap: number) => {
    const score = scoreBox(cap), finish = finishBox(cap);
    const row = PAD / 2 + Math.max(score.height, finish.height) + PAD / 2;
    const H = Math.min(STACK_FILL * height, (height - overlayTop - row - bottom) / (REACH_TOP + SHORE),
      safeH / (EDGE_CLEAR + REACH_TOP + SHORE), (safeW - SIDE_ROOM) / (2 * BAND_HALF));
    return { score, finish, row, H: Math.max(1, H), fits: score.width + finish.width + 3 * PAD <= safeW };
  };
  // Text grows only while the fill stays at 70% or more, and never shrinks a playfield already under it.
  const caps = capsUpTo(fontScale), floor = Math.min(STACK_FILL_MIN * height, sizeAt(1).H);
  const textCap = caps.find(c => { const s = sizeAt(c); return s.fits && s.H >= floor - 1e-9; }) ?? 1;
  const { score, finish, row, H } = sizeAt(textCap);
  const topReserved = Math.max(overlayTop + row, top + EDGE_CLEAR * H);
  const spare = height - topReserved - (REACH_TOP + SHORE) * H - bottom;
  const origin = { x: left + safeW / 2, y: topReserved + Math.max(0, spare) / 2 + REACH_TOP * H };
  const band = bandOf(origin, H);
  const wide = ISLANDER_STACK.wide * H, tall = ISLANDER_STACK.tall * H;
  const islander = { x: origin.x - wide / 2, y: origin.y, width: wide, height: tall };
  return {
    layout: 'stack', width, height, insets, H, origin, band, textCap, islander,
    header: { x: 0, y: 0, width, height: overlayTop },
    score: { x: left + PAD, y: overlayTop + PAD / 2, ...score },
    finish: { x: width - right - PAD - finish.width, y: overlayTop + PAD / 2, ...finish },
    pause: null,
    // The basket sits at the Islander's side, on the shore.
    basket: { x: 0.25 * ISLANDER_STACK.wide, y: -0.08 },
    camera: cameraOf(width, height, origin, H),
  };
}

const bandOf = (origin: { x: number; y: number }, H: number): Rect =>
  ({ x: origin.x - BAND_HALF * H, y: origin.y - REACH_TOP * H, width: 2 * BAND_HALF * H, height: REACH_TOP * H });
const cameraOf = (width: number, height: number, origin: { x: number; y: number }, H: number) =>
  ({ left: -origin.x / H, right: (width - origin.x) / H, top: origin.y / H, bottom: (origin.y - height) / H });

/** A screen point, in points from the screen's top-left, as a lagoon point. */
export const screenToLagoon = (v: Pick<SplashView, 'H' | 'origin'>, px: number, py: number) => ({ x: (px - v.origin.x) / v.H, y: (v.origin.y - py) / v.H });
/** A lagoon point on screen: the exact inverse of `screenToLagoon`. */
export const lagoonToScreen = (v: Pick<SplashView, 'H' | 'origin'>, x: number, y: number) => ({ x: v.origin.x + x * v.H, y: v.origin.y - y * v.H });
