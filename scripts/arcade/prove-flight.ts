/**
 * Finds and saves what the flight engine may serve (spec-fruit-bat: Fairness, Endless, Fruit).
 *   npm run flight:prove -- levels [w1-1 ...]   level seeds, W1-1 to W6-8: a clean clear with three stars, every trail whole,
 *                                               ten shaky patterns, a hover in every tree, Helper switched at 12 places,
 *                                               Helper off and on
 *   npm run flight:prove -- stretches [step ...] Endless stretches for each of the seven steps: every entry, a hover in every
 *                                               tree from every flown entry, and, in the steps that begin at trees 1, 20,
 *                                               40 and 60, Helper switched at the stretch's first tree
 *   npm run flight:prove -- endless              the Endless seeds served: the first ENDLESS_SEEDS flown past tree 200 with no hit,
 *                                               noting the trails collected, Helper off and on, and every one of them with Helper
 *                                               switched at trees 1, 20, 40 and 60; a seed that fails is never served
 *   npm run flight:prove -- all                  all three, in that order
 * Writes src/arcade/games/fruit-bat-flight/flight/proved.ts and tests/fixtures/flight-proofs.json. Proving runs on
 * every core (worker threads, FLIGHT_PROVE_THREADS to choose how many); the files depend only on the code, never on
 * the number of threads, so running it again gives the same files.
 * The fixture keeps every run the tests replay; tests/flight-proofs.test.ts replays them through the real engine.
 * FLIGHT_PROVE_CACHE names a file where each level and stretch candidate's result is kept as it is proved, so a run
 * stopped part way (a machine restart) goes on from there; the results are the same with it or without. Each result
 * is kept under a fingerprint of the rules (`RULES`), so a cache made before a rule changed is never reused.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { pathToFileURL } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { encodeTrails, STRETCH_STEPS } from "../../src/arcade/games/fruit-bat-flight/flight/course";
import { flightLevel, flightLevels } from "../../src/arcade/games/fruit-bat-flight/flight/levels";
import { provedFlight, type ProvedFlight } from "../../src/arcade/games/fruit-bat-flight/flight/proved";
import {
  ENDLESS_PROOF_TREES,
  ENDLESS_SWITCH_TREES,
  HELPERS,
  proveEndlessSeed,
  proveEndlessSwitch,
  proveLevelSeed,
  proveStretch,
  stretchCases,
  SWITCH_MOMENTS,
  switchKey,
  type StretchCase,
} from "../../src/arcade/games/fruit-bat-flight/flight/prove";

const PROVED = "src/arcade/games/fruit-bat-flight/flight/proved.ts";
const PROOFS = "tests/fixtures/flight-proofs.json";
/** Seeds each level serves, and stretches in each step's library. */
export const POOL = 8;
export const LIBRARY = 8;
/** Endless seeds served, each proved from the start, and how many of them the fixture keeps. */
export const ENDLESS_SEEDS = 200;
/** Endless candidates tried at most: more rejected than this many in ten means the stretches need work. */
const ENDLESS_TRIES = 240;
export const ENDLESS_SAMPLE = 12;
/** Endless seeds whose Helper switches the fixture keeps (the script proves them for every served seed). */
export const SWITCH_SAMPLE = 2;
/**
 * Candidates tried at most per level or step: the harder worlds reject most of them (Dawn Canopy's
 * last levels keep about one in twenty). The seeds kept are the first that pass, whatever this is.
 */
const TRIES = 800;
/** Plain comparison of keys, the same on every machine and locale: numbers by value, the rest by code unit. */
export function byKey(a: string, b: string): number {
  const na = Number(a),
    nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
  return a < b ? -1 : a > b ? 1 : 0;
}

