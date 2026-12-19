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
  decodeTrails,
  encodeTrails,
  joinReach,
  midAt,
  openAt,
  provedTrails,
  stretchFirst,
  stretchLayout,
  stretchLibrary,
  stretchTrees,
  stretchWind,
  STRETCH_STEPS,
  trailBand,
  TRAIL_CLEAR,
  type Course,
} from "../src/arcade/games/fruit-bat-flight/flight/course";
import { flightStars, validFlight, type FlightInput, type FlightPhase, type FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { endlessStep, flightLevels, flightSeed, type FlightLevel } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { provedFlight } from "../src/arcade/games/fruit-bat-flight/flight/proved";
import {
  caseKey,
  clearX,
  collectsTrails,
  crossingBand,
  ENDLESS_PROOF_TREES,
  ENDLESS_SWITCH_TREES,
  engineOn,
  keepsOpenings,
  levelSwitchTrees,
  stretchCases,
  stretchProblems,
  stretchSwitchTree,
  stretchWorld,
  STRETCH_TRAILS,
  SWITCH_MOMENTS,
  switchedAt,
  switchKey,
  trailsOf,
  TRAIL_SHARE_RANGE,
} from "../src/arcade/games/fruit-bat-flight/flight/prove";
import { BODY_RX, BODY_RY, BOTTOM, EXTRA_TREES, TICKS_PER_SECOND, TOP } from "../src/arcade/games/fruit-bat-flight/flight/tuning";
import type { FlightProofs } from "../scripts/arcade/prove-flight";

const proofs: FlightProofs = JSON.parse(readFileSync(new URL("./fixtures/flight-proofs.json", import.meta.url), "utf8"));
const HELPERS = [false, true] as const;
const pick = (pair: { off: string; on: string }, helper: boolean) => decodeSteps(helper ? pair.on : pair.off);
const inputOf = (step: Step): FlightInput =>
  step.input === "tap" ? { type: "tap" } : step.input === "on" || step.input === "off" ? { type: "helper", value: step.input === "on" } : { type: step.input };
/** The phase each saved input was made in, replaying them as `replay` does. */
function phasesOf(e: Engine, start: FlightState, steps: readonly Step[]): FlightPhase[] {
  const out: FlightPhase[] = [];
  let s = start;
  for (const step of steps) {
    while ((s.phase === "fly" && s.time < step.time) || s.phase === "count") s = e.step(s, { type: "tick" }, 1 / TICKS_PER_SECOND);
    out.push(s.phase);
    s = e.reduce(s, inputOf(step));
  }
  return out;
}
/**
 * Four taps a second at most. A replay knows only the flying clock, which stops in a hover, a pause
 * and its count; so every two taps with nothing but flying between them are checked: from a tap made
 * flying, or the one that left a hover or the start, to the next tap, made flying. (The bot's own
 * test checks the wall clock live, stops included.) Returns how many pairs it checked.
 */
function fourASecond(e: Engine, start: FlightState, steps: readonly Step[]) {
  const phases = phasesOf(e, start, steps);
  let checked = 0;
  for (let a = 0; a + 1 < steps.length; a++) {
    const b = a + 1;
    if (steps[a].input !== "tap" || !["fly", "start", "hover"].includes(phases[a]) || steps[b].input !== "tap" || phases[b] !== "fly") continue;
    expect(steps[b].time - steps[a].time, `taps at ${steps[a].time} and ${steps[b].time}`).toBeGreaterThanOrEqual(TICKS_PER_SECOND / 4);
    checked++;
  }
  return checked;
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

const byNumber = (list: readonly number[]) => [...list].sort((a, b) => a - b);

describe("every level, replayed", () => {
  it.each(flightLevels().map((l) => [l.id, l] as const))("%s: every served seed cleared with no hit and three stars, and every trail whole past the eight extra trees, Helper off and on", (_, level) => {
    expect(level.seeds).toHaveLength(8);
    for (const seed of level.seeds) {
      const saved = proofs.levels[level.id]?.[seed],
        course = courseFor(level, seed);
      expect(saved, `${level.id}:${seed}`).toBeDefined();
      for (const helper of HELPERS) {
        const e = engineOn(course, level),
          clear = pick(saved.clear, helper);
        expect(fourASecond(e.engine, e.create(seed, helper), clear)).toBeGreaterThan(level.target);
        const s = replay(e.engine, e.create(seed, helper), clear, 3, (x) => expect(validFlight(x)).toBe(true));
        expect([s.phase, s.lives.hit, flightStars(s, level)], `${level.id}:${seed} helper ${helper}`).toEqual(["cleared", 0, 3]);
        // The roam: the level does not end it; on past the eight extras, no hit, every trail whole.
        const r = engineOn(course, null),
          roam = pick(saved.roam, helper);
        expect(fourASecond(r.engine, r.create(seed, helper), roam)).toBeGreaterThan(level.target);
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

  it.each(flightLevels().map((l) => [l.id, l] as const))("%s, one seed in full: ten shaky patterns, a hover in every tree and the eight extras, Helper switched at twelve places", (_, level) => {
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
        // Every run, a hit's hover included.
        expect(fourASecond(e.engine, e.create(seed, helper), steps), `pattern ${p}`).toBeGreaterThan(level.target / 2);
        expect(s.phase).toBe("cleared");
        expect(s.lives.hit, `pattern ${p}`).toBe((helper ? proofs.levels[level.id][seed].shaky.on : proofs.levels[level.id][seed].shaky.off)[p]);
      });
      // A hover in each tree's opening, then on to the end with no further hit; the trail after it still whole.
      const hovers = helper ? sample.hovers.on : sample.hovers.off,
        r = engineOn(course, null),
        last = lastOf(course);
      expect(hovers).toHaveLength(total);
      hovers.forEach((text, tree) => {
        expect(fourASecond(r.engine, r.create(seed, helper), decodeSteps(text)), `hover ${tree}`).toBeGreaterThan(0);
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
          // Switched at that tree, at that moment, once.
          expect(switchedAt(e.engine, start, steps, course, tree, moment), switchKey(tree, moment, from)).toBe(true);
          expect([s.phase, s.lives.hit], switchKey(tree, moment, from)).toEqual(["cleared", moment === "hover" ? 1 : 0]);
          expect(keepsOpenings(e.engine, start, steps, course), switchKey(tree, moment, from)).toBe(true);
          expect(fourASecond(e.engine, start, steps), switchKey(tree, moment, from)).toBeGreaterThan(0);
        }
  });

  it("serves only proved seeds", () => {
    for (const level of flightLevels()) for (let n = 0; n < 20; n++) expect(level.seeds).toContain(flightSeed(level, n * 7919));
    for (let n = 0; n < 20; n++) expect(provedFlight().endlessSeeds).toContain(flightSeed("endless", n * 7919));
    expect(() => flightSeed({ ...flightLevels()[0], seeds: [] } as FlightLevel, 1)).toThrow(/no proved seeds/);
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

  it("every level: 3 to 5 small fruit in about half the gaps, never inside a tree (and the roam above flew through every one)", () => {
    for (const level of flightLevels())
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

  it("refuses proved trail text that is cut short or has a height it does not know", () => {
    expect(decodeTrails(".4abcd.3XYZ")).toHaveLength(4);
    for (const bad of ["4abc", ".3ab", "3a!c", "6abcdef", "2ab", "x"]) expect(() => decodeTrails(bad), bad).toThrow(/bad trail text/);
  });

  it("World 1 and Endless: every fruit inside the band the body fits through the next opening, wherever it drifts", () => {
    const check = (course: Course, gaps: number) => {
      for (let g = 0; g < gaps; g++) {
        const [lo, hi] = trailBand(course.tree(g + 1));
        for (const f of course.trail(g) ?? []) {
          expect(f.y, `gap ${g}`).toBeGreaterThanOrEqual(lo - 1e-12);
          expect(f.y, `gap ${g}`).toBeLessThanOrEqual(hi + 1e-12);
        }
      }
    };
    for (const level of flightLevels().filter((l) => l.world === "w1")) for (const seed of level.seeds) check(courseFor(level, seed), level.target + EXTRA_TREES - 1);
    for (const seed of provedFlight().endlessSeeds) check(courseFor("endless", seed), 200);
  });

  it("Worlds 2 to 6: every trail ends inside the band the body fits through the next opening as it is passed", () => {
    let trails = 0;
    for (const level of flightLevels().filter((l) => l.world !== "w1"))
      for (const seed of level.seeds) {
        const course = courseFor(level, seed);
        for (let g = 0; g + 1 < course.total!; g++) {
          const trail = course.trail(g);
          if (!trail) continue;
          trails++;
          const [lo, hi] = crossingBand(course.tree(g + 1)),
            last = trail[trail.length - 1];
          expect(last.y, `${level.id}:${seed} gap ${g}`).toBeGreaterThanOrEqual(lo - 1e-12);
          expect(last.y, `${level.id}:${seed} gap ${g}`).toBeLessThanOrEqual(hi + 1e-12);
        }
      }
    expect(trails).toBeGreaterThan(40 * 8 * 5);
  });

  it("the band as an opening is passed holds the body all the way past the trunk, sampled finer than the band", () => {
    for (const level of flightLevels().filter((l) => l.recipe.drift))
      for (const seed of level.seeds.slice(0, 2)) {
        const course = courseFor(level, seed);
        for (let i = 0; i < course.total!; i++) {
          const t = course.tree(i),
            [lo, hi] = crossingBand(t),
            zone = t.width / 2 + BODY_RX;
          expect(hi - lo).toBeGreaterThan(0);
          for (let k = 0; k <= 1000; k++) {
            const x = t.x - zone + (2 * zone * k) / 1000,
              mid = midAt(t, 0, x),
              open = openAt(t, t.open, 0, x);
            expect(lo - BODY_RY).toBeGreaterThanOrEqual(mid - open / 2 - 1e-12);
            expect(hi + BODY_RY).toBeLessThanOrEqual(mid + open / 2 + 1e-12);
          }
        }
      }
  });

  it("Endless: only inside stretches, at least four in each, never in a join's gap or inside a tree", () => {
    for (const seed of provedFlight().endlessSeeds) {
      const course = courseFor("endless", seed);
      let first = 0;
      for (let block = 0; first < 200; block++) {
        const n = stretchTrees(Math.min(block, STRETCH_STEPS - 1)),
          inside = Array.from({ length: n - 1 }, (_, g) => course.trail(first + g)).filter(Boolean).length;
        expect(inside, `Endless ${seed} stretch at tree ${first + 1}`).toBeGreaterThanOrEqual(STRETCH_TRAILS);
        // The gap from a stretch's last tree to the next one's first is a join's: no trail.
        expect(course.trail(first + n - 1), `Endless ${seed} join after tree ${first + n}`).toBe(null);
        for (let g = first; g < first + n - 1; g++) if (course.trail(g)) fruitClear(course, g);
        first += n;
      }
    }
  });
});

describe("Endless, replayed", () => {
  it("every step has a library of proved stretches whose first and last openings sit within joining reach", () => {
    expect(provedFlight().endless).toHaveLength(STRETCH_STEPS);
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

  it("every stretch: proved in every case, its trails as proved, and an entry, a hover and a switch of each replayed", () => {
    const kinds = new Set<string>();
    for (let step = 0; step < STRETCH_STEPS; step++)
      for (const { seed, trails } of stretchLibrary(step)) {
        const saved = proofs.stretches[`${step}:${seed}`],
          n = stretchTrees(step),
          cases = stretchCases(step);
        expect(saved, `${step}:${seed}`).toBeDefined();
        expect(saved.cases).toBe(cases.length);
        // The trails served are the trails proved, in at least four of the stretch's gaps.
        expect(encodeTrails(trails), `${step}:${seed} trails`).toBe(saved.trails);
        expect(trails).toHaveLength(n - 1);
        expect(trails.filter(Boolean).length).toBeGreaterThanOrEqual(STRETCH_TRAILS);
        expect(saved.runs.length).toBe(stretchSwitchTree(step) === null ? 2 : 3);
        for (const { c, steps: text } of saved.runs) {
          const key = `${step}:${seed} ${caseKey(c)}`;
          expect(cases.map(caseKey), key).toContain(caseKey(c));
          kinds.add(`${c.kind}:${c.entry.how}:${c.entry.height}:${c.entry.helper}`);
          const { course, join } = stretchWorld(step, seed, trails, c.entry),
            e = engineOn(course, null),
            start = e.create(seed, c.entry.helper),
            steps = decodeSteps(text),
            last = lastOf(course),
            { s, whole, see } = replayWatching(e.engine, start, steps, 0),
            end = finish(e.engine, s, (x) => {
              see(x);
              return x.x >= clearX(last);
            });
          const crash = c.kind === "entry" ? (c.entry.how === "hover" ? 0 : null) : c.kind === "hover" || c.moment === "hover" ? join + c.tree : null;
          // Cleared the stretch's last tree, with no hit but the one meant.
          expect([end.lives.hit, end.hit, end.x >= clearX(last)], key).toEqual(crash === null ? [0, null, true] : [1, crash, true]);
          expect(fourASecond(e.engine, start, steps), key).toBeGreaterThan(0);
          // The trails it had to collect, collected whole: all of them flown through, the line after a hover's tree.
          if (collectsTrails(c)) for (const g of trailsOf(c, trails)) expect(whole.has(join + g), `${key} trail ${g}`).toBe(true);
          if (c.kind === "switch") {
            expect(switchedAt(e.engine, start, steps, course, join + c.tree, c.moment), key).toBe(true);
            expect(keepsOpenings(e.engine, start, steps, course), key).toBe(true);
          }
        }
      }
    // Spread over the library: every kind of case, Helper off and on.
    for (const kind of ["entry", "hover", "switch"]) for (const helper of HELPERS) expect([...kinds].some((k) => k.startsWith(`${kind}:`) && k.endsWith(`:${helper}`)), `${kind} ${helper}`).toBe(true);
  });

  it("serves only seeds made of library stretches, each with its own drift and wind wherever it sits, a new stretch at every step", () => {
    expect(provedFlight().endlessSeeds).toHaveLength(proofs.endless.served);
    expect(proofs.endless.served).toBe(200);
    for (const seed of provedFlight().endlessSeeds.slice(0, 30)) {
      const course = courseFor("endless", seed);
      let i = 0;
      for (let block = 0; i < 200; block++) {
        const step = Math.min(block, STRETCH_STEPS - 1),
          n = stretchTrees(step);
        // Trees are counted from 1: the first stretch is trees 1 to 9, and a new one starts at tree 10, 20, ... 60, 70.
        expect(i + 1).toBe(block < STRETCH_STEPS ? stretchFirst(step) : stretchFirst(STRETCH_STEPS - 1) + (block - STRETCH_STEPS + 1) * n);
        expect(endlessStep(i + 1)).toBe(step);
        const x0 = course.tree(i).x,
          shape = (t: { x: number; width: number; mid: number; open: number; drift: unknown; pace?: number }, at: number) => JSON.stringify([+(t.x - at).toFixed(9), t.width, t.mid, t.open, t.drift, t.pace]),
          drawn = Array.from({ length: n }, (_, k) => shape(course.tree(i + k), x0)).join(),
          chosen = stretchLibrary(step).find(({ seed: s }) => stretchLayout(step, s).map((t) => shape(t, 0)).join() === drawn);
        expect(chosen, `Endless ${seed} tree ${i + 1}`).toBeDefined();
        // Where the Islander is in the stretch decides where each opening is and what the wind does, not when.
        for (let k = 0; k < n; k++)
          for (const dx of [-0.4, -0.1, 0, 0.13, 0.3]) expect(midAt(course.tree(i + k), 12345.678 * (k + 1), x0 + stretchLayout(step, chosen!.seed)[k].x + dx)).toBeCloseTo(midAt(stretchLayout(step, chosen!.seed)[k], 0, stretchLayout(step, chosen!.seed)[k].x + dx), 12);
        for (const w of stretchWind(step, chosen!.seed)) for (const u of [0.01, 0.5, 0.99]) expect(course.wind!(x0 + w.from + u * (w.to - w.from))).toEqual({ ...w, from: x0 + w.from, to: x0 + w.to });
        i += n;
      }
    }
  });

  it(`every served seed flies past tree ${ENDLESS_PROOF_TREES} with no hit, Helper off and on, collecting the trails it was proved with (the first 12 replayed)`, () => {
    // Seeds are object keys: JavaScript lists them by number, not as saved.
    const seeds = Object.keys(proofs.endless.seeds).map(Number);
    expect(seeds).toHaveLength(12);
    expect(byNumber(seeds)).toEqual(byNumber(provedFlight().endlessSeeds.slice(0, 12)));
    expect(proofs.endless.trees).toBe(ENDLESS_PROOF_TREES);
    expect(ENDLESS_PROOF_TREES).toBeGreaterThanOrEqual(200);
    for (const seed of seeds) {
      for (const helper of HELPERS) {
        const e = engineOn(courseFor("endless", seed), null),
          start = e.create(seed, helper),
          saved = proofs.endless.seeds[seed],
          steps = pick(saved, helper);
        expect(fourASecond(e.engine, start, steps)).toBeGreaterThan(ENDLESS_PROOF_TREES);
        const s = finish(e.engine, replay(e.engine, start, steps, 0), (x) => x.passed >= ENDLESS_PROOF_TREES);
        expect([s.lives.hit, s.passed >= ENDLESS_PROOF_TREES], `Endless ${seed} helper ${helper}`).toEqual([0, true]);
        // Trails moved, dropped or added change what the saved flight collects.
        expect(s.trails, `Endless ${seed} trails`).toBe(helper ? saved.trails.on : saved.trails.off);
        expect(s.trails).toBeGreaterThan(40);
      }
    }
  });

  it("Helper switched at tree 1 and trees 20, 40 and 60, where it was meant: no hit but a hover's, and the openings already placed keep their size", () => {
    const seeds = Object.keys(proofs.endless.switches).map(Number);
    expect(byNumber(seeds)).toEqual(byNumber(provedFlight().endlessSeeds.slice(0, 2)));
    // The script proves these for every served seed.
    expect(proofs.endless.switchesEach).toBe(ENDLESS_SWITCH_TREES.length * SWITCH_MOMENTS.length * HELPERS.length);
    expect(ENDLESS_SWITCH_TREES.map((t) => t + 1)).toEqual([1, 20, 40, 60]);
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
            expect(switchedAt(e.engine, start, steps, course, tree, moment), `${seed} ${key}`).toBe(true);
            expect([s.lives.hit, s.passed >= tree + 13], `${seed} ${key}`).toEqual([moment === "hover" ? 1 : 0, true]);
            expect(keepsOpenings(e.engine, start, steps, course), `${seed} ${key}`).toBe(true);
            expect(fourASecond(e.engine, start, steps), `${seed} ${key}`).toBeGreaterThan(0);
          }
    }
  });

  it("cannot be served at a step with no proved stretches", () => {
    const saved = provedFlight().endless,
      table = provedFlight() as { endless: readonly (readonly string[])[] };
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

  it("paused and resumed at any moment, then given the same taps, it ends exactly as if never paused (World 1, Dawn Canopy and Endless)", () => {
    const level = flightLevels()[7],
      seed = proofs.samples[level.id].seed,
      // Dawn Canopy's last level: drift, breathing, gusts laid by place and the tailwind on the clock.
      dawn = flightLevels()[47],
      dawnSeed = proofs.samples[dawn.id].seed,
      endless = Number(Object.keys(proofs.endless.seeds)[0]),
      flights = [
        { e: engineOn(courseFor(level, seed), level), seed, helper: false, steps: pick(proofs.levels[level.id][seed].clear, false), stride: 23 },
        { e: engineOn(courseFor(dawn, dawnSeed), dawn), seed: dawnSeed, helper: true, steps: pick(proofs.levels[dawn.id][dawnSeed].clear, true), stride: 97 },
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
