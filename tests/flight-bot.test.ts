/**
 * The planning bot itself, flown live over the real engine (spec-fruit-bat: Fairness). It sees only
 * what the smallest screen shows, 0.35 s late, and taps at most four times a second; a shaky hand
 * moves each tap up to 0.05 s either way, in ten fixed patterns per seed.
 */
import { describe, expect, it } from "vitest";
import { EXPECTED_DRIFT, EXPECTED_DRIFT_SPEED, expectationFor, fly, shakeOf, SHAKY_PATTERNS, SIGHT_AHEAD, type Engine } from "../src/arcade/games/fruit-bat-flight/flight/bot";
import { courseFor, type Course } from "../src/arcade/games/fruit-bat-flight/flight/course";
import type { FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { edgeSpeed, endlessRecipe, flightLevel, flightLevels } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { provedFlight } from "../src/arcade/games/fruit-bat-flight/flight/proved";
import { engineOn } from "../src/arcade/games/fruit-bat-flight/flight/prove";
import { TICKS_PER_SECOND } from "../src/arcade/games/fruit-bat-flight/flight/tuning";

/** The rules, in ticks, written out here so a change to the bot's own constants cannot loosen them. */
const LATE = 0.35 * TICKS_PER_SECOND;
const GAP = TICKS_PER_SECOND / 4;
const SHAKE = 0.05 * TICKS_PER_SECOND;
/** How far ahead the smallest screen shows (the flight view's REQUIRED_AHEAD_H): body, 1.5 s at top pace, a third of the widest trunk. */
const SMALLEST_SIGHT = 0.03 + 0.28 * 1.035 * 1.5 + 0.09 / 3;

/**
 * Flies and notes, for each wall tick, the state after it: `states[w]` is what the world looks like
 * as wall tick w + 1 begins, the first moment a change made by tick w can be seen. A tap at wall
 * tick `due` lands as that tick begins, so it may react to it only if due >= w + 1 + 0.35 s.
 */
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

  // Many moments, so that some change lands where a tap one tick too soon would show it.
  const FROM = Array.from({ length: 24 }, (_, k) => 300 + k * 113);
  it.each(FROM)("taps the same until 0.35 s after what it is shown changes (openings drawn higher from flying tick %i)", (from) => {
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
    expect(before(other.decided, w + 1 + LATE)).toEqual(before(plain.decided, w + 1 + LATE));
    // It does react, once it has seen the change.
    expect(other.decided).not.toEqual(plain.decided);
  });

  // A hover needs one tap as soon as it is seen, at any tick (no planning grid), so the first chance is
  // the only one: the go tap is due exactly 0.35 s after the wall tick that first shows the hover.
  it.each(["w1-1", "w1-3", "w1-5"] as const)("taps to go from a hover exactly 0.35 s after the hover first shows, no sooner (%s)", (id) => {
    const level = flightLevel(id)!,
      seed = level.seeds[0],
      e = engineOn(courseFor(level, seed), level);
    for (const crash of [2, 4, 6]) {
      const states: FlightState[] = [],
        run = fly(e.engine, e.create(seed, true), { crash, watch: (s) => states.push(s) }),
        // states[w] is the world after wall tick w: first shown as wall tick w + 1 begins.
        shown = states.findIndex((s) => s.phase === "hover") + 1;
      expect(shown, `crash ${crash}`).toBeGreaterThan(0);
      // Taps decided before the hover showed are due by shown + 0.05 s; the next is the go tap.
      const go = run.decided.find((d) => d > shown + SHAKE);
      expect(go! - shown, `crash ${crash}`).toBe(LATE);
    }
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
      expect(before(other.decided, w + 1 + LATE), `tree ${k}`).toEqual(before(plain.decided, w + 1 + LATE));
      expect(other.decided).not.toEqual(plain.decided);
    }
  });

  it("expects a moving opening to swing and move as far as the forest's own table lets any (not a number of its own)", () => {
    const recipes = [...flightLevels().map((l) => l.recipe), endlessRecipe(60), endlessRecipe(1000)];
    for (const r of recipes) {
      const e = expectationFor(r);
      expect(e.drift).toBeGreaterThanOrEqual((r.drift?.amp[1] ?? 0) + (r.breathe?.amp ?? 0) / 2);
      expect(e.speed).toBeGreaterThan(edgeSpeed(r));
      expect(e.steady).toBe(r.heights !== undefined);
    }
    // World 1 and Endless keep the expectation they were proved with.
    for (const r of [...flightLevels().filter((l) => l.world === "w1").map((l) => l.recipe), endlessRecipe(60), endlessRecipe(1000)]) {
      expect(expectationFor(r)).toEqual({ drift: EXPECTED_DRIFT, speed: EXPECTED_DRIFT_SPEED, steady: false });
    }
    // Today that is Endless from tree 20: 0.03 H each way, at 0.06 H/s.
    expect(EXPECTED_DRIFT).toBeCloseTo(0.03, 12);
    expect(EXPECTED_DRIFT_SPEED).toBeCloseTo(0.065, 12);
  });

  it("taps the same, with other winds to come, until a gust's streaks show, then reacts (Endless past tree 40)", () => {
    const seed = provedFlight().endlessSeeds[0],
      course = courseFor("endless", seed),
      // The same trees, with every gust laid 0.3 H later and blowing the other way.
      other: Course = {
        ...course,
        wind: (x) => {
          const w = course.wind!(x - 0.3);
          return w && { ...w, from: w.from + 0.3, to: w.to + 0.3, dir: w.mode === "calm" ? w.dir : w.dir === 1 ? -1 : 1 };
        },
      },
      a = engineOn(course, null),
      b = engineOn(other, null),
      stop = (s: FlightState) => s.passed >= 50,
      plain = flown(a.engine, a.create(seed, false), stop),
      moved = flown(b.engine, b.create(seed, false), stop),
      shows = (e: Engine) => (s: FlightState) => e.view(s).wind?.state === "coming",
      w = Math.min(plain.states.findIndex(shows(a.engine)), moved.states.findIndex(shows(b.engine)));
    expect(w).toBeGreaterThan(0);
    expect(plain.states.findIndex(shows(a.engine))).not.toBe(moved.states.findIndex(shows(b.engine)));
    expect(before(moved.decided, w + 1 + LATE)).toEqual(before(plain.decided, w + 1 + LATE));
    // It does react, once it has seen the streaks.
    expect(moved.decided).not.toEqual(plain.decided);
  });
});

