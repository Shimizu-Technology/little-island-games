/**
 * Deterministic planning bot and invariant checks for Reef Builder 3D (RB1.08, #582).
 *
 * Shared by both seed proofs (RB1.09) and Helper's "Show a fit" hint chooser (`hint.ts`).
 * Plays the real pure engines (`engine3d.ts`, `state.ts`, `clear.ts`) across Worlds 1–6,
 * Free Play (`"endless"`), and Make Ten Reef (`learn-1`..`learn-8`).
 *
 * Planning algorithm:
 * - Searches every order and every legal placement of all remaining tray corals (or numbers),
 *   applying the engine's own `clearReefLines` between placements.
 * - Never selects a Make Ten drop that the engine refuses as past ten, and always prefers
 *   an immediate ten-maker whenever one exists in the current tray.
 * - Deduplicates repeated intermediate states that reach the identical reef and uses exact
 *   mathematical upper bounds (strict `<` against the current best score, never cutting off
 *   equal or better scores) so the full search stays fast while matching exhaustive search
 *   bit-for-bit.
 * - Breaks ties between equal scores in one fixed, documented lexicographic order:
 *   compare move sequences step by step by smaller tray `slot` (0 < 1 < 2), then smaller
 *   engine space index `8 * row + col` (0..63), then shorter sequence length.
 *
 * Zero screen, store, renderer, `choose.ts` or 2D-game imports. Never reads a clock or uses
 * unseeded randomness.
 */
import { nextRandom, type ArcadeResult } from "../../../types";
import { clearReefLines } from "./clear";
import { BOARD_CELLS, BOARD_SIZE, CORALS, POLYP_INDEX, ROCK_VALUE, TRAY_SIZE } from "./corals";
import {
  createReef3D,
  createReef3DRuntime,
  isReef3DInputLocked,
  legalReef3DMoves,
  previewMakeTenHover,
  previewReef3DPlacement,
  reduceReef3D,
  reduceReef3DRuntime,
  REEF_3D_CLEAR_MS,
  REEF_3D_OVER_HOLD_MS,
  REEF_3D_OVER_LOCK_MS,
  REEF_3D_OVER_SETTLE_MS,
  REEF_3D_TIDE_HOLD_MS,
  REEF_3D_TIDE_LOCK_MS,
  REEF_3D_TIDE_WASH_MS,
  REEF_3D_WIN_LOCK_MS,
  reef3DDisplay,
  reef3DResult,
  reef3DResultReady,
  stepReef3DRuntime,
  type Reef3DEvent,
  type Reef3DMove,
  type Reef3DRuntime,
  type Reef3DRuntimeInput,
} from "./engine3d";
import { MAKE_TEN_SUM, type Reef3DLevel } from "./levels3d";
import {
  canPlaceCoralAt,
  validReef3DState,
  type Reef3DLevelId,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "./state";

// ---------------------------------------------------------------------------
// Named, exported scoring weights (each with a short comment)
// ---------------------------------------------------------------------------

/** Bonus for reaching the level's line target within the current tray (immediate win). */
export const BOT_WEIGHT_WIN = 1_000_000 as const;

/** Bonus in Make Ten when the first move of the plan immediately completes a line of 10. */
export const BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR = 3_000_000 as const;

/** Penalty per unplaced tray coral when a branch gets stuck before emptying the tray. */
export const BOT_WEIGHT_STUCK_PER_PIECE = -500_000 as const;

/** Score per cleared line across the tray in Worlds 1–6 and Free Play. */
export const BOT_WEIGHT_LINES_CLEARED = 120 as const;

/** Score per cleared line of 10 across the tray in Make Ten Reef. */
export const BOT_WEIGHT_MAKE_TEN_LINES_CLEARED = 200 as const;

/** Score per trapped fish freed by line clears across the tray (helps dares and points). */
export const BOT_WEIGHT_FISH_FREED = 90 as const;

/** Score per empty board cell remaining at the end of the tray. */
export const BOT_WEIGHT_OPEN_SPACES = 6 as const;

/** Penalty per enclosed single-cell empty hole (all 4 orthogonal neighbours occupied or border). */
export const BOT_WEIGHT_HOLES = -38 as const;

/** Multiplier applied to the weighted sum of legal placement spots for big corals. */
export const BOT_WEIGHT_BIG_CORAL_ROOM = 2.5 as const;

/** Relative room weight for each legal 2×2 Block placement on the end board. */
export const BOT_BIG_ROOM_BLOCK_WEIGHT = 2 as const;

/** Relative room weight for each legal 1×4 Long placement on the end board. */
export const BOT_BIG_ROOM_LONG_WEIGHT = 2 as const;

/** Relative room weight for each legal 3×1 vertical Trio placement on the end board. */
export const BOT_BIG_ROOM_TALL_WEIGHT = 1.5 as const;

/** Relative room weight for each legal 2×3 Brain coral placement on the end board. */
export const BOT_BIG_ROOM_BRAIN_WEIGHT = 3 as const;

/** Bonus per non-empty Make Ten row or column with sum 1..7 and room for a partner. */
export const BOT_WEIGHT_MAKE_TEN_LINE_MODERATE = 3 as const;

/** Bonus per non-empty Make Ten row or column with sum 8 and room for a 2 or 1+1. */
export const BOT_WEIGHT_MAKE_TEN_LINE_EIGHT = 1 as const;

/** Penalty per non-empty Make Ten row or column with sum 9 (blocks every number except 1). */
export const BOT_WEIGHT_MAKE_TEN_LINE_NINE = -4 as const;

/** Upper bound on Make Ten line setup score (16 lines × moderate bonus). */
const MAX_MAKE_TEN_SETUP = 16 * BOT_WEIGHT_MAKE_TEN_LINE_MODERATE;

/**
 * Documented tie-break rule shared across the bot and tests:
 * compare candidate move sequences lexicographically by `(slot, space)` at each step
 * where `slot` is 0..2 and `space = 8 * row + col` (0..63), then shorter length.
 */
export const BOT_TIE_BREAK_ORDER = "slot-asc,space-asc,length-asc" as const;

// ---------------------------------------------------------------------------
// Engine seam (allows tests to pass a deliberately broken engine)
// ---------------------------------------------------------------------------

/** Engine operations driven by the planning bot and invariant checks. */
export type Reef3DBotEngine = {
  readonly create: typeof createReef3D;
  readonly reduce: typeof reduceReef3D;
  readonly preview: typeof previewReef3DPlacement;
  readonly legalMoves: typeof legalReef3DMoves;
  readonly result: typeof reef3DResult;
  readonly validate: typeof validReef3DState;
  readonly clear: typeof clearReefLines;
  readonly createRuntime: typeof createReef3DRuntime;
  readonly reduceRuntime: typeof reduceReef3DRuntime;
  readonly stepRuntime: typeof stepReef3DRuntime;
  readonly resultReady: typeof reef3DResultReady;
};

/** The real pure Reef Builder 3D engine seam. */
export const realReef3DEngine: Reef3DBotEngine = Object.freeze({
  create: createReef3D,
  reduce: reduceReef3D,
  preview: previewReef3DPlacement,
  legalMoves: legalReef3DMoves,
  result: reef3DResult,
  validate: validReef3DState,
  clear: clearReefLines,
  createRuntime: createReef3DRuntime,
  reduceRuntime: reduceReef3DRuntime,
  stepRuntime: stepReef3DRuntime,
  resultReady: reef3DResultReady,
});

// ---------------------------------------------------------------------------
// Public planning & run types
// ---------------------------------------------------------------------------

export type Reef3DBotMove = Reef3DMove & {
  /** Engine space number `8 * row + col` (0..63). */
  readonly space: number;
};

export type Reef3DBotPlan = {
  /** Ordered placements for the current tray (empty when no tray coral fits). */
  readonly moves: readonly Reef3DBotMove[];
  /** Evaluated score of the winning sequence (`-Infinity` when no move fits). */
  readonly score: number;
};

export type Reef3DBotRunOptions = {
  /** Stop early once `until(state)` holds (used for Free Play line goals). */
  readonly until?: (state: Reef3DState) => boolean;
  /** Safety cap on drops per round (defaults to 600). */
  readonly maxMoves?: number;
};

export type Reef3DBotRun = {
  readonly state: Reef3DState;
  readonly result: ArcadeResult | null;
  readonly moves: readonly Reef3DBotMove[];
  /** Number of tray planning decisions made during the round. */
  readonly decisions: number;
  /** True when the round completed without hitting an engine invariant violation or cap. */
  readonly ok: boolean;
  /** Non-empty description of every invariant failure encountered during play. */
  readonly problems: readonly string[];
};

export type Reef3DInvariantReport = {
  readonly ok: boolean;
  readonly problems: readonly string[];
};

/** Reproducible seed generator using the engines' own LCG (`nextRandom`). */
export function* candidateReef3DSeeds(start = 1): Generator<number> {
  let current = start >>> 0;
  for (;;) {
    [current] = nextRandom(current);
    yield current;
  }
}

// ---------------------------------------------------------------------------
// Precomputed static lookup tables for 8×8 bitboard metrics and shapes
// ---------------------------------------------------------------------------

const BYTE_POP = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let x = i;
  let c = 0;
  while (x) {
    c += x & 1;
    x >>>= 1;
  }
  BYTE_POP[i] = c;
}

function pop32(x: number): number {
  return (
    BYTE_POP[x & 0xff] +
    BYTE_POP[(x >>> 8) & 0xff] +
    BYTE_POP[(x >>> 16) & 0xff] +
    BYTE_POP[(x >>> 24) & 0xff]
  );
}

const CORAL_MAX_IN_ROW: readonly number[] = CORALS.map((coral) => {
  const counts = new Map<number, number>();
  for (const [r] of coral.cells) counts.set(r, (counts.get(r) ?? 0) + 1);
  return Math.max(...counts.values());
});

const CORAL_MAX_IN_COL: readonly number[] = CORALS.map((coral) => {
  const counts = new Map<number, number>();
  for (const [, c] of coral.cells) counts.set(c, (counts.get(c) ?? 0) + 1);
  return Math.max(...counts.values());
});

type FlatShapePlacements = {
  readonly count: number;
  readonly size: number;
  readonly space: Uint8Array;
  readonly firstCell: Uint8Array;
  readonly lo: Uint32Array;
  readonly hi: Uint32Array;
};

const FLAT_PLACEMENTS: readonly FlatShapePlacements[] = CORALS.map((coral) => {
  const maxRow = BOARD_SIZE - coral.rows;
  const maxCol = BOARD_SIZE - coral.cols;
  const count = (maxRow + 1) * (maxCol + 1);
  const space = new Uint8Array(count);
  const firstCell = new Uint8Array(count);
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
      space[k] = row * BOARD_SIZE + col;
      firstCell[k] = first;
      loArr[k] = lo >>> 0;
      hiArr[k] = hi >>> 0;
      k++;
    }
  }
  return { count, size: coral.size, space, firstCell, lo: loArr, hi: hiArr };
});

