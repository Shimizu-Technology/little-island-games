import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeInputs, realEngine, type CargoEngine } from "../src/arcade/games/canoe-cargo/cargo/bot";
import { cargoResult, createCargo3D, validCargo3D, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import {
  fallProblems,
  levelPosition,
  levelRowMs,
  levelTideProblems,
  levelSeen,
  levelWindows,
  openingPosition,
  openingProblems,
  openingSeen,
  PROVED_LEVELS,
  targetProblems,
  timeToAct,
  todayLevelRowMs,
  windowProblems,
  type WorldSpec,
} from "../src/arcade/games/canoe-cargo/cargo/prove";
import { provedCargo } from "../src/arcade/games/canoe-cargo/cargo/proved";
import { cargoTarget, tideRule } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { COLS, ROWS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { cargoLevels as todayLevels } from "../src/arcade/games/canoe-cargo/engine";
import { cargoWorlds } from "../src/arcade/registry";
import { boundaryIssues, boundaryTables, easings } from "../src/arcade/boundaries";
import { restBeats } from "../src/arcade/restBeats";
import type { LevelId } from "../src/arcade/types";

/**
 * The spec's world table (spec-canoe-cargo: "Fall speed, layout difficulty and today-against-new
 * tables", "What makes each world different"), written out here apart from pace.ts. Every check
 * measures the engine and compares what it measured with these numbers.
 */
const SPEC: readonly WorldSpec[] = [
  { fallMs: 950, stepMs: 25, targets: [4, 4, 5, 5, 6, 6, 7, 7], opening: 0, edges: false, tide: null },
  { fallMs: 740, stepMs: 20, targets: [7, 7, 7, 8, 8, 8, 9, 9], opening: 1, edges: false, tide: null },
  { fallMs: 570, stepMs: 15, targets: [9, 9, 9, 10, 10, 10, 11, 11], opening: 2, edges: false, tide: { width: 4, shift: false, loads: [12, 12, 11, 11, 10, 10, 9, 9] } },
  { fallMs: 445, stepMs: 8, targets: [11, 11, 11, 12, 12, 12, 13, 13], opening: 3, edges: false, tide: { width: 2, shift: false, loads: [10, 10, 10, 9, 9, 9, 8, 8] } },
  { fallMs: 375, stepMs: 5, targets: [13, 13, 13, 14, 14, 14, 15, 15], opening: 4, edges: false, tide: { width: 3, shift: true, loads: [9, 9, 9, 8, 8, 8, 7, 7] } },
  { fallMs: 328, stepMs: 4, targets: [15, 15, 15, 16, 16, 16, 17, 17], opening: 5, edges: true, tide: { width: 2, shift: false, loads: [8, 8, 8, 7, 7, 7, 6, 6] } },
];
const worldOf = (level: LevelId) => SPEC[Number(level[1]) - 1];
const indexOf = (level: LevelId) => Number(level.split("-")[1]) - 1;
const WORLDS = [1, 2, 3, 4, 5, 6].map((w) => PROVED_LEVELS.filter((l) => l.startsWith(`w${w}-`)));

type Pair = { off: string; on: string };
const proofs: { levels: Record<string, Record<string, Pair>> } = JSON.parse(readFileSync(new URL("./fixtures/cargo-proofs.json", import.meta.url), "utf8"));
const runOf = (level: LevelId, seed: number, helper: boolean) => decodeInputs(proofs.levels[level][seed][helper ? "on" : "off"]);
/** An engine that changes the round once, on the given level, at the first state `when` picks; the change keeps everything else. */
const tampered = (level: LevelId, when: (s: CargoState) => boolean, change: (s: CargoState) => CargoState): CargoEngine => {
  const once = (before: CargoState, next: CargoState) => (next.level === level && when(next) && !when(before) ? change(next) : next);
  return { step: (s, input, dt) => once(s, realEngine.step(s, input, dt)), reduce: (s, input) => once(s, realEngine.reduce(s, input)) };
};

describe("the 48 arcade levels keep their names and places", () => {
  it("keeps every id, world name, level name and palette", () => {
    expect(PROVED_LEVELS).toEqual(Array.from({ length: 48 }, (_, i) => `w${Math.floor(i / 8) + 1}-${(i % 8) + 1}`));
    expect(cargoWorlds.map((w) => [w.id, w.name, w.palette?.join() ?? null])).toEqual([
      ["w1", "Picnic Harbor", null],
      ["w2", "Trade Wind Bay", null],
      ["w3", "Moon Tide", null],
      ["w4", "Outrigger Passage", "#264E65,#6DADB0,#F2D99B"],
      ["w5", "Monsoon Harbor", "#4B426E,#AA8FB6,#F4C7A4"],
      ["w6", "Star Compass Bay", "#704C45,#D89D7C,#FFE5A0"],
      ["learn", "Number Voyage", null],
    ]);
    // Today's level cards (the 2D game's names and goals) are what Worlds 2 to 6 still show.
    expect(todayLevels.filter((l) => l.world !== "learn").map((l) => l.id)).toEqual([...PROVED_LEVELS]);
    expect(todayLevels.find((l) => l.id === "w6-8")?.name).toBe("Star compass 8");
  });
});

describe("steady fall times, measured 1 ms at a time", () => {
  it("hold one steady speed per level, match the spec's ladder, fall strictly faster each level to the 0.300 s cap, and stay slower than today everywhere", () => {
    expect(fallProblems(SPEC)).toEqual([]);
    // What was measured at each world's ends.
    const ends = WORLDS.map((w) => [levelRowMs(w[0], false), levelRowMs(w[7], false)]);
    expect(ends).toEqual([[950, 775], [740, 600], [570, 465], [445, 389], [375, 340], [328, 300]]);
    expect([levelRowMs("w6-8", true), todayLevelRowMs("w6-8", false, false), todayLevelRowMs("w6-8", false, true)]).toEqual([375, 101, 86]);
  });

  it("fails a level that speeds up inside itself, one off the ladder, and one as fast as today's (broken cases)", () => {
    // Rows fall faster once two rows have sailed in w3-4, the old ramp.
    const ramp: CargoEngine = { ...realEngine, step: (s, input, dt) => realEngine.step(s, input, s.level === "w3-4" && s.lines >= 2 ? dt * 1.15 : dt) };
    expect(fallProblems(SPEC, ramp)).toEqual(["w3-4 Helper off: 525 ms a row at the start but 457 ms one row short of the target, not steady", "w3-4 Helper on: 657 ms a row at the start but 572 ms one row short of the target, not steady"]);
    // One level's spec number written differently: the measured ladder no longer matches it.
    const moved = SPEC.map((w, i) => (i === 4 ? { ...w, stepMs: 6 } : w));
    const problems = fallProblems(moved);
    // W5's 8 levels move Helper off and on, less w5-1 whose start number is unchanged: 14 in all.
    expect(problems).toHaveLength(14);
    expect(problems.every((p) => /^w5-\d Helper o(n|ff): \d+ ms a row, spec \d+ ms$/.test(p))).toBe(true);
    // W6-8 falling at today's speed breaks the cap and today's comparison, and nothing earlier.
    const today: CargoEngine = { ...realEngine, step: (s, input, dt) => realEngine.step(s, input, s.level === "w6-8" ? dt * 3 : dt) };
    expect(fallProblems(SPEC, today).filter((p) => p.startsWith("w6-8 Helper off"))).toEqual([
      "w6-8 Helper off: 100 ms a row, spec 300 ms",
      "w6-8 Helper off: 100 ms a row is faster than the 300 ms cap",
      "w6-8 Helper off: 100 ms a row is not slower than today's 101 ms",
    ]);
  });
});

describe("canoe targets", () => {
  it("ask for the spec's canoes, never fewer than the level before", () => {
    expect(PROVED_LEVELS.map(cargoTarget)).toEqual(SPEC.flatMap((w) => w.targets));
    const all = PROVED_LEVELS.map((l) => cargoTarget(l)!);
    expect(all.every((t, i) => i === 0 || t >= all[i - 1])).toBe(true);
  });

  it("fails a run that sailed short of the target (broken case)", () => {
    const level = "w3-4" as LevelId,
      seed = provedCargo.levels[level][0];
    // This engine counts one canoe that never sailed, so the level sails a row early.
    const generous = tampered(level, (s) => s.loads >= 1, (s) => ({ ...s, canoes: s.canoes + 1 }));
    expect(targetProblems(level, 10, levelSeen(generous, createCargo3D(level, seed), runOf(level, seed, false)))).toEqual(["w3-4: sailed going from 8 to 9 rows sent, spec target 10"]);
  });
});

describe("opening rows, read from the real starting hold", () => {
  it.each(PROVED_LEVELS)("%s opens with the spec's rows of 5 stuck crates, each around one 4-wide gap", (level) => {
    const world = worldOf(level),
      seen = openingSeen(createCargo3D(level, 7));
    expect(openingProblems(level, world, seen)).toEqual([]);
    expect(seen).toHaveLength(world.opening);
    expect(validCargo3D(createCargo3D(level, 7, true))).toBe(true);
  });

  it("puts World 6's opening rows on alternating left and right edges", () => {
    const seen = openingSeen(createCargo3D("w6-1", 7));
    expect(seen.map((r) => (r.left ? "left" : r.right ? "right" : "middle"))).toEqual(["left", "right", "left", "right", "left"]);
  });

  it("uses no random numbers, so World 1 deals the same bundles as before and every opening hold is the same on every seed", () => {
    const plain = createCargo3D("w1-1", 1);
    for (const level of ["w2-3", "w5-6", "w6-8"] as LevelId[]) {
      const [a, b] = [createCargo3D(level, 1), createCargo3D(level, 99)];
      expect(a.board).toEqual(b.board);
      expect([a.piece, a.next, a.seed, a.bag]).toEqual([plain.piece, plain.next, plain.seed, plain.bag]);
    }
  });

  it("fails a hold with a row too few, a crate missing or a row on the wrong edge (broken cases)", () => {
    const s = createCargo3D("w6-2", 7),
      without = (rows: number) => ({ board: [...Array(rows * COLS).fill(null), ...s.board.slice(0, (ROWS - rows) * COLS)] });
    // Shifting the hold down a row drops the keel row: four rows, and they now start on the right edge.
    expect(openingProblems("w6-2", SPEC[5], openingSeen(without(1)))[0]).toBe("w6-2: 4 opening rows, spec 5");
    const holed = [...s.board];
    holed[(ROWS - 2) * COLS + COLS - 1] = null;
    expect(openingProblems("w6-2", SPEC[5], openingSeen({ board: holed }))).toEqual(["w6-2: opening row 1 is not 5 stuck crates around one 4-wide gap", "w6-2: opening row 1 is not on the right edge"]);
    const flipped = [...s.board.slice(0, (ROWS - 2) * COLS), ...s.board.slice((ROWS - 1) * COLS), ...s.board.slice((ROWS - 2) * COLS, (ROWS - 1) * COLS)];
    expect(openingProblems("w6-2", SPEC[5], openingSeen({ board: flipped }))).toEqual(["w6-2: opening row 0 is not on the left edge", "w6-2: opening row 1 is not on the right edge"]);
    // One stuck crate on the left wall two rows above the opening hold, with an empty row between.
    const stray = [...s.board];
    stray[(ROWS - 7) * COLS] = s.board[(ROWS - 1) * COLS];
    expect(openingProblems("w6-2", SPEC[5], openingSeen({ board: stray }))).toEqual([
      "w6-2: 7 opening rows, spec 5",
      "w6-2: opening row 5 is not 5 stuck crates around one 4-wide gap",
      "w6-2: opening row 5 is not on the right edge",
      "w6-2: opening row 6 is not 5 stuck crates around one 4-wide gap",
    ]);
  });
});

describe("tide rows and the target, measured on the hold in every served run", () => {
  it.each(WORLDS.map((w, i) => [i + 1, w] as const))("World %i: the spec's tide shape, gap and steady cadence, and the sail on the lock that reaches the target, Helper off and on", (w, levels) => {
    let rose = 0;
    const gaps = new Set<number>();
    for (const level of levels)
      for (const seed of provedCargo.levels[level])
        for (const helper of [false, true]) {
          const seen = levelSeen(realEngine, createCargo3D(level, seed, helper), runOf(level, seed, helper)),
            tides = seen.tides;
          expect(levelTideProblems(level, helper, worldOf(level), tides), `${level}:${seed}`).toEqual([]);
          expect(targetProblems(level, worldOf(level).targets[indexOf(level)], seen), `${level}:${seed}`).toEqual([]);
          rose += tides.length;
          for (const t of tides) gaps.add(t.gap);
        }
    if (w <= 2) expect(rose).toBe(0);
    else {
      // Enough rows rose to measure the cadence again and again, and the random gaps really move.
      expect(rose).toBeGreaterThan(100);
      expect(gaps.size).toBeGreaterThan(w === 5 ? 3 : 4);
    }
  });

  it("measures World 6-8's cadence as 6 loads from start to finish, never dropping to 5", () => {
    const seed = provedCargo.levels["w6-8"][0],
      { tides } = levelSeen(realEngine, createCargo3D("w6-8", seed), runOf("w6-8", seed, false));
    expect(tides.length).toBeGreaterThan(4);
    expect(new Set(tides.map((t) => t.loads))).toEqual(new Set([6]));
  });

  it("fails a tide one load early, one column wider, a shifting gap that moves 1 column, and a tide where the world has none (broken cases)", () => {
    const seen = (level: LevelId, engine: CargoEngine) => {
      const seed = provedCargo.levels[level][0];
      return levelSeen(engine, createCargo3D(level, seed), runOf(level, seed, false)).tides;
    };
    // A load counted twice on the third lock brings w4-5's first tide a load early (the replay still measures the hold).
    const early = tampered("w4-5", (s) => s.loads >= 3, (s) => (s.sinceTide ? { ...s, sinceTide: s.sinceTide + 1 } : s));
    expect(levelTideProblems("w4-5", false, SPEC[3], seen("w4-5", early))).toEqual(["w4-5 Helper off: tide 0 came 8 loads after the one before, spec 9"]);
    // A tide row that rises with one more open cell than the rule.
    const wide = tampered("w3-2", (s) => s.tides >= 1, (s) => {
      const keel = s.board.slice((ROWS - 1) * COLS),
        open = keel.findIndex((p) => p === null),
        next = open + 4 < COLS ? open + 4 : open - 1;
      const board = [...s.board];
      board[(ROWS - 1) * COLS + next] = null;
      return { ...s, board, gap: Math.min(open, next) };
    });
    expect(levelTideProblems("w3-2", false, SPEC[2], seen("w3-2", wide))).toEqual(["w3-2 Helper off: tide 0 is 5 wide, spec 4"]);
    // A shifting gap that moves 1 column on its second rise.
    const lazy = tampered("w5-3", (s) => s.tides >= 2, (s) => {
      const gap = 3,
        board = [...s.board.slice(0, (ROWS - 1) * COLS), ...Array.from({ length: COLS }, (_, c) => (c >= gap && c < gap + 3 ? null : { kind: "crate" as const, value: 1, stuck: true }))];
      return { ...s, board, gap };
    });
    expect(levelTideProblems("w5-3", false, SPEC[4], seen("w5-3", lazy))).toEqual(["w5-3 Helper off: shifting tide 1 opens at column 3, not 4"]);
    // A tide row seen in World 2, which has none.
    expect(levelTideProblems("w2-5", false, SPEC[1], [{ lines: 3, width: 4, gap: 1, stateGap: 1, wellFormed: true, loads: 10 }])).toEqual(["w2-5 Helper off: 1 tide rows rose, spec none"]);
    expect(tideRule("w2-5", 0)).toBeNull();
  });
});

describe("time to act in every world, measured 1 ms at a time (spec floors at World 6's cap)", () => {
  it.each(WORLDS.map((w, i) => [i + 1, w] as const))("World %i: every level keeps the windows above the floors, Helper off and on", (_, levels) => {
    for (const level of levels)
      for (const helper of [false, true]) {
        const w = levelWindows(level, helper);
        expect(windowProblems(level, helper, w)).toEqual([]);
        // Measured windows are exactly the spec's arithmetic for the level's own fall time: rows to fall × fall time + lock delay, in whole ticks.
        const world = worldOf(level),
          fall = (world.fallMs - indexOf(level) * world.stepMs) * (helper ? 1.25 : 1),
          lock = helper ? 750 : 500,
          rows = (n: number) => Math.ceil(n * fall) + lock;
        expect([w.stack, w.mid, w.high, w.highResets, ...w.twoTall], `${level} Helper ${helper}`).toEqual([rows(5), rows(2), lock, 15, rows(2), rows(2), rows(2)]);
      }
  });

  it("measures World 6-8 at the spec's numbers: 2.00 s over the opening stack, 1.10 s mid-stack, 0.50 s plus 15 restarts at the high-water line", () => {
    expect(levelWindows("w6-8", false)).toEqual({ stack: 2000, opening: 2000, mid: 1100, high: 500, highResets: 15, twoTall: [1100, 1100, 1100] });
    expect(levelWindows("w6-8", true)).toEqual({ stack: 2625, opening: 2625, mid: 1500, high: 750, highResets: 15, twoTall: [1500, 1500, 1500] });
    // World 6's own opening hold ends on a left-edge row, so the mast stands over column 0 (col -2), the first of the tallest columns.
    const s = openingPosition("w6-1", false);
    expect(timeToAct(s)).toBe(5 * 328 + 500);
    expect(validCargo3D(levelPosition("w4-2", true, 6, 4, 1))).toBe(true);
  });

  it("fails World 6 when the engine runs its clock a quarter fast (broken case)", () => {
    const hasty: CargoEngine = { ...realEngine, step: (s, input, dt) => realEngine.step(s, input, s.level === "w6-8" ? dt * 1.25 : dt) };
    expect(windowProblems("w6-8", false, levelWindows("w6-8", false, hasty))).toEqual([
      "w6-8 Helper off: a vertical mast over a 5-row stack locks after 1600 ms, floor 2000 ms",
      "w6-8 Helper off: a vertical mast over the opening rows locks after 1600 ms, floor 2000 ms",
      "w6-8 Helper off: a vertical mast mid-stack locks after 880 ms, floor 1100 ms",
      "w6-8 Helper off: a vertical mast at the high-water line locks after 400 ms, floor 500 ms",
      "w6-8 Helper off: 2-tall bundle 0 at the high-water line locks after 880 ms, floor 1100 ms",
      "w6-8 Helper off: 2-tall bundle 1 at the high-water line locks after 880 ms, floor 1100 ms",
      "w6-8 Helper off: 2-tall bundle 2 at the high-water line locks after 880 ms, floor 1100 ms",
    ]);
    expect(windowProblems("w6-8", false, levelWindows("w6-8", false))).toEqual([]);
  });
});

describe("results in the new worlds", () => {
  it("name crates freed wherever opening rows came in, even with no tide", () => {
    const level = "w2-1" as LevelId,
      seed = provedCargo.levels[level][0];
    // A fresh World 2 round already has stuck crates to free.
    expect(createCargo3D(level, seed).board.filter((p) => p?.stuck)).toHaveLength(5);
    const done: CargoState = { ...createCargo3D(level, seed), phase: "over", hearts: 0, rescues: 2 };
    expect(cargoResult(done)?.detail).toBe("0 canoes sailed · 2 rescues · 0 crates freed");
    expect(cargoResult({ ...createCargo3D("w1-1", seed), phase: "over", hearts: 0, rescues: 2 })?.detail).toBe("0 canoes sailed · 2 rescues");
  });
});

describe("the Arcade difficulty table for Canoe Cargo", () => {
  const table = boundaryTables().find((t) => t.game === "canoe-cargo")!;

  it("reads steady fall time, canoes, opening rows and steady tide cadence from the new rules for Worlds 1 to 6", () => {
    expect(table.metrics.map((m) => m.id)).toEqual(["fall", "canoes", "opening", "tide", "sum"]);
    const rows = table.rows.filter((r) => !r.level.startsWith("learn-"));
    expect(rows.map((r) => r.level)).toEqual([...PROVED_LEVELS]);
    rows.forEach((r, i) => {
      const world = SPEC[Math.floor(i / 8)];
      expect(r.values, r.level).toEqual({
        fall: (world.fallMs - (i % 8) * world.stepMs) / 1000,
        canoes: world.targets[i % 8],
        opening: world.opening,
        tide: world.tide ? world.tide.loads[i % 8] : null,
        sum: null,
      });
    });
  });

  it("reads Number Voyage's canoes, one opening row and non-decreasing sums from its new rules, with no fall time or tide", () => {
    const rows = table.rows.filter((r) => r.level.startsWith("learn-"));
    expect(rows.map((r) => [r.level, r.values])).toEqual(
      [9, 9, 12, 12, 15, 15, 18, 21].map((sum, i) => [`learn-${i + 1}`, { fall: null, canoes: [4, 4, 5, 5, 6, 6, 7, 7][i], opening: 1, tide: null, sum }]),
    );
  });

  it("eases only at the three reviewed one-load tide rests, with every target note and Number Voyage's sum note retired", () => {
    expect(boundaryIssues(restBeats)).toEqual([]);
    const own = easings().filter((e) => e.game === "canoe-cargo");
    expect(own.map((e) => `${e.from} → ${e.level} ${e.metric} ${e.before} → ${e.after} ${(((e.after - e.before) / e.before) * 100).toFixed(1)}%`)).toEqual([
      "w3-8 → w4-1 tide 9 → 10 11.1%",
      "w4-8 → w5-1 tide 8 → 9 12.5%",
      "w5-8 → w6-1 tide 7 → 8 14.3%",
    ]);
    // Every Canoe Cargo note is a reviewed rest beat: no easing note is left.
    const notes = restBeats.filter((n) => n.game === "canoe-cargo");
    expect(notes.map((n) => `${n.level} ${n.metric}`)).toEqual(["w4-1 tide", "w5-1 tide", "w6-1 tide"]);
    expect(notes.every((n) => "restBeat" in n && !("owner" in n))).toBe(true);
  });

  it("makes Helper strictly easier on every Helper metric of every level: fall time ×1.25 and 2 more loads between tides", () => {
    expect(table.helper.filter((h) => h.metric === "fall")).toHaveLength(48);
    expect(table.helper.filter((h) => h.metric === "tide")).toHaveLength(32);
    for (const h of table.helper) {
      expect(h.on, `${h.level} ${h.metric}`).toBeGreaterThan(h.off);
      if (h.metric === "fall") expect(h.on).toBeCloseTo(h.off * 1.25, 3);
      else expect(h.on).toBe(h.off + 2);
    }
  });
});
