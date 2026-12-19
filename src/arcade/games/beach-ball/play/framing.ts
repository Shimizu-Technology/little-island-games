/**
 * Beach Ball framing: pure safe-area framing, camera bounds and live-ball-clear HUD placement for
 * the 3D beach (spec-beach-ball.md, "Safe-area framing arithmetic" and "Live-ball-clear score pops
 * & staggered Match point placement"). Nothing here imports a screen, React Native or GL, so the
 * whole layout is checked in plain tests against the spec's 12-row table.
 *
 * Screen values are logical points (pt), the unit of React Native layout and `useSafeAreaInsets`,
 * with x to the right and y down from the screen's top-left corner. Court values are logical units
 * (u) of the fixed 360 x 600 court, with (0, 0) at the court's top-left corner.
 */

/** The court is 360 u wide and 600 u tall on every device. */
export const COURT_W = 360;
export const COURT_H = 600;
/** The beach ball's collision radius is 14 u. */
export const BALL_R = 14;
/** The drawn ball grows to 1.16 times its size at the top of its bounce arc. */
export const APEX_SCALE = 1.16;
/** The drawn ball shifts along the sun vector by up to 6 u at the top of its arc. */
export const SUN_SHIFT_U = 6;
/** The drawn ball can reach 0.16 x 14 + 6 = 8.24 u past its logical circle. */
export const BALL_OVERHANG_U = (APEX_SCALE - 1) * BALL_R + SUN_SHIFT_U;
/** The drawn ball's farthest reach from its logical centre is 14 x 1.16 + 6 = 22.24 u. */
export const RENDERED_REACH_U = APEX_SCALE * BALL_R + SUN_SHIFT_U;
/** The spec's live-ball clearance circle for score pops is 14 + 8 = 22 u around the ball centre. */
export const LIVE_CLEAR_U = BALL_R + 8;
/** Seat 0's paddle centre sits at y = 535 u and Seat 1's at y = 65 u. */
export const PADDLE_Y: readonly [number, number] = [535, 65];

/** The side padding beside the court is 8 pt when the court fills the width. */
export const SIDE_PAD_PT = 8;
/** The solo top bar is 48 pt tall and sits strictly above the court. */
export const TOP_BAR_PT = 48;
/** Solo keeps at least 12 pt of beach under the court. */
export const MIN_BOTTOM_PT = 12;
/** Two-player portrait keeps at least 16 pt of beach at each end. */
export const MIN_END_PAD_PT = 16;
/** Pause and Back are 44 x 44 pt touch targets. */
export const CONTROL_PT = 44;
/** Every HUD item keeps 4 pt from the drawn ball and from the screen edge. */
export const CLEAR_PT = 4;
/** A landscape screen at most 450 pt tall moves the HUD into the side margins. */
export const SHORT_LANDSCAPE_MAX_H = 450;
/** The reserved phone rail adds the 8 pt left pad to 44 + 4 + 4 pt of rail. */
export const RAIL_FIXED_PT = SIDE_PAD_PT + CONTROL_PT + 2 * CLEAR_PT;

/** Counting Coast's subtitle is 26 pt tall in a solo side margin, and at most 88 pt long in the two-player rail. */
const COUNT_H_PT = 26;
const COUNT_LEN_PT = 88;
/** The compact Solo Endless Finish button is 88 x 44 pt. */
const FINISH_W_PT = 88;
/** Each rotated score keeps at least 32 pt of length so its digits stay readable. */
const SCORE_MIN_LEN_PT = 32;
/** The upright Match point banner is 32 pt tall and at most 240 pt wide. */
const BANNER_H_PT = 32;
const BANNER_MAX_W_PT = 240;
/** The rotated Match point ribbon is 44 pt thick and at most 160 pt long. */
const RIBBON_MAX_LEN_PT = 160;
/** Solo side-margin score and banner blocks are at most 160 pt wide. */
const SIDE_BLOCK_MAX_W_PT = 160;

/** A score pop is drawn 72 u wide and 36 u tall, in court units. */
export const POP_W_U = 72;
export const POP_H_U = 36;
/** On a court that fills its ends, the pops sit in the surf band at y = 576 u (Seat 0) or 24 u (Seat 1). */
export const SURF_POP_Y: readonly [number, number] = [576, 24];
/** The surf-band pop follows the splash, clamped to x in [44, 316] u. */
export const POP_X_MIN = 44;
export const POP_X_MAX = 316;
/** A pop that a live ball blocks shifts to the opposite lane at x = 56 u or 304 u. */
export const POP_LANES: readonly [number, number] = [56, 304];

