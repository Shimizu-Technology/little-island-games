/**
 * Finds and saves what the flight engine may serve (spec-fruit-bat: Fairness, Endless, Fruit).
 *   npm run flight:prove -- levels [w1-1 ...]   World 1 level seeds: a clean clear with three stars, every trail whole,
 *                                               ten shaky patterns, a hover in every tree, Helper switched at 12 places,
 *                                               Helper off and on
 *   npm run flight:prove -- stretches [step ...] Endless stretches for each of the seven steps, from every entry and hover
 *   npm run flight:prove -- endless              the first ENDLESS_SEEDS Endless seeds flown past tree 72, Helper off and on,
 *                                               and Helper switched near the start and at trees 20, 40 and 60
 *   npm run flight:prove -- all                  all three, in that order
 * Writes src/arcade/games/fruit-bat-flight/flight/proved.ts and tests/fixtures/flight-proofs.json. Proving runs on
 * every core (worker threads); the files depend only on the code, so running it again gives the same files.
 * The fixture keeps every run the tests replay; tests/flight-proofs.test.ts replays them through the real engine.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { encodeTrails, STRETCH_STEPS, stretchTrees } from "../../src/arcade/games/fruit-bat-flight/flight/course";
import { flightLevels } from "../../src/arcade/games/fruit-bat-flight/flight/levels";
import { provedFlight } from "../../src/arcade/games/fruit-bat-flight/flight/proved";
import {
  ENDLESS_PROOF_TREES,
  ENDLESS_SWITCH_TREES,
  entryKey,
  HELPERS,
  proveEndlessSeed,
  proveEndlessSwitch,
  proveLevelSeed,
  proveStretch,
  stretchEntries,
  SWITCH_MOMENTS,
  switchKey,
  type StretchEntry,
} from "../../src/arcade/games/fruit-bat-flight/flight/prove";

const PROVED = "src/arcade/games/fruit-bat-flight/flight/proved.ts";
const PROOFS = "tests/fixtures/flight-proofs.json";
/** Seeds each level serves, and stretches in each step's library. */
export const POOL = 8;
export const LIBRARY = 8;
/** Endless seeds proved from the start, and how many of them the fixture keeps. */
export const ENDLESS_SEEDS = 200;
export const ENDLESS_SAMPLE = 12;
/** Endless seeds whose Helper switches are proved. */
export const SWITCH_SEEDS = 2;
const TRIES = 80;

type Pair = { off: string; on: string };
export type FlightProofs = {
  version: 1;
  /** Every served seed: its clean clear and its roam past every tree, Helper off and on, and the hits of each shaky pattern. */
  levels: Record<string, Record<string, { clear: Pair; roam: Pair; shaky: { off: number[]; on: number[] } }>>;
  /** One seed of each level, every run: the ten shaky patterns, a hover in every tree, the twelve switches both ways. */
  samples: Record<string, { seed: number; shaky: { off: string[]; on: string[] }; hovers: { off: string[]; on: string[] }; switches: Record<string, string> }>;
  /** Every stretch: how many entries were proved, one entry (spread over the library) and one hover, Helper off and on. */
  stretches: Record<string, { entries: number; entry: Omit<StretchEntry, "helper"> & Pair; hover: { tree: number } & Pair }>;
  endless: { trees: number; proved: number; seeds: Record<string, Pair>; switches: Record<string, Record<string, string>> };
};
const blank = (): FlightProofs => ({ version: 1, levels: {}, samples: {}, stretches: {}, endless: { trees: ENDLESS_PROOF_TREES, proved: 0, seeds: {}, switches: {} } });

/** A reproducible candidate order (an LCG). */
export function* candidates(start: number): Generator<number> {
  let x = start >>> 0;
  for (;;) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    yield x;
  }
}
export const levelStart = (n: number) => 0xf1a7 + n * 977;
export const stretchStart = (step: number) => 0x57e0 + step * 131;
export const ENDLESS_START = 0xe4d1;

type Task =
  | { kind: "level"; id: string }
  | { kind: "step"; step: number }
  | { kind: "endless"; seeds: number[]; library: string[][]; sample: number }
  | { kind: "switch"; seed: number; library: string[][] };

