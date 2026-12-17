/**
 * Worlds a round can be played in: a proved level seed, or Endless assembled only from proved
 * stretches (spec: Endless, Fairness). Worlds are pure functions of their key, cached for speed.
 */
import { generateCourse, generateStretch, rng, type Recipe } from "./generator";
import { restShareAt, speedScaleAt, type CrossingLevel } from "./levels";
import { proved } from "./proved";
import { restRow, scaleLane, type Row, type World } from "./world";

/** Endless gets harder by distance until row 150, then holds. */
export const ENDLESS_TOP = 150;
export const TIER_ROWS = 25;
export const TIERS = 7;
/** Longest hazard run for stretches starting in each tier; 6 only from row 125. */
export const TIER_RUN = [2, 3, 4, 4, 5, 6, 6] as const;
export const tierOf = (row: number) => Math.min(TIERS - 1, Math.floor(row / TIER_ROWS));
/** First and last row a stretch of this tier can start on, capped at the top of the curve. */
export const tierRows = (tier: number): [number, number] =>
  tier === TIERS - 1 ? [ENDLESS_TOP, ENDLESS_TOP] : [tier * TIER_ROWS, Math.min(ENDLESS_TOP, tier * TIER_ROWS + TIER_ROWS - 1)];
export const endlessScale = (row: number) => speedScaleAt(row / ENDLESS_TOP);
/** The slowest and fastest speed scale a tier's stretches can appear at. */
export const tierScales = (tier: number): [number, number] => tierRows(tier).map(endlessScale) as [number, number];

/** Endless rows at unit speed. Its worlds' own rules don't apply; it mixes every ride. */
export function endlessRecipe(tier: number): Recipe {
  return {
    restShare: restShareAt(Math.min(ENDLESS_TOP, tier * TIER_ROWS + TIER_ROWS / 2) / ENDLESS_TOP),
    maxRun: TIER_RUN[tier],
    // The first tier is as gentle as W1-1: roads and logs, no trams.
    mix: { road: 0.5, water: 0.4, tram: tier === 0 ? 0 : 0.15 },
    speedScale: 1,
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
/** A stretch at unit speed. */
const stretches = new Map<string, Row[]>();
export function stretchRows(tier: number, seed: number): Row[] {
  const key = `${tier}:${seed}`;
  let rows = stretches.get(key);
  if (!rows) {
    rows = generateStretch(endlessRecipe(tier), stretchRun(tier, seed), seed);
    stretches.set(key, rows);
  }
  return rows;
}
const scaled = (rows: readonly Row[], scale: number) => rows.map((r) => (r.lane ? { ...r, lane: scaleLane(r.lane, scale) } : r));

const plain = (r: number) => restRow(r % 3 === 2 ? "grass" : "sand");
const START = restRow("sand");

const cache = new Map<string, World>();
function remember(world: World) {
  if (cache.size > 64) cache.delete(cache.keys().next().value!);
  cache.set(world.key, world);
  return world;
}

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
 * each one starts in, at the speed of the row it starts on. With no proved stretch the world refuses.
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
      rows.push(...scaled(stretchRows(tier, pick.pick(library)), endlessScale(start)));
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

/** The world a stretch was proved in: an open start row, the stretch at one speed, then open rows. */
export function stretchWorld(tier: number, seed: number, scale: number): World {
  const rows = [START, ...scaled(stretchRows(tier, seed), scale)];
  return { key: `stretch:${tier}:${seed}:${scale}`, finish: rows.length - 1, row: (r) => rows[r] ?? plain(r) };
}

export const worldKey = (level: CrossingLevel | "endless", seed: number) => (level === "endless" ? `endless:${seed >>> 0}` : `${level.id}:${seed >>> 0}`);
export function worldFor(level: CrossingLevel | "endless", seed: number): World {
  return level === "endless" ? endlessWorld(seed) : levelWorld(level, seed);
}
