import { describe, expect, it } from "vitest";
import { bundles } from "../src/arcade/games/canoe-cargo/cargo/bundles";
import { cellsAt, createCargo3D, fits, landingCells, landingRow, spawnRow, type CargoParcel } from "../src/arcade/games/canoe-cargo/cargo/engine";
import { COLS, ROWS } from "../src/arcade/games/canoe-cargo/cargo/tuning";
import { cells, holdOf, msUntil, parcel, position, press, rng } from "./helpers/cargo";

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
    // Turned twice the boom's foot hangs down on the left. A three-high stack under the far end holds
    // the bar up; the foot hangs over two empty cells.
    const s = position({ board: holdOf("....#....", "....#....", "....#...."), piece: { bundle: BOOM, turn: 2 }, col: 2 });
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

describe("where bundles appear", () => {
  // A stack ten high: its top is row 4, the high-water line.
  const highWater = holdOf(...Array(10).fill("########."));

  it("puts every bundle's top parcels on row 0, so a bundle h tall falls 4 − h rows onto the high-water line", () => {
    for (let bundle = 0; bundle < bundles.length; bundle++) {
      const s = position({ board: highWater, piece: { bundle, turn: 0 } }),
        lit = cellsAt(s.piece, s.row, s.col),
        height = new Set(lit.map(([r]) => r)).size;
      expect([s.row, s.col], bundles[bundle].name).toEqual([spawnRow(s.piece), 3]);
      expect(Math.min(...lit.map(([r]) => r)), bundles[bundle].name).toBe(0);
      expect(landingRow(s) - s.row, bundles[bundle].name).toBe(4 - height);
    }
    // A fresh round and every later spawn use the same rule.
    const s = createCargo3D("w1-1", 3);
    expect(Math.min(...cellsAt(s.piece, s.row, s.col).map(([r]) => r))).toBe(0);
  });

  it("gives the 2-tall bundles 1.10 s at the 0.300 s cap (1.50 s with Helper) on the high-water line", () => {
    for (const bundle of [2, 3, 5])
      for (const [helper, ms] of [[false, 1100], [true, 1500]] as const) {
        const s = position({ level: "w6-8", helper, board: highWater, piece: { bundle, turn: 0 } });
        expect(msUntil(s, (x) => x.loads === 1).ms, `${bundles[bundle].name} Helper ${helper}`).toBe(ms);
      }
  });

  it("gives an upright Canoe Mast from row 0 its 2.00 s over W6-8's five opening rows (2.63 s with Helper)", () => {
    const opening = holdOf(...Array(5).fill("########."));
    for (const [helper, ms] of [[false, 2000], [true, 2625]] as const) {
      const s = position({ level: "w6-8", helper, board: opening, piece: { bundle: 4, turn: 1 }, row: 0, col: 1 });
      expect(msUntil(s, (x) => x.loads === 1).ms).toBe(ms);
    }
  });
});
