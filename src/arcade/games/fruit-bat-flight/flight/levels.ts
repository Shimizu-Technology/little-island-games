/**
 * The flight's level table (spec-fruit-bat: "Trees, openings and pace", "What makes each world
 * different", Endless, Goals). The card, the goals and the engine read these same numbers.
 *
 * Drift, breathing, gusts and the tailwind are data on a recipe, so every world is an entry here
 * with no engine change (p2.05). Each world adds its own idea and keeps the moving openings and
 * wind of the worlds before it. Number Canopy (p2.10) will set `counting`; no counting level is
 * served by this engine yet.
 */
import { flightLevel as oldLevel } from "../../scrolling/content";
import { levelNumber, worldOf, type ArcadeLevel, type LevelId, type WorldId } from "../../../types";
import { provedFlight } from "./proved";
import { GUST_MAX, MIN_TREE_SECONDS, MOVE_MAX, OPEN_MIN } from "./tuning";

/** A gust schedule, in seconds of flying: calm, then streaks for `warn`, then wind for `blow`. */
export type GustPlan = {
  /** The share by which the fall's pull and fastest speed change while it blows. */
  readonly strength: number;
  readonly calm: readonly [number, number];
  readonly warn: number;
  readonly blow: readonly [number, number];
};
export type FlightRecipe = {
  /** Forward speed in H/s, Helper off. */
  readonly speed: number;
  /** Distance between tree centres in H; the time between trees is spacing / speed. */
  readonly spacing: number;
  /** Opening height in H, Helper off. */
  readonly open: number;
  /** Typical and biggest change in height from one opening's middle to the next. */
  readonly typical: number;
  readonly biggest: number;
  /** Openings drift up and down by an amount in this range each way, at most `speed` H/s. */
  readonly drift: { readonly amp: readonly [number, number]; readonly speed: number } | null;
  /** Opening heights breathe by `amp` each way, changing by at most `speed` H/s, so each edge moves at half of that. */
  readonly breathe: { readonly amp: number; readonly speed: number } | null;
  readonly gust: GustPlan | null;
  /** A pulse of the forward speed by `amp` of it, repeating every `period` seconds. */
  readonly tailwind: { readonly amp: number; readonly period: number } | null;
  /**
   * How a seed's changes in height are drawn (course.ts). Absent: each one at random, as World 1 and
   * Endless were proved. "even": every size from none to twice the typical change once, in a seeded
   * order, so every seed has the typical change and its biggest. "turns": the same sizes, and each
   * opening turns back from the way the one before went (Moonlit Palms: one high, one low).
   */
  readonly heights?: "even" | "turns";
};
export type FlightLevel = ArcadeLevel & {
  /** 0 for W1-1 up to 47 for W6-8: where the level sits on the difficulty curve. */
  readonly step: number;
  /** Trees to pass; a hit tree doesn't count, so another follows. */
  readonly target: number;
  /** Golden fruit the third star asks for: 85% of the trees, rounded up. */
  readonly fruitGoal: number;
  readonly recipe: FlightRecipe;
  readonly counting: boolean;
  readonly rulesVersion: 1;
  /** The seeds this level may serve: only those the planning bot proved (proved.ts). */
  readonly seeds: readonly number[];
};

export const LEVELS_PER_WORLD = 8;
export const LAST_STEP = 6 * LEVELS_PER_WORLD - 1;
/** 0 at W1-1, 1 at W6-8. */
export const curve = (step: number) => Math.max(0, Math.min(1, step / LAST_STEP));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The spec's table: W1-1 at one end of the curve, W6-8 at the other. */
export const LEVEL_ENDS = {
  open: [0.38, 0.28],
  seconds: [1.6, 1.3],
  speed: [0.25, 0.28],
  typical: [0.04, 0.14],
  biggest: [0.1, 0.3],
} as const;
/** Endless's start and its values from tree 60. */
export const ENDLESS_ENDS = {
  open: [0.36, 0.3],
  seconds: [1.55, 1.2],
  speed: [0.25, 0.28],
  typical: [0.05, 0.13],
  biggest: [0.12, 0.28],
} as const;

/** The plain recipe at a point on a table, with no moving parts. */
function still(ends: typeof LEVEL_ENDS | typeof ENDLESS_ENDS, t: number): FlightRecipe {
  const speed = lerp(ends.speed[0], ends.speed[1], t);
  return {
    speed,
    spacing: lerp(ends.seconds[0], ends.seconds[1], t) * speed,
    open: lerp(ends.open[0], ends.open[1], t),
    typical: lerp(ends.typical[0], ends.typical[1], t),
    biggest: lerp(ends.biggest[0], ends.biggest[1], t),
    drift: null,
    breathe: null,
    gust: null,
    tailwind: null,
  };
}

