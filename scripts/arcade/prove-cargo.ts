/**
 * Certifies the new Canoe Cargo engine and saves what it may serve (spec: "Fairness and
 * certification"; issue CC1.04). Run it from the repository root:
 *
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/prove-cargo.ts
 *
 * It proves every level in PROVED_LEVELS (World 1 for now), then post-rescue recovery, then Endless.
 * For each level it walks a fixed candidate order and keeps the first POOL seeds on which the bot
 * earns an actual three-star result, and the level's dare, with Helper off and on. Recovery is
 * proved on every kept seed from a rescue forced after every possible number of loads. Endless is
 * proved on a fixed list of seeds, none skipped. Nothing depends on the clock or on what was saved
 * before, so running it twice writes byte-identical files.
 *
 * It writes src/arcade/games/canoe-cargo/cargo/proved.ts (the served seed pool) and
 * tests/fixtures/cargo-proofs.json (the bot's inputs for every level proof, every recovery point on
 * each level's first seed, and every Endless proof), which tests/cargo-proofs.test.ts replays
 * through the real engine. Today's 2D Canoe Cargo is never changed. It is read, without changes,
 * through prove.ts, which imports today's 2D engine (../engine.ts) to measure today's fall speeds
 * and tide cadence. CC1.18 wires this script into the shared certification script, and when it
 * deletes the 2D engine it must keep today's numbers in prove.ts some other way.
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { encodeInputs } from "../../src/arcade/games/canoe-cargo/cargo/bot";
import {
  candidates,
  DARE_ROWS,
  ENDLESS_PROOF_ROWS,
  HELPERS,
  POOL,
  PROVED_LEVELS,
  proveEndlessRun,
  proveLevelRun,
  proveRecoveryRun,
} from "../../src/arcade/games/canoe-cargo/cargo/prove";

const PROVED = "src/arcade/games/canoe-cargo/cargo/proved.ts";
const PROOFS = "tests/fixtures/cargo-proofs.json";
/** Endless seeds proved, Helper off and on. */
const ENDLESS_SEEDS = 6;
/** Candidate seeds tried per level before the script gives up. */
const TRIES = 200;

type Pair = { off: string; on: string };
export type CargoProofs = {
  version: 1;
  levels: Record<string, Record<string, Pair>>;
  /** For each level's first served seed, the recovery run forced after 0, 1, 2 and more loads. */
  recovery: { proved: number; levels: Record<string, { seed: number; off: string[]; on: string[] }> };
  endless: { rows: number; seeds: Record<string, Pair> };
};

export function proveCargo(log: (line: string) => void = console.log): { proved: string; proofs: string } {
  const pool: Record<string, number[]> = {},
    proofs: CargoProofs = { version: 1, levels: {}, recovery: { proved: 0, levels: {} }, endless: { rows: ENDLESS_PROOF_ROWS, seeds: {} } };
  PROVED_LEVELS.forEach((level, n) => {
    const seeds: number[] = [],
      runs: Record<string, Pair> = {};
    let tried = 0;
    for (const seed of candidates(0xca60 + n * 977)) {
      if (seeds.length === POOL) break;
      if (++tried > TRIES) throw new Error(`${level}: only ${seeds.length} proved seeds in ${TRIES} tries`);
      const [off, on] = HELPERS.map((helper) => proveLevelRun(level, seed, helper));
      if (!off.ok || !on.ok) continue;
      seeds.push(seed);
      runs[seed] = { off: encodeInputs(off.inputs), on: encodeInputs(on.inputs) };
    }
    pool[level] = seeds;
    proofs.levels[level] = runs;
    log(`${level}${DARE_ROWS[level] ? ` (dare: ${DARE_ROWS[level]} rows at once)` : ""}: proved ${seeds.length} of ${tried} seeds`);
  });

  for (const level of PROVED_LEVELS) {
    let points = 0;
    pool[level].forEach((seed, i) => {
      const kept = { seed, off: [] as string[], on: [] as string[] };
      for (const helper of HELPERS) {
        // The forced rescue can come before any load the level's own proof run made, up to its last one.
        const loads = proveLevelRun(level, seed, helper).state.loads;
        for (let at = 0; at < loads; at++) {
          const run = proveRecoveryRun(level, seed, helper, at);
          if (!run.ok) throw new Error(`${level}:${seed} Helper ${helper}: no recovery from a rescue after ${at} loads (${run.problems.join("; ")})`);
          if (i === 0) kept[helper ? "on" : "off"].push(encodeInputs(run.inputs));
          points++;
        }
      }
      if (i === 0) proofs.recovery.levels[level] = kept;
    });
    proofs.recovery.proved += points;
    log(`${level}: recovered from ${points} forced rescues across ${pool[level].length} seeds`);
  }

  const endless: number[] = [];
  let i = 0;
  for (const seed of candidates(0xe4d1)) {
    if (i++ === ENDLESS_SEEDS) break;
    const [off, on] = HELPERS.map((helper) => proveEndlessRun(seed, helper));
    // Every seed in the list must pass; none is skipped.
    if (!off.ok || !on.ok) throw new Error(`endless ${seed}: ${[...off.problems, ...on.problems].join("; ")}`);
    endless.push(seed);
    proofs.endless.seeds[seed] = { off: encodeInputs(off.inputs), on: encodeInputs(on.inputs) };
    log(`endless ${seed}: ${off.state.lines} and ${on.state.lines} rows sent, no rescue, Helper off and on`);
  }

  const table = { version: 1 as const, levels: pool, endless };
  return {
    proved: `/** Generated by scripts/arcade/prove-cargo.ts. Do not edit by hand. */\nexport const provedCargo: { version: 1; levels: Record<string, readonly number[]>; endless: readonly number[] } = ${JSON.stringify(table)};\n`,
    proofs: `${JSON.stringify(proofs)}\n`,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const started = Date.now(),
    out = proveCargo();
  writeFileSync(PROVED, out.proved);
  writeFileSync(PROOFS, out.proofs);
  console.log(`Canoe Cargo certified in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
