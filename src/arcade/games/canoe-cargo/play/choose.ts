/**
 * Which Canoe Cargo a level plays (spec: "Off switch"). A world in `CARGO_3D` plays the 3D canoe hold
 * with its own card, goal line, Helper words and rules; every other world, Number Voyage included,
 * keeps today's 2D Canoe Cargo, its card and its header exactly as they are.
 *
 * The set is the only switch. For the gate build (CC1.17) it holds every world, Number Voyage and Endless. It lives
 * in play/switch.ts, which loads nothing else, and is re-exported here. Every helper here takes the
 * set to read as an argument, so a test can pass its own, an empty one included, without changing the
 * exported one.
 *
 * A level plays in 3D only when its world is switched on and the planning bot has proved its seeds
 * (cargo/proved.ts). That file decides which levels can be served, so the board serves whatever it
 * holds (every world and Number Voyage, all proved) with no change here, and never serves an unproved seed.
 */
import type { ArcadeHeaderMode } from '../../../plays';
import type { ArcadeLevel } from '../../../types';
import { cargoTarget, isVoyage, voyageSum } from '../cargo/pace';
import { provedCargo } from '../cargo/proved';
import { CARGO_3D, type Cargo3DSwitch } from './switch';

export { CARGO_3D, type Cargo3DSwitch };

/** A level as the 3D game plays it: today's id, world and name, with hearts-based star goals and its proved seeds. */
export type Cargo3DLevel = ArcadeLevel & {
  /** Canoes to send. */
  readonly target: number;
  /** The proved seed pool the round is served from. */
  readonly seeds: readonly number[];
};

type Pool = { readonly levels: Readonly<Record<string, readonly number[]>> };

/** The 3D game's own level for this one, or null while today's 2D board plays it. */
export function cargo3DLevel(level: Pick<ArcadeLevel, 'id' | 'world' | 'index' | 'name'>, on: Cargo3DSwitch = CARGO_3D, pool: Pool = provedCargo): Cargo3DLevel | null {
  if (!on.has(level.world)) return null;
  const seeds = pool.levels[level.id] ?? [], target = cargoTarget(level.id);
  // No proved pool or no canoe target yet: the rules for this level are not ready, so the old board plays it.
  if (!seeds.length || target === null) return null;
  return {
    id: level.id,
    world: level.world,
    index: level.index,
    name: level.name,
    target,
    seeds,
    goals: isVoyage(level.id) ? voyageGoals(target, voyageSum(level.id)) : [`Send ${target} canoes`, 'Need one wave rescue at most', 'Need no wave rescue'],
  };
}

/**
 * Number Voyage's three star goals on its level card (spec decision Q8): send the canoes; miss the sum
 * in one row at most, with no wave; make the sum in every row, with no wave. They never mention hearts.
 */
export function voyageGoals(target: number, sum: number): [string, string, string] {
  return [`Send ${target} canoes`, `Miss ${sum} in one row at most, with no wave`, `Make ${sum} in every row, with no wave`];
}

/** Free Play plays in 3D when it is switched on; it needs no seed pool. */
export const playsCargo3D = (level: Pick<ArcadeLevel, 'id' | 'world' | 'index' | 'name'> | 'endless', on: Cargo3DSwitch = CARGO_3D, pool: Pool = provedCargo) =>
  level === 'endless' ? on.has('endless') : cargo3DLevel(level, on, pool) !== null;

/**
 * Round entropy to a served seed. A scored level plays one of its proved seeds, chosen by the entropy
 * the shared screen makes for every start and retry; Free Play keeps that entropy as free play.
 */
export function cargoScoredSeed(level: Pick<Cargo3DLevel, 'seeds'> | 'endless', entropy: number): number {
  const e = (Number.isFinite(entropy) ? Math.trunc(entropy) : 0) >>> 0;
  if (level === 'endless') return e;
  if (!level.seeds.length) throw new Error('A 3D cargo level needs a proved seed pool');
  return level.seeds[e % level.seeds.length];
}

/**
 * The shared header for a round. The 3D hold uses "controls": a slim see-through bar holding only
 * Back and Pause, with the board drawing canoes (or the Endless score), hearts and score in the
 * middle of it. Today's 2D board keeps today's header (undefined).
 */
export function cargoHeaderMode(level: Pick<ArcadeLevel, 'id' | 'world' | 'index' | 'name'> | 'endless', on: Cargo3DSwitch = CARGO_3D): ArcadeHeaderMode | undefined {
  return playsCargo3D(level, on) ? 'controls' : undefined;
}

