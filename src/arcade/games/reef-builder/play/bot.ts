/**
 * Deterministic planning bot and invariant checks for Reef Builder 3D (RB1.08, #582).
 *
 * Shared by both seed proofs (RB1.09) and Helper's "Show a fit" hint chooser (`hint.ts`).
 * Plays the real pure engines (`engine3d.ts`, `clear.ts`, `rulesFast.ts`, `state.ts`) across
 * Worlds 1–6, Free Play (`"endless"`), and Make Ten Reef (`learn-1`..`learn-8`).
 *
 * Single-source rules:
 * - Placement legality, full-line detection, clearable-line reachability, and Make Ten
 *   sum/clear checks come from the engine's `rulesFast.ts` (shared by `clear.ts`, `dealer.ts`
 *   and `engine3d.ts`).
 * - Line clearing calls `clearReefLines` (`clear.ts`), fish arrival calls `doesFishArriveOnDrop`
 *   (`engine3d.ts`), and win checks call `isReef3DTargetReached` (`engine3d.ts`).
 *
 * Planning algorithm:
 * - Searches every order and every legal placement of all remaining tray corals (or numbers),
 *   applying `clearReefLines` between placements.
 * - Never selects a Make Ten drop that the engine refuses as past ten, and always prefers
 *   an immediate ten-maker whenever one exists in the current tray.
 * - Deduplicates repeated intermediate states that reach the identical reef (including
 *   relevant fish on clearable lines) and uses weight-derived exact mathematical upper bounds
 *   (strict `<` against `bestScore`, never pruning ties, better scores, or stuck-tray states
 *   when no complete-tray plan exists) so the fast search matches `planReef3DTrayDirect`
 *   bit-for-bit on every state.
 * - Breaks ties between equal scores in one fixed, documented lexicographic order:
 *   compare move sequences step by step by smaller tray `slot` (0 < 1 < 2), then smaller
 *   engine space index `8 * row + col` (0..63), then shorter sequence length.
 *
 * Pure module: zero module-level mutable scratch state; zero screen, store, renderer,
 * `choose.ts` or 2D-game imports; never reads a clock or uses unseeded randomness.
 */
