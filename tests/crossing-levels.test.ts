import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ENDLESS_TOP, TIER_ROWS, TIER_RUN, TIERS, endlessScale, endlessWorld, levelWorld, stretchRows, stretchWorld, tierOf, tierScale } from "../src/arcade/games/crab-crossing/crossing/course";
import { createCrossing } from "../src/arcade/games/crab-crossing/crossing/engine";
import {
  closedRestBands,
  hasClump,
  longestRun,
  misplacedShells,
  openWays,
  restShare,
  jointUnits,
  roadBandKinds,
  roadSpeedRange,
  sameWayWater,
  shellCount,
  tramCheck,
  tramProblems,
  waitingRule,
  waterBandLengths,
} from "../src/arcade/games/crab-crossing/crossing/fairness";
import { crossingLevel, crossingLevels, crossingSeed, speedScaleAt } from "../src/arcade/games/crab-crossing/crossing/levels";
import { crabLevels } from "../src/arcade/games/crab-crossing/engine";
import { proved } from "../src/arcade/games/crab-crossing/crossing/proved";
import { COLS, EDGE_HI, EDGE_LO, TRAM_LEAD, TRAM_QUIET, TRAVEL_PER_SECOND } from "../src/arcade/games/crab-crossing/crossing/tuning";
import { laneS, restRow, tramBell, tramReach, type Row, type World } from "../src/arcade/games/crab-crossing/crossing/world";
import { proofs } from "./helpers/crossing";

const WORLDS = ["w1", "w2", "w3", "w4", "w5", "w6"] as const;
const byWorld = (w: (typeof WORLDS)[number]) => crossingLevels.filter((l) => l.world === w);
/** Every world a child can be served: each proved seed of all 48 levels, and each proved Endless stretch. */
const served: { name: string; group: (typeof WORLDS)[number] | "endless"; world: World; from: number; to: number }[] = [
  ...crossingLevels.flatMap((l) => l.seeds.map((seed) => ({ name: `${l.id}:${seed}`, group: l.world as (typeof WORLDS)[number], world: levelWorld(l, seed), from: 0, to: l.distance }))),
  ...proved.endless.flatMap((library, tier) => library.map((seed) => ({ name: `tier ${tier}:${seed}`, group: "endless" as const, world: stretchWorld(tier, seed), from: 0, to: stretchWorld(tier, seed).finish + 1 }))),
];
const rowsOf = (w: { world: World; from: number; to: number }) => Array.from({ length: w.to - w.from + 1 }, (_, i) => w.world.row(w.from + i));

