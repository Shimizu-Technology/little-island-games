/**
 * Free Play's own rules (spec-tall-order: "Free Play", L161-L164; "Orders, points and stars", L126-L138; "Helper",
 * L176-L180). Free Play has no clock and keeps its own: World 1's plan (plan.ts) is for World 1 only (design note order
 * p1.01, section 1). Orders keep coming and the tower keeps climbing until the child taps Finish.
 *
 * - **The ramp.** It starts at W1-1's pace and gets busier in six even steps, one every 20 s, until W4-8's drop pace at
 *   120 s, then stays there. The time after each drop is the pace at that drop's moment.
 * - **Orders.** They start at 3 fruit of one kind, become two kinds from 20 s, and grow by one fruit every 40 s up to 6.
 *   An order's size and kinds are set when it is planned, as the next card. The current card and the next never share a
 *   kind, so together they ask for at most four of the six kinds and always leave two free.
 * - **Looking ahead.** Free Play drops on its pace from the start. Each needed drop is for the card on screen, planned as
 *   if the needed fruit already falling are caught; once the card has every fruit it still needs falling, it drops for the
 *   next card, so its pace stays steady. After every landing and every miss it plans again, so a missed kind comes again.
 * - **Unneeded fruit** come from 20 s and make up at most a quarter of the fruit: a kind neither the card on screen nor the
 *   next one asks for. Pairs come from 60 s and make up at most a third of the drops. Each share is kept at every moment
 *   of the round, never only on average. There is no breeze and there are no patterns.
 * - **A pair.** Its second fruit falls 0.4-0.6 s after its first and at most 0.20 H to the side, and the next drop comes
 *   at the pace after the second, never less than 0.8 s after it. With Helper on as a pair's first fruit drops, the pair
 *   is two singles 0.8 s apart, and later drops move back to make room. A pair whose first fruit has dropped counts as
 *   in the air: its second fruit is set as its first drops, and falls on time whatever Helper does next.
 * - **Helper** drops no unneeded fruit: each is replaced by a needed one. An unneeded fruit landing while Helper is on
 *   bounces off at no cost.
 */
import type { CardPart, Card } from './orders';
import { cardParts, needsNow } from './orders';
import { FRUIT_KINDS, orderLevels, type FruitKind } from './levels';
import { landingX, seeded } from './plan';
import { FIRST_DROP_TICKS, HELPER_FALL_SPEED, LANDING_RANGE, LEAST_GAP_TICKS, ticks } from './tuning';
import { keys, real, record } from './valid';

/** Six even steps, one every 20 s. */
export const FREE_STEP_SECONDS = 20;
export const FREE_STEPS = 6;
export const FREE_STEP_TICKS = ticks(FREE_STEP_SECONDS);
/** It starts at W1-1's pace (1.6 s) and reaches W4-8's (1.0 s; spec row W4, "1.4 s → 1.0 s") at the sixth step, 120 s. */
export const FREE_FIRST_PACE_TICKS = orderLevels[0].paceTicks;
export const FREE_LAST_PACE_SECONDS = 1.0;
export const FREE_LAST_PACE_TICKS = ticks(FREE_LAST_PACE_SECONDS);

/** Orders: 3 fruit of one kind, two kinds from 20 s, one fruit more every 40 s up to 6. */
export const FREE_FIRST_LENGTH = 3;
export const FREE_LONGEST = 6;
export const FREE_GROW_SECONDS = 40;
export const FREE_TWO_KINDS_SECONDS = 20;
/** An order uses at most three kinds, and the current card and the next leave at least two of the six free. */
export const MOST_KINDS = 3;
export const FREE_KINDS_LEFT = 2;

