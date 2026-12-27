/**
 * Shared fast pure rule primitives for Reef Builder 3D (RB1.08 single-source rule engine).
 *
 * Every live engine path (`clear.ts`, `dealer.ts`, `engine3d.ts`) and the planning bot (`bot.ts`)
 * call these exact functions so there is ONE implementation of:
 * - 64-bit board occupancy masks (coral + rocks) and coral placement legality (`coralFitsOccupancyBits`,
 *   `canPlaceReef3DCoralAt`, `hasLegalReef3DPlacement`);
 * - world/Free Play full-line detection (`hasFullWorldLineBits`) and clearable-line reachability;
 * - Make Ten single-line predicates (`isMakeTenSumPastTarget`, `isMakeTenLineComplete`), open-space
 *   check (`isMakeTenSpaceOpen`), running sums (`makeTenLineSumsFromBoard`), and spot evaluation
 *   (`makeTenSpotStatus`).
 *
 * All lookup tables are deeply frozen at module init (N3); internal tables are unexported.
 * Pure module: zero screen, store, renderer, `choose.ts`, `entry.tsx`, or 2D-game imports;
 * never reads a clock or uses unseeded randomness.
 */
import { BOARD_CELLS, BOARD_SIZE, CORALS, POLYP_INDEX } from "./corals";

/** Internal 256-entry byte popcount lookup table (unexported; never mutated after init). */
const BYTE_POPCOUNT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let x = i;
  let c = 0;
  while (x) {
    c += x & 1;
    x >>>= 1;
  }
  BYTE_POPCOUNT[i] = c;
}

/** Counts set bits in an unsigned 32-bit word. */
export function popcount32(x: number): number {
  return (
    BYTE_POPCOUNT[x & 0xff] +
    BYTE_POPCOUNT[(x >>> 8) & 0xff] +
    BYTE_POPCOUNT[(x >>> 16) & 0xff] +
    BYTE_POPCOUNT[(x >>> 24) & 0xff]
  );
}

/** Precomputed deeply frozen legal on-board placements and 64-bit masks for one coral shape. */
export type CoralBitPlacements = {
  readonly shape: number;
  readonly count: number;
  readonly size: number;
  readonly rows: number;
  readonly cols: number;
  readonly colsSpan: number;
  readonly maxInRow: number;
  readonly maxInCol: number;
  readonly row: readonly number[];
  readonly col: readonly number[];
  readonly space: readonly number[];
  readonly firstCell: readonly number[];
  readonly lo: readonly number[];
  readonly hi: readonly number[];
};

/** Precomputed deeply frozen placement tables for all 14 `CORALS` in canonical `(row, col)` order. */
export const CORAL_BIT_PLACEMENTS: readonly CoralBitPlacements[] = Object.freeze(
  CORALS.map((coral) => {
    const rowCounts = new Map<number, number>();
    const colCounts = new Map<number, number>();
    for (const [r, c] of coral.cells) {
      rowCounts.set(r, (rowCounts.get(r) ?? 0) + 1);
      colCounts.set(c, (colCounts.get(c) ?? 0) + 1);
    }
    const maxInRow = Math.max(...rowCounts.values());
    const maxInCol = Math.max(...colCounts.values());

    const maxRow = BOARD_SIZE - coral.rows;
    const maxCol = BOARD_SIZE - coral.cols;
    const colsSpan = maxCol + 1;
    const count = (maxRow + 1) * colsSpan;
    const rowArr: number[] = [];
    const colArr: number[] = [];
    const spaceArr: number[] = [];
    const firstArr: number[] = [];
    const loArr: number[] = [];
    const hiArr: number[] = [];

    for (let row = 0; row <= maxRow; row++) {
      for (let col = 0; col <= maxCol; col++) {
        let lo = 0;
        let hi = 0;
        let first = -1;
        for (const [dr, dc] of coral.cells) {
          const idx = (row + dr) * BOARD_SIZE + (col + dc);
          if (first < 0) first = idx;
          if (idx < 32) lo |= 1 << idx;
          else hi |= 1 << (idx - 32);
        }
        rowArr.push(row);
        colArr.push(col);
        spaceArr.push(row * BOARD_SIZE + col);
        firstArr.push(first);
        loArr.push(lo >>> 0);
        hiArr.push(hi >>> 0);
      }
    }

    return Object.freeze({
      shape: coral.index,
      count,
      size: coral.size,
      rows: coral.rows,
      cols: coral.cols,
      colsSpan,
      maxInRow,
      maxInCol,
      row: Object.freeze(rowArr),
      col: Object.freeze(colArr),
      space: Object.freeze(spaceArr),
      firstCell: Object.freeze(firstArr),
      lo: Object.freeze(loArr),
      hi: Object.freeze(hiArr),
    });
  }),
);

