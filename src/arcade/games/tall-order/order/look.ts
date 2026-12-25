/**
 * A World 2-6 round's drops (design note order p2.01, sections 1 and 5): the slot timeline (slots.ts) says *when*, and
 * this file says *which* fruit, chosen on the tick it drops from the round as it stands.
 *
 * - **Three planned cards.** The round plans the card on screen, the next one and the one after it (`afterNext`). Each
 *   order's two kinds are set when it is planned as `afterNext`, never sharing a kind with the card before it, so the
 *   card on screen and the next leave two kinds free for an unneeded fruit (L129, L138).
 * - **Needed fruit** fill the first place still unsupplied, as if every needed fruit falling is caught (supply.ts): the
 *   card on screen, then the next card, then `afterNext`, then a spare (L130).
 * - **The cut** (L140). A card that shows on a tick at or after slot *J*'s drop tick (slots.ts, `cutSlot`) is cut to
 *   two fruit, one of each kind, and never changes length once it has shown. Look-ahead agrees with the cut: when a
 *   fruit for the next card or `afterNext` is chosen, that card's length is
 *   - **settled at full length** when the fruit lands, at the latest, before *J* can drop: every fruit before it caught,
 *     the card has shown by then, and at full length;
 *   - **settled at 2** once *J* has dropped or is due;
 *   - **open** only between the two, once a round, where the planner predicts it on the premise it uses for every
 *     choice: every fruit falling is caught, and Helper stays as it is. The prediction lands each falling needed fruit in
 *     crossing order, raising the line on each catch, and the card shows on the tick the card before it finishes.
 * - **Unneeded fruit** come from the timeline's tags: a kind on neither the card on screen nor the next, chosen seeded
 *   among those left (L129). With Helper on as an unneeded slot drops, a needed fruit drops in its place (L177): the
 *   same slot, on the same tick, so Helper drops the same number of fruit (L174).
 *
 * World 2 has no pairs, no breeze and no patterns (L151), so the round's drop ticks are the reference ticks whatever
 * Helper does, and the round's own clock never moves a slot.
 */
import { catchLine, spawnBottom } from './camera';
import { FRUIT_KINDS, type FruitKind } from './levels';
import { cardDone, cardParts, needsNow, tickCard, type Card } from './orders';
import { bottomAt, landingX, seeded } from './plan';
import { cutSlot, slotTimeline, type Slot } from './slots';
import { chooseKind, kindsLeft, type FruitTag, type Planned } from './supply';
import { END_CAP_LENGTH } from './orders';
import { TICKS_PER_SECOND } from './tuning';
import type { LookLevel } from './world2';

/** The round's look-ahead: the next slot to drop, and the next two planned cards, each at its full length. */
export type LookPlan = { slot: number; next: Card; afterNext: Card };

const SALT = { kind: 31, unneeded: 32 } as const;

const chains = new Map<number, FruitKind[][]>();
/** Order `index`'s two kinds: seeded, sharing none with the order before it. */
export function lookKinds(seed: number, index: number): readonly FruitKind[] {
  const s = seed >>> 0;
  let chain = chains.get(s);
  if (!chain) { if (chains.size > 64) chains.clear(); chain = []; chains.set(s, chain); }
  while (chain.length <= index) {
    const k = chain.length, avoid = k ? chain[k - 1] : [], kinds: FruitKind[] = [];
    for (let i = 0; i < 2; i++) {
      const left = FRUIT_KINDS.filter(kind => !avoid.includes(kind) && !kinds.includes(kind));
      kinds.push(left[Math.floor(seeded(s, k * 4 + i, SALT.kind) * left.length)]);
    }
    chain.push(kinds);
  }
  return chain[index];
}

/** Order `index` at its full length: its two kinds share the length, the first taking any odd fruit. */
export function lookCard(seed: number, index: number, length: number): Card {
  const [a, b] = lookKinds(seed, index);
  return { index, kind: a, need: Math.ceil(length / 2), got: 0, more: [{ kind: b, need: Math.floor(length / 2), got: 0 }] };
}

/** A cut card (L140): its first two turns, one of each kind. */
export const cutCard = (card: Card): Card => ({ ...card, need: 1, got: 0, more: card.more.map(p => ({ ...p, need: 1, got: 0 })) });

/** The round's first card, and the two planned after it. */
export function createLook(level: LookLevel, seed: number): { card: Card; look: LookPlan } {
  return { card: lookCard(seed, 0, level.orderLength), look: { slot: 0, next: lookCard(seed, 1, level.orderLength), afterNext: lookCard(seed, 2, level.orderLength) } };
}

/** Slot *J*'s drop tick: with no pairs, its reference tick. */
export const cutTick = (slots: readonly Slot[]) => slots[cutSlot(slots)].ref;

/** The card on screen was finished on tick t: the next shows, cut if *J* has dropped or is due, and a new one is planned. */
export function showNext(level: LookLevel, seed: number, look: LookPlan, t: number): { card: Card; look: LookPlan } {
  const card = cutTick(slotTimeline(level, seed)) <= t ? cutCard(look.next) : look.next;
  return { card, look: { ...look, next: look.afterNext, afterNext: lookCard(seed, look.afterNext.index + 1, level.orderLength) } };
}