type Pair = { off: string; on: string };
export type FlightProofs = {
  version: 1;
  /** Every served seed: its clean clear and its roam past every tree, Helper off and on, and the hits of each shaky pattern. */
  levels: Record<string, Record<string, { clear: Pair; roam: Pair; shaky: { off: number[]; on: number[] } }>>;
  /** One seed of each level, every run: the ten shaky patterns, a hover in every tree, the twelve switches both ways. */
  samples: Record<string, { seed: number; shaky: { off: string[]; on: string[] }; hovers: { off: string[]; on: string[] }; switches: Record<string, string> }>;
  /**
   * Every stretch: how many cases were proved, its trails as proved, and a few of its runs (an entry,
   * a hover and, where Helper is switched, a switch, spread over the library).
   */
  stretches: Record<string, { cases: number; trails: string; runs: { c: StretchCase; steps: string }[] }>;
  /**
   * Endless: how many seeds are served and how many candidates were rejected, how many switches each
   * served seed was proved with; the first few seeds' runs and the trails they collected, and the
   * first switch seeds' switches.
   */
  endless: { trees: number; served: number; rejected: number; switchesEach: number; seeds: Record<string, Pair & { trails: { off: number; on: number } }>; switches: Record<string, Record<string, string>> };
};
const blank = (): FlightProofs => ({ version: 1, levels: {}, samples: {}, stretches: {}, endless: { trees: ENDLESS_PROOF_TREES, served: 0, rejected: 0, switchesEach: 0, seeds: {}, switches: {} } });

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
  | { kind: "level"; id: string; seed: number }
  | { kind: "stretch"; step: number; seed: number }
  | { kind: "endless"; seed: number; library: string[][] };
type EndlessDone = { ok: boolean; reason: string; seed: number; pair: Pair; trails: { off: number; on: number }; switches: Record<string, string> | null };
type LevelResult = { ok: boolean; reason: string; entry: string; proof: FlightProofs["levels"][string][string]; sample: FlightProofs["samples"][string] };
type StretchDone = { ok: boolean; reason: string; entry: string; cases: number; trails: string; runs: { c: StretchCase; steps: string }[] };

function runTask(task: Task): unknown {
  if (task.kind === "level") {
    const level = flightLevels().find((l) => l.id === task.id)!,
      p = proveLevelSeed(level, task.seed);
    if (!p.ok) return { ok: false, reason: p.reason };
    return {
      ok: true,
      reason: "",
      entry: `${task.seed}:${encodeTrails(p.trails)}`,
      proof: {
        clear: { off: p.clear[0].steps, on: p.clear[1].steps },
        roam: { off: p.roam[0].steps, on: p.roam[1].steps },
        shaky: { off: p.shaky[0].map((r) => r.hits), on: p.shaky[1].map((r) => r.hits) },
      },
      sample: {
        seed: task.seed,
        shaky: { off: p.shaky[0].map((r) => r.steps), on: p.shaky[1].map((r) => r.steps) },
        hovers: { off: p.hovers[0].map((r) => r.steps), on: p.hovers[1].map((r) => r.steps) },
        switches: Object.fromEntries(Object.entries(p.switches).map(([k, r]) => [k, r.steps])),
      },
    } satisfies LevelResult;
  }
  if (task.kind === "stretch") {
    const p = proveStretch(task.step, task.seed);
    if (!p.ok) return { ok: false, reason: p.reason };
    return {
      ok: true,
      reason: "",
      entry: `${task.seed}:${encodeTrails(p.trails)}`,
      cases: p.runs.length,
      trails: encodeTrails(p.trails),
      runs: p.runs.map((r) => ({ c: r.c, steps: r.run.steps })),
    } satisfies StretchDone;
  }
  // Endless reads the stretch library this run proved.
  (provedFlight() as { endless: readonly (readonly string[])[] }).endless = task.library;
  const [off, on] = HELPERS.map((h) => proveEndlessSeed(task.seed, h)),
    pair = { off: off.steps, on: on.steps };
  if (!off.ok || !on.ok) return { ok: false, reason: `${task.seed}: ${off.reason || "ok"} / ${on.reason || "ok"}`, seed: task.seed, pair, trails: { off: 0, on: 0 }, switches: null } satisfies EndlessDone;
  const switches: Record<string, string> = {};
  for (const tree of ENDLESS_SWITCH_TREES)
    for (const moment of SWITCH_MOMENTS)
      for (const from of HELPERS) {
        const r = proveEndlessSwitch(task.seed, tree, moment, from);
        if (!r.ok) return { ok: false, reason: `${task.seed} ${switchKey(tree, moment, from)}: ${r.reason}`, seed: task.seed, pair, trails: { off: 0, on: 0 }, switches: null } satisfies EndlessDone;
        switches[switchKey(tree, moment, from)] = r.steps;
      }
  return { ok: true, reason: "", seed: task.seed, pair, trails: { off: off.trails, on: on.trails }, switches } satisfies EndlessDone;
}