export type BeachMode = 'solo' | 'together';

/** Safe insets in pt. The court arithmetic uses top and bottom; left and right only keep the HUD off a notch. */
export type BeachInsets = {
  readonly top: number;
  readonly bottom: number;
  readonly left?: number;
  readonly right?: number;
};

export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** A HUD item's screen bounds (already rotated) and how far its content turns clockwise. */
export type HudPlacement = Rect & { readonly rotation: 0 | 90 | 180 };

/**
 * Which framing rule applies. The solo top bar is used for solo portrait and iPads, the end pad for
 * two-player portrait and iPads, and the side HUD for short phone landscape in either mode.
 */
export type BeachLayout = 'top-bar' | 'end-pad' | 'side-hud';

export type SeatClearance = {
  /** The paddle centre's screen y (pt). */
  readonly paddleY: number;
  /** The beach between the court's end and the safe edge (or the solo top bar) in pt. */
  readonly endGap: number;
  /** The court length from the court's end to the paddle centre (65 u) in pt. */
  readonly paddleInset: number;
  /** The paddle centre's distance from the bottom safe edge (Seat 0) or the top safe edge or bar (Seat 1). */
  readonly clearance: number;
};

export type BeachHud = {
  /** The solo top bar strictly above the court, or null when there is none. */
  readonly topBar: Rect | null;
  /** The left and right beach margins outside the drawn ball's reach on short landscape, or null. */
  readonly sideMargins: { readonly left: Rect; readonly right: Rect } | null;
  /** The two-player right beach rail column that holds Pause and both scores, or null in solo. */
  readonly rail: Rect | null;
  readonly pause: HudPlacement;
  /** Back to the map, shown in solo only (two players reach it from the Pause sheet). */
  readonly back: HudPlacement | null;
  /** The Solo Endless Finish button's place, or null in two-player mode. */
  readonly finish: HudPlacement | null;
  readonly scores: { readonly seat0: HudPlacement; readonly seat1: HudPlacement };
  /**
   * Counting Coast's "Count +2" or "Count +5" subtitle, always strictly outside the court. In the solo top bar it
   * shares the row under the scores with Match point, and the two take turns there. No other level draws it.
   */
  readonly count: HudPlacement;
  /** Every place the Match point banner is drawn, always strictly outside the court. */
  readonly matchPoint: readonly HudPlacement[];
};

export type BeachFraming = {
  readonly width: number;
  readonly height: number;
  readonly insets: Required<BeachInsets>;
  readonly mode: BeachMode;
  readonly layout: BeachLayout;
  /** The screen height kept above and below the court's fitting box (pt). */
  readonly topReserved: number;
  readonly bottomReserved: number;
  readonly availW: number;
  readonly availH: number;
  /** Whether the two-player right beach rail had to be reserved because symmetric framing left too little. */
  readonly railReserved: boolean;
  /** Points per court unit. */
  readonly scale: number;
  /** The 360 x 600 court on screen (pt). */
  readonly court: Rect;
  readonly leftMargin: number;
  readonly rightMargin: number;
  /** How far the drawn ball can reach past the court's side edge, 8.24 u in pt. */
  readonly overhang: number;
  /** The right beach margin two players need: 44 + 4 + 4 + 8.24 u in pt. */
  readonly railNeeded: number;
  /** The free beach between the court's ends and the safe edge (or solo top bar) in pt. */
  readonly topFree: number;
  readonly bottomFree: number;
  readonly seat0: SeatClearance;
  readonly seat1: SeatClearance;
  readonly hud: BeachHud;
  /** Full-bleed orthographic camera bounds in court units: the whole screen, court included. */
  readonly view: { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number };
};

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const place = (r: Rect, rotation: 0 | 90 | 180 = 0): HudPlacement => ({ ...r, rotation });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const nonNegative = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);

/** The right margin two players need for a court drawn at `scale` pt per unit. */
export function railNeededAt(scale: number): number {
  return CONTROL_PT + 2 * CLEAR_PT + BALL_OVERHANG_U * scale;
}

