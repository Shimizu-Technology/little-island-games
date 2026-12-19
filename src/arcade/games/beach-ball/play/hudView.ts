/**
 * What the drawn HUD shows right now, worked out from the engine's state and the court's framing alone
 * (spec-beach-ball: "Live-ball-clear score pops & staggered Match point placement"). It decides nothing:
 * the scores, the pops, the ribbon, Bibi's tired moments and the winner all come from the rules, every time
 * window is read from the engine's own tick clocks, and every fixed place comes from framing.ts.
 *
 * Nothing drawn here ever grows past its own rectangle, because every scale stays at or under 1, so the
 * rectangles are the rendered bounds that the live-ball fixtures check.
 */
import { bibiTired } from './bibi';
import { breathView, ribbonShown, latestBreath } from './breath';
import { BREATH_TICKS, PARTY_TICKS, POP_TICKS, RIBBON_TICKS, TICKS_PER_SECOND } from './constants';
import type { Seat } from './controls';
import {
  clearOfBall, placeScorePop, rectsOverlap, COURT_H, POP_LANES,
  type BeachFraming, type HudPlacement, type LiveBall, type Rect,
} from './framing';
import type { Court } from './court';
import { courtOf, isBibi, live, type BeachPlayState } from './state';

/** How strongly a brief overlay shows. Reduce Motion uses only the opacity, so it fades in place. */
export type Showing = { readonly opacity: number; readonly scale: number };
export type DrawnPop = Showing & {
  /** This stays the same for one point, and is new for the ball's next one. */
  readonly id: string;
  readonly value: number;
  /** The seat that won the point. The pop itself shows at the end the ball left through. */
  readonly scorer: Seat;
  readonly place: HudPlacement;
};
export type DrawnBanner = Showing & {
  readonly winner: Seat;
  /** The banner facing Seat 0, and then the one facing Seat 1 when two people play. */
  readonly places: readonly HudPlacement[];
};
export type DrawnHud = {
  /** Each side's score as the scoreboard shows it: Counting Coast's are the running skip-count totals. */
  readonly points: readonly [number, number];
  /** How much each point adds to the scoreboard: 2 or 5 in Counting Coast, and 1 everywhere else. */
  readonly countBy: Court['countBy'];
  readonly pops: readonly DrawnPop[];
  readonly ribbon: Showing | null;
  /** Where "Phew!" shows while Bibi is tired, or null while she is fresh or live balls leave it no clear place. */
  readonly phew: Rect | null;
  readonly banner: DrawnBanner | null;
};

/** The overlays fade in and out over these times, inside their own windows. */
const FADE_IN = 0.08;
const FADE_OUT = 0.15;
/** A pop and a banner grow to full size over this time, from this share of it. */
const GROW = 0.15;
const GROW_FROM = 0.7;
/** The ribbon pulses twice in its window, each time shrinking by this share and coming back. */
const PULSES = 2;
const PULSE_DEPTH = 0.08;

const round = (v: number, step: number) => Math.round(v / step) * step;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const seconds = (ticks: number) => ticks / TICKS_PER_SECOND;
const fade = (t: number, length: number) => round(clamp(Math.min((t + 0.02) / FADE_IN, (length - t) / FADE_OUT), 0, 1), 0.05);
const grow = (t: number, length: number): Showing => ({ opacity: fade(t, length), scale: round(GROW_FROM + (1 - GROW_FROM) * clamp(t / GROW, 0, 1), 0.01) });

/** "Phew!" is 84 u wide and 40 u tall, in the surf behind Bibi's paddle. */
const PHEW_W = 84;
const PHEW_H = 40;
const PHEW_Y = 28;
/** It stands in the lane nearest her paddle that no live ball crosses. */
const PHEW_LANES = [50, 115, 180, 245, 310] as const;

/** A banner is 72 u tall, kept between 40 and 88 pt, and at most 420 pt wide. */
const BANNER_H = 72;
const BANNER_MIN_PT = 40;
const BANNER_MAX_PT = 88;
const BANNER_MAX_W = 420;
const BANNER_SIDE = 8;
/** The banner's middle for the player at the bottom: the first height clear of a ball still on the court. */
const BANNER_Y = [400, 338, 462] as const;

/** A live ball's place on the court, for every ball the board draws that is not in a breath or dropping in. */
const liveBalls = (s: BeachPlayState): LiveBall[] => s.balls.filter(live).map((b) => ({ x: b.x, y: b.y }));

/** A court rectangle (u, by its middle) on screen (pt). */
const around = (f: BeachFraming, x: number, y: number, width: number, height: number): Rect => ({
  x: f.court.x + (x - width / 2) * f.scale, y: f.court.y + (y - height / 2) * f.scale, width: width * f.scale, height: height * f.scale,
});

/**
 * The pop ball `index` shows and the ticks since its point, or null. A breath has its pop everywhere. The
 * celebration replaces the winning ball's breath, so only Counting Coast shows that last pop, on the
 * celebration's own clock: the count reaches 10 or 25 with a "+2" or "+5" like every other point.
 */
