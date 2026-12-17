/**
 * What `npm run flight:prove` saved, replayed through the real engine (spec-fruit-bat: Fairness,
 * Endless, Fruit). The script proves every case; the fixture keeps every clean clear and roam of
 * every served level seed, one seed per level in full, one entry and one hover of every Endless
 * stretch, and the first Endless seeds and switch seeds. Nothing unproved is served.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeSteps, replay, type Engine, type Step } from "../src/arcade/games/fruit-bat-flight/flight/bot";
import {
  courseFor,
  joinReach,
  provedTrails,
  stretchFirst,
  stretchLayout,
  stretchLibrary,
  stretchTrees,
  STRETCH_STEPS,
  TRAIL_CLEAR,
  type Course,
} from "../src/arcade/games/fruit-bat-flight/flight/course";
import { flightStars, validFlight, type FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { endlessStep, flightLevels, flightSeed, type FlightLevel } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { provedFlight } from "../src/arcade/games/fruit-bat-flight/flight/proved";
import {
  caseSeed,
  clearX,
  ENDLESS_PROOF_TREES,
  ENDLESS_SWITCH_TREES,
  engineOn,
  entryKey,
  keepsOpenings,
  levelSwitchTrees,
  stretchEntries,
  stretchProblems,
  stretchWorld,
  SWITCH_MOMENTS,
  switchKey,
  TRAIL_SHARE_RANGE,
  type StretchEntry,
} from "../src/arcade/games/fruit-bat-flight/flight/prove";
import { BOTTOM, EXTRA_TREES, TICKS_PER_SECOND, TOP } from "../src/arcade/games/fruit-bat-flight/flight/tuning";
import type { FlightProofs } from "../scripts/arcade/prove-flight";

const proofs: FlightProofs = JSON.parse(readFileSync(new URL("./fixtures/flight-proofs.json", import.meta.url), "utf8"));
const HELPERS = [false, true] as const;
const pick = (pair: { off: string; on: string }, helper: boolean) => decodeSteps(helper ? pair.on : pair.off);
/** Four taps a second at most, on the flying clock: for runs with no pause and no hover (a hover stops that clock, not the child's). */
function fourASecond(steps: readonly Step[]) {
  const taps = steps.filter((s) => s.input === "tap").map((s) => s.time);
  taps.slice(1).forEach((t, k) => expect(t - taps[k]).toBeGreaterThanOrEqual(TICKS_PER_SECOND / 4));
}
/** After the saved steps, flies on without a tap until `until` holds, as the proof did. */
function finish(e: Engine, s: FlightState, until: (s: FlightState) => boolean) {
  for (let i = 0; i < 30 * TICKS_PER_SECOND && s.phase === "fly" && !until(s); i++) s = e.step(s, { type: "tick" }, 1 / TICKS_PER_SECOND);
  return s;
}
/** Replays steps and keeps the gaps whose trail was whole at some moment. */
function replayWatching(e: Engine, start: FlightState, steps: readonly Step[], after: number) {
  const whole = new Set<number>(),
    see = (s: FlightState) => s.trees.forEach((p, k) => p.trail?.state === "done" && whole.add(s.first + k));
  const s = replay(e, start, steps, after, see);
  return { s, whole, see };
}
const trailCount = (course: Course, total: number) => Array.from({ length: total - 1 }, (_, g) => course.trail(g)).filter(Boolean).length;
const lastOf = (course: Course) => course.tree(course.total! - 1);

