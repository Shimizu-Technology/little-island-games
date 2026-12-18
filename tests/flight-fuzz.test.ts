/**
 * Long seeded flights by a child who does anything at any moment: `validFlight` holds after every
 * action and every tick, and one random change that makes an impossible state is refused. With the
 * exact flights that once broke it (spec-fruit-bat: "validation of every state a real flight can reach").
 */
import { describe, expect, it } from "vitest";
import { courseFor, rng } from "../src/arcade/games/fruit-bat-flight/flight/course";
import { createFlight, touchesTree, validFlight, type FlightInput, type FlightState } from "../src/arcade/games/fruit-bat-flight/flight/engine";
import { flightLevel } from "../src/arcade/games/fruit-bat-flight/flight/levels";
import { BODY_RX, BOTTOM, LIFT, TOP } from "../src/arcade/games/fruit-bat-flight/flight/tuning";
import { drive, holdAt, onCourse, real, row, run, tap, through, tick, W11, wantsTap } from "./helpers/flight";
import { damages } from "./helpers/flight-corrupt";

const TICK = 1 / 240;
const never = () => false;
const ended = (s: FlightState) => ["cleared", "over", "stopped"].includes(s.phase);
const refuses = (s: FlightState, patch: Partial<FlightState>) => {
  expect(validFlight(s)).toBe(true);
  expect(validFlight({ ...s, ...patch })).toBe(false);
};