function popOf(s: BeachPlayState, index: number): { value: number; scorer: Seat; since: number } | null {
  const b = s.balls[index],
    { pop, scorer } = breathView(s, index),
    { countBy } = courtOf(s);
  if (pop !== null && scorer !== null) return { value: pop, scorer, since: BREATH_TICKS - b.wait };
  const since = PARTY_TICKS - s.party;
  if (countBy === 1 || s.phase !== 'celebrate' || b.point === null || since >= POP_TICKS) return null;
  return { value: countBy, scorer: b.point.seat, since };
}

/**
 * The score pops. Each one is placed afresh on every frame by framing.ts's shift-or-defer rule, at the end
 * its ball left through. Two balls can leave through one end within 0.85 s, so the later pop also takes
 * another lane when it would cover the first one's.
 */
function popsOf(s: BeachPlayState, f: BeachFraming, balls: readonly LiveBall[]): DrawnPop[] {
  const pops: DrawnPop[] = [];
  // The older point has the shorter wait left. It is placed first, so a newer pop never moves it.
  const order = s.balls.map((_, i) => i).sort((i, j) => s.balls[i].wait - s.balls[j].wait);
  order.forEach((i) => {
    const b = s.balls[i],
      pop = popOf(s, i);
    if (pop === null || b.point === null) return;
    const { value, scorer } = pop,
      seat: Seat = scorer === 0 ? 1 : 0;
    for (const splashX of [b.point.x, ...POP_LANES, 180]) {
      const at = placeScorePop(f, { seat, splashX }, balls);
      if (at.kind === 'defer') return;
      if (pops.some((p) => rectsOverlap(p.place, at.rect))) continue;
      pops.push({ id: `${i}-${b.goals}`, value, scorer, place: { ...at.rect, rotation: at.rotation }, ...grow(seconds(pop.since), seconds(POP_TICKS)) });
      return;
    }
  });
  return pops;
}

/** The Match point ribbon, through the window the rules give it. */
function ribbonOf(s: BeachPlayState): Showing | null {
  if (!ribbonShown(s)) return null;
  const t = seconds(BREATH_TICKS - s.balls[latestBreath(s.balls)!].wait - RIBBON_TICKS),
    length = seconds(BREATH_TICKS - RIBBON_TICKS);
  return { opacity: fade(t, length), scale: round(1 - (PULSE_DEPTH * (1 - Math.cos((2 * Math.PI * PULSES * t) / length))) / 2, 0.01) };
}

function phewOf(s: BeachPlayState, f: BeachFraming, balls: readonly LiveBall[]): Rect | null {
  if (s.phase !== 'play' || !isBibi(s, 1) || !bibiTired(s.bibi)) return null;
  const x = s.paddles[1].x,
    lanes = [...PHEW_LANES].sort((a, b) => Math.abs(a - x) - Math.abs(b - x));
  for (const lane of lanes) {
    const r = around(f, lane, PHEW_Y, PHEW_W, PHEW_H);
    if (balls.every((b) => clearOfBall(f, r, b))) return r;
  }
  return null;
}

/** The match-end banners, upright for Seat 0 and turned to face Seat 1 when two people play. */
function bannerOf(s: BeachPlayState, f: BeachFraming, balls: readonly LiveBall[]): DrawnBanner | null {
  if (s.phase !== 'celebrate' || s.winner === null) return null;
  const width = Math.min(BANNER_MAX_W, f.court.width - 2 * BANNER_SIDE),
    height = clamp(BANNER_H * f.scale, BANNER_MIN_PT, BANNER_MAX_PT);
  const at = (seat: Seat): HudPlacement => {
    const rects = BANNER_Y.map((y) => around(f, 180, seat === 0 ? y : COURT_H - y, width / f.scale, height / f.scale));
    return { ...(rects.find((r) => balls.every((b) => clearOfBall(f, r, b))) ?? rects[0]), rotation: seat === 0 ? 0 : 180 };
  };
  return { winner: s.winner, places: s.mode === 'together' ? [at(0), at(1)] : [at(0)], ...grow(seconds(PARTY_TICKS - s.party), seconds(PARTY_TICKS)) };
}

/** The drawn HUD for this state, or only its scores before the board has been framed. */
export function drawnHud(s: BeachPlayState, f: BeachFraming | null): DrawnHud {
  const { countBy } = courtOf(s),
    points: [number, number] = [s.points[0] * countBy, s.points[1] * countBy];
  if (!f) return { points, countBy, pops: [], ribbon: null, phew: null, banner: null };
  const balls = liveBalls(s);
  return { points, countBy, pops: popsOf(s, f, balls), ribbon: ribbonOf(s), phew: phewOf(s, f, balls), banner: bannerOf(s, f, balls) };
}

/** True when two HUDs, or any two parts of them, would draw the same thing. */
export function sameDrawn(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && sameDrawn((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