/**
 * The framing for one screen size, safe insets and mode. It follows the spec's rules in order: the
 * solo top bar, the two-player end pad with the right beach rail, and the short-landscape side HUD.
 */
export function beachFraming(width: number, height: number, insets: BeachInsets, mode: BeachMode): BeachFraming {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const safe: Required<BeachInsets> = {
    top: nonNegative(insets.top),
    bottom: nonNegative(insets.bottom),
    left: nonNegative(insets.left),
    right: nonNegative(insets.right),
  };
  const layout: BeachLayout = w > h && h <= SHORT_LANDSCAPE_MAX_H ? 'side-hud' : mode === 'solo' ? 'top-bar' : 'end-pad';

  let topReserved: number;
  let bottomReserved: number;
  if (layout === 'top-bar') {
    topReserved = safe.top + TOP_BAR_PT;
    bottomReserved = Math.max(safe.bottom, MIN_BOTTOM_PT);
  } else if (layout === 'end-pad') {
    topReserved = bottomReserved = Math.max(safe.top, safe.bottom, MIN_END_PAD_PT);
  } else {
    topReserved = bottomReserved = Math.max(safe.top, safe.bottom);
  }
  const availW = Math.max(1, w - 2 * SIDE_PAD_PT);
  const availH = Math.max(1, h - topReserved - bottomReserved);

  let scale = Math.min(availW / COURT_W, availH / COURT_H);
  let courtW = COURT_W * scale;
  let left = (w - courtW) / 2;
  let railReserved = false;
  if (mode === 'together' && w - left - courtW < railNeededAt(scale)) {
    // Symmetric framing leaves too little beach on the right, so the layout reserves the rail.
    railReserved = true;
    const byWidth = (w - RAIL_FIXED_PT) / (COURT_W + BALL_OVERHANG_U);
    const byHeight = availH / COURT_H;
    scale = Math.max(1e-6, Math.min(byWidth, byHeight));
    courtW = COURT_W * scale;
    if (byWidth <= byHeight) {
      // A width-limited court sits 8 pt from the left edge and the rail takes the rest.
      left = SIDE_PAD_PT;
    } else {
      // A height-limited court is centred in the screen less one 44 pt rail column, which puts the
      // iPad mini 6 portrait court at 24.5 pt left and 68.5 pt right. If that still left too little
      // rail, the court would move left until the rail fits.
      left = (w - CONTROL_PT - courtW) / 2;
      left = Math.min(left, w - courtW - railNeededAt(scale));
    }
  }
  const courtH = COURT_H * scale;
  const top = topReserved + (availH - courtH) / 2;
  const court = rect(left, top, courtW, courtH);
  const courtRight = left + courtW;
  const courtBottom = top + courtH;
  const overhang = BALL_OVERHANG_U * scale;

  const seat0Y = top + PADDLE_Y[0] * scale;
  const seat1Y = top + PADDLE_Y[1] * scale;
  const bottomEdge = h - safe.bottom;
  const topEdge = layout === 'top-bar' ? topReserved : safe.top;
  const seat0: SeatClearance = {
    paddleY: seat0Y,
    endGap: bottomEdge - courtBottom,
    paddleInset: (COURT_H - PADDLE_Y[0]) * scale,
    clearance: bottomEdge - seat0Y,
  };
  const seat1: SeatClearance = {
    paddleY: seat1Y,
    endGap: top - topEdge,
    paddleInset: PADDLE_Y[1] * scale,
    clearance: seat1Y - topEdge,
  };

  const base = {
    width: w, height: h, insets: safe, mode, layout, topReserved, bottomReserved, availW, availH,
    railReserved, scale, court, leftMargin: left, rightMargin: w - courtRight, overhang,
    railNeeded: railNeededAt(scale), topFree: top - topEdge, bottomFree: bottomEdge - courtBottom,
    seat0, seat1,
    view: { left: -left / scale, right: (w - left) / scale, top: -top / scale, bottom: (h - top) / scale },
  };
  return { ...base, hud: layoutHud(base) };
}

type FramingBase = Omit<BeachFraming, 'hud'>;

