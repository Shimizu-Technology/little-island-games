import { describe, expect, it } from "vitest";
import { ENDLESS_TOP, TIER_RUN, TIERS, endlessScale, endlessWorld, levelWorld, stretchRows, stretchWorld, tierOf, tierScales } from "../src/arcade/games/crab-crossing/crossing/course";
import { createCrossing } from "../src/arcade/games/crab-crossing/crossing/engine";
import {
  closedRestBands,
  longestRun,
  misplacedShells,
  restShare,
  sameWayWater,
  shellCount,
  tramWarningSeconds,
  waitingRule,
} from "../src/arcade/games/crab-crossing/crossing/fairness";
import { crossingLevel, crossingLevels, crossingSeed, speedScaleAt } from "../src/arcade/games/crab-crossing/crossing/levels";
import { proved } from "../src/arcade/games/crab-crossing/crossing/proved";
import { COLS, EDGE_HI, EDGE_LO } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { type Row, type World } from "../src/arcade/games/crab-crossing/crossing/world";
import { proofs } from "./helpers/crossing";

const W1 = crossingLevels.filter((l) => l.world === "w1");
/** Every world a child can be served: each proved World 1 seed, and each proved stretch at its slowest and fastest speed. */
const served: { name: string; world: World; from: number; to: number }[] = [
  ...W1.flatMap((l) => l.seeds.map((seed) => ({ name: `${l.id}:${seed}`, world: levelWorld(l, seed), from: 0, to: l.distance }))),
  ...proved.endless.flatMap((library, tier) =>
    library.flatMap((seed) => tierScales(tier).map((scale) => ({ name: `tier ${tier}:${seed}@${scale.toFixed(3)}`, world: stretchWorld(tier, seed, scale), from: 0, to: stretchWorld(tier, seed, scale).finish + 1 }))),
  ),
];
const rowsOf = (w: { world: World; from: number; to: number }) => Array.from({ length: w.to - w.from + 1 }, (_, i) => w.world.row(w.from + i));

