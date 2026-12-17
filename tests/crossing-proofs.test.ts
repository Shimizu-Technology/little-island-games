import { describe, expect, it } from "vitest";
import { HOP_AND_REACT, replay, type BotInput, type Engine } from "../src/arcade/games/crab-crossing/crossing/bot";
import { stretchWorld } from "../src/arcade/games/crab-crossing/crossing/course";
import { createCrossing, crossingEngine, crossingIn, crossingResult, crossingStars, validCrossing } from "../src/arcade/games/crab-crossing/crossing/engine";
import { crossingLevels, LEVELS_PER_WORLD } from "../src/arcade/games/crab-crossing/crossing/levels";
import { proved } from "../src/arcade/games/crab-crossing/crossing/proved";
import { ENDLESS_PROOF_ROWS, ENTRY_SECONDS, entryColumns, stretchCases, stretchEntry } from "../src/arcade/games/crab-crossing/crossing/prove";
import { REACTION_TICKS, TICKS_PER_SECOND } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { inputsOf, proofs } from "./helpers/crossing";

const real: Engine = { step: crossingEngine.step!, reduce: crossingEngine.reduce };
/** The bot's reaction delay holds: 0.35 s before its first hop, and after every landing. */
function reacts(inputs: readonly BotInput[], startTick: number) {
  let soonest = startTick + REACTION_TICKS;
  for (const [tick] of inputs) {
    expect(tick).toBeGreaterThanOrEqual(soonest);
    soonest = tick + HOP_AND_REACT;
  }
}
const WORLDS = ["w1", "w2", "w3", "w4", "w5", "w6"] as const;

describe("saved proofs replayed through the real engine", () => {
  it.each(WORLDS)("%s: crosses every served seed with no bump and three stars, Helper off and on (every proof)", (world) => {
    const levels = crossingLevels.filter((l) => l.world === world);
    expect(levels).toHaveLength(LEVELS_PER_WORLD);
    let runs = 0;
    for (const level of levels)
      for (const seed of level.seeds)
        for (const helper of [false, true]) {
          const saved = proofs.levels[level.id]?.[seed];
          expect(saved, `${level.id}:${seed}`).toBeDefined();
          const inputs = inputsOf(helper ? saved.on : saved.off);
          reacts(inputs, 0);
          const s = replay(real, createCrossing(level, seed, helper), inputs, (state) => expect(validCrossing(state)).toBe(true));
          expect(s.phase, `${level.id}:${seed} helper ${helper}`).toBe("cleared");
          expect(s.lives.hit).toBe(0);
          expect(crossingStars(s)).toBe(3);
          expect(crossingResult(s)).toMatchObject({ cleared: true, stars: 3, score: level.distance * 10, helped: helper });
          runs++;
        }
    expect(runs).toBe(LEVELS_PER_WORLD * 8 * 2);
  });

  it("crosses every Endless stretch from one sampled entry, Helper off and on (the script proves all 48 entries)", () => {
    let runs = 0;
    const columns = new Set<number>(),
      times = new Set<number>();
    proved.endless.forEach((library, tier) => {
      for (const seed of library) {
        const saved = proofs.stretches[`${tier}:${seed}`];
        expect(saved, `tier ${tier}:${seed}`).toBeDefined();
        expect(entryColumns(stretchWorld(tier, seed))).toContain(saved.column);
        expect(ENTRY_SECONDS).toContain(saved.seconds);
        expect(stretchCases(tier, seed)).toHaveLength(3 * ENTRY_SECONDS.length * 2);
        columns.add(saved.column);
        times.add(saved.seconds);
        for (const helper of [false, true]) {
          const world = stretchWorld(tier, seed),
            engine = crossingIn(world),
            start = stretchEntry(tier, seed, { column: saved.column, seconds: saved.seconds, helper }),
            inputs = inputsOf(helper ? saved.on : saved.off, start.tick);
          reacts(inputs, start.tick);
          expect(start.tick).toBe(saved.seconds * TICKS_PER_SECOND);
          const s = replay(engine, start, inputs, (state) => expect(engine.validate(state)).toBe(true));
          expect(s.furthest, `tier ${tier}:${seed} helper ${helper}`).toBeGreaterThanOrEqual(world.finish);
          expect(s.lives.hit).toBe(0);
          runs++;
        }
      }
    });
    expect(runs).toBe(proved.endless.length * 10 * 2);
    expect([...columns].sort()).toEqual([0, 4, 8]);
    expect(times.size).toBe(ENTRY_SECONDS.length);
  });

  it(`crosses sampled Endless seeds to row ${ENDLESS_PROOF_ROWS} with no bump, Helper off and on (the script proves the first 200)`, () => {
    expect(proofs.endless.proved).toBe(200);
    expect(proofs.endless.rows).toBe(ENDLESS_PROOF_ROWS);
    // The kept seeds are the script's first candidates in order: none was skipped for failing.
    const kept = Object.keys(proofs.endless.seeds),
      expected: string[] = [];
    let x = 0xe4d1;
    while (expected.length < kept.length) expected.push(String((x = (Math.imul(x, 1664525) + 1013904223) >>> 0)));
    expect(kept.length).toBeGreaterThanOrEqual(40);
    expect([...kept].sort()).toEqual([...expected].sort());
    expected.forEach((key, i) =>
      [false, true].forEach((helper) => {
        const inputs = inputsOf(proofs.endless.seeds[key][helper ? "on" : "off"]);
        reacts(inputs, 0);
        const s = replay(real, createCrossing("endless", Number(key), helper), inputs, i % 10 === 0 ? (state) => expect(validCrossing(state)).toBe(true) : undefined);
        expect(s.furthest, `endless ${key} helper ${helper}`).toBeGreaterThanOrEqual(ENDLESS_PROOF_ROWS);
        expect(s.lives.hit, `endless ${key} helper ${helper}`).toBe(0);
        expect(s.phase).toBe("play");
      }),
    );
  });
});
