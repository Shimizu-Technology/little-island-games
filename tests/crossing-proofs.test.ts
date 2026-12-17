import { describe, expect, it } from "vitest";
import { advance, type BotInput, type Engine } from "../src/arcade/games/crab-crossing/crossing/bot";
import { stretchWorld, tierScales } from "../src/arcade/games/crab-crossing/crossing/course";
import { createCrossing, crossingEngine, crossingIn, crossingResult, crossingStars, validCrossing, type CrossingState } from "../src/arcade/games/crab-crossing/crossing/engine";
import { crossingLevels } from "../src/arcade/games/crab-crossing/crossing/levels";
import { proved } from "../src/arcade/games/crab-crossing/crossing/proved";
import { ENDLESS_PROOF_ROWS } from "../src/arcade/games/crab-crossing/crossing/prove";
import { HOP_TICKS, REACTION_TICKS } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { inputsOf, proofs } from "./helpers/crossing";

const real: Engine = { step: crossingEngine.step!, reduce: crossingEngine.reduce };

/**
 * Replays saved bot hops through an engine. The bot's reaction delay holds: no hop comes sooner
 * than 0.35 s after the last one landed. With `check`, every state on the way must validate.
 */
function replay(engine: Engine, start: CrossingState, inputs: readonly BotInput[], check: boolean) {
  let s = start,
    last = -Infinity;
  for (const [tick, dir] of inputs) {
    expect(tick - last).toBeGreaterThanOrEqual(HOP_TICKS + REACTION_TICKS);
    last = tick;
    // A round that ended early stops the replay; the caller's checks then fail.
    if (s.phase !== "play") break;
    while (s.tick < tick && s.phase === "play") {
      s = advance(engine, s, Math.min(60, tick - s.tick));
      if (check) expect(validCrossing(s)).toBe(true);
    }
    s = engine.reduce(s, { type: "hop", direction: dir });
    if (check) expect(validCrossing(s)).toBe(true);
  }
  s = advance(engine, s, HOP_TICKS + REACTION_TICKS);
  if (check) expect(validCrossing(s)).toBe(true);
  return s;
}

describe("saved proofs replayed through the real engine", () => {
  it("crosses every seed World 1 serves with no bump and three stars, Helper off and on", () => {
    let runs = 0;
    for (const level of crossingLevels.filter((l) => l.world === "w1"))
      for (const seed of level.seeds)
        for (const helper of [false, true]) {
          const saved = proofs.levels[level.id]?.[seed];
          expect(saved, `${level.id}:${seed}`).toBeDefined();
          const s = replay(real, createCrossing(level, seed, helper), inputsOf(helper ? saved.on : saved.off), true);
          expect(s.phase, `${level.id}:${seed} helper ${helper}`).toBe("cleared");
          expect(s.lives.hit).toBe(0);
          expect(crossingStars(s)).toBe(3);
          expect(crossingResult(s)).toMatchObject({ cleared: true, stars: 3, score: level.distance * 10, helped: helper });
          runs++;
        }
    expect(runs).toBe(8 * 8 * 2);
  });

  it("crosses every Endless stretch at the slowest and fastest speed of its tier, Helper off and on", () => {
    let runs = 0;
    proved.endless.forEach((library, tier) => {
      for (const seed of library) {
        const saved = proofs.stretches[`${tier}:${seed}`];
        tierScales(tier).forEach((scale, speed) =>
          [false, true].forEach((helper, h) => {
            const world = stretchWorld(tier, seed, scale),
              engine = crossingIn(world),
              s = replay(engine, engine.create(seed, helper), inputsOf(saved[speed * 2 + h]), false);
            expect(s.furthest, `tier ${tier}:${seed} speed ${speed} helper ${helper}`).toBeGreaterThanOrEqual(world.finish);
            expect(s.lives.hit).toBe(0);
            runs++;
          }),
        );
      }
    });
    expect(runs).toBe(7 * 10 * 4);
  });

  it(`crosses the first 200 Endless seeds to row ${ENDLESS_PROOF_ROWS} with no bump, Helper off and on`, () => {
    // The seeds are the script's first 200 candidates in order: none was skipped for failing.
    const expected: string[] = [];
    let x = 0xe4d1;
    while (expected.length < 200) expected.push(String((x = (Math.imul(x, 1664525) + 1013904223) >>> 0)));
    expect(Object.keys(proofs.endless.seeds).sort()).toEqual([...expected].sort());
    expect(proofs.endless.rows).toBe(ENDLESS_PROOF_ROWS);
    expected.forEach((key, i) =>
      [false, true].forEach((helper) => {
        const s = replay(real, createCrossing("endless", Number(key), helper), inputsOf(proofs.endless.seeds[key][helper ? "on" : "off"]), i % 25 === 0);
        expect(s.furthest, `endless ${key} helper ${helper}`).toBeGreaterThanOrEqual(ENDLESS_PROOF_ROWS);
        expect(s.lives.hit, `endless ${key} helper ${helper}`).toBe(0);
        expect(s.phase).toBe("play");
      }),
    );
  });
});