function hasFullLineBits(lo: number, hi: number): boolean {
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

function canCompleteAnyLineMax(lo: number, hi: number, maxRowAdd: number, maxColAdd: number): boolean {
  const minRow = BOARD_SIZE - maxRowAdd;
  if (
    BYTE_POP[lo & 0xff] >= minRow ||
    BYTE_POP[(lo >>> 8) & 0xff] >= minRow ||
    BYTE_POP[(lo >>> 16) & 0xff] >= minRow ||
    BYTE_POP[(lo >>> 24) & 0xff] >= minRow ||
    BYTE_POP[hi & 0xff] >= minRow ||
    BYTE_POP[(hi >>> 8) & 0xff] >= minRow ||
    BYTE_POP[(hi >>> 16) & 0xff] >= minRow ||
    BYTE_POP[(hi >>> 24) & 0xff] >= minRow
  ) {
    return true;
  }
  const minCol = BOARD_SIZE - maxColAdd;
  if (pop32(lo) + pop32(hi) < minCol) return false;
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
// Shared end-state scoring (used by both fast exact search and custom engines)
// ---------------------------------------------------------------------------

export type Reef3DBoardMetrics = {
  readonly openSpaces: number;
  readonly holes: number;
  readonly bigCoralRoom: number;
};

let lastMetricOpen = 0;
let lastMetricHoles = 0;
let lastMetricBigRoom = 0;

/** Computes open spaces, enclosed single-cell holes and big-coral room into zero-allocation scalars. */
function computeBoardMetricsIntoScalars(lo: number, hi: number): void {
  lastMetricOpen = BOARD_CELLS - pop32(lo) - pop32(hi);

  const upLo = ((lo << 8) | 0x000000ff) >>> 0;
  const upHi = ((hi << 8) | (lo >>> 24)) >>> 0;
  const dnLo = ((lo >>> 8) | (hi << 24)) >>> 0;
  const dnHi = ((hi >>> 8) | 0xff000000) >>> 0;
  const lfLo = (((lo << 1) & 0xfefefefe) | 0x01010101) >>> 0;
  const lfHi = (((hi << 1) & 0xfefefefe) | 0x01010101) >>> 0;
  const rtLo = (((lo >>> 1) & 0x7f7f7f7f) | 0x80808080) >>> 0;
  const rtHi = (((hi >>> 1) & 0x7f7f7f7f) | 0x80808080) >>> 0;
  lastMetricHoles = pop32(~lo & upLo & dnLo & lfLo & rtLo) + pop32(~hi & upHi & dnHi & lfHi & rtHi);

  const eLo = (~lo) >>> 0;
  const eHi = (~hi) >>> 0;
  const h2Lo = eLo & ((eLo >>> 1) & 0x7f7f7f7f);
  const h2Hi = eHi & ((eHi >>> 1) & 0x7f7f7f7f);
  const h3Lo = h2Lo & ((eLo >>> 2) & 0x3f3f3f3f);
  const h3Hi = h2Hi & ((eHi >>> 2) & 0x3f3f3f3f);
  const h4Lo = h2Lo & ((h2Lo >>> 2) & 0x3f3f3f3f);
  const h4Hi = h2Hi & ((h2Hi >>> 2) & 0x3f3f3f3f);
  const b22Lo = h2Lo & ((h2Lo >>> 8) | (h2Hi << 24));
  const b22Hi = h2Hi & (h2Hi >>> 8);
  const b23Lo = h3Lo & ((h3Lo >>> 8) | (h3Hi << 24));
  const b23Hi = h3Hi & (h3Hi >>> 8);
  const v2Lo = eLo & ((eLo >>> 8) | (eHi << 24));
  const v2Hi = eHi & (eHi >>> 8);
  const v3Lo = v2Lo & ((eLo >>> 16) | (eHi << 16));
  const v3Hi = v2Hi & (eHi >>> 16);

  lastMetricBigRoom =
    (pop32(b22Lo) + pop32(b22Hi)) * BOT_BIG_ROOM_BLOCK_WEIGHT +
    (pop32(h4Lo) + pop32(h4Hi)) * BOT_BIG_ROOM_LONG_WEIGHT +
    (pop32(v3Lo) + pop32(v3Hi)) * BOT_BIG_ROOM_TALL_WEIGHT +
    (pop32(b23Lo) + pop32(b23Hi)) * BOT_BIG_ROOM_BRAIN_WEIGHT;
}

/** Computes board metrics (`openSpaces`, `holes`, `bigCoralRoom`) for a 64-cell board array. */
export function reef3DBoardMetrics(board: readonly number[]): Reef3DBoardMetrics {
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < 32; i++) {
    if (board[i] > 0) lo |= 1 << i;
    if (board[i + 32] > 0) hi |= 1 << i;
  }
  computeBoardMetricsIntoScalars(lo >>> 0, hi >>> 0);
  return { openSpaces: lastMetricOpen, holes: lastMetricHoles, bigCoralRoom: lastMetricBigRoom };
}

function scoreWorldBits(
  lo: number,
  hi: number,
  linesCleared: number,
  fishFreed: number,
  won: boolean,
  remainingUnplaced: number,
): number {
  if (won) {
    return BOT_WEIGHT_WIN + linesCleared * BOT_WEIGHT_LINES_CLEARED + fishFreed * BOT_WEIGHT_FISH_FREED;
  }
  computeBoardMetricsIntoScalars(lo, hi);
  return (
    remainingUnplaced * BOT_WEIGHT_STUCK_PER_PIECE +
    linesCleared * BOT_WEIGHT_LINES_CLEARED +
    fishFreed * BOT_WEIGHT_FISH_FREED +
    lastMetricOpen * BOT_WEIGHT_OPEN_SPACES +
    lastMetricHoles * BOT_WEIGHT_HOLES +
    lastMetricBigRoom * BOT_WEIGHT_BIG_CORAL_ROOM
  );
}

function scoreMakeTenBits(
  lo: number,
  hi: number,
  rowSum: Int8Array,
  colSum: Int8Array,
  rowCnt: Int8Array,
  colCnt: Int8Array,
  linesCleared: number,
  fishFreed: number,
  firstMoveCleared: boolean,
  won: boolean,
  remainingUnplaced: number,
): number {
  const firstBonus = firstMoveCleared ? BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR : 0;
  if (won) {
    return (
      firstBonus +
      BOT_WEIGHT_WIN +
      linesCleared * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
      fishFreed * BOT_WEIGHT_FISH_FREED
    );
  }
  computeBoardMetricsIntoScalars(lo, hi);
  let tenSetup = 0;
  for (let i = 0; i < BOARD_SIZE; i++) {
    const rs = rowSum[i];
    if (rs > 0 && rowCnt[i] < BOARD_SIZE) {
      tenSetup +=
        rs <= 7
          ? BOT_WEIGHT_MAKE_TEN_LINE_MODERATE
          : rs === 8
            ? BOT_WEIGHT_MAKE_TEN_LINE_EIGHT
            : BOT_WEIGHT_MAKE_TEN_LINE_NINE;
    }
    const cs = colSum[i];
    if (cs > 0 && colCnt[i] < BOARD_SIZE) {
      tenSetup +=
        cs <= 7
          ? BOT_WEIGHT_MAKE_TEN_LINE_MODERATE
          : cs === 8
            ? BOT_WEIGHT_MAKE_TEN_LINE_EIGHT
            : BOT_WEIGHT_MAKE_TEN_LINE_NINE;
    }
  }
  return (
    firstBonus +
    remainingUnplaced * BOT_WEIGHT_STUCK_PER_PIECE +
    linesCleared * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
    fishFreed * BOT_WEIGHT_FISH_FREED +
    lastMetricOpen * BOT_WEIGHT_OPEN_SPACES +
    lastMetricHoles * BOT_WEIGHT_HOLES +
    lastMetricBigRoom * BOT_WEIGHT_BIG_CORAL_ROOM +
    tenSetup
  );
}

/** Shared end-state score for any 64-cell board array (Worlds, Free Play, or Make Ten). */
export function scoreReef3DEndState(
  board: readonly number[],
  linesCleared: number,
  fishFreed: number,
  options: {
    readonly won: boolean;
    readonly remainingUnplaced: number;
    readonly targetSum?: number;
    readonly firstMoveCleared?: boolean;
  },
): number {
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < 32; i++) {
    if (board[i] > 0) lo |= 1 << i;
    if (board[i + 32] > 0) hi |= 1 << i;
  }
  lo >>>= 0;
  hi >>>= 0;

  if (options.targetSum === undefined) {
    return scoreWorldBits(lo, hi, linesCleared, fishFreed, options.won, options.remainingUnplaced);
  }

  const rowSum = new Int8Array(BOARD_SIZE);
  const colSum = new Int8Array(BOARD_SIZE);
  const rowCnt = new Int8Array(BOARD_SIZE);
  const colCnt = new Int8Array(BOARD_SIZE);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const v = board[r * BOARD_SIZE + c];
      if (v > 0) {
        rowSum[r] += v;
        colSum[c] += v;
        rowCnt[r]++;
        colCnt[c]++;
      }
    }
  }
  return scoreMakeTenBits(
    lo,
    hi,
    rowSum,
    colSum,
    rowCnt,
    colCnt,
    linesCleared,
    fishFreed,
    options.firstMoveCleared ?? false,
    options.won,
    options.remainingUnplaced,
  );
}

/** Compares two move sequences under `BOT_TIE_BREAK_ORDER` (`< 0` means `a` wins the tie). */
export function compareReef3DMoveSequences(
  a: readonly Reef3DBotMove[],
  b: readonly Reef3DBotMove[],
): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i].slot !== b[i].slot) return a[i].slot - b[i].slot;
    if (a[i].space !== b[i].space) return a[i].space - b[i].space;
  }
  return a.length - b.length;
}

// ---------------------------------------------------------------------------
// Fast exact full-tray search for Worlds 1–6 and Free Play
// ---------------------------------------------------------------------------

