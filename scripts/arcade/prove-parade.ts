/**
 * Proves what Rail Parade's new engine may serve (spec: Fairness). Run it whenever the parade's
 * levels, engine, bot or pools change; CI checks the stamp it leaves and replays only a sample.
 *   npm run prove:parade                    every served seed of the 48 levels, Endless and Clever Chicks,
 *                                           Helper off and on: cleared with no bump and three stars, a real
 *                                           bump at every chick count finished from its regroup start, every
 *                                           run replayed honestly on the served engine; Clever Chicks' bot
 *                                           runs with no wrong tile, and the no-trap proof of every seed. On
 *                                           success it writes the stamp (tests/fixtures/parade-proof-stamp.json).
 *   npm run prove:parade -- w2,w3-4         the same proof for only the named worlds, levels, `endless` or
 *                                           `learn` (no stamp)
 *   npm run prove:parade -- part w1,w2      the same, and on success keeps that part's result for `stamp`, so a
 *                                           busy machine can prove the whole in parts of a few minutes each
 *   npm run prove:parade -- stamp           writes the stamp from kept parts once together they cover every
 *                                           pool, each proved on the sources as they stand now
 *   npm run prove:parade -- search [names]  searches the named pools (all when none) in candidate order and
 *                                           writes src/arcade/games/rail-parade/parade/proved.ts; prove again after
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { endlessSeeds, learnLevels, paradeLevels } from "../../src/arcade/games/rail-parade/parade/levels";
import { paradeIn } from "../../src/arcade/games/rail-parade/parade/engine";
import { proved } from "../../src/arcade/games/rail-parade/parade/proved";
import {
  ENDLESS_SEEDS,
  endlessSeedProblems,
  HELPERS,
  learnSeedProblems,
  levelSeedProblems,
  noTrapProblems,
  searchSeeds,
  SEED_TRIES,
  SEEDS_PER_LEVEL,
} from "../../src/arcade/games/rail-parade/parade/prove";
import { paradeSourceHashes, repoPath, STAMP_FILE, type ParadeStamp } from "./parade-stamp";

const args = process.argv.slice(2),
  mode = args[0] === "search" || args[0] === "part" || args[0] === "stamp" ? args[0] : "prove",
  only = (mode === "prove" ? args[0] : args[1])?.split(",").filter(Boolean),
  chosen = (...names: string[]) => !only || names.some((n) => only.includes(n)),
  started = process.cpuUsage(),
  cpu = (from = started) => {
    const u = process.cpuUsage(from);
    return (u.user + u.system) / 1e6;
  };
/** Kept parts live beside the installed packages, never in the repository. */
const PARTS = repoPath("node_modules/.cache/prove-parade");
type Part = { sources: Record<string, string>; result: ParadeStamp["result"] };
const sameSources = (a: Record<string, string>, b: Record<string, string>) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