describe("all 48 crossing levels (Worlds 1 to 6)", () => {
  it("are served, each with its own proved seeds", () => {
    const expected = WORLDS.flatMap((w) => Array.from({ length: 8 }, (_, i) => `${w}-${i + 1}`));
    expect(crossingLevels.map((l) => l.id)).toEqual(expected);
    for (const l of crossingLevels) {
      expect(l.seeds.length).toBe(8);
      expect(new Set(l.seeds).size).toBe(8);
      expect(l.counting).toBe(false);
      expect(l.rulesVersion).toBe(3);
    }
  });
  it("follow the spec's distances: 30 rows at W1-1, rising to 90 at W6-8", () => {
    expect(crossingLevels.map((l) => l.distance)).toEqual(crossingLevels.map((l) => Math.round(30 + (60 * l.step) / 47)));
    expect(crossingLevels[0].distance).toBe(30);
    expect(crossingLevels.at(-1)!.distance).toBe(90);
    crossingLevels.slice(1).forEach((l, i) => expect(l.distance).toBeGreaterThanOrEqual(crossingLevels[i].distance));
  });
  it("follow the row mix: 60% rest strips at W1-1, falling to 25% at W6-8, on every served seed", () => {
    expect(crossingLevels[0].recipe.restShare).toBeCloseTo(0.6, 12);
    expect(crossingLevels.at(-1)!.recipe.restShare).toBeCloseTo(0.25, 12);
    for (const l of crossingLevels) {
      expect(l.recipe.restShare).toBeCloseTo(0.6 - (0.35 * l.step) / 47, 12);
      for (const seed of l.seeds) expect(Math.abs(restShare(levelWorld(l, seed), 1, l.distance) - l.recipe.restShare)).toBeLessThanOrEqual(0.5 / l.distance + 1e-12);
    }
  });
  it("ask for about one shell every three rows, and place at least a third more", () => {
    for (const l of crossingLevels) {
      expect(l.shellGoal).toBe(Math.round(l.distance / 3));
      expect(l.shellsPlaced).toBeGreaterThanOrEqual(l.shellGoal + l.shellGoal / 3);
      for (const seed of l.seeds) expect(shellCount(levelWorld(l, seed), 1, l.distance)).toBeGreaterThanOrEqual(l.shellsPlaced);
    }
  });
  it("read card numbers from the level table without changing old-version cards yet", () => {
    for (const l of crossingLevels) {
      expect(l.goals[0]).toBe(`Reach row ${l.distance}`);
      expect(l.goals[1]).toBe(`Reach row ${l.distance} with at most 1 bump`);
      expect(l.goals[2]).toBe(`No bumps and ${l.shellGoal} shells`);
    }
    // Old board still plays Worlds 2-6 until they move to 3D: its descriptors stay at rulesVersion 2.
    for (const old of crabLevels.filter((l) => l.world !== "learn")) {
      expect(old.rulesVersion).toBe(2);
      expect(old.goals[0]).toContain("burrows");
      expect(old.goals[2]).toContain("hops");
    }
  });
  it("start and finish on rest strips", () => {
    for (const l of crossingLevels) for (const seed of l.seeds) for (const r of [0, l.distance]) expect(levelWorld(l, seed).row(r).kind).toBe("rest");
  });
  it("cap hazard runs at 4 in Worlds 1-2, 5 in Worlds 3-5, and 6 only in World 6", () => {
    const cap: Record<(typeof WORLDS)[number], number> = { w1: 4, w2: 4, w3: 5, w4: 5, w5: 5, w6: 6 };
    for (const l of crossingLevels) {
      const limit = cap[l.world as (typeof WORLDS)[number]];
      expect(l.recipe.maxRun).toBe(limit);
      for (const seed of l.seeds) expect(longestRun(levelWorld(l, seed), 0, l.distance + 30), `${l.id}:${seed}`).toBeLessThanOrEqual(limit);
    }
  });
  it("serve only proved seeds; an unproved seed cannot start", () => {
    for (const l of crossingLevels) {
      for (let e = 0; e < 40; e++) expect(l.seeds).toContain(crossingSeed(l, e * 7919));
      const other = [1, 2, 3, 4, 5].find((n) => !l.seeds.includes(n))!;
      expect(() => createCrossing(l, other)).toThrow(/not proved/);
      for (const seed of l.seeds) expect(proofs.levels[l.id]?.[seed], `${l.id}:${seed} has a saved proof`).toBeDefined();
    }
    expect(Object.keys(proofs.levels).sort()).toEqual(crossingLevels.map((l) => l.id).sort());
  });
});