/** Workers on every core, kept for the whole run; `run` gives back each task's result in task order. */
function workers() {
  const size = Math.max(1, Number(process.env.FLIGHT_PROVE_THREADS) || availableParallelism()),
    idle: Worker[] = [],
    waiting: (() => void)[] = [];
  for (let i = 0; i < size; i++) idle.push(new Worker(new URL(import.meta.url), { workerData: "pool" }));
  const one = (task: Task) =>
    new Promise<unknown>((resolve, reject) => {
      const go = () => {
        const w = idle.pop()!,
          done = (result: unknown) => {
            w.off("error", fail);
            idle.push(w);
            waiting.shift()?.();
            resolve(result);
          },
          fail = (e: Error) => {
            w.off("message", done);
            reject(e);
          };
        w.once("message", done);
        w.once("error", fail);
        w.postMessage(task);
      };
      if (idle.length) go();
      else waiting.push(go);
    });
  return { size, run: <T>(tasks: Task[]) => Promise.all(tasks.map(one)) as Promise<T[]>, close: () => Promise.all(idle.map((w) => w.terminate())) };
}
type Pool = ReturnType<typeof workers>;

/**
 * The rules' fingerprint: SHA-256 of every flight rule source (flight/*.ts but the proved data it writes), of
 * the shared arcade files those rules read (the old levels' tree counts, hearts, and the seeded random its
 * gusts draw), and of this script, first 12 hex characters. Every cache key starts with it.
 */
const FLIGHT_DIR = new URL("../../src/arcade/games/fruit-bat-flight/flight/", import.meta.url);
const SHARED_RULES = ["games/scrolling/content.ts", "lives.ts", "types.ts"].map((name) => [name, new URL(`../../src/arcade/${name}`, import.meta.url)] as const);
export const RULES = (() => {
  const hash = createHash("sha256");
  for (const name of readdirSync(FLIGHT_DIR).filter((f) => f.endsWith(".ts") && f !== "proved.ts").sort()) hash.update(`${name}\0`).update(readFileSync(new URL(name, FLIGHT_DIR)));
  for (const [name, file] of SHARED_RULES) hash.update(`${name}\0`).update(readFileSync(file));
  return hash.update("prove-flight.ts\0").update(readFileSync(new URL(import.meta.url))).digest("hex").slice(0, 12);
})();
/** Candidates already proved by these rules, by task: read from FLIGHT_PROVE_CACHE, and added to it as they are proved. Only the main thread keeps it. */
const cachePath = process.env.FLIGHT_PROVE_CACHE;
const cache = new Map<string, unknown>(
  isMainThread && cachePath && existsSync(cachePath)
    ? readFileSync(cachePath, "utf8")
        .split("\n")
        .flatMap((line) => {
          // A line cut short by a stop is left out: that candidate is proved again.
          try {
            const { k, r } = JSON.parse(line) as { k: string; r: unknown };
            return [[k, r] as const];
          } catch {
            return [];
          }
        })
    : [],
);
const keyOf = (task: Task) => (task.kind === "level" ? `${RULES}:level:${task.id}:${task.seed}` : task.kind === "stretch" ? `${RULES}:stretch:${task.step}:${task.seed}` : null);
/** `pool.run`, reusing cached results and caching new ones. */
async function cachedRun<T>(pool: Pool, tasks: Task[]): Promise<T[]> {
  const todo = tasks.filter((t) => !cache.has(keyOf(t) ?? "")),
    fresh = await pool.run<T>(todo);
  todo.forEach((t, k) => {
    const key = keyOf(t);
    if (!key) return;
    cache.set(key, fresh[k]);
    if (cachePath) appendFileSync(cachePath, `${JSON.stringify({ k: key, r: fresh[k] })}\n`);
  });
  return tasks.map((t) => (cache.get(keyOf(t) ?? "") ?? fresh[todo.indexOf(t)]) as T);
}

/**
 * The first `want` candidates that pass, in candidate order, proving a batch at a time on every core.
 * `lean` proves only as many as are still wanted in each batch, for searches run side by side that
 * keep the cores busy together; the candidates kept are the same either way.
 */
