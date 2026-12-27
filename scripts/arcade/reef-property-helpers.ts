/**
 * Deterministic property-proof helpers for Reef Builder 3D's kind dealer and Make Ten Reef
 * (RB1.10, issue #584).
 *
 * Shared by:
 * - `scripts/arcade/prove-reef-properties.ts` (full 10,000 random reefs + all bot-reached reefs)
 * - `tests/reef-3d-property-proofs.test.ts` (CI-budgeted property suite + deliberate break probes)
 *
 * Strictly pure and deterministic: seeded via `nextRandom`, zero `Math.random`, zero clock reads,
 * zero modifications to engine/dealer/bot modules.
 */
import { nextRandom } from "../../src/arcade/types";
import { playReef3DBotRound, realReef3DEngine, type Reef3DBotEngine } from "../../src/arcade/games/reef-builder/play/bot";
import { clearReefLines } from "../../src/arcade/games/reef-builder/play/clear";
import { BOARD_CELLS, BOARD_SIZE, CORALS, POLYP_INDEX, ROCK_VALUE, TRAY_SIZE } from "../../src/arcade/games/reef-builder/play/corals";
import {
  dealKindReef3DTray,
  dealMakeTenReef3DTray,
  KIND_DEALER_MAX_DRAWS,
  KIND_DEALER_MAX_PLACEMENTS,
  KIND_DEALER_MAX_TOTAL_PLACEMENTS,
  makeTenFinishingValues,
  proveReef3DTray,
  type KindDealResult,
} from "../../src/arcade/games/reef-builder/play/dealer";
import {
  applyReef3DTide,
  createReef3D,
  MAKE_TEN_TIDE_WASH_ROWS,
  reduceReef3D,
} from "../../src/arcade/games/reef-builder/play/engine3d";
import { MAKE_TEN_SUM, reef3DLevel, reef3DLevels, type Reef3DLevel } from "../../src/arcade/games/reef-builder/play/levels3d";
import { provedReef } from "../../src/arcade/games/reef-builder/play/proved";
import { makeTenLineSumsFromBoard } from "../../src/arcade/games/reef-builder/play/rulesFast";
import {
  canPlaceCoralAt,
  effectiveReef3DPool,
  hasLegalReef3DMove,
  rulesForReef3DLevel,
  validReef3DState,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "../../src/arcade/games/reef-builder/play/state";
import { playReef3DSlippingRound, reefSlipPatternSeed } from "./reef-measures";

export const REEF_DEALER_MAX_CHECK_PLACEMENTS = KIND_DEALER_MAX_PLACEMENTS; // 2,000 (spec)
export const REEF_DEALER_MAX_DEAL_PLACEMENTS = KIND_DEALER_MAX_TOTAL_PLACEMENTS; // 24,000 (lead note)
export const REEF_FULL_RANDOM_REEFS = 10_000 as const;

const WORLD_ROCK_LAYOUTS: readonly (readonly number[])[] = Object.freeze([
  Object.freeze([]),
  Object.freeze([]),
  Object.freeze([]),
  Object.freeze([18, 45]),
  Object.freeze([10, 26, 37, 53]),
  Object.freeze([9, 22, 33, 46, 49, 62]),
]);

const WORLD_IDS_FOR_LAYOUT = ["w1-1", "w2-1", "w3-1", "w4-1", "w5-1", "w6-1"] as const;

export type DealerSeams = {
  readonly dealKind: typeof dealKindReef3DTray;
  readonly proveTray: typeof proveReef3DTray;
  readonly applyTide: typeof applyReef3DTide;
};

export const realDealerSeams: DealerSeams = Object.freeze({
  dealKind: dealKindReef3DTray,
  proveTray: proveReef3DTray,
  applyTide: applyReef3DTide,
});

export type MakeTenSeams = {
  readonly dealMakeTen: typeof dealMakeTenReef3DTray;
  readonly proveTray: typeof proveReef3DTray;
  readonly reduce: typeof reduceReef3D;
  readonly applyTide: typeof applyReef3DTide;
};

export const realMakeTenSeams: MakeTenSeams = Object.freeze({
  dealMakeTen: dealMakeTenReef3DTray,
  proveTray: proveReef3DTray,
  reduce: reduceReef3D,
  applyTide: applyReef3DTide,
});

export type DealerPropertyStats = {
  readonly botReefsChecked: number;
  readonly botTidesChecked: number;
  readonly randomReefsChecked: number;
  readonly randomTidesChecked: number;
  readonly totalDealsChecked: number;
  readonly fallbackDeals: number;
  readonly fullDeals: number;
  readonly maxCheckPlacements: number;
  readonly maxDealPlacements: number;
  readonly ok: boolean;
  readonly failures: readonly string[];
};

export type MakeTenPropertyStats = {
  readonly botReefsChecked: number;
  readonly botDropsChecked: number;
  readonly botSwapsChecked: number;
  readonly botTidesChecked: number;
  readonly randomReefsChecked: number;
  readonly randomDropsChecked: number;
  readonly swapTriggerChecks: number;
  readonly noSwapChecks: number;
  readonly tideTriggerChecks: number;
  readonly fallbackDeals: number;
  readonly maxCheckPlacements: number;
  readonly maxDealPlacements: number;
  readonly ok: boolean;
  readonly failures: readonly string[];
};

function stateHasLegalMove(state: Reef3DState): boolean {
  return hasLegalReef3DMove(state.board, state.pieces, state.rules.rocks, state.rules.targetSum);
}

function countOpenSpaces(board: readonly number[]): number {
  let open = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === 0) open++;
  }
  return open;
}

