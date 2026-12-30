/**
 * World 2's rows of the difficulty table and its rest beat (spec-tall-order, "What makes each world different" and
 * L159; issue #513), held beside the game until `order p2.09` folds them into the shared table (the `splash p2.01`
 * pattern). The game's own Phase 2 table is World 1's rows (difficulty.ts) followed by World 2's, checked with the
 * shared rule in the game's own test (tests/order-w2.test.ts): it never gets easier from W1-1 to W2-8 except at the
 * recorded rest beat, and Helper is never harder.
 *
 * Every number is read from what the round drops on every seed the level serves, never retyped from the level list:
 *
 * - the drop pace, the shortest time between two drops (World 2 has no pairs, so every two drops);
 * - the pair share, of drops (World 2 drops none);
 * - the longest order, from the round's planned cards;
 * - the unneeded share of fruit, from the slot timeline's tags, which are exactly the drops with Helper off;
 * - the out-of-turn share (none before World 5).
 *
 * Helper's rows add the unneeded share with Helper on, read from a Helper round's drops: none.
 */
import type { EasingNote, GameTable, HelperRow, LevelRow } from '../../../boundaries';
import { createOrder, orderStep } from './engine';
import { helperRows, levelRow, ORDER_METRICS } from './difficulty';
import { orderLevels } from './levels';
import { lookCard } from './look';
import { cardNeed } from './orders';
import { slotTimeline } from './slots';
import { TICKS_PER_SECOND } from './tuning';
import { world2Levels, type LookLevel } from './world2';

const round = (n: number) => Number(n.toFixed(4));

/** A World 2 level's row: the hardest each served seed asks. */
export function lookRow(level: LookLevel, seeds: readonly number[] = level.seeds): LevelRow {
  let pace = Infinity, unneeded = 0, length = 0;
  for (const seed of seeds) {
    const slots = slotTimeline(level, seed);
    for (let i = 1; i < slots.length; i++) pace = Math.min(pace, (slots[i].ref - slots[i - 1].ref) / TICKS_PER_SECOND);
    unneeded = Math.max(unneeded, slots.filter(s => s.tag === 'unneeded').length / slots.length);
    // Every order is planned at the level's length; only the cut near the end shortens one.
    length = Math.max(length, cardNeed(lookCard(seed, 0, level.orderLength)));
  }
  return { level: level.id, values: { pace: round(pace), pairs: 0, length, unneeded: round(unneeded * 100), outOfTurn: 0 } };
}

/** The share of fruit a whole Helper round drops as unneeded, on the level's first served seed: every fruit caught. */
export function helperUnneeded(level: LookLevel): number {
  let s = createOrder(level, level.seeds[0], true), unneeded = 0;
  while (s.phase === 'play') {
    const seen = s.drops, f = s.fruit[0];
    if (f) s = orderStep(s, { type: 'move', id: 1, x: f.x }, 0);
    s = orderStep(s, { type: 'tick' }, 1 / 4);
    unneeded += s.fruit.filter(g => g.n >= seen && g.tag === 'unneeded').length;
  }
  return round((unneeded / s.drops) * 100);
}

/** World 2's Helper rows: World 1's fall and tray, and the unneeded share, none with Helper on. */
export const lookHelperRows = (level: LookLevel, unneeded: number): HelperRow[] => [...helperRows(level), { level: level.id, metric: 'unneeded', off: unneeded, on: helperUnneeded(level), harder: 'up' }];

/** The game's own Phase 2 table: World 1's rows, then World 2's. */
export function phase2Table(): GameTable {
  const rows2 = world2Levels.map(level => lookRow(level));
  return {
    game: 'tall-order', metrics: ORDER_METRICS,
    rows: [...orderLevels.map(level => levelRow(level)), ...rows2],
    helper: [...orderLevels.flatMap(helperRows), ...world2Levels.flatMap((level, i) => lookHelperRows(level, rows2[i].values.unneeded as number))],
  };
}

const W2_TEACHES = 'fruit the order doesn’t need';
/**
 * W2-1's rest beat (L159): World 2 starts on orders of three fruit after W1-8's five (40%, the largest), and one drop
 * every 1.5 s after W1-8's 1.2 s (25%), while unneeded fruit start falling. Each measure eases by at most 40%.
 */
export const orderWorld2Beats: readonly EasingNote[] = [
  {
    game: 'tall-order', level: 'w2-1', metric: 'length', upTo: 40,
    restBeat: { teaches: W2_TEACHES, reason: 'World 2’s first orders are three fruit of two kinds, after W1-8’s five of one kind, so a child has room to look before catching while unneeded fruit start falling.' },
  },
  {
    game: 'tall-order', level: 'w2-1', metric: 'pace', upTo: 25,
    restBeat: { teaches: W2_TEACHES, with: 'length', reason: 'World 2 starts at one drop every 1.5 s, after W1-8’s 1.2 s, so each fruit gives time to read the card and step aside from one it doesn’t ask for.' },
  },
];
