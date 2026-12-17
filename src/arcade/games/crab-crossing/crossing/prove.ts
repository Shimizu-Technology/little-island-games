/**
 * What it takes to prove a level seed, an Endless stretch or an Endless seed (spec: Fairness).
 * Pure; scripts/arcade/prove-crossing.ts searches and saves, and the tests replay what was saved.
 */
import { botPlay, type BotRun } from "./bot";
import { endlessWorld, levelWorld, stretchWorld, TIER_RUN } from "./course";
import { createCrossingIn, crossingBumps, crossingIn, crossingStars, type CrossingState } from "./engine";
import {
  fairnessProblems,
  hasClump,
  longestRun,
  maxSidestep,
  misplacedShells,
  openWays,
  paceOf,
  restShare,
  roadBandKinds,
  roadSpeedRange,
  shellCount,
  waterBandLengths,
} from "./fairness";
import { SUNNY_TRAMS_FROM, type CrossingLevel } from "./levels";
import { COLS, TICKS_PER_SECOND } from "./tuning";
import type { World } from "./world";

export const HELPERS = [false, true] as const;
/** Endless seeds the bot plays from the start to here: past row 150, where Endless is hardest. */
export const ENDLESS_PROOF_ROWS = 160;

/** World-specific rule checks on one seed (spec: "What makes each world different"). */
export function worldIdeaProblems(level: CrossingLevel, world: World): string[] {
  const out: string[] = [],
    to = level.distance;
  if (level.world === "w1") {
    for (let r = 0; r <= to; r++) {
      const row = world.row(r);
      if (row.kind === "tram" && level.index < SUNNY_TRAMS_FROM) out.push(`w1 tram on row ${r} before level ${SUNNY_TRAMS_FROM}`);
      if (row.kind === "water") for (const t of row.lane!.things) if (t.kind !== "log3" && t.kind !== "log4") out.push(`w1 non-log ride ${t.kind}`);
    }
  } else if (level.world === "w2") {
    let hazards = 0,
      water = 0;
    const rides: Record<string, number> = { canoe: 0, log3: 0, log4: 0, raft: 0 };
    for (let r = 1; r <= to; r++) {
      const row = world.row(r);
      if (row.kind !== "rest") hazards++;
      if (row.kind === "water") {
        water++;
        for (const t of row.lane!.things) rides[t.kind] = (rides[t.kind] ?? 0) + 1;
      }
    }
    if (water <= hazards / 2) out.push(`w2 water rows ${water} not majority of ${hazards} hazards`);
    const other = Math.max(rides.log3, rides.log4, rides.raft);
    if (rides.canoe <= other) out.push(`w2 canoes (${rides.canoe}) not most common ride (other max ${other})`);
    const bands = waterBandLengths(world, 1, to),
      wide = bands.filter((b) => b >= 2).length;
    if (!bands.length || wide / bands.length < 0.2) out.push(`w2 wide lagoons ${wide}/${bands.length} below 20%`);
    if (level.index >= 3 && longestRun(world, 1, to) < 3) out.push(`w2-${level.index} longest hazard run ${longestRun(world, 1, to)} < 3`);
  } else if (level.world === "w3") {
    let trams = 0;
    for (let r = 1; r <= to; r++) if (world.row(r).kind === "tram") trams++;
    if (trams / to < 0.16) out.push(`w3 tram share ${(trams / to).toFixed(3)} too low`);
  } else if (level.world === "w4") {
    const bands = waterBandLengths(world, 1, to);
    if (!bands.length) out.push("w4 has no lagoon bands");
    if (!bands.includes(4)) out.push("w4 has no 4-row lagoon band");
    if (bands.some((b) => b < 3 || b > 4)) out.push(`w4 lagoon band outside 3-4: ${bands.join(",")}`);
    let clumped = 0;
    for (let r = 0; r <= to; r++) {
      const row = world.row(r);
      if (row.kind === "rest" && row.blockers.length > 0) {
        clumped++;
        if (!hasClump(row) || openWays(row) !== 2) out.push(`w4 rest row ${r} clumps do not leave 2 ways through`);
      }
    }
    out.push(...landingProblems(world, to));
    if (clumped === 0) out.push("w4 has no clumped rest strips");
    // Every interior rest band between hazard runs has a clumped row leaving two ways through.
    for (let r = 1; r < to; r++) {
      if (world.row(r).kind !== "rest" || world.row(r - 1).kind === "rest") continue;
      let top = r;
      while (top + 1 < to && world.row(top + 1).kind === "rest") top++;
      if (top === to - 1 && world.row(to).kind === "rest") continue;
      let hasTwoWay = false;
      for (let y = r; y <= top; y++) if (world.row(y).blockers.length > 0 && openWays(world.row(y)) === 2) hasTwoWay = true;
      if (!hasTwoWay) out.push(`w4 interior rest band ${r}-${top} lacks 2-way clumps`);
    }
  } else if (level.world === "w5") {
    const bands = roadBandKinds(world, 1, to);
    if (!bands.length) out.push("w5 has no road bands");
    if (bands.some((s) => s.size < 2)) out.push("w5 road band has fewer than 2 vehicle kinds");
    const range = roadSpeedRange(world, 1, to);
    if (!range || range.max - range.min < level.recipe.speedScale) out.push("w5 road speed range too narrow");
  } else if (level.world === "w6") {
    if (longestRun(world, 1, to) !== 6) out.push(`w6 longest hazard run is ${longestRun(world, 1, to)}, not 6`);
    for (let r = 0; r <= to; r++) {
      const row = world.row(r);
      if (row.kind !== "rest") continue;
      if (row.ground !== "sand") out.push(`w6 rest row ${r} is ${row.ground}, not sand`);
      if (r > 0 && world.row(r - 1).kind === "rest") out.push(`w6 rest rows ${r - 1}-${r} are not single sandbars`);
    }
  }
  return out;
}