/** 64-bit occupancy bitmask for an 8×8 reef board (`lo` = rows 0..3, `hi` = rows 4..7). */
export type BoardOccupancyBits = {
  readonly lo: number;
  readonly hi: number;
};

/**
 * Encodes an 8×8 board's occupied cells (`board[i] !== 0`, including coral and `ROCK_VALUE`)
 * plus any explicit `rocks` indices into a 64-bit `(lo, hi)` occupancy pair.
 */
export function boardOccupancyBits(
  board: ArrayLike<number>,
  rocks: readonly number[] = [],
): BoardOccupancyBits {
  let lo = 0;
  let hi = 0;
  const len = Math.min(board.length, BOARD_CELLS);
  for (let i = 0; i < len; i++) {
    if (board[i] !== 0) {
      if (i < 32) lo |= 1 << i;
      else hi |= 1 << (i - 32);
    }
  }
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i];
    if (r >= 0 && r < 32) lo |= 1 << r;
    else if (r >= 32 && r < BOARD_CELLS) hi |= 1 << (r - 32);
  }
  return { lo: lo >>> 0, hi: hi >>> 0 };
}

/**
 * Single canonical placement occupancy check on 64-bit occupancy bits:
 * returns true iff every cell of the placement `(mLo, mHi)` is empty on `(lo, hi)`.
 */
export function coralFitsOccupancyBits(lo: number, hi: number, mLo: number, mHi: number): boolean {
  return (lo & mLo) === 0 && (hi & mHi) === 0;
}

/**
 * Single canonical placement legality check shared by live drops (`resolveDropSpot`),
 * full-reef checks (`settleReef3DDrop`), dimming (`dimmedTraySlots`), the dealer
 * (`proveReef3DTray`), `legalReef3DMoves`, and the planning bot:
 * - Worlds / Free Play (`targetSum === undefined`): `boardOccupancyBits` + `coralFitsOccupancyBits`;
 * - Make Ten Polyp (`targetSum !== undefined && shape === POLYP_INDEX`): `makeTenLineSumsFromBoard`
 *   + `canPlaceMakeTenNumberAt` (`makeTenPlacementStatus` -> `isMakeTenSpaceOpen` + `makeTenSpotStatus`);
 * - Make Ten non-Polyp fallback: `isMakeTenSpaceOpen` + `summarizeMakeTenLine` + `isMakeTenSumPastTarget`.
 */
export function canPlaceReef3DCoralAt(
  board: readonly number[],
  piece: { readonly shape: number; readonly value: number },
  row: number,
  col: number,
  rocks: readonly number[],
  targetSum?: number,
): boolean {
  if (board.length !== BOARD_CELLS) return false;
  if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
  const pl = CORAL_BIT_PLACEMENTS[piece.shape];
  if (!pl) return false;
  if (row < 0 || row > BOARD_SIZE - pl.rows || col < 0 || col > BOARD_SIZE - pl.cols) {
    return false;
  }

  if (targetSum !== undefined) {
    if (piece.shape === POLYP_INDEX) {
      const sums = makeTenLineSumsFromBoard(board, rocks);
      return canPlaceMakeTenNumberAt(board, rocks, sums, row, col, piece.value, targetSum);
    }
    const coral = CORALS[piece.shape];
    const next = [...board];
    const touchedRows = new Set<number>();
    const touchedCols = new Set<number>();
    for (let k = 0; k < coral.cells.length; k++) {
      const [dr, dc] = coral.cells[k];
      const r = row + dr;
      const c = col + dc;
      const idx = r * BOARD_SIZE + c;
      if (!isMakeTenSpaceOpen(board, rocks, idx)) return false;
      next[idx] = piece.value;
      touchedRows.add(r);
      touchedCols.add(c);
    }
    const rockSet = rocks.length > 0 ? new Set<number>(rocks) : null;
    for (const r of touchedRows) {
      if (isMakeTenSumPastTarget(summarizeMakeTenLine(next, rockSet, "row", r).sum, targetSum)) {
        return false;
      }
    }
    for (const c of touchedCols) {
      if (isMakeTenSumPastTarget(summarizeMakeTenLine(next, rockSet, "col", c).sum, targetSum)) {
        return false;
      }
    }
    return true;
  }

  const placementIndex = row * pl.colsSpan + col;
  const occ = boardOccupancyBits(board, rocks);
  return coralFitsOccupancyBits(occ.lo, occ.hi, pl.lo[placementIndex], pl.hi[placementIndex]);
}

