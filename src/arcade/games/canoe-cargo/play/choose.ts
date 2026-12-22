/**
 * Canoe Cargo's levels (spec: "Levels"). Every world, Number Voyage and Free Play play the 3D canoe
 * hold, each level with its own card, goal line, Helper words and rules, and its proved seeds.
 *
 * A level is served only from the seeds the planning bot proved for it (cargo/proved.ts), and every
 * one of the 56 levels has its pool, so the list below is built from that file and never serves an
 * unproved seed.
 */
import { worldIds, worldRank, type ArcadeLevel, type LevelId } from '../../../types';
import { cargoTarget, isVoyage, voyageSum } from '../cargo/pace';
import { provedCargo } from '../cargo/proved';

/** A level as the game plays it: its id, world and name, with hearts-based star goals and its proved seeds. */
export type Cargo3DLevel = ArcadeLevel & {
  /** Canoes to send. */
  readonly target: number;
  /** The proved seed pool the round is served from. */
  readonly seeds: readonly number[];
};

type Pool = { readonly levels: Readonly<Record<string, readonly number[]>> };

/** Each world's level names, from World 1 to World 6; Number Voyage's levels are "Number voyage". */
const WORLD_NAMES = ['Picnic packing', 'Precious crates', 'Moon tide', 'Narrow passage', 'Shifting stacks', 'Star compass'] as const;

/** The game's own level for this one, or null when `pool` holds no proved seeds or the level has no canoe target. */
export function cargo3DLevel(level: Pick<ArcadeLevel, 'id' | 'world' | 'index' | 'name'>, pool: Pool = provedCargo): Cargo3DLevel | null {
  const seeds = pool.levels[level.id] ?? [], target = cargoTarget(level.id);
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

/** All 56 levels in map order: Worlds 1 to 6, then Number Voyage, eight each. */
export const cargoLevels: readonly Cargo3DLevel[] = worldIds.flatMap((world) => Array.from({ length: 8 }, (_, i) => {
  const id = `${world}-${i + 1}` as LevelId,
    name = `${world === 'learn' ? 'Number voyage' : WORLD_NAMES[worldRank(world)]} ${i + 1}`,
    level = cargo3DLevel({ id, world, index: i + 1, name });
  if (!level) throw new Error(`Canoe Cargo ${id} has no proved seeds`);
  return level;
}));

export function cargoLevel(id: LevelId): Cargo3DLevel {
  const level = cargoLevels.find((l) => l.id === id);
  if (!level) throw new Error('Unknown cargo level');
  return level;
}

/**
 * Number Voyage's three star goals on its level card (spec decision Q8): send the canoes; miss the sum
 * in one row at most, with no wave; make the sum in every row, with no wave. They never mention hearts.
 */
export function voyageGoals(target: number, sum: number): [string, string, string] {
  return [`Send ${target} canoes`, `Miss ${sum} in one row at most, with no wave`, `Make ${sum} in every row, with no wave`];
}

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