function runTask(task: Task) {
  if (task.kind === "level") {
    const n = flightLevels.findIndex((l) => l.id === task.id),
      level = flightLevels[n],
      seeds: string[] = [],
      proofs: FlightProofs["levels"][string] = {};
    let sample: FlightProofs["samples"][string] | null = null,
      tried = 0;
    for (const seed of candidates(levelStart(n))) {
      if (seeds.length === POOL) break;
      if (++tried > TRIES) throw new Error(`${level.id}: only ${seeds.length} proved seeds in ${tried} tries`);
      const p = proveLevelSeed(level, seed);
      if (!p.ok) continue;
      seeds.push(`${seed}:${encodeTrails(p.trails)}`);
      proofs[seed] = {
        clear: { off: p.clear[0].steps, on: p.clear[1].steps },
        roam: { off: p.roam[0].steps, on: p.roam[1].steps },
        shaky: { off: p.shaky[0].map((r) => r.hits), on: p.shaky[1].map((r) => r.hits) },
      };
      sample ??= {
        seed,
        shaky: { off: p.shaky[0].map((r) => r.steps), on: p.shaky[1].map((r) => r.steps) },
        hovers: { off: p.hovers[0].map((r) => r.steps), on: p.hovers[1].map((r) => r.steps) },
        switches: Object.fromEntries(Object.entries(p.switches).map(([k, r]) => [k, r.steps])),
      };
    }
    return { seeds, proofs, sample: sample!, tried };
  }
  if (task.kind === "step") {
    const library: string[] = [],
      proofs: FlightProofs["stretches"] = {},
      entries = stretchEntries(task.step).filter((e) => !e.helper);
    let tried = 0;
    for (const seed of candidates(stretchStart(task.step))) {
      if (library.length === LIBRARY) break;
      if (++tried > TRIES) throw new Error(`step ${task.step}: only ${library.length} proved stretches in ${tried} tries`);
      const p = proveStretch(task.step, seed);
      if (!p.ok) continue;
      // Keep one entry and one hover for the tests, spread over the library.
      const j = library.length,
        pick = entries[(j * 5 + task.step) % entries.length],
        runOf = (helper: boolean) => p.entries.find((r) => entryKey(r.entry) === entryKey({ ...pick, helper }))!.run.steps,
        tree = (j * 3 + task.step) % stretchTrees(task.step);
      library.push(`${seed}:${encodeTrails(p.trails)}`);
      proofs[`${task.step}:${seed}`] = {
        entries: p.entries.length,
        entry: { prev: pick.prev, height: pick.height, how: pick.how, lead: pick.lead, off: runOf(false), on: runOf(true) },
        hover: { tree, off: p.hovers[0][tree].steps, on: p.hovers[1][tree].steps },
      };
    }
    return { library, proofs, tried };
  }
  // Endless reads the stretch library this run proved.
  (provedFlight as { endless: readonly (readonly string[])[] }).endless = task.library;
  if (task.kind === "endless") {
    const failed: string[] = [],
      seeds: Record<string, Pair> = {};
    task.seeds.forEach((seed, i) => {
      const [off, on] = HELPERS.map((h) => proveEndlessSeed(seed, h));
      if (!off.ok || !on.ok) failed.push(`${seed}: ${off.reason || "ok"} / ${on.reason || "ok"}`);
      if (i < task.sample) seeds[seed] = { off: off.steps, on: on.steps };
    });
    return { failed, seeds };
  }
  const switches: Record<string, string> = {},
    failed: string[] = [];
  for (const tree of ENDLESS_SWITCH_TREES)
    for (const moment of SWITCH_MOMENTS)
      for (const from of HELPERS) {
        const r = proveEndlessSwitch(task.seed, tree, moment, from);
        if (!r.ok) failed.push(`${task.seed} ${switchKey(tree, moment, from)}: ${r.reason}`);
        switches[switchKey(tree, moment, from)] = r.steps;
      }
  return { switches, failed };
}

/** Runs tasks on every core; results come back in task order. */
function pool<T>(tasks: Task[]): Promise<T[]> {
  const out: T[] = new Array(tasks.length),
    size = Math.max(1, Math.min(tasks.length, Number(process.env.FLIGHT_PROVE_THREADS) || availableParallelism()));
  let next = 0;
  return new Promise((resolve, reject) => {
    let running = 0;
    const start = () => {
      if (next >= tasks.length) {
        if (running === 0) resolve(out);
        return;
      }
      const k = next++,
        worker = new Worker(new URL(import.meta.url), { workerData: tasks[k] });
      running++;
      worker.once("message", (result: T) => {
        out[k] = result;
        running--;
        void worker.terminate();
        start();
      });
      worker.once("error", reject);
    };
    for (let i = 0; i < size; i++) start();
  });
}