function planWorldTrayExact(state: Reef3DState, clearFn: typeof clearReefLines): Reef3DBotPlan {
  const activeSlots: { readonly slot: number; readonly shape: number; readonly pl: FlatShapePlacements }[] = [];
  for (let i = 0; i < state.pieces.length; i++) {
    const p = state.pieces[i];
    if (p) activeSlots.push({ slot: i, shape: p.shape, pl: FLAT_PLACEMENTS[p.shape] });
  }
  const totalPieces = activeSlots.length;
  if (totalPieces === 0) return { moves: [], score: Number.NEGATIVE_INFINITY };

  const rocks = state.rules.rocks;
  const target = state.rules.target;
  const startLines = state.lines;

  let rockLo = 0;
  let rockHi = 0;
  for (const r of rocks) {
    if (r < 32) rockLo |= 1 << r;
    else rockHi |= 1 << (r - 32);
  }
  rockLo >>>= 0;
  rockHi >>>= 0;

  let initLo = 0;
  let initHi = 0;
  for (let i = 0; i < BOARD_CELLS; i++) {
    if (state.board[i] > 0) {
      if (i < 32) initLo |= 1 << i;
      else initHi |= 1 << (i - 32);
    }
  }
  initLo >>>= 0;
  initHi >>>= 0;

  let initFishLo = 0;
  let initFishHi = 0;
  for (const f of state.fish) {
    if (f < 32) initFishLo |= 1 << f;
    else initFishHi |= 1 << (f - 32);
  }
  initFishLo >>>= 0;
  initFishHi >>>= 0;

  const curSlot = new Int8Array(TRAY_SIZE);
  const curSpace = new Uint8Array(TRAY_SIZE);
  const bestSlot = new Int8Array(TRAY_SIZE);
  const bestSpace = new Uint8Array(TRAY_SIZE);
  let bestLen = 0;
  let bestScore = Number.NEGATIVE_INFINITY;

  function consider(len: number, sc: number): void {
    if (sc > bestScore) {
      bestScore = sc;
      bestLen = len;
      for (let i = 0; i < len; i++) {
        bestSlot[i] = curSlot[i];
        bestSpace[i] = curSpace[i];
      }
      return;
    }
    if (sc === bestScore) {
      if (bestLen === 0) {
        bestLen = len;
        for (let i = 0; i < len; i++) {
          bestSlot[i] = curSlot[i];
          bestSpace[i] = curSpace[i];
        }
        return;
      }
      const n = len < bestLen ? len : bestLen;
      for (let i = 0; i < n; i++) {
        if (curSlot[i] !== bestSlot[i]) {
          if (curSlot[i] < bestSlot[i]) {
            bestLen = len;
            for (let j = 0; j < len; j++) {
              bestSlot[j] = curSlot[j];
              bestSpace[j] = curSpace[j];
            }
          }
          return;
        }
        if (curSpace[i] !== bestSpace[i]) {
          if (curSpace[i] < bestSpace[i]) {
            bestLen = len;
            for (let j = 0; j < len; j++) {
              bestSlot[j] = curSlot[j];
              bestSpace[j] = curSpace[j];
            }
          }
          return;
        }
      }
      if (len < bestLen) {
        bestLen = len;
        for (let j = 0; j < len; j++) {
          bestSlot[j] = curSlot[j];
          bestSpace[j] = curSpace[j];
        }
      }
    }
  }

  const scratchBoard = new Array<number>(BOARD_CELLS);
  let clearOutLo = 0;
  let clearOutHi = 0;
  let clearOutFishLo = 0;
  let clearOutFishHi = 0;
  let clearOutLines = 0;
  let clearOutFreed = 0;

  function runClear(lo: number, hi: number, fishLo: number, fishHi: number): void {
    for (let i = 0; i < 32; i++) {
      scratchBoard[i] = (rockLo >>> i) & 1 ? ROCK_VALUE : (lo >>> i) & 1;
      scratchBoard[i + 32] = (rockHi >>> i) & 1 ? ROCK_VALUE : (hi >>> i) & 1;
    }
    const fishArr: number[] = [];
    if (fishLo !== 0 || fishHi !== 0) {
      for (let i = 0; i < 32; i++) {
        if ((fishLo >>> i) & 1) fishArr.push(i);
        if ((fishHi >>> i) & 1) fishArr.push(i + 32);
      }
    }
    const res = clearFn(scratchBoard, { rocks, fish: fishArr });
    let nLo = lo;
    let nHi = hi;
    for (let i = 0; i < res.cells.length; i++) {
      const idx = res.cells[i];
      if (idx < 32) nLo &= ~(1 << idx);
      else nHi &= ~(1 << (idx - 32));
    }
    let nFishLo = fishLo;
    let nFishHi = fishHi;
    for (let i = 0; i < res.freedFish.length; i++) {
      const idx = res.freedFish[i];
      if (idx < 32) nFishLo &= ~(1 << idx);
      else nFishHi &= ~(1 << (idx - 32));
    }
    clearOutLo = nLo >>> 0;
    clearOutHi = nHi >>> 0;
    clearOutFishLo = nFishLo >>> 0;
    clearOutFishHi = nFishHi >>> 0;
    clearOutLines = res.count;
    clearOutFreed = res.freedFish.length;
  }

  // Exact greedy warm-start seeds `bestScore` with a real legal sequence for tighter exact bounds.
  function warmStart(): void {
    let lo = initLo;
    let hi = initHi;
    let fLo = initFishLo;
    let fHi = initFishHi;
    let remMask = (1 << totalPieces) - 1;
    let lines = 0;
    let freed = 0;
    let moves = state.moves;
    let depth = 0;
    for (let step = 0; step < totalPieces; step++) {
      let stepBest = Number.NEGATIVE_INFINITY;
      let stepIdx = -1;
      let stepLo = 0;
      let stepHi = 0;
      let stepFLo = 0;
      let stepFHi = 0;
      let stepL = 0;
      let stepF = 0;
      let stepSp = 0;
      let stepWon = false;
      for (let idx = 0; idx < totalPieces; idx++) {
        if ((remMask & (1 << idx)) === 0) continue;
        const pl = activeSlots[idx].pl;
        const fishArrives = (fLo === 0 && fHi === 0) || moves % 3 === 2;
        for (let k = 0; k < pl.count; k++) {
          const mLo = pl.lo[k];
          const mHi = pl.hi[k];
          if ((lo & mLo) !== 0 || (hi & mHi) !== 0) continue;
          let nLo = (lo | mLo) >>> 0;
          let nHi = (hi | mHi) >>> 0;
          let nFLo = fLo;
          let nFHi = fHi;
          if (fishArrives) {
            const fc = pl.firstCell[k];
            if (fc < 32) nFLo = (nFLo | (1 << fc)) >>> 0;
            else nFHi = (nFHi | (1 << (fc - 32))) >>> 0;
          }
          let nL = lines;
          let nF = freed;
          if (hasFullLineBits(nLo, nHi)) {
            runClear(nLo, nHi, nFLo, nFHi);
            nLo = clearOutLo;
            nHi = clearOutHi;
            nFLo = clearOutFishLo;
            nFHi = clearOutFishHi;
            nL += clearOutLines;
            nF += clearOutFreed;
          }
          const won = target !== null && startLines + nL >= target;
          const sc = scoreWorldBits(nLo, nHi, nL, nF, won, 0);
          if (sc > stepBest) {
            stepBest = sc;
            stepIdx = idx;
            stepLo = nLo;
            stepHi = nHi;
            stepFLo = nFLo;
            stepFHi = nFHi;
            stepL = nL;
            stepF = nF;
            stepSp = pl.space[k];
            stepWon = won;
          }
        }
      }
      if (stepIdx < 0) break;
      curSlot[depth] = activeSlots[stepIdx].slot;
      curSpace[depth] = stepSp;
      depth++;
      lo = stepLo;
      hi = stepHi;
      fLo = stepFLo;
      fHi = stepFHi;
      lines = stepL;
      freed = stepF;
      moves++;
      remMask ^= 1 << stepIdx;
      if (stepWon) {
        consider(depth, scoreWorldBits(lo, hi, lines, freed, true, 0));
        return;
      }
    }
    if (depth > 0) {
      consider(depth, scoreWorldBits(lo, hi, lines, freed, false, totalPieces - depth));
    }
  }
  warmStart();

  function evalLast(
    lo: number,
    hi: number,
    fishLo: number,
    fishHi: number,
    lastIdx: number,
    depth: number,
    linesCleared: number,
    fishFreed: number,
    movesSoFar: number,
    prevSlot: number,
    prevCleared: boolean,
  ): void {
    const entry = activeSlots[lastIdx];
    const pl = entry.pl;
    const slot = entry.slot;
    const skipNonClear = !prevCleared && prevSlot > slot;
    const mayAnyClear = canCompleteAnyLineMax(
      lo,
      hi,
      CORAL_MAX_IN_ROW[entry.shape],
      CORAL_MAX_IN_COL[entry.shape],
    );

    if (bestScore >= BOT_WEIGHT_WIN) {
      if (!mayAnyClear) return;
      const coral = CORALS[entry.shape];
      if (target !== null && startLines + linesCleared + coral.rows + coral.cols < target) return;
    }
    if (skipNonClear && !mayAnyClear && bestScore > BOT_WEIGHT_STUCK_PER_PIECE) return;

    if (!mayAnyClear && bestScore > BOT_WEIGHT_STUCK_PER_PIECE) {
      computeBoardMetricsIntoScalars(lo, hi);
      const upper =
        linesCleared * BOT_WEIGHT_LINES_CLEARED +
        fishFreed * BOT_WEIGHT_FISH_FREED +
        (lastMetricOpen - pl.size) * BOT_WEIGHT_OPEN_SPACES +
        Math.max(0, lastMetricHoles - pl.size) * BOT_WEIGHT_HOLES +
        lastMetricBigRoom * BOT_WEIGHT_BIG_CORAL_ROOM;
      if (upper < bestScore) return;
    }

    const count = pl.count;
    const plLo = pl.lo;
    const plHi = pl.hi;
    const plSpace = pl.space;
    const plFirst = pl.firstCell;
    const fishArrivesNow = (fishLo === 0 && fishHi === 0) || movesSoFar % 3 === 2;

    curSlot[depth] = slot;
    let anyMove = false;
    for (let k = 0; k < count; k++) {
      const mLo = plLo[k];
      const mHi = plHi[k];
      if ((lo & mLo) !== 0 || (hi & mHi) !== 0) continue;
      anyMove = true;
      const pLo = (lo | mLo) >>> 0;
      const pHi = (hi | mHi) >>> 0;
      const full = mayAnyClear && hasFullLineBits(pLo, pHi);
      if (!full) {
        if (skipNonClear || bestScore >= BOT_WEIGHT_WIN) continue;
        curSpace[depth] = plSpace[k];
        consider(depth + 1, scoreWorldBits(pLo, pHi, linesCleared, fishFreed, false, 0));
      } else {
        let fLo = fishLo;
        let fHi = fishHi;
        if (fishArrivesNow) {
          const fc = plFirst[k];
          if (fc < 32) fLo = (fLo | (1 << fc)) >>> 0;
          else fHi = (fHi | (1 << (fc - 32))) >>> 0;
        }
        runClear(pLo, pHi, fLo, fHi);
        const nLines = linesCleared + clearOutLines;
        const nFreed = fishFreed + clearOutFreed;
        const won = target !== null && startLines + nLines >= target;
        curSpace[depth] = plSpace[k];
        consider(depth + 1, scoreWorldBits(clearOutLo, clearOutHi, nLines, nFreed, won, 0));
      }
    }
    if (!anyMove && depth > 0) {
      consider(depth, scoreWorldBits(lo, hi, linesCleared, fishFreed, false, 1));
    }
  }

  const visitedDepth2 = [new Set<bigint>(), new Set<bigint>(), new Set<bigint>()];

  function dfs(
    lo: number,
    hi: number,
    fishLo: number,
    fishHi: number,
    remainingMask: number,
    remainingCount: number,
    depth: number,
    linesCleared: number,
    fishFreed: number,
    movesSoFar: number,
    prevSlot: number,
    prevCleared: boolean,
    prevFishArrived: boolean,
    anyClearSoFar: boolean,
  ): void {
    if (remainingCount === 1) {
      const lastIdx = remainingMask === 1 ? 0 : remainingMask === 2 ? 1 : 2;
      evalLast(lo, hi, fishLo, fishHi, lastIdx, depth, linesCleared, fishFreed, movesSoFar, prevSlot, prevCleared);
      return;
    }

    let canRemainingPairClear = true;
    if (remainingCount === 2) {
      let sumRowAdd = 0;
      let sumColAdd = 0;
      let sumSize = 0;
      let maxClearLines = 0;
      for (let i = 0; i < totalPieces; i++) {
        if ((remainingMask & (1 << i)) !== 0) {
          const s = activeSlots[i].shape;
          sumRowAdd += CORAL_MAX_IN_ROW[s];
          sumColAdd += CORAL_MAX_IN_COL[s];
          sumSize += activeSlots[i].pl.size;
          maxClearLines += CORALS[s].rows + CORALS[s].cols;
        }
      }
      if (bestScore >= BOT_WEIGHT_WIN && target !== null && startLines + linesCleared + maxClearLines < target) {
        return;
      }
      canRemainingPairClear = canCompleteAnyLineMax(lo, hi, sumRowAdd, sumColAdd);
      if (!canRemainingPairClear && bestScore > BOT_WEIGHT_STUCK_PER_PIECE) {
        if (bestScore >= BOT_WEIGHT_WIN) return;
        computeBoardMetricsIntoScalars(lo, hi);
        const upper =
          linesCleared * BOT_WEIGHT_LINES_CLEARED +
          fishFreed * BOT_WEIGHT_FISH_FREED +
          (lastMetricOpen - sumSize) * BOT_WEIGHT_OPEN_SPACES +
          Math.max(0, lastMetricHoles - sumSize) * BOT_WEIGHT_HOLES +
          lastMetricBigRoom * BOT_WEIGHT_BIG_CORAL_ROOM;
        if (upper < bestScore) return;
      }
    }

    let anyMove = false;
    let seenShapeMask = 0;

    for (let idx = 0; idx < totalPieces; idx++) {
      const bit = 1 << idx;
      if ((remainingMask & bit) === 0) continue;
      const entry = activeSlots[idx];
      const shapeBit = 1 << entry.shape;
      if ((seenShapeMask & shapeBit) !== 0) continue;
      seenShapeMask |= shapeBit;

      const pl = entry.pl;
      const count = pl.count;
      const plLo = pl.lo;
      const plHi = pl.hi;
      const plSpace = pl.space;
      const plFirst = pl.firstCell;
      const slot = entry.slot;
      const fishArrivesNow = (fishLo === 0 && fishHi === 0) || movesSoFar % 3 === 2;
      const nextMask = remainingMask ^ bit;
      const fishMatters = canRemainingPairClear && (prevFishArrived || fishArrivesNow);
      const canSkipNonClear = !prevCleared && prevSlot > slot && !fishMatters;
      const mayAnyClear =
        canRemainingPairClear &&
        canCompleteAnyLineMax(lo, hi, CORAL_MAX_IN_ROW[entry.shape], CORAL_MAX_IN_COL[entry.shape]);

      if (canSkipNonClear && !mayAnyClear && bestScore > BOT_WEIGHT_STUCK_PER_PIECE) continue;

      curSlot[depth] = slot;

      for (let k = 0; k < count; k++) {
        const mLo = plLo[k];
        const mHi = plHi[k];
        if ((lo & mLo) !== 0 || (hi & mHi) !== 0) continue;
        anyMove = true;
        const pLo = (lo | mLo) >>> 0;
        const pHi = (hi | mHi) >>> 0;
        const full = mayAnyClear && hasFullLineBits(pLo, pHi);
        if (!full && canSkipNonClear) continue;

        let nLo = pLo;
        let nHi = pHi;
        let nFishLo = fishLo;
        let nFishHi = fishHi;
        if (fishArrivesNow) {
          const fc = plFirst[k];
          if (fc < 32) nFishLo = (nFishLo | (1 << fc)) >>> 0;
          else nFishHi = (nFishHi | (1 << (fc - 32))) >>> 0;
        }
        let nLines = linesCleared;
        let nFreed = fishFreed;
        let clearedThisStep = false;
        if (full) {
          runClear(nLo, nHi, nFishLo, nFishHi);
          nLo = clearOutLo;
          nHi = clearOutHi;
          nFishLo = clearOutFishLo;
          nFishHi = clearOutFishHi;
          nLines += clearOutLines;
          nFreed += clearOutFreed;
          clearedThisStep = clearOutLines > 0;
        }

        curSpace[depth] = plSpace[k];
        const won = target !== null && startLines + nLines >= target;
        if (won) {
          consider(depth + 1, scoreWorldBits(nLo, nHi, nLines, nFreed, true, 0));
          continue;
        }

        const nextAnyClear = anyClearSoFar || clearedThisStep;
        if (remainingCount === 2) {
          const lastIdx = nextMask === 1 ? 0 : nextMask === 2 ? 1 : 2;
          const lastSlot = activeSlots[lastIdx].slot;
          const lastShape = activeSlots[lastIdx].shape;
          const lastCanClear = canCompleteAnyLineMax(
            nLo,
            nHi,
            CORAL_MAX_IN_ROW[lastShape],
            CORAL_MAX_IN_COL[lastShape],
          );
          const nextWillSkipNonClear = !clearedThisStep && slot > lastSlot;
          if (nextAnyClear || (lastCanClear && (prevFishArrived || fishArrivesNow)) || (!lastCanClear && prevFishArrived)) {
            const skipBit = nextWillSkipNonClear ? 1n : 0n;
            const key = lastCanClear
              ? BigInt(nLo) |
                (BigInt(nHi) << 32n) |
                (BigInt(nLines) << 64n) |
                (BigInt(nFreed) << 70n) |
                (skipBit << 75n) |
                (BigInt(nFishLo) << 76n) |
                (BigInt(nFishHi) << 108n)
              : BigInt(nLo) |
                (BigInt(nHi) << 32n) |
                (BigInt(nLines) << 64n) |
                (BigInt(nFreed) << 70n) |
                (skipBit << 75n);
            const seen = visitedDepth2[lastIdx];
            if (seen.has(key)) continue;
            seen.add(key);
          }
        }

        dfs(
          nLo,
          nHi,
          nFishLo,
          nFishHi,
          nextMask,
          remainingCount - 1,
          depth + 1,
          nLines,
          nFreed,
          movesSoFar + 1,
          slot,
          clearedThisStep,
          fishArrivesNow,
          nextAnyClear,
        );
      }
    }

    if (!anyMove && depth > 0) {
      consider(depth, scoreWorldBits(lo, hi, linesCleared, fishFreed, false, remainingCount));
    }
  }

  dfs(
    initLo,
    initHi,
    initFishLo,
    initFishHi,
    (1 << totalPieces) - 1,
    totalPieces,
    0,
    0,
    0,
    state.moves,
    -1,
    false,
    false,
    false,
  );

  const moves: Reef3DBotMove[] = [];
  for (let i = 0; i < bestLen; i++) {
    const space = bestSpace[i];
    moves.push({ slot: bestSlot[i], row: space >>> 3, col: space & 7, space });
  }
  return { moves, score: bestScore };
}

