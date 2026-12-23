/**
 * World 1's difficulty rows (spec-fruit-splash: "Everything around the game", the difficulty table and its build
 * check). Every number is read from the tosses each level's served seeds make, never retyped from the recipe:
 *
 * - toss pace: the shortest time between two tosses in any served seed (smaller is harder);
 * - objects per toss: the most any served seed averages (larger is harder);
 * - pull: the strongest pull on any tossed fruit (a stronger pull is a faster arc);
 * - puffer share: the largest share of puffer fish in any served seed (none in World 1).
 *
 * The rows stay beside the game while it is switched off: `table(game)` in boundaries.ts takes only a playable game.
 * Its own test checks them with the shared check, and the switch-on change adds the game's case there (splash p1.19).
 * Helper's rows arrive with Helper's arcs (splash p1.10).
 */
import type { GameTable, LevelRow } from '../../../boundaries';
import { splashLevels } from './levels';
import { roundPlan } from './tosses';
import { TICKS_PER_SECOND } from './tuning';

const round = (n: number) => Number(n.toFixed(4));

/** One level's row, the hardest of every seed it serves. */
export function levelRow(level: (typeof splashLevels)[number]): LevelRow {
  let pace = Infinity, perToss = 0, pull = 0, puffers = 0;
  for (const seed of level.seeds) {
    const plan = roundPlan(level, seed), objects = plan.flatMap(t => t.objects);
    for (let i = 1; i < plan.length; i++) pace = Math.min(pace, (plan[i].tick - plan[i - 1].tick) / TICKS_PER_SECOND);
    perToss = Math.max(perToss, objects.length / plan.length);
    for (const o of objects) pull = Math.max(pull, o.pull);
    puffers = Math.max(puffers, objects.filter(o => (o.kind as string) === 'puffer').length / objects.length);
  }
  return { level: level.id, values: { pace: round(pace), perToss: round(perToss), pull: round(pull), puffers: round(puffers) } };
}

export function splashWorldOneTable(): GameTable {
  return {
    game: 'fruit-splash',
    metrics: [
      { id: 'pace', label: 'Time between tosses', harder: 'down', kind: 'spawn', unit: 's' },
      { id: 'perToss', label: 'Objects per toss', harder: 'up', kind: 'workload' },
      { id: 'pull', label: 'Pull on whole fruit', harder: 'up', kind: 'reaction', unit: 'H/s²' },
      { id: 'puffers', label: 'Puffer fish share', harder: 'up', kind: 'hazard' },
    ],
    rows: splashLevels.map(levelRow),
    helper: [],
  };
}