function isThreePolypFallback(pieces: readonly (Reef3DTrayPiece | null)[]): boolean {
  return (
    pieces.length === TRAY_SIZE &&
    pieces.every((p) => p !== null && p.shape === POLYP_INDEX && p.value === 1)
  );
}

/**
 * Generates a deterministic settled Worlds reef strictly 20–80% full of coral (as a fraction
 * of non-rock spaces) with zero complete lines (respecting Q4 rocky lines).
 */
export function generateRandomWorldReef(seed: number): {
  readonly nextSeed: number;
  readonly board: number[];
  readonly appearance: number[];
  readonly rocks: readonly number[];
  readonly pool: number;
  readonly levelId: (typeof WORLD_IDS_FOR_LAYOUT)[number];
  readonly fillRatio: number;
} {
  let s = seed >>> 0;
  let roll: number;

  [s, roll] = nextRandom(s);
  const layoutIdx = Math.floor(roll * WORLD_ROCK_LAYOUTS.length);
  const rocks = WORLD_ROCK_LAYOUTS[layoutIdx];
  const levelId = WORLD_IDS_FOR_LAYOUT[layoutIdx];

  [s, roll] = nextRandom(s);
  const pool = 7 + Math.floor(roll * 8); // 7..14

  const board = Array<number>(BOARD_CELLS).fill(0);
  const appearance = Array<number>(BOARD_CELLS).fill(-1);
  const rockSet = new Set<number>(rocks);

  const rowOpen = Array<number>(BOARD_SIZE).fill(BOARD_SIZE);
  const colOpen = Array<number>(BOARD_SIZE).fill(BOARD_SIZE);
  const candidates: number[] = [];

  for (let i = 0; i < BOARD_CELLS; i++) {
    if (rockSet.has(i)) {
      board[i] = ROCK_VALUE;
      appearance[i] = 0;
      rowOpen[Math.floor(i / BOARD_SIZE)]--;
      colOpen[i % BOARD_SIZE]--;
    } else {
      candidates.push(i);
    }
  }

  // Fisher-Yates shuffle of non-rock cells.
  for (let i = candidates.length - 1; i > 0; i--) {
    [s, roll] = nextRandom(s);
    const j = Math.floor(roll * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }

  const avail = candidates.length;
  const minCoral = Math.ceil(avail * 0.2);
  const maxCoral = Math.floor(avail * 0.8);
  [s, roll] = nextRandom(s);
  const targetCoral = minCoral + Math.floor(roll * (maxCoral - minCoral + 1));

  let placed = 0;
  for (let idx = 0; idx < candidates.length && placed < targetCoral; idx++) {
    const cell = candidates[idx];
    const r = Math.floor(cell / BOARD_SIZE);
    const c = cell % BOARD_SIZE;
    // Keep at least 1 open space in every row and column so no line is already complete.
    if (rowOpen[r] <= 1 || colOpen[c] <= 1) continue;
    board[cell] = 1;
    appearance[cell] = (cell + placed) % 4;
    rowOpen[r]--;
    colOpen[c]--;
    placed++;
  }

  return {
    nextSeed: s,
    board,
    appearance,
    rocks,
    pool,
    levelId,
    fillRatio: placed / avail,
  };
}

/**
 * Generates a deterministic settled Make Ten number reef where every row and column sums to <= 9.
 * Mode selects general (mixed fill), crowded (high row/col sums near 8–9), or near-full (63 cells filled).
 */
export function generateRandomMakeTenReef(
  seed: number,
  mode: "general" | "crowded" | "almost-full",
): {
  readonly nextSeed: number;
  readonly board: number[];
  readonly appearance: number[];
  readonly openSpaces: number;
} {
  let s = seed >>> 0;
  let roll: number;

  const board = Array<number>(BOARD_CELLS).fill(0);
  const appearance = Array<number>(BOARD_CELLS).fill(-1);

  if (mode === "almost-full") {
    // Fill 63 cells with 1s (every row/col sums to 7 or 8 <= 9), leaving 1 random open cell.
    // Optionally bump a few cells to 2 where both row and col sums stay <= 9.
    [s, roll] = nextRandom(s);
    const openCell = Math.floor(roll * BOARD_CELLS);
    const rowSum = Array<number>(BOARD_SIZE).fill(0);
    const colSum = Array<number>(BOARD_SIZE).fill(0);
    for (let i = 0; i < BOARD_CELLS; i++) {
      if (i === openCell) continue;
      const r = Math.floor(i / BOARD_SIZE);
      const c = i % BOARD_SIZE;
      board[i] = 1;
      appearance[i] = (i + 1) % 4;
      rowSum[r] += 1;
      colSum[c] += 1;
    }
    for (let k = 0; k < 8; k++) {
      [s, roll] = nextRandom(s);
      const cell = Math.floor(roll * BOARD_CELLS);
      if (cell === openCell) continue;
      const r = Math.floor(cell / BOARD_SIZE);
      const c = cell % BOARD_SIZE;
      if (rowSum[r] + 1 <= 9 && colSum[c] + 1 <= 9) {
        board[cell] += 1;
        rowSum[r] += 1;
        colSum[c] += 1;
      }
    }
    return { nextSeed: s, board, appearance, openSpaces: 1 };
  }

  const cells = Array.from({ length: BOARD_CELLS }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    [s, roll] = nextRandom(s);
    const j = Math.floor(roll * (i + 1));
    const tmp = cells[i];
    cells[i] = cells[j];
    cells[j] = tmp;
  }

  const rowSum = Array<number>(BOARD_SIZE).fill(0);
  const colSum = Array<number>(BOARD_SIZE).fill(0);

  let targetCount: number;
  if (mode === "crowded") {
    [s, roll] = nextRandom(s);
    targetCount = 12 + Math.floor(roll * 48); // 12..59 numbers, biasing toward larger sums (7..9)
  } else {
    [s, roll] = nextRandom(s);
    targetCount = 1 + Math.floor(roll * 45); // 1..45 numbers
  }

  let placed = 0;
  for (let idx = 0; idx < cells.length && placed < targetCount; idx++) {
    const cell = cells[idx];
    const r = Math.floor(cell / BOARD_SIZE);
    const c = cell % BOARD_SIZE;
    const maxVal = Math.min(9, 9 - rowSum[r], 9 - colSum[c]);
    if (maxVal < 1) continue;

    let value: number;
    if (mode === "crowded") {
      // Bias toward filling lines close to 8 or 9 so swaps/fallbacks are stressed.
      [s, roll] = nextRandom(s);
      value = roll < 0.65 ? maxVal : 1 + Math.floor(roll * maxVal);
    } else {
      [s, roll] = nextRandom(s);
      value = 1 + Math.floor(roll * maxVal);
    }

    board[cell] = value;
    appearance[cell] = (cell + value) % 4;
    rowSum[r] += value;
    colSum[c] += value;
    placed++;
  }

  return { nextSeed: s, board, appearance, openSpaces: BOARD_CELLS - placed };
}

/** Verifies a single kind-dealer result against the spec and RB1.05 lead note invariants. */
function checkKindDealResult(
  label: string,
  board: readonly number[],
  rocks: readonly number[],
  dealt: KindDealResult,
  seams: DealerSeams,
  maxTracker: { maxCheck: number; maxDeal: number; fallbacks: number; fulls: number },
  failures: string[],
): void {
  const open = countOpenSpaces(board);
  if (dealt.triedPlacements > maxTracker.maxDeal) {
    maxTracker.maxDeal = dealt.triedPlacements;
  }
  if (dealt.triedPlacements > REEF_DEALER_MAX_DEAL_PLACEMENTS) {
    failures.push(
      `${label}: deal triedPlacements ${dealt.triedPlacements} exceeded ${REEF_DEALER_MAX_DEAL_PLACEMENTS}`,
    );
  }
  if (dealt.draws > KIND_DEALER_MAX_DRAWS) {
    failures.push(`${label}: draws ${dealt.draws} exceeded ${KIND_DEALER_MAX_DRAWS}`);
  }

  if (dealt.kind === "full") {
    maxTracker.fulls++;
    if (open >= TRAY_SIZE) {
      failures.push(`${label}: dealer returned "full" despite ${open} >= 3 open spaces`);
    }
    return;
  }

  if (dealt.fallback) {
    maxTracker.fallbacks++;
    if (open < TRAY_SIZE) {
      failures.push(`${label}: dealt fallback tray with only ${open} < 3 open spaces`);
    }
    if (!isThreePolypFallback(dealt.pieces)) {
      failures.push(`${label}: fallback tray was not three Polyps`);
    }
  }

  const verify = seams.proveTray(board, dealt.pieces, rocks);
  if (verify.triedPlacements > maxTracker.maxCheck) {
    maxTracker.maxCheck = verify.triedPlacements;
  }
  if (verify.triedPlacements > REEF_DEALER_MAX_CHECK_PLACEMENTS) {
    failures.push(
      `${label}: single proof check triedPlacements ${verify.triedPlacements} exceeded ${REEF_DEALER_MAX_CHECK_PLACEMENTS}`,
    );
  }
  if (!verify.placeable) {
    if (!(dealt.fallback && open >= TRAY_SIZE && isThreePolypFallback(dealt.pieces))) {
      failures.push(
        `${label}: dealt unplaceable tray (open=${open}, fallback=${dealt.fallback}, shapes=${dealt.pieces.map((p) => p.shape).join(",")})`,
      );
    }
  }
}

export type DealerPropertyOptions = {
  /** World levels whose served seeds are played by careful + slipping bots (default: all 48 World levels). */
  readonly levels?: readonly Reef3DLevel[];
  /** Number of served seeds per level to play (default: 8). */
  readonly seedsPerLevel?: number;
  /** Number of slipping-bot patterns per served seed (default: 1; use 5 for full sweep). */
  readonly slipPatternsPerSeed?: number;
  /** Number of random 20–80% full reefs to test (default: 10,000). */
  readonly randomReefs?: number;
  /** Base seed for random reef generation. */
  readonly baseSeed?: number;
  readonly seams?: DealerSeams;
  readonly engine?: Reef3DBotEngine;
};

/**
 * Runs the kind-dealer property proof over:
 * 1. Every reef reached by careful and slipping bots on served World seeds;
 * 2. `randomReefs` seeded random reefs 20–80% full (with forced tides tested as well).
 */
export function runDealerPropertyProof(options: DealerPropertyOptions = {}): DealerPropertyStats {
  const levels = options.levels ?? reef3DLevels.filter((l) => l.world !== "learn");
  const seedsPerLevel = options.seedsPerLevel ?? 8;
  const slipPatterns = options.slipPatternsPerSeed ?? 1;
  const randomReefs = options.randomReefs ?? REEF_FULL_RANDOM_REEFS;
  const seams = options.seams ?? realDealerSeams;
  const engine = options.engine ?? realReef3DEngine;

  const failures: string[] = [];
  const maxTracker = { maxCheck: 0, maxDeal: 0, fallbacks: 0, fulls: 0 };
  let botReefsChecked = 0;
  let botTidesChecked = 0;
  let randomReefsChecked = 0;
  let randomTidesChecked = 0;
  let totalDealsChecked = 0;

  const checkBotState = (tag: string, state: Reef3DState, dealSeed: number) => {
    botReefsChecked++;
    const pool = effectiveReef3DPool(state.level, state.rules, state.lines);
    const dealt = seams.dealKind(state.board, dealSeed, pool, state.rules.rocks);
    totalDealsChecked++;
    checkKindDealResult(tag, state.board, state.rules.rocks, dealt, seams, maxTracker, failures);
  };

  // 1. Every reef reached by careful + slipping bots on the served World seeds.
  levels.forEach((level, levelIndex) => {
    const seeds = provedReef.levels[level.id].slice(0, seedsPerLevel);
    for (const seed of seeds) {
      // Careful bot path: replay moves to observe every reef state.
      const start = engine.create(level, seed, false);
      const careful = playReef3DBotRound(start, {}, engine);
      if (!careful.ok) {
        failures.push(`careful ${level.id} seed=${seed}: ${careful.problems.join("; ")}`);
      }
      let cur = start;
      checkBotState(`careful ${level.id} seed=${seed} m=0`, cur, cur.seed);
      for (const m of careful.moves) {
        const next = engine.reduce(cur, { type: "place", slot: m.slot, row: m.row, col: m.col });
        if (next.tides > cur.tides) {
          botTidesChecked++;
          if (!stateHasLegalMove(next)) {
            failures.push(`careful ${level.id} seed=${seed} m=${next.moves}: post-tide tray has no fitting coral`);
          }
        }
        cur = next;
        if (cur.status === "playing") {
          checkBotState(`careful ${level.id} seed=${seed} m=${cur.moves}`, cur, cur.seed);
        }
      }

      // Slipping bot paths: visits crowded reefs and triggers real tides.
      for (let slipIdx = 0; slipIdx < slipPatterns; slipIdx++) {
        const slipSeed = reefSlipPatternSeed(levelIndex, seed, slipIdx);
        const sStart = engine.create(level, seed, false);
        const slipRun = playReef3DSlippingRound(
          sStart,
          slipSeed,
          {
            onState: (st) => {
              checkBotState(`slip ${level.id} seed=${seed} slip=${slipIdx} m=${st.moves}`, st, st.seed ^ (st.moves + 1));
            },
            onDrop: (before, _move, after) => {
              if (after.tides > before.tides) {
                botTidesChecked++;
                if (!stateHasLegalMove(after)) {
                  failures.push(
                    `slip ${level.id} seed=${seed} slip=${slipIdx} m=${after.moves}: post-tide tray has no fitting coral`,
                  );
                }
              }
            },
          },
          engine,
        );
        if (!slipRun.ok) {
          failures.push(`slip ${level.id} seed=${seed} slip=${slipIdx}: ${slipRun.problems.join("; ")}`);
        }
      }
    }
  });

  // 2. Seeded random reefs 20–80% full, plus forced post-tide checks.
  let rng = (options.baseSeed ?? 0x517cc1b7) >>> 0;
  for (let i = 0; i < randomReefs; i++) {
    const gen = generateRandomWorldReef(rng);
    rng = gen.nextSeed;
    randomReefsChecked++;

    if (gen.fillRatio < 0.2 - 1e-9 || gen.fillRatio > 0.8 + 1e-9) {
      failures.push(`random reef #${i}: fillRatio ${gen.fillRatio.toFixed(4)} outside [0.20, 0.80]`);
    }
    if (clearReefLines(gen.board, { rocks: gen.rocks }).count !== 0) {
      failures.push(`random reef #${i}: generated board was not settled (contained complete line)`);
    }

    let dealSeed: number;
    [rng, dealSeed] = [nextRandom(rng)[0], rng];
    const dealt = seams.dealKind(gen.board, dealSeed, gen.pool, gen.rocks);
    totalDealsChecked++;
    checkKindDealResult(`random reef #${i}`, gen.board, gen.rocks, dealt, seams, maxTracker, failures);

    // Also prove one arbitrary candidate tray check on every 10th reef to exercise the 2,000-placement cap on unproved draws too.
    if (i % 10 === 0 && dealt.kind === "dealt") {
      const hardPieces: Reef3DTrayPiece[] = [
        { shape: Math.min(gen.pool - 1, 13), value: 1, color: 1, source: "dealt" },
        { shape: Math.min(gen.pool - 1, 12), value: 1, color: 2, source: "dealt" },
        { shape: Math.min(gen.pool - 1, 11), value: 1, color: 3, source: "dealt" },
      ];
      const hardCheck = seams.proveTray(gen.board, hardPieces, gen.rocks);
      if (hardCheck.triedPlacements > maxTracker.maxCheck) {
        maxTracker.maxCheck = hardCheck.triedPlacements;
      }
      if (hardCheck.triedPlacements > REEF_DEALER_MAX_CHECK_PLACEMENTS) {
        failures.push(
          `random reef #${i} hard check: triedPlacements ${hardCheck.triedPlacements} exceeded ${REEF_DEALER_MAX_CHECK_PLACEMENTS}`,
        );
      }
    }

    // Forced tide on random reef: build a valid state and assert post-tide tray always has >= 1 fitting coral.
    if (dealt.kind === "dealt") {
      const lvl = reef3DLevel(gen.levelId)!;
      const baseRules = rulesForReef3DLevel(lvl);
      const state: Reef3DState = {
        version: 1,
        level: lvl.id,
        rules: { ...baseRules, pool: gen.pool, rocks: gen.rocks },
        board: gen.board,
        appearance: gen.appearance,
        fish: [],
        pieces: dealt.pieces,
        seed: dealt.seed,
        helper: false,
        helped: false,
        hearts: 3,
        tides: 0,
        streak: 0,
        emptyDrops: 0,
        moves: 1,
        lines: 0,
        rescued: 0,
        score: 0,
        pastTen: 0,
        status: "playing",
        lastClear: [],
        lastFishCells: [],
        lastPoints: 0,
      };
      const postTide = seams.applyTide(state);
      randomTidesChecked++;
      if (postTide.tides !== 1 || postTide.status !== "playing") {
        failures.push(`random reef #${i} tide: unexpected tides=${postTide.tides}, status=${postTide.status}`);
      }
      if (!stateHasLegalMove(postTide)) {
        failures.push(`random reef #${i} tide: post-tide tray has no fitting coral`);
      }
      if (!validReef3DState(postTide)) {
        failures.push(`random reef #${i} tide: post-tide state failed validReef3DState`);
      }
    }
  }

  return {
    botReefsChecked,
    botTidesChecked,
    randomReefsChecked,
    randomTidesChecked,
    totalDealsChecked,
    fallbackDeals: maxTracker.fallbacks,
    fullDeals: maxTracker.fulls,
    maxCheckPlacements: maxTracker.maxCheck,
    maxDealPlacements: maxTracker.maxDeal,
    ok: failures.length === 0,
    failures,
  };
}

/** Verifies Make Ten board invariants: every row and column sums to <= 9, and a 1 fits every open space. */
function checkMakeTenBoardInvariants(
  label: string,
  board: readonly number[],
  rocks: readonly number[],
  failures: string[],
): void {
  const sums = makeTenLineSumsFromBoard(board, rocks);
  for (let i = 0; i < BOARD_SIZE; i++) {
    if (sums.rowSum[i] > MAKE_TEN_SUM - 1) {
      failures.push(`${label}: row ${i} sum is ${sums.rowSum[i]} (> 9)`);
    }
    if (sums.colSum[i] > MAKE_TEN_SUM - 1) {
      failures.push(`${label}: col ${i} sum is ${sums.colSum[i]} (> 9)`);
    }
  }
  const onePiece = { shape: POLYP_INDEX, value: 1 } as const;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r * BOARD_SIZE + c] === 0) {
        if (!canPlaceCoralAt(board, onePiece, r, c, rocks, MAKE_TEN_SUM)) {
          failures.push(`${label}: a 1 did not fit open space (${r},${c})`);
        }
      }
    }
  }
}