describe("World 1's eight levels", () => {
  it("are served, each with its own proved seeds", () => {
    expect(W1.map((l) => l.id)).toEqual(["w1-1", "w1-2", "w1-3", "w1-4", "w1-5", "w1-6", "w1-7", "w1-8"]);
    for (const l of W1) {
      expect(l.seeds.length).toBe(8);
      expect(new Set(l.seeds).size).toBe(8);
      expect(l.counting).toBe(false);
    }
  });
  it("follow the spec's distances: about 30 rows at W1-1, rising toward about 90 at W6-8", () => {
    expect(W1.map((l) => l.distance)).toEqual(W1.map((l) => Math.round(30 + (60 * l.step) / 47)));
    expect(W1[0].distance).toBe(30);
    W1.slice(1).forEach((l, i) => expect(l.distance).toBeGreaterThanOrEqual(W1[i].distance));
  });
  it("follow the row mix: about 60% rest strips at W1-1, falling toward 25% at W6-8, on every served seed", () => {
    for (const l of W1) {
      expect(l.recipe.restShare).toBeCloseTo(0.6 - (0.35 * l.step) / 47, 12);
      for (const seed of l.seeds) expect(Math.abs(restShare(levelWorld(l, seed), 1, l.distance) - l.recipe.restShare)).toBeLessThanOrEqual(0.5 / l.distance + 1e-12);
    }
  });
  it("ask for about one shell every three rows, and place at least a third more", () => {
    for (const l of W1) {
      expect(l.shellGoal).toBe(Math.round(l.distance / 3));
      expect(l.shellsPlaced).toBeGreaterThanOrEqual(l.shellGoal + l.shellGoal / 3);
      for (const seed of l.seeds) expect(shellCount(levelWorld(l, seed), 1, l.distance)).toBeGreaterThanOrEqual(l.shellsPlaced);
    }
  });
  it("start and finish on rest strips", () => {
    for (const l of W1) for (const seed of l.seeds) for (const r of [0, l.distance]) expect(levelWorld(l, seed).row(r).kind).toBe("rest");
  });
  it("never run more than 4 hazard rows together", () => {
    for (const l of W1) {
      expect(l.recipe.maxRun).toBe(4);
      for (const seed of l.seeds) expect(longestRun(levelWorld(l, seed), 0, l.distance + 30)).toBeLessThanOrEqual(4);
    }
  });
  it("keep Sunny Coast's own idea: roads and logs, trams only from the fifth level", () => {
    for (const l of W1)
      for (const seed of l.seeds) {
        const w = levelWorld(l, seed);
        for (let r = 0; r <= l.distance; r++) {
          const row = w.row(r);
          if (row.kind === "tram") expect(l.index, `${l.id}:${seed} row ${r}`).toBeGreaterThanOrEqual(5);
          if (row.kind === "water") for (const t of row.lane!.things) expect(["log3", "log4"]).toContain(t.kind);
        }
      }
    expect(W1.filter((l) => l.index >= 5).some((l) => l.seeds.some((seed) => Array.from({ length: l.distance }, (_, r) => levelWorld(l, seed).row(r).kind).includes("tram")))).toBe(true);
  });
  it("serve only proved seeds; an unproved seed cannot start", () => {
    for (const l of W1) {
      for (let e = 0; e < 40; e++) expect(l.seeds).toContain(crossingSeed(l, e * 7919));
      const other = [1, 2, 3, 4, 5].find((n) => !l.seeds.includes(n))!;
      expect(() => createCrossing(l, other)).toThrow(/not proved/);
      for (const seed of l.seeds) expect(proofs.levels[l.id][seed], `${l.id}:${seed} has a saved proof`).toBeDefined();
    }
    expect(Object.keys(proofs.levels).sort()).toEqual(W1.map((l) => l.id).sort());
  });
});

describe("every served world", () => {
  it("is 9 columns wide: blockers, shells, the Islander's squares and every lane", () => {
    expect(COLS).toBe(9);
    expect([EDGE_LO, EDGE_HI]).toEqual([-0.5, 8.5]);
    for (const w of served)
      for (const row of rowsOf(w)) {
        for (const b of row.blockers) expect(b.col >= 0 && b.col < COLS).toBe(true);
        for (const c of row.shells) expect(c >= 0 && c < COLS).toBe(true);
        // A lane wraps only out of sight: its loop is wider than the field plus its longest thing.
        if (row.lane) expect(row.lane.period).toBeGreaterThanOrEqual(COLS + Math.max(...row.lane.things.map((t) => t.length)));
      }
  });
  it("has neighbouring water rows drifting opposite ways", () => {
    let pairs = 0;
    for (const w of served) {
      expect(sameWayWater(w.world, w.from, w.to), w.name).toEqual([]);
      for (let r = w.from + 1; r <= w.to; r++) pairs += Number(w.world.row(r).kind === "water" && w.world.row(r - 1).kind === "water");
    }
    expect(pairs).toBeGreaterThan(20);
  });
  it("has shells only on squares a child can reach, never on water or tram lines", () => {
    for (const w of served) expect(misplacedShells(w.world, w.from, w.to), w.name).toEqual([]);
  });
  it("has an open path forward from every rest strip", () => {
    for (const w of served) expect(closedRestBands(w.world, w.from, w.to), w.name).toEqual([]);
  });
  it("rings the tram bell at least 1.5 s ahead, 2.5 s with Helper", () => {
    let trams = 0;
    for (const w of served)
      for (const row of rowsOf(w))
        if (row.kind === "tram") {
          trams++;
          expect(tramWarningSeconds(row, false), w.name).toBeGreaterThanOrEqual(1.5);
          expect(tramWarningSeconds(row, true), w.name).toBeGreaterThanOrEqual(2.5);
        }
    expect(trams).toBeGreaterThan(10);
  });
  it("gives every reachable log, raft and canoe a way up within 3 s to a rider more than 1.25 s from the edge, Helper off and on", () => {
    let rows = 0;
    for (const w of served)
      for (let r = w.from; r <= w.to; r++)
        if (w.world.row(r).kind === "water") {
          rows++;
          for (const helper of [false, true]) expect(waitingRule(w.world, r, helper), `${w.name} row ${r} helper ${helper}`).toBeNull();
        }
    expect(rows).toBeGreaterThan(100);
  });
});

