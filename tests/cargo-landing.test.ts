import { describe, expect, it } from "vitest";
import { bundles } from "../src/arcade/games/canoe-cargo/cargo/bundles";
import { cellsAt, fits, landingCells, landingRow, type CargoParcel } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { COLS, ROWS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { cells, holdOf, parcel, position, press, rng } from "./helpers/cargo";

const BASKET = 2,
  BOOM = 5;

describe("the lantern landing light", () => {
  it("lights the bottom rows of a flat floor for every bundle and turn", () => {
    for (let bundle = 0; bundle < bundles.length; bundle++)
      for (let turn = 0; turn < 4; turn++) {
        const s = position({ piece: { bundle, turn } });
        const lit = landingCells(s);
        expect(Math.max(...lit.map(([r]) => r))).toBe(ROWS - 1);
        expect(lit).toEqual(cellsAt(s.piece, landingRow(s), s.col));
      }
  });

  it("follows an overhanging Outrigger Boom onto an uneven stack", () => {
    // A three-high stack under the boom's far end holds the bar up; the foot hangs over two empty cells.
    const s = position({ board: holdOf("....#....", "....#....", "....#...."), piece: { bundle: BOOM, turn: 0 }, col: 2 });
    expect(landingCells(s)).toEqual([[10, 2], [10, 3], [10, 4], [11, 2]]);
  });

  it("follows an overhanging Corner Basket onto an uneven stack", () => {
    // Turned twice the basket is a bar with its foot under the right end; the left end rests on a two-high stack.
    const s = position({ board: holdOf("...#.....", "...#....."), piece: { bundle: BASKET, turn: 2 }, col: 3 });
    expect(landingCells(s)).toEqual([[11, 3], [11, 4], [12, 4]]);
  });

  it("lights exactly the cells a drop fills, on random uneven stacks with overhangs", () => {
    const r = rng(2026);
    let checked = 0;
    for (let n = 0; n < 3000; n++) {
      const board: (CargoParcel | null)[] = Array(COLS * ROWS).fill(null);
      for (let c = 0; c < COLS; c++) {
        const h = r.int(9);
        for (let k = 0; k < h; k++) if (r.next() < 0.85) board[(ROWS - 1 - k) * COLS + c] = parcel();
      }
      for (let row = 0; row < ROWS; row++) if (board.slice(row * COLS, row * COLS + COLS).every(Boolean)) board[row * COLS + r.int(COLS)] = null;
      const bundle = r.int(bundles.length),
        turn = r.int(4),
        col = r.int(COLS + 2) - 2;
      if (!fits(board, { bundle, turn }, 0, col)) continue;
      const s = position({ board, piece: { bundle, turn }, row: 0, col }),
        lit = landingCells(s),
        dropped = press(s, { type: "drop" });
      if (dropped.lastRows.length) continue;
      const added = cells(dropped.board).filter(([y, x]) => !board[y * COLS + x]);
      expect(added).toEqual([...lit].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
      checked++;
    }
    expect(checked).toBeGreaterThan(1500);
  });
});