import { nextRandom, type ArcadeResult } from "../../../types";
import { clearReefLines } from "./clear";
import { BOARD_CELLS, BOARD_SIZE, POLYP_INDEX, ROCK_VALUE, TRAY_SIZE } from "./corals";
import {
  createReef3D,
  createReef3DRuntime,
  doesFishArriveOnDrop,
  isReef3DInputLocked,
  isReef3DTargetReached,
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
  boardOccupancyBits,
  canPlaceReef3DCoralAt,
  CORAL_BIT_PLACEMENTS,
  coralFitsOccupancyBits,
  hasFullWorldLineBits,
  isMakeTenLineComplete,
  isMakeTenSumPastTarget,
  makeTenClearableLinesForValue,
  makeTenLineSumsFromBoard,
  makeTenPairClearInfo,
  makeTenPlacementStatus,
  popcount32,
  worldClearableLineMask,
  type CoralBitPlacements,
  type MakeTenLineSums,
} from "./rulesFast";
import {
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

/**
 * Maximum big-coral room possible on a completely empty 8×8 board
 * (49 Block 2×2 + 40 Long 1×4 + 48 Trio-up 3×1 + 42 Brain 2×3).
 */
const MAX_EMPTY_BIG_CORAL_ROOM =
  49 * BOT_BIG_ROOM_BLOCK_WEIGHT +
  40 * BOT_BIG_ROOM_LONG_WEIGHT +
  48 * BOT_BIG_ROOM_TALL_WEIGHT +
  42 * BOT_BIG_ROOM_BRAIN_WEIGHT;

/** Weight-derived maximum Make Ten line-setup bonus for a single non-empty row or column. */
const MAX_MAKE_TEN_LINE_WEIGHT = Math.max(
  0,
  BOT_WEIGHT_MAKE_TEN_LINE_MODERATE,
  BOT_WEIGHT_MAKE_TEN_LINE_EIGHT,
  BOT_WEIGHT_MAKE_TEN_LINE_NINE,
);

/** Weight-derived maximum Make Ten line-setup bonus across all 16 lines. */
const MAX_MAKE_TEN_SETUP = 2 * BOARD_SIZE * MAX_MAKE_TEN_LINE_WEIGHT;

/** Weight-derived maximum board-feature score (open spaces + 0 holes + max big-coral room). */
const MAX_BOARD_FEATURE_SCORE =
  BOARD_CELLS * Math.max(0, BOT_WEIGHT_OPEN_SPACES) +
  MAX_EMPTY_BIG_CORAL_ROOM * Math.max(0, BOT_WEIGHT_BIG_CORAL_ROOM);

/**
 * Weight-derived maximum possible score for a 1-unplaced stuck state (assuming at most 16 cleared
 * lines and 64 freed fish in a tray). Any `bestScore > MAX_STUCK_BY_ONE_WORLD_SCORE` is guaranteed
 * to be a complete-tray (0-unplaced) or winning plan, so complete-tray upper bounds cannot drop
 * stuck plans.
 */
const MAX_STUCK_BY_ONE_WORLD_SCORE =
  BOT_WEIGHT_STUCK_PER_PIECE +
  16 * Math.max(0, BOT_WEIGHT_LINES_CLEARED) +
  BOARD_CELLS * Math.max(0, BOT_WEIGHT_FISH_FREED) +
  MAX_BOARD_FEATURE_SCORE;

const MAX_STUCK_BY_ONE_MAKE_TEN_SCORE =
  BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR +
  BOT_WEIGHT_STUCK_PER_PIECE +
  16 * Math.max(0, BOT_WEIGHT_MAKE_TEN_LINES_CLEARED) +
  BOARD_CELLS * Math.max(0, BOT_WEIGHT_FISH_FREED) +
  MAX_BOARD_FEATURE_SCORE +
  MAX_MAKE_TEN_SETUP;

/**
 * Checks whether the current exported weight constants satisfy the monotonicity and separation
 * invariants required by the exact upper-bound pruners (N1). Exported so tests fail loudly if
 * a future weight edit makes a pruning bound unsound.
 */
export function botWeightBoundsAreSound(weights: {
  readonly win: number;
  readonly makeTenFirstClear: number;
  readonly stuckPerPiece: number;
  readonly linesCleared: number;
  readonly makeTenLinesCleared: number;
  readonly fishFreed: number;
  readonly openSpaces: number;
  readonly holes: number;
  readonly bigCoralRoom: number;
  readonly blockRoom: number;
  readonly longRoom: number;
  readonly tallRoom: number;
  readonly brainRoom: number;
  readonly makeTenModerate: number;
  readonly makeTenEight: number;
  readonly makeTenNine: number;
}): boolean {
  if (weights.openSpaces < 0) return false;
  if (weights.holes > 0) return false;
  if (weights.bigCoralRoom < 0) return false;
  if (weights.blockRoom < 0 || weights.longRoom < 0 || weights.tallRoom < 0 || weights.brainRoom < 0) {
    return false;
  }
  if (weights.linesCleared < 0 || weights.makeTenLinesCleared < 0 || weights.fishFreed < 0) return false;
  if (weights.stuckPerPiece >= 0) return false;

  const maxBigRoom =
    49 * weights.blockRoom + 40 * weights.longRoom + 48 * weights.tallRoom + 42 * weights.brainRoom;
  const maxBoard = BOARD_CELLS * weights.openSpaces + maxBigRoom * weights.bigCoralRoom;
  const maxSetup =
    2 * BOARD_SIZE * Math.max(0, weights.makeTenModerate, weights.makeTenEight, weights.makeTenNine);
  const maxNonWinWorld = 16 * weights.linesCleared + BOARD_CELLS * weights.fishFreed + maxBoard;
  const maxNonWinMakeTen =
    16 * weights.makeTenLinesCleared + BOARD_CELLS * weights.fishFreed + maxBoard + maxSetup;

  // Non-winning complete-tray scores must stay strictly below `win` and strictly above stuck-by-1.
  if (maxNonWinWorld >= weights.win) return false;
  if (maxNonWinMakeTen >= weights.win) return false;
  if (weights.stuckPerPiece + maxNonWinWorld >= BOARD_CELLS * weights.holes) return false;

  // Immediate Make Ten clear must strictly dominate any non-immediate sequence (even winning).
  const maxNonFirstMakeTen = weights.win + maxNonWinMakeTen;
  const minFirstMakeTen = weights.makeTenFirstClear + 2 * weights.stuckPerPiece + BOARD_CELLS * weights.holes;
  if (minFirstMakeTen <= maxNonFirstMakeTen) return false;

  return true;
}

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
// Shared end-state scoring (pure; zero module-level mutable scratch)
// ---------------------------------------------------------------------------

export type Reef3DBoardMetrics = {
  readonly openSpaces: number;
  readonly holes: number;
  readonly bigCoralRoom: number;
};

/** Writes `[openSpaces, holes, bigCoralRoom]` into a caller-owned 3-element buffer (zero heap allocation). */
function writeBoardMetrics(lo: number, hi: number, out: Float64Array): void {
  out[0] = BOARD_CELLS - popcount32(lo) - popcount32(hi);

  const upLo = ((lo << 8) | 0x000000ff) >>> 0;
  const upHi = ((hi << 8) | (lo >>> 24)) >>> 0;
  const dnLo = ((lo >>> 8) | (hi << 24)) >>> 0;
  const dnHi = ((hi >>> 8) | 0xff000000) >>> 0;
  const lfLo = (((lo << 1) & 0xfefefefe) | 0x01010101) >>> 0;
  const lfHi = (((hi << 1) & 0xfefefefe) | 0x01010101) >>> 0;
  const rtLo = (((lo >>> 1) & 0x7f7f7f7f) | 0x80808080) >>> 0;
  const rtHi = (((hi >>> 1) & 0x7f7f7f7f) | 0x80808080) >>> 0;
  out[1] = popcount32(~lo & upLo & dnLo & lfLo & rtLo) + popcount32(~hi & upHi & dnHi & lfHi & rtHi);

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

  out[2] =
    (popcount32(b22Lo) + popcount32(b22Hi)) * BOT_BIG_ROOM_BLOCK_WEIGHT +
    (popcount32(h4Lo) + popcount32(h4Hi)) * BOT_BIG_ROOM_LONG_WEIGHT +
    (popcount32(v3Lo) + popcount32(v3Hi)) * BOT_BIG_ROOM_TALL_WEIGHT +
    (popcount32(b23Lo) + popcount32(b23Hi)) * BOT_BIG_ROOM_BRAIN_WEIGHT;
}

/** Computes board metrics (`openSpaces`, `holes`, `bigCoralRoom`) for a 64-cell board array. */
export function reef3DBoardMetrics(board: readonly number[]): Reef3DBoardMetrics {
  const occ = boardOccupancyBits(board);
  const buf = new Float64Array(3);
  writeBoardMetrics(occ.lo, occ.hi, buf);
  return { openSpaces: buf[0], holes: buf[1], bigCoralRoom: buf[2] };
}

function scoreWorldBits(
  lo: number,
  hi: number,
  linesCleared: number,
  fishFreed: number,
  won: boolean,
  remainingUnplaced: number,
  metricBuf: Float64Array,
): number {
  if (won) {
    return BOT_WEIGHT_WIN + linesCleared * BOT_WEIGHT_LINES_CLEARED + fishFreed * BOT_WEIGHT_FISH_FREED;
  }
  writeBoardMetrics(lo, hi, metricBuf);
  return (
    remainingUnplaced * BOT_WEIGHT_STUCK_PER_PIECE +
    linesCleared * BOT_WEIGHT_LINES_CLEARED +
    fishFreed * BOT_WEIGHT_FISH_FREED +
    metricBuf[0] * BOT_WEIGHT_OPEN_SPACES +
    metricBuf[1] * BOT_WEIGHT_HOLES +
    metricBuf[2] * BOT_WEIGHT_BIG_CORAL_ROOM
  );
}

function scoreMakeTenBits(
  lo: number,
  hi: number,
  sums: MakeTenLineSums,
  linesCleared: number,
  fishFreed: number,
  firstMoveCleared: boolean,
  won: boolean,
  remainingUnplaced: number,
  metricBuf: Float64Array,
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
  writeBoardMetrics(lo, hi, metricBuf);
  let tenSetup = 0;
  for (let i = 0; i < BOARD_SIZE; i++) {
    const rs = sums.rowSum[i];
    if (rs > 0 && sums.rowCnt[i] < BOARD_SIZE) {
      tenSetup +=
        rs <= 7
          ? BOT_WEIGHT_MAKE_TEN_LINE_MODERATE
          : rs === 8
            ? BOT_WEIGHT_MAKE_TEN_LINE_EIGHT
            : BOT_WEIGHT_MAKE_TEN_LINE_NINE;
    }
    const cs = sums.colSum[i];
    if (cs > 0 && sums.colCnt[i] < BOARD_SIZE) {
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
    metricBuf[0] * BOT_WEIGHT_OPEN_SPACES +
    metricBuf[1] * BOT_WEIGHT_HOLES +
    metricBuf[2] * BOT_WEIGHT_BIG_CORAL_ROOM +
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
  const occ = boardOccupancyBits(board);
  const metricBuf = new Float64Array(3);

  if (options.targetSum === undefined) {
    return scoreWorldBits(
      occ.lo,
      occ.hi,
      linesCleared,
      fishFreed,
      options.won,
      options.remainingUnplaced,
      metricBuf,
    );
  }

  const sums = makeTenLineSumsFromBoard(board);
  return scoreMakeTenBits(
    occ.lo,
    occ.hi,
    sums,
    linesCleared,
    fishFreed,
    options.firstMoveCleared ?? false,
    options.won,
    options.remainingUnplaced,
    metricBuf,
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

function cellInMask(cell: number, maskLo: number, maskHi: number): boolean {
  if (cell < 0) return false;
  return cell < 32 ? ((maskLo >>> cell) & 1) !== 0 : ((maskHi >>> (cell - 32)) & 1) !== 0;
}

// ---------------------------------------------------------------------------
// Fast exact full-tray search for Worlds 1–6 and Free Play (calls engine rules)
// ---------------------------------------------------------------------------

function planWorldTrayExact(state: Reef3DState, clearFn: typeof clearReefLines): Reef3DBotPlan {
  const activeSlots: { readonly slot: number; readonly shape: number; readonly pl: CoralBitPlacements }[] = [];
  for (let i = 0; i < state.pieces.length; i++) {
    const p = state.pieces[i];
    if (p) activeSlots.push({ slot: i, shape: p.shape, pl: CORAL_BIT_PLACEMENTS[p.shape] });
  }
  const totalPieces = activeSlots.length;
  if (totalPieces === 0) return { moves: [], score: Number.NEGATIVE_INFINITY };

  const rocks = state.rules.rocks;
  const target = state.rules.target;
  const startLines = state.lines;

  const rockBits = boardOccupancyBits([], rocks);
  const rockLo = rockBits.lo;
  const rockHi = rockBits.hi;

  const initOcc = boardOccupancyBits(state.board, rocks);
  const initLo = initOcc.lo;
  const initHi = initOcc.hi;

  let initFishLo = 0;
  let initFishHi = 0;
  for (const f of state.fish) {
    if (f < 32) initFishLo |= 1 << f;
    else initFishHi |= 1 << (f - 32);
  }
  initFishLo >>>= 0;
  initFishHi >>>= 0;

  // Function-scoped scratch buffers (N2: zero module-level mutable state).
  const metricBuf = new Float64Array(3);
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
  const clearOut = new Uint32Array(6); // [lo, hi, fishLo, fishHi, lines, freed]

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
    clearOut[0] = nLo >>> 0;
    clearOut[1] = nHi >>> 0;
    clearOut[2] = nFishLo >>> 0;
    clearOut[3] = nFishHi >>> 0;
    clearOut[4] = res.count;
    clearOut[5] = res.freedFish.length;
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
        const fishArrives = doesFishArriveOnDrop(fLo !== 0 || fHi !== 0, moves);
        for (let k = 0; k < pl.count; k++) {
          const mLo = pl.lo[k];
          const mHi = pl.hi[k];
          if (!coralFitsOccupancyBits(lo, hi, mLo, mHi)) continue;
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
          if (hasFullWorldLineBits(nLo, nHi)) {
            runClear(nLo, nHi, nFLo, nFHi);
            nLo = clearOut[0];
            nHi = clearOut[1];
            nFLo = clearOut[2];
            nFHi = clearOut[3];
            nL += clearOut[4];
            nF += clearOut[5];
          }
          const won = isReef3DTargetReached(startLines + nL, target);
          const sc = scoreWorldBits(nLo, nHi, nL, nF, won, 0, metricBuf);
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
        consider(depth, scoreWorldBits(lo, hi, lines, freed, true, 0, metricBuf));
        return;
      }
    }
    if (depth > 0) {
      consider(depth, scoreWorldBits(lo, hi, lines, freed, false, totalPieces - depth, metricBuf));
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
    const clearMask = worldClearableLineMask(lo, hi, pl.maxInRow, pl.maxInCol);
    const mayAnyClear = clearMask.rowCount > 0 || clearMask.colCount > 0;
    const hasCompleteBest = bestScore > MAX_STUCK_BY_ONE_WORLD_SCORE;
    const fishArrivesNow = doesFishArriveOnDrop(fishLo !== 0 || fishHi !== 0, movesSoFar);

    if (bestScore >= BOT_WEIGHT_WIN) {
      if (!mayAnyClear) return;
      const maxAdd = Math.min(clearMask.rowCount, pl.rows) + Math.min(clearMask.colCount, pl.cols);
      if (!isReef3DTargetReached(startLines + linesCleared + maxAdd, target)) return;
    }

    // Weight-derived sound upper bound for non-clearing placements (never fires while bestScore is stuck).
    let canNonClearBeat = !skipNonClear && bestScore < BOT_WEIGHT_WIN;
    if (hasCompleteBest && canNonClearBeat) {
      writeBoardMetrics(lo, hi, metricBuf);
      const nonClearUpper =
        linesCleared * BOT_WEIGHT_LINES_CLEARED +
        fishFreed * BOT_WEIGHT_FISH_FREED +
        (metricBuf[0] - pl.size) * BOT_WEIGHT_OPEN_SPACES +
        Math.max(0, metricBuf[1] - pl.size) * BOT_WEIGHT_HOLES +
        metricBuf[2] * BOT_WEIGHT_BIG_CORAL_ROOM;
      if (nonClearUpper < bestScore) {
        canNonClearBeat = false;
      }
    }

    // When a complete-tray plan already exists (B1: never drops stuck states when no complete plan exists!):
    // if no placement can clear AND no non-clearing placement can beat or tie `bestScore`, prune cleanly.
    if (hasCompleteBest && !mayAnyClear && !canNonClearBeat) {
      return;
    }

    // Even when a clear is possible, if non-clearing placements cannot beat `bestScore`, check an exact
    // upper bound on clearing placements before scanning `pl`.
    if (hasCompleteBest && mayAnyClear && !canNonClearBeat) {
      const maxLinesAdd = Math.min(clearMask.rowCount, pl.rows) + Math.min(clearMask.colCount, pl.cols);
      const maxFishAdd =
        popcount32(fishLo & clearMask.lo) + popcount32(fishHi & clearMask.hi) + (fishArrivesNow ? 1 : 0);
      const canWinHere = isReef3DTargetReached(startLines + linesCleared + maxLinesAdd, target);
      const clearUpper = canWinHere
        ? BOT_WEIGHT_WIN +
          (linesCleared + maxLinesAdd) * BOT_WEIGHT_LINES_CLEARED +
          (fishFreed + maxFishAdd) * BOT_WEIGHT_FISH_FREED
        : (linesCleared + maxLinesAdd) * BOT_WEIGHT_LINES_CLEARED +
          (fishFreed + maxFishAdd) * BOT_WEIGHT_FISH_FREED +
          MAX_BOARD_FEATURE_SCORE;
      if (clearUpper < bestScore) return;
    }

    const count = pl.count;
    const plLo = pl.lo;
    const plHi = pl.hi;
    const plSpace = pl.space;
    const plFirst = pl.firstCell;
    const clearMaskLo = clearMask.lo;
    const clearMaskHi = clearMask.hi;
    const onlyClearingCanBeat = hasCompleteBest && !canNonClearBeat;

    curSlot[depth] = slot;
    let anyMove = false;
    for (let k = 0; k < count; k++) {
      const mLo = plLo[k];
      const mHi = plHi[k];
      if (!coralFitsOccupancyBits(lo, hi, mLo, mHi)) continue;
      anyMove = true;

      const touchesClearable =
        mayAnyClear && ((mLo & clearMaskLo) !== 0 || (mHi & clearMaskHi) !== 0);
      if (onlyClearingCanBeat && !touchesClearable) continue;

      const pLo = (lo | mLo) >>> 0;
      const pHi = (hi | mHi) >>> 0;
      const full = touchesClearable && hasFullWorldLineBits(pLo, pHi);
      if (!full) {
        if (!canNonClearBeat) continue;
        curSpace[depth] = plSpace[k];
        consider(depth + 1, scoreWorldBits(pLo, pHi, linesCleared, fishFreed, false, 0, metricBuf));
      } else {
        let fLo = fishLo;
        let fHi = fishHi;
        if (fishArrivesNow) {
          const fc = plFirst[k];
          if (fc < 32) fLo = (fLo | (1 << fc)) >>> 0;
          else fHi = (fHi | (1 << (fc - 32))) >>> 0;
        }
        runClear(pLo, pHi, fLo, fHi);
        const nLines = linesCleared + clearOut[4];
        const nFreed = fishFreed + clearOut[5];
        const won = isReef3DTargetReached(startLines + nLines, target);
        curSpace[depth] = plSpace[k];
        consider(depth + 1, scoreWorldBits(clearOut[0], clearOut[1], nLines, nFreed, won, 0, metricBuf));
      }
    }
    if (!anyMove && depth > 0) {
      consider(depth, scoreWorldBits(lo, hi, linesCleared, fishFreed, false, 1, metricBuf));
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
    prevFishCell: number,
    anyClearSoFar: boolean,
  ): void {
    if (remainingCount === 1) {
      const lastIdx = remainingMask === 1 ? 0 : remainingMask === 2 ? 1 : 2;
      evalLast(lo, hi, fishLo, fishHi, lastIdx, depth, linesCleared, fishFreed, movesSoFar, prevSlot, prevCleared);
      return;
    }

    let pairClearMaskLo = 0xffffffff;
    let pairClearMaskHi = 0xffffffff;
    let canRemainingPairClear = true;
    if (remainingCount === 2) {
      let sumRowAdd = 0;
      let sumColAdd = 0;
      let sumSize = 0;
      let maxClearLines = 0;
      for (let i = 0; i < totalPieces; i++) {
        if ((remainingMask & (1 << i)) !== 0) {
          const p = activeSlots[i].pl;
          sumRowAdd += p.maxInRow;
          sumColAdd += p.maxInCol;
          sumSize += p.size;
          maxClearLines += p.rows + p.cols;
        }
      }
      if (bestScore >= BOT_WEIGHT_WIN && !isReef3DTargetReached(startLines + linesCleared + maxClearLines, target)) {
        return;
      }
      const pairMask = worldClearableLineMask(lo, hi, sumRowAdd, sumColAdd);
      pairClearMaskLo = pairMask.lo;
      pairClearMaskHi = pairMask.hi;
      canRemainingPairClear = pairMask.rowCount > 0 || pairMask.colCount > 0;
      if (!canRemainingPairClear && bestScore > MAX_STUCK_BY_ONE_WORLD_SCORE) {
        if (bestScore >= BOT_WEIGHT_WIN) return;
        writeBoardMetrics(lo, hi, metricBuf);
        const upper =
          linesCleared * BOT_WEIGHT_LINES_CLEARED +
          fishFreed * BOT_WEIGHT_FISH_FREED +
          (metricBuf[0] - sumSize) * BOT_WEIGHT_OPEN_SPACES +
          Math.max(0, metricBuf[1] - sumSize) * BOT_WEIGHT_HOLES +
          metricBuf[2] * BOT_WEIGHT_BIG_CORAL_ROOM;
        if (upper < bestScore) return;
      }
    }

    let anyMove = false;
    let seenShapeMask = 0;
    const prevFishRelevant =
      prevFishCell >= 0 && canRemainingPairClear && cellInMask(prevFishCell, pairClearMaskLo, pairClearMaskHi);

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
      const fishArrivesNow = doesFishArriveOnDrop(fishLo !== 0 || fishHi !== 0, movesSoFar);
      const nextMask = remainingMask ^ bit;
      const slotOrderReversible = !prevCleared && prevSlot > slot;
      const stepClearMask = canRemainingPairClear
        ? worldClearableLineMask(lo, hi, pl.maxInRow, pl.maxInCol)
        : null;
      const mayAnyClear = stepClearMask !== null && (stepClearMask.rowCount > 0 || stepClearMask.colCount > 0);
      const stepMaskLo = stepClearMask ? stepClearMask.lo : 0;
      const stepMaskHi = stepClearMask ? stepClearMask.hi : 0;

      curSlot[depth] = slot;

      for (let k = 0; k < count; k++) {
        const mLo = plLo[k];
        const mHi = plHi[k];
        if (!coralFitsOccupancyBits(lo, hi, mLo, mHi)) continue;
        anyMove = true;
        const pLo = (lo | mLo) >>> 0;
        const pHi = (hi | mHi) >>> 0;
        const touchesClearable = mayAnyClear && ((mLo & stepMaskLo) !== 0 || (mHi & stepMaskHi) !== 0);
        const full = touchesClearable && hasFullWorldLineBits(pLo, pHi);

        // Exact order-swap skip: when neither prev nor current clears, `prevSlot > slot` is dominated
        // by `(slot, prevSlot)` unless an arrived fish from prev or current lies on a clearable line!
        const fc = plFirst[k];
        if (!full && slotOrderReversible && !prevFishRelevant) {
          const curFishRelevant =
            canRemainingPairClear &&
            (fishArrivesNow || prevFishCell >= 0) &&
            cellInMask(fc, pairClearMaskLo, pairClearMaskHi);
          if (!curFishRelevant) continue;
        }

        let nLo = pLo;
        let nHi = pHi;
        let nFishLo = fishLo;
        let nFishHi = fishHi;
        if (fishArrivesNow) {
          if (fc < 32) nFishLo = (nFishLo | (1 << fc)) >>> 0;
          else nFishHi = (nFishHi | (1 << (fc - 32))) >>> 0;
        }
        let nLines = linesCleared;
        let nFreed = fishFreed;
        let clearedThisStep = false;
        if (full) {
          runClear(nLo, nHi, nFishLo, nFishHi);
          nLo = clearOut[0];
          nHi = clearOut[1];
          nFishLo = clearOut[2];
          nFishHi = clearOut[3];
          nLines += clearOut[4];
          nFreed += clearOut[5];
          clearedThisStep = clearOut[4] > 0;
        }

        curSpace[depth] = plSpace[k];
        const won = isReef3DTargetReached(startLines + nLines, target);
        if (won) {
          consider(depth + 1, scoreWorldBits(nLo, nHi, nLines, nFreed, true, 0, metricBuf));
          continue;
        }

        const nextAnyClear = anyClearSoFar || clearedThisStep;
        if (remainingCount === 2) {
          const lastIdx = nextMask === 1 ? 0 : nextMask === 2 ? 1 : 2;
          const lastEntry = activeSlots[lastIdx];
          const lastMask = worldClearableLineMask(nLo, nHi, lastEntry.pl.maxInRow, lastEntry.pl.maxInCol);
          const lastCanClear = lastMask.rowCount > 0 || lastMask.colCount > 0;
          const nextWillSkipNonClear = !clearedThisStep && slot > lastEntry.slot;
          const relFishLo = lastCanClear ? (nFishLo & lastMask.lo) >>> 0 : 0;
          const relFishHi = lastCanClear ? (nFishHi & lastMask.hi) >>> 0 : 0;
          const skipBit = nextWillSkipNonClear ? 1n : 0n;
          const key =
            BigInt(nLo) |
            (BigInt(nHi) << 32n) |
            (BigInt(nLines) << 64n) |
            (BigInt(nFreed) << 70n) |
            (skipBit << 75n) |
            (BigInt(relFishLo) << 76n) |
            (BigInt(relFishHi) << 108n);
          const seen = visitedDepth2[lastIdx];
          if (seen.has(key)) continue;
          seen.add(key);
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
          fishArrivesNow ? fc : -1,
          nextAnyClear,
        );
      }
    }

    if (!anyMove && depth > 0) {
      consider(depth, scoreWorldBits(lo, hi, linesCleared, fishFreed, false, remainingCount, metricBuf));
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
    -1,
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
// Fast exact full-tray search for Make Ten Reef (calls engine rules)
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
  for (let i = 0; i < BOARD_CELLS; i++) board[i] = state.board[i];
  const sums = makeTenLineSumsFromBoard(state.board, rocks);
  const initOcc = boardOccupancyBits(state.board, rocks);
  const initLo = initOcc.lo;
  const initHi = initOcc.hi;
  const rockOcc = rocks.length > 0 ? boardOccupancyBits([], rocks) : { lo: 0, hi: 0 };
  const rockLo = rockOcc.lo;
  const rockHi = rockOcc.hi;

  let initFishLo = 0;
  let initFishHi = 0;
  for (const f of state.fish) {
    if (f < 32) initFishLo |= 1 << f;
    else initFishHi |= 1 << (f - 32);
  }
  initFishLo >>>= 0;
  initFishHi >>>= 0;

  // Single-row / single-col clear dominance and fast post-clear upper bounds assume no
  // pre-existing complete 10-line (true on every settled valid state) and no fish on empty cells.
  let hasPreExistingTen = false;
  for (let i = 0; i < BOARD_SIZE; i++) {
    if (
      isMakeTenLineComplete(sums.rowCnt[i], sums.rowSum[i], targetSum) ||
      isMakeTenLineComplete(sums.colCnt[i], sums.colSum[i], targetSum)
    ) {
      hasPreExistingTen = true;
      break;
    }
  }
  const fishOnEmpty = (initFishLo & ~initLo) !== 0 || (initFishHi & ~initHi) !== 0;
  const exactSingleLineSafe = !hasPreExistingTen && !fishOnEmpty;

  // Function-scoped scratch buffers (N2).
  const metricBuf = new Float64Array(3);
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

  // Key includes relevant fish on clearable lines AND whether any fish remains on the board
  // (`hasAnyFish`), because two paths can reach the identical post-clear board with different
  // fish positions (exercised in tests/reef-3d-planning-bot.test.ts) or different `doesFishArriveOnDrop`.
  function boardKey(
    b: Uint8Array,
    lines: number,
    freed: number,
    fishLo: number,
    fishHi: number,
    hasAnyFish: boolean,
    firstClear: boolean,
    skipFlag: boolean,
  ): string {
    let s = `${lines},${freed},${fishLo},${fishHi},${hasAnyFish ? 1 : 0},${firstClear ? 1 : 0},${skipFlag ? 1 : 0}|`;
    for (let i = 0; i < BOARD_CELLS; i++) {
      if (b[i] > 0) s += `${i}:${b[i]},`;
    }
    return s;
  }

  // Exact greedy warm-start seeds `bestScore` with a real legal sequence.
  function warmStartMakeTen(): void {
    const wb = board.slice();
    const wSums: MakeTenLineSums = {
      rowSum: sums.rowSum.slice(),
      colSum: sums.colSum.slice(),
      rowCnt: sums.rowCnt.slice(),
      colCnt: sums.colCnt.slice(),
    };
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
        const fishArr = doesFishArriveOnDrop(fLo !== 0 || fHi !== 0, moves);
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            const sp = (r << 3) + c;
            const status = makeTenPlacementStatus(wb, rocks, wSums, r, c, val, targetSum);
            if (status === "blocked" || status === "past-ten") continue;
            wb[sp] = val;
            wSums.rowSum[r] += val;
            wSums.colSum[c] += val;
            wSums.rowCnt[r]++;
            wSums.colCnt[c]++;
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
            if (status === "clears") {
              const res = applyClearEngine(wb, nFLo, nFHi);
              saved = [];
              for (const ci of res.cells) {
                const cv = wb[ci];
                saved.push([ci, cv]);
                wb[ci] = 0;
                if (ci < 32) nLo = (nLo & ~(1 << ci)) >>> 0;
                else nHi = (nHi & ~(1 << (ci - 32))) >>> 0;
                wSums.rowSum[ci >>> 3] -= cv;
                wSums.colSum[ci & 7] -= cv;
                wSums.rowCnt[ci >>> 3]--;
                wSums.colCnt[ci & 7]--;
              }
              nL += res.count;
              nF += res.freedFish.length;
              if (step === 0 && res.count > 0) nFirst = true;
            }
            const won = isReef3DTargetReached(startLines + nL, target);
            const sc = scoreMakeTenBits(nLo, nHi, wSums, nL, nF, nFirst, won, 0, metricBuf);
            if (sc > stepBest) {
              stepBest = sc;
              bIdx = idx;
              bSp = sp;
            }
            if (saved) {
              for (const [ci, cv] of saved) {
                wb[ci] = cv;
                wSums.rowSum[ci >>> 3] += cv;
                wSums.colSum[ci & 7] += cv;
                wSums.rowCnt[ci >>> 3]++;
                wSums.colCnt[ci & 7]++;
              }
            }
            wb[sp] = 0;
            wSums.rowSum[r] -= val;
            wSums.colSum[c] -= val;
            wSums.rowCnt[r]--;
            wSums.colCnt[c]--;
          }
        }
      }
      if (bIdx < 0) break;
      const val = activeSlots[bIdx].value;
      const r = bSp >>> 3;
      const c = bSp & 7;
      const fishArr = doesFishArriveOnDrop(fLo !== 0 || fHi !== 0, moves);
      const status = makeTenPlacementStatus(wb, rocks, wSums, r, c, val, targetSum);
      wb[bSp] = val;
      wSums.rowSum[r] += val;
      wSums.colSum[c] += val;
      wSums.rowCnt[r]++;
      wSums.colCnt[c]++;
      if (bSp < 32) lo = (lo | (1 << bSp)) >>> 0;
      else hi = (hi | (1 << (bSp - 32))) >>> 0;
      if (fishArr) {
        if (bSp < 32) fLo = (fLo | (1 << bSp)) >>> 0;
        else fHi = (fHi | (1 << (bSp - 32))) >>> 0;
      }
      if (status === "clears") {
        const res = applyClearEngine(wb, fLo, fHi);
        for (const ci of res.cells) {
          const cv = wb[ci];
          wb[ci] = 0;
          if (ci < 32) lo = (lo & ~(1 << ci)) >>> 0;
          else hi = (hi & ~(1 << (ci - 32))) >>> 0;
          wSums.rowSum[ci >>> 3] -= cv;
          wSums.colSum[ci & 7] -= cv;
          wSums.rowCnt[ci >>> 3]--;
          wSums.colCnt[ci & 7]--;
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
      if (isReef3DTargetReached(startLines + lines, target)) {
        consider(depth, scoreMakeTenBits(lo, hi, wSums, lines, freed, firstCleared, true, 0, metricBuf));
        return;
      }
    }
    if (depth > 0) {
      consider(
        depth,
        scoreMakeTenBits(lo, hi, wSums, lines, freed, firstCleared, false, totalPieces - depth, metricBuf),
      );
    }
  }
  warmStartMakeTen();

  // Check whether any legal immediate ten-maker exists at depth 0 using canonical `makeTenPlacementStatus`.
  let hasImmediateTen = false;
  for (let idx = 0; idx < totalPieces && !hasImmediateTen; idx++) {
    const val = activeSlots[idx].value;
    for (let r = 0; r < BOARD_SIZE && !hasImmediateTen; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (makeTenPlacementStatus(board, rocks, sums, r, c, val, targetSum) === "clears") {
          hasImmediateTen = true;
          break;
        }
      }
    }
  }

  const seenDepth1Clear = [new Set<string>(), new Set<string>(), new Set<string>()];
  const seenDepth2Clear = [new Set<string>(), new Set<string>(), new Set<string>()];

  /**
   * Returns true iff `cur[0..prefixLen-1]` is strictly worse lexicographically than
   * `best[0..bestLen-1]` (or extends `best` beyond `bestLen`), so no completion of this
   * prefix can win a score tie against `best`.
   */
  function isPrefixStrictlyWorse(prefixLen: number): boolean {
    if (bestLen === 0) return false;
    const n = prefixLen < bestLen ? prefixLen : bestLen;
    for (let i = 0; i < n; i++) {
      if (curSlot[i] !== bestSlot[i]) return curSlot[i] > bestSlot[i];
      if (curSpace[i] !== bestSpace[i]) return curSpace[i] > bestSpace[i];
    }
    return prefixLen >= bestLen;
  }

  function evalLastMakeTen(
    lo: number,
    hi: number,
    fishLo: number,
    fishHi: number,
    entry: { readonly slot: number; readonly value: number },
    depth: number,
    linesCleared: number,
    fishFreed: number,
    movesSoFar: number,
    prevSlot: number,
    prevCleared: boolean,
    firstMoveCleared: boolean,
    hasCompleteBest: boolean,
  ): void {
    const val = entry.value;
    const slot = entry.slot;
    const firstBonus = firstMoveCleared ? BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR : 0;
    const fishArrivesNow = doesFishArriveOnDrop(fishLo !== 0 || fishHi !== 0, movesSoFar);
    const clearLines = makeTenClearableLinesForValue(sums, val, targetSum);
    const mayClear = clearLines.rowCount > 0 || clearLines.colCount > 0;
    const onlyImmediateTens = depth === 0 && hasImmediateTen;
    const canSkipNonClear = !prevCleared && prevSlot > slot;
    const prefixWorse = isPrefixStrictlyWorse(depth);

    let canNonClearBeat = true;
    if (hasCompleteBest) {
      if (onlyImmediateTens || canSkipNonClear || bestScore >= firstBonus + BOT_WEIGHT_WIN) {
        canNonClearBeat = false;
      } else {
        writeBoardMetrics(lo, hi, metricBuf);
        const nonClearOcc = BOARD_CELLS - (metricBuf[0] - 1);
        const nonClearUpper =
          firstBonus +
          linesCleared * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
          fishFreed * BOT_WEIGHT_FISH_FREED +
          (metricBuf[0] - 1) * BOT_WEIGHT_OPEN_SPACES +
          Math.max(0, metricBuf[1] - 1) * BOT_WEIGHT_HOLES +
          metricBuf[2] * BOT_WEIGHT_BIG_CORAL_ROOM +
          2 * Math.min(BOARD_SIZE, nonClearOcc) * MAX_MAKE_TEN_LINE_WEIGHT;
        if (prefixWorse ? nonClearUpper <= bestScore : nonClearUpper < bestScore) {
          canNonClearBeat = false;
        }
      }
    }

    if (!canNonClearBeat && !mayClear) return;

    curSlot[depth] = slot;

    function evalClearAt(r: number, c: number, rowClears: boolean, colClears: boolean): void {
      const sp = (r << 3) + c;
      curSpace[depth] = sp;
      const nFishLo = fishArrivesNow && sp < 32 ? (fishLo | (1 << sp)) >>> 0 : fishLo;
      const nFishHi = fishArrivesNow && sp >= 32 ? (fishHi | (1 << (sp - 32))) >>> 0 : fishHi;

      if (exactSingleLineSafe && hasCompleteBest && rowClears !== colClears) {
        const seqWorse = isPrefixStrictlyWorse(depth + 1);
        let cLo: number;
        let cHi: number;
        let freedNow: number;
        if (rowClears) {
          const rMask = (0xff << ((r & 3) << 3)) >>> 0;
          cLo = r < 4 ? ((lo & ~rMask) | (rockLo & rMask)) >>> 0 : lo;
          cHi = r >= 4 ? ((hi & ~rMask) | (rockHi & rMask)) >>> 0 : hi;
          freedNow = popcount32((r < 4 ? nFishLo : nFishHi) & rMask);
        } else {
          const cMask = (0x01010101 << c) >>> 0;
          cLo = ((lo & ~cMask) | (rockLo & cMask)) >>> 0;
          cHi = ((hi & ~cMask) | (rockHi & cMask)) >>> 0;
          freedNow = popcount32(nFishLo & cMask) + popcount32(nFishHi & cMask);
        }
        const nLines = linesCleared + 1;
        const nFreed = fishFreed + freedNow;
        const won = isReef3DTargetReached(startLines + nLines, target);
        const nFirstClear = depth === 0 ? true : firstMoveCleared;
        const fb = nFirstClear ? BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR : 0;
        if (won) {
          const winScore =
            fb +
            BOT_WEIGHT_WIN +
            nLines * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
            nFreed * BOT_WEIGHT_FISH_FREED;
          if (seqWorse ? winScore <= bestScore : winScore < bestScore) return;
        } else {
          writeBoardMetrics(cLo, cHi, metricBuf);
          const upper =
            fb +
            nLines * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
            nFreed * BOT_WEIGHT_FISH_FREED +
            metricBuf[0] * BOT_WEIGHT_OPEN_SPACES +
            metricBuf[1] * BOT_WEIGHT_HOLES +
            metricBuf[2] * BOT_WEIGHT_BIG_CORAL_ROOM +
            2 * Math.min(BOARD_SIZE, BOARD_CELLS - metricBuf[0]) * MAX_MAKE_TEN_LINE_WEIGHT;
          if (seqWorse ? upper <= bestScore : upper < bestScore) return;
        }
      }

      const rs = sums.rowSum[r];
      const cs = sums.colSum[c];
      board[sp] = val;
      sums.rowSum[r] = rs + val;
      sums.colSum[c] = cs + val;
      sums.rowCnt[r]++;
      sums.colCnt[c]++;
      curSpace[depth] = sp;

      let nLo = sp < 32 ? (lo | (1 << sp)) >>> 0 : lo;
      let nHi = sp >= 32 ? (hi | (1 << (sp - 32))) >>> 0 : hi;
      const res = applyClearEngine(board, nFishLo, nFishHi);
      const savedCells: number[] = [];
      const savedVals: number[] = [];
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
        sums.rowSum[cr] -= cv;
        sums.colSum[cc] -= cv;
        sums.rowCnt[cr]--;
        sums.colCnt[cc]--;
      }
      const nLines = linesCleared + res.count;
      const nFreed = fishFreed + res.freedFish.length;
      const nFirstClear = depth === 0 ? res.count > 0 : firstMoveCleared;
      const won = isReef3DTargetReached(startLines + nLines, target);
      consider(
        depth + 1,
        scoreMakeTenBits(nLo, nHi, sums, nLines, nFreed, nFirstClear, won, 0, metricBuf),
      );

      for (let i = 0; i < savedCells.length; i++) {
        const ci = savedCells[i];
        const cv = savedVals[i];
        board[ci] = cv;
        const cr = ci >>> 3;
        const cc = ci & 7;
        sums.rowSum[cr] += cv;
        sums.colSum[cc] += cv;
        sums.rowCnt[cr]++;
        sums.colCnt[cc]++;
      }
      board[sp] = 0;
      sums.rowSum[r] = rs;
      sums.colSum[c] = cs;
      sums.rowCnt[r]--;
      sums.colCnt[c]--;
    }

    // Fast path: when only clearing moves can beat `bestScore`, scan only clearable rows/cols
    // with exact single-row / single-col clear dominance (smallest space strictly wins tie-break).
    if (!canNonClearBeat) {
      if (clearLines.rowMask !== 0) {
        for (let r = 0; r < BOARD_SIZE; r++) {
          if ((clearLines.rowMask & (1 << r)) === 0) continue;
          let doneSingleRow = false;
          for (let c = 0; c < BOARD_SIZE; c++) {
            const colClears = (clearLines.colMask & (1 << c)) !== 0;
            if (!colClears && doneSingleRow && exactSingleLineSafe) continue;
            if (makeTenPlacementStatus(board, rocks, sums, r, c, val, targetSum) !== "clears") continue;
            if (!colClears) {
              doneSingleRow = true;
              evalClearAt(r, c, true, false);
            } else {
              evalClearAt(r, c, true, true);
            }
          }
        }
      }
      if (clearLines.colMask !== 0) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          if ((clearLines.colMask & (1 << c)) === 0) continue;
          for (let r = 0; r < BOARD_SIZE; r++) {
            if ((clearLines.rowMask & (1 << r)) !== 0) continue;
            if (makeTenPlacementStatus(board, rocks, sums, r, c, val, targetSum) !== "clears") continue;
            evalClearAt(r, c, false, true);
            if (exactSingleLineSafe) break;
          }
        }
      }
      return;
    }

    // General path: evaluate both clears (with single-line dominance) and non-clears,
    // and record stuck-by-1 end states when no legal move exists (`!anyMove`).
    let anyMove = false;
    let doneSingleRowMask = 0;
    let doneSingleColMask = 0;

    for (let r = 0; r < BOARD_SIZE; r++) {
      const rs = sums.rowSum[r];
      if (isMakeTenSumPastTarget(rs + val, targetSum)) continue;
      const rowClears = (clearLines.rowMask & (1 << r)) !== 0;
      const rowOff = r << 3;
      for (let c = 0; c < BOARD_SIZE; c++) {
        const sp = rowOff + c;
        const status = makeTenPlacementStatus(board, rocks, sums, r, c, val, targetSum);
        if (status === "blocked" || status === "past-ten") continue;
        anyMove = true;

        if (status === "clears") {
          const colClears = (clearLines.colMask & (1 << c)) !== 0;
          if (exactSingleLineSafe) {
            if (rowClears && !colClears) {
              if ((doneSingleRowMask & (1 << r)) !== 0) continue;
              doneSingleRowMask |= 1 << r;
            } else if (!rowClears && colClears) {
              if ((doneSingleColMask & (1 << c)) !== 0) continue;
              doneSingleColMask |= 1 << c;
            }
          }
          evalClearAt(r, c, rowClears, colClears);
        } else {
          if (onlyImmediateTens || canSkipNonClear) continue;
          const cs = sums.colSum[c];
          sums.rowSum[r] = rs + val;
          sums.colSum[c] = cs + val;
          sums.rowCnt[r]++;
          sums.colCnt[c]++;
          curSpace[depth] = sp;
          const pLo = sp < 32 ? (lo | (1 << sp)) >>> 0 : lo;
          const pHi = sp >= 32 ? (hi | (1 << (sp - 32))) >>> 0 : hi;
          consider(
            depth + 1,
            scoreMakeTenBits(
              pLo,
              pHi,
              sums,
              linesCleared,
              fishFreed,
              firstMoveCleared,
              false,
              0,
              metricBuf,
            ),
          );
          sums.rowSum[r] = rs;
          sums.colSum[c] = cs;
          sums.rowCnt[r]--;
          sums.colCnt[c]--;
        }
      }
    }

    if (!anyMove && depth > 0) {
      consider(
        depth,
        scoreMakeTenBits(
          lo,
          hi,
          sums,
          linesCleared,
          fishFreed,
          firstMoveCleared,
          false,
          1,
          metricBuf,
        ),
      );
    }
  }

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
    prevFishCell: number,
    firstMoveCleared: boolean,
    anyClearSoFar: boolean,
  ): void {
    const firstBonus = firstMoveCleared ? BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR : 0;
    const stuckThreshold = firstMoveCleared ? MAX_STUCK_BY_ONE_MAKE_TEN_SCORE : MAX_STUCK_BY_ONE_WORLD_SCORE;
    const hasCompleteBest = bestScore > stuckThreshold;

    if (remainingCount === 1) {
      const lastIdx = remainingMask === 1 ? 0 : remainingMask === 2 ? 1 : 2;
      evalLastMakeTen(
        lo,
        hi,
        fishLo,
        fishHi,
        activeSlots[lastIdx],
        depth,
        linesCleared,
        fishFreed,
        movesSoFar,
        prevSlot,
        prevCleared,
        firstMoveCleared,
        hasCompleteBest,
      );
      return;
    }

    if (remainingCount === 2 && hasCompleteBest) {
      let v1 = -1;
      let v2 = -1;
      for (let i = 0; i < totalPieces; i++) {
        if ((remainingMask & (1 << i)) !== 0) {
          if (v1 < 0) v1 = activeSlots[i].value;
          else v2 = activeSlots[i].value;
        }
      }
      const prefixWorse = isPrefixStrictlyWorse(depth);
      const { existingClearable, pairCompletesEmpty } = makeTenPairClearInfo(sums, v1, v2, targetSum);
      if (!existingClearable && !pairCompletesEmpty) {
        if (bestScore >= firstBonus + BOT_WEIGHT_WIN) return;
        writeBoardMetrics(lo, hi, metricBuf);
        const nonClearOcc = BOARD_CELLS - (metricBuf[0] - 2);
        const upper =
          firstBonus +
          linesCleared * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
          fishFreed * BOT_WEIGHT_FISH_FREED +
          (metricBuf[0] - 2) * BOT_WEIGHT_OPEN_SPACES +
          Math.max(0, metricBuf[1] - 2) * BOT_WEIGHT_HOLES +
          metricBuf[2] * BOT_WEIGHT_BIG_CORAL_ROOM +
          2 * Math.min(BOARD_SIZE, nonClearOcc) * MAX_MAKE_TEN_LINE_WEIGHT;
        if (prefixWorse ? upper <= bestScore : upper < bestScore) return;
      } else if (!existingClearable && pairCompletesEmpty && exactSingleLineSafe) {
        // Exact bound: no existing non-empty line can clear, so the only possible clear places
        // both v1 and v2 on one empty line, clearing 1 line and returning to `(lo, hi, sums)`.
        const arr1 = doesFishArriveOnDrop(fishLo !== 0 || fishHi !== 0, movesSoFar);
        const arr2 = doesFishArriveOnDrop(true, movesSoFar + 1);
        const maxFishAdd = (arr1 ? 1 : 0) + (arr2 ? 1 : 0);
        const nextLines = linesCleared + 1;
        const clearWon = isReef3DTargetReached(startLines + nextLines, target);
        const clearBound = scoreMakeTenBits(
          lo,
          hi,
          sums,
          nextLines,
          fishFreed + maxFishAdd,
          firstMoveCleared,
          clearWon,
          0,
          metricBuf,
        );
        let totalBound = clearBound;
        if (bestScore < firstBonus + BOT_WEIGHT_WIN) {
          writeBoardMetrics(lo, hi, metricBuf);
          const nonClearOcc = BOARD_CELLS - (metricBuf[0] - 2);
          const nonClearUpper =
            firstBonus +
            linesCleared * BOT_WEIGHT_MAKE_TEN_LINES_CLEARED +
            fishFreed * BOT_WEIGHT_FISH_FREED +
            (metricBuf[0] - 2) * BOT_WEIGHT_OPEN_SPACES +
            Math.max(0, metricBuf[1] - 2) * BOT_WEIGHT_HOLES +
            metricBuf[2] * BOT_WEIGHT_BIG_CORAL_ROOM +
            2 * Math.min(BOARD_SIZE, nonClearOcc) * MAX_MAKE_TEN_LINE_WEIGHT;
          if (nonClearUpper > totalBound) totalBound = nonClearUpper;
        }
        if (prefixWorse ? totalBound <= bestScore : totalBound < bestScore) return;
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
      const fishArrivesNow = doesFishArriveOnDrop(fishLo !== 0 || fishHi !== 0, movesSoFar);
      const onlyImmediateTens = depth === 0 && hasImmediateTen;
      const clearLines = makeTenClearableLinesForValue(sums, val, targetSum);

      if (onlyImmediateTens && clearLines.rowCount === 0 && clearLines.colCount === 0) continue;

      const lastIdx = remainingCount === 2 ? (nextMask === 1 ? 0 : nextMask === 2 ? 1 : 2) : -1;
      const lastVal = lastIdx >= 0 ? activeSlots[lastIdx].value : 0;
      const swapCandidate = !prevCleared && prevSlot > slot;
      const swapFishDiffers = (prevFishCell >= 0) !== fishArrivesNow;

      curSlot[depth] = slot;
      let doneSingleRowMask = 0;
      let doneSingleColMask = 0;

      for (let r = 0; r < BOARD_SIZE; r++) {
        const rs = sums.rowSum[r];
        if (isMakeTenSumPastTarget(rs + val, targetSum)) continue;
        const rowClears = (clearLines.rowMask & (1 << r)) !== 0;
        const rowOff = r << 3;
        for (let c = 0; c < BOARD_SIZE; c++) {
          const sp = rowOff + c;
          const status = makeTenPlacementStatus(board, rocks, sums, r, c, val, targetSum);
          if (status === "blocked" || status === "past-ten") continue;
          anyMove = true;
          const clears = status === "clears";

          if (onlyImmediateTens && !clears) continue;
          if (!clears && swapCandidate && !swapFishDiffers) continue;

          if (clears && exactSingleLineSafe) {
            const colClears = (clearLines.colMask & (1 << c)) !== 0;
            if (rowClears && !colClears) {
              if ((doneSingleRowMask & (1 << r)) !== 0) continue;
              doneSingleRowMask |= 1 << r;
            } else if (!rowClears && colClears) {
              if ((doneSingleColMask & (1 << c)) !== 0) continue;
              doneSingleColMask |= 1 << c;
            }
          }

          const cs = sums.colSum[c];
          board[sp] = val;
          sums.rowSum[r] = rs + val;
          sums.colSum[c] = cs + val;
          sums.rowCnt[r]++;
          sums.colCnt[c]++;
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
            let skip = false;
            if (remainingCount === 2 && (swapCandidate || anyClearSoFar)) {
              const lastClear = makeTenClearableLinesForValue(sums, lastVal, targetSum);
              if (swapCandidate) {
                // Exact fish-clearability swap check: our order's differing fish only matters if
                // `lastVal` can clear a line containing it; otherwise the swapped earlier order
                // reaches the identical board with >= fish freed and strictly better tie-break.
                const myFish = prevFishCell >= 0 ? prevFishCell : sp;
                const myFishClearable =
                  (lastClear.rowMask & (1 << (myFish >>> 3))) !== 0 ||
                  (lastClear.colMask & (1 << (myFish & 7))) !== 0;
                if (!myFishClearable) skip = true;
              }
              if (!skip && anyClearSoFar) {
                const relFishLo = (nFishLo & lastClear.cellLo) >>> 0;
                const relFishHi = (nFishHi & lastClear.cellHi) >>> 0;
                const hasAnyFish = nFishLo !== 0 || nFishHi !== 0;
                const nextSkipFlag = slot > activeSlots[lastIdx].slot;
                const key = boardKey(
                  board,
                  linesCleared,
                  fishFreed,
                  relFishLo,
                  relFishHi,
                  hasAnyFish,
                  firstMoveCleared,
                  nextSkipFlag,
                );
                if (seenDepth2Clear[lastIdx].has(key)) skip = true;
                else seenDepth2Clear[lastIdx].add(key);
              }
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
                fishArrivesNow ? sp : -1,
                firstMoveCleared,
                anyClearSoFar,
              );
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
              sums.rowSum[cr] -= cv;
              sums.colSum[cc] -= cv;
              sums.rowCnt[cr]--;
              sums.colCnt[cc]--;
            }
            for (let i = 0; i < res.freedFish.length; i++) {
              const fi = res.freedFish[i];
              if (fi < 32) nFishLo = (nFishLo & ~(1 << fi)) >>> 0;
              else nFishHi = (nFishHi & ~(1 << (fi - 32))) >>> 0;
            }
            const nLines = linesCleared + res.count;
            const nFreed = fishFreed + res.freedFish.length;
            const nFirstClear = depth === 0 ? res.count > 0 : firstMoveCleared;
            const won = isReef3DTargetReached(startLines + nLines, target);

            if (won) {
              consider(
                depth + 1,
                scoreMakeTenBits(
                  nLo,
                  nHi,
                  sums,
                  nLines,
                  nFreed,
                  nFirstClear,
                  true,
                  0,
                  metricBuf,
                ),
              );
            } else {
              let skip = false;
              if (depth === 0) {
                const hasAnyFish = nFishLo !== 0 || nFishHi !== 0;
                const key = boardKey(board, nLines, nFreed, nFishLo, nFishHi, hasAnyFish, nFirstClear, false);
                if (seenDepth1Clear[idx].has(key)) skip = true;
                else seenDepth1Clear[idx].add(key);
              } else if (remainingCount === 2) {
                const lastClear = makeTenClearableLinesForValue(sums, lastVal, targetSum);
                const relFishLo = (nFishLo & lastClear.cellLo) >>> 0;
                const relFishHi = (nFishHi & lastClear.cellHi) >>> 0;
                const hasAnyFish = nFishLo !== 0 || nFishHi !== 0;
                const key = boardKey(board, nLines, nFreed, relFishLo, relFishHi, hasAnyFish, nFirstClear, false);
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
                  -1,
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
              sums.rowSum[cr] += cv;
              sums.colSum[cc] += cv;
              sums.rowCnt[cr]++;
              sums.colCnt[cc]++;
            }
          }

          board[sp] = 0;
          sums.rowSum[r] = rs;
          sums.colSum[c] = cs;
          sums.rowCnt[r]--;
          sums.colCnt[c]--;
        }
      }
    }

    if (!anyMove && depth > 0) {
      consider(
        depth,
        scoreMakeTenBits(
          lo,
          hi,
          sums,
          linesCleared,
          fishFreed,
          firstMoveCleared,
          false,
          remainingCount,
          metricBuf,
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
    -1,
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
        const won = isReef3DTargetReached(state.lines + nLines, target);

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
    const sums = makeTenLineSumsFromBoard(after.board, after.rules.rocks);
    for (let i = 0; i < BOARD_SIZE; i++) {
      if (isMakeTenSumPastTarget(sums.rowSum[i], targetSum)) {
        problems.push(`Make Ten row ${i} sum ${sums.rowSum[i]} exceeds ${targetSum} after move ${after.moves}.`);
      }
      if (isMakeTenSumPastTarget(sums.colSum[i], targetSum)) {
        problems.push(`Make Ten col ${i} sum ${sums.colSum[i]} exceeds ${targetSum} after move ${after.moves}.`);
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

  // Also verify canonical `canPlaceReef3DCoralAt` consistency on occupied cells for completeness.
  const probe = engine.create("w1-1", 101, false);
  const probePiece: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
  if (canPlaceReef3DCoralAt(probe.board, probePiece, 7, 0, probe.rules.rocks, probe.rules.targetSum)) {
    problems.push("Broken engine: canPlaceReef3DCoralAt allowed occupied space (7, 0).");
  }

  return { ok: problems.length === 0, problems };
}