/**
 * Single canonical "does any non-null tray piece fit anywhere" check shared by dimming
 * (`dimmedTraySlots`) and full-reef / tide / swap settlement (`settleReef3DDrop`).
 */
export function hasLegalReef3DPlacement(
  board: readonly number[],
  pieces: readonly ({ readonly shape: number; readonly value: number } | null)[],
  rocks: readonly number[],
  targetSum?: number,
): boolean {
  if (board.length !== BOARD_CELLS) return false;

  if (targetSum === undefined) {
    const occ = boardOccupancyBits(board, rocks);
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      if (!piece) continue;
      const pl = CORAL_BIT_PLACEMENTS[piece.shape];
      if (!pl) continue;
      for (let k = 0; k < pl.count; k++) {
        if (coralFitsOccupancyBits(occ.lo, occ.hi, pl.lo[k], pl.hi[k])) return true;
      }
    }
    return false;
  }

  const sums = makeTenLineSumsFromBoard(board, rocks);
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (!piece) continue;
    if (piece.shape === POLYP_INDEX) {
      for (let row = 0; row < BOARD_SIZE; row++) {
        for (let col = 0; col < BOARD_SIZE; col++) {
          if (canPlaceMakeTenNumberAt(board, rocks, sums, row, col, piece.value, targetSum)) {
            return true;
          }
        }
      }
    } else {
      const pl = CORAL_BIT_PLACEMENTS[piece.shape];
      if (!pl) continue;
      for (let k = 0; k < pl.count; k++) {
        if (canPlaceReef3DCoralAt(board, piece, pl.row[k], pl.col[k], rocks, targetSum)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Canonical Worlds / Free Play full-line detector on 64-bit occupancy bits (coral + rocks):
 * returns true iff at least one row or one column has all 8 spaces occupied.
 * Shared by `clearReefLines` (fast early-out) and the planning bot.
 */
export function hasFullWorldLineBits(lo: number, hi: number): boolean {
  if (
    (lo & 0xff) === 0xff ||
    ((lo >>> 8) & 0xff) === 0xff ||
    ((lo >>> 16) & 0xff) === 0xff ||
    ((lo >>> 24) & 0xff) === 0xff ||
    (hi & 0xff) === 0xff ||
    ((hi >>> 8) & 0xff) === 0xff ||
    ((hi >>> 16) & 0xff) === 0xff ||
    ((hi >>> 24) & 0xff) === 0xff
  ) {
    return true;
  }
  const cLo = lo & (lo >>> 8);
  const cHi = hi & (hi >>> 8);
  return ((cLo & (cLo >>> 16)) & (cHi & (cHi >>> 16)) & 0xff) !== 0;
}

/** Column bitmask constants for columns 0..7 in a 32-bit half-board (4 rows). */
const COL_HALF_MASKS = [
  0x01010101,
  0x02020202,
  0x04040404,
  0x08080808,
  0x10101010,
  0x20202020,
  0x40404040,
  0x80808080,
] as const;

export type WorldClearableMask = {
  /** Bitmask of all cells in rows or columns that could complete with `(maxRowAdd, maxColAdd)`. */
  readonly lo: number;
  readonly hi: number;
  readonly rowCount: number;
  readonly colCount: number;
};

/**
 * Exact set of rows and columns on `(lo, hi)` that have enough occupied spaces to possibly
 * complete when adding at most `maxRowAdd` cells in any row and `maxColAdd` cells in any column.
 */
export function worldClearableLineMask(
  lo: number,
  hi: number,
  maxRowAdd: number,
  maxColAdd: number,
): WorldClearableMask {
  const minRow = BOARD_SIZE - maxRowAdd;
  let maskLo = 0;
  let maskHi = 0;
  let rowCount = 0;

  if (BYTE_POPCOUNT[lo & 0xff] >= minRow) {
    maskLo |= 0x000000ff;
    rowCount++;
  }
  if (BYTE_POPCOUNT[(lo >>> 8) & 0xff] >= minRow) {
    maskLo |= 0x0000ff00;
    rowCount++;
  }
  if (BYTE_POPCOUNT[(lo >>> 16) & 0xff] >= minRow) {
    maskLo |= 0x00ff0000;
    rowCount++;
  }
  if (BYTE_POPCOUNT[(lo >>> 24) & 0xff] >= minRow) {
    maskLo |= 0xff000000;
    rowCount++;
  }
  if (BYTE_POPCOUNT[hi & 0xff] >= minRow) {
    maskHi |= 0x000000ff;
    rowCount++;
  }
  if (BYTE_POPCOUNT[(hi >>> 8) & 0xff] >= minRow) {
    maskHi |= 0x0000ff00;
    rowCount++;
  }
  if (BYTE_POPCOUNT[(hi >>> 16) & 0xff] >= minRow) {
    maskHi |= 0x00ff0000;
    rowCount++;
  }
  if (BYTE_POPCOUNT[(hi >>> 24) & 0xff] >= minRow) {
    maskHi |= 0xff000000;
    rowCount++;
  }

  const minCol = BOARD_SIZE - maxColAdd;
  let colCount = 0;
  if (popcount32(lo) + popcount32(hi) >= minCol) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const a = (lo >>> c) & 0x01010101;
      const b = (hi >>> c) & 0x01010101;
      const occ =
        (a & 1) +
        ((a >>> 8) & 1) +
        ((a >>> 16) & 1) +
        ((a >>> 24) & 1) +
        (b & 1) +
        ((b >>> 8) & 1) +
        ((b >>> 16) & 1) +
        ((b >>> 24) & 1);
      if (occ >= minCol) {
        const colMask = COL_HALF_MASKS[c];
        maskLo |= colMask;
        maskHi |= colMask;
        colCount++;
      }
    }
  }

  return { lo: maskLo >>> 0, hi: maskHi >>> 0, rowCount, colCount };
}

/** Fast necessary condition: true iff at least one row or column can complete with `(maxRowAdd, maxColAdd)`. */
export function canWorldLineCompleteBits(
  lo: number,
  hi: number,
  maxRowAdd: number,
  maxColAdd: number,
): boolean {
  const minRow = BOARD_SIZE - maxRowAdd;
  if (
    BYTE_POPCOUNT[lo & 0xff] >= minRow ||
    BYTE_POPCOUNT[(lo >>> 8) & 0xff] >= minRow ||
    BYTE_POPCOUNT[(lo >>> 16) & 0xff] >= minRow ||
    BYTE_POPCOUNT[(lo >>> 24) & 0xff] >= minRow ||
    BYTE_POPCOUNT[hi & 0xff] >= minRow ||
    BYTE_POPCOUNT[(hi >>> 8) & 0xff] >= minRow ||
    BYTE_POPCOUNT[(hi >>> 16) & 0xff] >= minRow ||
    BYTE_POPCOUNT[(hi >>> 24) & 0xff] >= minRow
  ) {
    return true;
  }
  const minCol = BOARD_SIZE - maxColAdd;
  if (popcount32(lo) + popcount32(hi) < minCol) return false;
  for (let c = 0; c < BOARD_SIZE; c++) {
    const a = (lo >>> c) & 0x01010101;
    const b = (hi >>> c) & 0x01010101;
    const occ =
      (a & 1) +
      ((a >>> 8) & 1) +
      ((a >>> 16) & 1) +
      ((a >>> 24) & 1) +
      (b & 1) +
      ((b >>> 8) & 1) +
      ((b >>> 16) & 1) +
      ((b >>> 24) & 1);
    if (occ >= minCol) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Make Ten shared single-line predicates, open-space check, and running sums
// ---------------------------------------------------------------------------

/** Single canonical Make Ten past-target predicate shared by engine, dealer and bot. */
export function isMakeTenSumPastTarget(sum: number, targetSum: number): boolean {
  return sum > targetSum;
}

/** Single canonical Make Ten line-clear predicate shared by `clearReefLines`, `engine3d.ts`, dealer and bot. */
export function isMakeTenLineComplete(count: number, sum: number, targetSum: number): boolean {
  return count >= 2 && sum === targetSum;
}

/** Single canonical Make Ten open non-rock space check shared by engine, dealer and bot. */
export function isMakeTenSpaceOpen(
  board: ArrayLike<number>,
  rocks: readonly number[],
  index: number,
): boolean {
  if (board[index] !== 0) return false;
  if (rocks.length === 0) return true;
  for (let i = 0; i < rocks.length; i++) {
    if (rocks[i] === index) return false;
  }
  return true;
}

/** Summary of one Make Ten row or column computed by `summarizeMakeTenLine`. */
export type MakeTenLineSummary = {
  readonly sum: number;
  readonly count: number;
  readonly cells: number[];
  readonly values: number[];
};

/** Optional single-cell overlay (used by hover sum bubbles without copying the board). */
export type MakeTenLineOverlay = {
  readonly row: number;
  readonly col: number;
  readonly value: number;
};

/**
 * Single canonical Make Ten line-sum function shared by `makeTenLineSumsFromBoard`,
 * `clearReefLines`, `computeMakeTenLineSum`, and non-Polyp `canPlaceReef3DCoralAt`.
 * Sums all positive non-rock numbers on one row or column (`0..7`).
 */
export function summarizeMakeTenLine(
  board: ArrayLike<number>,
  rockSet: ReadonlySet<number> | null,
  axis: "row" | "col",
  index: number,
  overlay?: MakeTenLineOverlay,
): MakeTenLineSummary {
  const cells: number[] = [];
  const values: number[] = [];
  let sum = 0;

  if (board.length === BOARD_CELLS) {
    for (let i = 0; i < BOARD_SIZE; i++) {
      const r = axis === "row" ? index : i;
      const c = axis === "row" ? i : index;
      const idx = r * BOARD_SIZE + c;
      let val: number;
      if (overlay && r === overlay.row && c === overlay.col) {
        val = overlay.value;
      } else if (rockSet?.has(idx)) {
        val = 0;
      } else {
        val = board[idx];
      }
      if (val > 0) {
        cells.push(idx);
        values.push(val);
        sum += val;
      }
    }
  }

  return { sum, count: cells.length, cells, values };
}

/** Mutable running row/column non-rock sums and number counts for Make Ten boards. */
export type MakeTenLineSums = {
  readonly rowSum: Int8Array;
  readonly colSum: Int8Array;
  readonly rowCnt: Int8Array;
  readonly colCnt: Int8Array;
};

/** Computes Make Ten running row/column sums and counts via `summarizeMakeTenLine`. */
export function makeTenLineSumsFromBoard(
  board: readonly number[],
  rocks: readonly number[] = [],
): MakeTenLineSums {
  const rowSum = new Int8Array(BOARD_SIZE);
  const colSum = new Int8Array(BOARD_SIZE);
  const rowCnt = new Int8Array(BOARD_SIZE);
  const colCnt = new Int8Array(BOARD_SIZE);
  if (board.length !== BOARD_CELLS) {
    return { rowSum, colSum, rowCnt, colCnt };
  }
  const rockSet = rocks.length > 0 ? new Set<number>(rocks) : null;
  for (let i = 0; i < BOARD_SIZE; i++) {
    const r = summarizeMakeTenLine(board, rockSet, "row", i);
    rowSum[i] = r.sum;
    rowCnt[i] = r.count;
    const c = summarizeMakeTenLine(board, rockSet, "col", i);
    colSum[i] = c.sum;
    colCnt[i] = c.count;
  }
  return { rowSum, colSum, rowCnt, colCnt };
}

/**
 * Outcome of testing a Make Ten Polyp `value` on an open non-rock space `(row, col)`:
 * - `"past-ten"`: row or column sum would exceed `targetSum` (illegal refusal);
 * - `"clears"`: legal and completes row and/or column to `targetSum` with `>= 2` numbers;
 * - `"fits"`: legal without completing any line.
 */
export type MakeTenSpotStatus = "past-ten" | "clears" | "fits";

/** Outcome of testing a Make Ten Polyp `value` at `(row, col)`, including occupied/rock spaces (`"blocked"`). */
export type MakeTenPlacementStatus = "blocked" | MakeTenSpotStatus;

/** Canonical Make Ten single-space legality and 10-line clear check, shared by engine, dealer and bot. */
export function makeTenSpotStatus(
  sums: MakeTenLineSums,
  row: number,
  col: number,
  value: number,
  targetSum: number,
): MakeTenSpotStatus {
  const nextRowSum = sums.rowSum[row] + value;
  if (isMakeTenSumPastTarget(nextRowSum, targetSum)) return "past-ten";
  const nextColSum = sums.colSum[col] + value;
  if (isMakeTenSumPastTarget(nextColSum, targetSum)) return "past-ten";
  const rowClears = isMakeTenLineComplete(sums.rowCnt[row] + 1, nextRowSum, targetSum);
  const colClears = isMakeTenLineComplete(sums.colCnt[col] + 1, nextColSum, targetSum);
  return rowClears || colClears ? "clears" : "fits";
}

/**
 * Single canonical Make Ten single-number placement check combining `isMakeTenSpaceOpen` and
 * `makeTenSpotStatus`. Shared by the live drop (`canPlaceReef3DCoralAt`), dimming & full-reef
 * checks (`hasLegalReef3DPlacement`), `legalReef3DMoves`, the dealer (`proveReef3DTray`,
 * `makeTenFinishingValues`), and the planning bot (`bot.ts`).
 */
export function makeTenPlacementStatus(
  board: ArrayLike<number>,
  rocks: readonly number[],
  sums: MakeTenLineSums,
  row: number,
  col: number,
  value: number,
  targetSum: number,
): MakeTenPlacementStatus {
  if (!isMakeTenSpaceOpen(board, rocks, (row << 3) + col)) return "blocked";
  return makeTenSpotStatus(sums, row, col, value, targetSum);
}

/** Single canonical Make Ten number-fit check (true iff space is open and does not exceed `targetSum`). */
export function canPlaceMakeTenNumberAt(
  board: ArrayLike<number>,
  rocks: readonly number[],
  sums: MakeTenLineSums,
  row: number,
  col: number,
  value: number,
  targetSum: number,
): boolean {
  const status = makeTenPlacementStatus(board, rocks, sums, row, col, value, targetSum);
  return status === "fits" || status === "clears";
}

/** Bitmask of rows (`rowMask`, bits 0..7) and cols (`colMask`, bits 0..7) that `value` could complete. */
export type MakeTenClearableLines = {
  readonly rowMask: number;
  readonly colMask: number;
  readonly rowCount: number;
  readonly colCount: number;
  readonly cellLo: number;
  readonly cellHi: number;
};

/** Exact rows, columns and 64-bit cell mask that a single Make Ten number `value` could complete. */
export function makeTenClearableLinesForValue(
  sums: MakeTenLineSums,
  value: number,
  targetSum: number,
): MakeTenClearableLines {
  let rowMask = 0;
  let colMask = 0;
  let rowCount = 0;
  let colCount = 0;
  let cellLo = 0;
  let cellHi = 0;

  for (let i = 0; i < BOARD_SIZE; i++) {
    if (isMakeTenLineComplete(sums.rowCnt[i] + 1, sums.rowSum[i] + value, targetSum)) {
      rowMask |= 1 << i;
      rowCount++;
      if (i < 4) cellLo |= 0xff << (i << 3);
      else cellHi |= 0xff << ((i - 4) << 3);
    }
    if (isMakeTenLineComplete(sums.colCnt[i] + 1, sums.colSum[i] + value, targetSum)) {
      colMask |= 1 << i;
      colCount++;
      const cm = COL_HALF_MASKS[i];
      cellLo |= cm;
      cellHi |= cm;
    }
  }
  return { rowMask, colMask, rowCount, colCount, cellLo: cellLo >>> 0, cellHi: cellHi >>> 0 };
}

/** Returns true iff placing `value` on some row or column of `sums` could complete `targetSum`. */
export function canMakeTenValueClear(
  sums: MakeTenLineSums,
  value: number,
  targetSum: number,
): boolean {
  for (let i = 0; i < BOARD_SIZE; i++) {
    if (
      isMakeTenLineComplete(sums.rowCnt[i] + 1, sums.rowSum[i] + value, targetSum) ||
      isMakeTenLineComplete(sums.colCnt[i] + 1, sums.colSum[i] + value, targetSum)
    ) {
      return true;
    }
  }
  return false;
}

/** Pair clearability breakdown for two Make Ten numbers `(v1, v2)` on `sums`. */
export type MakeTenPairClearInfo = {
  /** True iff at least one currently non-empty row or column can be completed by `v1`, `v2`, or `v1 + v2`. */
  readonly existingClearable: boolean;
  /** True iff `v1 + v2` alone completes an empty line to `targetSum`. */
  readonly pairCompletesEmpty: boolean;
};

/**
 * Classifies how two Make Ten numbers `(v1, v2)` could complete `targetSum` on `sums`,
 * using the single canonical `isMakeTenLineComplete` predicate.
 */
export function makeTenPairClearInfo(
  sums: MakeTenLineSums,
  v1: number,
  v2: number,
  targetSum: number,
): MakeTenPairClearInfo {
  const both = v1 + v2;
  const pairCompletesEmpty = isMakeTenLineComplete(2, both, targetSum);
  let existingClearable = false;
  for (let i = 0; i < BOARD_SIZE; i++) {
    const rc = sums.rowCnt[i];
    if (rc >= 1) {
      const rs = sums.rowSum[i];
      if (
        isMakeTenLineComplete(rc + 1, rs + v1, targetSum) ||
        isMakeTenLineComplete(rc + 1, rs + v2, targetSum) ||
        (rc <= BOARD_SIZE - 2 && isMakeTenLineComplete(rc + 2, rs + both, targetSum))
      ) {
        existingClearable = true;
        break;
      }
    }
    const cc = sums.colCnt[i];
    if (cc >= 1) {
      const cs = sums.colSum[i];
      if (
        isMakeTenLineComplete(cc + 1, cs + v1, targetSum) ||
        isMakeTenLineComplete(cc + 1, cs + v2, targetSum) ||
        (cc <= BOARD_SIZE - 2 && isMakeTenLineComplete(cc + 2, cs + both, targetSum))
      ) {
        existingClearable = true;
        break;
      }
    }
  }
  return { existingClearable, pairCompletesEmpty };
}

/** Returns true iff placing `v1` and/or `v2` could complete `targetSum` on any row or column of `sums`. */
export function canMakeTenPairClear(
  sums: MakeTenLineSums,
  v1: number,
  v2: number,
  targetSum: number,
): boolean {
  const info = makeTenPairClearInfo(sums, v1, v2, targetSum);
  return info.pairCompletesEmpty || info.existingClearable;
}

/**
 * Exact 64-bit mask of cells belonging to any row or column that a pair `(v1, v2)` could complete
 * on `sums` (either alone or together). When `v1 + v2 === targetSum`, any empty line with `>= 2`
 * open spaces can be completed, so the full board mask is returned.
 */
export function makeTenPairClearableCellMask(
  sums: MakeTenLineSums,
  v1: number,
  v2: number,
  targetSum: number,
): BoardOccupancyBits {
  if (isMakeTenLineComplete(2, v1 + v2, targetSum)) {
    return { lo: 0xffffffff, hi: 0xffffffff };
  }
  const both = v1 + v2;
  let cellLo = 0;
  let cellHi = 0;
  for (let i = 0; i < BOARD_SIZE; i++) {
    const rs = sums.rowSum[i];
    const rc = sums.rowCnt[i];
    if (
      isMakeTenLineComplete(rc + 1, rs + v1, targetSum) ||
      isMakeTenLineComplete(rc + 1, rs + v2, targetSum) ||
      (rc <= BOARD_SIZE - 2 && isMakeTenLineComplete(rc + 2, rs + both, targetSum))
    ) {
      if (i < 4) cellLo |= 0xff << (i << 3);
      else cellHi |= 0xff << ((i - 4) << 3);
    }
    const cs = sums.colSum[i];
    const cc = sums.colCnt[i];
    if (
      isMakeTenLineComplete(cc + 1, cs + v1, targetSum) ||
      isMakeTenLineComplete(cc + 1, cs + v2, targetSum) ||
      (cc <= BOARD_SIZE - 2 && isMakeTenLineComplete(cc + 2, cs + both, targetSum))
    ) {
      const cm = COL_HALF_MASKS[i];
      cellLo |= cm;
      cellHi |= cm;
    }
  }
  return { lo: cellLo >>> 0, hi: cellHi >>> 0 };
}
