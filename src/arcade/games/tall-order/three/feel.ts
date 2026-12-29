/**
 * Tall Order's catch feel, drawing only (order p1.11; spec-tall-order L116, L135, L186, L189). Pure: no React and no
 * three, so the board, the 3D beach and the tests share it. None of it is a rule: the engine judges, scores and bends the
 * tower; this only says how a moment looks and feels.
 *
 * - **A catch** pops a "+1" just above where the fruit was caught, rising a little as it fades, and gives a light tap.
 *   It rides sideways with the tower top as the tray moves (order p1.18), while the caught fruit sinks into its place
 *   under it (three/alive.ts).
 * - **A finished order** is tied off with its leaf ribbon (drawn by the board and the beach) and gives a vibration.
 * - **Misses and bounces** give no vibration.
 * - **An unneeded fruit** bounces off the tower top: it hops up and away from the Islander's side and falls out of the
 *   picture, as the tower top wobbles. A tower of one or two fruit wobbles only away from the Islander's face, so the
 *   fruit beside the face never lean toward it by more than the tower does (design note order p1.01, section 6).
 * - **Reduce Motion** keeps the "+1" from rising or popping (it still fades, and still rides with the tower top), and
 *   drops the settle's bounce.
 */
import type { Feel } from '../../../../components/feel';
import { catchLine } from '../order/camera';
import { bounceWobble, type FreeBounce } from '../order/free';
import type { OrderState } from '../order/engine';
import { FACE_FRUIT, pieceOffsets, type TowerSettle } from '../order/tower';
import { SETTLE_DROP } from './alive';
import { FRUIT_SIZE, ticks, TICKS_PER_SECOND } from '../order/tuning';
import { ENVELOPE_WIDTH, ISLANDER_SIDE } from './view';

/** What a catch shows over the tower top. */
export const PLUS_TEXT = '+1';
/** How long the "+1" shows, how far it rises meanwhile (none under Reduce Motion), and its pop from this size to 1. */
export const PLUS_SECONDS = 0.6, PLUS_RISE = 0.05, PLUS_POP = 1.25, PLUS_POP_SECONDS = 0.15;
/** It shows this far above the catch line, in H. */
export const PLUS_ABOVE = 0.03;

export type PlusPop = { readonly x: number; readonly y: number; readonly scale: number; readonly opacity: number };
/**
 * The "+1" for the last catch on this tick: where (x from the envelope's middle, y above the tray's line, both in H), its
 * size and how faded it is. It stands over the tower top (`topX`, where the top fruit is drawn now; by default where it
 * landed), just above where the fruit was caught: SETTLE_DROP over the line it raised. Null once it has gone.
 */
export function plusPop(settle: TowerSettle | null, height: number, tick: number, reduceMotion: boolean, topX = settle?.x ?? 0): PlusPop | null {
  if (!settle || height === 0) return null;
  const t = (tick - settle.at) / TICKS_PER_SECOND;
  if (t < 0 || t >= PLUS_SECONDS) return null;
  const u = t / PLUS_SECONDS, opacity = 1 - u * u, over = catchLine(height) + SETTLE_DROP + PLUS_ABOVE;
  if (reduceMotion) return { x: topX, y: over, scale: 1, opacity };
  const pop = t < PLUS_POP_SECONDS ? PLUS_POP + (1 - PLUS_POP) * (t / PLUS_POP_SECONDS) : 1;
  return { x: topX, y: over + PLUS_RISE * (1 - (1 - u) * (1 - u)), scale: pop, opacity };
}

/** Where the tower top is drawn across the screen on this tick (H from the envelope's middle): its bent place and wobble. */
export function towerTopX(s: Pick<OrderState, 'bend' | 'tick' | 'tray' | 'height' | 'free' | 'number'>): number {
  const bent = pieceOffsets(s.bend, s.tick, s.tray.x);
  return s.tray.x + (bent.length ? bent[bent.length - 1] : 0) + towerWobble(s.height, s.free?.bounce ?? s.number?.bounce ?? null, s.tick);
}

/**
 * The vibration for what changed between two looks at the round: a finished order's (it outranks the catch that finished
 * it), a catch's light tap, or none (a miss, a bounce, nothing new).
 */
export function catchFeel(before: { height: number; orders: number }, after: { height: number; orders: number }): Feel | null {
  if (after.orders > before.orders) return 'success';
  if (after.height > before.height) return 'tap';
  return null;
}

/** The tower top's sideways wobble after a bounce: a short tower's only away from the Islander's face. */
export function towerWobble(height: number, bounce: FreeBounce | null, tick: number): number {
  const w = bounceWobble(bounce, tick);
  return height <= FACE_FRUIT && w * ISLANDER_SIDE > 0 ? 0 : w;
}

/** A bounced fruit's hop: how long it shows, its first rise speed (H/s), the pull back down (H/s²) and how far it goes aside. */
export const HOP_SECONDS = 0.7, HOP_UP = 0.6, HOP_PULL = 3, HOP_ASIDE = 0.1;
/** It stays inside the play envelope. */
const HOP_MOST_X = ENVELOPE_WIDTH / 2 - FRUIT_SIZE / 2;
/**
 * Where a bounced fruit's middle is on this tick (x from the envelope's middle, y above the tray's line, in H), hopping
 * off the top of the tower it landed on and away from the Islander's side; null once it has fallen out of the picture.
 */
export function bounceHop(b: FreeBounce | null, tick: number): { x: number; y: number } | null {
  if (!b) return null;
  const since = tick - b.at;
  if (since < 0 || since >= ticks(HOP_SECONDS)) return null;
  const t = since / TICKS_PER_SECOND, u = t / HOP_SECONDS;
  const x = Math.max(-HOP_MOST_X, Math.min(HOP_MOST_X, b.x - ISLANDER_SIDE * HOP_ASIDE * u));
  return { x, y: catchLine(b.on) + FRUIT_SIZE / 2 + HOP_UP * t - (HOP_PULL / 2) * t * t };
}
