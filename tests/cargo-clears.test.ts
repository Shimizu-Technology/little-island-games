import { describe, expect, it } from "vitest";
import { cargoResult, lockPoints, validCargo3D, type CargoParcel, type CargoPiece, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { COLS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { cells, holdOf, land, position, press } from "./helpers/cargo";

const TWIN = 0,
  PLANK = 1,
  MAST = 4;
const piece = (bundle: number): CargoPiece => ({ bundle, turn: 0, kind: "taro", value: 1 });
/** Stand a straight bundle upright, drop it down column `col` and run its beat out. */
function dropUpright(s: CargoState, bundle: number, col: number): CargoState {
  const s0 = { ...s, piece: { ...s.piece, bundle, turn: 1 }, col: col - (bundle === MAST ? 2 : 1), row: 0 };
  expect(validCargo3D(s0)).toBe(true);
  return land(press(s0, { type: "drop" }));
}
const picture = (board: readonly (CargoParcel | null)[]) =>
  Array.from({ length: 14 }, (_, r) => board.slice(r * COLS, r * COLS + COLS).map((p) => (p ? "#" : ".")).join(""));

describe("sending rows", () => {
  it("sends one row and drops the rest down", () => {
    const s = dropUpright(position({ board: holdOf("########.") }), TWIN, 8);
    expect(s.lastRows).toEqual([13]);
    expect(cells(s.board)).toEqual([[13, 8]]);
    expect([s.lines, s.canoes, s.bestRows, s.combo, s.lastPoints, s.score]).toEqual([1, 1, 1, 1, 105, 105]);
  });

  it("sends two touching rows", () => {
    const s = dropUpright(position({ board: holdOf("########.", "########.") }), MAST, 8);
    expect(s.lastRows).toEqual([12, 13]);
    expect(cells(s.board)).toEqual([[12, 8], [13, 8]]);
    expect([s.lines, s.bestRows, s.lastPoints]).toEqual([2, 2, 285]);
  });

  it("sends two rows apart and collapses the row between them", () => {
    const s = dropUpright(position({ board: holdOf("########.", "#######..", "########.") }), PLANK, 8);
    expect(s.lastRows).toEqual([11, 13]);
    expect(picture(s.board).slice(12)).toEqual([".........", "#######.#"]);
    expect([s.lines, s.bestRows, s.lastPoints]).toEqual([2, 2, 285]);
  });

  it("sends three rows apart and keeps every other cell in order", () => {
    const s = dropUpright(position({ board: holdOf("..#......", "########.", "########.", "#.#####..", "########.") }), MAST, 8);
    expect(s.lastRows).toEqual([10, 11, 13]);
    expect(picture(s.board).slice(11)).toEqual([".........", "..#......", "#.#####.#"]);
    expect([s.lines, s.bestRows, s.lastPoints]).toEqual([3, 3, 425]);
  });

  it("sends four rows at once with one Canoe Mast", () => {
    const s = dropUpright(position({ board: holdOf("########.", "########.", "########.", "########.") }), MAST, 8);
    expect(s.lastRows).toEqual([10, 11, 12, 13]);
    expect(cells(s.board)).toEqual([]);
    expect([s.lines, s.canoes, s.bestRows, s.lastPoints]).toEqual([4, 4, 4, 565]);
    expect(cargoResult(s)).toBeNull();
  });

  it("counts stuck crates freed by a row", () => {
    const s = dropUpright(position({ board: holdOf("xxxx####.") }), TWIN, 8);
    expect([s.freed, s.lines]).toEqual([4, 1]);
  });

  it("grows a streak over back-to-back sends and ends it on a lock that sends nothing", () => {
    let s: CargoState = { ...position({ board: holdOf("#######..", "#######.#") }), next: [piece(TWIN), piece(PLANK)] };
    s = dropUpright(s, TWIN, 7);
    expect([s.combo, s.lastPoints, s.score]).toEqual([1, 105, 105]);
    s = dropUpright(s, TWIN, 8);
    expect([s.combo, s.lastPoints, s.score]).toEqual([2, 145, 250]);
    s = dropUpright(s, PLANK, 0);
    expect([s.combo, s.lastPoints, s.score, s.bestRows]).toEqual([0, 5, 255, 1]);
  });

  it("follows the score formula for every row count, bonus and streak, capped at 99,999,999", () => {
    for (let rows = 0; rows <= 4; rows++)
      for (let bonus = 0; bonus <= rows; bonus++)
        for (let combo = rows ? 1 : 0; combo <= (rows ? 6 : 0); combo++)
          expect(lockPoints(rows, bonus, combo)).toBe(rows * 100 + bonus * 100 + Math.max(0, combo - 1) * 40 + (rows > 1 ? rows * 40 : 0) + 5);
    // Endless, so nine canoes already sailed do not end the round.
    const near = { ...position({ level: "endless", board: holdOf("########.", "########.", "########.", "########.") }), score: 99999900, loads: 9, lines: 9, canoes: 9, bestRows: 1, lastPoints: 5, token: 10 };
    const s = dropUpright(near, MAST, 8);
    expect([s.score, s.lastPoints]).toEqual([99999999, 565]);
    expect(validCargo3D(s)).toBe(true);
  });

  it("sails a Number Voyage row twice when it matches the target sum, once when it misses", () => {
    const board = holdOf("########.");
    // learn-1 asks for 9: eight 1-parcels plus a 1 match; eight 1-parcels plus a 2 miss.
    const match = dropUpright({ ...position({ level: "learn-1", board }), piece: { ...piece(TWIN), value: 1 } }, TWIN, 8);
    expect([match.lines, match.canoes, match.lastBonus, match.lastPoints]).toEqual([1, 2, 1, 205]);
    const miss = dropUpright({ ...position({ level: "learn-1", board }), piece: { ...piece(TWIN), value: 2 } }, TWIN, 8);
    expect([miss.lines, miss.canoes, miss.lastBonus, miss.lastPoints]).toEqual([1, 1, 0, 105]);
  });
});

describe("a full hold", () => {
  it("is not full when the bundle's own rows make room for the cells above the rim", () => {
    const board = holdOf(...Array(3).fill("####.####"), "########.", ...Array(10).fill("........."));
    let s = position({ board, piece: { bundle: MAST, turn: 1 }, row: -1, col: 2 });
    expect(validCargo3D(s)).toBe(true);
    s = press(s, { type: "drop" });
    expect([s.phase, s.hearts, s.rescues]).toEqual(["clear", 3, 0]);
    expect(land(s).phase).toBe("play");
    expect(s.lastRows).toEqual([0, 1, 2]);
    expect(picture(s.board).slice(0, 4)).toEqual([".........", ".........", "....#....", "########."]);
  });

  it("is full when a cell is still above the rim after the rows clear, and a heart pays for a Big Wave Rescue", () => {
    const board = holdOf("...#.#...", "####.####", "########.", ...Array(11).fill("........."));
    let s = position({ board, piece: { bundle: MAST, turn: 1 }, row: -2, col: 2 });
    expect(validCargo3D(s)).toBe(true);
    s = press(s, { type: "drop" });
    expect([s.phase, s.lastRows, s.lines, s.loads, s.hearts, s.rescues]).toEqual(["rescue", [1], 1, 1, 2, 1]);
    expect(validCargo3D(s)).toBe(true);
    expect(cargoResult(s)).toBeNull();
  });

  it("is full when the next bundle cannot fit where it appears", () => {
    const board = holdOf(..."###.#####\n".repeat(13).trim().split("\n"), ".........");
    let s = position({ board, piece: { bundle: TWIN, turn: 0 }, row: 13, col: 0 });
    expect(validCargo3D(s)).toBe(true);
    s = press(s, { type: "drop" });
    expect(s.phase).toBe("breath");
    s = land(s);
    expect([s.phase, s.hearts, s.rescues, s.token]).toEqual(["rescue", 2, 1, 1]);
    expect(validCargo3D(s)).toBe(true);
  });
});