/** A landing is open after water, and after traffic never needs more than one sidestep. Every world keeps it. */
export function landingProblems(world: World, to: number): string[] {
  const out: string[] = [];
  for (let r = 1; r <= to; r++) {
    const row = world.row(r),
      prev = world.row(r - 1).kind;
    if (row.kind !== "rest") continue;
    if (prev === "water" && row.solid !== 0) out.push(`rest row ${r} after water is not open`);
    if ((prev === "road" || prev === "tram") && maxSidestep(row) > 1) out.push(`rest row ${r} after ${prev} needs more than 1 sidestep (${maxSidestep(row)})`);
  }
  return out;
}

/** Rule problems of one level seed, Helper off and on. */
export function levelProblems(level: CrossingLevel, seed: number): string[] {
  const world = levelWorld(level, seed),
    idea = worldIdeaProblems(level, world);
  if (idea.length) return idea;
  const out = HELPERS.flatMap((h) => fairnessProblems(world, 0, level.distance, h, level.recipe.maxRun));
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

/** Structural and fairness problems of a stretch at its tier's speed, Helper off and on. */
export function stretchProblems(tier: number, seed: number): string[] {
  const world = stretchWorld(tier, seed),
    last = world.finish,
    out = HELPERS.flatMap((h) => fairnessProblems(world, 0, last + 1, h, TIER_RUN[tier]));
  if (world.row(1).kind === "rest") out.push("stretch does not start with a hazard row");
  // Its last row is open, so every join into the next stretch matches the open row it was proved from.
  if (world.row(last).kind !== "rest" || world.row(last).blockers.length) out.push("stretch does not end on an open rest row");
  return out;
}

/**
 * Where a stretch is entered from: the lowest, middle and highest open squares of the open row
 * before it, at eight entry times spread over 40 s.
 */
export const ENTRY_SECONDS = [0, 5, 10, 15, 20, 25, 30, 35] as const;
export function entryColumns(world: World): number[] {
  const open = Array.from({ length: COLS }, (_, c) => c).filter((c) => !(world.row(0).solid & (1 << c)));
  return [...new Set([open[0], open[Math.floor((open.length - 1) / 2)], open[open.length - 1]])];
}
export type StretchCase = { column: number; seconds: number; helper: boolean };
/** Every entry a stretch is proved from: 3 columns × 8 times × Helper off and on. */
export const stretchCases = (tier: number, seed: number): StretchCase[] =>
  entryColumns(stretchWorld(tier, seed)).flatMap((column) => ENTRY_SECONDS.flatMap((seconds) => HELPERS.map((helper) => ({ column, seconds, helper }))));
/** The Islander having just hopped onto a stretch's entry row, at that column and time. */
export function stretchEntry(tier: number, seed: number, c: StretchCase): CrossingState {
  const world = stretchWorld(tier, seed),
    ticks = c.seconds * TICKS_PER_SECOND;
  return { ...createCrossingIn(world, "endless", seed, c.helper), x: c.column, tick: ticks, travel: ticks * paceOf(c.helper), cue: "land", event: 2 };
}
export function proveStretchRun(tier: number, seed: number, c: StretchCase): BotRun {
  const world = stretchWorld(tier, seed),
    run = botPlay(crossingIn(world), world, stretchEntry(tier, seed, c), world.finish);
  return { ...run, ok: run.ok && crossingBumps(run.state) === 0 };
}

export function proveEndlessRun(seed: number, helper: boolean): BotRun {
  const world = endlessWorld(seed),
    engine = crossingIn(world);
  const run = botPlay(engine, world, createCrossingIn(world, "endless", seed, helper), ENDLESS_PROOF_ROWS);
  return { ...run, ok: run.ok && crossingBumps(run.state) === 0 };
}