describe("real flights the validator used to refuse", () => {
  it("a tap while resting on the soft cloud lifts, leaves the cloud, and is valid", () => {
    let s = real.reduce(createFlight(W11, 1), tap);
    while (s.edge !== "cloud") s = real.step(s.vy <= 0.3 ? real.reduce(s, tap) : s, tick, TICK);
    expect([s.y, validFlight(s)]).toEqual([TOP, true]);
    s = real.reduce(s, tap);
    expect([s.vy, s.edge]).toEqual([LIFT, null]);
    expect(validFlight(s)).toBe(true);
    expect(validFlight(real.reduce(s, { type: "pause" }))).toBe(true);
    // The leaves are the same.
    s = run(real, s, (x) => x.y === BOTTOM, 3);
    expect([s.y, s.edge]).toEqual([BOTTOM, "leaves"]);
    s = real.reduce(s, tap);
    expect([s.vy, s.edge, validFlight(s)]).toEqual([LIFT, null, true]);
  });

  // Found by search on Endless made of proved stretches: hover in the tree before, then a tap this many ticks after leaving it.
  for (const [tree, taps] of [
    [60, [52]],
    [61, [114]],
  ] as const)
    it(`protection lasts until clear of a brushed tree's whole width, even floating free inside its opening (Endless seed 1, tree ${tree})`, () => {
      const trunk = courseFor("endless", 1).tree(tree),
        hover = drive(real, createFlight("endless", 1), through(real, new Set([tree - 1])), (s) => s.phase === "hover").s;
      expect(hover.hit).toBe(tree - 1);
      const { states } = drive(real, hover, (s) => (taps as readonly number[]).includes(s.time - hover.time), (s) => s.x > trunk.x + 0.15);
      const brushed = states.filter((s) => s.trees[tree - s.first].mark === "brushed"),
        inside = brushed.filter((s) => s.x < trunk.x + trunk.width / 2 + BODY_RX),
        touching = inside.map((s) => touchesTree(s.x, s.y, trunk, s.trees[tree - s.first].open, s.time / 240));
      // It touched, floated free, and touched again after the 1.2 s had run out.
      const free = touching.indexOf(false),
        again = touching.indexOf(true, free);
      expect([touching[0], free > 0, again > free]).toEqual([true, true, true]);
      expect(inside[again].time - hover.time).toBeGreaterThan(288);
      for (const s of inside) expect(s.protect).toBeGreaterThan(0);
      // Clear of the trunk, it ends at once.
      expect(brushed[inside.length].protect).toBe(0);
      expect(states.at(-1)!.lives.hit).toBe(1);
      for (const s of states) expect(validFlight(s)).toBe(true);
    });

  it("a hit on the back half of a tree goes back to its centre to hover, with the same trees held (Endless seed 1, tree 21)", () => {
    const trunk = courseFor("endless", 1).tree(21),
      near = drive(real, createFlight("endless", 1), through(real), (s) => s.x > trunk.x - 0.2).s;
    const { states } = drive(real, near, (s) => [109, 171].includes(s.time - near.time), (s) => s.phase === "hover");
    const before = states.at(-2)!,
      s = states.at(-1)!;
    expect(before.x).toBeGreaterThan(trunk.x);
    expect([s.phase, s.hit, s.x]).toEqual(["hover", 21, trunk.x]);
    expect([s.first, s.trees.length]).toEqual([before.first, before.trees.length]);
    for (const x of states) expect(validFlight(x)).toBe(true);
    // And on from there.
    for (const x of drive(real, s, through(real), (y) => y.passed > s.passed + 3).states) expect(validFlight(x)).toBe(true);
  });

  it("fruit taken before a hit on the back half stays taken: a trail fruit at 0.94 past tree 0, and the golden one", () => {
    // Holding low, the glider lifts into the back half of tree 0's upper trunk after taking its golden fruit.
    const trees = row([0.5, 0.5, 0.5]),
      lifts = (e: ReturnType<typeof onCourse>) => drive(e.engine, e.create(1), (s) => (s.x < 0.875 ? holdAt(0.5)(s) : s.vy < LIFT - 0.1), (s) => s.phase === "hover").states,
      plain = lifts(onCourse(trees, 2)).at(-2)!;
    expect(plain.x).toBeGreaterThan(0.89);
    const e = onCourse(trees, 2, [[0.94, 1.0, 1.06].map((x) => ({ x, y: plain.y }))]),
      states = lifts(e),
      s = states.at(-1)!;
    expect([s.phase, s.hit, s.x]).toEqual(["hover", 0, 0.85]);
    expect(s.trees[0]).toMatchObject({ mark: "hit", golden: "taken", trail: { got: 1, state: "open" } });
    expect(e.view(s).fruit.filter((f) => f.x < 1.1).map((f) => [f.kind, f.taken, f.fading])).toEqual([
      ["golden", true, false],
      ["trail", true, false],
      ["trail", false, false],
      ["trail", false, false],
    ]);
    for (const x of states) expect(e.validate(x)).toBe(true);
    // The tree still adds nothing, and nothing is taken twice.
    const on = drive(e.engine, s, through(e.engine), never);
    for (const x of on.states) expect(e.validate(x)).toBe(true);
    expect(on.s).toMatchObject({ phase: "cleared", passed: 2 });
    expect(on.s.golden).toBeLessThanOrEqual(2);
    expect(on.states.filter((x, k) => k > 0 && x.trees[0].golden !== on.states[k - 1].trees[0].golden && x.first === 0)).toEqual([]);
  });
});

describe("a line of small fruit with the first one missed", () => {
  // Sinking to the leaves between tree 0 and tree 1, then into tree 1.
  const trees = row([0.5, 0.5, 0.5, 0.5]),
    wants = (s: FlightState) => s.x < 1.0 && holdAt(0.47)(s),
    path = drive(onCourse(trees, 3).engine, onCourse(trees, 3).create(1), wants, (s) => s.phase === "hover").states,
    on = (x: number) => ({ x, y: path.find((s) => s.x >= x)!.y }),
    missed = { x: 0.98, y: 0.9 };

  it("still collects each fruit the child touches, each with its sound, but gives no point", () => {
    const e = onCourse(trees, 3, [[missed, on(1.04), on(1.1)]]);
    const { states } = drive(e.engine, e.create(1), wants, (s) => s.x > 1.17);
    const s = states.at(-1)!;
    expect(s.trees[0].trail).toEqual({ got: 0b110, state: "open" });
    expect(states.filter((x, k) => k > 0 && x.cue === "trail" && x.event > states[k - 1].event).length).toBe(2);
    expect(e.view(s).fruit.filter((f) => f.kind === "trail").map((f) => [f.taken, f.fading])).toEqual([[false, false], [true, false], [true, false]]);
    expect([s.trails, s.score]).toEqual([0, s.passed]);
    for (const x of states) expect(e.validate(x)).toBe(true);
  });

  it("fades what is left of it on a hit", () => {
    const e = onCourse(trees, 3, [[missed, on(1.04), { x: 1.14, y: 0.9 }]]);
    const { s, states } = drive(e.engine, e.create(1), wants, (x) => x.phase === "hover");
    expect(s.trees[0].trail).toEqual({ got: 0b010, state: "faded" });
    expect(e.view(s).fruit.filter((f) => f.kind === "trail").map((f) => [f.taken, f.fading])).toEqual([[false, true], [true, false], [false, true]]);
    for (const x of states) expect(e.validate(x)).toBe(true);
  });
});

