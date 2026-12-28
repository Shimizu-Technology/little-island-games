/**
 * Fruit Splash's levels for Phase 1: World 1's eight, and Free Play (spec-fruit-splash: "Phases", Phase 1; "What
 * makes each world different"). The map shows World 1 and Free Play only, because the level list holds World 1 alone
 * (presentation.ts `shownWorlds`).
 *
 * splash p2.01: World 2's eight levels bring the sleepy puffer fish. They are built and proved here, beside World 1,
 * but stay out of the level list the game ships (`splashLevels`) until Phase 2 opens on the map (`PHASE_TWO_OPEN`,
 * turned on by splash p2.09). The engine, the bot and the proofs reach them through `knownSplashLevel`.
 *
 * Free Play's ramp and its proved stretches are stretches.ts's.
 *
 * World 1 is fruit only. Its pace runs from 1 toss every 2.6 s at level 1 to 1–2 fruit (1.5 on average) every 2.0 s
 * at level 8, with two-fruit tosses from level 3. Each level's recipe fixes how many of its tosses carry two fruit, so
 * every seed of a level has exactly the same objects per toss; the seed chooses which tosses they are.
 *
 * Each level serves eight seeds the planning bot proves (prove.ts), and one pair of star targets in points set from the
 * lowest of the bot's best scores across them: ⌊0.5⌋ of it for the 2nd star and ⌊0.7⌋ for the 3rd. Both come from
 * proved.ts, which tests/splash-proofs-write.test.ts writes; the level card shows the targets as its goal lines.
 */
import type { ArcadeLevel, LevelId } from '../../../types';
import { provedSplash } from './proved';
import { provedWorldTwo } from './provedTwo';
import { FIRST_TOSS_TICKS, ROUND_TICKS } from './tuning';

/** How a round tosses: the ticks between tosses, and how many of its tosses carry two fruit. */
export type TossRecipe = {
  /** Ticks between one toss's first launch and the next's. */
  readonly tossTicks: number;
  /** Tosses that carry two fruit; the rest carry one. */
  readonly pairs: number;
  /**
   * Tosses that carry one fruit and a sleepy puffer fish (World 2 on). None in World 1. Every round of a level with
   * puffer fish has exactly this many with Helper off, and none with Helper on (spec: "The sleepy puffer fish").
   */
  readonly puffers?: number;
};

export type SplashLevel = ArcadeLevel & {
  readonly recipe: TossRecipe;
  /** The seeds this level serves; a round draws one of them. */
  readonly seeds: readonly number[];
  /** The 2nd- and 3rd-star targets, in points. */
  readonly targets: readonly [number, number];
};

/** Tosses in a round at this pace: from 1.5 s, one every `tossTicks`, none after 60 s. */
export const roundTosses = (tossTicks: number) => Math.floor((ROUND_TICKS - FIRST_TOSS_TICKS) / tossTicks) + 1;

/**
 * World 1, level 1 to 8. The time between tosses falls evenly from 2.6 s to 2.0 s (624 to 480 ticks), and the
 * two-fruit tosses rise from none to half of level 8's 30 tosses, so objects per toss runs 1, 1, 1.12, 1.2, 1.27,
 * 1.33, 1.41, 1.5.
 */
export const WORLD_ONE: readonly TossRecipe[] = [
  { tossTicks: 624, pairs: 0 },
  { tossTicks: 603, pairs: 0 },
  { tossTicks: 583, pairs: 3 },
  { tossTicks: 562, pairs: 5 },
  { tossTicks: 542, pairs: 7 },
  { tossTicks: 521, pairs: 9 },
  { tossTicks: 501, pairs: 12 },
  { tossTicks: 480, pairs: 15 },
];
/** Seeds each World 1 level serves (the build lead's call: 8 per level). */
export const SEEDS_PER_LEVEL = 8;

/** The `k`th seed (from 1) the prover tries for level `index`: spread over the generator's range, different for every level. */
export const candidateSeed = (index: number, k: number) => (index * 0x9e3779b1 + k * 0x85ebca6b) >>> 0;
/** A level's place among every world's, from 1: World 1's are 1 to 8, World 2's 9 to 16, so each tries its own seeds. */
export const levelOrdinal = (level: Pick<ArcadeLevel, 'world' | 'index'>) => (Number(level.world.slice(1)) - 1) * 8 + level.index;