if (mode === "search") {
  const levels: Record<string, readonly number[]> = {};
  for (const level of paradeLevels) {
    if (!chosen(level.world, level.id)) {
      levels[level.id] = proved.levels[level.id];
      continue;
    }
    const at = process.cpuUsage();
    levels[level.id] = searchSeeds(level.id, SEEDS_PER_LEVEL, (seed, h) => levelSeedProblems(level, seed, h).problems.length === 0, SEED_TRIES);
    const kept = levels[level.id].filter((s) => proved.levels[level.id]?.includes(s)).length;
    console.log(`${level.id}  ${SEEDS_PER_LEVEL} seeds (${kept} kept)  cpu ${cpu(at).toFixed(1)} s`);
  }
  for (const level of learnLevels) {
    if (!chosen(level.world, level.id)) {
      if (proved.levels[level.id]) levels[level.id] = proved.levels[level.id];
      continue;
    }
    const at = process.cpuUsage(),
      // Seeds not served yet: validation here takes any seed.
      any = paradeIn(level, level.id).validate,
      trapFree = new Map<number, boolean>();
    levels[level.id] = searchSeeds(level.id, SEEDS_PER_LEVEL, (seed, h) => {
      if (learnSeedProblems(level, seed, h, any).length) return false;
      if (!trapFree.has(seed)) trapFree.set(seed, noTrapProblems(level, seed, any).problems.length === 0);
      return trapFree.get(seed)!;
    });
    const kept = levels[level.id].filter((s) => proved.levels[level.id]?.includes(s)).length;
    console.log(`${level.id}  ${SEEDS_PER_LEVEL} seeds (${kept} kept)  cpu ${cpu(at).toFixed(1)} s`);
  }
  let endless = proved.endless;
  if (chosen("endless")) {
    const at = process.cpuUsage();
    endless = searchSeeds("endless", ENDLESS_SEEDS, (seed, h) => endlessSeedProblems(seed, h).length === 0);
    console.log(`endless  ${ENDLESS_SEEDS} seeds (${endless.filter((s) => proved.endless.includes(s)).length} kept)  cpu ${cpu(at).toFixed(1)} s`);
  }
  writeFileSync(
    repoPath("src/arcade/games/rail-parade/parade/proved.ts"),
    `/** Generated by \`npm run prove:parade -- search\`. Do not edit by hand. */\nexport const proved: { version: 1; levels: Record<string, readonly number[]>; endless: readonly number[] } = ${JSON.stringify({ version: 1, levels, endless })};\n`
  );
  console.log(`wrote proved.ts; cpu ${cpu().toFixed(1)} s. Now run npm run prove:parade.`);
} else if (mode === "stamp") {
  const sources = paradeSourceHashes(),
    result: ParadeStamp["result"] = { levels: {}, endless: { seeds: 0 }, learn: {}, runs: 0, cpuSeconds: 0 };
  let parts = 0,
    endless = false;
  for (const file of (() => {
    try {
      return readdirSync(PARTS).filter((f) => f.endsWith(".json"));
    } catch {
      return [];
    }
  })()) {
    const part = JSON.parse(readFileSync(`${PARTS}/${file}`, "utf8")) as Part;
    if (!sameSources(part.sources, sources)) continue;
    parts++;
    Object.assign(result.levels, part.result.levels);
    Object.assign(result.learn, part.result.learn);
    if (part.result.endless.seeds) {
      result.endless = part.result.endless;
      endless = true;
    }
    result.runs += part.result.runs;
    result.cpuSeconds += part.result.cpuSeconds;
  }
  const missing = [
    ...paradeLevels.filter((l) => !result.levels[l.id]).map((l) => l.id),
    ...learnLevels.filter((l) => !result.learn[l.id]).map((l) => l.id),
    ...(endless ? [] : ["endless"]),
  ];
  if (missing.length) {
    console.error(`${parts} kept parts match the sources as they stand; not yet proved on them: ${missing.join(" ")}`);
    process.exit(1);
  }
  const stamp: ParadeStamp = { version: 1, sources, result };
  writeFileSync(repoPath(STAMP_FILE), `${JSON.stringify(stamp, null, 2)}\n`);
  console.log(`wrote ${STAMP_FILE} from ${parts} parts: ${result.runs} runs, cpu ${result.cpuSeconds} s`);
} else {
  const result: ParadeStamp["result"] = { levels: {}, endless: { seeds: 0 }, learn: {}, runs: 0, cpuSeconds: 0 },
    problems: string[] = [],
    sources = paradeSourceHashes();
  for (const level of paradeLevels) {
    if (!chosen(level.world, level.id)) continue;
    const at = process.cpuUsage();
    let regroups = 0;
    if (level.seeds.length !== SEEDS_PER_LEVEL) problems.push(`${level.id}: ${level.seeds.length} seeds`);
    for (const seed of level.seeds)
      for (const helper of HELPERS) {
        const r = levelSeedProblems(level, seed, helper);
        problems.push(...r.problems);
        regroups += r.regroups;
        result.runs += 1 + r.regroups;
      }
    result.levels[level.id] = { seeds: level.seeds.length, regroups };
    console.log(`${level.id}  ${level.seeds.length} seeds  ${level.seeds.length * HELPERS.length} runs  ${regroups} regroup runs  cpu ${cpu(at).toFixed(1)} s`);
  }
  for (const level of learnLevels) {
    if (!chosen(level.world, level.id)) continue;
    const at = process.cpuUsage();
    let states = 0,
      unfolds = 0;
    if (level.seeds.length !== SEEDS_PER_LEVEL) problems.push(`${level.id}: ${level.seeds.length} seeds`);
    for (const seed of level.seeds) {
      for (const helper of HELPERS) problems.push(...learnSeedProblems(level, seed, helper));
      const proof = noTrapProblems(level, seed);
      problems.push(...proof.problems);
      states += proof.states;
      unfolds += proof.unfolds;
      result.runs += HELPERS.length + 1;
    }
    result.learn[level.id] = { seeds: level.seeds.length, states, unfolds };
    console.log(`${level.id}  ${level.seeds.length} seeds  ${level.seeds.length * HELPERS.length} bot runs  no-trap: ${states} resting states, ${unfolds} unfolds  cpu ${cpu(at).toFixed(1)} s`);
  }
  if (chosen("endless")) {
    const at = process.cpuUsage();
    if (endlessSeeds.length !== ENDLESS_SEEDS) problems.push(`endless: ${endlessSeeds.length} seeds`);
    for (const seed of endlessSeeds) for (const helper of HELPERS) problems.push(...endlessSeedProblems(seed, helper));
    result.endless = { seeds: endlessSeeds.length };
    result.runs += endlessSeeds.length * HELPERS.length;
    console.log(`endless  ${endlessSeeds.length} seeds  ${endlessSeeds.length * HELPERS.length} runs  cpu ${cpu(at).toFixed(1)} s`);
  }
  result.cpuSeconds = Math.round(cpu());
  for (const p of problems) console.error(p);
  console.log(`${result.runs} runs, ${problems.length} problems, cpu ${result.cpuSeconds} s`);
  if (problems.length) process.exit(1);
  if (mode === "part") {
    if (!only) throw new Error("name the pools of this part, as in: part w1,w2");
    mkdirSync(PARTS, { recursive: true });
    const part: Part = { sources, result };
    writeFileSync(`${PARTS}/${only.join("+")}.json`, `${JSON.stringify(part)}\n`);
    console.log(`kept this part for npm run prove:parade -- stamp`);
  } else if (only) console.log("Only some pools were proved: the stamp is left as it is.");
  else {
    const stamp: ParadeStamp = { version: 1, sources, result };
    writeFileSync(repoPath(STAMP_FILE), `${JSON.stringify(stamp, null, 2)}\n`);
    console.log(`wrote ${STAMP_FILE}`);
  }
}
