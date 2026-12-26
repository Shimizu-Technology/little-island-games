/**
 * Shared fast pure rule primitives for Reef Builder 3D (RB1.08 B2 single-source rule engine).
 *
 * Both the core engine (`clear.ts`, `engine3d.ts`, `dealer.ts`) and the planning bot (`bot.ts`)
 * call these exact functions so there is only ONE implementation of:
 * - 64-bit board occupancy masks (coral + rocks) and bitmask coral placement legality;
 * - world/Free Play full-line detection and line-completion reachability masks;
 * - Make Ten running row/column sums, past-ten refusal detection, and 10-line clear detection.
 *
 * Pure module: zero screen, store, renderer, `choose.ts`, `entry.tsx`, or 2D-game imports;
 * never reads a clock or uses unseeded randomness.
 */
import { BOARD_CELLS, BOARD_SIZE, CORALS } from "./corals";

/** 256-entry byte popcount lookup table for 8-bit row/column occupancy counts. */
export const BYTE_POPCOUNT = new Uint8Array(256);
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

/** Precomputed legal on-board placements and 64-bit occupancy masks for one coral shape. */
export type CoralBitPlacements = {
  readonly shape: number;
  readonly count: number;
  readonly size: number;
  readonly rows: number;
  readonly cols: number;
  readonly maxInRow: number;
  readonly maxInCol: number;
  readonly row: Uint8Array;
  readonly col: Uint8Array;
  readonly space: Uint8Array;
  readonly firstCell: Uint8Array;
  readonly lo: Uint32Array;
  readonly hi: Uint32Array;
};

/** Precomputed placement tables for all 14 `CORALS` in canonical `(row, col)` order. */
export const CORAL_BIT_PLACEMENTS: readonly CoralBitPlacements[] = CORALS.map((coral) => {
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
  const count = (maxRow + 1) * (maxCol + 1);
  const rowArr = new Uint8Array(count);
  const colArr = new Uint8Array(count);
  const spaceArr = new Uint8Array(count);
  const firstArr = new Uint8Array(count);
  const loArr = new Uint32Array(count);
  const hiArr = new Uint32Array(count);

  let k = 0;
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
      rowArr[k] = row;
      colArr[k] = col;
      spaceArr[k] = row * BOARD_SIZE + col;
      firstArr[k] = first;
      loArr[k] = lo >>> 0;
      hiArr[k] = hi >>> 0;
      k++;
    }
  }

  return {
    shape: coral.index,
    count,
    size: coral.size,
    rows: coral.rows,
    cols: coral.cols,
    maxInRow,
    maxInCol,
    row: rowArr,
    col: colArr,
    space: spaceArr,
    firstCell: firstArr,
    lo: loArr,
    hi: hiArr,
  };
});

/** 64-bit occupancy bitmask for an 8×8 reef board (`lo` = rows 0..3, `hi` = rows 4..7). */
export type BoardOccupancyBits = {
  readonly lo: number;
  readonly hi: number;
};

/**
 * Encodes an 8×8 board's occupied cells (`board[i] > 0`, including coral and `ROCK_VALUE`)
 * plus any explicit `rocks` indices into a 64-bit `(lo, hi)` occupancy pair.
 */
