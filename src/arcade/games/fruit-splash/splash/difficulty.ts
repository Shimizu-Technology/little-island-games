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
 *
 * Helper's rows read the same served seeds flown Helper's way: the same pace and objects per toss (Helper changes how
 * fruit fly, never how many come or when), a weaker pull, and never fewer seconds in the air.
 */
import type { GameTable, HelperRow, LevelRow } from '../../../boundaries';
import { tossFlown } from './arc';
import { splashLevels } from './levels';
import { roundPlan } from './tosses';
import { TICKS_PER_SECOND } from './tuning';

const round = (n: number) => Number(n.toFixed(4));

type Level = (typeof splashLevels)[number];

/** One level's numbers flown one way, the hardest of every seed it serves; `air` is the shortest time any fruit hangs. */
function measure(level: Level, helper: boolean) {
  let pace = Infinity, perToss = 0, pull = 0, puffers = 0, air = Infinity;
  for (const seed of level.seeds) {
    const plan = roundPlan(level, seed), tosses = plan.map((t, i) => ({ tick: t.tick, objects: tossFlown(t.objects, helper, i) }));
    const objects = tosses.flatMap(t => t.objects);
    for (let i = 1; i < tosses.length; i++) pace = Math.min(pace, (tosses[i].tick - tosses[i - 1].tick) / TICKS_PER_SECOND);
    perToss = Math.max(perToss, objects.length / tosses.length);
    for (const o of objects) {
      pull = Math.max(pull, o.pull);
      air = Math.min(air, (o.land - o.launch) / TICKS_PER_SECOND);
    }
    puffers = Math.max(puffers, objects.filter(o => (o.kind as string) === 'puffer').length / objects.length);
  }
  return { pace: round(pace), perToss: round(perToss), pull: round(pull), puffers: round(puffers), air: round(air) };
}

/** One level's row, the hardest of every seed it serves. */
export function levelRow(level: Level): LevelRow {
  const { pace, perToss, pull, puffers } = measure(level, false);
  return { level: level.id, values: { pace, perToss, pull, puffers } };
}

/** One level's Helper rows: each number off and on, never harder with Helper. */
export function helperRows(level: Level): HelperRow[] {
  const off = measure(level, false), on = measure(level, true);
  return [
    { level: level.id, metric: 'pace', off: off.pace, on: on.pace, harder: 'down' },
    { level: level.id, metric: 'perToss', off: off.perToss, on: on.perToss, harder: 'up' },
    { level: level.id, metric: 'pull', off: off.pull, on: on.pull, harder: 'up' },
    { level: level.id, metric: 'air', off: off.air, on: on.air, harder: 'down' },
  ];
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
    helper: splashLevels.flatMap(helperRows),
  };
}
