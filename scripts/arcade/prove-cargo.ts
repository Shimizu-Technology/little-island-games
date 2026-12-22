/**
 * Certifies the new Canoe Cargo engine and saves what it may serve (spec: "Fairness and
 * certification"; issues CC1.04 and CC1.07). Run it from the repository root:
 *
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/prove-cargo.ts            every world, Number Voyage, then Endless
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/prove-cargo.ts w3         one world's eight levels
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/prove-cargo.ts learn      Number Voyage's eight levels
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/prove-cargo.ts endless    the Endless runs only
 *
 * Set CARGO_PROOF_WORKERS to prove that many levels at once in worker threads (default 1). Each level
 * is proved on its own and the results are put back in level order, so the files are the same however
 * many workers run and however the stages are split.
 *
 * It proves every level in PROVED_LEVELS (all 48 arcade levels, w1-1 to w6-8). For each level it
 * walks a fixed candidate order and keeps the first POOL seeds on which the bot earns an actual
 * three-star result, and the level's dare, with Helper off and on, and then recovers with no further
 * rescue from a rescue forced after every possible number of loads, Helper off and on. Endless is
 * proved on a fixed list of seeds, none skipped. Number Voyage (VOYAGE_LEVELS, CC1.13) keeps the first
 * POOL seeds on which the bot earns an actual three-star result, Helper off and on: no "Tide makes
 * room!" wave and every full row making the level's sum. Levels 1 to 4, which deal more 1s, also need
 * a short deal: at most 24 bundles, under 18 on average over the level's pool, and a 2 or 3 among the
 * first six (issue #439). The script stops if a pool misses the average. Nothing depends on the clock or on what was saved before (a stage that does
 * not run keeps its saved entries as they are), so running it twice writes byte-identical files.
 *
 * It writes src/arcade/games/canoe-cargo/cargo/proved.ts (the served seed pool) and
 * tests/fixtures/cargo-proofs.json (the bot's inputs for every level proof, recovery runs on each
 * level's first seed, and every Endless proof), which tests/cargo-proofs.test.ts replays through the
 * real engine, and tests/fixtures/cargo-voyage-proofs.json (the bot's inputs for every Number Voyage
 * proof), which tests/cargo-voyage-proofs.test.ts replays. World 1 keeps every recovery point of its first seed, exactly as CC1.04 saved it; Worlds
 * 2 to 6 keep RECOVERY_KEPT points spread from the first load to the last, so the replay tests stay
 * quick, while the script still proves every point on every seed.
 *
 * `npm run arcade:certify` runs it as Canoe Cargo's certification (scripts/arcade/certify-curves.ts). The
 * 2D game's fall speeds and tide cadence, which the new game must stay gentler than, were measured on
 * its engine before it was deleted and are kept as tables in prove.ts.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { encodeInputs } from "../../src/arcade/games/canoe-cargo/cargo/bot";
import {
  candidates,
  DARE_ROWS,
  easyPoolProblems,
  ENDLESS_PROOF_ROWS,
  HELPERS,
  POOL,
  PROVED_LEVELS,
  proveEndlessRun,
  proveLevelRun,
  proveRecoveryRun,
  proveVoyageRun,
  SERVED_LEVELS,
  VOYAGE_LEVELS,
} from "../../src/arcade/games/canoe-cargo/cargo/prove";
import type { LevelId } from "../../src/arcade/types";

const PROVED = "src/arcade/games/canoe-cargo/cargo/proved.ts";
const PROOFS = "tests/fixtures/cargo-proofs.json";
const VOYAGE_PROOFS = "tests/fixtures/cargo-voyage-proofs.json";
/** Endless seeds proved, Helper off and on. */
const ENDLESS_SEEDS = 6;
/** Candidate seeds tried per level before the script gives up. */
const TRIES = 400;
/** Recovery points kept in the fixture for a Worlds 2 to 6 level's first seed, Helper off and on. */
export const RECOVERY_KEPT = 6;

