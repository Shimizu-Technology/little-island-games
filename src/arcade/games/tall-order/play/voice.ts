/**
 * What Tall Order says to a screen reader (spec-tall-order: "VoiceOver, catching worlds"; order p1.13). VoiceOver takes
 * drags for itself, so the catching worlds aren't playable by ear and don't promise to be. The board announces the start,
 * each finished order together with the next order in one line, and the result, through the app's announce helper
 * (components/screenReader.ts), and only while a screen reader is on.
 */
import type { OrderCard, OrderCue, OrderState } from '../order/engine';
import { orderResult } from '../order/engine';
import type { FruitKind } from '../order/levels';
import { cardParts } from '../order/orders';

export const FRUIT_NAMES: Record<FruitKind, string> = {
  mango: 'mango', banana: 'banana', papaya: 'papaya', starfruit: 'starfruit', breadfruit: 'breadfruit', lime: 'lime',
};

/** What a card asks for, as the board's own label says it: "Catch 2 mango", or "Catch 2 mango and 1 lime". */
export const cardWords = (card: OrderCard) => `Catch ${cardParts(card).map(p => `${p.need} ${FRUIT_NAMES[p.kind]}`).join(' and ')}`;

/** The start: the game and the first order. */
export const startWords = (card: OrderCard) => `Tall Order. ${cardWords(card)}.`;

export const ORDER_DONE = 'Order done!';
/** A finished order and the next one, in one line; just the first part when the round ends with it. */
export const orderDoneWords = (next: OrderCard | null) => (next ? `${ORDER_DONE} Next, ${cardWords(next).toLowerCase()}.` : ORDER_DONE);

/** The result, said the moment the round ends: how tall the tower is, then the stars, or Free Play's score. */
export function resultWords(s: OrderState): string {
  const result = orderResult(s);
  if (!result) return '';
  const tall = `${s.height} fruit tall.`;
  if (result.outcome === 'stopped') return `Finished! ${tall} Score ${result.score}.`;
  return `Picnic time! ${tall} ${result.stars} ${result.stars === 1 ? 'star' : 'stars'}.`;
}

/**
 * Everything one frame says, in order: each finished order with the order shown next, then the result if the round
 * ended in the frame. An order that finishes as the round ends says only that it is done, since no next order comes.
 * `before` is the state the frame started from and `heard` its cues.
 */
export function announcementBetween(before: Pick<OrderState, 'phase'>, after: OrderState, heard: readonly OrderCue[]): string {
  const ended = before.phase === 'play' && after.phase !== 'play';
  const ribbons = heard.filter((c): c is Extract<OrderCue, { cue: 'ribbon' }> => c.cue === 'ribbon');
  const lines = ribbons.map((c, i) => orderDoneWords(ended && i === ribbons.length - 1 ? null : c.next));
  if (ended) lines.push(resultWords(after));
  return lines.filter(Boolean).join(' ');
}
