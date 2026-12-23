/**
 * BB1.03 (issue #271): the new Beach Ball's 56-level table (spec-beach-ball: "Worlds, monotonic
 * progression, today-vs-new table, and match durations", "Counting Coast (the learning world)" and
 * Testing Decisions "World rules" and item 14). Every row is read and checked against the spec's
 * formulas, which are written out here apart from court.ts.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { beachLevels } from "../src/arcade/games/beach-ball/play/levels";
import { courtFor, freeTierStep, serveSpeed, type Court } from "../src/arcade/games/beach-ball/play/court";
import { beachNextServe, beachPlayStep, courtOf, validBeachPlay } from "../src/arcade/games/beach-ball/play/engine";
import { beachWorlds } from "../src/arcade/registry";
import { allLevelIds, levelNumber, worldOf, type LevelId } from "../src/arcade/types";
import { send, start, tick } from "./helpers/beach-play";

const arcade = allLevelIds.filter((id) => !id.startsWith("learn-"));
const learn = allLevelIds.filter((id) => id.startsWith("learn-"));
/** The serve just before match point, when the ramp has reached its top. */
const peak = (c: Court) => serveSpeed(c, false, 2 * (c.target! - 1));
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

/** The spec's formulas for one arcade level, with the world's rank from 0 for World 1. */
function spec(id: LevelId) {
  const rank = Number(worldOf(id)[1]) - 1,
    index = levelNumber(id);
  return {
    target: rank >= 3 ? 7 : 5,
    serve: 240 + (rank * 8 + index - 1) * 2,
    ramp: 0.1 + rank * 0.015,
    balls: rank >= 2 ? 2 : 1,
    wind: rank >= 1 ? 12.4 + ((rank - 1) * 8 + (index - 1)) * 0.4 : 0,
    spin: rank >= 3 ? 34.2 + ((rank - 3) * 8 + (index - 1)) * 0.6 : 0,
    pool: rank >= 1,
    gust: rank >= 4,
    tide: rank >= 5,
  };
}

/** Each value strictly above the one before it. */
const rising = (values: number[]) => values.every((v, i) => i === 0 || v > values[i - 1] + 1e-9);
const neverFalls = (values: number[]) => values.every((v, i) => i === 0 || v >= values[i - 1]);

describe("the 48 arcade levels", () => {
  it("cover W1-1 to W6-8, and every row matches the spec's formulas", () => {
    expect(arcade).toHaveLength(48);
    for (const id of arcade) {
      const c = courtFor(id, "solo"),
        f = spec(id);
      expect({ ...c, wind: Number(c.wind.toFixed(9)), spin: Number(c.spin.toFixed(9)) }, id).toEqual({
        ...f,
        countBy: 1,
        wind: Number(f.wind.toFixed(9)),
        spin: Number(f.spin.toFixed(9)),
      });
      // The serve peaks at serve × (1 + ramp), reached before the last points of any match.
      expect(peak(c), id).toBeCloseTo(f.serve * (1 + f.ramp), 9);
      // A two-player match on a level plays the same court.
      expect(courtFor(id, "together"), id).toEqual(c);
    }
  });

  it("rise strictly in serve, peak serve, wind from World 2 and spin from World 4, with no drop at any world's first level", () => {
    const courts = arcade.map((id) => courtFor(id, "solo"));
    expect(rising(courts.map((c) => c.serve))).toBe(true);
    expect(rising(courts.map(peak))).toBe(true);
    expect(rising(courts.slice(8).map((c) => c.wind))).toBe(true);
    expect(courts.slice(0, 8).every((c) => c.wind === 0)).toBe(true);
    expect(rising(courts.slice(24).map((c) => c.spin))).toBe(true);
    expect(courts.slice(0, 24).every((c) => c.spin === 0)).toBe(true);
    expect(neverFalls(courts.map((c) => c.balls))).toBe(true);
    expect(neverFalls(courts.map((c) => c.target!))).toBe(true);
    // Each world's first level is harder than the last level of the world before it on every count.
    for (let w = 1; w < 6; w++) {
      const before = courts[w * 8 - 1],
        first = courts[w * 8];
      expect(first.serve, `w${w + 1}-1 serve`).toBeGreaterThan(before.serve);
      expect(peak(first), `w${w + 1}-1 peak`).toBeGreaterThan(peak(before));
      expect(first.wind, `w${w + 1}-1 wind`).toBeGreaterThan(before.wind);
      expect(first.spin, `w${w + 1}-1 spin`).toBeGreaterThanOrEqual(before.spin);
    }
  });

  it("start calm and end exactly on today's ceilings", () => {
    const at = (id: LevelId) => courtFor(id, "solo");
    expect([at("w1-1").serve, peak(at("w1-1"))]).toEqual([240, 264]);
    expect([at("w6-8").serve, Number(peak(at("w6-8")).toFixed(2))]).toEqual([334, 392.45]);
    // Wind runs 12.4 → 28.0 u/s² and spin 34.2 → 48.0 u/s², both exactly.
    expect([at("w2-1").wind, at("w6-8").wind]).toEqual([12.4, 28]);
    expect([at("w4-1").spin, at("w6-8").spin]).toEqual([34.2, 48]);
    // The spec's peak serve at each world's first and last level, as the spec rounds it to one decimal.
    const peaks = [1, 2, 3, 4, 5, 6].flatMap((w) => [`w${w}-1`, `w${w}-8`]).map((id) => peak(at(id as LevelId)));
    const shown = [264, 279.4, 285.4, 301.1, 307.4, 323.2, 329.8, 345.8, 352.6, 368.9, 376, 392.5];
    peaks.forEach((p, i) => expect(Math.abs(p - shown[i]), `${shown[i]}`).toBeLessThanOrEqual(0.05 + 1e-9));
  });

  it("give each world its own twist: the ring from World 2, two balls from 3, spin from 4, gusts from 5 and the moving tide in 6", () => {
    for (const id of arcade) {
      const rank = Number(worldOf(id)[1]),
        c = courtFor(id, "solo");
      expect([c.pool, c.balls === 2, c.spin > 0, c.gust, c.tide], id).toEqual([rank >= 2, rank >= 3, rank >= 4, rank >= 5, rank >= 6]);
    }
  });
});