// ---------------------------------------------------------------------------
// Fast exact full-tray search for Make Ten Reef
// ---------------------------------------------------------------------------

function planMakeTenTrayExact(state: Reef3DState, clearFn: typeof clearReefLines): Reef3DBotPlan {
  const activeSlots: { readonly slot: number; readonly value: number }[] = [];
  for (let i = 0; i < state.pieces.length; i++) {
    const p = state.pieces[i];
    if (p) activeSlots.push({ slot: i, value: p.value });
  }
  const totalPieces = activeSlots.length;
  if (totalPieces === 0) return { moves: [], score: Number.NEGATIVE_INFINITY };

  const targetSum = state.rules.targetSum ?? MAKE_TEN_SUM;
  const target = state.rules.target;
  const startLines = state.lines;
  const rocks = state.rules.rocks;

  const board = new Uint8Array(BOARD_CELLS);
  const rowSum = new Int8Array(BOARD_SIZE);
  const colSum = new Int8Array(BOARD_SIZE);
  const rowCnt = new Int8Array(BOARD_SIZE);
  const colCnt = new Int8Array(BOARD_SIZE);
  let initLo = 0;
  let initHi = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const sp = (r << 3) + c;
      const v = state.board[sp];
      board[sp] = v;
      if (v > 0) {
        rowSum[r] += v;
        colSum[c] += v;
        rowCnt[r]++;
        colCnt[c]++;
        if (sp < 32) initLo |= 1 << sp;
        else initHi |= 1 << (sp - 32);
      }
    }
  }
  initLo >>>= 0;
  initHi >>>= 0;

  let initFishLo = 0;
  let initFishHi = 0;
  for (const f of state.fish) {
    if (f < 32) initFishLo |= 1 << f;
    else initFishHi |= 1 << (f - 32);
  }
  initFishLo >>>= 0;
  initFishHi >>>= 0;

  const curSlot = new Int8Array(TRAY_SIZE);
  const curSpace = new Uint8Array(TRAY_SIZE);
  const bestSlot = new Int8Array(TRAY_SIZE);
  const bestSpace = new Uint8Array(TRAY_SIZE);
  let bestLen = 0;
  let bestScore = Number.NEGATIVE_INFINITY;

  function consider(len: number, sc: number): void {
    if (sc > bestScore) {
      bestScore = sc;
      bestLen = len;
      for (let i = 0; i < len; i++) {
        bestSlot[i] = curSlot[i];
        bestSpace[i] = curSpace[i];
      }
      return;
    }
    if (sc === bestScore) {
      if (bestLen === 0) {
        bestLen = len;
        for (let i = 0; i < len; i++) {
          bestSlot[i] = curSlot[i];
          bestSpace[i] = curSpace[i];
        }
        return;
      }
      const n = len < bestLen ? len : bestLen;
      for (let i = 0; i < n; i++) {
        if (curSlot[i] !== bestSlot[i]) {
          if (curSlot[i] < bestSlot[i]) {
            bestLen = len;
            for (let j = 0; j < len; j++) {
              bestSlot[j] = curSlot[j];
              bestSpace[j] = curSpace[j];
            }
          }
          return;
        }
        if (curSpace[i] !== bestSpace[i]) {
          if (curSpace[i] < bestSpace[i]) {
            bestLen = len;
            for (let j = 0; j < len; j++) {
              bestSlot[j] = curSlot[j];
              bestSpace[j] = curSpace[j];
            }
          }
          return;
        }
      }
      if (len < bestLen) {
        bestLen = len;
        for (let j = 0; j < len; j++) {
          bestSlot[j] = curSlot[j];
          bestSpace[j] = curSpace[j];
        }
      }
    }
  }

  const scratchBoard = new Array<number>(BOARD_CELLS);
  function applyClearEngine(b: Uint8Array, fishLo: number, fishHi: number) {
    for (let i = 0; i < BOARD_CELLS; i++) scratchBoard[i] = b[i];
    const fishArr: number[] = [];
    if (fishLo !== 0 || fishHi !== 0) {
      for (let i = 0; i < 32; i++) {
        if ((fishLo >>> i) & 1) fishArr.push(i);
        if ((fishHi >>> i) & 1) fishArr.push(i + 32);
      }
    }
    return clearFn(scratchBoard, { rocks, targetSum, fish: fishArr });
  }

  function boardKey(
    b: Uint8Array,
    lines: number,
    freed: number,
    fishLo: number,
    fishHi: number,
    firstClear: boolean,
    skipFlag: boolean,
  ): string {
    let s = `${lines},${freed},${fishLo},${fishHi},${firstClear ? 1 : 0},${skipFlag ? 1 : 0}|`;
    for (let i = 0; i < BOARD_CELLS; i++) {
      if (b[i] > 0) s += `${i}:${b[i]},`;
    }
    return s;
  }

  function canValClear(val: number): boolean {
    const need = targetSum - val;
    for (let i = 0; i < BOARD_SIZE; i++) {
      if ((rowCnt[i] >= 1 && rowSum[i] === need) || (colCnt[i] >= 1 && colSum[i] === need)) return true;
    }
    return false;
  }

  function canTwoValsClear(v1: number, v2: number): boolean {
    if (v1 + v2 === targetSum) return true;
    const need1 = targetSum - v1;
    const need2 = targetSum - v2;
    const needBoth = targetSum - v1 - v2;
    for (let i = 0; i < BOARD_SIZE; i++) {
      const rs = rowSum[i];
      const rc = rowCnt[i];
      if ((rc >= 1 && (rs === need1 || rs === need2)) || (needBoth >= 0 && rs === needBoth && rc <= BOARD_SIZE - 2)) {
        return true;
      }
      const cs = colSum[i];
      const cc = colCnt[i];
      if ((cc >= 1 && (cs === need1 || cs === need2)) || (needBoth >= 0 && cs === needBoth && cc <= BOARD_SIZE - 2)) {
        return true;
      }
    }
    return false;
  }

  // Exact greedy warm-start seeds `bestScore` with a real legal sequence.
  function warmStartMakeTen(): void {
    const wb = board.slice();
    const wRS = rowSum.slice();
    const wCS = colSum.slice();
    const wRC = rowCnt.slice();
    const wCC = colCnt.slice();
    let lo = initLo;
    let hi = initHi;
    let fLo = initFishLo;
    let fHi = initFishHi;
    let remMask = (1 << totalPieces) - 1;
    let lines = 0;
    let freed = 0;
    let moves = state.moves;
    let depth = 0;
    let firstCleared = false;
    for (let step = 0; step < totalPieces; step++) {
      let stepBest = Number.NEGATIVE_INFINITY;
      let bIdx = -1;
      let bSp = -1;
      for (let idx = 0; idx < totalPieces; idx++) {
        if ((remMask & (1 << idx)) === 0) continue;
        const val = activeSlots[idx].value;
        const fishArr = (fLo === 0 && fHi === 0) || moves % 3 === 2;
        for (let r = 0; r < BOARD_SIZE; r++) {
          if (wRS[r] + val > targetSum) continue;
          const rCl = wRC[r] >= 1 && wRS[r] + val === targetSum;
          for (let c = 0; c < BOARD_SIZE; c++) {
            const sp = (r << 3) + c;
            if (wb[sp] !== 0 || wCS[c] + val > targetSum) continue;
            const cCl = wCC[c] >= 1 && wCS[c] + val === targetSum;
            wb[sp] = val;
            wRS[r] += val;
            wCS[c] += val;
            wRC[r]++;
            wCC[c]++;
            let nLo = sp < 32 ? (lo | (1 << sp)) >>> 0 : lo;
            let nHi = sp >= 32 ? (hi | (1 << (sp - 32))) >>> 0 : hi;
            let nFLo = fLo;
            let nFHi = fHi;
            if (fishArr) {
              if (sp < 32) nFLo = (nFLo | (1 << sp)) >>> 0;
              else nFHi = (nFHi | (1 << (sp - 32))) >>> 0;
            }
            let nL = lines;
            let nF = freed;
            let nFirst = step === 0 ? false : firstCleared;
            let saved: [number, number][] | null = null;
            if (rCl || cCl) {
              const res = applyClearEngine(wb, nFLo, nFHi);
              saved = [];
              for (const ci of res.cells) {
                const cv = wb[ci];
                saved.push([ci, cv]);
                wb[ci] = 0;
                if (ci < 32) nLo = (nLo & ~(1 << ci)) >>> 0;
                else nHi = (nHi & ~(1 << (ci - 32))) >>> 0;
                wRS[ci >>> 3] -= cv;
                wCS[ci & 7] -= cv;
                wRC[ci >>> 3]--;
                wCC[ci & 7]--;
              }
              nL += res.count;
              nF += res.freedFish.length;
              if (step === 0 && res.count > 0) nFirst = true;
            }
            const won = target !== null && startLines + nL >= target;
            const sc = scoreMakeTenBits(nLo, nHi, wRS, wCS, wRC, wCC, nL, nF, nFirst, won, 0);
            if (sc > stepBest) {
              stepBest = sc;
              bIdx = idx;
              bSp = sp;
            }
            if (saved) {
              for (const [ci, cv] of saved) {
                wb[ci] = cv;
                wRS[ci >>> 3] += cv;
                wCS[ci & 7] += cv;
                wRC[ci >>> 3]++;
                wCC[ci & 7]++;
              }
            }
            wb[sp] = 0;
            wRS[r] -= val;
            wCS[c] -= val;
            wRC[r]--;
            wCC[c]--;
          }
        }
      }
      if (bIdx < 0) break;
      const val = activeSlots[bIdx].value;
      const r = bSp >>> 3;
      const c = bSp & 7;
      const fishArr = (fLo === 0 && fHi === 0) || moves % 3 === 2;
      wb[bSp] = val;
      wRS[r] += val;
      wCS[c] += val;
      wRC[r]++;
      wCC[c]++;
      if (bSp < 32) lo = (lo | (1 << bSp)) >>> 0;
      else hi = (hi | (1 << (bSp - 32))) >>> 0;
      if (fishArr) {
        if (bSp < 32) fLo = (fLo | (1 << bSp)) >>> 0;
        else fHi = (fHi | (1 << (bSp - 32))) >>> 0;
      }
      if ((wRC[r] >= 2 && wRS[r] === targetSum) || (wCC[c] >= 2 && wCS[c] === targetSum)) {
        const res = applyClearEngine(wb, fLo, fHi);
        for (const ci of res.cells) {
          const cv = wb[ci];
          wb[ci] = 0;
          if (ci < 32) lo = (lo & ~(1 << ci)) >>> 0;
          else hi = (hi & ~(1 << (ci - 32))) >>> 0;
          wRS[ci >>> 3] -= cv;
          wCS[ci & 7] -= cv;
          wRC[ci >>> 3]--;
          wCC[ci & 7]--;
        }
        for (const fi of res.freedFish) {
          if (fi < 32) fLo = (fLo & ~(1 << fi)) >>> 0;
          else fHi = (fHi & ~(1 << (fi - 32))) >>> 0;
        }
        lines += res.count;
        freed += res.freedFish.length;
        if (step === 0 && res.count > 0) firstCleared = true;
      }
      curSlot[depth] = activeSlots[bIdx].slot;
      curSpace[depth] = bSp;
      depth++;
      remMask ^= 1 << bIdx;
      moves++;
      if (target !== null && startLines + lines >= target) {
        consider(depth, scoreMakeTenBits(lo, hi, wRS, wCS, wRC, wCC, lines, freed, firstCleared, true, 0));
        return;
      }
    }
    if (depth > 0) {
      consider(
        depth,
        scoreMakeTenBits(lo, hi, wRS, wCS, wRC, wCC, lines, freed, firstCleared, false, totalPieces - depth),
      );
    }
  }
  warmStartMakeTen();

  // Check whether any legal immediate ten-maker exists at depth 0.
  let hasImmediateTen = false;
  for (let idx = 0; idx < totalPieces && !hasImmediateTen; idx++) {
    const val = activeSlots[idx].value;
    for (let r = 0; r < BOARD_SIZE && !hasImmediateTen; r++) {
      if (rowSum[r] + val > targetSum) continue;
      const rClears = rowCnt[r] >= 1 && rowSum[r] + val === targetSum;
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (board[(r << 3) + c] !== 0 || colSum[c] + val > targetSum) continue;
        if (rClears || (colCnt[c] >= 1 && colSum[c] + val === targetSum)) {
          hasImmediateTen = true;
          break;
        }
      }
    }
  }

  const seenDepth1Clear = [new Set<string>(), new Set<string>(), new Set<string>()];
  const seenDepth2Clear = [new Set<string>(), new Set<string>(), new Set<string>()];

  function dfs(
    lo: number,
    hi: number,
    fishLo: number,
    fishHi: number,
    remainingMask: number,
    remainingCount: number,
    depth: number,
    linesCleared: number,
    fishFreed: number,
    movesSoFar: number,
    prevSlot: number,
    prevCleared: boolean,
    prevFishArrived: boolean,
    firstMoveCleared: boolean,
    anyClearSoFar: boolean,
  ): void {
    const firstBonus = firstMoveCleared ? BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR : 0;

    if (remainingCount === 1 && bestScore > BOT_WEIGHT_STUCK_PER_PIECE) {
      const lastIdx = remainingMask === 1 ? 0 : remainingMask === 2 ? 1 : 2;
      const entry = activeSlots[lastIdx];
      const mayClear = canValClear(entry.value);
      const skipNonClear = !prevCleared && prevSlot > entry.slot;
      if (skipNonClear && !mayClear) return;
      if (!mayClear) {
        if (bestScore >= firstBonus + BOT_WEIGHT_WIN) return;
        computeBoardMetricsIntoScalars(lo, hi);
        const upper =
          firstBonus +
          linesCleared * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
          fishFreed * BOT_WEIGHT_FISH_FREED +
          (lastMetricOpen - 1) * BOT_WEIGHT_OPEN_SPACES +
          Math.max(0, lastMetricHoles - 1) * BOT_WEIGHT_HOLES +
          lastMetricBigRoom * BOT_WEIGHT_BIG_CORAL_ROOM +
          MAX_MAKE_TEN_SETUP;
        if (upper < bestScore) return;
      }
    }

    let canPairClear = true;
    if (remainingCount === 2 && bestScore > BOT_WEIGHT_STUCK_PER_PIECE) {
      let v1 = -1;
      let v2 = -1;
      for (let i = 0; i < totalPieces; i++) {
        if ((remainingMask & (1 << i)) !== 0) {
          if (v1 < 0) v1 = activeSlots[i].value;
          else v2 = activeSlots[i].value;
        }
      }
      canPairClear = canTwoValsClear(v1, v2);
      if (!canPairClear) {
        if (bestScore >= firstBonus + BOT_WEIGHT_WIN) return;
        computeBoardMetricsIntoScalars(lo, hi);
        const upper =
          firstBonus +
          linesCleared * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
          fishFreed * BOT_WEIGHT_FISH_FREED +
          (lastMetricOpen - 2) * BOT_WEIGHT_OPEN_SPACES +
          Math.max(0, lastMetricHoles - 2) * BOT_WEIGHT_HOLES +
          lastMetricBigRoom * BOT_WEIGHT_BIG_CORAL_ROOM +
          MAX_MAKE_TEN_SETUP;
        if (upper < bestScore) return;
      }
    }

    let anyMove = false;
    let seenValueMask = 0;

    for (let idx = 0; idx < totalPieces; idx++) {
      const bit = 1 << idx;
      if ((remainingMask & bit) === 0) continue;
      const entry = activeSlots[idx];
      const valBit = 1 << entry.value;
      if ((seenValueMask & valBit) !== 0) continue;
      seenValueMask |= valBit;

      const val = entry.value;
      const slot = entry.slot;
      const nextMask = remainingMask ^ bit;
      const isLast = remainingCount === 1;
      const fishArrivesNow = (fishLo === 0 && fishHi === 0) || movesSoFar % 3 === 2;
      const fishMatters = canPairClear && (prevFishArrived || fishArrivesNow);
      const canSkipNonClear = !prevCleared && prevSlot > slot && (isLast || !fishMatters);
      const onlyImmediateTens = depth === 0 && hasImmediateTen;

      if (onlyImmediateTens && !canValClear(val)) continue;

      curSlot[depth] = slot;

      for (let r = 0; r < BOARD_SIZE; r++) {
        const rs = rowSum[r];
        if (rs + val > targetSum) continue;
        const rowClears = rowCnt[r] >= 1 && rs + val === targetSum;
        const rowOff = r << 3;
        for (let c = 0; c < BOARD_SIZE; c++) {
          const sp = rowOff + c;
          if (board[sp] !== 0) continue;
          const cs = colSum[c];
          if (cs + val > targetSum) continue;
          anyMove = true;
          const colClears = colCnt[c] >= 1 && cs + val === targetSum;
          const clears = rowClears || colClears;

          if (onlyImmediateTens && !clears) continue;
          if (!clears && canSkipNonClear) continue;

          board[sp] = val;
          rowSum[r] = rs + val;
          colSum[c] = cs + val;
          rowCnt[r]++;
          colCnt[c]++;
          curSpace[depth] = sp;

          const pLo = sp < 32 ? (lo | (1 << sp)) >>> 0 : lo;
          const pHi = sp >= 32 ? (hi | (1 << (sp - 32))) >>> 0 : hi;
          let nFishLo = fishLo;
          let nFishHi = fishHi;
          if (fishArrivesNow) {
            if (sp < 32) nFishLo = (nFishLo | (1 << sp)) >>> 0;
            else nFishHi = (nFishHi | (1 << (sp - 32))) >>> 0;
          }

          if (!clears) {
            if (isLast) {
              consider(
                depth + 1,
                scoreMakeTenBits(
                  pLo,
                  pHi,
                  rowSum,
                  colSum,
                  rowCnt,
                  colCnt,
                  linesCleared,
                  fishFreed,
                  firstMoveCleared,
                  false,
                  0,
                ),
              );
            } else {
              let skip = false;
              if (remainingCount === 2 && (anyClearSoFar || fishMatters)) {
                const lastIdx = nextMask === 1 ? 0 : nextMask === 2 ? 1 : 2;
                const nextSkipFlag = slot > activeSlots[lastIdx].slot;
                const key = boardKey(
                  board,
                  linesCleared,
                  fishFreed,
                  nFishLo,
                  nFishHi,
                  firstMoveCleared,
                  nextSkipFlag,
                );
                if (seenDepth2Clear[lastIdx].has(key)) skip = true;
                else seenDepth2Clear[lastIdx].add(key);
              }
              if (!skip) {
                dfs(
                  pLo,
                  pHi,
                  nFishLo,
                  nFishHi,
                  nextMask,
                  remainingCount - 1,
                  depth + 1,
                  linesCleared,
                  fishFreed,
                  movesSoFar + 1,
                  slot,
                  false,
                  fishArrivesNow,
                  firstMoveCleared,
                  anyClearSoFar,
                );
              }
            }
          } else {
            const res = applyClearEngine(board, nFishLo, nFishHi);
            const savedCells: number[] = [];
            const savedVals: number[] = [];
            let nLo = pLo;
            let nHi = pHi;
            for (let i = 0; i < res.cells.length; i++) {
              const ci = res.cells[i];
              const cv = board[ci];
              savedCells.push(ci);
              savedVals.push(cv);
              board[ci] = 0;
              if (ci < 32) nLo = (nLo & ~(1 << ci)) >>> 0;
              else nHi = (nHi & ~(1 << (ci - 32))) >>> 0;
              const cr = ci >>> 3;
              const cc = ci & 7;
              rowSum[cr] -= cv;
              colSum[cc] -= cv;
              rowCnt[cr]--;
              colCnt[cc]--;
            }
            for (let i = 0; i < res.freedFish.length; i++) {
              const fi = res.freedFish[i];
              if (fi < 32) nFishLo = (nFishLo & ~(1 << fi)) >>> 0;
              else nFishHi = (nFishHi & ~(1 << (fi - 32))) >>> 0;
            }
            const nLines = linesCleared + res.count;
            const nFreed = fishFreed + res.freedFish.length;
            const nFirstClear = depth === 0 ? res.count > 0 : firstMoveCleared;
            const won = target !== null && startLines + nLines >= target;

            if (won || isLast) {
              consider(
                depth + 1,
                scoreMakeTenBits(
                  nLo,
                  nHi,
                  rowSum,
                  colSum,
                  rowCnt,
                  colCnt,
                  nLines,
                  nFreed,
                  nFirstClear,
                  won,
                  0,
                ),
              );
            } else {
              let skip = false;
              if (depth === 0) {
                const key = boardKey(board, nLines, nFreed, nFishLo, nFishHi, nFirstClear, false);
                if (seenDepth1Clear[idx].has(key)) skip = true;
                else seenDepth1Clear[idx].add(key);
              } else if (remainingCount === 2) {
                const lastIdx = nextMask === 1 ? 0 : nextMask === 2 ? 1 : 2;
                const key = boardKey(board, nLines, nFreed, nFishLo, nFishHi, nFirstClear, false);
                if (seenDepth2Clear[lastIdx].has(key)) skip = true;
                else seenDepth2Clear[lastIdx].add(key);
              }
              if (!skip) {
                dfs(
                  nLo,
                  nHi,
                  nFishLo,
                  nFishHi,
                  nextMask,
                  remainingCount - 1,
                  depth + 1,
                  nLines,
                  nFreed,
                  movesSoFar + 1,
                  slot,
                  res.count > 0,
                  fishArrivesNow,
                  nFirstClear,
                  true,
                );
              }
            }

            for (let i = 0; i < savedCells.length; i++) {
              const ci = savedCells[i];
              const cv = savedVals[i];
              board[ci] = cv;
              const cr = ci >>> 3;
              const cc = ci & 7;
              rowSum[cr] += cv;
              colSum[cc] += cv;
              rowCnt[cr]++;
              colCnt[cc]++;
            }
          }

          board[sp] = 0;
          rowSum[r] = rs;
          colSum[c] = cs;
          rowCnt[r]--;
          colCnt[c]--;
        }
      }
    }

    if (!anyMove && depth > 0) {
      consider(
        depth,
        scoreMakeTenBits(
          lo,
          hi,
          rowSum,
          colSum,
          rowCnt,
          colCnt,
          linesCleared,
          fishFreed,
          firstMoveCleared,
          false,
          remainingCount,
        ),
      );
    }
  }

  dfs(
    initLo,
    initHi,
    initFishLo,
    initFishHi,
    (1 << totalPieces) - 1,
    totalPieces,
    0,
    0,
    0,
    state.moves,
    -1,
    false,
    false,
    false,
    false,
  );

  const moves: Reef3DBotMove[] = [];
  for (let i = 0; i < bestLen; i++) {
    const space = bestSpace[i];
    moves.push({ slot: bestSlot[i], row: space >>> 3, col: space & 7, space });
  }
  return { moves, score: bestScore };
}

