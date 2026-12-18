import { describe, expect, it } from "vitest";
import { allLevelIds, type LevelId } from "../src/arcade/types";
import { cargoReduce, highWater, tideEvery, validCargo3D, type CargoParcel, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { ENDLESS_TIDES, tideRule } from "../src/arcade/games/canoe-cargo/cargo/pace";
import { COLS, ROWS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { drop, endlessAt, holdOf, land, parcel, press, run } from "./helpers/cargo";

const TWIN = 0;
const empty = () => Array<CargoParcel | null>(COLS * ROWS).fill(null);
/** Row `r` of the hold as text: `x` a stuck crate, `#` a parcel, `.` empty. */
const rowText = (board: readonly (CargoParcel | null)[], r: number) =>
  board.slice(r * COLS, (r + 1) * COLS).map((p) => (p ? (p.stuck ? "x" : "#") : ".")).join("");
/** The gap columns of a tide row. */
const gapOf = (board: readonly (CargoParcel | null)[], r = ROWS - 1) => [...rowText(board, r)].flatMap((ch, c) => (ch === "." ? [c] : []));

/**
 * Endless after `rows` rows, one load short of a tide, with a flat Twin Crate at the left wall that
 * lands on row 13 and sends nothing.
 */
function oneShort(rows: number, helper = false, board = empty()): CargoState {
  const s = endlessAt(rows, 7, helper),
    rule = tideRule("endless", rows)!;
  return { ...s, board, high: highWater(board), sinceTide: tideEvery(rule, helper) - 1, piece: { ...s.piece, bundle: TWIN, turn: 0 }, row: 0, col: 0 };
}

describe("tide rules", () => {
  it("brings no tides to Worlds 1 and 2 or Number Voyage, and one steady rule to each level of Worlds 3 to 6", () => {
    for (const id of allLevelIds) {
      const tidy = id.startsWith("learn-") || id.startsWith("w1-") || id.startsWith("w2-");
      for (const rows of [0, 30, 90]) {
        if (tidy) expect(tideRule(id, rows), id).toBeNull();
        else expect(tideRule(id, rows), id).toEqual(tideRule(id, 0));
      }
    }
    // The measured shapes and cadences are checked against the spec in cargo-worlds.test.ts.
    expect(["w3-1", "w4-1", "w5-1", "w6-1", "w6-8"].map((id) => Object.values(tideRule(id as LevelId, 0)!))).toEqual([[4, false, 12], [2, false, 10], [3, true, 9], [2, false, 8], [2, false, 6]]);
  });

  it("follows Endless's seven tiers: none, wide 4 every 14 and 12, shifting 3 every 11 and 10, narrow 2 every 9 and 8", () => {
    const table = [0, 10, 20, 30, 40, 50, 60, 200].map((rows) => {
      const r = tideRule("endless", rows);
      return r && [r.width, r.shift, r.every, tideEvery(r, true)];
    });
    expect(table).toEqual([null, [4, false, 14, 16], [4, false, 12, 14], [3, true, 11, 13], [3, true, 10, 12], [2, false, 9, 11], [2, false, 8, 10], [2, false, 8, 10]]);
    expect(ENDLESS_TIDES).toHaveLength(7);
    expect([tideRule("endless", 9), tideRule("endless", 19)?.every, tideRule("endless", 59)?.every]).toEqual([null, 14, 9]);
  });
});

describe("a rising tide row", () => {
  it("comes after the cadence's loads and rises when the breath ends, pushing the hold up one row", () => {
    const start = oneShort(10, false, holdOf("....#....")),
      s = press(start, { type: "drop" });
    expect([s.phase, s.tidePending, s.sinceTide, s.tides]).toEqual(["breath", true, 0, 0]);
    expect(validCargo3D(s)).toBe(true);
    // The landed bundle and the parcel under it still sit on the keel row until the breath ends.
    expect(rowText(s.board, 13)).toBe("##..#....");
    const risen = land(s);
    expect([risen.tidePending, risen.tides, risen.phase]).toEqual([false, 1, "play"]);
    expect(rowText(risen.board, 12)).toBe("##..#....");
    expect(rowText(risen.board, 13).replace(/\./g, "")).toBe("xxxxx");
    expect(risen.board.slice(13 * COLS).every((p) => p === null || (p.kind === "crate" && p.stuck && p.value === 1))).toBe(true);
    expect(validCargo3D(risen)).toBe(true);
  });

  it("counts loads, not rows or time: one load short brings nothing", () => {
    const s = oneShort(10);
    const early = press({ ...s, sinceTide: s.sinceTide - 1 }, { type: "drop" });
    expect([early.tidePending, early.sinceTide]).toEqual([false, 13]);
    expect(land(early).tides).toBe(0);
  });

  it("waits two more loads with Helper", () => {
    const helped = oneShort(10, true);
    expect(helped.sinceTide).toBe(15);
    expect(press({ ...helped, sinceTide: 13 }, { type: "drop" }).tidePending).toBe(false);
    expect(press(helped, { type: "drop" }).tidePending).toBe(true);
  });

  it("takes Helper's cadence from the next lock when Helper is switched mid-round", () => {
    // Fourteen loads since the last tide: with Helper's 16 nothing is due, and switching Helper off makes the next lock due.
    const on = { ...oneShort(10, true), sinceTide: 13 };
    expect(press(on, { type: "drop" }).tidePending).toBe(false);
    const off = press(on, { type: "helper", value: false });
    expect([off.sinceTide, validCargo3D(off)]).toEqual([13, true]);
    expect(press(off, { type: "drop" }).tidePending).toBe(true);
    // And switching it on waits the extra two loads.
    const again = press(oneShort(10), { type: "helper", value: true });
    expect(press(again, { type: "drop" }).tidePending).toBe(false);
  });

  it("starts counting only once tides begin", () => {
    const calm = endlessAt(0);
    expect(drop({ ...calm, piece: { ...calm.piece, bundle: TWIN, turn: 0 }, col: 0 }).sinceTide).toBe(0);
  });

  it("never counts the first Deck swap as a load", () => {
    const s = oneShort(10),
      swapped = press(s, { type: "hold" });
    expect([swapped.loads, swapped.sinceTide, swapped.tidePending, swapped.tides, swapped.phase]).toEqual([s.loads, s.sinceTide, false, 0, "play"]);
    // The swapped-in bundle's lock is the load that brings the tide.
    expect(cargoReduce(swapped, { type: "drop" }).tidePending).toBe(true);
  });

  it("puts a wide 4 gap at a random column, covering every column from 0 to 5", () => {
    const gaps = new Set<string>();
    let s = oneShort(10);
    for (let i = 0; i < 80; i++) {
      s = drop({ ...s, board: empty(), high: false, sinceTide: tideEvery(tideRule("endless", 10)!, false) - 1, piece: { ...s.piece, bundle: TWIN, turn: 0 }, row: 0, col: 4 });
      gaps.add(gapOf(s.board).join());
    }
    expect([...gaps].sort()).toEqual(["0,1,2,3", "1,2,3,4", "2,3,4,5", "3,4,5,6", "4,5,6,7", "5,6,7,8"]);
  });

  it("puts a narrow 2 gap at a random column, covering every column from 0 to 7", () => {
    const starts = new Set<number>();
    let s = oneShort(50);
    for (let i = 0; i < 120; i++) {
      s = drop({ ...s, board: empty(), high: false, sinceTide: 8, piece: { ...s.piece, bundle: TWIN, turn: 0 }, row: 0, col: 4 });
      const gap = gapOf(s.board);
      expect(gap).toEqual([gap[0], gap[0] + 1]);
      starts.add(gap[0]);
    }
    expect([...starts].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("moves a shifting 3 gap two columns a rise, wrapping round its seven positions", () => {
    let s = oneShort(30);
    const starts: number[] = [];
    for (let i = 0; i < 8; i++) {
      s = drop({ ...s, board: empty(), high: false, sinceTide: 10, piece: { ...s.piece, bundle: TWIN, turn: 0 }, row: 0, col: 4 });
      const gap = gapOf(s.board);
      expect(gap).toEqual([gap[0], gap[0] + 1, gap[0] + 2]);
      starts.push(gap[0]);
      expect(s.gap).toBe(gap[0]);
    }
    expect(starts).toEqual([2, 4, 6, 1, 3, 5, 0, 2]);
  });

  it("keeps the hold free of full rows: a tide row always has its gap", () => {
    const s = land(press(oneShort(60, false, holdOf("####.####")), { type: "drop" }));
    expect(s.tides).toBe(1);
    expect(validCargo3D(s)).toBe(true);
  });
});

describe("a tide row that would push a parcel over the rim", () => {
  it("fills the hold instead of rising when a parcel sits on row 0, and a Big Wave Rescue cancels the row", () => {
    const board = holdOf("......#..", ...Array(13).fill("........."));
    const s = land(press(oneShort(10, false, board), { type: "drop" }));
    expect([s.phase, s.hearts, s.rescues, s.tides, s.tidePending]).toEqual(["rescue", 2, 1, 0, false]);
    expect(validCargo3D(s)).toBe(true);
  });

  it("rises as usual when the top parcel is on row 1, and lifts it onto row 0", () => {
    const board = holdOf("......#..", ...Array(12).fill("........."));
    const s = land(press(oneShort(10, false, board), { type: "drop" }));
    expect([s.phase, s.tides, rowText(s.board, 0)]).toEqual(["play", 1, "......#.."]);
  });
});

describe("a tide row due when the next bundle has no room", () => {
  const SQUARE = 3;
  /** One load short of a tide, with a Lashed Square next: it needs row 0 and row 1, columns 3 and 4. */
  const squareNext = (board: (CargoParcel | null)[]) => {
    const s = oneShort(10, false, board);
    return { ...s, next: [{ bundle: SQUARE, turn: 0, kind: "taro" as const, value: 1 }, ...s.next.slice(1)] };
  };

  it("fills the hold without rising when the bundle is already blocked, and the rescue cancels the tide", () => {
    // A parcel at row 1, column 3: the square has no room, and rising would lift the parcel onto row 0.
    const start = squareNext(holdOf("...#.....", ...Array(12).fill("........."))),
      s = press(start, { type: "drop" });
    expect([s.phase, s.tidePending]).toEqual(["breath", true]);
    const r = land(s);
    expect([r.phase, r.hearts, r.rescues, r.tides, r.tidePending, r.seed]).toEqual(["rescue", 2, 1, 0, false, s.seed]);
    // The keel row is the dropped bundle's, not a row of stuck crates.
    expect(rowText(r.board, 13)).toBe("##.......");
    expect(validCargo3D(r)).toBe(true);
    const w = press(run(r, 700), { type: "continue" });
    expect([w.phase, w.tides, w.piece.bundle]).toEqual(["play", 0, SQUARE]);
  });

  it("fills the hold without rising when the rise would lift a parcel into the bundle's spot", () => {
    // A parcel at row 2, column 3: the square fits now, but the rise would lift the parcel to row 1.
    const start = squareNext(holdOf("...#.....", ...Array(11).fill("........."))),
      r = land(press(start, { type: "drop" }));
    expect([r.phase, r.rescues, r.tides, r.tidePending]).toEqual(["rescue", 1, 0, false]);
    expect(r.board.slice(13 * COLS).some((p) => p?.stuck)).toBe(false);
    // Without the due tide the same hold has room: the square appears.
    const calm = land(press({ ...start, sinceTide: 0 }, { type: "drop" }));
    expect([calm.phase, calm.piece.bundle, calm.rescues]).toEqual(["play", SQUARE, 0]);
  });

  it("rises as usual when the lifted stack still leaves the bundle room", () => {
    // A parcel at row 2, column 5 rises to row 1, clear of the square.
    const r = land(press(squareNext(holdOf(".....#...", ...Array(11).fill("........."))), { type: "drop" }));
    expect([r.phase, r.tides, r.piece.bundle, rowText(r.board, 1)]).toEqual(["play", 1, SQUARE, ".....#..."]);
  });
});

describe("a Big Wave Rescue on the lock a tide was due", () => {
  it("cancels that tide row: it never rises, and the count starts over", () => {
    // An upright Canoe Mast dropped onto a column filled up to row 2 leaves two cells above the rim.
    const board = holdOf(...Array(12).fill("...#....."));
    const s0 = { ...oneShort(10, false, board), piece: { bundle: 4, turn: 1, kind: "fish" as const, value: 1 }, row: -2, col: 1 };
    expect(validCargo3D(s0)).toBe(true);
    const s = press(s0, { type: "drop" });
    expect([s.phase, s.tidePending, s.sinceTide]).toEqual(["rescue", false, 0]);
    const after = press(run(s, 700), { type: "continue" });
    expect(after.phase).toBe("play");
    // Nothing rises after the rescue, nor on the next lock.
    expect(after.tides).toBe(0);
    const next = land(press(after, { type: "drop" }));
    expect([next.tides, next.sinceTide]).toEqual([0, 1]);
  });
});

describe("the high-water warning", () => {
  it("is on exactly while a settled parcel is in rows 0 to 3", () => {
    expect(highWater(holdOf("....#....", ...Array(9).fill(".........")))).toBe(false);
    expect(highWater(holdOf("....#....", ...Array(10).fill(".........")))).toBe(true);
    expect(highWater(holdOf("#........", ...Array(13).fill(".........")))).toBe(true);
    expect(highWater(empty())).toBe(false);
  });

  it("comes on when a lock or a tide lifts the stack into row 3, and goes off when rows send or a rescue clears the top", () => {
    // A parcel on row 4: the tide lifts it to row 3.
    const lifted = land(press(oneShort(10, false, holdOf("....#....", ...Array(9).fill("........."))), { type: "drop" }));
    expect([lifted.tides, lifted.high]).toEqual([1, true]);
    // A lock that stacks into row 3 turns it on; the bundle on the high side, a full-width send turns it off.
    const tall = holdOf(...Array(10).fill("....#...."));
    const stacked = drop({ ...endlessAt(0), board: tall, high: false, piece: { bundle: 0, turn: 1, kind: "fish", value: 1 }, row: 0, col: 3 });
    expect(stacked.high).toBe(true);
    const sent = drop({ ...endlessAt(0), board: holdOf("....#....", ...Array(10).fill("#######.#")), high: true, piece: { bundle: 4, turn: 1, kind: "fish", value: 1 }, row: -2, col: 5 });
    expect([sent.lines, sent.high]).toEqual([4, false]);
    const rescued = land(press(oneShort(10, false, holdOf("......#..", ...Array(13).fill("........."))), { type: "drop" }));
    expect([rescued.phase, rescued.high]).toEqual(["rescue", false]);
  });

  it("is refused when it disagrees with the hold", () => {
    const s = oneShort(10, false, holdOf("....#....", ...Array(10).fill(".........")));
    expect(validCargo3D(s)).toBe(true);
    expect(validCargo3D({ ...s, high: false })).toBe(false);
    expect(validCargo3D({ ...oneShort(10), high: true })).toBe(false);
  });
});

describe("stuck crates from tides", () => {
  it("count as freed when their row sails", () => {
    let s = land(press(oneShort(10), { type: "drop" }));
    const gap = gapOf(s.board);
    // Keep only the tide row, fill its gap by hand but for one column, then send it with an upright Twin Crate.
    const board = [...empty().slice(COLS), ...s.board.slice(13 * COLS)];
    for (let c = 1; c < gap.length; c++) board[13 * COLS + gap[c]] = parcel();
    s = { ...s, board, piece: { bundle: TWIN, turn: 1, kind: "fish", value: 1 }, row: 0, col: gap[0] - 1 };
    const sent = cargoReduce(s, { type: "drop" });
    expect([sent.lines - s.lines, sent.freed - s.freed]).toEqual([1, COLS - 4]);
  });
});
