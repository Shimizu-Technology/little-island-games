import { describe, expect, it } from "vitest";
import { advance } from "../src/arcade/games/crab-crossing/crossing/bot";
import { createCrossing, crossingEngine, crossingWorld, planHop, tau, validCrossing, type CrossingState } from "../src/arcade/games/crab-crossing/crossing/engine";
import type { Direction } from "../src/arcade/games/grid/rules";
import { hitAt } from "../src/arcade/games/crab-crossing/crossing/world";
import { rng } from "../src/arcade/games/crab-crossing/crossing/generator";
import { crossingLevel, crossingLevels } from "../src/arcade/games/crab-crossing/crossing/levels";
import { HOP_TICKS } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { inputsOf, proofs } from "./helpers/crossing";
import { singleChanges, type Change } from "./helpers/crossing-corrupt";

const engine = { step: crossingEngine.step!, reduce: crossingEngine.reduce };
const clone = (s: CrossingState): CrossingState => JSON.parse(JSON.stringify(s));
/** A reachable square with no shell on it, as a taken-shell key. */
function noShell(s: CrossingState) {
  const w = crossingWorld(s);
  for (let r = s.furthest; r >= 0; r--) for (let c = 0; c < 9; c++) if (!w.row(r).shells.includes(c)) return r * 9 + c;
  return -1;
}

