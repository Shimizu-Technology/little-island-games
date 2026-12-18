import { describe, expect, it } from "vitest";
import { arcadeTransition, emptyArcade, validArcade } from "../src/arcade/progress";
import { allLevelIds } from "../src/arcade/types";
import {
  createRail,
  railBodyPose,
  railHedges,
  railLevel,
  railLevels,
  railMove,
  railResult,
  railSafeStart,
  railScoredSeed,
  railSnake,
  railStep,
  railTick,
  railTransition,
  validRail,
} from "../src/arcade/games/rail-parade/engine";
import { type Direction, same } from "../src/arcade/games/grid/rules";
import { railPath, railUpcoming } from "./grid-fixtures";
const tick = { type: "tick" } as const;
describe("feel grid content", () => {
  it("validates all 56 Rail Parade levels, ramps, clear respawn zones and distinct world twists", () => {
    expect(railLevels.map((l) => l.id)).toEqual(allLevelIds);
    expect(railLevels.every((l) => l.goals.length === 3 && l.goals.every(Boolean))).toBe(true);
    for (const id of allLevelIds) {
      const r = createRail(railLevel(id), 120);
      expect(validRail(r), id).toBe(true);
      const safe = railSafeStart(r);
      expect(
        safe.body.every((p) => !railHedges(r).some((h) => same(p, h)) && !railSnake(r).some((h) => same(p, h)))
      ).toBe(true);
      expect(railTick({ ...r, collected: r.level !== "endless" ? r.level.target : 10 })).toBeLessThan(railTick(r));
    }
    expect(railLevel("w1-1").target).toBe(6);
    expect(railTick(createRail(railLevel("w1-1"), 1))).toBe(0.24);
    expect(railLevel("w3-8").tick).toBeCloseTo(0.124);
    expect(
      new Set(
        railLevels
          .filter((l) => l.index === 1 && l.world !== "learn")
          .map((l) => JSON.stringify([l.hedges, l.snakeSpan]))
      ).size
    ).toBe(6);
  });
});
describe("Rail movement, damage and interpolation", () => {
  it("buffers exactly two non-reversing turns and consumes them at cell boundaries", () => {
    const s = createRail(railLevel("w1-1"), 1),
      a = railTransition(s, { type: "turn", direction: "up" }),
      b = railTransition(a, { type: "turn", direction: "left" });
    expect(b.queue).toEqual(["up", "left"]);
    expect(railTransition(a, { type: "turn", direction: "down" })).toBe(a);
    expect(railTransition(b, { type: "turn", direction: "down" })).toBe(b);
    let n = b;
    for (let i = 0; i < 15; i++) n = railStep(n, tick, 1 / 60);
    expect(n.body[0]).toEqual({ x: 2, y: 6 });
    expect(n.direction).toBe("up");
    expect(n.queue).toEqual(["left"]);
    const p = railBodyPose({ ...n, elapsed: railTick(n) / 2 });
    expect(p[0]).toEqual({ x: 2, y: 5.5 });
    expect(p[1]).toEqual({ x: 2, y: 6.5 });
    expect(s.body[0]).toEqual({ x: 2, y: 7 });
  });
  it("finishes the last untimed learning step at the collected tile, with an independent 120 ms visual age", () => {
    const s = createRail(railLevel("learn-1"), 120),
      l = railLevel("learn-1");
    const win = railMove(
      { ...s, collected: l.target - 1, score: (l.target - 1) * 40, moves: l.par - 1, food: { x: 3, y: 7 } },
      "right"
    );
    expect(win.phase).toBe("cleared");
    expect(railBodyPose(win, 0)[0]).toEqual({ x: 2, y: 7 });
    expect(railBodyPose(win, 0.06)[0]).toEqual({ x: 2.5, y: 7 });
    expect(railBodyPose(win, 0.12)[0]).toEqual(win.body[0]);
    expect(railBodyPose(win)[0]).toEqual(win.body[0]);
    expect(railStep(win, tick, 1 / 60)).toBe(win);
  });
  it("allows a vacated tail and spends hearts for walls/body/hedges/patrol in either mode", () => {
    for (const helper of [false, true]) {
      const s = createRail(railLevel("w2-1"), 2, helper),
        square = {
          ...s,
          body: [
            { x: 3, y: 3 },
            { x: 3, y: 4 },
            { x: 2, y: 4 },
            { x: 2, y: 3 },
          ],
          food: { x: 8, y: 8 },
        };
      expect(railMove(square, "left").bumps).toBe(0);
      for (const hit of [
        railMove(square, "down"),
        railMove({ ...s, body: [{ x: 9, y: 7 }] }, "right"),
        railMove({ ...s, body: [{ x: 3, y: 4 }] }, "right"),
        railMove({ ...s, body: [{ x: railSnake(s)[0].x, y: 2 }] }, "up"),
      ]) {
        expect(hit.lives.hearts).toBe(s.lives.hearts - 1);
        expect(hit.phase).toBe("play");
        expect(hit.queue).toEqual([]);
        expect(hit.respawn).toBe(0.3);
        expect(hit.lives.invulnerable).toBe(1.2);
        expect(hit.body).toHaveLength(3);
      }
    }
  });
  it("reaches finite game over, protects respawn, preserves terminal identity and cannot refill by toggling", () => {
    let s = createRail(railLevel("w1-1"), 2);
    for (let hit = 0; hit < 3; hit++) {
      s = railMove({ ...s, body: [{ x: 9, y: 7 }], respawn: 0, lives: { ...s.lives, invulnerable: 0 } }, "right");
      expect(s.lives.hearts).toBe(2 - hit);
      if (hit === 0) {
        expect(railMove(s, "up")).toBe(s);
        const on = railTransition(s, { type: "helper", value: true });
        expect(on.lives.hearts).toBe(4);
        expect(railTransition(on, { type: "helper", value: false }).lives.hearts).toBe(2);
      }
    }
    expect(railResult(s)).toMatchObject({ outcome: "game-over", stars: 0 });
    expect(railStep(s, tick, 1 / 60)).toBe(s);
    expect(railTransition(s, { type: "helper", value: true })).toBe(s);
  });
  it("has real move pars, not automatic three stars for every no-hit finish", () => {
    const s = createRail(railLevel("w1-1"), 1),
      l = railLevel("w1-1"),
      win = { ...s, phase: "cleared" as const, collected: l.target, score: l.target * 40, moves: l.par };
    expect(railResult(win)?.stars).toBe(3);
    expect(railResult({ ...win, moves: l.par + 1 })?.stars).toBe(2);
    expect(railResult({ ...win, bumps: 2 })?.stars).toBe(1);
  });
  it("is deterministic, native-free, strict and rejects malformed motion/lives", () => {
    const s = createRail(railLevel("w3-8"), 12);
    expect(s).toEqual(createRail(railLevel("w3-8"), 12));
    for (const dt of [NaN, Infinity, -1, 0]) expect(railStep(s, tick, dt)).toBe(s);
    for (const bad of [
      null,
      {},
      { ...s, body: null },
      { ...s, previous: [null] },
      { ...s, body: [s.body[0], s.body[0]] },
      { ...s, queue: ["up", "left", "down"] },
      { ...s, lives: { ...s.lives, hearts: Infinity } },
      { ...s, phase: "rest" },
      { ...s, food: { x: 10, y: 1 } },
      { ...s, score: 99 },
      { ...s, level: { ...railLevel("w3-8"), tick: -1 } },
      { ...s, extra: true },
    ])
      expect(validRail(bad)).toBe(false);
    expect(railTransition(s, { type: "turn", direction: "diagonal" as Direction })).toBe(s);
  });
});
describe("Rail deterministic completion fixtures", () => {
  it.each(railLevels)("clears $id with a bounded route and a skill par", (level) => {
    // Seed 120 as Start's entropy: scored play picks its garden from the certified pool (AR-03).
    let s = createRail(level, railScoredSeed(level, 120));
    for (let move = 0; move < 700 && s.phase === "play"; move++) {
      const path = railPath(s);
      expect(path.length, `${level.id} ${s.moves}`).toBeGreaterThan(0);
      // Real input queue and fixed ticks, with one-cell lookahead for an in-flight turn.
      if (level.world === "learn") s = railMove(s, path[0]);
      else {
        const turn = railUpcoming(s);
        if (turn) s = railTransition(s, { type: "turn", direction: turn });
        const before = s.moves;
        for (let frame = 0; frame < 30 && s.moves === before && s.phase === "play" && s.respawn === 0; frame++)
          s = railStep(s, tick, 1 / 60);
      }
      expect(validRail(s), `${level.id} ${s.moves}`).toBe(true);
    }
    expect(railResult(s)).toMatchObject({ cleared: true, stars: 3 });
  });
});
describe("grid progress remains validated and monotone", () => {
  it.each(["rail-parade", "crab-crossing"] as const)(
    "keeps %s stars after a loss and round-trips extended IDs",
    (game) => {
      let s = arcadeTransition({ ...emptyArcade(), unlockAll: true }, "family", {
        type: "finish",
        game,
        level: "w6-8",
        score: 200,
        stars: 3,
        round: "grid-feel-win",
        name: "Family",
      });
      expect(validArcade(s)).toBe(true);
      expect(validArcade(JSON.parse(JSON.stringify(s)))).toBe(true);
      s = arcadeTransition(s, "family", {
        type: "finish",
        game,
        level: "w6-8",
        score: 0,
        stars: 0,
        round: "grid-feel-loss",
        name: "Family",
      });
      expect(s.people.family.games[game]?.stars["w6-8"]).toBe(3);
    }
  );
});