function layoutHud(f: FramingBase): BeachHud {
  const { width: w, height: h, insets: safe, court, overhang } = f;
  const courtRight = court.x + court.width;
  const courtBottom = court.y + court.height;
  const innerLeft = safe.left + CLEAR_PT;
  const innerRight = w - safe.right - CLEAR_PT;
  // Anything beside the court starts past the drawn ball's reach plus the 4 pt clearance.
  const railX = courtRight + overhang + CLEAR_PT;
  const leftLimit = court.x - overhang - CLEAR_PT;

  if (f.layout === 'top-bar') {
    const bar = rect(0, safe.top, w, TOP_BAR_PT);
    const y = safe.top;
    const back = rect(Math.max(SIDE_PAD_PT, safe.left + CLEAR_PT), y, CONTROL_PT, CONTROL_PT);
    const pause = rect(Math.min(w - SIDE_PAD_PT, innerRight) - CONTROL_PT, y, CONTROL_PT, CONTROL_PT);
    const finish = rect(pause.x - SIDE_PAD_PT - FINISH_W_PT, y, FINISH_W_PT, CONTROL_PT);
    const midX = back.x + back.width + SIDE_PAD_PT;
    const midW = Math.max(0, finish.x - SIDE_PAD_PT - midX);
    // The score line fills the top 26 pt of the bar's middle and Match point the 18 pt under it.
    const scoreH = 26;
    const under = place(rect(midX, y + scoreH, midW, CONTROL_PT - scoreH));
    return {
      topBar: bar,
      sideMargins: null,
      rail: null,
      pause: place(pause),
      back: place(back),
      finish: place(finish),
      scores: {
        seat0: place(rect(midX, y, midW / 2, scoreH)),
        seat1: place(rect(midX + midW / 2, y, midW / 2, scoreH)),
      },
      count: under,
      matchPoint: [under],
    };
  }

  const sideMargins = f.layout === 'side-hud'
    ? {
      left: rect(innerLeft, safe.top, Math.max(0, leftLimit - innerLeft), h - safe.top - safe.bottom),
      right: rect(railX, safe.top, Math.max(0, innerRight - railX), h - safe.top - safe.bottom),
    }
    : null;

  if (f.mode === 'solo') {
    // Solo short landscape spreads the top bar into the side margins: Back and the scores on the
    // left, and Pause, Finish and Match point on the right.
    const margins = sideMargins!;
    const y = safe.top + SIDE_PAD_PT;
    const back = rect(margins.left.x, y, CONTROL_PT, CONTROL_PT);
    const pause = rect(innerRight - CONTROL_PT, y, CONTROL_PT, CONTROL_PT);
    const finish = rect(innerRight - FINISH_W_PT, pause.y + CONTROL_PT + SIDE_PAD_PT, FINISH_W_PT, CONTROL_PT);
    const leftW = Math.min(SIDE_BLOCK_MAX_W_PT, margins.left.width);
    const rightW = Math.min(SIDE_BLOCK_MAX_W_PT, margins.right.width);
    const scoreY = back.y + CONTROL_PT + SIDE_PAD_PT;
    return {
      topBar: null,
      sideMargins,
      rail: null,
      pause: place(pause),
      back: place(back),
      finish: place(finish),
      scores: {
        seat0: place(rect(margins.left.x, scoreY, leftW, CONTROL_PT)),
        seat1: place(rect(margins.left.x, scoreY + CONTROL_PT + CLEAR_PT, leftW, CONTROL_PT)),
      },
      count: place(rect(margins.left.x, scoreY + 2 * (CONTROL_PT + CLEAR_PT), leftW, COUNT_H_PT)),
      matchPoint: [place(rect(innerRight - rightW, finish.y + CONTROL_PT + SIDE_PAD_PT, rightW, BANNER_H_PT))],
    };
  }

  // Two players: Pause and the 90 degree rotated scores sit in one 44 pt column just past the drawn
  // ball's reach on the right, centred on the screen. In portrait they fit between 40% and 60% of the
  // screen height; on short landscape screens each score keeps at least 32 pt of length, so they reach a
  // little past that band.
  const rail = rect(railX, safe.top, CONTROL_PT, h - safe.top - safe.bottom);
  const pause = rect(railX, h / 2 - CONTROL_PT / 2, CONTROL_PT, CONTROL_PT);
  const scoreLen = Math.max(SCORE_MIN_LEN_PT, (0.2 * h - CONTROL_PT - 2 * CLEAR_PT) / 2);
  const seat1Score = rect(railX, pause.y - CLEAR_PT - scoreLen, CONTROL_PT, scoreLen);
  const seat0Score = rect(railX, pause.y + CONTROL_PT + CLEAR_PT, CONTROL_PT, scoreLen);

  // Counting Coast's subtitle turns with the scores, just past Seat 1's score in the same column.
  const countLen = Math.max(0, Math.min(COUNT_LEN_PT, seat1Score.y - 2 * CLEAR_PT - safe.top));
  const count = place(rect(railX, seat1Score.y - CLEAR_PT - countLen, CONTROL_PT, countLen), 90);

  let matchPoint: HudPlacement[];
  const bandNeed = BANNER_H_PT + 2 * CLEAR_PT;
  if (f.topFree >= bandNeed && f.bottomFree >= bandNeed) {
    // Phone portrait has free beach at both ends: one upright banner for Seat 0 below the court and
    // one turned 180 degrees for Seat 1 above it.
    const bannerW = Math.min(BANNER_MAX_W_PT, court.width);
    const bx = court.x + (court.width - bannerW) / 2;
    matchPoint = [
      place(rect(bx, courtBottom + CLEAR_PT, bannerW, BANNER_H_PT), 0),
      place(rect(bx, court.y - CLEAR_PT - BANNER_H_PT, bannerW, BANNER_H_PT), 180),
    ];
  } else {
    const ribbonLen = Math.min(RIBBON_MAX_LEN_PT, h - safe.top - safe.bottom - 2 * CLEAR_PT);
    if (leftLimit - innerLeft >= CONTROL_PT) {
      // A wide enough left beach margin holds the ribbon beside the court, centred on the screen.
      matchPoint = [place(rect(leftLimit - CONTROL_PT, h / 2 - ribbonLen / 2, CONTROL_PT, ribbonLen), 90)];
    } else {
      // Otherwise the ribbon shares the right rail column, under Seat 0's score.
      const y0 = seat0Score.y + seat0Score.height + SIDE_PAD_PT;
      const len = Math.max(0, Math.min(ribbonLen, h - safe.bottom - CLEAR_PT - y0));
      matchPoint = [place(rect(railX, y0, CONTROL_PT, len), 90)];
    }
  }

  return {
    topBar: null,
    sideMargins,
    rail,
    pause: place(pause),
    back: null,
    finish: null,
    scores: { seat0: place(seat0Score, 90), seat1: place(seat1Score, 90) },
    count,
    matchPoint,
  };
}