/** Unneeded fruit from 20 s, at most a quarter of the fruit; pairs from 60 s, at most a third of the drops. */
export const FREE_UNNEEDED_FROM_SECONDS = 20;
export const FREE_UNNEEDED_MOST = 1 / 4;
export const FREE_PAIRS_FROM_SECONDS = 60;
export const FREE_PAIRS_MOST = 1 / 3;
/** The shares Free Play aims for at each step (0 to 6), never past the most above. */
export const FREE_UNNEEDED_SHARES: readonly number[] = [0, 0.1, 0.15, 0.2, 0.25, 0.25, 0.25];
export const FREE_PAIR_SHARES: readonly number[] = [0, 0, 0, 0.2, 0.25, 0.3, 1 / 3];

/** A pair's second fruit: 0.4-0.6 s after its first, at most 0.20 H to the side. With Helper, two singles 0.8 s apart. */
export const PAIR_GAP_SECONDS = [0.4, 0.6] as const;
export const PAIR_GAP_TICKS = [ticks(PAIR_GAP_SECONDS[0]), ticks(PAIR_GAP_SECONDS[1])] as const;
export const PAIR_SIDE = 0.2;
export const HELPER_SPLIT_TICKS = LEAST_GAP_TICKS;

const SALT = { pair: 11, gap: 12, side: 13, unneeded: 14, kind: 15, card: 16, split: 17 } as const;

/** Free Play's step at round tick t: 0 until 20 s, then one more every 20 s, up to 6 at 120 s. */
export const freeStep = (t: number) => Math.min(FREE_STEPS, Math.floor(t / FREE_STEP_TICKS));
/** The time after a drop at round tick t: W1-1's pace, 0.1 s shorter at each step, W4-8's from 120 s. */
export const freePaceTicks = (t: number) => FREE_FIRST_PACE_TICKS - ((FREE_FIRST_PACE_TICKS - FREE_LAST_PACE_TICKS) * freeStep(t)) / FREE_STEPS;
/** An order planned at round tick t: how many fruit, and how many kinds. */
export const freeLength = (t: number) => Math.min(FREE_LONGEST, FREE_FIRST_LENGTH + Math.floor(t / ticks(FREE_GROW_SECONDS)));
export const freeKinds = (t: number) => (t < ticks(FREE_TWO_KINDS_SECONDS) ? 1 : 2);

/** What a fruit was dropped for (spec L126-L129): needed, for an order, or unneeded, a kind on neither card. */
export type FruitTag = 'needed' | 'unneeded';

/** A pair's second fruit, set as its first drops: the tick it drops on and everything it falls with. */
export type FreeQueued = { at: number; kind: FruitKind; order: number; x: number; tag: FruitTag; fall: number };
/**
 * The last bounce, for drawing: the tick, where, the fruit's kind, the tower's height in fruit it bounced off, and its
 * cost: 2 with Helper off as it landed, 0 with Helper on.
 */
export type FreeBounce = { at: number; x: number; kind: FruitKind; on: number; cost: number };

export type FreePlan = {
  /** The next card, planned when the card before it showed. */
  next: Card;
  /** Drops so far (a pair is one drop, with Helper or without), and how many were pairs. */
  drops: number;
  pairs: number;
  /** Drops since the last pair, and fruit since the last unneeded one (the most for the first). */
  sincePair: number;
  unneeded: number;
  sinceUnneeded: number;
  /** A pair's second fruit, waiting to drop. */
  queued: FreeQueued | null;
  /** Unneeded fruit that bounced off the tower top. */
  bounced: number;
  bounce: FreeBounce | null;
};

/** Points an unneeded fruit costs when it bounces with Helper off (spec L135). */
export const BOUNCE_COST = 2;
const FAR = 1e9;

/** A card for order `index`, planned at round tick t: none of `avoid`'s kinds, its length split across its kinds. */
export function freeCard(seed: number, index: number, t: number, avoid: readonly FruitKind[]): Card {
  const choices = FRUIT_KINDS.filter(k => !avoid.includes(k)), length = freeLength(t), count = freeKinds(t), kinds: FruitKind[] = [];
  for (let i = 0; i < count; i++) {
    const left = choices.filter(k => !kinds.includes(k));
    kinds.push(left[Math.floor(seeded(seed, index * 4 + i, SALT.card) * left.length)]);
  }
  const parts: CardPart[] = kinds.map((kind, i) => ({ kind, need: Math.floor(length / count) + (i < length % count ? 1 : 0), got: 0 }));
  return { index, ...parts[0], more: parts.slice(1) };
}