// ---------------------------------------------------------------------------
// Direct engine-driven reference search (used for injected / custom engines)
// ---------------------------------------------------------------------------

/**
 * Direct engine-driven full-tray DFS calling `engine.legalMoves` and `engine.preview`
 * at every step with exact state deduplication. Used whenever a custom (or broken)
 * engine is injected, and verified in tests to match the fast exact search identically.
 */
export function planReef3DTrayDirect(
  state: Reef3DState,
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DBotPlan {
  if (state.status !== "playing") return { moves: [], score: Number.NEGATIVE_INFINITY };

  const activeSlots: { readonly slot: number; readonly piece: Reef3DTrayPiece }[] = [];
  for (let i = 0; i < state.pieces.length; i++) {
    const p = state.pieces[i];
    if (p) activeSlots.push({ slot: i, piece: p });
  }
  if (activeSlots.length === 0) return { moves: [], score: Number.NEGATIVE_INFINITY };

  const target = state.rules.target;
  const targetSum = state.rules.targetSum;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestMoves: Reef3DBotMove[] = [];
  const currentMoves: Reef3DBotMove[] = [];
  const visited = new Set<string>();

  function consider(
    board: readonly number[],
    linesCleared: number,
    fishFreed: number,
    won: boolean,
    remainingUnplaced: number,
    firstMoveCleared: boolean,
  ): void {
    const sc = scoreReef3DEndState(board, linesCleared, fishFreed, {
      won,
      remainingUnplaced,
      targetSum,
      firstMoveCleared,
    });
    if (
      sc > bestScore ||
      (sc === bestScore && (bestMoves.length === 0 || compareReef3DMoveSequences(currentMoves, bestMoves) < 0))
    ) {
      bestScore = sc;
      bestMoves = currentMoves.slice();
    }
  }

  function stateKey(
    s: Reef3DState,
    remainingMask: number,
    linesCleared: number,
    fishFreed: number,
    firstMoveCleared: boolean,
  ): string {
    return `${remainingMask}|${linesCleared}|${fishFreed}|${firstMoveCleared ? 1 : 0}|${s.fish.join(",")}|${s.board.join("")}`;
  }

  function dfs(
    cur: Reef3DState,
    remainingMask: number,
    remainingCount: number,
    depth: number,
    linesCleared: number,
    fishFreed: number,
    firstMoveCleared: boolean,
  ): void {
    let anyMove = false;
    const seenKeys = new Set<number>();

    for (let idx = 0; idx < activeSlots.length; idx++) {
      const bit = 1 << idx;
      if ((remainingMask & bit) === 0) continue;
      const { slot, piece } = activeSlots[idx];
      const pieceKey = piece.shape * 16 + piece.value;
      if (seenKeys.has(pieceKey)) continue;
      seenKeys.add(pieceKey);

      const moves = engine.legalMoves(cur, slot);
      for (const m of moves) {
        const preview = engine.preview(cur, piece, m.row, m.col, false);
        if (!preview) continue;
        anyMove = true;

        const space = preview.row * BOARD_SIZE + preview.col;
        const nLines = linesCleared + preview.clear.count;
        const nFreed = fishFreed + preview.clear.freedFish.length;
        const nFirstClear = depth === 0 ? preview.clear.count > 0 : firstMoveCleared;
        const won = target !== null && state.lines + nLines >= target;

        currentMoves.push({ slot, row: preview.row, col: preview.col, space });

        if (won || remainingCount === 1) {
          consider(preview.nextBoard, nLines, nFreed, won, 0, nFirstClear);
        } else {
          const nextPieces = cur.pieces.map((p, i) => (i === slot ? null : p));
          const nextState: Reef3DState = {
            ...cur,
            board: preview.nextBoard,
            appearance: preview.nextAppearance,
            fish: preview.nextFish,
            pieces: nextPieces,
            moves: cur.moves + 1,
            lines: cur.lines + preview.clear.count,
            rescued: cur.rescued + preview.clear.freedFish.length,
            streak: preview.nextStreak,
            emptyDrops: preview.nextEmptyDrops,
          };
          const nextMask = remainingMask ^ bit;
          const key = stateKey(nextState, nextMask, nLines, nFreed, nFirstClear);
          if (!visited.has(key)) {
            visited.add(key);
            dfs(nextState, nextMask, remainingCount - 1, depth + 1, nLines, nFreed, nFirstClear);
          }
        }

        currentMoves.pop();
      }
    }

    if (!anyMove && depth > 0) {
      consider(cur.board, linesCleared, fishFreed, false, remainingCount, firstMoveCleared);
    }
  }

  dfs(state, (1 << activeSlots.length) - 1, activeSlots.length, 0, 0, 0, false);
  return { moves: bestMoves, score: bestScore };
}

/**
 * Plans the full remaining tray for `state`, searching every order and every legal placement
 * of the remaining corals (or Make Ten numbers), applying the engine's clears between moves,
 * and breaking equal-score ties deterministically by `BOT_TIE_BREAK_ORDER`.
 *
 * Uses only visible board/tray/rules/progress fields — never inspects `state.seed`.
 */
export function planReef3DTray(
  state: Reef3DState,
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DBotPlan {
  if (state.status !== "playing") return { moves: [], score: Number.NEGATIVE_INFINITY };

  // When a custom/broken engine overrides preview or legalMoves, run the direct engine-driven search
  // so injected rule faults flow straight through planning as well as execution.
  if (engine.preview !== realReef3DEngine.preview || engine.legalMoves !== realReef3DEngine.legalMoves) {
    return planReef3DTrayDirect(state, engine);
  }

  if (state.rules.targetSum !== undefined) {
    return planMakeTenTrayExact(state, engine.clear);
  }
  return planWorldTrayExact(state, engine.clear);
}

// ---------------------------------------------------------------------------
// Playing a round through the real (or injected) engine
// ---------------------------------------------------------------------------

/** Verifies structural board invariants after a single engine step. */
function checkStepInvariants(
  before: Reef3DState,
  move: Reef3DBotMove,
  after: Reef3DState,
  engine: Reef3DBotEngine,
): string[] {
  const problems: string[] = [];

  if (after === before) {
    problems.push(
      `Engine refused bot's legal move (slot ${move.slot} at row ${move.row}, col ${move.col}) on move ${before.moves}.`,
    );
    return problems;
  }

  // Detect Make Ten past-ten refusal or illegal sum > targetSum.
  if (before.rules.targetSum !== undefined) {
    if (after.pastTen > before.pastTen) {
      problems.push(
        `Make Ten bot move (slot ${move.slot} at space ${move.space}) triggered a past-ten refusal (pastTen ${before.pastTen} -> ${after.pastTen}).`,
      );
    }
    const targetSum = after.rules.targetSum ?? MAKE_TEN_SUM;
    for (let r = 0; r < BOARD_SIZE; r++) {
      let sum = 0;
      for (let c = 0; c < BOARD_SIZE; c++) sum += after.board[r * BOARD_SIZE + c];
      if (sum > targetSum) {
        problems.push(`Make Ten row ${r} sum ${sum} exceeds ${targetSum} after move ${after.moves}.`);
      }
    }
    for (let c = 0; c < BOARD_SIZE; c++) {
      let sum = 0;
      for (let r = 0; r < BOARD_SIZE; r++) sum += after.board[r * BOARD_SIZE + c];
      if (sum > targetSum) {
        problems.push(`Make Ten col ${c} sum ${sum} exceeds ${targetSum} after move ${after.moves}.`);
      }
    }
  }

  // Detect uncleared complete lines left on a settled board (e.g. broken engine where lines never clear).
  const lingering = clearReefLines(after.board, {
    rocks: after.rules.rocks,
    targetSum: after.rules.targetSum,
  });
  if (lingering.count > 0) {
    problems.push(
      `Settled board still holds ${lingering.count} complete line(s) after move ${after.moves} (lines failed to clear).`,
    );
  }

  // Canonical state validation (always run real validator in addition to injected validator).
  const afterMoves = after.moves;
  if (!validReef3DState(after) || !engine.validate(after)) {
    problems.push(`State failed validation after move ${afterMoves} (slot ${move.slot}, space ${move.space}).`);
  }

  return problems;
}

/**
 * Plays a Reef Builder 3D round from `start` through `engine.reduce` using the planning bot.
 * Re-plans once per tray (or after any tide/swap replaces the tray) and checks engine invariants
 * after every drop.
 */
export function playReef3DBotRound(
  start: Reef3DState,
  options: Reef3DBotRunOptions = {},
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DBotRun {
  const maxMoves = options.maxMoves ?? 600;
  const recordedMoves: Reef3DBotMove[] = [];
  const problems: string[] = [];
  let state = start;
  let decisions = 0;

  if (!validReef3DState(state) || !engine.validate(state)) {
    problems.push("Initial state failed validation.");
    return { state, result: engine.result(state), moves: recordedMoves, decisions, ok: false, problems };
  }

  while (state.status === "playing" && state.moves < maxMoves) {
    if (options.until?.(state)) break;

    const plan = planReef3DTray(state, engine);
    decisions++;

    if (plan.moves.length === 0) {
      problems.push(`Planning bot found no legal move while round remained playing at move ${state.moves}.`);
      break;
    }

    for (const move of plan.moves) {
      if (state.status !== "playing" || state.moves >= maxMoves) break;
      if (options.until?.(state)) break;

      const before = state;
      const after = engine.reduce(before, { type: "place", slot: move.slot, row: move.row, col: move.col });
      recordedMoves.push(move);

      const stepProblems = checkStepInvariants(before, move, after, engine);
      if (stepProblems.length > 0) {
        problems.push(...stepProblems);
        state = after;
        return {
          state,
          result: engine.result(state),
          moves: recordedMoves,
          decisions,
          ok: false,
          problems,
        };
      }

      state = after;

      // If a tide or Make Ten silent swap replaced the tray, break to re-plan the fresh tray.
      if (state.tides > before.tides) break;
      const beforeNulls = before.pieces.filter((p) => p === null).length;
      const afterNulls = state.pieces.filter((p) => p === null).length;
      if (afterNulls < beforeNulls) break;
    }
  }

  if (state.status === "playing" && !options.until?.(state)) {
    problems.push(`Round did not finish within ${maxMoves} moves (lines ${state.lines}/${state.rules.target ?? "endless"}).`);
  }

  return {
    state,
    result: engine.result(state),
    moves: recordedMoves,
    decisions,
    ok: problems.length === 0,
    problems,
  };
}

// ---------------------------------------------------------------------------
// Pause invariance, Helper toggle invariance & broken-engine guards
// ---------------------------------------------------------------------------

export type PauseInjectionMoment =
  | "between-drops"
  | "mid-clear"
  | "mid-tide-hold"
  | "mid-tide-wash"
  | "ending-win"
  | "ending-over-hold"
  | "ending-over-settle"
  | "ending-finish-clear";

export type RuntimeScriptStep =
  | { readonly type: "place"; readonly slot: number; readonly row: number; readonly col: number }
  | { readonly type: "step"; readonly ms: number }
  | { readonly type: "helper"; readonly enabled: boolean }
  | { readonly type: "finish" };

/** Deep structural equality check on two plain JSON-compatible values (for round/result invariance). */
function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === "object") {
    const oa = a as Record<string, unknown>;
    const ob = b as Record<string, unknown>;
    const ka = Object.keys(oa).sort();
    const kb = Object.keys(ob).sort();
    if (ka.length !== kb.length) return false;
    for (let i = 0; i < ka.length; i++) {
      if (ka[i] !== kb[i] || !deepEqual(oa[ka[i]], ob[kb[i]])) return false;
    }
    return true;
  }
  return false;
}

/**
 * Runs a scripted sequence of gameplay/step inputs on `engine`'s runtime once without pauses and
 * once pausing & resuming for `pauseMs` at every requested step index (and during active timers
 * such as clears, tides, and endings), verifying:
 * - identical final `Reef3DState` (deep equality across board, score, stars, fish, tides, record fields),
 * - identical `ArcadeResult`,
 * - identical `playTimeMs` (pausing never shifts a timer or advances active time),
 * - identical non-pause/resume event stream timestamps (`at`).
 */
export function checkReef3DPauseInvariance(
  level: Reef3DLevel | Reef3DLevelId,
  seed: number,
  helper: boolean,
  script: readonly RuntimeScriptStep[],
  pauseDurationMs = 735,
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DInvariantReport {
  const problems: string[] = [];

  function run(withPauses: boolean): {
    readonly runtime: Reef3DRuntime;
    readonly events: readonly Reef3DEvent[];
  } {
    let rt = engine.createRuntime(level, seed, helper);
    const collected: Reef3DEvent[] = [];

    const dispatch = (input: Reef3DRuntimeInput) => {
      const out = engine.reduceRuntime(rt, input);
      rt = out.state;
      for (const ev of out.events) {
        if (ev.kind !== "paused" && ev.kind !== "resumed") collected.push(ev);
      }
    };

    const doPausePulse = () => {
      const beforePlayTime = rt.timeline.playTimeMs;
      const beforeStage = rt.timeline.stage;
      const beforeClear = rt.timeline.clear;
      dispatch({ type: "pause" });
      if (!rt.timeline.paused) {
        problems.push("Pause input did not set timeline.paused = true.");
      }
      const during = engine.stepRuntime(rt, pauseDurationMs);
      rt = during.state;
      for (const ev of during.events) {
        if (ev.kind !== "float-home-done") {
          problems.push(`Unexpected event "${ev.kind}" fired while paused.`);
        }
      }
      if (rt.timeline.playTimeMs !== beforePlayTime) {
        problems.push(
          `Pause shifted playTimeMs from ${beforePlayTime} to ${rt.timeline.playTimeMs} during ${pauseDurationMs} ms pause.`,
        );
      }
      if (!deepEqual(rt.timeline.stage, beforeStage)) {
        problems.push(
          `Pause shifted active stage timer while paused (${JSON.stringify(beforeStage)} -> ${JSON.stringify(rt.timeline.stage)}).`,
        );
      }
      if (!deepEqual(rt.timeline.clear, beforeClear)) {
        problems.push(
          `Pause shifted active clear timer while paused (${JSON.stringify(beforeClear)} -> ${JSON.stringify(rt.timeline.clear)}).`,
        );
      }
      dispatch({ type: "resume" });
      if (rt.timeline.paused) {
        problems.push("Resume input did not clear timeline.paused.");
      }
    };

    for (const step of script) {
      if (withPauses) doPausePulse();
      if (step.type === "step") {
        if (withPauses && step.ms >= 2) {
          // Split the step and inject a pause directly in the middle of any running timer!
          const firstHalf = Math.floor(step.ms / 2);
          const secondHalf = step.ms - firstHalf;
          dispatch({ type: "step", ms: firstHalf });
          doPausePulse();
          dispatch({ type: "step", ms: secondHalf });
        } else {
          dispatch({ type: "step", ms: step.ms });
        }
      } else {
        dispatch(step);
      }
    }

    // Drain any remaining ending lock so both runs reach `"ended"` if an ending started.
    let guard = 0;
    while (rt.timeline.stage.kind === "ending" && guard < 10) {
      guard++;
      const rem =
        rt.timeline.stage.reason === "over" && rt.timeline.stage.phase === "hold"
          ? rt.timeline.stage.remainingMs + rt.timeline.stage.settleMs
          : rt.timeline.stage.remainingMs;
      if (withPauses && rem >= 2) {
        const half = Math.floor(rem / 2);
        dispatch({ type: "step", ms: half });
        doPausePulse();
        dispatch({ type: "step", ms: rem - half });
      } else {
        dispatch({ type: "step", ms: rem });
      }
    }

    return { runtime: rt, events: collected };
  }

  const baseline = run(false);
  const pausedRun = run(true);

  if (!deepEqual(baseline.runtime.round, pausedRun.runtime.round)) {
    problems.push("Final round state diverged after pausing and resuming.");
  }
  if (!deepEqual(engine.result(baseline.runtime.round), engine.result(pausedRun.runtime.round))) {
    problems.push("Final ArcadeResult diverged after pausing and resuming.");
  }
  if (!deepEqual(engine.resultReady(baseline.runtime), engine.resultReady(pausedRun.runtime))) {
    problems.push("Final resultReady diverged after pausing and resuming.");
  }
  if (baseline.runtime.timeline.playTimeMs !== pausedRun.runtime.timeline.playTimeMs) {
    problems.push(
      `Final playTimeMs diverged: unpaused ${baseline.runtime.timeline.playTimeMs} ms vs paused ${pausedRun.runtime.timeline.playTimeMs} ms.`,
    );
  }
  if (!deepEqual(baseline.events, pausedRun.events)) {
    problems.push("Timeline event sequence or timestamps diverged after pausing and resuming.");
  }
  if (!validReef3DState(pausedRun.runtime.round)) {
    problems.push("Final state after paused run failed validReef3DState.");
  }

  return { ok: problems.length === 0, problems };
}

/**
 * Builds a complete runtime script by playing a round with the planning bot (stepping through
 * clear animations, tide locks, and ending locks) so Pause invariance can be verified over
 * real Worlds, Free Play and Make Ten rounds.
 */
export function buildBotRuntimeScript(
  level: Reef3DLevel | Reef3DLevelId,
  seed: number,
  helper = false,
  options: { readonly stopAtLines?: number; readonly finishEndless?: boolean } = {},
  engine: Reef3DBotEngine = realReef3DEngine,
): RuntimeScriptStep[] {
  const script: RuntimeScriptStep[] = [];
  let rt = engine.createRuntime(level, seed, helper);
  let safety = 0;

  while (rt.round.status === "playing" && safety < 250) {
    safety++;
    if (options.stopAtLines !== undefined && rt.round.lines >= options.stopAtLines) {
      if (options.finishEndless && rt.round.level === "endless") {
        script.push({ type: "finish" });
        rt = engine.reduceRuntime(rt, { type: "finish" }).state;
      }
      break;
    }

    if (isReef3DInputLocked(rt)) {
      const waitMs =
        rt.timeline.stage.kind === "tide"
          ? rt.timeline.stage.phase === "hold"
            ? rt.timeline.stage.remainingMs + rt.timeline.stage.washMs
            : rt.timeline.stage.remainingMs
          : REEF_3D_TIDE_LOCK_MS;
      script.push({ type: "step", ms: waitMs });
      rt = engine.stepRuntime(rt, waitMs).state;
      continue;
    }

    const plan = planReef3DTray(rt.round, engine);
    if (plan.moves.length === 0) break;

    for (const move of plan.moves) {
      if (rt.round.status !== "playing") break;
      if (options.stopAtLines !== undefined && rt.round.lines >= options.stopAtLines) break;

      const step: RuntimeScriptStep = { type: "place", slot: move.slot, row: move.row, col: move.col };
      script.push(step);
      const prevTides = rt.round.tides;
      rt = engine.reduceRuntime(rt, step).state;

      if (rt.timeline.stage.kind === "tide") {
        // Step through hold and wash separately so pauses hit both phases!
        script.push({ type: "step", ms: REEF_3D_TIDE_HOLD_MS });
        rt = engine.stepRuntime(rt, REEF_3D_TIDE_HOLD_MS).state;
        script.push({ type: "step", ms: REEF_3D_TIDE_WASH_MS });
        rt = engine.stepRuntime(rt, REEF_3D_TIDE_WASH_MS).state;
        break;
      }
      if (rt.timeline.stage.kind === "ending") {
        const endMs =
          rt.timeline.stage.reason === "cleared"
            ? REEF_3D_WIN_LOCK_MS
            : rt.timeline.stage.reason === "over"
              ? REEF_3D_OVER_LOCK_MS
              : rt.timeline.stage.durationMs;
        if (rt.timeline.stage.reason === "over") {
          script.push({ type: "step", ms: REEF_3D_OVER_HOLD_MS });
          rt = engine.stepRuntime(rt, REEF_3D_OVER_HOLD_MS).state;
          script.push({ type: "step", ms: REEF_3D_OVER_SETTLE_MS });
          rt = engine.stepRuntime(rt, REEF_3D_OVER_SETTLE_MS).state;
        } else {
          script.push({ type: "step", ms: endMs });
          rt = engine.stepRuntime(rt, endMs).state;
        }
        break;
      }
      if (rt.timeline.clear) {
        // Step part-way through clear so pauses also exercise mid-clear!
        const partial = Math.min(300, REEF_3D_CLEAR_MS);
        script.push({ type: "step", ms: partial });
        rt = engine.stepRuntime(rt, partial).state;
      }
      if (rt.round.tides > prevTides) break;
    }
  }

  return script;
}

/**
 * Verifies Helper toggle invariance on `level` + `seed` across start, middle, and end toggles:
 * - Switching Helper on at the start, middle, or near the end of a round keeps the round
 *   finishable by the bot, adjusts hearts by +2 (or keeps 0 in Make Ten), and latches `helped: true`.
 * - Turning Helper off while `tides >= rules.hearts` (3+) ends the round immediately out of hearts
 *   (`status: "over"`, `hearts: 0`, `helped: true`) in hearted modes; in Make Ten (no hearts) it never ends.
 */
export function checkReef3DHelperInvariance(
  level: Reef3DLevel | Reef3DLevelId,
  seed: number,
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DInvariantReport {
  const problems: string[] = [];
  const baseStart = engine.create(level, seed, false);
  const isMakeTen = baseStart.rules.targetSum !== undefined;
  const isEndless = baseStart.level === "endless";
  const endlessGoal = 6;

  // Baseline unhelped run to determine total moves for start/mid/end toggle points.
  const baseline = playReef3DBotRound(
    baseStart,
    isEndless ? { until: (s) => s.lines >= endlessGoal } : {},
    engine,
  );
  if (!baseline.ok) {
    problems.push(`Baseline Helper-off run failed: ${baseline.problems.join("; ")}`);
    return { ok: false, problems };
  }

  const totalMoves = Math.max(1, baseline.moves.length);
  const togglePoints: readonly { readonly label: string; readonly atMove: number }[] = [
    { label: "start", atMove: 0 },
    { label: "middle", atMove: Math.floor(totalMoves / 2) },
    { label: "end", atMove: Math.max(0, totalMoves - 1) },
  ];

  for (const { label, atMove } of togglePoints) {
    let state = engine.create(level, seed, false);
    let toggled = false;

    const applyToggle = () => {
      const beforeHearts = state.hearts;
      state = engine.reduce(state, { type: "helper", enabled: true });
      toggled = true;
      if (!state.helper) {
        problems.push(`Helper (${label}): helper flag stayed false after enabling.`);
      }
      if (!state.helped) {
        problems.push(`Helper (${label}): helped flag was NOT set after enabling Helper.`);
      }
      const expectedHearts = state.rules.hearts === 0 ? 0 : beforeHearts + (state.rules.helperHearts - state.rules.hearts);
      if (state.hearts !== expectedHearts) {
        problems.push(`Helper (${label}): expected ${expectedHearts} hearts after enabling, got ${state.hearts}.`);
      }
      if (!validReef3DState(state)) {
        problems.push(`Helper (${label}): state failed validReef3DState immediately after enabling Helper.`);
      }
    };

    if (atMove === 0) applyToggle();

    // Play up to `atMove` then toggle, then finish the round with the bot.
    let movesPlayed = 0;
    let safety = 0;
    while (state.status === "playing" && safety < 250) {
      safety++;
      if (isEndless && state.lines >= endlessGoal && toggled) break;
      const plan = planReef3DTray(state, engine);
      if (plan.moves.length === 0) {
        problems.push(`Helper (${label}): bot found no legal move at move ${state.moves}.`);
        break;
      }
      for (const move of plan.moves) {
        if (state.status !== "playing") break;
        if (!toggled && movesPlayed >= atMove) applyToggle();
        if (isEndless && state.lines >= endlessGoal && toggled) break;

        const before = state;
        state = engine.reduce(before, { type: "place", slot: move.slot, row: move.row, col: move.col });
        movesPlayed++;
        const nextMoves = state.moves;
        if (!validReef3DState(state)) {
          problems.push(`Helper (${label}): state became invalid on move ${nextMoves}.`);
          break;
        }
        if (state.tides > before.tides) break;
      }
    }

    if (!toggled && state.status === "playing") applyToggle();

    if (!state.helped) {
      problems.push(`Helper (${label}): final state lost helped = true.`);
    }
    if (isEndless) {
      if (state.lines < endlessGoal) {
        problems.push(`Helper (${label}): Free Play did not reach ${endlessGoal} lines (got ${state.lines}).`);
      }
    } else if (state.status !== "cleared") {
      problems.push(`Helper (${label}): round ended with status "${state.status}" instead of "cleared".`);
    }
    if (isMakeTen && state.hearts !== 0) {
      problems.push(`Helper (${label}): Make Ten must keep 0 hearts (got ${state.hearts}).`);
    }
  }

  // Turning Helper off after >= 3 tides used:
  // - In hearted modes (Worlds & Free Play): ends the round at once, out of hearts (`status: "over"`, `hearts: 0`, `helped: true`).
  // - In Make Ten (0 hearts): toggling off after tides does NOT end the round; hearts stays 0 and `helped` stays true.
  const helperStart = engine.create(level, seed, true);
  const afterThreeTides: Reef3DState = isMakeTen
    ? { ...helperStart, tides: 3, hearts: 0, helper: true, helped: true }
    : { ...helperStart, tides: 3, hearts: helperStart.rules.helperHearts - 3, helper: true, helped: true };

  if (!validReef3DState(afterThreeTides)) {
    problems.push("Internal error: 3-tide Helper test state failed validation.");
  } else {
    const turnedOff = engine.reduce(afterThreeTides, { type: "helper", enabled: false });
    if (isMakeTen) {
      if (turnedOff.status !== "playing" || turnedOff.hearts !== 0 || !turnedOff.helped) {
        problems.push(
          `Make Ten Helper-off after 3 tides must remain playing with 0 hearts and helped=true (got status=${turnedOff.status}, hearts=${turnedOff.hearts}, helped=${turnedOff.helped}).`,
        );
      }
    } else {
      if (turnedOff.status !== "over") {
        problems.push(
          `Turning Helper off with 3 tides used did not end the round out of hearts (status=${turnedOff.status}).`,
        );
      }
      if (turnedOff.hearts !== 0) {
        problems.push(`Turning Helper off with 3 tides used left hearts=${turnedOff.hearts} instead of 0.`);
      }
      if (!turnedOff.helped) {
        problems.push("Turning Helper off with 3 tides used lost helped=true.");
      }
      const res = engine.result(turnedOff);
      if (!res || res.outcome !== "game-over" || res.stars !== 0) {
        problems.push(`Unexpected result after Helper-off with 3 tides: ${JSON.stringify(res)}.`);
      }
    }
  }

  return { ok: problems.length === 0, problems };
}

/**
 * Checks core engine safety invariants against `engine`, designed to fail loudly with a clear
 * message when handed a deliberately broken engine:
 * 1. Complete lines must clear (never stay full on the settled board).
 * 2. Placements onto an occupied space (coral or rock) must be refused.
 * 3. Helper toggle must latch `helped: true`.
 * 4. Make Ten drops taking a row or column past 10 must be refused (never placed).
 * 5. Pausing must not shift any active timer.
 */
export function checkReef3DEngineGuards(
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DInvariantReport {
  const problems: string[] = [];

  // 1. Line clear guard: 7 coral cells in row 7 (cols 0..6) + Polyp at (7, 7) must clear row 7.
  {
    const base = engine.create("w1-1", 101, false);
    const board = Array<number>(BOARD_CELLS).fill(0);
    const appearance = Array<number>(BOARD_CELLS).fill(-1);
    for (let c = 0; c < 7; c++) {
      board[56 + c] = 1;
      appearance[56 + c] = 1;
    }
    const piece: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
    const setup: Reef3DState = {
      ...base,
      board,
      appearance,
      fish: [57],
      pieces: [piece, piece, piece],
    };
    const after = engine.reduce(setup, { type: "place", slot: 0, row: 7, col: 7 });
    const row7Count = after.board.slice(56, 64).filter((v) => v > 0).length;
    if (after.lines !== setup.lines + 1 || row7Count !== 0) {
      problems.push(
        `Broken engine: completed row 7 did not clear (lines ${setup.lines} -> ${after.lines}, remaining coral in row 7: ${row7Count}).`,
      );
    }
    const clearRes = engine.clear(
      board.map((v, i) => (i === 63 ? 1 : v)),
      { rocks: setup.rules.rocks, fish: [57] },
    );
    if (clearRes.count !== 1) {
      problems.push(`Broken engine: engine.clear returned ${clearRes.count} cleared lines for a full row instead of 1.`);
    }
  }

  // 2. Occupied space guard: placing onto occupied coral cell (7, 0) or rock cell (2, 2 = space 18 in w4-1) must be refused.
  {
    const w4 = engine.create("w4-1", 101, false);
    const polyp: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
    const setup: Reef3DState = { ...w4, pieces: [polyp, polyp, polyp] };

    // Occupied coral space (7, 0 = space 56)
    const previewCoral = engine.preview(setup, polyp, 7, 0, false);
    const reducedCoral = engine.reduce(setup, { type: "place", slot: 0, row: 7, col: 0 });
    if (previewCoral !== null || reducedCoral.moves !== setup.moves) {
      problems.push("Broken engine: placement onto an occupied coral space (7, 0) was allowed.");
    }
    if (engine.legalMoves(setup, 0).some((m) => m.row === 7 && m.col === 0)) {
      problems.push("Broken engine: legalMoves included occupied coral space (7, 0).");
    }

    // Occupied rock space (2, 2 = space 18)
    const previewRock = engine.preview(setup, polyp, 2, 2, false);
    const reducedRock = engine.reduce(setup, { type: "place", slot: 0, row: 2, col: 2 });
    if (previewRock !== null || reducedRock.moves !== setup.moves) {
      problems.push("Broken engine: placement onto a rock space (2, 2) was allowed.");
    }
  }

  // 3. Helper toggle `helped` latch guard.
  {
    const w1 = engine.create("w1-1", 101, false);
    const toggled = engine.reduce(w1, { type: "helper", enabled: true });
    if (!toggled.helper || !toggled.helped) {
      problems.push(
        `Broken engine: Helper toggle failed to latch helped=true (helper=${toggled.helper}, helped=${toggled.helped}).`,
      );
    }
  }

  // 4. Make Ten past-ten refusal guard: starting 4 at (7, 0) + dropping 7 at (7, 1) -> sum 11 must be refused.
  {
    const mt = engine.create("learn-1", 101, false);
    const seven: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 7, color: 1, source: "dealt" };
    const setup: Reef3DState = { ...mt, pieces: [seven, mt.pieces[1], mt.pieces[2]] };
    const preview = engine.preview(setup, seven, 7, 1, false);
    const after = engine.reduce(setup, { type: "place", slot: 0, row: 7, col: 1 });
    if (preview !== null || after.board[57] !== 0 || after.moves !== setup.moves) {
      problems.push(
        `Broken engine: Make Ten past-ten drop (4 + 7 = 11) was placed instead of refused (board[57]=${after.board[57]}, moves=${after.moves}).`,
      );
    }
    if (engine.legalMoves(setup, 0).some((m) => m.row === 7 && m.col === 1)) {
      problems.push("Broken engine: Make Ten legalMoves included a past-ten space (7, 1).");
    }
    const hover = previewMakeTenHover(setup, seven, 7, 1, false);
    if (hover?.kind !== "past-ten" || after.pastTen !== setup.pastTen + 1) {
      problems.push(
        `Broken engine: Make Ten past-ten drop did not record pastTen refusal (pastTen ${setup.pastTen} -> ${after.pastTen}).`,
      );
    }
  }

  // 5. Pause timer freeze guard: pausing during a clear/ending must not shift playTimeMs or stage timers.
  {
    const fastScript: RuntimeScriptStep[] = [
      { type: "place", slot: 0, row: 7, col: 3 },
      { type: "step", ms: 200 },
      { type: "place", slot: 1, row: 0, col: 0 },
      { type: "step", ms: 200 },
    ];
    const pauseReport = checkReef3DPauseInvariance("w1-1", 101, false, fastScript, 500, engine);
    if (!pauseReport.ok) {
      problems.push(...pauseReport.problems.map((p) => `Broken engine (pause): ${p}`));
    }
  }

  // Also verify `canPlaceCoralAt` consistency on occupied cells for completeness
  const probe = engine.create("w1-1", 101, false);
  const probePiece: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
  if (canPlaceCoralAt(probe.board, probePiece, 7, 0, probe.rules.rocks, probe.rules.targetSum)) {
    problems.push("Broken engine: canPlaceCoralAt allowed occupied space (7, 0).");
  }

  return { ok: problems.length === 0, problems };
}

/** Convenience export re-exposing `reef3DDisplay` status checks alongside bot helpers without extra imports. */
export function isReef3DRuntimePaused(runtime: Reef3DRuntime): boolean {
  return reef3DDisplay(runtime).paused;
}