describe("protection is zero in every ended flight", () => {
  const protectedIn = (level: typeof W11 | "endless", helper: boolean, hits: number) =>
    drive(real, createFlight(level, 3, helper), through(real, new Set([1, 3, 5].slice(0, hits))), (s) => s.lives.hit === hits && s.phase === "fly" && s.protect < 250).s;

  it("cleared, Finish and Helper switched off", () => {
    const finished = real.reduce(protectedIn("endless", false, 1), { type: "finish" });
    expect(finished).toMatchObject({ phase: "stopped", protect: 0 });
    const helper = real.reduce(protectedIn(W11, true, 3), { type: "helper", value: false });
    expect(helper).toMatchObject({ phase: "over", end: "helper", protect: 0 });
    // The last tree passed 1.2 s after a hit on the one before, with the tap that leaves the hover still protecting.
    const e = onCourse(row([0.5, 0.5], { spacing: 0.2 }), 1);
    const cleared = drive(e.engine, drive(e.engine, e.create(1), never, (s) => s.phase === "hover").s, through(e.engine), never);
    const last = cleared.states.at(-2)!;
    expect(last.protect).toBeGreaterThan(1);
    expect(cleared.s).toMatchObject({ phase: "cleared", protect: 0 });
    for (const s of [finished, helper]) {
      expect(validFlight(s)).toBe(true);
      refuses(s, { protect: 1 });
    }
  });
});

describe("rounding at a trunk's edges", () => {
  it("never calls a touch before the body has reached the trunk, or once it is clear of it", () => {
    const random = rng(7);
    for (let n = 0; n < 20_000; n++) {
      const tree = { ...courseFor(W11, 1).tree(0), x: 1 + random() * 60, width: 0.06 + random() * 0.03 };
      // A height inside the lower trunk, so only the distance across decides.
      expect(touchesTree(tree.x - tree.width / 2 - BODY_RX, 0.02, tree, 0.3, 0)).toBe(false);
      expect(touchesTree(tree.x + tree.width / 2 + BODY_RX, 0.02, tree, 0.3, 0)).toBe(false);
      expect(touchesTree(tree.x, 0.02, tree, 0.3, 0)).toBe(true);
    }
  });
});