/** Sunset Forest: wide, still openings. */
export const sunsetForest = (step: number): FlightRecipe => still(LEVEL_ENDS, curve(step));

/** Firefly Grove's slow drift, kept by Trade Wind Ridge: 0.02 to 0.03 H each way, at 0.02 H/s at most. */
export const SLOW_DRIFT = { amp: [0.02, 0.03] as const, speed: 0.02 };
/**
 * Rainforest Falls' faster drift, kept by Dawn Canopy: 0.03 to 0.04 H each way, at 0.03 H/s at most.
 * Faster than that, a shaky hand (taps 0.05 s off) hits too often in Dawn Canopy's small openings
 * for any planned line to be proved.
 */
export const FAST_DRIFT = { amp: [0.03, 0.04] as const, speed: 0.03 };
/** Rainforest Falls' breathing, kept by Dawn Canopy: 0.01 H wider and narrower. */
export const BREATHE = { amp: 0.01, speed: 0.03 };
/** Gusts in the levels: the same plan as Endless's, a gust at most 8.7 s after the one before. */
export const LEVEL_GUST: GustPlan = { strength: 0.08, calm: [3, 5], warn: 1.2, blow: [1.5, 2.5] };
/** Dawn Canopy's tailwind pulse: 2% of the speed at W6-1, rising evenly to 3.5% at W6-8. */
export const TAILWIND = { amp: [0.02, 0.035] as const, period: 6 };

/** Moonlit Palms: openings take turns, one high and one low. */
export const moonlitPalms = (step: number): FlightRecipe => ({ ...still(LEVEL_ENDS, curve(step)), heights: "turns" });
/** Firefly Grove: openings drift slowly up and down. */
export const fireflyGrove = (step: number): FlightRecipe => ({ ...still(LEVEL_ENDS, curve(step)), heights: "even", drift: SLOW_DRIFT });
/** Trade Wind Ridge: gusts push up or down, and the openings still drift. */
export const tradeWindRidge = (step: number): FlightRecipe => ({ ...fireflyGrove(step), gust: LEVEL_GUST });
/** Rainforest Falls: openings breathe wider and narrower and drift faster, with gusts. */
export const rainforestFalls = (step: number): FlightRecipe => ({ ...tradeWindRidge(step), drift: FAST_DRIFT, breathe: BREATHE });
/** Dawn Canopy: a gentle tailwind pulse, with everything Rainforest Falls has. */
export const dawnCanopy = (step: number): FlightRecipe => {
  const index = step - 5 * LEVELS_PER_WORLD;
  return { ...rainforestFalls(step), tailwind: { amp: lerp(TAILWIND.amp[0], TAILWIND.amp[1], index / (LEVELS_PER_WORLD - 1)), period: TAILWIND.period } };
};
const RECIPES: Partial<Record<WorldId, (step: number) => FlightRecipe>> = {
  w1: sunsetForest,
  w2: moonlitPalms,
  w3: fireflyGrove,
  w4: tradeWindRidge,
  w5: rainforestFalls,
  w6: dawnCanopy,
};
/** The flying worlds, in order. */
export const FLYING_WORLDS = ["w1", "w2", "w3", "w4", "w5", "w6"] as const satisfies readonly WorldId[];

export const flightGoals = (target: number, fruitGoal: number) =>
  [`Pass ${target} palms`, "Clear with at most one hit", `No hits · collect ${fruitGoal} golden fruit`] as const;

function makeLevel(id: LevelId): FlightLevel | null {
  const world = worldOf(id),
    recipe = RECIPES[world];
  if (!recipe) return null;
  const index = levelNumber(id),
    step = (Number(world.slice(1)) - 1) * LEVELS_PER_WORLD + index - 1,
    // Level ids, names and tree counts don't change.
    { name, target } = oldLevel(id),
    fruitGoal = Math.ceil(target * 0.85);
  const seeds = (provedFlight().levels[id] ?? []).map((entry) => Number(entry.split(":")[0]) >>> 0);
  return { id, world, index, name, step, target, fruitGoal, goals: flightGoals(target, fruitGoal), recipe: recipe(step), counting: false, rulesVersion: 1, seeds };
}

