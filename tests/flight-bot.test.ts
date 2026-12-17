/**
 * The planning bot itself, flown live over the real engine (spec-fruit-bat: Fairness). It sees only
 * what the smallest screen shows, 0.35 s late, and taps at most four times a second; a shaky hand
 * moves each tap up to 0.05 s either way, in ten fixed patterns per seed.
 */
import { describe, expect, it } from "vitest";
import { fly, shakeOf, SHAKY_PATTERNS, SIGHT_AHEAD, type Engine } from "../src/arcade/games/fruit-bat-flight/flight/bot";
import { courseFor, type Course } from "../src/arcade/games/fruit-bat-flight/flight/course";
import type { FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { flightLevel, flightLevels } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { provedFlight } from "../src/arcade/games/fruit-bat-flight/flight/proved";
import { engineOn } from "../src/arcade/games/fruit-bat-flight/flight/prove";
import { TICKS_PER_SECOND } from "../src/arcade/games/fruit-bat-flight/flight/tuning";

/** The rules, in ticks, written out here so a change to the bot's own constants cannot loosen them. */
const LATE = 0.35 * TICKS_PER_SECOND;
const GAP = TICKS_PER_SECOND / 4;
const SHAKE = 0.05 * TICKS_PER_SECOND;
/** How far ahead the smallest screen shows (the flight view's REQUIRED_AHEAD_H): body, 1.5 s at top pace, a third of the widest trunk. */
const SMALLEST_SIGHT = 0.03 + 0.28 * 1.035 * 1.5 + 0.09 / 3;

/** Flies and notes, for each wall tick, the state the harness showed the bot. */
function flown(engine: Engine, start: FlightState, stop?: (s: FlightState) => boolean) {
  const states: FlightState[] = [],
    run = fly(engine, start, { stop, watch: (s) => states.push(s) });
  return { ...run, states };
}
/** The first wall tick at which `when` holds, in either of two flights. */
function firstWall(a: readonly FlightState[], b: readonly FlightState[], when: (s: FlightState, k: number) => boolean) {
  const at = (states: readonly FlightState[]) => states.findIndex((s, k) => when(s, k));
  const found = [at(a), at(b)].filter((w) => w >= 0);
  return found.length ? Math.min(...found) : Infinity;
}
const before = (ticks: readonly number[], w: number) => ticks.filter((t) => t < w);
const gaps = (ticks: readonly number[]) => ticks.slice(1).map((t, k) => t - ticks[k]);

describe("the bot sees only the smallest screen, 0.35 s late", () => {
  it("is given exactly the smallest screen's sight ahead", () => {
    expect(SIGHT_AHEAD).toBeCloseTo(SMALLEST_SIGHT, 12);
  });

  it.each([600, 1500, 2600])("taps the same until 0.35 s after what it is shown changes (openings drawn higher from flying tick %i)", (from) => {
    const level = flightLevel("w1-3")!,
      seed = level.seeds[0],
      e = engineOn(courseFor(level, seed), level),
      shifted: Engine = {
        ...e.engine,
        view: (s) => {
          const v = e.engine.view(s);
          return s.time >= from ? { ...v, trees: v.trees.map((t) => ({ ...t, mid: t.mid + 0.05 })) } : v;
        },
      },
      plain = flown(e.engine, e.create(seed, false)),
      other = flown(shifted, e.create(seed, false)),
      w = firstWall(plain.states, other.states, (s) => s.time >= from);
    expect(w).toBeLessThan(Infinity);
    expect(before(other.decided, w + LATE)).toEqual(before(plain.decided, w + LATE));
    // It does react, once it has seen the change.
    expect(other.decided).not.toEqual(plain.decided);
  });

  it.each(["w1-2", "w1-6"] as const)("taps the same until a changed tree comes into sight on the smallest screen (%s)", (id) => {
    const level = flightLevel(id)!,
      seed = level.seeds[1],
      course = courseFor(level, seed);
    for (const k of [4, 9]) {
      // From tree k on, every opening is turned over the middle; nothing else changes.
      const changed: Course = { ...course, tree: (i) => (i < k ? course.tree(i) : { ...course.tree(i), mid: 1 - course.tree(i).mid }) },
        a = engineOn(course, level),
        b = engineOn(changed, level),
        plain = flown(a.engine, a.create(seed, false)),
        other = flown(b.engine, b.create(seed, false)),
        edge = course.tree(k).x - course.tree(k).width / 2,
        w = firstWall(plain.states, other.states, (s) => s.x + SMALLEST_SIGHT >= edge);
      expect(w).toBeLessThan(Infinity);
      expect(before(other.decided, w + LATE), `tree ${k}`).toEqual(before(plain.decided, w + LATE));
      expect(other.decided).not.toEqual(plain.decided);
    }
  });

  it("taps the same, with other winds to come, until a gust's streaks show (Endless past tree 40)", () => {
    const seed = provedFlight.endlessSeeds[0],
      e = engineOn(courseFor("endless", seed), null),
      stop = (s: FlightState) => s.passed >= 50,
      // The wind's schedule comes from the flight's seed; the trees stay the same.
      plain = flown(e.engine, e.create(seed, false), stop),
      other = flown(e.engine, e.create(seed ^ 0x2545f491, false), stop),
      shows = (s: FlightState) => e.engine.view(s).wind !== null,
      w = firstWall(plain.states, other.states, shows);
    expect(w).toBeLessThan(Infinity);
    expect(plain.states.findIndex(shows)).not.toBe(other.states.findIndex(shows));
    expect(before(other.decided, w + LATE)).toEqual(before(plain.decided, w + LATE));
  });
});

describe("the bot taps at most four times a second", () => {
  it("in the first, middle and last World 1 levels, Helper off and on, with a steady hand and a shaky one (the saved runs of every level are checked too)", () => {
    for (const level of [flightLevels[0], flightLevels[4], flightLevels[7]])
      for (const helper of [false, true]) {
        const seed = level.seeds[0],
          e = engineOn(courseFor(level, seed), level);
        for (const shake of [null, { seed, pattern: level.index % SHAKY_PATTERNS }]) {
          const run = fly(e.engine, e.create(seed, helper), { shake });
          expect(run.landed.length).toBeGreaterThan(level.target);
          expect(Math.min(...gaps(run.landed)), `${level.id} helper ${helper} shaky ${!!shake}`).toBeGreaterThanOrEqual(GAP);
        }
      }
  });
});

describe("a shaky hand", () => {
  it("has ten fixed patterns per seed, each moving taps up to 0.05 s early or late", () => {
    for (const seed of [flightLevels[0].seeds[0], provedFlight.endlessSeeds[0], 7]) {
      const patterns = Array.from({ length: SHAKY_PATTERNS }, (_, p) => {
        const next = shakeOf(seed, p);
        return Array.from({ length: 40 }, next);
      });
      expect(SHAKY_PATTERNS).toBe(10);
      // Fixed: the same pattern twice is the same.
      expect(Array.from({ length: 40 }, shakeOf(seed, 3))).toEqual(patterns[3]);
      expect(new Set(patterns.map((p) => p.join())).size).toBe(10);
      for (const p of patterns) {
        expect(Math.max(...p.map(Math.abs))).toBeLessThanOrEqual(SHAKE);
        expect(p.some((t) => t < 0) && p.some((t) => t > 0)).toBe(true);
      }
    }
  });

  it("lands taps away from where the bot meant them, and the bot corrects with the same delay", () => {
    const level = flightLevel("w1-4")!,
      seed = level.seeds[2],
      e = engineOn(courseFor(level, seed), level),
      steady = fly(e.engine, e.create(seed, false)),
      shaky = fly(e.engine, e.create(seed, false), { shake: { seed, pattern: 5 } });
    expect(steady.landed).toEqual(steady.decided);
    expect(shaky.landed).not.toEqual(shaky.decided);
    expect(shaky.state.phase).toBe("cleared");
    // Each tap lands within 0.05 s of when it was meant, unless four a second holds it back.
    shaky.landed.forEach((t, k) => {
      const meant = shaky.decided[k];
      expect(t - meant >= -SHAKE && (t - meant <= SHAKE || t - shaky.landed[k - 1] === GAP)).toBe(true);
    });
  });
});