export type MakeTenPropertyOptions = {
  /** Make Ten levels to run bots on (default: all 8 learn-1..learn-8). */
  readonly levels?: readonly Reef3DLevel[];
  /** Served seeds per Make Ten level (default: 8). */
  readonly seedsPerLevel?: number;
  /** Slipping patterns per Make Ten served seed (default: 2). */
  readonly slipPatternsPerSeed?: number;
  /** Number of random number reefs to test (default: 10,000). */
  readonly randomReefs?: number;
  /** Base seed for random number reef generation. */
  readonly baseSeed?: number;
  readonly seams?: MakeTenSeams;
  readonly engine?: Reef3DBotEngine;
};

/**
 * Runs the Make Ten property proof over:
 * 1. Every reef reached by careful and slipping bots on served Make Ten seeds;
 * 2. `randomReefs` seeded random Make Ten number reefs (general, crowded, and 63-filled);
 * asserting sums <= 9, a 1 fits every open space, dealer bounds/finishers, and exact
 * trigger conditions for both the silent number swap and the no-open-space 2-row tide.
 */
export function runMakeTenPropertyProof(options: MakeTenPropertyOptions = {}): MakeTenPropertyStats {
  const levels = options.levels ?? reef3DLevels.filter((l) => l.world === "learn");
  const seedsPerLevel = options.seedsPerLevel ?? 8;
  const slipPatterns = options.slipPatternsPerSeed ?? 2;
  const randomReefs = options.randomReefs ?? REEF_FULL_RANDOM_REEFS;
  const seams = options.seams ?? realMakeTenSeams;
  const engine = options.engine ?? realReef3DEngine;

  const failures: string[] = [];
  let botReefsChecked = 0;
  let botDropsChecked = 0;
  let botSwapsChecked = 0;
  let botTidesChecked = 0;
  let randomReefsChecked = 0;
  let randomDropsChecked = 0;
  let swapTriggerChecks = 0;
  let noSwapChecks = 0;
  let tideTriggerChecks = 0;
  let fallbackDeals = 0;
  let maxCheckPlacements = 0;
  let maxDealPlacements = 0;

  const checkMakeTenDeal = (label: string, board: readonly number[], seed: number) => {
    const open = countOpenSpaces(board);
    const finishers = makeTenFinishingValues(board, [], MAKE_TEN_SUM);
    const dealt = seams.dealMakeTen(board, seed, [], { targetSum: MAKE_TEN_SUM });

    if (dealt.triedPlacements > maxDealPlacements) maxDealPlacements = dealt.triedPlacements;
    if (dealt.triedPlacements > REEF_DEALER_MAX_DEAL_PLACEMENTS) {
      failures.push(`${label}: Make Ten deal triedPlacements ${dealt.triedPlacements} > ${REEF_DEALER_MAX_DEAL_PLACEMENTS}`);
    }
    if (open === 0) {
      if (dealt.kind !== "full") failures.push(`${label}: expected "full" on 0 open spaces, got "${dealt.kind}"`);
      return dealt;
    }
    if (dealt.kind !== "dealt") {
      failures.push(`${label}: expected "dealt" with ${open} open spaces, got "${dealt.kind}"`);
      return dealt;
    }
    if (dealt.fallback) {
      fallbackDeals++;
      if (!isThreePolypFallback(dealt.pieces)) {
        failures.push(`${label}: Make Ten fallback tray was not three 1s`);
      }
    } else if (finishers.length > 0 && !dealt.pieces.some((p) => finishers.includes(p.value))) {
      failures.push(`${label}: Make Ten tray missing a 10-finisher when finishers=${JSON.stringify(finishers)}`);
    }

    const proof = seams.proveTray(board, dealt.pieces, [], { targetSum: MAKE_TEN_SUM });
    if (proof.triedPlacements > maxCheckPlacements) maxCheckPlacements = proof.triedPlacements;
    if (proof.triedPlacements > REEF_DEALER_MAX_CHECK_PLACEMENTS) {
      failures.push(`${label}: Make Ten proof triedPlacements ${proof.triedPlacements} > ${REEF_DEALER_MAX_CHECK_PLACEMENTS}`);
    }
    if (open >= TRAY_SIZE && !proof.placeable) {
      failures.push(`${label}: Make Ten tray unplaceable with ${open} >= 3 open spaces`);
    }
    return dealt;
  };

  const verifyDropTransition = (label: string, before: Reef3DState, slot: number, row: number, col: number, after: Reef3DState) => {
    checkMakeTenBoardInvariants(label, after.board, after.rules.rocks, failures);

    // Reconstruct the post-placement, post-clear board to determine whether swap or tide SHOULD have fired.
    const piece = before.pieces[slot]!;
    const tempBoard = before.board.slice();
    tempBoard[row * BOARD_SIZE + col] = piece.value;
    const cleared = clearReefLines(tempBoard, { rocks: before.rules.rocks, targetSum: MAKE_TEN_SUM });
    for (const c of cleared.cells) tempBoard[c] = 0;

    const targetReached = before.rules.target !== null && before.lines + cleared.count >= before.rules.target;
    if (targetReached) {
      if (after.status !== "cleared") failures.push(`${label}: target reached but status="${after.status}"`);
      return;
    }

    const openAfterClear = countOpenSpaces(tempBoard);
    const remainingPieces = before.pieces.map((p, i) => (i === slot ? null : p));
    const remainingNonEmpty = remainingPieces.some((p) => p !== null);
    const anyRemainingFits =
      remainingNonEmpty &&
      remainingPieces.some((p) => {
        if (!p) return false;
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            if (canPlaceCoralAt(tempBoard, p, r, c, before.rules.rocks, MAKE_TEN_SUM)) return true;
          }
        }
        return false;
      });

    if (openAfterClear === 0) {
      // No-open-space 2-row gentle tide MUST fire.
      if (after.tides !== before.tides + 1) {
        failures.push(`${label}: 0-open-space tide did not fire (tides ${before.tides} -> ${after.tides})`);
      }
      if (countOpenSpaces(after.board) !== MAKE_TEN_TIDE_WASH_ROWS * BOARD_SIZE) {
        failures.push(`${label}: 0-open-space tide washed ${countOpenSpaces(after.board)} cells instead of ${MAKE_TEN_TIDE_WASH_ROWS * BOARD_SIZE}`);
      }
      if (after.hearts !== 0 || after.helped !== before.helped || after.pastTen !== before.pastTen) {
        failures.push(`${label}: 0-open-space tide altered hearts/helped/pastTen`);
      }
      if (!stateHasLegalMove(after)) {
        failures.push(`${label}: post-tide Make Ten tray has no legal move`);
      }
    } else {
      // Open spaces >= 1 -> tide MUST NOT fire.
      if (after.tides !== before.tides) {
        failures.push(`${label}: Make Ten tide fired despite ${openAfterClear} open spaces remaining`);
      }
      if (remainingNonEmpty && !anyRemainingFits) {
        // Silent swap MUST fire.
        if (after.pieces.some((p) => p === null)) {
          failures.push(`${label}: silent number swap failed to fire when no remaining piece fit (${openAfterClear} open)`);
        }
        if (!stateHasLegalMove(after)) {
          failures.push(`${label}: silent number swap produced tray with no legal move`);
        }
        if (after.helped !== before.helped || after.hearts !== 0 || after.pastTen !== before.pastTen) {
          failures.push(`${label}: silent number swap altered helped/hearts/pastTen`);
        }
      } else if (remainingNonEmpty && anyRemainingFits) {
        // Silent swap MUST NOT fire: remaining slots stay identical.
        for (let s = 0; s < TRAY_SIZE; s++) {
          const exp = remainingPieces[s];
          const got = after.pieces[s];
          if ((exp === null) !== (got === null) || (exp && got && (exp.value !== got.value || exp.shape !== got.shape))) {
            failures.push(`${label}: tray changed unexpectedly when remaining piece still fit`);
            break;
          }
        }
      }
    }
  };

  // 1. Every Make Ten reef reached by careful + slipping bots on the served seeds.
  levels.forEach((level, levelIndex) => {
    const seeds = provedReef.levels[level.id].slice(0, seedsPerLevel);
    for (const seed of seeds) {
      const start = engine.create(level, seed, false);
      const careful = playReef3DBotRound(start, {}, engine);
      if (!careful.ok) {
        failures.push(`Make Ten careful ${level.id} seed=${seed}: ${careful.problems.join("; ")}`);
      }
      let cur = start;
      checkMakeTenBoardInvariants(`MT careful ${level.id} seed=${seed} m=0`, cur.board, cur.rules.rocks, failures);
      checkMakeTenDeal(`MT careful ${level.id} seed=${seed} m=0`, cur.board, cur.seed);
      botReefsChecked++;

      for (const m of careful.moves) {
        const next = seams.reduce(cur, { type: "place", slot: m.slot, row: m.row, col: m.col });
        botDropsChecked++;
        verifyDropTransition(`MT careful ${level.id} seed=${seed} m=${cur.moves}`, cur, m.slot, m.row, m.col, next);
        if (next.tides > cur.tides) botTidesChecked++;
        else {
          const bNulls = cur.pieces.filter((p) => p === null).length;
          const aNulls = next.pieces.filter((p) => p === null).length;
          if (bNulls < 2 && aNulls === 0 && next.status === "playing") botSwapsChecked++;
        }
        cur = next;
        if (cur.status === "playing") {
          botReefsChecked++;
          checkMakeTenDeal(`MT careful ${level.id} seed=${seed} m=${cur.moves}`, cur.board, cur.seed);
        }
      }

      for (let slipIdx = 0; slipIdx < slipPatterns; slipIdx++) {
        const slipSeed = reefSlipPatternSeed(48 + levelIndex, seed, slipIdx);
        const sStart = engine.create(level, seed, false);
        const slipRun = playReef3DSlippingRound(
          sStart,
          slipSeed,
          {
            onState: (st) => {
              botReefsChecked++;
              checkMakeTenBoardInvariants(`MT slip ${level.id} seed=${seed} s=${slipIdx} m=${st.moves}`, st.board, st.rules.rocks, failures);
              checkMakeTenDeal(`MT slip ${level.id} seed=${seed} s=${slipIdx} m=${st.moves}`, st.board, st.seed ^ (st.moves + 1));
            },
            onDrop: (before, move, after) => {
              botDropsChecked++;
              verifyDropTransition(`MT slip ${level.id} seed=${seed} s=${slipIdx} m=${before.moves}`, before, move.slot, move.row, move.col, after);
              if (after.tides > before.tides) botTidesChecked++;
              else {
                const bNulls = before.pieces.filter((p) => p === null).length;
                const aNulls = after.pieces.filter((p) => p === null).length;
                if (bNulls < 2 && aNulls === 0 && after.status === "playing") botSwapsChecked++;
              }
            },
          },
          engine,
        );
        if (!slipRun.ok) {
          failures.push(`MT slip ${level.id} seed=${seed} s=${slipIdx}: ${slipRun.problems.join("; ")}`);
        }
      }
    }
  });

  // 2. Seeded random number reefs (85% general, 10% crowded, 5% almost-full 63-cell reefs).
  let rng = (options.baseSeed ?? 0x2f6e2b1d) >>> 0;
  const learnLevel = reef3DLevel("learn-8")!;
  const learnRules = rulesForReef3DLevel(learnLevel);

  const makeState = (board: number[], appearance: number[], pieces: (Reef3DTrayPiece | null)[], seedVal: number): Reef3DState => ({
    version: 1,
    level: learnLevel.id,
    rules: learnRules,
    board,
    appearance,
    fish: [],
    pieces,
    seed: seedVal >>> 0,
    helper: false,
    helped: false,
    hearts: 0,
    tides: 0,
    streak: 0,
    emptyDrops: 0,
    moves: 1,
    lines: 0,
    rescued: 0,
    score: 0,
    pastTen: 0,
    status: "playing",
    lastClear: [],
    lastFishCells: [],
    lastPoints: 0,
  });

  const crowdedThreshold = Math.floor(randomReefs * 0.85);
  const almostFullThreshold = Math.floor(randomReefs * 0.95);

  for (let i = 0; i < randomReefs; i++) {
    const mode = i < crowdedThreshold ? "general" : i < almostFullThreshold ? "crowded" : "almost-full";
    const gen = generateRandomMakeTenReef(rng, mode);
    rng = gen.nextSeed;
    randomReefsChecked++;

    const tag = `MT random #${i} (${mode})`;
    checkMakeTenBoardInvariants(tag, gen.board, [], failures);

    let dealSeed: number;
    [rng, dealSeed] = [nextRandom(rng)[0], rng];
    const dealt = checkMakeTenDeal(tag, gen.board, dealSeed);

    if (dealt.kind !== "dealt") continue;

    // 2a. Execute a real drop from the dealt tray and check all post-drop invariants.
    const baseState = makeState(gen.board, gen.appearance, dealt.pieces, dealt.seed);
    let dropped = false;
    for (let slot = 0; slot < TRAY_SIZE && !dropped; slot++) {
      const piece = baseState.pieces[slot];
      if (!piece) continue;
      for (let r = 0; r < BOARD_SIZE && !dropped; r++) {
        for (let c = 0; c < BOARD_SIZE && !dropped; c++) {
          if (canPlaceCoralAt(baseState.board, piece, r, c, [], MAKE_TEN_SUM)) {
            const after = seams.reduce(baseState, { type: "place", slot, row: r, col: c });
            randomDropsChecked++;
            verifyDropTransition(`${tag} drop`, baseState, slot, r, c, after);
            if (mode === "almost-full" && countOpenSpaces(gen.board) === 1) {
              // Check if this drop did not clear a line -> 0 open spaces -> tide fired!
              const tmp = gen.board.slice();
              tmp[r * BOARD_SIZE + c] = piece.value;
              if (clearReefLines(tmp, { rocks: [], targetSum: MAKE_TEN_SUM }).count === 0) {
                tideTriggerChecks++;
              }
            } else {
              noSwapChecks++;
            }
            dropped = true;
          }
        }
      }
    }
    if (!dropped) {
      failures.push(`${tag}: dealt Make Ten tray had no legal drop despite ${gen.openSpaces} open spaces`);
    }

    // 2b. On crowded reefs with >= 2 open spaces, explicitly test the silent number swap trigger:
    // find an open cell where placing a 1 leaves >= 1 open space AND a remaining tray 9 cannot fit anywhere.
    if (mode === "crowded" && gen.openSpaces >= 2) {
      const sums = makeTenLineSumsFromBoard(gen.board, []);
      // Find a cell (r0, c0) that won't clear when placing a 1, and check if every OTHER open cell has max(rowSum, colSum) >= 2
      // (meaning a 9 in slot 1 cannot fit anywhere after slot 0 is placed!).
      let firstOpen = -1;
      let allOtherBlockNine = true;
      for (let idx = 0; idx < BOARD_CELLS; idx++) {
        if (gen.board[idx] !== 0) continue;
        const r = Math.floor(idx / BOARD_SIZE);
        const c = idx % BOARD_SIZE;
        if (firstOpen === -1 && sums.rowSum[r] + 1 < MAKE_TEN_SUM && sums.colSum[c] + 1 < MAKE_TEN_SUM) {
          firstOpen = idx;
          continue;
        }
        const effRow = sums.rowSum[r] + (firstOpen !== -1 && Math.floor(firstOpen / BOARD_SIZE) === r ? 1 : 0);
        const effCol = sums.colSum[c] + (firstOpen !== -1 && firstOpen % BOARD_SIZE === c ? 1 : 0);
        if (effRow + 9 <= MAKE_TEN_SUM && effCol + 9 <= MAKE_TEN_SUM) {
          allOtherBlockNine = false;
          break;
        }
      }
      if (firstOpen !== -1 && allOtherBlockNine) {
        const swapPieces: (Reef3DTrayPiece | null)[] = [
          { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" },
          { shape: POLYP_INDEX, value: 9, color: 2, source: "dealt" },
          null,
        ];
        const swapState = makeState(gen.board, gen.appearance, swapPieces, dealt.seed);
        const r0 = Math.floor(firstOpen / BOARD_SIZE);
        const c0 = firstOpen % BOARD_SIZE;
        const afterSwap = seams.reduce(swapState, { type: "place", slot: 0, row: r0, col: c0 });
        swapTriggerChecks++;
        verifyDropTransition(`${tag} forced-swap`, swapState, 0, r0, c0, afterSwap);
      }
    }
  }

  // Guarantee at least one explicit deterministic silent-swap check and one explicit 0-open-space tide check
  // even on small CI sample sizes (so injected faults like "swap fires one drop late" always get hit).
  {
    // Board with every row and col sum >= 2 (diagonal of 2s, except (0,0)=0, (0,1)=0):
    // placing 1 at (0,0) leaves (0,1) open with rowSum=3, colSum=2 -> remaining 9 fits nowhere -> silent swap MUST fire!
    const swapBoard = Array<number>(BOARD_CELLS).fill(0);
    const swapApp = Array<number>(BOARD_CELLS).fill(-1);
    for (let i = 0; i < BOARD_SIZE; i++) {
      const col = (i + 2) % BOARD_SIZE;
      swapBoard[i * BOARD_SIZE + col] = 2;
      swapApp[i * BOARD_SIZE + col] = 1;
    }
    const swapPieces: (Reef3DTrayPiece | null)[] = [
      { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" },
      { shape: POLYP_INDEX, value: 9, color: 2, source: "dealt" },
      null,
    ];
    const swapBefore = makeState(swapBoard, swapApp, swapPieces, 9101);
    const swapAfter = seams.reduce(swapBefore, { type: "place", slot: 0, row: 0, col: 0 });
    swapTriggerChecks++;
    verifyDropTransition("MT canonical silent-swap", swapBefore, 0, 0, 0, swapAfter);

    // 63 ones + open (7,7): placing 1 at (7,7) fills all 64 spaces (row/col sum 8 <= 9) -> 2-row tide MUST fire!
    const fullBoard = Array<number>(BOARD_CELLS).fill(1);
    const fullApp = Array.from({ length: BOARD_CELLS }, (_, idx) => (idx + 1) % 4);
    fullBoard[63] = 0;
    fullApp[63] = -1;
    const fullPieces: (Reef3DTrayPiece | null)[] = [
      { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" },
      { shape: POLYP_INDEX, value: 1, color: 2, source: "dealt" },
      null,
    ];
    const fullBefore = makeState(fullBoard, fullApp, fullPieces, 9102);
    const fullAfter = seams.reduce(fullBefore, { type: "place", slot: 0, row: 7, col: 7 });
    tideTriggerChecks++;
    verifyDropTransition("MT canonical 0-open-space tide", fullBefore, 0, 7, 7, fullAfter);
  }

  return {
    botReefsChecked,
    botDropsChecked,
    botSwapsChecked,
    botTidesChecked,
    randomReefsChecked,
    randomDropsChecked,
    swapTriggerChecks,
    noSwapChecks,
    tideTriggerChecks,
    fallbackDeals,
    maxCheckPlacements,
    maxDealPlacements,
    ok: failures.length === 0,
    failures,
  };
}