async function firstPassing<T extends { ok: boolean }>(pool: Pool, start: number, want: number, make: (seed: number) => Task, label: string, lean = false) {
  const order = candidates(start),
    kept: T[] = [];
  let tried = 0;
  while (kept.length < want) {
    if (tried >= TRIES) throw new Error(`${label}: only ${kept.length} proved in ${tried} tries`);
    const size = lean ? want - kept.length : Math.max(pool.size, 2 * (want - kept.length)),
      batch = Array.from({ length: Math.min(TRIES - tried, size) }, () => order.next().value as number),
      results = await cachedRun<T>(pool, batch.map(make));
    for (const r of results) {
      tried++;
      if (r.ok) kept.push(r);
      else if (process.env.FLIGHT_PROVE_WHY) console.log(`  ${label} rejected: ${(r as { reason?: string }).reason}`);
      if (kept.length === want) break;
    }
  }
  return { kept, tried };
}

/**
 * proved.ts as written: the data as one literal inside a function that builds it on the first call and keeps it,
 * so the app reads none of it until a 3D Fruit Bat level or seed is asked for.
 */
export function provedSource(data: ProvedFlight): string {
  return [
    "/** Generated by `npm run flight:prove` (scripts/arcade/prove-flight.ts). Do not edit by hand. */",
    "export type ProvedFlight = { version: 1; levels: Record<string, readonly string[]>; endless: readonly (readonly string[])[]; endlessSeeds: readonly number[] };",
    "let proved: ProvedFlight | undefined;",
    "/** What the flight engine may serve: built on the first call and kept, so nothing reads it until a 3D Fruit Bat level or seed is asked for. */",
    `export const provedFlight = (): ProvedFlight => (proved ??= ${JSON.stringify(data)});`,
    "",
  ].join("\n");
}

function save(table: { levels: Record<string, string[]>; endless: string[][]; endlessSeeds: number[] }, proofs: FlightProofs) {
  const sorted = { version: 1 as const, levels: Object.fromEntries(Object.entries(table.levels).sort(([a], [b]) => byKey(a, b))), endless: table.endless, endlessSeeds: table.endlessSeeds };
  writeFileSync(PROVED, provedSource(sorted));
  const order = <V>(r: Record<string, V>) => Object.fromEntries(Object.entries(r).sort(([a], [b]) => byKey(a, b)));
  writeFileSync(PROOFS, `${JSON.stringify({ ...proofs, levels: order(proofs.levels), samples: order(proofs.samples), stretches: order(proofs.stretches) })}\n`);
}

