/**
 * Worlds a round can be played in: a proved level seed, or Endless assembled only from proved
 * stretches (spec: Endless, Fairness). Worlds are pure functions of their key, cached for speed.
 */
import { generateCourse, generateStretch, rng, type Recipe } from "./generator";
import { restShareAt, speedScaleAt, STONE_COLS, type CrossingLevel } from "./levels";
import { proved } from "./proved";
import { restRow, stoneRow, type Row, type Stone, type World } from "./world";

/** Endless gets harder by distance until row 150, then holds. */
export const ENDLESS_TOP = 150;
export const TIER_ROWS = 25;
export const TIERS = ENDLESS_TOP / TIER_ROWS + 1;
/** Longest hazard run for stretches starting in each tier; 6 only from row 125. */
export const TIER_RUN = [2, 3, 4, 4, 5, 6, 6] as const;
export const tierOf = (row: number) => Math.min(TIERS - 1, Math.floor(row / TIER_ROWS));
/**
 * Each tier has one lane speed, from W1-1's in the first tier to W6-8's from row 150. A stretch
 * keeps its tier's speed in every row, and it is proved at exactly that speed.
 */
export const tierScale = (tier: number) => speedScaleAt((Math.min(tier, TIERS - 1) * TIER_ROWS) / ENDLESS_TOP);
/** The lane speed scale of a stretch that starts on this row. */
export const endlessScale = (row: number) => tierScale(tierOf(row));

/** Endless rows at the tier's speed. Its worlds' own rules don't apply; it mixes every ride. */
export function endlessRecipe(tier: number): Recipe {
  return {
    restShare: restShareAt(Math.min(ENDLESS_TOP, tier * TIER_ROWS + TIER_ROWS / 2) / ENDLESS_TOP),
    maxRun: TIER_RUN[tier],
    // The first tier is as gentle as W1-1: roads and logs, no trams.
    mix: { road: 0.5, water: 0.4, tram: tier === 0 ? 0 : 0.15 },
    speedScale: tierScale(tier),
    vehicles: ["car", "car", "bus"],
    rides: tier === 0 ? ["log4", "log4", "log3"] : ["log4", "log3", "raft", "canoe", "canoe"],
    roadGap: [3, 5],
    waterGap: [1, 2],
    roadSpeed: [1.4, 2.1],
    waterSpeed: [0.55, 0.8],
    tramSpeed: 9,
    blockers: 2,
  };
}
/** How long a stretch's hazard run is: about the rest share its tier asks for, never past its longest run. */
export function stretchRun(tier: number, seed: number) {
  const share = endlessRecipe(tier).restShare,
    want = (1.5 * (1 - share)) / share,
    r = rng(seed ^ 0x7e11);
  return Math.max(1, Math.min(TIER_RUN[tier], Math.round(want + (r.next() - 0.5) * 2)));
}
/** Worlds and stretches are pure functions of their key; each cache keeps at most this many. */
const CACHE_MAX = 64;
function capped<T>(map: Map<string, T>, key: string, value: T) {
  if (map.size >= CACHE_MAX) map.delete(map.keys().next().value!);
  map.set(key, value);
  return value;
}
/** A stretch's rows, at its tier's speed. */
const stretches = new Map<string, Row[]>();
export function stretchRows(tier: number, seed: number): Row[] {
  const key = `${tier}:${seed >>> 0}`;
  return stretches.get(key) ?? capped(stretches, key, generateStretch(endlessRecipe(tier), stretchRun(tier, seed), seed));
}

const plain = (r: number) => restRow(r % 3 === 2 ? "grass" : "sand");
const START = restRow("sand");

const cache = new Map<string, World>();
const remember = (world: World) => capped(cache, world.key, world);

/** A level's course for one seed. */
export function levelWorld(level: CrossingLevel, seed: number): World {
  const key = `${level.id}:${seed >>> 0}`,
    hit = cache.get(key);
  if (hit) return hit;
  const rows = generateCourse(level.recipe, level.distance, level.shellsPlaced, seed >>> 0);
  return remember({ key, finish: level.distance, row: (r) => rows[r] ?? plain(r) });
}