type Pair = { off: string; on: string };
/** A level's first served seed and its saved recovery runs; `at` gives each run's load count, and is absent when every load count is kept. */
export type CargoRecovery = { seed: number; off: string[]; on: string[]; at?: { off: number[]; on: number[] } };
export type CargoProofs = {
  version: 1;
  levels: Record<string, Record<string, Pair>>;
  /** `proved` counts every forced rescue the script recovered from across every served seed, and `counts` gives each level's share. */
  recovery: { proved: number; counts: Record<string, number>; levels: Record<string, CargoRecovery> };
  endless: { rows: number; seeds: Record<string, Pair> };
};
/** Number Voyage's saved runs: each level's served seeds, Helper off and on. */
export type CargoVoyageProofs = { version: 1; levels: Record<string, Record<string, Pair>> };
/** What one Number Voyage level's proof gives back: its served seeds and their runs. */
type VoyageProof = { level: LevelId; seeds: number[]; tried: number; skipped: number; runs: Record<string, Pair> };
/** What one level's proof gives back: its served seeds and their runs, and its recovery points. */
type LevelProof = { level: LevelId; seeds: number[]; tried: number; skipped: { level: number; recovery: number }; runs: Record<string, Pair>; points: number; kept: CargoRecovery };

/** The load counts kept for a level's first seed: every one in World 1, else RECOVERY_KEPT spread from 0 to the last. */
export function keptPoints(level: LevelId, loads: number): number[] {
  if (level.startsWith("w1-") || loads <= RECOVERY_KEPT) return Array.from({ length: loads }, (_, i) => i);
  return [...new Set(Array.from({ length: RECOVERY_KEPT }, (_, k) => Math.round((k * (loads - 1)) / (RECOVERY_KEPT - 1))))];
}

/**
 * Prove one level. A candidate seed is served only if the bot earns three stars (and the dare) on it,
 * Helper off and on, and then recovers with no further rescue from a rescue forced after every load
 * count its proof run reached, Helper off and on. Candidates come in a fixed order, so the pool never
 * changes by chance; a seed that fails either check is skipped and counted.
 */
export function proveLevel(level: LevelId): LevelProof {
  const n = PROVED_LEVELS.indexOf(level),
    seeds: number[] = [],
    runs: Record<string, Pair> = {},
    skipped = { level: 0, recovery: 0 };
  let tried = 0,
    points = 0,
    kept: CargoRecovery | null = null;
  for (const seed of candidates(0xca60 + n * 977)) {
    if (seeds.length === POOL) break;
    if (++tried > TRIES) throw new Error(`${level}: only ${seeds.length} proved seeds in ${TRIES} tries`);
    const [off, on] = HELPERS.map((helper) => proveLevelRun(level, seed, helper));
    if (!off.ok || !on.ok) {
      skipped.level++;
      continue;
    }
    const recovery = proveSeedRecovery(level, seed, [off.state.loads, on.state.loads], seeds.length === 0);
    if (!recovery) {
      skipped.recovery++;
      continue;
    }
    seeds.push(seed);
    runs[seed] = { off: encodeInputs(off.inputs), on: encodeInputs(on.inputs) };
    points += recovery.points;
    kept ??= recovery.kept;
  }
  return { level, seeds, tried, skipped, runs, points, kept: kept! };
}

/**
 * Prove one Number Voyage level: the first POOL candidates on which the bot earns three stars with no
 * wave and no missed sum, Helper off and on, and on levels 1 to 4 a deal within their limits
 * (prove.ts `easyDealProblems`). It throws if the pool's average is over the limit. Its candidates follow the arcade levels' in SERVED_LEVELS.
 */
export function proveVoyage(level: LevelId): VoyageProof {
  const n = SERVED_LEVELS.indexOf(level),
    seeds: number[] = [],
    runs: Record<string, Pair> = {},
    loads: number[][] = HELPERS.map(() => []);
  let tried = 0,
    skipped = 0;
  for (const seed of candidates(0xca60 + n * 977)) {
    if (seeds.length === POOL) break;
    if (++tried > TRIES) throw new Error(`${level}: only ${seeds.length} proved seeds in ${TRIES} tries`);
    const [off, on] = HELPERS.map((helper) => proveVoyageRun(level, seed, helper));
    if (!off.ok || !on.ok) {
      skipped++;
      continue;
    }
    seeds.push(seed);
    runs[seed] = { off: encodeInputs(off.inputs), on: encodeInputs(on.inputs) };
    [off, on].forEach((run, i) => loads[i].push(run.state.loads));
  }
  const problems = loads.flatMap((n) => easyPoolProblems(level, n));
  if (problems.length) throw new Error(`${level}: ${problems.join("; ")}`);
  return { level, seeds, tried, skipped, runs };
}

