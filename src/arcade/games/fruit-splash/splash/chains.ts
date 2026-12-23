/**
 * Big-splash chains (spec-fruit-splash: "Points and stars", "Big splash"; design note §1, rule 7, and §5). Fruit
 * sliced by one finger in one swipe, each within 0.3 s of the one before, form a chain. A chain closes when:
 *
 * - its finger lifts or rests, or a release lets go of it (the engine's own pause included);
 * - more than 0.3 s has passed since its last fruit: it closes on tick `last + 73`, so a cut exactly 72 ticks after
 *   the one before still joins;
 * - the round ends (the last fruit is down, or Free Play's Finish): every open chain closes first, in finger
 *   touchdown order, and only then is the result fixed.
 *
 * At close, a chain of 2 or more is a big splash: a bonus equal to its fruit, paid then, and one `bigSplash` event
 * that Flip's cheer, the sound and VoiceOver read (splash p1.15, p1.17).
 */
import type { Hands } from './fingers';
import { CHAIN_TICKS } from './tuning';

/** One finger's open chain: its swipe, the fruit in it so far and the tick of the last. */
export type Chain = { finger: number; swipe: number; fruit: number; last: number; x: number; y: number };
/** A closed big splash, for the event the view reads. */
export type BigSplash = { kind: 'bigSplash'; tick: number; fruit: number; finger: number; swipe: number; x: number; y: number };

/** A chain needs this many fruit to be a big splash. */
export const BIG_SPLASH = 2;

/** Adds a fruit cut by `finger` in `swipe` at (x, y) on `tick`, closing that finger's older chain first. */
export function joinChain(chains: Chain[], hands: Hands, finger: number, swipe: number, tick: number, x: number, y: number, close: (c: Chain) => void) {
  const open = chains.find(c => c.finger === finger);
  if (open && (open.swipe !== swipe || tick - open.last > CHAIN_TICKS)) {
    chains.splice(chains.indexOf(open), 1);
    close(open);
  } else if (open) {
    open.fruit++;
    open.last = tick;
    open.x = x;
    open.y = y;
    return;
  }
  chains.push({ finger, swipe, fruit: 1, last: tick, x, y });
  // Kept in the fingers' touchdown order, so chains closing together close in that order.
  const order = (id: number) => hands.fingers.findIndex(f => f.id === id);
  chains.sort((a, b) => order(a.finger) - order(b.finger));
}

/** Whether a chain is still open on `tick`: its finger down, cutting in the same swipe, and its last fruit recent. */
export function chainOpen(c: Chain, hands: Hands, tick: number): boolean {
  const f = hands.fingers.find(g => g.id === c.finger);
  return !!f && f.cutting && !f.resting && !f.stale && f.swipe === c.swipe && tick - c.last <= CHAIN_TICKS;
}

/** Closes, in order, every chain no longer open, or every chain when `all` (the round's end). */
export function closeChains(chains: Chain[], hands: Hands, tick: number, all: boolean, close: (c: Chain) => void) {
  for (let i = 0; i < chains.length;) {
    const c = chains[i];
    if (!all && chainOpen(c, hands, tick)) {
      i++;
      continue;
    }
    chains.splice(i, 1);
    close(c);
  }
}