describe("validation", () => {
  it("accepts every state real play reaches on every served seed, including hits, Helper switches, game over and Finish", () => {
    let states = 0,
      hits = 0,
      overs = 0,
      stopped = 0,
      switchedOut = 0;
    const rounds = [...crossingLevels.flatMap((l) => l.seeds.map((seed) => ({ level: l, seed }))), ...[3, 11, 29, 77, 1234, 99991].map((seed) => ({ level: "endless" as const, seed }))];
    for (const { level, seed } of rounds)
      for (const fuzz of [1, 2, 3]) {
        const r = rng(seed * 31 + fuzz);
        let s = createCrossing(level, seed, r.next() < 0.5);
        for (let i = 0; i < 3000 && (s.phase === "play" || s.phase === "ending"); i++) {
          const roll = r.next();
          if (roll < 0.25) s = crossingEngine.reduce(s, { type: "hop", direction: r.pick(["up", "up", "up", "left", "right", "down"] as const) });
          else if (roll < 0.265) s = crossingEngine.reduce(s, { type: "helper", value: !s.helper });
          else if (roll < 0.266) s = crossingEngine.reduce(s, { type: "finish" });
          s = crossingEngine.step!(s, { type: "tick" }, r.next() * 0.05);
          expect(validCrossing(s), `${typeof level === "string" ? level : level.id}:${seed} step ${i}`).toBe(true);
          expect(validCrossing(JSON.parse(JSON.stringify(s)))).toBe(true);
          states++;
        }
        hits += s.lives.hit;
        overs += Number(s.phase === "over");
        stopped += Number(s.phase === "stopped");
        switchedOut += Number(s.phase === "over" && s.lives.hit >= 3 && s.ending === 0 && s.impact!.tick + 240 !== s.tick);
      }
    expect(states).toBeGreaterThan(50000);
    expect(hits).toBeGreaterThan(200);
    expect(overs).toBeGreaterThan(20);
    expect(stopped).toBeGreaterThan(0);
    expect(switchedOut).toBeGreaterThan(0);
  });

  // States from a real round: standing, riding a log, mid-hop, with shells taken.
  const level = crossingLevel("w1-3")!,
    seed = level.seeds[0],
    inputs = inputsOf(proofs.levels["w1-3"][seed].off);
  const samples = (() => {
    let s = createCrossing(level, seed);
    const out: Record<string, CrossingState> = {};
    for (const [tick, dir] of inputs) {
      s = advance(engine, s, tick - s.tick);
      if (s.ride && !out.riding) out.riding = s;
      if (!s.ride && !s.hop && s.taken.length && !out.standing) out.standing = s;
      s = crossingEngine.reduce(s, { type: "hop", direction: dir });
      const mid = advance(engine, s, 20);
      if (mid.hop && mid.queue.length === 0 && mid.taken.length && !out.hopping) out.hopping = crossingEngine.reduce(mid, { type: "hop", direction: "up" });
    }
    return out;
  })();

  it("has real samples to damage", () => {
    expect(Object.keys(samples).sort()).toEqual(["hopping", "riding", "standing"]);
    for (const s of Object.values(samples)) expect(validCrossing(s)).toBe(true);
    expect(samples.hopping.queue).toEqual(["up"]);
  });

  const damage: [string, (s: CrossingState) => unknown][] = [
    ["not an object", () => "state"],
    ["an extra key", (s) => ({ ...s, cheat: 1 })],
    ["a missing key", (s) => { const { cue: _cue, ...rest } = s; return rest; }],
    ["another version", (s) => ({ ...s, version: 2 })],
    ["an unknown level", (s) => ({ ...s, level: "w9-1" })],
    ["a level this engine does not serve", (s) => ({ ...s, level: "learn-1" })],
    ["an unproved seed", (s) => ({ ...s, seed: s.seed + 1 })],
    ["Helper on but not helped", (s) => ({ ...s, helper: true, helped: false, lives: { ...s.lives, maxHearts: 5 } })],
    ["lane travel faster than time", (s) => ({ ...s, travel: s.travel + 5 })],
    ["slowed lanes in an unhelped round", (s) => ({ ...s, travel: s.travel - 1 })],
    ["carry of a whole tick", (s) => ({ ...s, carry: 1 / 240 })],
    ["a negative tick", (s) => ({ ...s, tick: -1 })],
    ["a fractional tick", (s) => ({ ...s, tick: s.tick + 0.5 })],
    ["NaN column", (s) => ({ ...s, x: NaN })],
    ["a column off the field", (s) => ({ ...s, x: 9 })],
    ["a row past the furthest", (s) => ({ ...s, row: s.furthest + 2 })],
    ["a row below the hop-back limit", (s) => ({ ...s, row: s.furthest - 9 })],
    ["a last rest strip that is not rest", (s) => ({ ...s, lastRest: [...Array(s.furthest + 1).keys()].reverse().find((r) => crossingWorld(s).row(r).kind !== "rest") ?? -1 })],
    ["a last rest strip ahead of the furthest row", (s) => ({ ...s, lastRest: s.furthest + 1 })],
    ["extra hearts", (s) => ({ ...s, lives: { ...s.lives, hearts: 4 } })],
    ["five hearts without Helper", (s) => ({ ...s, lives: { ...s.lives, maxHearts: 5, hearts: 5 } })],
    ["protection longer than 1.2 s", (s) => ({ ...s, lives: { ...s.lives, invulnerable: 1.3 } })],
    ["protection between ticks", (s) => ({ ...s, lives: { ...s.lives, invulnerable: 0.001 } })],
    ["three queued hops", (s) => ({ ...s, queue: ["up", "up", "up"] })],
    ["a queued hop with no hop under way", (s) => ({ ...s, hop: null, queue: ["up"] })],
    ["a made-up direction", (s) => ({ ...s, facing: "sideways" })],
    ["a stretch of 10", (s) => ({ ...s, stretch: 10 })],
    ["more clean stretches than rows", (s) => ({ ...s, clean: s.furthest })],
    ["more taken shells than counted", (s) => ({ ...s, shells: s.taken.length - 1 })],
    ["a taken shell where there is none", (s) => ({ ...s, taken: [...s.taken, noShell(s)].sort((a, b) => a - b), shells: s.shells + 1 })],
    ["the same shell taken twice", (s) => ({ ...s, taken: [...s.taken, s.taken[0] ?? noShell(s)].sort((a, b) => a - b), shells: s.shells + 2 })],
    ["cleared before the distance", (s) => ({ ...s, phase: "cleared" })],
    ["stopped on a level", (s) => ({ ...s, phase: "stopped" })],
    ["over with hearts left", (s) => ({ ...s, phase: "over" })],
    ["ending with no time to run", (s) => ({ ...s, phase: "ending", lives: { ...s.lives, hearts: 0 } })],
    ["no hearts but still playing", (s) => ({ ...s, lives: { ...s.lives, hearts: 0 } })],
    ["a hit with no impact", (s) => ({ ...s, lives: { ...s.lives, hit: 1, hearts: 2 }, impact: null })],
    ["an impact from the future", (s) => ({ ...s, lives: { ...s.lives, hit: 1, hearts: 2 }, impact: { kind: "car", row: 1, x: 4, tick: s.tick + 1 } })],
    ["an unknown cue", (s) => ({ ...s, cue: "boom" })],
    ["more shells than the rows reached can hold", (s) => ({ ...s, shells: s.shells + 200 })],
    ["rows reached with no time passed", (s) => ({ ...s, tick: s.furthest * HOP_TICKS - 1, travel: (s.furthest * HOP_TICKS - 1) * 5, hop: null, queue: [] })],
    ["a finished round with time left over", (s) => ({ ...s, phase: "stopped", level: "endless", cue: "finish", carry: 0.001 })],
    ["over with no hits", (s) => ({ ...s, phase: "over", cue: "over", lives: { ...s.lives, hearts: 0 } })],
    ["an impact with no hit", (s) => ({ ...s, impact: { kind: "car", row: 1, x: 4, tick: s.tick } })],
    ["hearts given back after a hit", (s) => ({ ...s, lives: { ...s.lives, hit: s.lives.hit + 1 }, impact: { kind: "car", row: s.lastRest, x: s.x, tick: 100 } })],
  ];
  const standingOnly: [string, (s: CrossingState) => unknown][] = [
    ["standing on a rest row that is not the last rest strip", (s) => ({ ...s, lastRest: [...Array(s.furthest + 1).keys()].reverse().find((r) => r !== s.row && crossingWorld(s).row(r).kind === "rest" && r >= s.furthest - 8) ?? -1 })],
    ["a column between squares on land", (s) => ({ ...s, x: s.x + 0.5 })],
    ["a ride on land", (s) => ({ ...s, ride: { item: 0, offset: 0 } })],
    ["standing on a boulder, or past the row's end", (s) => ({ ...s, x: crossingWorld(s).row(s.row).blockers[0]?.col ?? 9 })],
  ];
  const ridingOnly: [string, (s: CrossingState) => unknown][] = [
    ["a rider off their ride", (s) => ({ ...s, x: s.x + 0.25 })],
    ["a ride square between squares", (s) => ({ ...s, ride: { ...s.ride!, offset: s.ride!.offset + 0.25 }, x: s.x + 0.25 })],
    ["a ride that does not exist", (s) => ({ ...s, ride: { ...s.ride!, item: 99 } })],
    ["water with no ride", (s) => ({ ...s, ride: null })],
  ];
  const hoppingOnly: [string, (s: CrossingState) => unknown][] = [
    ["an up or down hop that changes column", (s) => ({ ...s, hop: { ...s.hop!, toX: s.hop!.toX + 1 }, x: s.x + (s.hop!.t / HOP_TICKS) })],
    ["a hop from land at a fractional column", (s) => ({ ...s, hop: { ...s.hop!, fromX: s.hop!.fromX + 0.25 }, x: s.x + 0.25 * (1 - s.hop!.t / HOP_TICKS) })],
    ["a hop facing another way", (s) => ({ ...s, facing: "down" })],
    ["a hop past its end", (s) => ({ ...s, hop: { ...s.hop!, t: 36 } })],
    ["a hop two rows long", (s) => ({ ...s, hop: { ...s.hop!, toRow: s.hop!.toRow + 1 } })],
    ["a hop the Islander is not on", (s) => ({ ...s, x: s.x + 0.3 })],
    ["a hop with a ride", (s) => ({ ...s, ride: { item: 0, offset: 0 } })],
    ["a hop started in the future", (s) => ({ ...s, hop: { ...s.hop!, travel0: s.travel + 5 } })],
  ];

  for (const [name, hurt] of damage)
    it(`refuses ${name}`, () => {
      for (const s of Object.values(samples)) expect(validCrossing(hurt(clone(s))), `${name} from ${s.ride ? "riding" : s.hop ? "hopping" : "standing"}`).toBe(false);
    });
  for (const [name, hurt] of standingOnly) it(`refuses ${name}`, () => expect(validCrossing(hurt(clone(samples.standing)))).toBe(false));
  for (const [name, hurt] of ridingOnly) it(`refuses ${name}`, () => expect(validCrossing(hurt(clone(samples.riding)))).toBe(false));
  for (const [name, hurt] of hoppingOnly) it(`refuses ${name}`, () => expect(validCrossing(hurt(clone(samples.hopping)))).toBe(false));

  it("accepts a real carry rounded slightly below -TICK_SLACK / 240", () => {
    const dt = 60 / 240 - 1e-7 / 240;
    const s = crossingEngine.step!(createCrossing(level, seed, false), { type: "tick" }, dt);
    expect(s.tick).toBe(60);
    expect(s.carry).toBeLessThan(-1e-7 / 240);
    expect(validCrossing(s)).toBe(true);
  });

  it("refuses more hits than the hearts allow, and a hop older than the run when helped", () => {
    // Build a real game-over state without Helper (3 hits), then inflate hit to 4.
    const r = rng(101);
    let overOff = createCrossing(level, seed, false);
    for (let i = 0; i < 4000 && overOff.phase !== "over"; i++) {
      if (r.next() < 0.35) overOff = crossingEngine.reduce(overOff, { type: "hop", direction: "up" });
      overOff = crossingEngine.step!(overOff, { type: "tick" }, 0.05);
    }
    expect(overOff.phase).toBe("over");
    expect(overOff.helped).toBe(false);
    expect(overOff.lives.hit).toBe(3);
    expect(validCrossing(overOff)).toBe(true);
    expect(validCrossing({ ...clone(overOff), lives: { ...overOff.lives, hit: 4 } })).toBe(false);
    // Helped allows up to 5 hits, never 6 or 99.
    const overHelped = { ...clone(overOff), helper: true, helped: true, lives: { ...overOff.lives, maxHearts: 5, hit: 5 } };
    expect(validCrossing(overHelped)).toBe(true);
    expect(validCrossing({ ...clone(overHelped), lives: { ...overHelped.lives, hit: 6 } })).toBe(false);
    expect(validCrossing({ ...clone(overHelped), lives: { ...overHelped.lives, hit: 99 } })).toBe(false);
    // Hop older than the run (hop.t > tick) when helped.
    let hopped = createCrossing(level, seed, true);
    hopped = crossingEngine.reduce(hopped, { type: "hop", direction: "up" });
    hopped = crossingEngine.step!(hopped, { type: "tick" }, 10 / 240);
    expect(validCrossing(hopped)).toBe(true);
    // Fabricate tick=10, travel=50 (10*5), hop.t=12 (> tick), hop.travel0=0 (moved=50 in [12*4, 12*5]).
    const olderHop: CrossingState = {
      ...clone(hopped),
      tick: 10,
      travel: 50,
      hop: { ...hopped.hop!, t: 12, travel0: 0 },
    };
    expect(validCrossing(olderHop)).toBe(false);
  });

  it("refuses a state standing in a car's path with no protection", () => {
    // From real play: an Islander standing on a road, moved onto a square a car covers right then.
    let s = createCrossing(level, seed),
      tried = 0;
    for (const [tick, dir] of inputs) {
      s = advance(engine, s, tick - s.tick);
      const row = crossingWorld(s).row(s.row);
      if (row.kind === "road" && !s.hop) {
        const col = [...Array(9).keys()].find((c) => hitAt(row, c, tau(s)));
        if (col !== undefined) {
          expect(validCrossing(s)).toBe(true);
          expect(validCrossing({ ...clone(s), x: col })).toBe(false);
          // The same square is fine while protected: hit right there, this tick.
          const hit = { lives: { hearts: 2, maxHearts: 3, invulnerable: 1.2, hit: 1 }, impact: { kind: "car", row: s.row, x: col, tick: s.tick }, event: s.event + 1, cue: "land", stretch: 0 };
          expect(validCrossing({ ...clone(s), x: col, ...hit })).toBe(true);
          tried++;
        }
      }
      s = crossingEngine.reduce(s, { type: "hop", direction: dir });
    }
    expect(tried).toBeGreaterThan(0);
  });

  /**
   * Single-field changes a state cannot rule out, because another history reaches them. Every other
   * change of a real state must be refused. Each entry says which history.
   */
  const legal: [string, (c: Change, s: CrossingState) => boolean][] = [
    ["time received but not yet a whole tick depends on how it was cut into steps", (c, s) => c.path === "carry" && (s.phase === "play" || s.phase === "ending")],
    ["a refused tap adds an event at any time", (c) => c.path === "event"],
    ["taps made during a hop wait in the queue", (c, s) => c.path === "queue" && s.hop !== null],
    ["a refused tap turns the Islander without a hop", (c, s) => c.path === "facing" && s.hop === null && s.cue !== "ready" && (s.cue !== "blocked" || !planHop(crossingWorld(s), s, c.value as Direction))],
    ["Helper switched on and off again with no time between", (c) => c.path === "helped"],
    ["Helper on for part of the time slows the lanes for that part", (c, s) => ["tick", "travel", "hop.t", "hop.travel0"].includes(c.path) && s.helped],
    // Each cue's own conditions are checked (a refused hop is still refused, a shell is under the
    // Islander, a hit put them back on the last rest strip), so a cue that passes fits this state.
    ["another last event that fits this state", (c) => c.path === "cue"],
    ["the Islander landed on another open square", (c, s) => (c.path === "row" || c.path === "x") && s.hop === null && s.ride === null],
    ["another last rest strip, with only hazard rows between it and here", (c) => c.path === "lastRest"],
    ["rows reached before, stretches finished before, and shells taken on rows now behind", (c) => ["furthest", "clean", "stretch", "shells", "taken"].includes(c.path)],
    ["an earlier hit elsewhere on a hazard row, or longer ago", (c) => c.path.startsWith("impact.")],
    ["a splash during protection from an earlier hit, which costs nothing and leaves less protection", (c, s) => c.path === "lives.invulnerable" && s.impact?.kind === "splash"],
    ["the same moment in another world, which validation rebuilds and checks", (c) => c.path === "level" || c.path === "seed"],
    ["Helper switched off out of hearts at another moment", (c, s) => s.phase === "over" && ["lives.hit", "lives.invulnerable", "row", "x", "hop"].includes(c.path)],
  ];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  it("refuses every single-field change of a real state unless another history reaches it", () => {
    const states: CrossingState[] = [];
    const rounds = [...crossingLevels.flatMap((l) => l.seeds.slice(0, 2).map((seed) => ({ level: l, seed }))), ...[3, 77, 4242].map((seed) => ({ level: "endless" as const, seed }))];
    for (const { level, seed } of rounds) {
      const r = rng(seed * 7 + 1);
      let s = createCrossing(level, seed, r.next() < 0.5);
      for (let i = 0; i < 4000 && (s.phase === "play" || s.phase === "ending"); i++) {
        const roll = r.next();
        if (roll < 0.25) s = crossingEngine.reduce(s, { type: "hop", direction: r.pick(["up", "up", "up", "left", "right", "down"] as const) });
        else if (roll < 0.26) s = crossingEngine.reduce(s, { type: "helper", value: !s.helper });
        else if (roll < 0.261) s = crossingEngine.reduce(s, { type: "finish" });
        s = crossingEngine.step!(s, { type: "tick" }, r.next() * 0.05);
        if (i % 29 === 0) states.push(s);
      }
      states.push(s);
    }
    states.push(...Object.values(samples));
    let changes = 0,
      allowed = 0;
    const unexplained: string[] = [];
    for (const s of states) {
      expect(validCrossing(s)).toBe(true);
      for (const c of singleChanges(s)) {
        if (same(c.state, s)) continue;
        changes++;
        if (!validCrossing(c.state)) continue;
        if (legal.some(([, ok]) => ok(c, s))) allowed++;
        else unexplained.push(`${c.path} = ${JSON.stringify(c.value)} (cue ${s.cue}, phase ${s.phase})`);
      }
    }
    expect([...new Set(unexplained)]).toEqual([]);
    expect(states.length).toBeGreaterThan(200);
    expect(changes).toBeGreaterThan(50000);
    // Most changes are refused outright.
    expect(allowed / changes).toBeLessThan(0.1);
  });
});