/** A court point (u) on screen (pt). */
export function courtToScreen(f: BeachFraming, x: number, y: number): { x: number; y: number } {
  return { x: f.court.x + x * f.scale, y: f.court.y + y * f.scale };
}

/** A screen point (pt), such as a touch, in court units. */
export function screenToCourt(f: BeachFraming, x: number, y: number): { x: number; y: number } {
  return { x: (x - f.court.x) / f.scale, y: (y - f.court.y) / f.scale };
}

/** True when two rectangles share any area; touching edges do not count. */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Grows a rectangle by `by` pt on every side. */
export function inflate(r: Rect, by: number): Rect {
  return rect(r.x - by, r.y - by, r.width + 2 * by, r.height + 2 * by);
}

/** A live ball's logical centre in court units. */
export type LiveBall = { readonly x: number; readonly y: number };

/**
 * True when a screen rectangle stays clear of a live ball's clearance circle: the spec's 22 u circle,
 * widened to the drawn ball's full 22.24 u reach, clipped at both goal lines because the ball is
 * drawn under the HUD and the splash replaces it past the goal.
 */
export function clearOfBall(f: BeachFraming, r: Rect, ball: LiveBall): boolean {
  const radius = Math.max(LIVE_CLEAR_U, RENDERED_REACH_U) * f.scale;
  const c = courtToScreen(f, ball.x, ball.y);
  const y0 = Math.max(r.y, f.court.y);
  const y1 = Math.min(r.y + r.height, f.court.y + f.court.height);
  if (y1 <= y0) return true;
  const nx = clamp(c.x, r.x, r.x + r.width);
  const ny = clamp(c.y, y0, y1);
  return Math.hypot(c.x - nx, c.y - ny) >= radius;
}

