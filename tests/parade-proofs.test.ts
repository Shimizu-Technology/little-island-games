import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { advance, reactionProblems, replay, type BotRun, type Engine } from "../src/arcade/games/rail-parade/parade/bot";
import { createParade, live, paradeEngine, paradeResult, validParade, type ParadeState } from "../src/arcade/games/rail-parade/parade/engine";
import { ENDLESS_GARDEN, endlessSeeds, paradeLevels, paradeServedSeed } from "../src/arcade/games/rail-parade/parade/levels";
import { proved } from "../src/arcade/games/rail-parade/parade/proved";
import {
  ENDLESS_PROOF_CHICKS,
  ENDLESS_SEEDS,
  HELPERS,
  layoutProblems,
  proveEndlessRun,
  proveLevelRun,
  proveLevelSeed,
  searchSeeds,
  SEED_TRIES,
  SEEDS_PER_LEVEL,
} from "../src/arcade/games/rail-parade/parade/prove";
import { REACTION_MS } from "../src/arcade/games/rail-parade/parade/tuning";

const WRITE = process.env.LITTLE_ISLAND_WRITE_PARADE_PROOFS === "1";
const real: Engine = { step: paradeEngine.step!, reduce: paradeEngine.reduce };

/** Every pickup on the served engine while the swipes play, as the ms it was gathered at. */
function realPickups(start: ParadeState, inputs: BotRun["inputs"], end: number): number[] {
  const out: number[] = [];
  let s = start;
  const to = (t: number) => {
    while (s.time < t && live(s)) {
      // Arrival by arrival, so each pickup is seen at its own square.
      const before = s.collected;
      s = advance(real, s, s.phase === "step" && !s.hold ? Math.min(t - s.time, s.move!.ms - s.move!.elapsed) : t - s.time);
      if (s.collected > before) out.push(s.time);
    }
  };
  for (const [ms, direction] of inputs) {
    to(ms);
    s = real.reduce(s, { type: "turn", direction });
  }
  to(end);
  return out;
}

/** The served engine replays the bot's swipes to the same end, every state on the way valid, and the bot reacted to every real pickup. */
function served(run: BotRun, start: ParadeState) {
  const moments = [start.time, ...realPickups(start, run.inputs, run.state.time)];
  expect(run.appear).toEqual(moments);
  expect(reactionProblems(run.inputs, moments)).toEqual([]);
  expect(run.inputs[0][0]).toBeGreaterThanOrEqual(start.time + REACTION_MS);
  const end = replay(real, start, run.inputs, run.state.time - (run.inputs.at(-1)?.[0] ?? 0), (s) => expect(validParade(s)).toBe(true));
  expect(end).toEqual(run.state);
  return end;
}

describe("gardens", () => {
  it.each([...paradeLevels.map((l) => [l.id, l] as const), ["endless", ENDLESS_GARDEN] as const])("%s keeps the layout rules", (_, g) => {
    expect(layoutProblems(g)).toEqual([]);
  });
});

describe.skipIf(WRITE)("proved seeds replayed through the served engine", () => {
  it.each(paradeLevels.map((l) => [l.id, l] as const))("%s: the bot clears every served seed with no bump, Helper off and on", (_, level) => {
    expect(level.seeds).toHaveLength(SEEDS_PER_LEVEL);
    for (const seed of level.seeds)
      for (const helper of HELPERS) {
        const run = proveLevelRun(level, seed, helper);
        expect(run.ok, `${level.id}:${seed} helper ${helper}: ${run.reason}`).toBe(true);
        const end = served(run, createParade(level, seed, helper));
        expect(paradeResult(end)).toMatchObject({ cleared: true, stars: 3, score: level.target * 40, helped: helper, end: "nest" });
      }
  });

  it("Endless: the bot gathers 60 chicks with no bump on every served seed, Helper off and on", () => {
    expect(endlessSeeds).toHaveLength(ENDLESS_SEEDS);
    for (const seed of endlessSeeds)
      for (const helper of HELPERS) {
        const run = proveEndlessRun(seed, helper);
        expect(run.ok, `endless:${seed} helper ${helper}: ${run.reason}`).toBe(true);
        const end = served(run, createParade("endless", seed, helper));
        expect(end.collected).toBeGreaterThanOrEqual(ENDLESS_PROOF_CHICKS);
        expect(end.lives.hit).toBe(0);
      }
  });

  it("serves only proved seeds", () => {
    for (const level of [...paradeLevels, "endless" as const]) {
      const pool = level === "endless" ? endlessSeeds : level.seeds;
      for (let entropy = 0; entropy < 40; entropy++) expect(pool).toContain(paradeServedSeed(level, entropy));
    }
    expect(() => createParade(paradeLevels[0], 12345)).toThrow(/not proved/);
    expect(() => createParade("endless", 12345)).toThrow(/not proved/);
  });
});

/**
 * Write mode searches every level and Endless, or only the worlds named in
 * LITTLE_ISLAND_PARADE_WORLDS (worlds or levels, for example `w2,w3-4` or `endless`), keeping every other pool as it is,
 * so a long search can run in parts.
 */
describe.runIf(WRITE)("write proved seeds", () => {
  it("searches and writes src/arcade/games/rail-parade/parade/proved.ts", () => {
    const only = process.env.LITTLE_ISLAND_PARADE_WORLDS?.split(",").filter(Boolean),
      chosen = (...names: string[]) => !only || names.some((n) => only.includes(n));
    const levels: Record<string, readonly number[]> = {};
    for (const level of paradeLevels)
      levels[level.id] = chosen(level.world, level.id) ? searchSeeds(level.id, SEEDS_PER_LEVEL, (seed, h) => proveLevelSeed(level, seed, h), SEED_TRIES) : proved.levels[level.id];
    const endless = chosen("endless") ? searchSeeds("endless", ENDLESS_SEEDS, proveEndlessRun) : proved.endless;
    const file = fileURLToPath(new URL("../src/arcade/games/rail-parade/parade/proved.ts", import.meta.url));
    writeFileSync(
      file,
      `/** Generated by \`LITTLE_ISLAND_WRITE_PARADE_PROOFS=1 npx vitest run tests/parade-proofs.test.ts\`. Do not edit by hand. */\nexport const proved: { version: 1; levels: Record<string, readonly number[]>; endless: readonly number[] } = ${JSON.stringify({ version: 1, levels, endless })};\n`
    );
  });
});
