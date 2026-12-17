import { describe, expect, it } from "vitest";
import { advance } from "../src/arcade/games/crab-crossing/crossing/bot";
import { createCrossing, crossingEngine, crossingWorld, tau, validCrossing, type CrossingState } from "../src/arcade/games/crab-crossing/crossing/engine";
import { hitAt } from "../src/arcade/games/crab-crossing/crossing/world";
import { rng } from "../src/arcade/games/crab-crossing/crossing/generator";
import { crossingLevel, crossingLevels } from "../src/arcade/games/crab-crossing/crossing/levels";
import { inputsOf, proofs } from "./helpers/crossing";

const engine = { step: crossingEngine.step!, reduce: crossingEngine.reduce };
const clone = (s: CrossingState): CrossingState => JSON.parse(JSON.stringify(s));
/** A reachable square with no shell on it, as a taken-shell key. */
function noShell(s: CrossingState) {
  const w = crossingWorld(s);
  for (let r = s.furthest; r >= 0; r--) for (let c = 0; c < 9; c++) if (!w.row(r).shells.includes(c)) return r * 9 + c;
  return -1;
}

describe("validation", () => {
  it("accepts every state real play reaches, including hits, Helper switches, game over and Finish", () => {
    let states = 0,
      hits = 0,
      overs = 0;
    const rounds = [...crossingLevels.map((l) => ({ level: l, seed: l.seeds[0] })), ...[3, 11, 29, 77].map((seed) => ({ level: "endless" as const, seed }))];
    for (const { level, seed } of rounds)
      for (const fuzz of [1, 2, 3]) {
        const r = rng(seed * 31 + fuzz);
        let s = createCrossing(level, seed, r.next() < 0.5);
        for (let i = 0; i < 3000 && (s.phase === "play" || s.phase === "ending"); i++) {
          const roll = r.next();
          if (roll < 0.25) s = crossingEngine.reduce(s, { type: "hop", direction: r.pick(["up", "up", "up", "left", "right", "down"] as const) });
          else if (roll < 0.255) s = crossingEngine.reduce(s, { type: "helper", value: !s.helper });
          else if (roll < 0.256) s = crossingEngine.reduce(s, { type: "finish" });
          s = crossingEngine.step!(s, { type: "tick" }, r.next() * 0.05);
          expect(validCrossing(s), `${typeof level === "string" ? level : level.id}:${seed} step ${i}`).toBe(true);
          expect(validCrossing(JSON.parse(JSON.stringify(s)))).toBe(true);
          states++;
        }
        hits += s.lives.hit;
        overs += Number(s.phase === "over");
      }
    expect(states).toBeGreaterThan(10000);
    expect(hits).toBeGreaterThan(20);
    expect(overs).toBeGreaterThan(3);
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
    ["a level this engine does not serve", (s) => ({ ...s, level: "w3-1" })],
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
  ];
  const standingOnly: [string, (s: CrossingState) => unknown][] = [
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
          expect(validCrossing({ ...clone(s), x: col, lives: { ...s.lives, invulnerable: 0.5 } })).toBe(true);
          tried++;
        }
      }
      s = crossingEngine.reduce(s, { type: "hop", direction: dir });
    }
    expect(tried).toBeGreaterThan(0);
  });
});