describe("Counting Coast", () => {
  it("keeps its exact calm serves, one ball, an open beach with no wind, ring, spin or timer, and counts by 2s to 10 then 5s to 25", () => {
    expect(learn).toHaveLength(8);
    learn.forEach((id, k) => {
      const c = courtFor(id, "solo");
      expect(c, id).toEqual({ target: 5, serve: 210 + k * 3, ramp: 0.1, countBy: k < 4 ? 2 : 5, balls: 1, pool: false, wind: 0, spin: 0, gust: false, tide: false });
      expect(c.target! * c.countBy, id).toBe(k < 4 ? 10 : 25);
    });
    expect([courtFor("learn-1", "solo").serve, courtFor("learn-8", "solo").serve]).toEqual([210, 231]);
    expect(rising(learn.map((id) => courtFor(id, "solo").serve))).toBe(true);
    expect(rising(learn.map((id) => peak(courtFor(id, "solo"))))).toBe(true);
  });

  it("has no clock that ends a match: a rally kept going for a minute and a half is still being played", () => {
    let s = send(start({ level: "learn-1" }), { type: "down", id: 1, x: 180, y: 520 });
    for (let t = 0; t < 45_000; t++) {
      const b = s.balls[0];
      // Both paddles stand under the ball, so every return goes straight back and no point is scored.
      s = send(s, { type: "move", id: 1, x: b.x, y: 520 }, { type: "bibi", x: b.x });
      s = beachPlayStep(s, { type: "tick" }, 1 / 500);
    }
    expect(s.phase).toBe("play");
    expect(s.points).toEqual([0, 0]);
    expect(s.hits).toBeGreaterThan(40);
    expect(validBeachPlay(s)).toBe(true);
  });
});

describe("what the table leaves alone", () => {
  it("keeps every level's ID, name, goals and target, and every world's ID, name and palette", () => {
    expect(beachLevels.map((l) => l.id)).toEqual(allLevelIds);
    for (const l of beachLevels) expect(courtFor(l.id, "solo").target, l.id).toBe(l.target);
    // Hashes of today's descriptors, so a change to any name, palette or goal fails here.
    expect(hash(beachWorlds)).toBe("ff491ac16e3f4255bf6f12ffe120f39ff2c25d653de199cdbeab743659b9adc5");
    expect(hash(beachLevels.map((l) => [l.id, l.world, l.name, l.target, l.goals]))).toBe("7bbcac6d4ee223c8cb838d2d34ec0443d771cb44749de69d0c7a52daf64023d3");
  });
});

describe("the court's tier", () => {
  it("is threaded through courtOf, and a level has only one", () => {
    for (const id of allLevelIds) expect(courtOf({ level: id, mode: "solo", tier: 0 }), id).toEqual(courtFor(id, "solo"));
    expect(start({ level: "w4-2" }).tier).toBe(0);
    expect(start({ level: "endless" }).tier).toBe(0);
  });

  it("gives Free Play the spec's named-level ladder with no ramp, ready for its tiers", () => {
    expect([0, 1, 2, 3, 4, 5].map(freeTierStep)).toEqual([0, 9, 19, 28, 38, 47]);
    const named: LevelId[] = ["w1-1", "w2-2", "w3-4", "w4-5", "w5-7", "w6-8"];
    named.forEach((id, tier) => {
      for (const mode of ["solo", "together"] as const) {
        expect(courtFor("endless", mode, tier), `${tier} ${mode}`).toEqual({ ...courtFor(id, mode), target: mode === "together" ? 7 : null, ramp: 0 });
        expect(courtOf({ level: "endless", mode, tier })).toEqual(courtFor("endless", mode, tier));
      }
    });
    expect(courtFor("endless", "solo", 0)).toMatchObject({ serve: 240, balls: 1, pool: false, wind: 0, spin: 0 });
    expect(courtFor("endless", "solo", 5)).toMatchObject({ serve: 334, balls: 2, wind: 28, spin: 48, gust: true, tide: true });
    // With no ramp, Free Play's serve stays put however many points are played.
    expect(serveSpeed(courtFor("endless", "together", 2), false, 12)).toBe(278);
  });

  it("serves at the ramped speed the table reads, and the next serve speeds up with the points", () => {
    const s = start({ level: "w3-2" });
    expect(s.balls.map((b) => b.serve)).toEqual([274, 274]);
    expect(beachNextServe(s)).toBe(274);
    const played = tick(s, 1);
    expect(beachNextServe({ ...played, points: [4, 4] })).toBeCloseTo(274 * 1.13, 9);
  });
});