describe("damaged states that used to pass", () => {
  const start = createFlight(W11, 2),
    flying = drive(real, start, through(real, new Set([1])), (s) => s.passed >= 4 && s.protect === 0).s,
    hover = drive(real, start, through(real, new Set([1])), (s) => s.phase === "hover").s,
    cleared = drive(real, start, through(real), never).s,
    over = drive(real, start, never, never).s,
    paused = real.reduce(flying, { type: "pause" });
  const states = { start, flying, hover, paused, cleared, over };

  it("impossible trail counts and scores, at any phase", () => {
    expect([cleared.phase, over.phase]).toEqual(["cleared", "over"]);
    for (const s of Object.values(states)) for (const n of [1, 5, 1000]) if (n > s.first) refuses(s, { trails: s.trails + n, score: s.score + n });
  });

  it("a gust or calm wind where the level can't have one", () => {
    for (const s of Object.values(states)) for (const mode of ["calm", "coming", "blowing"] as const) refuses(s, { wind: { dir: 1, mode, left: 10 } });
    // Endless before tree 40.
    const early = drive(real, createFlight("endless", 2), through(real), (s) => s.passed === 12).s;
    for (const mode of ["calm", "coming", "blowing"] as const) refuses(early, { wind: { dir: -1, mode, left: 10 } });
  });

  it("a brushed tree with no hit", () => {
    const s = drive(real, createFlight(W11, 2), through(real), (x) => x.passed === 3).s;
    expect(s.lives.hit).toBe(0);
    s.trees.forEach((_, k) => refuses(s, { trees: s.trees.map((p, j) => (j === k ? { ...p, mark: "brushed", golden: "fading" } : p)) }));
    // And with the counts made to agree.
    const last = s.trees[2];
    refuses(s, { passed: 2, golden: s.golden - (last.golden === "taken" ? 1 : 0), score: s.score - 1, trees: s.trees.map((p, j) => (j === 2 ? { ...p, mark: "brushed", golden: "fading" } : p)) });
  });

  it("a fast fall while still resting on the cloud", () => {
    // The rise that only just reaches the cloud, so the last lift is longest ago.
    let late = createFlight(W11, 1);
    for (let at = 0; at <= 0.4; at += 0.01) {
      let s = real.reduce(createFlight(W11, 1), tap);
      while (s.edge !== "cloud" && !ended(s) && s.time < 480) s = real.step(s.vy <= at ? real.reduce(s, tap) : s, tick, TICK);
      if (s.edge === "cloud" && s.sinceLift > late.sinceLift) late = s;
    }
    expect([late.edge, late.sinceLift > 40]).toEqual(["cloud", true]);
    for (const vy of [-0.25, -0.05]) refuses(late, { vy });
  });

  it("a sound heard before what it is for", () => {
    const early = drive(real, start, through(real), (s) => s.time > 60).s;
    expect([early.lives.hit, early.passed, early.trails]).toEqual([0, 0, 0]);
    for (const cue of ["brush", "pass", "line"] as const) refuses(early, { cue });
  });

  it("protection left over after the flight has ended", () => {
    const hitThenCleared = drive(real, start, through(real, new Set([1])), never).s;
    expect([hitThenCleared.phase, hitThenCleared.lives.hit]).toEqual(["cleared", 1]);
    for (const s of [hitThenCleared, over]) for (const protect of [1, 100, 288]) refuses(s, { protect });
  });
});

