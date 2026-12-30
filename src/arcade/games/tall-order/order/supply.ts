/**
 * The look-ahead kind chooser (design note order p2.01, section 1), lifted from Free Play's `plannedKind` so Free Play
 * and Worlds 2-6 choose the same way (spec L130): a needed fruit fills the first place still unsupplied, as if every
 * needed fruit already falling is caught. The cards are taken in order: the card on screen, then the next card, then
 * (Worlds 2-6) the card after it. Once every card is fully supplied, it drops a spare: the next card's first kind, which
 * stacks for +1 or fills a place a miss left. Free Play passes two cards and keeps exactly the drops it made before the
 * lift (tests/order-supply.test.ts holds its golden drop list).
 */
import { FRUIT_KINDS, type FruitKind } from './levels';
import { cardParts, type Card } from './orders';
import { seeded } from './plan';

/** What a fruit was dropped for (spec L126-L129): needed, for an order, or unneeded, a kind on neither card. */
export type FruitTag = 'needed' | 'unneeded';
/** A fruit falling or set to fall, as the chooser counts it: its order and kind, and whether it was dropped as needed. */
export type Planned = { order: number; kind: FruitKind; tag: FruitTag };

/** Free Play's salt for a fruit's kind, kept so its rounds drop the same fruit as before the lift. */
export const KIND_SALT = 15;

/** How many more of each kind a card needs, as if every needed fruit falling for it is caught. */
export const openParts = (c: Card, air: readonly Planned[]) =>
  cardParts(c).filter(p => p.need - p.got - air.filter(f => f.tag === 'needed' && f.order === c.index && f.kind === p.kind).length > 0);

/**
 * The order and kind a needed fruit `n` is for: the first card, in `cards`' order, with a kind still unsupplied, a seeded
 * pick among its open kinds; with every card supplied, a spare of the second card's first kind.
 */
export function chooseKind(cards: readonly Card[], air: readonly Planned[], seed: number, n: number): { order: number; kind: FruitKind; spare: boolean } {
  for (const c of cards) {
    const open = openParts(c, air);
    if (open.length) return { order: c.index, kind: open[Math.floor(seeded(seed, n, KIND_SALT) * open.length)].kind, spare: false };
  }
  return { order: cards[1].index, kind: cards[1].kind, spare: true };
}

/** The kinds an unneeded fruit may be: on neither the card on screen nor the next (L129). */
export const kindsLeft = (card: Card, next: Card) => FRUIT_KINDS.filter(k => !needsAny(card, k) && !needsAny(next, k));
const needsAny = (card: Card, kind: FruitKind) => cardParts(card).some(p => p.kind === kind);