/**
 * Endless for one seed: an open start row, then stretches picked from the proved library of the tier
 * each one starts in, each at its tier's one speed. With no proved stretch the world refuses.
 */
export function endlessWorld(seed: number): World {
  const key = `endless:${seed >>> 0}`,
    hit = cache.get(key);
  if (hit) return hit;
  const rows: Row[] = [START],
    pick = rng((seed >>> 0) ^ 0xe0d1e55);
  const grow = (upTo: number) => {
    while (rows.length <= upTo) {
      const start = rows.length,
        tier = tierOf(start),
        library = proved.endless[tier] ?? [];
      if (!library.length) throw new Error(`Endless tier ${tier} has no proved stretches`);
      rows.push(...stretchRows(tier, pick.pick(library)));
    }
  };
  return remember({
    key,
    finish: Infinity,
    row: (r) => {
      if (r >= rows.length) grow(r);
      return rows[r];
    },
  });
}

/** The world a stretch was proved in: an open start row, the stretch at its tier's speed, then open rows. */
export function stretchWorld(tier: number, seed: number): World {
  const rows = [START, ...stretchRows(tier, seed)];
  return { key: `stretch:${tier}:${seed >>> 0}`, finish: rows.length - 1, row: (r) => rows[r] ?? plain(r) };
}

/**
 * Two distinct plausible decoy numbers in [1, 999] for a Number Lagoon stone row, never equal to `answer`.
 * Deterministic for the round's rng so wrong-stone bounces keep the exact same three stones.
 */
function pickDecoys(answer: number, step: number, r: ReturnType<typeof rng>): [number, number] {
  const offsets = step === 1 ? [-2, -1, 1, 2, 3] : step === 2 ? [-4, -2, -1, 1, 2, 4] : [-step, -2, -1, 1, 2, step, 2 * step];
  const pool: number[] = [];
  for (const d of offsets) {
    const v = answer + d;
    if (v >= 1 && v <= 999 && v !== answer && !pool.includes(v)) pool.push(v);
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = r.int(0, i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  for (let delta = 1; pool.length < 2; delta++) {
    for (const v of [answer + delta, answer - delta]) {
      if (v >= 1 && v <= 999 && v !== answer && !pool.includes(v)) pool.push(v);
    }
  }
  return [pool[0], pool[1]];
}

/**
 * Number Lagoon world (spec: Number Lagoon): alternating sandbar walkways (even rows) and calm
 * stone rows (odd rows, three stones each), no traffic, no drift, no blockers, no shells.
 */
export function countingWorld(numbers: readonly number[], seed: number, key = `count:${numbers.join(",")}:${seed >>> 0}`): World {
  const hit = cache.get(key);
  if (hit) return hit;
  const r = rng((seed >>> 0) ^ 0x4c414700),
    step = numbers.length >= 2 ? Math.abs(numbers[1] - numbers[0]) || 1 : 1,
    rows: Row[] = [START];
  let lastSlot = -1,
    streak = 0;
  for (let i = 0; i < numbers.length; i++) {
    const answer = numbers[i];
    let correctSlot = r.int(0, 2);
    if (correctSlot === lastSlot && streak >= 1) {
      correctSlot = (correctSlot + 1 + r.int(0, 1)) % 3;
    }
    streak = correctSlot === lastSlot ? streak + 1 : 0;
    lastSlot = correctSlot;
    const [d0, d1] = pickDecoys(answer, step, r),
      decoys = [d0, d1];
    let di = 0;
    const stones: Stone[] = STONE_COLS.map((col, idx) =>
      idx === correctSlot ? { col, value: answer, correct: true } : { col, value: decoys[di++], correct: false },
    );
    rows.push(stoneRow(stones));
    rows.push(restRow("sand"));
  }
  const finish = Math.max(1, numbers.length * 2 - 1);
  return remember({ key, finish, row: (idx) => rows[idx] ?? plain(idx) });
}

export function worldFor(level: CrossingLevel | "endless", seed: number): World {
  if (level === "endless") return endlessWorld(seed);
  if (level.counting) return countingWorld(level.numbers!, seed, `${level.id}:${seed >>> 0}`);
  return levelWorld(level, seed);
}
