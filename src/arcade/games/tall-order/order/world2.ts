/**
 * World 2's eight levels, "fruit that aren't on the order start falling" (spec-tall-order, "What makes each world
 * different", row W2; design note order p2.01, section 1; issue #513). Phase 2 builds ahead of the family's Phase 1
 * acceptance, so World 2 stays out of every list the shipped game reads until `order p2.09` opens it:
 * `ORDER_PHASE_2` is false, the play entry's levels are World 1's alone, and these levels are reachable only from the
 * engine's own rules lookup (levels.ts, `ruleLevel`), for the tests and the proofs.
 *
 * - **Pace.** One fruit every 1.5 s down to every 1.1 s, in seven even steps (360, 346, 333, 319, 305, 291, 278 and 264
 *   ticks). There are no pairs before World 3, so the pace is the time between every two drops.
 * - **Unneeded fruit** make up 10% of the fruit at level 1, rising in seven even steps to 25% at level 8. Each share is
 *   kept exactly as a fraction (70/700 to 175/700), so the slot timeline (slots.ts) counts its unneeded fruit in whole
 *   numbers, never in floating point.
 * - **Orders** grow from 3 to 6 fruit (3, 3, 4, 4, 5, 5, 6 and 6), every order using two kinds. A card and the one
 *   after it never share a kind, so the card on screen and the next one ask for four kinds and leave two free for an
 *   unneeded fruit (L138).
 *
 * Each level serves only the seeds the planning bot proved (prove.ts, proved2.ts), and its two star targets come from
 * those proofs, as World 1's do.
 */
import type { LevelId } from '../../../types';
import type { OrderLevel } from './levels';
import { provedWorld2 } from './proved2';
import { ticks } from './tuning';

/**
 * Phase 2's switch, local to the game (issue #513: "until Phase 2 opens on the map, the family build's map, shelf card
 * and W1-8 result are unchanged"). `order p2.09` turns it on with the rest of Phase 2. Typed as a boolean so the code
 * behind it is checked as if it could be either.
 */
export const ORDER_PHASE_2: boolean = false;

/** A share of fruit as an exact fraction. */
export type Share = { readonly num: number; readonly den: number };
export const shareOf = (s: Share) => s.num / s.den;

/** A World 2-6 level: World 1's descriptor, plus the shares its slot timeline tags. */
export type LookLevel = OrderLevel & {
  /** Unneeded fruit, a share of all fruit. */
  unneeded: Share;
  /** Kinds on every order. */
  kinds: 2;
};

/** The spec's row: 1.5 s → 1.1 s, 10% → 25% unneeded, orders 3 → 6. */
export const WORLD_2 = { firstPace: 1.5, lastPace: 1.1, firstUnneeded: 0.1, lastUnneeded: 0.25, lengths: [3, 3, 4, 4, 5, 5, 6, 6] } as const;
/** The unneeded share's denominator: 70/700 is 10%, each step adds 15/700, and 175/700 is 25%. */
const SHARE_DEN = 700;

export const world2Levels: readonly LookLevel[] = WORLD_2.lengths.map((orderLength, i) => {
  const index = i + 1, id = `w2-${index}` as LevelId, proved = provedWorld2[id];
  const pace = WORLD_2.firstPace - ((WORLD_2.firstPace - WORLD_2.lastPace) * i) / 7;
  const targets: readonly [number, number] = proved?.targets ?? [0, 0];
  return {
    id,
    world: 'w2',
    index,
    name: `Busy Stand ${index}`,
    goals: ['Finish the round', `Reach ${targets[0]} points`, `Reach ${targets[1]} points`],
    paceTicks: ticks(pace),
    orderLength,
    targets,
    seeds: proved?.seeds ?? [],
    unneeded: { num: Math.round((WORLD_2.firstUnneeded + ((WORLD_2.lastUnneeded - WORLD_2.firstUnneeded) * i) / 7) * SHARE_DEN), den: SHARE_DEN },
    kinds: 2,
  };
});

/** A World 2 level for an id, or undefined. */
export const world2Level = (id: LevelId | 'endless'): LookLevel | undefined => world2Levels.find(level => level.id === id);
/** Whether a level is one of the look-ahead worlds (World 2 on), which drop on the slot timeline (slots.ts). */
export const isLookLevel = (level: OrderLevel): level is LookLevel => 'unneeded' in level;
