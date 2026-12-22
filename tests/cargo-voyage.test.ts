import { describe, expect, it } from "vitest";
import { allLevelIds, type LevelId } from "../src/arcade/types";
import { cargoLevel } from "../src/arcade/games/canoe-cargo/play/choose";
import {
  cargoDone,
  cargoReduce,
  cargoResult,
  cargoStep,
  cellsAt,
  createCargo3D,
  landingRow,
  spawnRow,
  validCargo3D,
  voyageMatched,
  voyageMissed,
  voyageStars,
  type CargoParcel,
  type CargoState,
} from "../src/arcade/games/canoe-cargo/cargo/engine";
import { cargoTarget, fallMs, openingRows, openingValue, tideRule, VOYAGE_SUMS, VOYAGE_TARGETS, voyageSkill, voyageSum } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { cargoHint, cargoRowPreview, reachable, voyagePlacements } from "../src/arcade/games/canoe-cargo/cargo/voyage";
import { BREATH_MS, CLEAR_MS, COLS, RESCUE_MS, RESCUE_ROWS, ROWS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { idx, land, press, rng, run } from "./helpers/cargo";

const VOYAGE = allLevelIds.filter((id) => id.startsWith("learn-"));
const TWIN = 0,
  PLANK = 1,
  MAST = 4;

/** A Number Voyage hold drawn as text, bottom rows last: a digit is a parcel with that number, `x` an opening crate, `.` empty. */
function voyageHold(level: LevelId, ...lines: string[]): (CargoParcel | null)[] {
  const board: (CargoParcel | null)[] = Array(COLS * ROWS).fill(null),
    top = ROWS - lines.length;
  lines.forEach((line, i) =>
    [...line].forEach((ch, c) => {
      if (ch === "x") board[idx(top + i, c)] = { kind: "crate", value: openingValue(level), stuck: true };
      else if (ch !== ".") board[idx(top + i, c)] = { kind: "taro", value: Number(ch), stuck: false };
    }),
  );
  return board;
}
/** A Number Voyage round with a chosen hold and a chosen active bundle at its spawn. */
function voyageAt(level: LevelId, board: (CargoParcel | null)[], bundle: number, value: number, extra: Partial<CargoState> = {}): CargoState {
  const s = createCargo3D(level, 5),
    piece = { ...s.piece, bundle, turn: 0, value };
  return { ...s, board, piece, row: spawnRow(piece), ...extra };
}
/** Stand a straight bundle upright and drop it down column `col`. */
function upright(s: CargoState, bundle: number, col: number): CargoState {
  return cargoReduce({ ...s, piece: { ...s.piece, bundle, turn: 1 }, col: col - (bundle === MAST ? 2 : 1), row: 0 }, { type: "drop" });
}
/** A careless player: drops every bundle where it appears, chooses Continue after a wave, and steps time on. */
function careless(s: CargoState, bundles: number): CargoState {
  for (let i = 0; i < bundles && !cargoDone(s); i++) {
    if (s.phase === "wait") s = press(s, { type: "continue" });
    if (s.phase === "play") s = press(s, { type: "drop" });
    s = cargoStep(s, { type: "tick" }, 1);
    expect(validCargo3D(s)).toBe(true);
  }
  return s;
}

/**
 * The 2D game's opening row for each Number Voyage level, seed 3, measured from its engine before it was
 * retired (CC1.18): the first column of its 4-wide gap, and the number on each of its 5 stuck crates.
 */
const TODAY_OPENING: Record<string, { gap: number; value: number }> = {
  "learn-1": { gap: 1, value: 1 }, "learn-2": { gap: 2, value: 1 }, "learn-3": { gap: 3, value: 1 }, "learn-4": { gap: 4, value: 2 },
  "learn-5": { gap: 5, value: 1 }, "learn-6": { gap: 0, value: 1 }, "learn-7": { gap: 1, value: 2 }, "learn-8": { gap: 2, value: 2 },
};
const todayOpening = (id: string) => Array.from({ length: COLS }, (_, c) => {
  const { gap, value } = TODAY_OPENING[id];
  return c >= gap && c < gap + 4 ? null : { stuck: true, kind: "crate", value };
});

describe("Number Voyage's eight levels", () => {
  it("keeps the ids learn-1 to learn-8, sends 4, 4, 5, 5, 6, 6, 7 and 7 canoes, and asks for the non-decreasing sums 9, 9, 12, 12, 15, 15, 18 and 21", () => {
    expect(VOYAGE).toEqual(Array.from({ length: 8 }, (_, i) => `learn-${i + 1}`));
    expect(VOYAGE.map(cargoTarget)).toEqual([4, 4, 5, 5, 6, 6, 7, 7]);
    expect([...VOYAGE_TARGETS]).toEqual([4, 4, 5, 5, 6, 6, 7, 7]);
    expect(VOYAGE.map(voyageSum)).toEqual([9, 9, 12, 12, 15, 15, 18, 21]);
    expect([...VOYAGE_SUMS]).toEqual([9, 9, 12, 12, 15, 15, 18, 21]);
    VOYAGE_SUMS.forEach((sum, i) => i && expect(sum).toBeGreaterThanOrEqual(VOYAGE_SUMS[i - 1]));
    // The names and ids the levels have always had.
    for (const id of VOYAGE) expect(cargoLevel(id)).toMatchObject({ id, world: "learn", index: Number(id.slice(6)), name: `Number voyage ${id.slice(6)}` });
  });

  it("deals parcels numbered 1, 2 and 3, and nothing else", () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      let s = createCargo3D("learn-4", seed);
      for (let i = 0; i < 12 && s.phase !== "sail"; i++) {
        for (const p of [s.piece, ...s.next]) seen.add(p.value);
        s = land(press(s, { type: "drop" }));
        if (s.phase === "wait") s = press(s, { type: "continue" });
      }
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  it.each(VOYAGE)("%s opens with one row of 5 numbered stuck crates around today's 4-wide gap, numbered from its sum as today's are", (id) => {
    const s = createCargo3D(id, 3),
      keel = s.board.slice((ROWS - 1) * COLS),
      today = todayOpening(id);
    expect(openingRows(id)).toBe(1);
    expect(s.board.slice(0, (ROWS - 1) * COLS).every((p) => p === null)).toBe(true);
    expect(keel.filter(Boolean)).toHaveLength(5);
    const open = keel.flatMap((p, c) => (p ? [] : [c]));
    expect(open[3] - open[0]).toBe(3);
    // The same gap as today's opening row, and today's numbering rule read from the new sum: 1 for sums
    // 9 to 15, 2 for 18 and 21. Only learn-4 differs from today's numbers, as its sum moves from 18 to 12.
    expect(keel.map((p) => p && [p.stuck, p.kind])).toEqual(today.map((p) => p && [p.stuck, p.kind]));
    expect(keel.filter(Boolean).map((p) => p!.value)).toEqual(Array(5).fill(voyageSum(id) >= 18 ? 2 : 1));
    expect(keel.find(Boolean)!.value === today.find(Boolean)!.value).toBe(id !== "learn-4");
  });
});

describe("untimed play with no hearts, no tides and no loss", () => {
  it.each(VOYAGE)("%s: a bundle never falls on its own, Helper off and on, and a soft or hard drop works on demand", (id) => {
    for (const helper of [false, true]) {
      const s = createCargo3D(id, 8, helper);
      expect([fallMs(id, 0), fallMs(id, 40), tideRule(id, 0), tideRule(id, 40), s.hearts]).toEqual([null, null, null, null, 0]);
      const later = run(s, 60000);
      expect([later.row, later.col, later.phase, later.clock, later.grounded]).toEqual([s.row, s.col, "play", 0, 0]);
      expect(later.tick).toBe(60000);
      // Soft drop pulls it down at 20 rows a second (12.5 with Helper).
      const pulled = run(press(s, { type: "soft", value: true }), helper ? 80 : 50);
      expect(pulled.row).toBe(s.row + 1);
      expect(run(press(s, { type: "soft", value: true }), helper ? 79 : 49).row).toBe(s.row);
      // A hard drop lands it at once.
      const dropped = press(s, { type: "drop" });
      expect(dropped.loads).toBe(1);
      expect(dropped.lastDrop?.distance).toBe(landingRow(s) - s.row);
    }
  });

  it("never shows or loses a heart and never ends in a loss, however carelessly it is played", () => {
    for (const id of VOYAGE)
      for (const helper of [false, true]) {
        const s = careless(createCargo3D(id, 21, helper), 160);
        expect(s.hearts, id).toBe(0);
        expect(s.tides).toBe(0);
        expect(["over", "settle", "finished"]).not.toContain(s.phase);
        expect(s.rescues, `${id}: the careless player filled the hold`).toBeGreaterThan(0);
        expect(s.helped).toBe(true);
      }
  });

  it("goes straight back to play after Pause, with no 3, 2, 1 count, from a bundle, a breath and a clear beat", () => {
    const start = createCargo3D("learn-3", 4);
    const board = voyageHold("learn-3", "11111111.");
    const moments: CargoState[] = [
      run(start, 500),
      run(press(start, { type: "drop" }), BREATH_MS / 2),
      run(upright(voyageAt("learn-3", board, TWIN, 2), TWIN, 8), CLEAR_MS / 2),
    ];
    expect(moments.map((s) => s.phase)).toEqual(["play", "breath", "clear"]);
    for (const s of moments) {
      const paused = press(s, { type: "pause" });
      expect(paused.pause).toBe("paused");
      const back = press(run(paused, 5000), { type: "resume" });
      expect(back).toEqual({ ...s, pause: "none", carry: 0 });
      expect(validCargo3D(back)).toBe(true);
      // A Continue press does nothing then: there is no count to start.
      expect(press(back, { type: "continue" })).toEqual(back);
    }
  });
});

describe("sums, canoes, stars and helped", () => {
  it("sails two canoes for a full row that makes the sum and one for a row that misses it, which marks the round helped", () => {
    // learn-1 asks for 9: eight 1s and a 1 make it, eight 1s and a 2 miss it.
    const board = voyageHold("learn-1", "11111111.");
    const match = upright(voyageAt("learn-1", board, TWIN, 1), TWIN, 8);
    expect([match.lines, match.canoes, match.lastBonus, match.helped, voyageMatched(match), voyageMissed(match)]).toEqual([1, 2, 1, false, 1, 0]);
    const miss = upright(voyageAt("learn-1", board, TWIN, 2), TWIN, 8);
    expect([miss.lines, miss.canoes, miss.lastBonus, miss.helped, voyageMatched(miss), voyageMissed(miss)]).toEqual([1, 1, 0, true, 0, 1]);
    expect(validCargo3D(match) && validCargo3D(miss)).toBe(true);
    // The opening row's crates count toward the sum: five 1s and four 1s make 9.
    const opening = createCargo3D("learn-1", 3).board,
      gap = opening.slice((ROWS - 1) * COLS).findIndex((p) => !p);
    const mast = cargoReduce({ ...voyageAt("learn-1", opening, MAST, 1), col: gap }, { type: "drop" });
    expect([mast.lines, mast.canoes, mast.freed, mast.helped]).toEqual([1, 2, 5, false]);
  });

  it("gives 3 stars with no missed row and no wave, 2 with one missed row, and 1 with more or after any wave", () => {
    const at = (lines: number, matched: number, rescues: number) => ({ phase: "cleared" as const, level: "learn-5" as const, lines, canoes: lines + matched, rescues });
    expect(voyageStars(at(3, 3, 0))).toBe(3);
    expect(voyageStars(at(4, 3, 0))).toBe(2);
    expect(voyageStars(at(5, 3, 0))).toBe(1);
    expect(voyageStars(at(3, 3, 1))).toBe(1);
    expect(voyageStars(at(4, 3, 1))).toBe(1);
    expect(voyageStars({ ...at(3, 3, 0), phase: "sail" })).toBe(0);
  });

  it("ends a level once its canoes have sailed, with the stars, helped flag and result line of the round", () => {
    // learn-1 needs 4 canoes: two matching rows.
    const board = voyageHold("learn-1", "11111111.", "11111111.");
    let s = upright(voyageAt("learn-1", board, TWIN, 1), TWIN, 8);
    expect([s.phase, s.canoes]).toEqual(["sail", 4]);
    s = run(s, 1000);
    expect(s.phase).toBe("cleared");
    expect(cargoResult(s)).toMatchObject({ cleared: true, outcome: "cleared", stars: 3, helped: false, detail: "4 canoes sailed · 2 matching sums" });
    // Two rows, one missing the sum: 3 canoes, short of 4, so the round goes on until a third row.
    const mixed = upright(voyageAt("learn-1", board, TWIN, 1, { board: voyageHold("learn-1", "11111111.", "11111112.") }), TWIN, 8);
    expect([mixed.phase, mixed.canoes, mixed.helped]).toEqual(["clear", 3, true]);
    const next = land(mixed),
      won = run(upright({ ...next, board: voyageHold("learn-1", "11111111."), piece: { ...next.piece, value: 1 } }, TWIN, 8), 1000);
    expect([won.phase, won.canoes, won.helped]).toEqual(["cleared", 5, true]);
    expect(cargoResult(won)).toMatchObject({ stars: 2, helped: true, detail: "5 canoes sailed · 2 matching sums" });
  });

  it("keeps Helper's hint from changing stars: the same play earns the same stars with Helper off and on", () => {
    const board = voyageHold("learn-1", "11111111.", "11111111.");
    for (const helper of [false, true]) {
      const s = run(upright(voyageAt("learn-1", board, TWIN, 1, { helper, helped: helper }), TWIN, 8), 1000);
      expect(cargoResult(s)).toMatchObject({ stars: 3, helped: helper });
    }
  });
});

describe('"Tide makes room!"', () => {
  /** learn-2 with column 0 stacked to the rim and every other row one cell short of full, after one matching row has sailed. */
  function brim(extra: Partial<CargoState> = {}): CargoState {
    const lines = Array.from({ length: ROWS - 1 }, (_, r) => (r < 2 ? "2........" : "1111111.1"));
    const board = voyageHold("learn-2", ...lines, "x.xx....x");
    return voyageAt("learn-2", board, PLANK, 3, { high: true, canoes: 2, lines: 1, loads: 3, bestRows: 1, score: 315, lastPoints: 5, token: 4, ...extra });
  }

  it("clears the top rows so rows 0 to 5 are open, keeps canoes and score, marks helped, and waits for Continue", () => {
    const before = brim();
    expect(validCargo3D(before)).toBe(true);
    // Stood upright over column 0, the plank stays above the rim: the hold is full.
    const s = press({ ...before, piece: { ...before.piece, turn: 1 }, row: -3, col: -1 }, { type: "drop" });
    expect([s.phase, s.rescues, s.hearts, s.helped, s.canoes, s.lines]).toEqual(["rescue", 1, 0, true, 2, 1]);
    expect(s.score).toBe(before.score + 5);
    expect(s.board.slice(0, 6 * COLS).every((p) => p === null)).toBe(true);
    expect(validCargo3D(s)).toBe(true);
    const waiting = run(s, RESCUE_MS);
    expect(waiting.phase).toBe("wait");
    // It waits for Continue however long the child takes.
    expect(run(waiting, 30000)).toEqual(waiting);
    const awake = press(waiting, { type: "continue" });
    expect([awake.phase, awake.row, awake.col]).toEqual(["play", waiting.row, waiting.col]);
  });

  it("caps the round at 1 star even when every full row made the sum", () => {
    const s = brim({ canoes: 2, lines: 1, rescues: 1, helped: true });
    expect(voyageMissed(s)).toBe(0);
    expect(voyageStars({ ...s, phase: "cleared", canoes: 4, lines: 2 })).toBe(1);
  });
});

describe("the live row-sum preview (cargoRowPreview)", () => {
  it("shows the touched rows' running totals and spaces left when the bundle completes no row", () => {
    const s = voyageAt("learn-3", voyageHold("learn-3", "123......"), TWIN, 3);
    expect(cargoRowPreview(s)).toEqual([{ row: ROWS - 1, values: [1, 2, 3, 3, 3], sum: 12, missing: 4, complete: false, canoes: 0, match: false }]);
    // Turned upright, the twin touches two rows: two running totals.
    const tall = cargoReduce(s, { type: "rotate" });
    expect(cargoRowPreview(tall).map((r) => [r.row, r.sum, r.missing])).toEqual([
      [ROWS - 2, 3, 8],
      [ROWS - 1, 9, 5],
    ]);
  });

  it("lists every row the bundle completes, up to 4, with exact sums and 2 canoes only where the sum is made", () => {
    // learn-5 asks for 15. Four rows each one cell short: sums 13, 14, 12 and 13 before a 2-mast fills them.
    const board = voyageHold("learn-5", "22222111.", "22222211.", "22221111.", "22222111.");
    const s = { ...voyageAt("learn-5", board, MAST, 2), piece: { bundle: MAST, turn: 1, kind: "fish" as const, value: 2 }, col: 6, row: 0 };
    const preview = cargoRowPreview(s);
    expect(preview.map((r) => [r.row, r.sum, r.missing, r.complete, r.canoes, r.match])).toEqual([
      [ROWS - 4, 15, 0, true, 2, true],
      [ROWS - 3, 16, 0, true, 1, false],
      [ROWS - 2, 14, 0, true, 1, false],
      [ROWS - 1, 15, 0, true, 2, true],
    ]);
    const dropped = cargoReduce(s, { type: "drop" });
    expect([dropped.lastRows, dropped.lastBonus, dropped.canoes]).toEqual([preview.map((r) => r.row), 2, 6]);
  });

  it("agrees with the drop it projects on every bundle of random rounds in every level", () => {
    let checked = 0,
      rescued = 0;
    for (const id of VOYAGE)
      for (let seed = 1; seed <= 6; seed++) {
        const r = rng(seed * 31 + id.length);
        let s = createCargo3D(id, seed);
        for (let i = 0; i < 40 && !cargoDone(s); i++) {
          if (s.phase === "rescue") s = run(s, RESCUE_MS);
          if (s.phase === "wait") s = press(s, { type: "continue" });
          for (let k = r.int(4); k > 0; k--) s = press(s, { type: "rotate" });
          const shift = r.int(9) - 4;
          for (let k = Math.abs(shift); k > 0; k--) s = press(s, { type: shift < 0 ? "left" : "right" });
          const preview = cargoRowPreview(s),
            landing = cellsAt(s.piece, landingRow(s), s.col).filter(([y]) => y >= 0),
            after = press(s, { type: "drop" }),
            complete = preview.filter((p) => p.complete);
          // The rows it lists are the rows the drop fills, or, when it fills none, every row it touches.
          // A lock that ends in a wave still records its rows, canoes and matching rows before the wave.
          expect(complete.map((p) => p.row)).toEqual(after.lastRows);
          if (!complete.length) expect(preview.map((p) => p.row)).toEqual([...new Set(landing.map(([y]) => y))].sort((a, z) => a - z));
          expect(complete.reduce((n, p) => n + p.canoes, 0)).toBe(after.canoes - s.canoes);
          expect(complete.filter((p) => p.match).length).toBe(after.lastBonus);
          if (after.phase === "rescue") {
            // Tide makes room: one more rescue, the round marked helped, the streak reset and the top rows emptied.
            expect([after.rescues, after.helped, after.combo]).toEqual([s.rescues + 1, true, 0]);
            expect(after.board.slice(0, RESCUE_ROWS * COLS).every((p) => p === null)).toBe(true);
            rescued++;
          }
          for (const p of preview) expect(p.sum).toBe(p.values.reduce((n, v) => n + v, 0));
          checked++;
          s = land(after);
        }
      }
    expect(checked).toBeGreaterThan(500);
    // Careless drops fill the hold in some rounds, so the rescue checks above are exercised.
    expect(rescued).toBeGreaterThan(0);
  });

  it("shows nothing while no bundle is there to place, and reads the waiting bundle after a wave", () => {
    const s = createCargo3D("learn-2", 9);
    expect(cargoRowPreview(press(s, { type: "drop" }))).toEqual([]);
    expect(cargoRowPreview({ ...s, phase: "wait" })).toEqual(cargoRowPreview(s));
  });
});

describe("Helper's hint (cargoHint)", () => {
  it("points at a reachable spot that makes the sum when there is one, and the moves reach it", () => {
    // learn-1: the right-hand column is the only spot that fills the row, and a 1-twin makes the sum there.
    const s = voyageAt("learn-1", voyageHold("learn-1", "11111111."), TWIN, 1);
    const hint = cargoHint(s)!;
    expect(hint).toMatchObject({ matches: 1, advances: true, turn: 1 });
    const there = hint.actions.reduce((x, a) => cargoReduce(x, { type: a }), s);
    expect([there.piece.turn, there.col, landingRow(there)]).toEqual([hint.turn, hint.col, hint.row]);
    expect(cellsAt(there.piece, hint.row, hint.col)).toEqual(hint.cells);
    const dropped = cargoReduce(there, { type: "drop" });
    expect([dropped.lastBonus, dropped.helped]).toEqual([1, false]);
  });

  it("never points at a spot that misses the sum or fills the hold, and works toward the sum whenever it can", () => {
    let hints = 0,
      advancing = 0;
    for (const id of VOYAGE)
      for (let seed = 1; seed <= 5; seed++) {
        const r = rng(seed * 7 + id.length);
        let s = createCargo3D(id, seed);
        for (let i = 0; i < 30 && !cargoDone(s); i++) {
          if (s.phase === "rescue") s = run(s, RESCUE_MS);
          if (s.phase === "wait") s = press(s, { type: "continue" });
          const before = JSON.stringify(s),
            hint = cargoHint(s);
          // Reading the hint changes nothing.
          expect(JSON.stringify(s)).toBe(before);
          if (hint) {
            hints++;
            const at = hint.actions.reduce((x, a) => cargoReduce(x, { type: a }), s),
              dropped = cargoReduce(at, { type: "drop" });
            expect(dropped.phase).not.toBe("rescue");
            expect(voyageMissed(dropped)).toBe(voyageMissed(s));
            expect(dropped.lastBonus).toBe(hint.matches);
            // When some placement makes or works toward the sum, the hint is one of those.
            const someAdvance = voyagePlacements(s).some((p) => {
              if (p.after.phase === "rescue" || voyageMissed(p.after) > voyageMissed(s)) return false;
              if (p.after.lastBonus > 0) return true;
              const cells = cellsAt({ ...s.piece, turn: p.turn }, p.row, p.col);
              return [...new Set(cells.map(([y]) => y))].every((y) => {
                if (y < 0) return false;
                const line = s.board.slice(y * COLS, (y + 1) * COLS).filter(Boolean),
                  added = cells.filter(([yy]) => yy === y).length,
                  sum = line.reduce((n, x) => n + x!.value, 0) + added * s.piece.value;
                return reachable(sum, COLS - line.length - added, voyageSum(id));
              });
            });
            expect(hint.advances).toBe(someAdvance);
            if (hint.advances) advancing++;
          }
          // Play on carelessly so the hint meets all sorts of holds.
          const shift = r.int(9) - 4;
          for (let k = Math.abs(shift); k > 0; k--) s = press(s, { type: shift < 0 ? "left" : "right" });
          s = land(press(s, { type: "drop" }));
        }
      }
    expect(hints).toBeGreaterThan(300);
    expect(advancing).toBeGreaterThan(hints / 2);
  });

  it("is the same with Helper off and on, and is null outside Number Voyage or with no bundle in play", () => {
    const s = createCargo3D("learn-6", 12);
    expect(cargoHint({ ...s, helper: true, helped: true })).toEqual(cargoHint(s));
    expect(cargoHint(createCargo3D("w1-1", 12))).toBeNull();
    expect(cargoHint(createCargo3D("endless", 12))).toBeNull();
    expect(cargoHint(press(s, { type: "drop" }))).toBeNull();
    expect(cargoHint(press(s, { type: "pause" }))).toBeNull();
  });
});

describe("learning credit", () => {
  it("credits adding within 10 for sum 9, within 20 for 12 to 18 and within 100 for 21", () => {
    expect(VOYAGE.map(voyageSkill)).toEqual([
      "num.add-within-10",
      "num.add-within-10",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-20",
      "num.add-within-100",
    ]);
    expect(voyageSkill("w1-1")).toBeNull();
    expect(voyageSkill("endless")).toBeNull();
  });
});