export function boardOccupancyBits(
  board: readonly number[],
  rocks: readonly number[] = [],
): BoardOccupancyBits {
  let lo = 0;
  let hi = 0;
  const len = Math.min(board.length, BOARD_CELLS);
  for (let i = 0; i < len; i++) {
    if (board[i] > 0) {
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
 * Canonical Worlds / Free Play placement check on 64-bit occupancy bits:
 * returns true iff every cell of the placement `(mLo, mHi)` is empty on `(lo, hi)`.
 */
export function coralFitsOccupancyBits(lo: number, hi: number, mLo: number, mHi: number): boolean {
  return (lo & mLo) === 0 && (hi & mHi) === 0;
}

/**
 * Canonical Worlds / Free Play board-array fit check at integer `(row, col)` (equivalent to
 * `canPlaceCoralAt` when `targetSum` is undefined and rocks hold `ROCK_VALUE > 0`).
 */
export function coralFitsWorldBoard(
  board: readonly number[],
  shape: number,
  row: number,
  col: number,
): boolean {
  const coral = CORALS[shape];
  if (!coral || board.length !== BOARD_CELLS) return false;
  if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
  if (row < 0 || row > BOARD_SIZE - coral.rows || col < 0 || col > BOARD_SIZE - coral.cols) {
    return false;
  }
  for (let k = 0; k < coral.cells.length; k++) {
    const [dr, dc] = coral.cells[k];
    if (board[(row + dr) * BOARD_SIZE + (col + dc)] !== 0) return false;
  }
  return true;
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
// Make Ten shared running sums, past-ten legality, and clear-trigger rules
// ---------------------------------------------------------------------------

/** Mutable running row/column non-rock sums and number counts for Make Ten boards. */
export type MakeTenLineSums = {
  readonly rowSum: Int8Array;
  readonly colSum: Int8Array;
  readonly rowCnt: Int8Array;
  readonly colCnt: Int8Array;
};

/** Computes Make Ten running row/column sums and counts, skipping any rock indices. */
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
  for (let r = 0; r < BOARD_SIZE; r++) {
    const rowOff = r * BOARD_SIZE;
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = rowOff + c;
      if (rockSet?.has(idx)) continue;
      const val = board[idx];
      if (val > 0) {
        rowSum[r] += val;
        colSum[c] += val;
        rowCnt[r]++;
        colCnt[c]++;
      }
    }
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

/** Canonical Make Ten single-space legality and 10-line clear check, shared by engine, dealer and bot. */
export function makeTenSpotStatus(
  sums: MakeTenLineSums,
  row: number,
  col: number,
  value: number,
  targetSum: number,
): MakeTenSpotStatus {
  const nextRowSum = sums.rowSum[row] + value;
  if (nextRowSum > targetSum) return "past-ten";
  const nextColSum = sums.colSum[col] + value;
  if (nextColSum > targetSum) return "past-ten";
  const rowClears = sums.rowCnt[row] >= 1 && nextRowSum === targetSum;
  const colClears = sums.colCnt[col] >= 1 && nextColSum === targetSum;
  return rowClears || colClears ? "clears" : "fits";
}

/** Returns true iff placing `value` on some row or column of `sums` could complete `targetSum`. */
export function canMakeTenValueClear(
  sums: MakeTenLineSums,
  value: number,
  targetSum: number,
): boolean {
  const need = targetSum - value;
  for (let i = 0; i < BOARD_SIZE; i++) {
    if ((sums.rowCnt[i] >= 1 && sums.rowSum[i] === need) || (sums.colCnt[i] >= 1 && sums.colSum[i] === need)) {
      return true;
    }
  }
  return false;
}

/** Returns true iff placing `v1` and/or `v2` could complete `targetSum` on any row or column of `sums`. */
export function canMakeTenPairClear(
  sums: MakeTenLineSums,
  v1: number,
  v2: number,
  targetSum: number,
): boolean {
  if (v1 + v2 === targetSum) return true;
  const need1 = targetSum - v1;
  const need2 = targetSum - v2;
  const needBoth = targetSum - v1 - v2;
  for (let i = 0; i < BOARD_SIZE; i++) {
    const rs = sums.rowSum[i];
    const rc = sums.rowCnt[i];
    if (
      (rc >= 1 && (rs === need1 || rs === need2)) ||
      (needBoth >= 0 && rs === needBoth && rc <= BOARD_SIZE - 2)
    ) {
      return true;
    }
    const cs = sums.colSum[i];
    const cc = sums.colCnt[i];
    if (
      (cc >= 1 && (cs === need1 || cs === need2)) ||
      (needBoth >= 0 && cs === needBoth && cc <= BOARD_SIZE - 2)
    ) {
      return true;
    }
  }
  return false;
}