/** A fruit as the predictor lands it: its spawn bottom, drop tick and fall speed, with what it was dropped for. */
export type LookFruit = Planned & { n: number; at: number; from: number; fall: number };

/** The first tick a fruit's bottom is at or below the line: the tick it is judged on. */
export function landTick(f: Pick<LookFruit, 'from' | 'at' | 'fall'>, line: number): number {
  let t = f.at + Math.ceil(((f.from - line) * TICKS_PER_SECOND) / f.fall);
  while (bottomAt(f.from, f.at, t - 1, f.fall) <= line) t--;
  while (bottomAt(f.from, f.at, t, f.fall) > line) t++;
  return t;
}

/**
 * The ticks the cards finish on, in turn, if every needed fruit falling is caught (the planner's premise): each lands in
 * crossing order, raises the line one step, and ticks the card then on screen if it needs that kind.
 */
export function predictDone(cards: readonly Card[], air: readonly LookFruit[], height: number): number[] {
  const left = air.filter(f => f.tag === 'needed'), done: number[] = [];
  let h = height, at = 0, card = cards[0];
  while (left.length && card) {
    let best = -1, tick = Infinity;
    for (let i = 0; i < left.length; i++) {
      const lands = landTick(left[i], catchLine(h));
      if (lands < tick || (lands === tick && left[i].n < left[best].n)) { best = i; tick = lands; }
    }
    const [f] = left.splice(best, 1);
    h++;
    if (needsNow(card, f.kind)) card = tickCard(card, f.kind);
    if (cardDone(card)) { done.push(tick); card = cards[++at]; }
  }
  return done;
}

/** A planned card's length for a choice: full, or cut to two. */
export type LookLength = 'full' | 'cut';

/**
 * The next card's and `afterNext`'s lengths for a fruit chosen on tick t that falls at `fall`: settled at full length,
 * settled at 2, or predicted in the short open window between.
 */
export function lookLengths(card: Card, look: LookPlan, air: readonly LookFruit[], height: number, t: number, fall: number, jTick: number): { next: LookLength; afterNext: LookLength } {
  // The latest this fruit can land: no catch before it, so the line stays where it is.
  const latest = t + Math.ceil(((spawnBottom(height) - catchLine(height)) * TICKS_PER_SECOND) / fall);
  if (latest < jTick) return { next: 'full', afterNext: 'full' };
  if (jTick <= t) return { next: 'cut', afterNext: 'cut' };
  const done = predictDone([card, look.next], air, height);
  const next: LookLength = done[0] !== undefined && done[0] < jTick ? 'full' : 'cut';
  return { next, afterNext: next === 'full' && done[1] !== undefined && done[1] < jTick ? 'full' : 'cut' };
}

/** A fruit set to drop: its number, kind, order, place, tag and fall speed. */
export type LookDrop = { n: number; kind: FruitKind; order: number; x: number; tag: FruitTag; fall: number };

/**
 * The drop due on round tick t, if any: the next slot, once its tick has come. With Helper on as it drops, an
 * unneeded slot drops a needed fruit instead (L177).
 */
export function lookDue(level: LookLevel, seed: number, t: number, look: LookPlan, card: Card, air: readonly LookFruit[], height: number, helper: boolean, fall: number): LookDrop | null {
  const slots = slotTimeline(level, seed), n = look.slot;
  if (n >= slots.length || t < slots[n].ref) return null;
  const tag: FruitTag = helper ? 'needed' : slots[n].tag, x = landingX(seed, n);
  if (tag === 'unneeded') {
    const left = kindsLeft(card, look.next);
    return { n, kind: left[Math.floor(seeded(seed, n, SALT.unneeded) * left.length)], order: card.index, x, tag, fall };
  }
  const lengths = lookLengths(card, look, air, height, t, fall, cutTick(slots));
  const at = (c: Card, length: LookLength) => (length === 'full' ? c : cutCard(c));
  const { order, kind } = chooseKind([card, at(look.next, lengths.next), at(look.afterNext, lengths.afterNext)], air, seed, n);
  return { n, kind, order, x, tag, fall };
}

/** Whether a card is order `index` as the round plans it: at full length or cut, its counts within its needs. */
export function validLookCard(v: Card, seed: number, index: number, length: number, shown: boolean): boolean {
  const full = lookCard(seed, index, length), parts = cardParts(v), want = cardParts(full);
  if (v.index !== index || parts.length !== 2 || parts.some((p, i) => p.kind !== want[i].kind)) return false;
  const cut = parts.every(p => p.need === 1) && length > END_CAP_LENGTH;
  if (!cut && parts.some((p, i) => p.need !== want[i].need)) return false;
  // A planned card has nothing yet; the card on screen has fewer than its whole order.
  return shown ? parts.every(p => Number.isInteger(p.got) && p.got >= 0 && p.got <= p.need) && !cardDone(v) : parts.every(p => p.got === 0) && !cut;
}