function save(table: { levels: Record<string, string[]>; endless: string[][] }, proofs: FlightProofs) {
  const sorted = { version: 1, levels: Object.fromEntries(Object.entries(table.levels).sort(([a], [b]) => a.localeCompare(b))), endless: table.endless };
  writeFileSync(
    PROVED,
    `/** Generated by \`npm run flight:prove\` (scripts/arcade/prove-flight.ts). Do not edit by hand. */\nexport const provedFlight: { version: 1; levels: Record<string, readonly string[]>; endless: readonly (readonly string[])[] } = ${JSON.stringify(sorted)};\n`,
  );
  const order = <V>(r: Record<string, V>) => Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })));
  writeFileSync(PROOFS, `${JSON.stringify({ ...proofs, levels: order(proofs.levels), samples: order(proofs.samples), stretches: order(proofs.stretches) })}\n`);
}

export async function proveFlight(stage: string, filter: readonly string[] = []) {
  const started = Date.now(),
    read = existsSync(PROOFS) ? (JSON.parse(readFileSync(PROOFS, "utf8")) as FlightProofs) : null,
    proofs = read?.version === 1 ? read : blank(),
    table = { levels: Object.fromEntries(Object.entries(provedFlight.levels).map(([k, v]) => [k, [...v]])), endless: provedFlight.endless.map((t) => [...t]) };
  const stages = stage === "all" ? ["levels", "stretches", "endless"] : [stage];
  for (const st of stages) {
    if (st === "levels") {
      const ids = flightLevels.map((l) => l.id).filter((id) => !filter.length || filter.includes(id) || stage === "all"),
        results = await pool<ReturnType<typeof runTask> & { seeds: string[] }>(ids.map((id) => ({ kind: "level", id })));
      ids.forEach((id, k) => {
        const r = results[k] as Extract<ReturnType<typeof runTask>, { sample: unknown }>;
        table.levels[id] = r.seeds;
        proofs.levels[id] = r.proofs;
        proofs.samples[id] = r.sample;
        console.log(`${id}: proved ${r.seeds.length} of ${r.tried}`);
      });
    } else if (st === "stretches") {
      const steps = Array.from({ length: STRETCH_STEPS }, (_, s) => s).filter((s) => !filter.length || filter.includes(String(s)) || stage === "all"),
        results = await pool<Extract<ReturnType<typeof runTask>, { library: unknown }>>(steps.map((step) => ({ kind: "step", step })));
      steps.forEach((step, k) => {
        table.endless[step] = results[k].library;
        for (const key of Object.keys(proofs.stretches)) if (key.startsWith(`${step}:`)) delete proofs.stretches[key];
        Object.assign(proofs.stretches, results[k].proofs);
        console.log(`step ${step}: proved ${results[k].library.length} of ${results[k].tried} (${stretchEntries(step).length} entries and ${2 * stretchTrees(step)} hovers each)`);
      });
      // A changed library changes Endless: its seeds must be proved again.
      proofs.endless = blank().endless;
    } else if (st === "endless") {
      const seeds: number[] = [];
      for (const seed of candidates(ENDLESS_START)) {
        if (seeds.length === ENDLESS_SEEDS) break;
        seeds.push(seed);
      }
      const chunk = 10,
        tasks: Task[] = [];
      for (let i = 0; i < seeds.length; i += chunk) tasks.push({ kind: "endless", seeds: seeds.slice(i, i + chunk), library: table.endless, sample: Math.max(0, ENDLESS_SAMPLE - i) });
      for (const seed of seeds.slice(0, SWITCH_SEEDS)) tasks.push({ kind: "switch", seed, library: table.endless });
      const results = await pool<{ failed: string[]; seeds?: Record<string, Pair>; switches?: Record<string, string> }>(tasks),
        failed = results.flatMap((r) => r.failed);
      // Every one of the first ENDLESS_SEEDS seeds must pass, and every switch; none is skipped.
      if (failed.length) {
        console.error(failed.join("\n"));
        process.exit(1);
      }
      proofs.endless = { trees: ENDLESS_PROOF_TREES, proved: ENDLESS_SEEDS, seeds: Object.assign({}, ...results.map((r) => r.seeds ?? {})), switches: {} };
      seeds.slice(0, SWITCH_SEEDS).forEach((seed, k) => (proofs.endless.switches[seed] = results[results.length - SWITCH_SEEDS + k].switches!));
      console.log(`endless: ${ENDLESS_SEEDS} seeds proved past tree ${ENDLESS_PROOF_TREES}, and ${SWITCH_SEEDS} seeds' Helper switches`);
    } else {
      console.error("usage: prove-flight.ts levels [w1-1 ...] | stretches [step ...] | endless | all");
      process.exit(2);
    }
    save(table, proofs);
    (provedFlight as { endless: readonly (readonly string[])[] }).endless = table.endless;
  }
  console.log(`${stage} done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

if (!isMainThread) parentPort!.postMessage(runTask(workerData as Task));
else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void proveFlight(process.argv[2], process.argv.slice(3));