describe("after a pause", () => {
  // A flight comes back to "Tap to fly" and a countdown; a tap for flying that lands before it ends is
  // lost. Paused every 74 flying ticks over the middle of W1-3, Helper switched on at each pause.
  it("wastes no tap on the countdown, and flies on", () => {
    const level = flightLevel("w1-3")!,
      seed = level.seeds[0],
      e = engineOn(courseFor(level, seed), level);
    for (let at = 1200; at < 2400; at += 74) {
      const states: FlightState[] = [],
        run = fly(e.engine, e.create(seed, false), { interrupt: { when: (s) => s.phase === "fly" && s.time >= at, helper: true }, watch: (s) => states.push(s) }),
        // states[w] is the world after wall tick w: the pause came at the start of that tick.
        paused = states.findIndex((s) => s.phase === "ready");
      expect(paused, `pause at ${at}`).toBeGreaterThan(0);
      expect(run.state.phase, `pause at ${at}`).toBe("cleared");
      // Every tap decided once the pause had come landed (but one due after the flight ended).
      const lost = run.decided.filter((d) => d > paused + SHAKE && d < states.length && !run.meant.includes(d));
      expect(lost, `pause at ${at}`).toEqual([]);
    }
  });
});

describe("the bot taps at most four times a second", () => {
  it("in the first, middle and last World 1 levels, Helper off and on, with a steady hand and a shaky one (the saved runs of every level are checked too)", () => {
    for (const level of [flightLevels()[0], flightLevels()[4], flightLevels()[7]])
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
    for (const seed of [flightLevels()[0].seeds[0], provedFlight().endlessSeeds[0], 7]) {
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
    expect(shaky.meant.every((m) => shaky.decided.includes(m))).toBe(true);
    shaky.landed.forEach((t, k) => {
      const meant = shaky.meant[k];
      expect(t - meant >= -SHAKE && (t - meant <= SHAKE || t - shaky.landed[k - 1] === GAP)).toBe(true);
    });
  });
});