let built: readonly FlightLevel[] | undefined;
/**
 * W1-1 to W6-8 in order: World 1's levels keep their places, so their proof candidates never move. Built on the
 * first call and kept: the levels read the proved data, which waits until a 3D Fruit Bat level is asked for.
 */
export const flightLevels = (): readonly FlightLevel[] => (built ??= FLYING_WORLDS.flatMap((w) => Array.from({ length: LEVELS_PER_WORLD }, (_, i) => makeLevel(`${w}-${i + 1}`)!)));
export const flightLevel = (id: LevelId): FlightLevel | undefined => flightLevels().find((l) => l.id === id);
/** The seed a round plays. Only a proved seed is ever served, Endless too; with none the round cannot start. */
export function flightSeed(level: FlightLevel | "endless", entropy: number): number {
  const seeds = level === "endless" ? provedFlight().endlessSeeds : level.seeds;
  if (!seeds.length) throw new Error(`${level === "endless" ? "Endless" : level.id} has no proved seeds`);
  return seeds[(entropy >>> 0) % seeds.length];
}

/** Endless gets harder in six even steps, one every ten trees, until tree 60; then it holds. */
export const ENDLESS_STEPS = 6;
export const ENDLESS_STEP_TREES = 10;
/** Endless trees drift from tree 20, and gusts blow from tree 40 (trees counted from 1). */
export const ENDLESS_DRIFT_FROM = 20;
export const ENDLESS_GUST_FROM = 40;
export const ENDLESS_DRIFT = { amp: [0.02, 0.03] as const, speed: 0.06 };
export const ENDLESS_GUST: GustPlan = { strength: 0.08, calm: [3, 5], warn: 1.2, blow: [1.5, 2.5] };
/**
 * Tree `number` (from 1) is at this Endless step, 0 to 6. Trees 10, 20, ... 60 each begin one ("trees
 * 20 and 40 each begin one"), so the first stretch is nine trees, 1 to 9, and the rest are ten.
 */
export const endlessStep = (number: number) => Math.min(ENDLESS_STEPS, Math.floor(number / ENDLESS_STEP_TREES));
/** The recipe for Endless tree `number` (from 1). */
export function endlessRecipe(number: number): FlightRecipe {
  return {
    ...still(ENDLESS_ENDS, endlessStep(number) / ENDLESS_STEPS),
    drift: number >= ENDLESS_DRIFT_FROM ? ENDLESS_DRIFT : null,
    gust: number >= ENDLESS_GUST_FROM ? ENDLESS_GUST : null,
  };
}

/** The fastest an opening's edge moves, in H/s: the drift of its middle and half of its breathing, together. */
export const edgeSpeed = (r: FlightRecipe) => (r.drift?.speed ?? 0) + (r.breathe?.speed ?? 0) / 2;

/** A recipe a course can be built from: every limit of the spec holds for its every tree. */
export function validRecipe(r: FlightRecipe): boolean {
  const drift = r.drift ? r.drift.amp[1] : 0,
    breathe = r.breathe ? r.breathe.amp : 0,
    fastest = r.speed * (1 + (r.tailwind?.amp ?? 0));
  const range = ([least, most]: readonly [number, number]) => least > 0 && least <= most;
  return (
    [r.speed, r.spacing, r.open, r.biggest].every(Number.isFinite) &&
    r.speed > 0 &&
    r.open - breathe >= OPEN_MIN &&
    r.spacing / fastest >= MIN_TREE_SECONDS &&
    r.typical > 0 &&
    2 * r.typical <= r.biggest + 1e-9 &&
    drift < 0.25 &&
    (!r.drift || (r.drift.amp[0] > 0 && r.drift.amp[0] <= r.drift.amp[1] && r.drift.speed > 0)) &&
    (!r.breathe || (r.breathe.amp > 0 && r.breathe.speed > 0)) &&
    // Worlds 2 to 6 move their openings by place, so a tailwind pulse speeds them up with the flight.
    edgeSpeed(r) * (r.heights ? 1 + (r.tailwind?.amp ?? 0) : 1) <= MOVE_MAX + 1e-12 &&
    (!r.gust || (r.gust.strength > 0 && r.gust.strength <= GUST_MAX && r.gust.warn >= 1 && range(r.gust.calm) && range(r.gust.blow) && r.gust.calm[1] + r.gust.warn + r.gust.blow[1] <= 10)) &&
    (!r.tailwind || (r.tailwind.amp >= 0.02 && r.tailwind.amp <= 0.035 + 1e-12 && r.tailwind.period > 0))
  );
}
