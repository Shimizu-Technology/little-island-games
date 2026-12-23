/**
 * World 1's orders (spec-tall-order: "Orders, points and stars", row W1; design note order p1.01, section 1). Each
 * order is one kind of fruit, and only that kind falls. The plan decides each order's length when its card shows, on the
 * plan clock, and the round takes it from the plan.
 */
import { catchLine, spawnBottom } from './camera';
import type { FruitKind } from './levels';
import { FALL_SPEED, ticks, TICKS_PER_SECOND } from './tuning';

/** No order longer than this starts in the last END_CAP_SECONDS before the round's last drop. */
export const END_CAP_LENGTH = 2;
export const END_CAP_SECONDS = 10;
export const END_CAP_TICKS = ticks(END_CAP_SECONDS);

/**
 * The most plan ticks between two drops in a World 1 round. Once the level's pace has passed, the next drop waits only
 * while every fruit the card still needs is falling; the last of them lands within one fall from the top of the
 * playfield to the catch line (at most 1 H), and that landing either finishes the card or misses, and either way the
 * next drop goes on that tick. One tick more covers the crossing's rounding.
 */
export const longestDropGap = (paceTicks: number, fall = FALL_SPEED) =>
  Math.max(paceTicks, Math.ceil((TICKS_PER_SECOND * (spawnBottom(0) - catchLine(0))) / fall) + 1);

/**
 * How many fruit an order needs when its card shows on plan tick `start`. The round's last drop comes after the window
 * less one longest gap, so an order that shows from END_CAP_SECONDS plus that gap before the window ends is cut to
 * END_CAP_LENGTH: none longer can start in the last 10 s before the last drop, whatever is caught or missed.
 */
export function orderNeed(length: number, start: number, windowTicks: number | null, paceTicks: number, fall = FALL_SPEED): number {
  if (windowTicks === null || start < windowTicks - END_CAP_TICKS - longestDropGap(paceTicks, fall)) return length;
  return Math.min(length, END_CAP_LENGTH);
}

/** The card on screen: its order number, its one kind, how many it needs and how many it has. */
export type Card = { index: number; kind: FruitKind; need: number; got: number };

/**
 * A World 1 fruit judged as it lands: every fruit World 1 drops is needed. A kind the card on screen needs now ticks it
 * (+1). Any other needed fruit, one whose order is finished or whose place another fruit already filled, stacks as a
 * plain catch (+1) and ticks nothing. A fruit dropped as needed never costs points.
 */
export function landing(card: Pick<Card, 'kind' | 'need' | 'got'>, kind: FruitKind): { ticks: boolean; points: 1 } {
  return { ticks: kind === card.kind && card.got < card.need, points: 1 };
}
