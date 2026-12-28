/**
 * World 1's drop plan (design note order p1.01, section 1). The plan runs World 1's drop scheduler on a reference fall:
 * the same 240-per-second ticks, the same spawn rule (the post-ease top, which depends only on how many fruit are
 * caught) and the Helper-off fall speed. The round feeds it each fruit's outcome, caught or missed, in drop order. It
 * holds no tray, no bend and no camera ease. On each tick of its own timeline it runs its landings first and then its
 * drops. It stops at its next drop until the round makes it, or at a landing whose outcome the round hasn't judged yet.
 *
 * The plan alone decides each drop's kind, order and landing place: a re-drop after a miss, the next order's first drop
 * once the last fruit lands, each order's length (the last-10-s cap, orders.ts) and the end of the drop window, all
 * judged on the plan clock, never the wall clock. It plans the card's fruit as if those falling are caught, and plans
 * again after every landing and miss, so a missed kind is dropped again. With Helper off the round and the plan agree
 * tick for tick. Helper extends this scheduler later (`order p1.05`).
 */
import { spawnBottom, catchLine } from './camera';
import { crossingsInTick } from './catch';
import { FRUIT_KINDS, type FruitKind } from './levels';
import { orderNeed, type Card } from './orders';
import { FALL_SPEED, FIRST_DROP_TICKS, LANDING_RANGE, LEAST_GAP_TICKS, STEP_HEIGHT, TICKS_PER_SECOND, W1_LANDING_INNER } from './tuning';

/** What a plan needs from its level. `windowTicks` null means no clock (Free Play). */
export type PlanRules = { paceTicks: number; orderLength: number; windowTicks: number | null; fall: number };
/** A fruit in the plan's air: its drop number, its order, the plan tick it dropped on and its spawn bottom. */
export type PlanFruit = { n: number; order: number; at: number; from: number };
/** The card on screen in the plan: its order number, its one kind, how many it needs and how many it has (`more` is empty). */
export type PlanCard = Card;
/** One drop the plan decides. */
export type PlanDrop = { n: number; tick: number; order: number; kind: FruitKind; x: number };
export type PlanState = {
  /** The last plan tick run. */
  tick: number;
  caught: number;
  card: PlanCard;
  air: PlanFruit[];
  drops: number;
  /** The plan tick of the last drop, or -1 before the first. */
  last: number;
  /** A drop the plan has reached that the round hasn't made yet. */
  pending: PlanDrop | null;
  /** The drop window is over: no more drops. */
  closed: boolean;
};

