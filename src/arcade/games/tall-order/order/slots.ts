/**
 * The slot timeline of a World 2-6 round (design note order p2.01, section 1): *when* fruit drop, split from *which*
 * fruit drop. It is a pure function of the level and the seed. Catches, misses and Helper never change it, so Helper
 * drops the same number of fruit (spec L174, L176) by construction.
 *
 * - **The reference clock.** Slot 0 drops 1.5 s after the first card (L105), then each slot the level's pace after the
 *   one before (L108). A slot exists only if it drops within the 90 s window (L142). World 2 has no pairs, so Helper
 *   never delays a slot: the round drops each slot on its reference tick, Helper on or off.
 * - **Tags.** Each slot's fruit is tagged needed or unneeded here, before the round starts. Unneeded fruit (with World
 *   5's out-of-turn ones, the "hazards") come from one floored accumulator over the fruit, at the level's share: fruit
 *   *i* is a hazard when ⌊(P + (i + 1)·num) ÷ den⌋ passes ⌊(P + i·num) ÷ den⌋, all in whole numbers. Its seeded phase
 *   *P* is drawn so that the round holds exactly ⌊share × N⌋ hazards, and so that the round's first fruit is always
 *   needed: a child catches the first fruit of the first card before anything can bounce (L13, L105). After *i* fruit
 *   the count is ⌊(P + i·num) ÷ den⌋, within one fruit of *i* × share at every moment. Every share is under ½, so no
 *   two hazards come in a row. With no out-of-turn share before World 5, every hazard is unneeded (section 1 step 3).
 * - **The cut** (L140). Slot *J* is the last whose reference tick is at least 10 s before the last slot's. A card that
 *   shows on a tick at or after *J*'s drop tick is cut to two fruit, one of each kind (engine.ts).
 */
import type { LookLevel } from './world2';
import { END_CAP_TICKS } from './orders';
import { seeded } from './plan';
import { FIRST_DROP_TICKS, ROUND_TICKS } from './tuning';

export type SlotTag = 'needed' | 'unneeded';
/** One slot: its reference tick and its fruit's tag. World 2's slots are single fruit; pairs come with World 3. */
export type Slot = { readonly ref: number; readonly tag: SlotTag };

const SALT_PHASE = 21;

/** How many slots a level's round has: every reference tick from 1.5 s on, a pace apart, within the 90 s window. */
export const slotCount = (paceTicks: number) => Math.floor((ROUND_TICKS - FIRST_DROP_TICKS) / paceTicks) + 1;

/** Hazards among the first `i` fruit, for a phase `p`: ⌊(p + i·num) ÷ den⌋. */
export const hazardsBefore = (p: number, i: number, num: number, den: number) => Math.floor((p + i * num) / den);

/**
 * The phases a round may draw: whole numbers from 0 up to (not including) the least of den − (N·num mod den), which
 * keeps the round's total at exactly ⌊N·num ÷ den⌋, and den − num, which keeps the first fruit needed.
 */
export const phaseLimit = (n: number, num: number, den: number) => Math.min(den - ((n * num) % den), den - num);

const cache = new Map<string, readonly Slot[]>();

/** The level's slots for a seed, in drop order. */
export function slotTimeline(level: Pick<LookLevel, 'id' | 'paceTicks' | 'unneeded'>, seed: number): readonly Slot[] {
  const key = `${level.id} ${level.paceTicks} ${level.unneeded.num}/${level.unneeded.den} ${seed >>> 0}`, kept = cache.get(key);
  if (kept) return kept;
  const n = slotCount(level.paceTicks), { num, den } = level.unneeded;
  const p = Math.floor(seeded(seed, 0, SALT_PHASE) * phaseLimit(n, num, den));
  const slots: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const hazard = hazardsBefore(p, i + 1, num, den) > hazardsBefore(p, i, num, den);
    slots.push({ ref: FIRST_DROP_TICKS + i * level.paceTicks, tag: hazard ? 'unneeded' : 'needed' });
  }
  if (cache.size > 256) cache.clear();
  cache.set(key, slots);
  return slots;
}

/** Slot *J*: the last slot whose reference tick is at or before the last slot's less 10 s. */
export function cutSlot(slots: readonly Slot[]): number {
  const last = slots[slots.length - 1].ref;
  let j = 0;
  while (j + 1 < slots.length && slots[j + 1].ref <= last - END_CAP_TICKS) j++;
  return j;
}