export function createFree(seed: number): { card: Card; free: FreePlan } {
  const card = freeCard(seed, 0, 0, []);
  return { card, free: { next: freeCard(seed, 1, 0, cardParts(card).map(p => p.kind)), drops: 0, pairs: 0, sincePair: FAR, unneeded: 0, sinceUnneeded: FAR, queued: null, bounced: 0, bounce: null } };
}

/** The card on screen was finished at tick t: the next shows, and a new next is planned after it. */
export function nextCard(free: FreePlan, seed: number, t: number): { card: Card; free: FreePlan } {
  const card = free.next;
  return { card, free: { ...free, next: freeCard(seed, card.index + 1, t, cardParts(card).map(p => p.kind)) } };
}

/** The first tick the next drop may go on: 1.5 s after the first card, then the pace at the drop before. */
export const freeEarliest = (drops: number, last: number) => (drops === 0 ? FIRST_DROP_TICKS : last + Math.max(freePaceTicks(last), LEAST_GAP_TICKS));

/** A fruit falling or set to fall, as the plan counts it: its order and kind, and whether it was dropped as needed. */
type Planned = { order: number; kind: FruitKind; tag: FruitTag };

/**
 * The kind a needed fruit is for: the card on screen's, as if every needed fruit falling for it is caught, or, once it
 * has all it still needs falling, the next card's the same way. If both have everything they need falling, the next card's
 * first kind again: a spare for a miss, which stacks for +1 if every fruit before it is caught.
 */
function plannedKind(card: Card, next: Card, air: readonly Planned[], seed: number, n: number): { order: number; kind: FruitKind } {
  for (const c of [card, next]) {
    const open = cardParts(c).filter(p => p.need - p.got - air.filter(f => f.tag === 'needed' && f.order === c.index && f.kind === p.kind).length > 0);
    if (open.length) return { order: c.index, kind: open[Math.floor(seeded(seed, n, SALT.kind) * open.length)].kind };
  }
  return { order: next.index, kind: next.kind };
}

/** The kinds an unneeded fruit may be: on neither the card on screen nor the next. */
export const freeKindsLeft = (card: Card, next: Card) => FRUIT_KINDS.filter(k => !needsAny(card, k) && !needsAny(next, k));
const needsAny = (card: Card, kind: FruitKind) => cardParts(card).some(p => p.kind === kind);

export type FreeDrop = { n: number; kind: FruitKind; order: number; x: number; tag: FruitTag; fall: number };

/**
 * The drop due on round tick t, if any: a pair's second fruit on its tick, or, once the pace has passed, a new drop.
 * `air` is every fruit falling. `drops` and `last` are the round's fruit dropped so far and the tick of the last one.
 * `fall` is the speed a fruit dropped now falls at (Helper's, while it is on).
 */