/**
 * Recovery on one seed from a rescue forced after every load count from 0 up to the last one its proof
 * run made, Helper off and on (`loads` gives each). Null as soon as one point needs a further rescue.
 * The kept runs are filled in only for the level's first served seed.
 */
function proveSeedRecovery(level: LevelId, seed: number, loads: readonly number[], keep: boolean): { points: number; kept: CargoRecovery } | null {
  const kept: CargoRecovery = { seed, off: [], on: [] },
    keptAt = { off: [] as number[], on: [] as number[] };
  let points = 0;
  for (const helper of HELPERS) {
    const total = loads[helper ? 1 : 0],
      wanted = keep ? keptPoints(level, total) : [];
    for (let at = 0; at < total; at++) {
      const run = proveRecoveryRun(level, seed, helper, at);
      if (!run.ok) return null;
      if (wanted.includes(at)) {
        kept[helper ? "on" : "off"].push(encodeInputs(run.inputs));
        keptAt[helper ? "on" : "off"].push(at);
      }
      points++;
    }
  }
  if (!level.startsWith("w1-")) kept.at = keptAt;
  return { points, kept };
}

/** Prove one level of either kind. */
const proveAny = (level: LevelId): LevelProof | VoyageProof => (VOYAGE_LEVELS.includes(level) ? proveVoyage(level) : proveLevel(level));
const isVoyageProof = (p: LevelProof | VoyageProof): p is VoyageProof => typeof p.skipped === "number";

/** Prove the given levels, `workers` at a time, and give the results back in the order asked. */
async function proveLevels(levels: readonly LevelId[], workers: number, log: (line: string) => void): Promise<(LevelProof | VoyageProof)[]> {
  const out: (LevelProof | VoyageProof)[] = [];
  const done = (p: LevelProof | VoyageProof) => {
    if (isVoyageProof(p)) {
      log(`${p.level}: proved ${p.seeds.length} of ${p.tried} seeds (skipped ${p.skipped} short of three stars, or over the limits of levels 1 to 4)`);
      return;
    }
    log(
      `${p.level}${DARE_ROWS[p.level] ? ` (dare: ${DARE_ROWS[p.level]} rows at once)` : ""}: proved ${p.seeds.length} of ${p.tried} seeds ` +
        `(skipped ${p.skipped.level} short of three stars or the dare, ${p.skipped.recovery} with a point that needed a further rescue); recovered from ${p.points} forced rescues`,
    );
  };
  if (workers <= 1) {
    for (const level of levels) {
      const p = proveAny(level);
      done(p);
      out.push(p);
    }
    return out;
  }
  const results = new Map<LevelId, LevelProof | VoyageProof>();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, levels.length) }, async () => {
      while (next < levels.length) {
        const level = levels[next++];
        const p = await new Promise<LevelProof | VoyageProof>((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { level } });
          worker.once("message", resolve);
          worker.once("error", reject);
          worker.once("exit", (code) => code && reject(new Error(`${level}: worker stopped with ${code}`)));
        });
        done(p);
        results.set(level, p);
      }
    }),
  );
  for (const level of levels) out.push(results.get(level)!);
  return out;
}

const read = <T>(file: string, fallback: T): T => (existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : fallback);
/** The saved pool, read from proved.ts's one JSON line. */
function savedPool(): { levels: Record<string, number[]>; endless: number[] } {
  if (!existsSync(PROVED)) return { levels: {}, endless: [] };
  const text = readFileSync(PROVED, "utf8"),
    json = text.slice(text.indexOf("= ") + 2, text.lastIndexOf(";"));
  return JSON.parse(json);
}

/**
 * Run a stage: "all", one world ("w1" to "w6"), "learn" (Number Voyage) or "endless". Entries the stage
 * does not prove are kept from the saved files, and everything is written back in level order; a level
 * no stage has proved yet is left out until its world's stage runs.
 */
