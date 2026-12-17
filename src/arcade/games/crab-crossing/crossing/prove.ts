/**
 * What it takes to prove a level seed, an Endless stretch or an Endless seed (spec: Fairness).
 * Pure; scripts/arcade/prove-crossing.ts searches and saves, and the tests replay what was saved.
 */
import { botPlay, type BotRun } from "./bot";
import { endlessWorld, levelWorld, stretchWorld, TIER_RUN, tierScales } from "./course";
import { createCrossingIn, crossingBumps, crossingIn, crossingStars } from "./engine";
import { fairnessProblems, longestRun, misplacedShells, restShare, shellCount } from "./fairness";
import type { CrossingLevel } from "./levels";

export const HELPERS = [false, true] as const;
/** Endless seeds the bot plays from the start to here: past row 150, where Endless is hardest. */
export const ENDLESS_PROOF_ROWS = 160;

/** Rule problems of one level seed, Helper off and on. */
export function levelProblems(level: CrossingLevel, seed: number): string[] {
  const world = levelWorld(level, seed),
    out = HELPERS.flatMap((h) => fairnessProblems(world, 0, level.distance, h, level.recipe.maxRun));
  if (longestRun(world, 1, level.distance) > level.recipe.maxRun) out.push("hazard run too long");
  if (Math.abs(restShare(world, 1, level.distance) - level.recipe.restShare) > 0.5 / level.distance + 1e-9) out.push("rest share off");
  if (shellCount(world, 1, level.distance) < level.shellsPlaced) out.push("too few shells");
  if (misplacedShells(world, 0, level.distance).length) out.push("misplaced shell");
  if (world.row(level.distance).kind !== "rest") out.push("finish is not a rest strip");
  return out;
}
/** The bot plays one level seed: it must cross with no bump and earn three stars. */
export function proveLevelRun(level: CrossingLevel, seed: number, helper: boolean): BotRun & { stars: number } {
  const world = levelWorld(level, seed),
    engine = crossingIn(world, level),
    run = botPlay(engine, world, createCrossingIn(world, level, seed, helper), level.distance, { shells: true, finish: level.distance }),
    stars = crossingStars(run.state);
  const ok = run.ok && run.state.phase === "cleared" && crossingBumps(run.state) === 0 && stars === 3;
  return { ...run, ok, stars, reason: ok ? "" : run.reason || `phase ${run.state.phase}, stars ${stars}` };
}

/** Structural and fairness problems of a stretch at one speed and Helper setting. */
export function stretchProblems(tier: number, seed: number, scale: number, helper: boolean): string[] {
  const world = stretchWorld(tier, seed, scale),
    last = world.finish,
    out = fairnessProblems(world, 0, last + 1, helper, TIER_RUN[tier]);
  if (world.row(1).kind === "rest") out.push("stretch does not start with a hazard row");
  // Its last row is open, so every join into the next stretch matches the open row it was proved from.
  if (world.row(last).kind !== "rest" || world.row(last).blockers.length) out.push("stretch does not end on an open rest row");
  return out;
}
export function proveStretchRun(tier: number, seed: number, scale: number, helper: boolean): BotRun {
  const world = stretchWorld(tier, seed, scale),
    engine = crossingIn(world);
  const run = botPlay(engine, world, createCrossingIn(world, "endless", seed, helper), world.finish);
  return { ...run, ok: run.ok && crossingBumps(run.state) === 0 };
}
/** Every speed a stretch is proved at: the slowest and fastest of its tier, Helper off and on. */
export const stretchCases = (tier: number) => tierScales(tier).flatMap((scale, speed) => HELPERS.map((helper) => ({ scale, speed, helper })));

export function proveEndlessRun(seed: number, helper: boolean): BotRun {
  const world = endlessWorld(seed),
    engine = crossingIn(world);
  const run = botPlay(engine, world, createCrossingIn(world, "endless", seed, helper), ENDLESS_PROOF_ROWS);
  return { ...run, ok: run.ok && crossingBumps(run.state) === 0 };
}