describe("Endless", () => {
  const same = (a: Row, b: Row) => JSON.stringify(a) === JSON.stringify(b);
  it("is assembled only from proved stretches, each at the speed of the row it starts on", () => {
    expect(proved.endless.length).toBe(TIERS);
    for (let seed = 1; seed <= 40; seed++) {
      const w = endlessWorld(seed);
      for (let r = 1; r < 220; ) {
        const tier = tierOf(r),
          match = proved.endless[tier].find((s) => {
            const rows = stretchRows(tier, s);
            return rows.every((row, i) => same(row.lane ? { ...row, lane: { ...row.lane, speed: row.lane.speed * endlessScale(r), loop: row.lane.loop / endlessScale(r) } } : row, w.row(r + i)));
          });
        expect(match, `endless ${seed} row ${r}`).toBeDefined();
        r += stretchRows(tier, match!).length;
      }
    }
  });
  it("is proved only at the slowest and fastest speed each stretch can appear at", () => {
    for (let tier = 0; tier < TIERS; tier++) {
      const [slow, fast] = tierScales(tier),
        first = tier * 25,
        last = tier === TIERS - 1 ? ENDLESS_TOP : tier * 25 + 24;
      expect(slow).toBe(endlessScale(first));
      expect(fast).toBe(endlessScale(Math.min(last, ENDLESS_TOP)));
      for (let r = first; r <= Math.min(last, 400); r++) {
        expect(endlessScale(r)).toBeGreaterThanOrEqual(slow - 1e-12);
        expect(endlessScale(r)).toBeLessThanOrEqual(fast + 1e-12);
      }
      for (const seed of proved.endless[tier]) expect(proofs.stretches[`${tier}:${seed}`]?.length, `tier ${tier}:${seed}`).toBe(4);
    }
  });
  it("starts as gentle as W1-1 and is hardest at row 150, never past W6-8's lane speed", () => {
    expect(endlessScale(0)).toBe(crossingLevel("w1-1")!.recipe.speedScale);
    expect(endlessScale(150)).toBe(speedScaleAt(1));
    expect(endlessScale(1000)).toBe(speedScaleAt(1));
    for (let r = 1; r < 300; r++) expect(endlessScale(r)).toBeGreaterThanOrEqual(endlessScale(r - 1));
    let early = 0,
      earlyRest = 0,
      late = 0,
      lateRest = 0,
      longest = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const w = endlessWorld(seed);
      for (let r = 1; r <= 25; r++) {
        early++;
        earlyRest += Number(w.row(r).kind === "rest");
        expect(w.row(r).kind, `endless ${seed} row ${r}`).not.toBe("tram");
      }
      for (let r = 150; r < 200; r++) {
        late++;
        lateRest += Number(w.row(r).kind === "rest");
      }
      longest = Math.max(longest, longestRun(w, 0, 300));
      expect(longestRun(w, 0, 24), `endless ${seed}`).toBeLessThanOrEqual(TIER_RUN[0]);
    }
    expect(earlyRest / early).toBeGreaterThan(0.5);
    expect(earlyRest / early).toBeLessThan(0.7);
    expect(lateRest / late).toBeGreaterThan(0.2);
    expect(lateRest / late).toBeLessThan(0.32);
    expect(longest).toBeLessThanOrEqual(6);
  });
});