export function freeDue(free: FreePlan, card: Card, air: readonly Planned[], seed: number, t: number, drops: number, last: number, helper: boolean, fall: number): { free: FreePlan; drop: FreeDrop | null } {
  if (free.queued) {
    if (t < free.queued.at) return { free, drop: null };
    const q = free.queued;
    return { free: { ...free, queued: null }, drop: { n: drops, kind: q.kind, order: q.order, x: q.x, tag: q.tag, fall: q.fall } };
  }
  if (t < freeEarliest(drops, last)) return { free, drop: null };
  const step = freeStep(t), d = free.drops;
  const pair = t >= ticks(FREE_PAIRS_FROM_SECONDS) && seeded(seed, d, SALT.pair) < FREE_PAIR_SHARES[step] && 3 * (free.pairs + 1) <= d + 1 && free.sincePair >= 2;
  let next: FreePlan = { ...free, drops: d + 1, pairs: free.pairs + (pair ? 1 : 0), sincePair: pair ? 0 : free.sincePair + 1 };
  const planned = [...air];
  /** One fruit of this drop, number j: unneeded when its share allows and Helper is off, else needed for a card. */
  const one = (j: number, x: number): FreeDrop => {
    const unneeded = !helper && t >= ticks(FREE_UNNEEDED_FROM_SECONDS) && seeded(seed, j, SALT.unneeded) < FREE_UNNEEDED_SHARES[step] && 4 * (next.unneeded + 1) <= j + 1 && next.sinceUnneeded >= 3;
    next = { ...next, unneeded: next.unneeded + (unneeded ? 1 : 0), sinceUnneeded: unneeded ? 0 : next.sinceUnneeded + 1 };
    if (unneeded) {
      const left = freeKindsLeft(card, free.next);
      return { n: j, kind: left[Math.floor(seeded(seed, j, SALT.kind) * left.length)], order: card.index, x, tag: 'unneeded', fall };
    }
    const { order, kind } = plannedKind(card, free.next, planned, seed, j);
    planned.push({ order, kind, tag: 'needed' });
    return { n: j, kind, order, x, tag: 'needed', fall };
  };
  const first = one(drops, landingX(seed, drops));
  if (pair) {
    // The second fruit is set now, so it falls on time whatever Helper does before it drops.
    const side = (seeded(seed, d, SALT.side) * 2 - 1) * PAIR_SIDE, x = Math.max(-LANDING_RANGE, Math.min(LANDING_RANGE, first.x + side));
    const gap = helper ? HELPER_SPLIT_TICKS : PAIR_GAP_TICKS[0] + Math.floor(seeded(seed, d, SALT.gap) * (PAIR_GAP_TICKS[1] - PAIR_GAP_TICKS[0] + 1));
    const second = one(drops + 1, x);
    next = { ...next, queued: { at: t + gap, kind: second.kind, order: second.order, x: second.x, tag: second.tag, fall } };
  }
  return { free: next, drop: first };
}

/**
 * A fruit caught on the tower, judged as it lands (spec L131-L135), after World 1's first step: a kind the card on
 * screen needs now ticks it (+1), whatever its tag. Otherwise a needed fruit (for the next card, or one the card already
 * has) stacks for +1. Otherwise it was dropped as unneeded: it bounces off the tower top with a wobble, costing 2 unless
 * Helper is on as it lands, and the score never goes below 0.
 */
export function freeLanding(card: Card, kind: FruitKind, tag: FruitTag): 'tick' | 'stack' | 'bounce' {
  if (needsNow(card, kind)) return 'tick';
  return tag === 'needed' ? 'stack' : 'bounce';
}
/** What a bounce costs: 2 with Helper off as it lands, nothing with Helper on. */
export const bounceCost = (helper: boolean) => (helper ? 0 : BOUNCE_COST);
/** The score after a bounce: never below 0. */
export const afterBounce = (score: number, cost: number) => Math.max(0, score - cost);

/** The bounce's wobble and its "-2", drawing only: how long each shows, and the wobble's size (inside the 1% rule). */
export const WOBBLE_SECONDS = 0.3;
export const WOBBLE = 0.01;
export const BOUNCE_SHOWN_SECONDS = 0.8;
/** The tower top's sideways wobble on a tick after a bounce, dying away; 0 once it is over. */
export function bounceWobble(b: FreeBounce | null, tick: number): number {
  const u = b ? (tick - b.at) / ticks(WOBBLE_SECONDS) : 1;
  return u >= 0 && u < 1 ? WOBBLE * (1 - u) * Math.sin(u * 3 * Math.PI) : 0;
}
/** Whether the bounce's "-2" shows on this tick: only for a bounce that cost points, for a short beat. */
export const bounceShown = (b: FreeBounce | null, tick: number) => !!b && b.cost > 0 && tick - b.at < ticks(BOUNCE_SHOWN_SECONDS);