describe("each world's own idea, over every served seed", () => {
  it("Sunny Coast (w1): roads and logs, trams only from the fifth level", () => {
    const W1 = byWorld("w1");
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

  it("Canoe Lagoon (w2): most hazard rows are water, and canoes are the most common ride", () => {
    for (const l of byWorld("w2"))
      for (const seed of l.seeds) {
        const w = levelWorld(l, seed);
        let hazards = 0,
          water = 0;
        const rides = { canoe: 0, log3: 0, log4: 0, raft: 0 };
        for (let r = 1; r <= l.distance; r++) {
          const row = w.row(r);
          if (row.kind !== "rest") hazards++;
          if (row.kind === "water") {
            water++;
            for (const t of row.lane!.things) rides[t.kind as keyof typeof rides]++;
          }
        }
        expect(water, `${l.id}:${seed}`).toBeGreaterThan(hazards / 2);
        expect(rides.canoe, `${l.id}:${seed}`).toBeGreaterThan(Math.max(rides.log3, rides.log4, rides.raft));
      }
  });

  it("Moonlit Tide (w3): has the highest tram share of rows of any world", () => {
    const tramShareByWorld = Object.fromEntries(
      WORLDS.map((wId) => {
        let rows = 0,
          trams = 0;
        for (const l of byWorld(wId))
          for (const seed of l.seeds) {
            const w = levelWorld(l, seed);
            let seedTrams = 0;
            for (let r = 1; r <= l.distance; r++) {
              rows++;
              if (w.row(r).kind === "tram") { trams++; seedTrams++; }
            }
            if (wId === "w3") expect(seedTrams, `${l.id}:${seed}`).toBeGreaterThan(0);
          }
        return [wId, trams / rows];
      }),
    );
    for (const other of WORLDS.filter((w) => w !== "w3")) expect(tramShareByWorld.w3, `w3 vs ${other}`).toBeGreaterThan(tramShareByWorld[other]);
  });

  it("Mangrove Channels (w4): lagoon bands of 3 or 4 rows (widest of any world) and clumps leave exactly two ways through", () => {
    const statsByWorld = Object.fromEntries(
      WORLDS.map((wId) => {
        const bands: number[] = [];
        for (const l of byWorld(wId))
          for (const seed of l.seeds) {
            const w = levelWorld(l, seed),
              seedBands = waterBandLengths(w, 1, l.distance);
            bands.push(...seedBands);
            if (wId === "w4") {
              expect(seedBands.length, `${l.id}:${seed} has lagoon bands`).toBeGreaterThan(0);
              expect(seedBands, `${l.id}:${seed} has a 4-row lagoon band`).toContain(4);
              for (const b of seedBands) expect(b >= 3 && b <= 4, `${l.id}:${seed} lagoon band ${b}`).toBe(true);
              let clumpedRows = 0;
              for (let r = 0; r <= l.distance; r++) {
                const row = w.row(r);
                if (row.kind === "rest" && row.blockers.length > 0) {
                  clumpedRows++;
                  expect(hasClump(row), `${l.id}:${seed} row ${r} has adjacent blockers`).toBe(true);
                  expect(openWays(row), `${l.id}:${seed} row ${r} leaves exactly 2 ways through`).toBe(2);
                }
              }
              expect(clumpedRows, `${l.id}:${seed}`).toBeGreaterThan(0);
              // Every interior rest band between hazard runs has a 2-way clumped strip.
              for (let r = 1; r < l.distance; r++) {
                if (w.row(r).kind !== "rest" || w.row(r - 1).kind === "rest") continue;
                let top = r;
                while (top + 1 < l.distance && w.row(top + 1).kind === "rest") top++;
                if (top === l.distance - 1 && w.row(l.distance).kind === "rest") continue;
                let hasTwoWay = false;
                for (let y = r; y <= top; y++) if (w.row(y).blockers.length > 0 && openWays(w.row(y)) === 2) hasTwoWay = true;
                expect(hasTwoWay, `${l.id}:${seed} rest band ${r}-${top}`).toBe(true);
              }
            }
          }
        return [wId, { max: Math.max(...bands), avg: bands.reduce((a, b) => a + b, 0) / bands.length }];
      }),
    );
    for (const other of WORLDS.filter((w) => w !== "w4")) {
      expect(statsByWorld.w4.max, `max lagoon band w4 vs ${other}`).toBeGreaterThan(statsByWorld[other].max);
      expect(statsByWorld.w4.avg, `avg lagoon band w4 vs ${other}`).toBeGreaterThan(statsByWorld[other].avg);
    }
  });

  it("Rainy Coast (w5): widest range of road speeds and at least two vehicle kinds in every road band", () => {
    const spreadByWorld = Object.fromEntries(
      WORLDS.map((wId) => {
        let min = Infinity,
          max = -Infinity;
        for (const l of byWorld(wId))
          for (const seed of l.seeds) {
            const w = levelWorld(l, seed),
              rr = roadSpeedRange(w, 1, l.distance);
            if (rr) { min = Math.min(min, rr.min); max = Math.max(max, rr.max); }
            if (wId === "w5") {
              const bands = roadBandKinds(w, 1, l.distance);
              expect(bands.length, `${l.id}:${seed} has road bands`).toBeGreaterThan(0);
              for (const kinds of bands) expect(kinds.size, `${l.id}:${seed} road band kinds`).toBeGreaterThanOrEqual(2);
            }
          }
        return [wId, { span: max - min, ratio: max / min }];
      }),
    );
    for (const other of WORLDS.filter((w) => w !== "w5")) {
      expect(spreadByWorld.w5.span, `road speed span w5 vs ${other}`).toBeGreaterThan(spreadByWorld[other].span);
      expect(spreadByWorld.w5.ratio, `road speed ratio w5 vs ${other}`).toBeGreaterThan(spreadByWorld[other].ratio);
    }
  });

  it("Sunrise Sandbar (w6): the only world with a hazard run of 6, broken by single sandbar rows", () => {
    for (const wId of WORLDS)
      for (const l of byWorld(wId))
        for (const seed of l.seeds) {
          const w = levelWorld(l, seed),
            run = longestRun(w, 1, l.distance);
          if (wId === "w6") {
            expect(run, `${l.id}:${seed}`).toBe(6);
            for (let r = 0; r <= l.distance; r++) {
              const row = w.row(r);
              if (row.kind !== "rest") continue;
              expect(row.ground, `${l.id}:${seed} row ${r}`).toBe("sand");
              if (r > 0) expect(w.row(r - 1).kind, `${l.id}:${seed} single sandbar row ${r}`).not.toBe("rest");
            }
          } else {
            expect(run, `${l.id}:${seed}`).toBeLessThan(6);
          }
        }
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
  it("rings the tram bell at least 2.05 s ahead (2.56 s with Helper), until the tram has passed, with 3 s of quiet between", () => {
    let trams = 0;
    for (const w of served)
      for (const row of rowsOf(w))
        if (row.kind === "tram") {
          trams++;
          const c = tramCheck(row);
          expect(tramProblems(row), w.name).toEqual([]);
          expect(c.lead, w.name).toBeGreaterThanOrEqual(TRAM_LEAD);
          // Lane-seconds pass at full speed, or at 0.8 of it with Helper.
          expect(c.lead / 1, w.name).toBeGreaterThanOrEqual(2.05);
          expect(c.lead / 0.8, w.name).toBeGreaterThanOrEqual(2.56);
          expect(c.cutShort, w.name).toBe(false);
          expect(c.quiet, w.name).toBeGreaterThanOrEqual(TRAM_QUIET);
        }
    expect(trams).toBeGreaterThan(10);
  });
  it("fails a tram whose bell never rings, or stops before the tram has passed", () => {
    const row = served.flatMap(rowsOf).find((r) => r.kind === "tram")!;
    expect(tramProblems(row)).toEqual([]);
    const silent = () => false;
    expect(tramCheck(row, silent).lead).toBe(0);
    expect(tramProblems(row, silent).length).toBeGreaterThan(0);
    // Rings on time, but goes quiet once the tram's front is past the middle.
    const early = (r: Row, tau: number) => tramBell(r, tau) && laneS(r.lane!, r.lane!.things[0], tau) < 0;
    expect(tramCheck(row, early).cutShort).toBe(true);
    expect(tramProblems(row, early).length).toBeGreaterThan(0);
    // Rings only a second ahead.
    const late = (r: Row, tau: number) => tramBell(r, tau) && laneS(r.lane!, r.lane!.things[0], tau) > -tramReach(r.lane!.things[0]) - r.lane!.speed;
    expect(tramCheck(row, late).lead).toBeLessThan(TRAM_LEAD);
    expect(tramProblems(row, late).length).toBeGreaterThan(0);
  });
  it("has water lanes that repeat in whole lane-travel units, so the waiting rule sees every moment", () => {
    for (const w of served)
      for (let r = w.from; r <= w.to; r++) {
        const row = w.world.row(r);
        if (row.kind !== "water") continue;
        const units = row.lane!.loop * TRAVEL_PER_SECOND;
        expect(Math.abs(units - Math.round(units)), `${w.name} row ${r}`).toBeLessThan(1e-6);
        if (w.world.row(r + 1).kind === "water") expect(jointUnits(row, w.world.row(r + 1)), `${w.name} row ${r}`).toBeLessThanOrEqual(60 * TRAVEL_PER_SECOND);
      }
  });
  it.each([...WORLDS, "endless"] as const)("%s: gives every reachable log, raft and canoe a way up within 3 s to a rider more than 1.25 s from the edge, Helper off and on", (group) => {
    let rows = 0;
    for (const w of served.filter((s) => s.group === group))
      for (let r = w.from; r <= w.to; r++)
        if (w.world.row(r).kind === "water") {
          rows++;
          for (const helper of [false, true]) expect(waitingRule(w.world, r, helper), `${w.name} row ${r} helper ${helper}`).toBeNull();
        }
    expect(rows).toBeGreaterThan(20);
  });
  it("needs no scan below an open rest row: the full scan agrees that a rider can always hop straight up", () => {
    let rows = 0;
    for (const w of served.filter((_, i) => i % 9 === 0))
      for (let r = w.from; r <= w.to; r++)
        if (w.world.row(r).kind === "water" && w.world.row(r + 1).kind === "rest") {
          rows++;
          for (const helper of [false, true]) expect(waitingRule(w.world, r, helper, true), `${w.name} row ${r}`).toBeNull();
        }
    expect(rows).toBeGreaterThan(5);
  });
  it("checks the waiting rule at every moment: it finds the gaps that sampling every 0.05 s missed", () => {
    // Rows saved from the first version of this engine, where an independent review found a rider
    // with no way up: W1-8 seed 626895867 row 34 with Helper on, and an Endless tier 4 stretch row 3
    // at the speeds of rows 100 and 101.
    const misses: Record<string, Row[]> = JSON.parse(readFileSync(new URL("./fixtures/crossing-wait-misses.json", import.meta.url), "utf8"));
    const pair = (rows: Row[]): World => ({ key: "miss", finish: Infinity, row: (r) => rows[r] ?? restRow("sand") });
    expect(waitingRule(pair(misses.w18), 0, true)).toMatchObject({ row: 0 });
    expect(waitingRule(pair(misses.e100), 0, true)).not.toBeNull();
    expect(waitingRule(pair(misses.e101), 0, true)).not.toBeNull();
  });
});

describe("Endless", () => {
  const same = (a: Row, b: Row) => JSON.stringify(a) === JSON.stringify(b);
  it("is assembled only from proved stretches, each at its tier's one speed in every row", () => {
    expect(proved.endless.length).toBe(TIERS);
    for (let seed = 1; seed <= 40; seed++) {
      const w = endlessWorld(seed);
      for (let r = 1; r < 220; ) {
        const tier = tierOf(r),
          // The served rows are the rows that were proved, lane for lane: same speed in every row.
          match = proved.endless[tier].find((s) => stretchRows(tier, s).every((row, i) => same(row, w.row(r + i))));
        expect(match, `endless ${seed} row ${r}`).toBeDefined();
        stretchRows(tier, match!).forEach((row, i) => row.lane && expect(row.lane.speed / w.row(r + i).lane!.speed).toBe(1));
        r += stretchRows(tier, match!).length;
      }
    }
  });
  it("has one lane speed per tier, rising from W1-1's to W6-8's at row 150 and never past it", () => {
    expect(tierScale(0)).toBe(crossingLevel("w1-1")!.recipe.speedScale);
    expect(tierScale(TIERS - 1)).toBe(crossingLevel("w6-8")!.recipe.speedScale);
    expect(tierScale(TIERS - 1)).toBe(speedScaleAt(1));
    for (let tier = 1; tier < TIERS; tier++) expect(tierScale(tier)).toBeGreaterThan(tierScale(tier - 1));
    for (let r = 0; r < 400; r++) {
      expect(endlessScale(r)).toBe(tierScale(tierOf(r)));
      expect(endlessScale(r)).toBeLessThanOrEqual(speedScaleAt(1));
    }
    expect(endlessScale(ENDLESS_TOP)).toBe(speedScaleAt(1));
    expect(tierOf(ENDLESS_TOP - 1)).toBe(ENDLESS_TOP / TIER_ROWS - 1);
    for (let tier = 0; tier < TIERS; tier++) for (const seed of proved.endless[tier]) expect(proofs.stretches[`${tier}:${seed}`], `tier ${tier}:${seed}`).toBeDefined();
  });
  it("starts as gentle as W1-1 and is hardest at row 150", () => {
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