describe("World 1, replayed", () => {
  it.each(flightLevels.map((l) => [l.id, l] as const))("%s: every served seed cleared with no hit and three stars, and every trail whole past the eight extra trees, Helper off and on", (_, level) => {
    expect(level.seeds).toHaveLength(8);
    for (const seed of level.seeds) {
      const saved = proofs.levels[level.id]?.[seed],
        course = courseFor(level, seed);
      expect(saved, `${level.id}:${seed}`).toBeDefined();
      for (const helper of HELPERS) {
        const e = engineOn(course, level),
          clear = pick(saved.clear, helper);
        fourASecond(clear);
        const s = replay(e.engine, e.create(seed, helper), clear, 3, (x) => expect(validFlight(x)).toBe(true));
        expect([s.phase, s.lives.hit, flightStars(s, level)], `${level.id}:${seed} helper ${helper}`).toEqual(["cleared", 0, 3]);
        // The roam: the level does not end it; on past the eight extras, no hit, every trail whole.
        const r = engineOn(course, null),
          roam = pick(saved.roam, helper);
        fourASecond(roam);
        const last = lastOf(course),
          { s: end, see } = replayWatching(r.engine, r.create(seed, helper), roam, 0);
        const past = finish(r.engine, end, (x) => {
          see(x);
          return x.x >= clearX(last);
        });
        expect([past.lives.hit, past.x >= clearX(last), past.trails], `${level.id}:${seed} roam helper ${helper}`).toEqual([0, true, trailCount(course, course.total!)]);
        // Ten shaky patterns: each cleared with at most one hit, at least eight with none.
        const hits = helper ? saved.shaky.on : saved.shaky.off;
        expect(hits).toHaveLength(10);
        expect(Math.max(...hits)).toBeLessThanOrEqual(1);
        expect(hits.filter((h) => h === 0).length).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it.each(flightLevels.map((l) => [l.id, l] as const))("%s, one seed in full: ten shaky patterns, a hover in every tree and the eight extras, Helper switched at twelve places", (_, level) => {
    const sample = proofs.samples[level.id],
      seed = sample.seed,
      course = courseFor(level, seed),
      total = level.target + EXTRA_TREES;
    expect(level.seeds).toContain(seed);
    for (const helper of HELPERS) {
      const e = engineOn(course, level),
        shaky = helper ? sample.shaky.on : sample.shaky.off;
      expect(new Set(shaky).size, "ten different patterns").toBe(10);
      shaky.forEach((text, p) => {
        const steps = decodeSteps(text),
          s = replay(e.engine, e.create(seed, helper), steps);
        if (s.lives.hit === 0) fourASecond(steps);
        expect(s.phase).toBe("cleared");
        expect(s.lives.hit, `pattern ${p}`).toBe((helper ? proofs.levels[level.id][seed].shaky.on : proofs.levels[level.id][seed].shaky.off)[p]);
      });
      // A hover in each tree's opening, then on to the end with no further hit; the trail after it still whole.
      const hovers = helper ? sample.hovers.on : sample.hovers.off,
        r = engineOn(course, null),
        last = lastOf(course);
      expect(hovers).toHaveLength(total);
      hovers.forEach((text, tree) => {
        const { s, whole, see } = replayWatching(r.engine, r.create(seed, helper), decodeSteps(text), 0),
          past = finish(r.engine, s, (x) => {
            see(x);
            return x.x >= clearX(last);
          });
        expect([past.lives.hit, past.hit, past.x >= clearX(last)], `hover ${tree} helper ${helper}`).toEqual([1, tree, true]);
        if (course.trail(tree)) expect(whole.has(tree), `trail after hover ${tree}`).toBe(true);
      });
    }
    // Helper switched near the start, the middle and the end: in a hover, just before, inside and just after a tree.
    const keys = levelSwitchTrees(level).flatMap((tree) => SWITCH_MOMENTS.flatMap((moment) => HELPERS.map((from) => switchKey(tree, moment, from))));
    expect(Object.keys(sample.switches).sort()).toEqual([...keys].sort());
    for (const tree of levelSwitchTrees(level))
      for (const moment of SWITCH_MOMENTS)
        for (const from of HELPERS) {
          const e = engineOn(course, level),
            start = e.create(seed, from),
            steps = decodeSteps(sample.switches[switchKey(tree, moment, from)]),
            s = replay(e.engine, start, steps);
          expect(steps.some((x) => x.input === (from ? "off" : "on"))).toBe(true);
          expect([s.phase, s.lives.hit], switchKey(tree, moment, from)).toEqual(["cleared", moment === "hover" ? 1 : 0]);
          expect(keepsOpenings(e.engine, start, steps, course), switchKey(tree, moment, from)).toBe(true);
        }
  });

  it("serves only proved seeds", () => {
    for (const level of flightLevels) for (let n = 0; n < 20; n++) expect(level.seeds).toContain(flightSeed(level, n * 7919));
    for (let n = 0; n < 20; n++) expect(provedFlight.endlessSeeds).toContain(flightSeed("endless", n * 7919));
    expect(() => flightSeed({ ...flightLevels[0], seeds: [] } as FlightLevel, 1)).toThrow(/no proved seeds/);
  });
});

describe("fruit trails", () => {
  /** Every fruit sits in its gap, clear of both trunks, and in the sky. */
  function fruitClear(course: Course, gap: number) {
    const trail = course.trail(gap)!,
      a = course.tree(gap),
      b = course.tree(gap + 1);
    expect(trail.length).toBeGreaterThanOrEqual(3);
    expect(trail.length).toBeLessThanOrEqual(5);
    for (const f of trail) {
      expect(f.x - (a.x + a.width / 2)).toBeGreaterThanOrEqual(TRAIL_CLEAR - 1e-9);
      expect(b.x - b.width / 2 - f.x).toBeGreaterThanOrEqual(TRAIL_CLEAR - 1e-9);
      expect(f.y).toBeGreaterThanOrEqual(BOTTOM);
      expect(f.y).toBeLessThanOrEqual(TOP);
    }
  }

  it("World 1: 3 to 5 small fruit in about half the gaps, never inside a tree (and the roam above flew through every one)", () => {
    for (const level of flightLevels)
      for (const seed of level.seeds) {
        const course = courseFor(level, seed),
          total = level.target + EXTRA_TREES,
          trails = provedTrails(level.id, seed)!;
        expect(trails).toHaveLength(total - 1);
        const share = trailCount(course, total) / (total - 1);
        expect(share).toBeGreaterThanOrEqual(TRAIL_SHARE_RANGE[0]);
        expect(share).toBeLessThanOrEqual(TRAIL_SHARE_RANGE[1]);
        for (let g = 0; g + 1 < total; g++) if (course.trail(g)) fruitClear(course, g);
      }
  });

  it("Endless: only inside stretches, never inside a tree", () => {
    for (const seed of provedFlight.endlessSeeds.slice(0, 20)) {
      const course = courseFor("endless", seed);
      for (let g = 0; g < 80; g++) if (course.trail(g)) fruitClear(course, g);
    }
  });
});

describe("Endless, replayed", () => {
  it("every step has a library of proved stretches whose first and last openings sit within joining reach", () => {
    expect(provedFlight.endless).toHaveLength(STRETCH_STEPS);
    for (let step = 0; step < STRETCH_STEPS; step++) {
      const library = stretchLibrary(step);
      expect(library, `step ${step}`).toHaveLength(8);
      for (const { seed } of library) {
        expect(stretchProblems(step, seed), `${step}:${seed}`).toEqual([]);
        const layout = stretchLayout(step, seed);
        expect(Math.abs(layout[0].mid - 0.5)).toBeLessThanOrEqual(joinReach(step) + 1e-9);
        expect(Math.abs(layout.at(-1)!.mid - 0.5)).toBeLessThanOrEqual(joinReach(step) + 1e-9);
      }
    }
  });

  it("every stretch: proved from every entry and hover (one of each replayed, Helper off and on)", () => {
    const fromEach = new Set<string>();
    for (let step = 0; step < STRETCH_STEPS; step++)
      for (const { seed, trails } of stretchLibrary(step)) {
        const saved = proofs.stretches[`${step}:${seed}`],
          entries = stretchEntries(step);
        expect(saved, `${step}:${seed}`).toBeDefined();
        expect(saved.entries).toBe(entries.length);
        for (const helper of HELPERS) {
          const entry: StretchEntry = { prev: saved.entry.prev, height: saved.entry.height, how: saved.entry.how, lead: saved.entry.lead, helper },
            k = entries.findIndex((x) => entryKey(x) === entryKey(entry));
          expect(k, entryKey(entry)).toBeGreaterThanOrEqual(0);
          fromEach.add(`${step}:${saved.entry.how}:${saved.entry.height}`);
          const { course, join } = stretchWorld(step, seed, trails, entry),
            e = engineOn(course, null),
            last = lastOf(course),
            steps = pick(saved.entry, helper),
            s = finish(e.engine, replay(e.engine, e.create(caseSeed(seed, k), helper), steps, 0), (x) => x.x >= clearX(last));
          expect([s.lives.hit, s.x >= clearX(last)], `${step}:${seed} ${entryKey(entry)}`).toEqual([entry.how === "hover" ? 1 : 0, true]);
          if (entry.how === "hover") expect(s.hit).toBe(0);
          // A hover in one of its trees, then on to its end.
          const hover = stretchWorld(step, seed, trails, { prev: step === 0 ? null : step - 1, height: 0, lead: 0 }),
            h = engineOn(hover.course, null),
            tree = saved.hover.tree,
            end = finish(h.engine, replay(h.engine, h.create(caseSeed(seed, 1000 + tree), helper), pick(saved.hover, helper), 0), (x) => x.x >= clearX(lastOf(hover.course)));
          expect([end.lives.hit, end.hit], `${step}:${seed} hover ${tree}`).toEqual([1, hover.join + tree]);
          expect(join).toBe(step === 0 ? 0 : 1);
        }
      }
    expect(fromEach.size).toBeGreaterThan(10);
  });

  it("serves only seeds made of library stretches, with a new stretch at every step", () => {
    expect(provedFlight.endlessSeeds).toHaveLength(proofs.endless.served);
    expect(proofs.endless.served).toBe(200);
    for (const seed of provedFlight.endlessSeeds.slice(0, 30)) {
      const course = courseFor("endless", seed);
      let i = 0;
      for (let block = 0; i < 90; block++) {
        const step = Math.min(block, STRETCH_STEPS - 1),
          n = stretchTrees(step);
        // Trees are counted from 1: the first stretch is trees 1 to 9, and a new one starts at tree 10, 20, ... 60, 70.
        expect(i + 1).toBe(block < STRETCH_STEPS ? stretchFirst(step) : stretchFirst(STRETCH_STEPS - 1) + (block - STRETCH_STEPS + 1) * n);
        expect(endlessStep(i + 1)).toBe(step);
        const x0 = course.tree(i).x,
          shape = (t: { x: number; width: number; mid: number; open: number; drift: unknown }, at: number) => JSON.stringify([+(t.x - at).toFixed(9), t.width, t.mid, t.open, t.drift]),
          drawn = Array.from({ length: n }, (_, k) => shape(course.tree(i + k), x0)).join(),
          match = stretchLibrary(step).some(({ seed: s }) => stretchLayout(step, s).map((t) => shape(t, 0)).join() === drawn);
        expect(match, `Endless ${seed} tree ${i + 1}`).toBe(true);
        i += n;
      }
    }
  });

  it(`the first served seeds fly past tree ${ENDLESS_PROOF_TREES} with no hit, Helper off and on (the script flies all 200)`, () => {
    const seeds = Object.keys(proofs.endless.seeds).map(Number);
    expect(seeds).toHaveLength(12);
    expect(proofs.endless.trees).toBe(ENDLESS_PROOF_TREES);
    for (const seed of seeds) {
      expect(provedFlight.endlessSeeds).toContain(seed);
      for (const helper of HELPERS) {
        const e = engineOn(courseFor("endless", seed), null),
          steps = pick(proofs.endless.seeds[seed], helper);
        fourASecond(steps);
        const s = finish(e.engine, replay(e.engine, e.create(seed, helper), steps, 0), (x) => x.passed >= ENDLESS_PROOF_TREES);
        expect([s.lives.hit, s.passed >= ENDLESS_PROOF_TREES], `Endless ${seed} helper ${helper}`).toEqual([0, true]);
      }
    }
  });

  it("Helper switched near the start and at trees 20, 40 and 60: no hit but a hover's, and the openings already placed keep their size", () => {
    const seeds = Object.keys(proofs.endless.switches).map(Number);
    expect(seeds).toHaveLength(2);
    for (const seed of seeds) {
      const course = courseFor("endless", seed);
      for (const tree of ENDLESS_SWITCH_TREES)
        for (const moment of SWITCH_MOMENTS)
          for (const from of HELPERS) {
            const key = switchKey(tree, moment, from),
              e = engineOn(course, null),
              start = e.create(seed, from),
              steps = decodeSteps(proofs.endless.switches[seed][key]),
              s = finish(e.engine, replay(e.engine, start, steps, 0), (x) => x.passed >= tree + 13);
            expect(steps.some((x) => x.input === (from ? "off" : "on")), key).toBe(true);
            expect([s.lives.hit, s.passed >= tree + 13], `${seed} ${key}`).toEqual([moment === "hover" ? 1 : 0, true]);
            expect(keepsOpenings(e.engine, start, steps, course), `${seed} ${key}`).toBe(true);
          }
    }
  });

  it("cannot be served at a step with no proved stretches", () => {
    const saved = provedFlight.endless,
      table = provedFlight as { endless: readonly (readonly string[])[] };
    try {
      table.endless = saved.slice(0, 3);
      // A seed no other test has built, so no cached course hides the empty step.
      expect(() => courseFor("endless", 0x5eed1e55).tree(35)).toThrow(/no proved stretches/);
    } finally {
      table.endless = saved;
    }
  });
});

describe("pausing changes nothing in a saved flight", () => {
  /** The saved steps with a pause, a resume and the tap that starts the count-in, at flying tick `at`. */
  const pausedAt = (steps: readonly Step[], at: number): Step[] => {
    const k = steps.findIndex((s) => s.time > at),
      cut = k < 0 ? steps.length : k;
    return [...steps.slice(0, cut), { time: at, input: "pause" }, { time: at, input: "resume" }, { time: at, input: "tap" }, ...steps.slice(cut)];
  };
  const canonical = (s: FlightState) => JSON.stringify({ ...s, carry: Math.round(s.carry * 1e6) });

  it("paused and resumed at any moment, then given the same taps, it ends exactly as if never paused (World 1 and Endless)", () => {
    const level = flightLevels[7],
      seed = proofs.samples[level.id].seed,
      endless = Number(Object.keys(proofs.endless.seeds)[0]),
      flights = [
        { e: engineOn(courseFor(level, seed), level), seed, helper: false, steps: pick(proofs.levels[level.id][seed].clear, false), stride: 23 },
        { e: engineOn(courseFor("endless", endless), null), seed: endless, helper: true, steps: pick(proofs.endless.seeds[endless], true), stride: 211 },
      ];
    for (const { e, seed: flightSeedOf, helper, steps, stride } of flights) {
      const begin = e.create(flightSeedOf, helper),
        whole = replay(e.engine, begin, steps),
        end = steps.at(-1)!.time;
      for (let at = 1; at < end; at += stride) expect(canonical(replay(e.engine, begin, pausedAt(steps, at))), `paused at ${at}`).toBe(canonical(whole));
    }
  });
});
