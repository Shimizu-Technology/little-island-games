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
 *
 * splash p2.01: World 2's rows, and the rest beat at W2-1, go in the game's own Phase 2 table (`splashPhaseTwoTable`,
 * World 1's rows then World 2's) and notes (`splashPhaseTwoBeats`), checked by its own test with the shared check, until
 * splash p2.09 folds them into the live table. From World 2 on a toss that brings a puffer fish without Helper brings
 * the fruit alone with it, so Helper's objects per toss are fewer there, never more.
 *
 * The puffer share is judged world by world (`scope: "world"`), as Crab Crossing's longest hazard run is: every World 2
 * round has the same 3 puffer fish, while its objects rise from 38 to 49, so the share falls a little level by level
 * though nothing gets easier. Whole objects can't keep it rising: 3 of 38 is 7.9%, and the next level's 40 objects
 * would need 4 of them, 10%, after which every level would need exactly one in ten. Each world's hardest share must
 * still never fall below the world before's. World 1's rows are 0 either way.
 */
import type { EasingNote, GameTable, HelperRow, LevelRow, MetricSpec } from '../../../boundaries';
import { tossFlown } from './arc';
import { splashLevels, worldTwoLevels } from './levels';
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

const METRICS: readonly MetricSpec[] = [
  { id: 'pace', label: 'Time between tosses', harder: 'down', kind: 'spawn', unit: 's' },
  { id: 'perToss', label: 'Objects per toss', harder: 'up', kind: 'workload' },
  { id: 'pull', label: 'Pull on whole fruit', harder: 'up', kind: 'reaction', unit: 'H/s²' },
  { id: 'puffers', label: 'Puffer fish share', harder: 'up', kind: 'hazard', scope: 'world' },
];

const tableOf = (levels: readonly Level[]): GameTable => ({ game: 'fruit-splash', metrics: METRICS, rows: levels.map(levelRow), helper: levels.flatMap(helperRows) });

/** The table the game ships with Phase 1: World 1's rows. */
export const splashWorldOneTable = (): GameTable => tableOf(splashLevels.filter(l => l.world === 'w1'));
/** Phase 2's table so far: World 1's rows, then World 2's, kept beside the game until splash p2.09. */
export const splashPhaseTwoTable = (): GameTable => tableOf([...splashLevels.filter(l => l.world === 'w1'), ...worldTwoLevels]);

/** W2-1 eases as the puffer fish arrives (spec: "What makes each world different", the rest beats). */
const W2_REASON = 'World 2 opens on the sleepy puffer fish, so its first level tosses a little slower and a little lighter than W1-8 while a child learns to look before they swipe.';
/**
 * The rest beat at W2-1, in the game's own Phase 2 notes: 10% slower tosses (2.0 s to 2.2 s) and the spec's 6.7% fewer
 * objects (1.5 to 1.4 a toss; 1.41 in whole objects, 6.2%), each bound just above its exact share. The objects note sits
 * beside the pace note, at the same step.
 */
export const splashPhaseTwoBeats: readonly EasingNote[] = [
  { game: 'fruit-splash', level: 'w2-1', metric: 'pace', upTo: 10.1, restBeat: { teaches: 'the sleepy puffer fish', reason: W2_REASON } },
  { game: 'fruit-splash', level: 'w2-1', metric: 'perToss', upTo: 6.7, restBeat: { teaches: 'the sleepy puffer fish', reason: W2_REASON, with: 'pace' } },
];