/**
 * World 2, level 1 to 8 (spec-fruit-splash: "What makes each world different", W2; issue #488). Its own idea is the
 * sleepy puffer fish: 3 in every round, each beside one fruit, never in the first 10 s.
 *
 * - **Pace.** The time between tosses runs from 2.2 s at level 1 to 1.8 s at level 8 (528 to 432 ticks), and objects
 *   per toss (puffer fish included) from 1.4 to 1.5, every toss one or two objects. Neither can be exact everywhere in
 *   whole objects: a 60 s round at 2.2 s makes 27 tosses, so W2-1 has 38 objects (1.41 a toss), and at 1.8 s it makes
 *   33, so W2-8 has 49 (1.48 a toss; 50 would be 50.5 a minute, over the cap). Between them both rise level by level,
 *   never falling: W2-7 tosses every 1.825 s (438 ticks), not 1.86 s, so it makes 33 tosses like W2-8 and keeps 49
 *   objects without asking more of a toss than W2-8 does.
 * - **No more than 50 objects a minute** anywhere: W2-8, the busiest, is 49.5.
 * - **The rest beat.** W2-1 eases as the puffer fish arrives: 2.2 s between tosses after W1-8's 2.0 s (10% slower) and
 *   1.41 objects a toss after W1-8's 1.5 (the spec's 6.7% fewer, 6.2% in whole objects). Both are recorded with that
 *   reason in the game's own Phase 2 notes (difficulty.ts).
 */
export const WORLD_TWO: readonly TossRecipe[] = [
  { tossTicks: 528, pairs: 8, puffers: 3 },
  { tossTicks: 514, pairs: 9, puffers: 3 },
  { tossTicks: 501, pairs: 10, puffers: 3 },
  { tossTicks: 487, pairs: 10, puffers: 3 },
  { tossTicks: 473, pairs: 11, puffers: 3 },
  { tossTicks: 459, pairs: 12, puffers: 3 },
  { tossTicks: 438, pairs: 13, puffers: 3 },
  { tossTicks: 432, pairs: 13, puffers: 3 },
];

/**
 * Phase 2 is on the map. Off until splash p2.09 lists Phase 2's worlds: until then the game ships World 1 alone, so the
 * family build's map, shelf card and W1-8 result (Play again or the map, no next level) stay as they are.
 */
export const PHASE_TWO_OPEN = false;

/** A world's proved levels: its served seeds and targets. */
const WORLDS = { w1: { recipes: WORLD_ONE, proved: provedSplash, name: 'Lagoon toss' }, w2: { recipes: WORLD_TWO, proved: provedWorldTwo, name: 'Sleepy puffer' } } as const;

/**
 * One level, from its world's recipe and proved data. A World 1 level without its proved seeds stops the game loading.
 * A World 2 level is not listed yet, so before its seeds are proved (tests/splash-world2-proofs-write.test.ts) it is a
 * draft with no seeds and no targets, which the prover plays; tests/splash-world2-proofs.test.ts refuses a draft.
 */
function level(world: keyof typeof WORLDS, index: number): SplashLevel {
  const w = WORLDS[world], recipe = w.recipes[index - 1], id = `${world}-${index}` as LevelId;
  const proved = w.proved[id] ?? (world === 'w2' ? { seeds: [], targets: [0, 0] as const } : undefined);
  if (!proved || (world === 'w1' && proved.seeds.length !== SEEDS_PER_LEVEL)) throw new Error(`Fruit Splash has no proved seeds for ${id}`);
  const targets = proved.targets;
  return {
    id,
    world,
    index,
    name: `${w.name} ${index}`,
    goals: ['Finish the round', `Reach ${targets[0]} points`, `Reach ${targets[1]} points`],
    recipe,
    seeds: proved.seeds,
    targets,
  };
}

const worldOne: readonly SplashLevel[] = Array.from({ length: 8 }, (_, i) => level('w1', i + 1));
/** World 2's eight levels, proved, but not on the map until Phase 2 opens. */
export const worldTwoLevels: readonly SplashLevel[] = Array.from({ length: 8 }, (_, i) => level('w2', i + 1));

/** The levels the game lists, whether Phase 2 is open or not: World 1, then World 2 once it is. */
export const shippedLevels = (phaseTwo: boolean): readonly SplashLevel[] => (phaseTwo ? [...worldOne, ...worldTwoLevels] : worldOne);
/** The level list the game ships: its map, its shelf card and its next-level choice read only this. */
export const splashLevels: readonly SplashLevel[] = shippedLevels(PHASE_TWO_OPEN);

/** A level the game lists. */
export function splashLevel(id: LevelId): SplashLevel {
  const found = splashLevels.find(l => l.id === id);
  if (!found) throw new Error(`Fruit Splash has no level ${id}`);
  return found;
}

/** Every level the rules know, listed or not: what the engine, the bot and the proofs play. */
const known: readonly SplashLevel[] = [...worldOne, ...worldTwoLevels];
export const isKnownSplashLevel = (id: string) => known.some(l => l.id === id);
export function knownSplashLevel(id: LevelId): SplashLevel {
  const found = known.find(l => l.id === id);
  if (!found) throw new Error(`Fruit Splash has no level ${id}`);
  return found;
}

/** The seed a level's round plays, from any number the screen draws: always one of the level's served seeds. */
export const servedSeed = (level: SplashLevel, entropy: number) => level.seeds[(entropy >>> 0) % level.seeds.length];
