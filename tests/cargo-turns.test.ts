import { describe, expect, it } from "vitest";
import { bundles } from "../src/arcade/games/canoe-cargo/cargo/bundles";
import { cellsAt, validCargo3D, type CargoState } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { holdOf, position, press, run } from "./helpers/cargo";

const MAST = 4,
  PLANK = 1;
const held = (s: CargoState) => cellsAt(s.piece, s.row, s.col);

describe("clockwise turns", () => {
  it("turns every bundle in place in open space, and four turns return it to exactly the same cells", () => {
    for (let bundle = 0; bundle < bundles.length; bundle++) {
      let s = position({ piece: { bundle, turn: 0 }, row: 5, col: 3 });
      const start = held(s);
      for (let t = 1; t <= 4; t++) {
        s = press(s, { type: "rotate" });
        expect([s.row, s.col, s.piece.turn, s.bump], bundles[bundle].name).toEqual([5, 3, t % 4, 0]);
        expect(validCargo3D(s)).toBe(true);
      }
      expect(held(s)).toEqual(start);
    }
  });

  it("turns a bundle 90° about its box centre", () => {
    // The Canoe Mast lies across its 4×4 box's second row and stands in its third column.
    let s = position({ piece: { bundle: MAST, turn: 0 }, row: 5, col: 3 });
    expect(held(s)).toEqual([[6, 3], [6, 4], [6, 5], [6, 6]]);
    s = press(s, { type: "rotate" });
    expect(held(s)).toEqual([[5, 5], [6, 5], [7, 5], [8, 5]]);
  });

  it("nudges off the left wall", () => {
    const s = press(position({ piece: { bundle: MAST, turn: 1 }, row: 4, col: -2 }), { type: "rotate" });
    expect([s.col, s.row, s.bump]).toEqual([0, 4, 0]);
    expect(held(s)).toEqual([[6, 0], [6, 1], [6, 2], [6, 3]]);
  });

  it("nudges off the right wall", () => {
    const s = press(position({ piece: { bundle: MAST, turn: 1 }, row: 4, col: 6 }), { type: "rotate" });
    expect([s.col, s.row, s.bump]).toEqual([5, 4, 0]);
    expect(held(s)).toEqual([[6, 5], [6, 6], [6, 7], [6, 8]]);
  });

  it("nudges up off the floor", () => {
    const s = press(position({ piece: { bundle: PLANK, turn: 0 }, row: 12, col: 3 }), { type: "rotate" });
    expect([s.row, s.col, s.bump]).toEqual([11, 3, 0]);
    expect(held(s)).toEqual([[11, 4], [12, 4], [13, 4]]);
  });

  it("nudges off settled parcels", () => {
    const board = holdOf(..."..#......\n".repeat(9).trim().split("\n"));
    const s = press(position({ board, piece: { bundle: PLANK, turn: 1 }, row: 5, col: 2 }), { type: "rotate" });
    expect([s.row, s.col, s.bump]).toEqual([5, 3, 0]);
    expect(held(s)).toEqual([[6, 3], [6, 4], [6, 5]]);
  });

  it("bumps without moving when every nudge is blocked, on the floor or between parcels", () => {
    const floor = position({ piece: { bundle: MAST, turn: 0 }, row: 12, col: 3 }),
      after = press(floor, { type: "rotate" });
    expect(after).toEqual({ ...floor, bump: 1 });
    const well = holdOf(...Array(8).fill("...#.#..."));
    const inWell = position({ board: well, piece: { bundle: MAST, turn: 1 }, row: 10, col: 2 });
    expect(press(inWell, { type: "rotate" })).toEqual({ ...inWell, bump: 1 });
  });

  it("never restarts the lock delay on a blocked turn, and does on a successful one", () => {
    const well = holdOf(...Array(8).fill("...#.#..."));
    let s = run(position({ board: well, piece: { bundle: MAST, turn: 1 }, row: 10, col: 2 }), 300);
    expect(s.grounded).toBe(300);
    s = press(s, { type: "rotate" });
    expect([s.grounded, s.resets, s.bump]).toEqual([300, 0, 1]);
    s = run(s, 199);
    expect(s.loads).toBe(0);
    s = run(s, 1);
    expect(s.loads).toBe(1);

    let t = run(position({ piece: { bundle: PLANK, turn: 0 }, row: 12, col: 3 }), 300);
    expect(t.grounded).toBe(300);
    t = press(t, { type: "rotate" });
    expect([t.grounded, t.resets, t.bump]).toEqual([0, 1, 0]);
  });
});