const KINDS: readonly string[] = FRUIT_KINDS;
const kind = (v: unknown): v is FruitKind => typeof v === 'string' && KINDS.includes(v);
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** A Free Play card no round shows: its kinds, its length for some moment, and its counts. */
export function validFreeCard(v: unknown, index: number): v is Card {
  if (!record(v) || !keys(v, ['index', 'kind', 'need', 'got', 'more']) || v.index !== index || !Array.isArray(v.more) || v.more.length > 1) return false;
  const parts = [v, ...v.more];
  if (!parts.every((p, i) => record(p) && (i === 0 || keys(p, ['kind', 'need', 'got'])) && kind(p.kind) && whole(p.need) && p.need >= 1 && whole(p.got) && p.got <= p.need)) return false;
  const kinds = parts.map(p => p.kind as FruitKind), length = parts.reduce((sum, p) => sum + (p.need as number), 0);
  if (new Set(kinds).size !== kinds.length || length < FREE_FIRST_LENGTH || length > FREE_LONGEST) return false;
  // Two kinds share the length, the first taking any odd fruit.
  return parts.length === 1 || (v.need as number) - (parts[1].need as number) === length % 2;
}

/**
 * A pair's second fruit is set to fall 0.4-0.6 s after its first, or, with Helper on as the first dropped, 0.8 s after
 * it as a single: no other gap is reachable, and only a round Helper was on in can have the second.
 */
export const pairGap = (gap: number, helped: boolean) => (gap >= PAIR_GAP_TICKS[0] && gap <= PAIR_GAP_TICKS[1]) || (helped && gap === HELPER_SPLIT_TICKS);

/** Refuses a Free Play plan no round reaches, beside the round's own counts. */
export function validFree(v: unknown, s: { card: Card; tick: number; drops: number; last: number; helped: boolean; fall: number; height: number; missed: number; falling: number }): v is FreePlan {
  if (!record(v) || !keys(v, ['next', 'drops', 'pairs', 'sincePair', 'unneeded', 'sinceUnneeded', 'queued', 'bounced', 'bounce'])) return false;
  if (!validFreeCard(v.next, s.card.index + 1)) return false;
  // The card on screen and the next share no kind: together at most four kinds, so two are always left free.
  const shown = cardParts(s.card).map(p => p.kind);
  if (cardParts(v.next as Card).some(p => shown.includes(p.kind))) return false;
  if (!whole(v.drops) || !whole(v.pairs) || !whole(v.sincePair) || !whole(v.unneeded) || !whole(v.sinceUnneeded) || !whole(v.bounced)) return false;
  // Each fruit of a drop is one of the round's; a pair's second counts once it drops.
  const queued = v.queued, fruit = s.drops + (queued ? 1 : 0);
  if (fruit !== v.drops + v.pairs || 3 * v.pairs > v.drops || 4 * v.unneeded > fruit || (queued !== null && v.sincePair !== 0)) return false;
  if (queued !== null && !(record(queued) && keys(queued, ['at', 'kind', 'order', 'x', 'tag', 'fall']) && whole(queued.at) && queued.at > s.tick && s.last >= 0 && pairGap(queued.at - s.last, s.helped) && kind(queued.kind) && whole(queued.order) && real(queued.x) && Math.abs(queued.x) <= LANDING_RANGE && (queued.tag === 'needed' || queued.tag === 'unneeded') && (queued.fall === s.fall || (s.helped && queued.fall === HELPER_FALL_SPEED)))) return false;
  // Every fruit dropped and judged is caught, missed or bounced.
  if (s.drops - s.falling !== s.height + s.missed + v.bounced) return false;
  const bounce = v.bounce;
  if (bounce === null) return v.bounced === 0;
  return v.bounced > 0 && record(bounce) && keys(bounce, ['at', 'x', 'kind', 'on', 'cost']) && whole(bounce.at) && bounce.at <= s.tick && real(bounce.x) && Math.abs(bounce.x) <= LANDING_RANGE && kind(bounce.kind) && whole(bounce.on) && bounce.on <= s.height && (bounce.cost === BOUNCE_COST || (bounce.cost === 0 && s.helped));
}