/** A seeded number in [0, 1) for one place in the round, the same however the round is played. */
export function seeded(seed: number, n: number, salt: number): number {
  let h = Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n + 1, 0xc2b2ae35) ^ Math.imul(salt + 7, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

/** Order `index`'s kind: never the kind of the order before it. */
export function orderKind(seed: number, index: number, previous: FruitKind | null): FruitKind {
  const choices = FRUIT_KINDS.filter(kind => kind !== previous);
  return choices[Math.floor(seeded(seed, index, 1) * choices.length)];
}

/** Where drop `n` lands: its centre within LANDING_RANGE of the middle (Free Play's spread). */
export const landingX = (seed: number, n: number) => (seeded(seed, n, 2) * 2 - 1) * LANDING_RANGE;
/**
 * Where World 1's drop `n` lands (order p1.19): the same seeded draw's side, at least W1_LANDING_INNER and at most
 * LANDING_RANGE from the middle, so a tray never moved from where it starts never catches it (tuning.ts).
 */
export const w1LandingX = (seed: number, n: number) => {
  const u = seeded(seed, n, 2) * 2 - 1;
  return (u < 0 ? -1 : 1) * (W1_LANDING_INNER + Math.abs(u) * (LANDING_RANGE - W1_LANDING_INNER));
};

/** A fruit's bottom on a tick: its spawn bottom, less the fall since the tick it dropped on. Closed form, so plan and round agree. */
export const bottomAt = (from: number, at: number, tick: number, fall: number) => from - (fall * (tick - at)) / TICKS_PER_SECOND;

export function createPlan(seed: number, orderLength: number): PlanState {
  return { tick: 0, caught: 0, card: { index: 0, kind: orderKind(seed, 0, null), need: orderLength, got: 0, more: [] }, air: [], drops: 0, last: -1, pending: null, closed: false };
}

/** The first tick the next drop may go on: 1.5 s after the first card, then the level's pace after the drop before. */
export const earliestDrop = (drops: number, last: number, paceTicks: number) => (drops === 0 ? FIRST_DROP_TICKS : last + Math.max(paceTicks, LEAST_GAP_TICKS));

/**
 * Runs the plan up to tick `upto`, reading `outcomes` (1 caught, 0 missed, by drop number). Returns a new state; the
 * input is not changed.
 */
export function advancePlan(plan: PlanState, rules: PlanRules, seed: number, outcomes: readonly (0 | 1)[], upto: number): PlanState {
  if (plan.pending || plan.closed || plan.tick >= upto) return plan;
  const p: PlanState = { ...plan, card: { ...plan.card, more: [] }, air: [...plan.air] };
  while (!p.pending && !p.closed && p.tick < upto) {
    const t = p.tick + 1;
    // Landings first, in order of their crossing moment, each read from the round's outcomes.
    const falling = p.air.map(f => ({ n: f.n, b0: bottomAt(f.from, f.at, t - 1, rules.fall), b1: bottomAt(f.from, f.at, t, rules.fall) }));
    const landed: number[] = [];
    let unknown = false;
    crossingsInTick(falling, catchLine(p.caught), STEP_HEIGHT, n => {
      landed.push(n);
      if (outcomes[n] === undefined) unknown = true;
      return outcomes[n] === 1;
    });
    // A landing the round hasn't judged yet: the plan waits on this tick.
    if (unknown) break;
    for (const n of landed) {
      const i = p.air.findIndex(f => f.n === n), [fruit] = p.air.splice(i, 1);
      if (outcomes[n] !== 1) continue;
      p.caught++;
      if (fruit.order !== p.card.index) continue;
      p.card.got++;
      // The next card shows on this tick, and its length is decided now, on the plan clock.
      if (p.card.got >= p.card.need) p.card = { index: p.card.index + 1, kind: orderKind(seed, p.card.index + 1, p.card.kind), need: orderNeed(rules.orderLength, t, rules.windowTicks, rules.paceTicks, rules.fall), got: 0, more: [] };
    }
    p.tick = t;
    // Then the drops. The window closes on the plan clock.
    if (rules.windowTicks !== null && t > rules.windowTicks) { p.closed = true; break; }
    if (t < earliestDrop(p.drops, p.last, rules.paceTicks)) continue;
    // World 1 plans the card's fruit as if those falling are caught; the next card's kind waits for this card's last landing.
    const outstanding = p.card.need - p.card.got - p.air.filter(f => f.order === p.card.index).length;
    if (outstanding <= 0) continue;
    const n = p.drops;
    p.pending = { n, tick: t, order: p.card.index, kind: p.card.kind, x: w1LandingX(seed, n) };
    p.air.push({ n, order: p.card.index, at: t, from: spawnBottom(p.caught) });
    p.drops++;
    p.last = t;
  }
  return p;
}

/** The round made the plan's pending drop. */
export const takeDrop = (plan: PlanState): PlanState => (plan.pending ? { ...plan, pending: null } : plan);

/**
 * World 1's whole drop list for a seed and a list of outcomes, as the Helper-off round would make it. It stops at the
 * window's end, at the first landing `outcomes` doesn't cover, or at `maxTicks`.
 */
export function planWorld1(rules: Omit<PlanRules, 'fall'> & { fall?: number }, seed: number, outcomes: readonly (0 | 1)[], maxTicks = 200 * TICKS_PER_SECOND): { drops: PlanDrop[]; plan: PlanState } {
  const full: PlanRules = { fall: FALL_SPEED, ...rules };
  const drops: PlanDrop[] = [];
  let plan = createPlan(seed, rules.orderLength);
  for (;;) {
    const before = plan.tick;
    plan = advancePlan(plan, full, seed, outcomes, maxTicks);
    if (plan.pending) { drops.push(plan.pending); plan = takeDrop(plan); continue; }
    if (plan.closed || plan.tick >= maxTicks || plan.tick === before) break;
  }
  return { drops, plan };
}