describe("long random flights", () => {
  /** What the flights have to have been through for this to mean anything. */
  type Seen = Record<"cloudTap" | "leavesTap" | "backHalfHit" | "heldFree" | "missedThenTaken" | "fadedWithMiss" | "protectedPause" | "countPause" | "wind" | "helperOver", number>;
  const LEVELS = [W11, flightLevel("w1-8")!, "endless"] as const;
  const PER_LEVEL = 104;

  function fly(level: (typeof LEVELS)[number], seed: number, seen: Seen, phases: Set<string>) {
    const r = rng(seed * 7919 + 13),
      pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
    let s = createFlight(level, 1 + Math.floor(r() * 40), r() < 0.5),
      steps = 0,
      damaged = 0;
    const check = (what: string) => {
      phases.add(s.phase);
      if (!validFlight(s)) throw new Error(`flight ${seed}: refused after ${what}, step ${steps}: ${JSON.stringify(s)}`);
    };
    const act = (input: FlightInput) => {
      const was = s;
      s = real.reduce(s, input);
      if (s === was) return;
      if (input.type === "tap" && was.edge === "cloud") seen.cloudTap++;
      if (input.type === "tap" && was.edge === "leaves") seen.leavesTap++;
      if (input.type === "pause" && was.protect > 0) seen.protectedPause++;
      if (input.type === "pause" && was.phase === "count") seen.countPause++;
      if (s.end === "helper") seen.helperOver++;
      check(input.type);
    };
    check("create");
    // Moods change every second or so: careful, wild, tapping hard, or letting go.
    let mood = "careful";
    const careful = r() * 0.9 + 0.1,
      // A quarter of the Endless flights stay careful until the trees are closest together, near tree 60.
      deep = level === "endless" && seed % 4 === 0,
      limit = deep ? 30000 : 12000;
    for (; steps < limit && !ended(s); steps++) {
      if (steps % 200 === 0) mood = (deep && s.passed < 54) || r() < careful ? "careful" : pick(["wild", "hard", "let go"]);
      const roll = r();
      if (s.phase === "fly") {
        const v = mood === "careful" && s.vy <= 0.05 ? real.view(s) : null;
        if (v ? wantsTap(v) : mood === "wild" ? roll < 0.012 : mood === "hard" && roll < 0.06) act(tap);
      } else if (s.phase !== "paused" && roll < 0.05) act(tap);
      const other = r();
      if (other < 0.0012) act({ type: "pause" });
      else if (s.phase === "paused" && other < 0.06) act({ type: "resume" });
      else if (other > 0.9993) act({ type: "helper", value: r() < 0.5 });
      else if (other > 0.99925 && steps > 5000 && !deep) act({ type: "finish" });
      const was = s;
      // Nearly always one tick, now and then an awkward part of one or a few at once.
      s = real.step(s, tick, r() < 0.97 ? TICK : r() * 0.02);
      if (s !== was) check("tick");
      if (s.phase === "hover" && was.phase === "fly" && was.x > s.x) seen.backHalfHit++;
      if (s.wind) seen.wind++;
      if (s.protect === 1 && was.protect === 1) {
        const tree = courseFor(level, s.seed).tree(s.hit! + 1);
        if (!touchesTree(s.x, s.y, tree, s.trees[s.hit! + 1 - s.first].open, s.time / 240)) seen.heldFree++;
      }
      for (const p of s.trees) {
        if (p.trail && p.trail.got > 0 && !(p.trail.got & 1)) seen[p.trail.state === "faded" ? "fadedWithMiss" : "missedThenTaken"]++;
      }
      // One random change now and then.
      if (r() < 0.004 || ended(s)) {
        const d = pick(damages(s));
        damaged++;
        if (validFlight(d.state)) throw new Error(`flight ${seed}: took ${d.path} -> ${JSON.stringify(d.to)} at step ${steps}: ${JSON.stringify(s)}`);
      }
    }
    return { s, steps, damaged };
  }

  it(`holds after every action and every tick of ${PER_LEVEL * 3} flights, and refuses one random impossible change`, () => {
    const seen: Seen = { cloudTap: 0, leavesTap: 0, backHalfHit: 0, heldFree: 0, missedThenTaken: 0, fadedWithMiss: 0, protectedPause: 0, countPause: 0, wind: 0, helperOver: 0 },
      phases = new Set<string>();
    let steps = 0,
      damaged = 0,
      flights = 0;
    for (const [k, level] of LEVELS.entries())
      for (let seed = 1; seed <= PER_LEVEL; seed++) {
        const f = fly(level, k * 1000 + seed, seen, phases);
        flights++;
        steps += f.steps;
        damaged += f.damaged;
      }
    expect(flights).toBeGreaterThanOrEqual(300);
    expect(steps).toBeGreaterThan(500000);
    expect(damaged).toBeGreaterThan(2000);
    expect([...phases].sort()).toEqual(["cleared", "count", "fly", "hover", "landing", "over", "paused", "ready", "start", "stopped"]);
    expect(Object.entries(seen).filter(([, n]) => n === 0)).toEqual([]);
  }, 600000);

  it("refuses every impossible one-field change, at moments through whole flights", () => {
    let tried = 0;
    for (const level of LEVELS)
      for (const helper of [false, true]) {
        const { states } = drive(real, createFlight(level, 5, helper), through(real, new Set([2, 4, 42])), (s) => s.time > 240 * 75);
        const picked = states.filter((s, k) => k % 331 === 0 || (k > 0 && s.phase !== states[k - 1].phase));
        for (const at of picked)
          for (const s of [at, real.reduce(at, { type: "pause" })])
            for (const d of damages(s)) {
              tried++;
              if (validFlight(d.state)) throw new Error(`took ${d.path} -> ${JSON.stringify(d.to)}: ${JSON.stringify(s)}`);
            }
      }
    expect(tried).toBeGreaterThan(20000);
  }, 600000);
});