export async function proveFlight(stage: string, filter: readonly string[] = []) {
  const started = Date.now(),
    read = existsSync(PROOFS) ? (JSON.parse(readFileSync(PROOFS, "utf8")) as FlightProofs) : null,
    proofs = read?.version === 1 ? read : blank(),
    table = {
      levels: Object.fromEntries(Object.entries(provedFlight().levels).map(([k, v]) => [k, [...v]])),
      endless: provedFlight().endless.map((t) => [...t]),
      endlessSeeds: [...(provedFlight().endlessSeeds ?? [])],
    };
  const stages = stage === "all" ? ["levels", "stretches", "endless"] : [stage];
  if (!stages.every((st) => ["levels", "stretches", "endless"].includes(st))) {
    console.error("usage: prove-flight.ts levels [w1-1 ...] | stretches [step ...] | endless | all");
    process.exit(2);
  }
  const pool = workers();
  for (const st of stages) {
    if (st === "levels") {
      const ids = flightLevels().map((l) => l.id).filter((id) => stage === "all" || !filter.length || filter.includes(id)),
        // Every level's search at once, the longest levels queued first, so the cores stay busy to the end.
        longest = [...ids].sort((a, b) => flightLevel(b)!.target - flightLevel(a)!.target || byKey(a, b));
      // A level that cannot be proved is reported once every other level has finished; nothing of it is saved.
      const failed: string[] = [];
      await Promise.all(
        longest.map(async (id) => {
          const n = flightLevels().findIndex((l) => l.id === id);
          try {
            const { kept, tried } = await firstPassing<LevelResult>(pool, levelStart(n), POOL, (seed) => ({ kind: "level", id, seed }), id, true);
            table.levels[id] = kept.map((r) => r.entry);
            proofs.levels[id] = Object.fromEntries(kept.map((r) => [r.sample.seed, r.proof]));
            proofs.samples[id] = kept[0].sample;
            save(table, proofs);
            console.log(`${id}: proved ${kept.length} of ${tried} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
          } catch (e) {
            failed.push(`${(e as Error).message}`);
            console.log(`${id}: ${(e as Error).message}`);
          }
        }),
      );
      if (failed.length) throw new Error(`levels not proved: ${failed.join("; ")}`);
    } else if (st === "stretches") {
      const steps = Array.from({ length: STRETCH_STEPS }, (_, s) => s).filter((s) => stage === "all" || !filter.length || filter.includes(String(s)));
      for (const step of steps) {
        const { kept, tried } = await firstPassing<StretchDone>(pool, stretchStart(step), LIBRARY, (seed) => ({ kind: "stretch", step, seed }), `step ${step}`);
        table.endless[step] = kept.map((r) => r.entry);
        for (const key of Object.keys(proofs.stretches)) if (key.startsWith(`${step}:`)) delete proofs.stretches[key];
        // Keep an entry, a hover and a switch of each stretch for the tests, spread over the library.
        kept.forEach((r, j) => {
          const of = (kind: StretchCase["kind"]) => r.runs.filter((x) => x.c.kind === kind),
            spread = <T>(list: T[], k: number) => (list.length ? [list[(j * k + step) % list.length]] : []);
          proofs.stretches[`${step}:${r.entry.split(":")[0]}`] = {
            cases: r.cases,
            trails: r.trails,
            runs: [...spread(of("entry"), 5), ...spread(of("hover"), 7), ...spread(of("switch"), 3)],
          };
        });
        // A changed library changes Endless: its seeds must be proved again before any is served.
        proofs.endless = blank().endless;
        table.endlessSeeds = [];
        save(table, proofs);
        console.log(`step ${step}: proved ${kept.length} of ${tried} (${stretchCases(step).length} cases each: ${[...new Set(stretchCases(step).map((c) => c.kind))].map((k) => `${stretchCases(step).filter((c) => c.kind === k).length} ${k}`).join(", ")})`);
      }
    } else if (st === "endless") {
      // Seeds in candidate order, every one proved in full; the batches only share out the work.
      const order = candidates(ENDLESS_START),
        served: EndlessDone[] = [];
      let tried = 0;
      while (served.length < ENDLESS_SEEDS) {
        if (tried >= ENDLESS_TRIES) throw new Error(`endless: only ${served.length} seeds proved in ${tried} tries`);
        const batch = Array.from({ length: Math.min(ENDLESS_TRIES - tried, Math.max(pool.size, ENDLESS_SEEDS - served.length)) }, () => order.next().value as number),
          results = await pool.run<EndlessDone>(batch.map((seed) => ({ kind: "endless", seed, library: table.endless })));
        for (const r of results) {
          tried++;
          if (r.ok) served.push(r);
          else console.log(`  rejected ${r.reason}`);
          if (served.length === ENDLESS_SEEDS) break;
        }
      }
      const switchesEach = ENDLESS_SWITCH_TREES.length * SWITCH_MOMENTS.length * HELPERS.length;
      if (!served.every((r) => r.switches && Object.keys(r.switches).length === switchesEach)) throw new Error("endless: a served seed without every switch");
      table.endlessSeeds = served.map((r) => r.seed);
      proofs.endless = {
        trees: ENDLESS_PROOF_TREES,
        served: served.length,
        rejected: tried - served.length,
        switchesEach,
        seeds: Object.fromEntries(served.slice(0, ENDLESS_SAMPLE).map((r) => [r.seed, { ...r.pair, trails: r.trails }])),
        switches: Object.fromEntries(served.slice(0, SWITCH_SAMPLE).map((r) => [r.seed, r.switches!])),
      };
      console.log(`endless: ${served.length} seeds served of ${tried} tried, each past tree ${ENDLESS_PROOF_TREES} and with ${switchesEach} switches`);
    }
    save(table, proofs);
    (provedFlight() as { endless: readonly (readonly string[])[] }).endless = table.endless;
  }
  await pool.close();
  console.log(`${stage} done in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

if (!isMainThread && workerData === "pool") parentPort!.on("message", (task: Task) => parentPort!.postMessage(runTask(task)));
else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void proveFlight(process.argv[2], process.argv.slice(3));
