/**
 * Number Splash's pure rules, shared by the engine, its proofs and the planning bot (spec-fruit-splash: "Number
 * Splash"): where a bubble is on any tick, and which number the next bubble carries.
 *
 * **How a bubble floats.** It starts with its top at the waterline under its place, rises at its speed to its place's
 * hover height, hovers there 4 s, and sinks at the same speed until its top is under the waterline again. Its place
 * is worked out from the tick it started rising, never stepped, so it is the same however time is cut. Its size and
 * speed are Helper's or not, fixed when it starts rising: a switch changes the next bubble, never one already up.
 *
 * **Which number rises (the way forward).** A bubble *fits* when its number is no more than what's left of the target.
 * When a place rises:
 *
 * - if any bubble already in view fits, the new one carries a number drawn from the band's fruit range;
 * - if nothing in view fits, it carries exactly what's left, when that is a fruit number the band carries. When
 *   what's left is bigger than the band's largest fruit, every fruit number fits it, so something in view always
 *   fits and a drawn number is a way forward too (only an empty lagoon reaches the draw here). Every band's targets
 *   start above its largest fruit, so what's left is the whole target only at a total of 0, where it is bigger than
 *   every fruit. So the band's range is never left, and no bubble is ever a whole target.
 *
 * A place frees when its bubble is sliced or sinks out of view, and rises again 0.5 s later. In play, nothing in view
 * fitting can only begin when a slice makes what's left smaller or a fitting bubble sinks out; both free a place, so a
 * fitting bubble rises at most 0.5 s after nothing in view fits. From any state at all, the longest a place can take to
 * free is one bubble's whole float and the pause (`WAY_FORWARD_TICKS`).
 */
import { nextRandom } from '../../../types';
import type { NumberBand } from './numberLevels';
import { BUBBLE, FLOAT, HELPER_BUBBLE, HELPER_FLOAT, HOVER_TICKS, RESURFACE_TICKS, SLOT_X, SLOT_Y } from './numberTuning';
import { TICKS_PER_SECOND } from './tuning';

/** A bubble in a place. `start` is the tick it began rising. */
export type Bubble = {
  id: number;
  slot: number;
  /** What its fruit is worth: 1 for plain fruit. */
  value: number;
  /** Which fruit picture it holds. */
  look: number;
  start: number;
  helper: boolean;
  /** The swipe that last bounced it off, or -1: the same swipe never bounces it twice. */
  bounced: number;
};

export const bubbleR = (helper: boolean) => (helper ? HELPER_BUBBLE : BUBBLE) / 2;
export const bubbleSpeed = (helper: boolean) => (helper ? HELPER_FLOAT : FLOAT);
/** Ticks from starting to rise to reaching its hover height, and the same to sink back under. */
export const floatTicks = (slot: number, helper: boolean) => Math.ceil(((SLOT_Y[slot] + bubbleR(helper)) / bubbleSpeed(helper)) * TICKS_PER_SECOND);
/** The tick it has sunk out of view. */
export const bubbleEnd = (b: Pick<Bubble, 'slot' | 'start' | 'helper'>) => b.start + 2 * floatTicks(b.slot, b.helper) + HOVER_TICKS;
export type BubblePhase = 'rising' | 'hovering' | 'sinking';

export function bubblePhase(b: Pick<Bubble, 'slot' | 'start' | 'helper'>, tick: number): BubblePhase {
  const up = floatTicks(b.slot, b.helper), t = tick - b.start;
  return t < up ? 'rising' : t < up + HOVER_TICKS ? 'hovering' : 'sinking';
}

/** Its centre on `tick`, and its upward speed in H/s. */
export function bubbleAt(b: Pick<Bubble, 'slot' | 'start' | 'helper'>, tick: number): { x: number; y: number; vy: number; r: number } {
  const r = bubbleR(b.helper), v = bubbleSpeed(b.helper), up = floatTicks(b.slot, b.helper), hy = SLOT_Y[b.slot], t = tick - b.start;
  const x = SLOT_X[b.slot];
  if (t < up) return { x, y: Math.min(hy, -r + (v * t) / TICKS_PER_SECOND), vy: v, r };
  if (t < up + HOVER_TICKS) return { x, y: hy, vy: 0, r };
  const down = t - up - HOVER_TICKS;
  return { x, y: hy - (v * down) / TICKS_PER_SECOND, vy: -v, r };
}

/** In view, and so on offer and cuttable: its top above the waterline. */
export const inView = (b: Pick<Bubble, 'slot' | 'start' | 'helper'>, tick: number) => tick > b.start && tick < bubbleEnd(b);

/** The longest anything can take to free a place: one bubble's whole float at Helper's speed from the highest place, and the pause. */
export const WAY_FORWARD_TICKS = Math.max(...SLOT_Y.map((_, i) => 2 * floatTicks(i, true) + HOVER_TICKS)) + RESURFACE_TICKS;

/** A seeded draw in [lo, hi]. */
export function draw(rng: number, lo: number, hi: number): { rng: number; value: number } {
  const [next, u] = nextRandom(rng);
  return { rng: next, value: lo + Math.floor(u * (hi - lo + 1)) };
}

/**
 * The number the next bubble carries, from what's left of the target and the numbers in view: exactly what's left
 * when nothing in view fits (or a drawn number when that is bigger than any fruit, where every fruit fits); otherwise
 * a drawn one. Plain fruit are always 1.
 */
export function nextValue(band: Pick<NumberBand, 'fruit'>, left: number, shown: readonly number[], rng: number): { rng: number; value: number } {
  const [lo, hi] = band.fruit;
  const drawn = draw(rng, lo, hi);
  if (shown.some(v => v <= left)) return drawn;
  return left <= hi ? { rng: drawn.rng, value: left } : drawn;
}