export type ScorePopRequest = {
  /** The end that was scored on: Seat 0's end at the bottom or Seat 1's at the top. */
  readonly seat: 0 | 1;
  /** The splash's x in court units. */
  readonly splashX: number;
};

export type ScorePopPlacement =
  | {
    readonly kind: 'show';
    readonly rect: Rect;
    readonly rotation: 0 | 180;
    /** Where it landed: the outer beach band, the surf band, the opposite lane or a side margin. */
    readonly where: 'end-band' | 'surf' | 'lane' | 'margin';
  }
  | { readonly kind: 'defer' };

/**
 * Where a score pop draws this frame. Call it every frame with every live ball: it puts the pop in
 * the outer beach band past the court's end when that band has room, otherwise in the surf band at
 * the splash, then in the clear opposite lane, then in a free side margin, and otherwise defers
 * until the live balls have moved clear. It never returns a place that covers a live ball or a HUD
 * item, and the pop is drawn with `pointerEvents: "none"`.
 */
export function placeScorePop(f: BeachFraming, request: ScorePopRequest, liveBalls: readonly LiveBall[]): ScorePopPlacement {
  const { seat } = request;
  const s = f.scale;
  const popW = POP_W_U * s;
  const popH = POP_H_U * s;
  const rotation: 0 | 180 = f.mode === 'together' && seat === 1 ? 180 : 0;
  const anchorX = clamp(Number.isFinite(request.splashX) ? request.splashX : COURT_W / 2, POP_X_MIN, POP_X_MAX);
  // Match point is staggered after the pop in time, so the pop only keeps clear of the controls and scores.
  const hudRects = hudControls(f.hud);
  const safeTop = f.layout === 'top-bar' ? f.topReserved : f.insets.top;
  const safeBottom = f.height - f.insets.bottom;

  const fits = (r: Rect) =>
    r.x >= f.insets.left + CLEAR_PT - 1e-9 && r.x + r.width <= f.width - f.insets.right - CLEAR_PT + 1e-9
    && r.y >= safeTop - 1e-9 && r.y + r.height <= safeBottom + 1e-9;
  const clear = (r: Rect) =>
    liveBalls.every((b) => clearOfBall(f, r, b)) && hudRects.every((hud) => !rectsOverlap(inflate(hud, CLEAR_PT), r));

  const candidates: { rect: Rect; where: 'end-band' | 'surf' | 'lane' | 'margin' }[] = [];
  const centreX = (xu: number) => f.court.x + xu * s - popW / 2;
  const free = seat === 0 ? f.bottomFree : f.topFree;
  if (free >= popH + 2 * CLEAR_PT) {
    const y = seat === 0 ? f.court.y + f.court.height + CLEAR_PT : f.court.y - CLEAR_PT - popH;
    candidates.push({ rect: rect(centreX(anchorX), y, popW, popH), where: 'end-band' });
  } else {
    const y = f.court.y + SURF_POP_Y[seat] * s - popH / 2;
    candidates.push({ rect: rect(centreX(anchorX), y, popW, popH), where: 'surf' });
    const lanes = anchorX < COURT_W / 2 ? [POP_LANES[1], POP_LANES[0]] : [POP_LANES[0], POP_LANES[1]];
    for (const lane of lanes) candidates.push({ rect: rect(centreX(lane), y, popW, popH), where: 'lane' });
    const marginY = clamp(y, safeTop + CLEAR_PT, safeBottom - CLEAR_PT - popH);
    candidates.push({ rect: rect(f.court.x - f.overhang - CLEAR_PT - popW, marginY, popW, popH), where: 'margin' });
    candidates.push({ rect: rect(f.court.x + f.court.width + f.overhang + CLEAR_PT, marginY, popW, popH), where: 'margin' });
  }
  for (const c of candidates) {
    if (fits(c.rect) && clear(c.rect)) return { kind: 'show', rect: c.rect, rotation, where: c.where };
  }
  return { kind: 'defer' };
}

/** Every HUD control and score rectangle in one list, without the Match point banner. */
export function hudControls(hud: BeachHud): Rect[] {
  const items: Rect[] = [hud.pause, hud.scores.seat0, hud.scores.seat1];
  if (hud.back) items.push(hud.back);
  if (hud.finish) items.push(hud.finish);
  return items;
}
