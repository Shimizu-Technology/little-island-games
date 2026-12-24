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

/** One kind on a card: the kind, how many the card needs of it and how many it has. */
export type CardPart = { kind: FruitKind; need: number; got: number };
/**
 * The card on screen: its order number, its first kind, how many it needs of it and how many it has, and its other
 * kinds (`more`). World 1's cards have one kind, so `more` is empty; Free Play's have two from 20 s (free.ts).
 */
export type Card = CardPart & { index: number; more: CardPart[] };

/** Every kind on a card, its first kind first. */
export const cardParts = (card: CardPart & { more?: readonly CardPart[] }): CardPart[] => [{ kind: card.kind, need: card.need, got: card.got }, ...(card.more ?? [])];
/** How many fruit the whole order needs: its length. */
export const cardNeed = (card: CardPart & { more?: readonly CardPart[] }) => cardParts(card).reduce((sum, p) => sum + p.need, 0);
/** How many fruit the card has. */
export const cardGot = (card: CardPart & { more?: readonly CardPart[] }) => cardParts(card).reduce((sum, p) => sum + p.got, 0);
/** Whether the card has every fruit it asks for. */
export const cardDone = (card: CardPart & { more?: readonly CardPart[] }) => cardParts(card).every(p => p.got >= p.need);
/** Whether the card needs this kind now: it asks for it and doesn't have them all yet. */
export const needsNow = (card: CardPart & { more?: readonly CardPart[] }, kind: FruitKind) => cardParts(card).some(p => p.kind === kind && p.got < p.need);

/**
 * The first step of judging a fruit as it lands (spec-tall-order L131-L135): a kind the card on screen needs now ticks
 * it (+1), whatever the fruit's tag says. In World 1 every fruit is needed, so any other fruit, one whose order is
 * finished or whose place another fruit already filled, stacks as a plain catch (+1) and ticks nothing. A fruit dropped
 * as needed never costs points. Free Play's unneeded fruit are judged in free.ts (`freeLanding`).
 */
export function landing(card: CardPart & { more?: readonly CardPart[] }, kind: FruitKind): { ticks: boolean; points: 1 } {
  return { ticks: needsNow(card, kind), points: 1 };
}

/** The card with one more of `kind`, which it needs now. */
export function tickCard(card: Card, kind: FruitKind): Card {
  if (card.kind === kind && card.got < card.need) return { ...card, got: card.got + 1, more: card.more.map(p => ({ ...p })) };
  return { ...card, more: card.more.map(p => (p.kind === kind && p.got < p.need ? { ...p, got: p.got + 1 } : { ...p })) };
}