export async function proveCargo(stage = "all", workers = 1, log: (line: string) => void = console.log): Promise<{ proved: string; proofs: string; voyage: string }> {
  const world = /^(w[1-6]|learn)$/.test(stage) ? stage : null;
  if (stage !== "all" && stage !== "endless" && !world) throw new Error("usage: prove-cargo.ts [all | w1 … w6 | learn | endless]");
  const all = stage === "all",
    saved = read<CargoProofs>(PROOFS, { version: 1, levels: {}, recovery: { proved: 0, counts: {}, levels: {} }, endless: { rows: ENDLESS_PROOF_ROWS, seeds: {} } }),
    savedVoyage = read<CargoVoyageProofs>(VOYAGE_PROOFS, { version: 1, levels: {} }),
    pool = savedPool(),
    levels = all ? SERVED_LEVELS : SERVED_LEVELS.filter((l) => world && l.startsWith(`${world}-`)),
    proved = await proveLevels(levels, workers, log),
    byLevel = new Map(proved.map((p) => [p.level, p] as const));
  const proofs: CargoProofs = { version: 1, levels: {}, recovery: { proved: 0, counts: {}, levels: {} }, endless: { rows: ENDLESS_PROOF_ROWS, seeds: {} } };
  const voyage: CargoVoyageProofs = { version: 1, levels: {} };
  const table = { version: 1 as const, levels: {} as Record<string, number[]>, endless: [] as number[] };
  for (const level of PROVED_LEVELS) {
    const p = byLevel.get(level);
    if (p && !isVoyageProof(p)) {
      table.levels[level] = p.seeds;
      proofs.levels[level] = p.runs;
      proofs.recovery.levels[level] = p.kept;
      proofs.recovery.counts[level] = p.points;
    } else if (pool.levels[level] && saved.levels[level] && saved.recovery.levels[level] && saved.recovery.counts?.[level]) {
      // A stage that does not prove this level keeps what was saved for it.
      table.levels[level] = pool.levels[level];
      proofs.levels[level] = saved.levels[level];
      proofs.recovery.levels[level] = saved.recovery.levels[level];
      proofs.recovery.counts[level] = saved.recovery.counts[level];
    } else {
      // Not proved yet: its world's stage adds it, and the tests fail until every level is there.
      log(`${level}: not proved yet; run its world's stage`);
      continue;
    }
    proofs.recovery.proved += proofs.recovery.counts[level];
  }
  for (const level of VOYAGE_LEVELS) {
    const p = byLevel.get(level);
    if (p && isVoyageProof(p)) {
      table.levels[level] = p.seeds;
      voyage.levels[level] = p.runs;
    } else if (pool.levels[level] && savedVoyage.levels[level]) {
      // A stage that does not prove Number Voyage keeps what was saved for it.
      table.levels[level] = pool.levels[level];
      voyage.levels[level] = savedVoyage.levels[level];
    } else log(`${level}: not proved yet; run the learn stage`);
  }

  if (all || stage === "endless") {
    let i = 0;
    for (const seed of candidates(0xe4d1)) {
      if (i++ === ENDLESS_SEEDS) break;
      const [off, on] = HELPERS.map((helper) => proveEndlessRun(seed, helper));
      // Every seed in the list must pass; none is skipped.
      if (!off.ok || !on.ok) throw new Error(`endless ${seed}: ${[...off.problems, ...on.problems].join("; ")}`);
      table.endless.push(seed);
      proofs.endless.seeds[seed] = { off: encodeInputs(off.inputs), on: encodeInputs(on.inputs) };
      log(`endless ${seed}: ${off.state.lines} and ${on.state.lines} rows sent, no rescue, Helper off and on`);
    }
  } else {
    table.endless = pool.endless;
    proofs.endless = saved.endless;
  }

  return {
    proved: `/** Generated by scripts/arcade/prove-cargo.ts. Do not edit by hand. */\nexport const provedCargo: { version: 1; levels: Record<string, readonly number[]>; endless: readonly number[] } = ${JSON.stringify(table)};\n`,
    proofs: `${JSON.stringify(proofs)}\n`,
    voyage: `${JSON.stringify(voyage)}\n`,
  };
}

/** Proves `stage` and writes the served pool and both proof files; `npm run arcade:certify` runs every stage. */
export async function certifyCargo(stage = "all"): Promise<void> {
  const started = Date.now(),
    workers = Math.max(1, Math.min(cpus().length, Number(process.env.CARGO_PROOF_WORKERS) || 1)),
    out = await proveCargo(stage, workers);
  writeFileSync(PROVED, out.proved);
  writeFileSync(PROOFS, out.proofs);
  writeFileSync(VOYAGE_PROOFS, out.voyage);
  console.log(`Canoe Cargo ${stage} certified in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

if (!isMainThread) parentPort!.postMessage(proveAny((workerData as { level: LevelId }).level));
else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await certifyCargo(process.argv[2] ?? "all");
