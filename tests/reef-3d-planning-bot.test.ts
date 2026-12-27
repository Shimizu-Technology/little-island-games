/**
 * RB1.08 (#582) tests: deterministic planning bot, "Show a fit" hint chooser,
 * B2 single-source fast-rule agreement, SF1 exactness corpus, and N1 weight-bound soundness.
 */
import { describe, expect, it } from "vitest";
import { nextRandom } from "../src/arcade/types";
import {
  BOT_BIG_ROOM_BLOCK_WEIGHT,
  BOT_BIG_ROOM_BRAIN_WEIGHT,
  BOT_BIG_ROOM_LONG_WEIGHT,
  BOT_BIG_ROOM_TALL_WEIGHT,
  BOT_TIE_BREAK_ORDER,
  BOT_WEIGHT_BIG_CORAL_ROOM,
  BOT_WEIGHT_FISH_FREED,
  BOT_WEIGHT_HOLES,
  BOT_WEIGHT_LINES_CLEARED,
  BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR,
  BOT_WEIGHT_MAKE_TEN_LINE_EIGHT,
  BOT_WEIGHT_MAKE_TEN_LINE_MODERATE,
  BOT_WEIGHT_MAKE_TEN_LINE_NINE,
  BOT_WEIGHT_MAKE_TEN_LINES_CLEARED,
  BOT_WEIGHT_OPEN_SPACES,
  BOT_WEIGHT_STUCK_PER_PIECE,
  BOT_WEIGHT_WIN,
  botWeightBoundsAreSound,
  candidateReef3DSeeds,
  compareReef3DMoveSequences,
  planReef3DTray,
  planReef3DTrayDirect,
  playReef3DBotRound,
  realReef3DEngine,
  reef3DBoardMetrics,
  scoreReef3DEndState,
  type Reef3DBotMove,
} from "../src/arcade/games/reef-builder/play/bot";
import { clearReefLines } from "../src/arcade/games/reef-builder/play/clear";
import { BOARD_CELLS, BOARD_SIZE, CORALS, POLYP_INDEX, ROCK_VALUE } from "../src/arcade/games/reef-builder/play/corals";
import { makeTenFinishingValues } from "../src/arcade/games/reef-builder/play/dealer";
import {
  createReef3D,
  doesFishArriveOnDrop,
  isReef3DTargetReached,
  legalReef3DMoves,
  nextFishWithArrival,
  previewMakeTenHover,
  previewReef3DPlacement,
  reduceReef3D,
} from "../src/arcade/games/reef-builder/play/engine3d";
import { showReef3DFit } from "../src/arcade/games/reef-builder/play/hint";
import { MAKE_TEN_SUM } from "../src/arcade/games/reef-builder/play/levels3d";
import {
  boardOccupancyBits,
  canMakeTenPairClear,
  canMakeTenValueClear,
  canPlaceMakeTenNumberAt,
  canPlaceReef3DCoralAt,
  canWorldLineCompleteBits,
  CORAL_BIT_PLACEMENTS,
  coralFitsOccupancyBits,
  hasFullWorldLineBits,
  hasLegalReef3DPlacement,
  isMakeTenLineComplete,
  isMakeTenSpaceOpen,
  isMakeTenSumPastTarget,
  makeTenClearableLinesForValue,
  makeTenLineSumsFromBoard,
  makeTenPairClearableCellMask,
  makeTenPairClearInfo,
  makeTenPlacementStatus,
  makeTenSpotStatus,
  summarizeMakeTenLine,
  worldClearableLineMask,
} from "../src/arcade/games/reef-builder/play/rulesFast";
import {
  canPlaceCoralAt,
  hasLegalReef3DMove,
  validReef3DState,
  type Reef3DLevelId,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "../src/arcade/games/reef-builder/play/state";

/**
 * Independent brute-force scan (NOT using the planning bot) returning every legal
 * `(slot, row, col)` placement in `state` that immediately clears at least one line of 10.
 */
function bruteForceMakeTenMakers(state: Reef3DState): { slot: number; row: number; col: number; space: number }[] {
  const out: { slot: number; row: number; col: number; space: number }[] = [];
  if (state.status !== "playing" || state.rules.targetSum === undefined) return out;

  for (let slot = 0; slot < state.pieces.length; slot++) {
    const piece = state.pieces[slot];
    if (!piece) continue;
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (!canPlaceCoralAt(state.board, piece, row, col, state.rules.rocks, state.rules.targetSum)) {
          continue;
        }
        const nextBoard = [...state.board];
        nextBoard[row * BOARD_SIZE + col] = piece.value;
        const cleared = clearReefLines(nextBoard, {
          rocks: state.rules.rocks,
          targetSum: state.rules.targetSum,
        });
        if (cleared.count > 0) {
          out.push({ slot, row, col, space: row * BOARD_SIZE + col });
        }
      }
    }
  }
  return out;
}

describe("RB1.08 B2 single-source engine fast-rule property agreement", () => {
  it("rulesFast single-source helpers agree 100% with state.ts validators, clearReefLines, nextFishWithArrival, and settle wins, and freeze lookup tables (N1, N3)", () => {
    // N3: exported lookup tables are deeply frozen at runtime so no caller can mutate live engine rules.
    expect(Object.isFrozen(CORAL_BIT_PLACEMENTS)).toBe(true);
    for (const pl of CORAL_BIT_PLACEMENTS) {
      expect(Object.isFrozen(pl)).toBe(true);
      expect(Object.isFrozen(pl.row)).toBe(true);
      expect(Object.isFrozen(pl.col)).toBe(true);
      expect(Object.isFrozen(pl.space)).toBe(true);
      expect(Object.isFrozen(pl.firstCell)).toBe(true);
      expect(Object.isFrozen(pl.lo)).toBe(true);
      expect(Object.isFrozen(pl.hi)).toBe(true);
    }

    // N1: makeTenFinishingValues enforces rowCnt/colCnt >= 1 even for non-default targetSum <= 9.
    expect(makeTenFinishingValues(Array<number>(BOARD_CELLS).fill(0), [], 6)).toEqual([]);
    expect(isMakeTenLineComplete(1, 10, 10)).toBe(false);
    expect(isMakeTenLineComplete(2, 10, 10)).toBe(true);
    expect(isMakeTenSumPastTarget(10, 10)).toBe(false);
    expect(isMakeTenSumPastTarget(11, 10)).toBe(true);

    let seed = 0xb2cafe;
    const rand = () => {
      let roll: number;
      [seed, roll] = nextRandom(seed);
      return roll;
    };
    const randInt = (n: number) => Math.floor(rand() * n);

    // 1. Worlds (with and without rocks) & Free Play: 120 random boards
    for (let i = 0; i < 120; i++) {
      const levelId: Reef3DLevelId = (["w1-1", "w3-8", "w4-1", "w5-4", "w6-8", "endless"] as const)[i % 6];
      const base = createReef3D(levelId, 700 + i, i % 2 === 1);
      const rockSet = new Set(base.rules.rocks);
      const board = Array<number>(BOARD_CELLS).fill(0);
      const density = 0.15 + rand() * 0.7;
      for (let idx = 0; idx < BOARD_CELLS; idx++) {
        if (rockSet.has(idx)) board[idx] = ROCK_VALUE;
        else if (rand() < density) board[idx] = 1;
      }

      const occ = boardOccupancyBits(board, base.rules.rocks);
      const realClear = clearReefLines(board, { rocks: base.rules.rocks });
      expect(hasFullWorldLineBits(occ.lo, occ.hi), `world board ${i} full-line`).toBe(realClear.count > 0);

      // Clear any complete lines so we test placement & clearable-mask agreement on settled boards.
      for (const ci of realClear.cells) board[ci] = 0;
      const settledOcc = boardOccupancyBits(board, base.rules.rocks);

      const sampleTray: (Reef3DTrayPiece | null)[] = [
        { shape: randInt(CORALS.length), value: 1, color: 1, source: "dealt" },
        { shape: randInt(CORALS.length), value: 1, color: 2, source: "dealt" },
        i % 3 === 0 ? null : { shape: randInt(CORALS.length), value: 1, color: 3, source: "dealt" },
      ];
      expect(hasLegalReef3DPlacement(board, sampleTray, base.rules.rocks)).toBe(
        hasLegalReef3DMove(board, sampleTray, base.rules.rocks),
      );

      // Check all 14 shapes at every placement against `canPlaceCoralAt` and clearable masks.
      for (let shape = 0; shape < CORALS.length; shape++) {
        const pl = CORAL_BIT_PLACEMENTS[shape];
        const clearMask = worldClearableLineMask(settledOcc.lo, settledOcc.hi, pl.maxInRow, pl.maxInCol);
        const canComplete = canWorldLineCompleteBits(settledOcc.lo, settledOcc.hi, pl.maxInRow, pl.maxInCol);
        expect(canComplete).toBe(clearMask.rowCount > 0 || clearMask.colCount > 0);

        const piece: Reef3DTrayPiece = { shape, value: 1, color: 1, source: "dealt" };
        for (let k = 0; k < pl.count; k++) {
          const row = pl.row[k];
          const col = pl.col[k];
          const expectedFit = canPlaceCoralAt(board, piece, row, col, base.rules.rocks);
          expect(coralFitsOccupancyBits(settledOcc.lo, settledOcc.hi, pl.lo[k], pl.hi[k])).toBe(expectedFit);
          expect(canPlaceReef3DCoralAt(board, piece, row, col, base.rules.rocks)).toBe(expectedFit);

          if (expectedFit) {
            const pLo = (settledOcc.lo | pl.lo[k]) >>> 0;
            const pHi = (settledOcc.hi | pl.hi[k]) >>> 0;
            if (hasFullWorldLineBits(pLo, pHi)) {
              expect(canComplete, `board ${i} shape ${shape} cleared but canComplete=false`).toBe(true);
              expect((pl.lo[k] & clearMask.lo) !== 0 || (pl.hi[k] & clearMask.hi) !== 0).toBe(true);
            }
          }
        }
      }
    }

    // 2. Make Ten boards: 80 random valid boards (sums <= 9, Helper on & off)
    for (let i = 0; i < 80; i++) {
      const board = Array<number>(BOARD_CELLS).fill(0);
      const rSum = new Int8Array(BOARD_SIZE);
      const cSum = new Int8Array(BOARD_SIZE);
      for (let t = 0; t < 35; t++) {
        const r = randInt(BOARD_SIZE);
        const c = randInt(BOARD_SIZE);
        const sp = r * BOARD_SIZE + c;
        if (board[sp] !== 0) continue;
        const maxV = Math.min(9, 9 - rSum[r], 9 - cSum[c]);
        if (maxV < 1) continue;
        const v = 1 + randInt(maxV);
        board[sp] = v;
        rSum[r] += v;
        cSum[c] += v;
      }

      const sums = makeTenLineSumsFromBoard(board, []);
      for (let lineIdx = 0; lineIdx < BOARD_SIZE; lineIdx++) {
        const rLine = summarizeMakeTenLine(board, null, "row", lineIdx);
        const cLine = summarizeMakeTenLine(board, null, "col", lineIdx);
        expect(rLine.sum).toBe(sums.rowSum[lineIdx]);
        expect(rLine.count).toBe(sums.rowCnt[lineIdx]);
        expect(cLine.sum).toBe(sums.colSum[lineIdx]);
        expect(cLine.count).toBe(sums.colCnt[lineIdx]);
      }
      const mtTray: (Reef3DTrayPiece | null)[] = [
        { shape: POLYP_INDEX, value: 1 + randInt(9), color: 1, source: "dealt" },
        { shape: POLYP_INDEX, value: 1 + randInt(9), color: 2, source: "dealt" },
        i % 3 === 0 ? null : { shape: POLYP_INDEX, value: 1 + randInt(9), color: 3, source: "dealt" },
      ];
      expect(hasLegalReef3DPlacement(board, mtTray, [], MAKE_TEN_SUM)).toBe(
        hasLegalReef3DMove(board, mtTray, [], MAKE_TEN_SUM),
      );

      for (let val = 1; val <= 9; val++) {
        const piece: Reef3DTrayPiece = { shape: POLYP_INDEX, value: val, color: 1, source: "dealt" };
        const clearLines = makeTenClearableLinesForValue(sums, val, MAKE_TEN_SUM);
        let anyClear = false;
        for (let r = 0; r < BOARD_SIZE; r++) {
          for (let c = 0; c < BOARD_SIZE; c++) {
            const sp = r * BOARD_SIZE + c;
            const open = isMakeTenSpaceOpen(board, [], sp);
            expect(open).toBe(board[sp] === 0);
            const expectedLegal = canPlaceCoralAt(board, piece, r, c, [], MAKE_TEN_SUM);
            expect(canPlaceReef3DCoralAt(board, piece, r, c, [], MAKE_TEN_SUM)).toBe(expectedLegal);
            expect(canPlaceMakeTenNumberAt(board, [], sums, r, c, val, MAKE_TEN_SUM)).toBe(expectedLegal);
            const pStatus = makeTenPlacementStatus(board, [], sums, r, c, val, MAKE_TEN_SUM);
            if (!open) {
              expect(pStatus).toBe("blocked");
              continue;
            }
            const status = makeTenSpotStatus(sums, r, c, val, MAKE_TEN_SUM);
            expect(pStatus).toBe(status);
            expect(status !== "past-ten").toBe(expectedLegal);
            if (expectedLegal) {
              const nextB = [...board];
              nextB[sp] = val;
              const clears = clearReefLines(nextB, { rocks: [], targetSum: MAKE_TEN_SUM }).count > 0;
              expect(status === "clears").toBe(clears);
              if (clears) {
                anyClear = true;
                expect(
                  (clearLines.rowMask & (1 << r)) !== 0 || (clearLines.colMask & (1 << c)) !== 0,
                ).toBe(true);
              }
            }
          }
        }
        if (anyClear) {
          expect(canMakeTenValueClear(sums, val, MAKE_TEN_SUM)).toBe(true);
          expect(canMakeTenPairClear(sums, val, 1, MAKE_TEN_SUM)).toBe(true);
          expect(makeTenPairClearInfo(sums, val, 1, MAKE_TEN_SUM).existingClearable).toBe(true);
          const pairMask = makeTenPairClearableCellMask(sums, val, 1, MAKE_TEN_SUM);
          expect(pairMask.lo !== 0 || pairMask.hi !== 0).toBe(true);
        }
      }
    }

    // 3. Fish arrival & target win checks agree with engine functions across all cases.
    for (let moves = 0; moves < 15; moves++) {
      expect(doesFishArriveOnDrop(false, moves)).toBe(nextFishWithArrival([], moves, 5).length === 1);
      expect(doesFishArriveOnDrop(true, moves)).toBe(nextFishWithArrival([10], moves, 5).length === 2);
    }
    expect(isReef3DTargetReached(3, 3)).toBe(true);
    expect(isReef3DTargetReached(2, 3)).toBe(false);
    expect(isReef3DTargetReached(99, null)).toBe(false);
  });
});

describe("RB1.08 exported weights, N1 bound soundness, board metrics and deterministic tie-breaking", () => {
  it("exports all named scoring weights, passes weight-bound soundness, and flags unsound weight mutations (N1)", () => {
    expect(BOT_TIE_BREAK_ORDER).toBe("slot-asc,space-asc,length-asc");
    const realWeights = {
      win: BOT_WEIGHT_WIN,
      makeTenFirstClear: BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR,
      stuckPerPiece: BOT_WEIGHT_STUCK_PER_PIECE,
      linesCleared: BOT_WEIGHT_LINES_CLEARED,
      makeTenLinesCleared: BOT_WEIGHT_MAKE_TEN_LINES_CLEARED,
      fishFreed: BOT_WEIGHT_FISH_FREED,
      openSpaces: BOT_WEIGHT_OPEN_SPACES,
      holes: BOT_WEIGHT_HOLES,
      bigCoralRoom: BOT_WEIGHT_BIG_CORAL_ROOM,
      blockRoom: BOT_BIG_ROOM_BLOCK_WEIGHT,
      longRoom: BOT_BIG_ROOM_LONG_WEIGHT,
      tallRoom: BOT_BIG_ROOM_TALL_WEIGHT,
      brainRoom: BOT_BIG_ROOM_BRAIN_WEIGHT,
      makeTenModerate: BOT_WEIGHT_MAKE_TEN_LINE_MODERATE,
      makeTenEight: BOT_WEIGHT_MAKE_TEN_LINE_EIGHT,
      makeTenNine: BOT_WEIGHT_MAKE_TEN_LINE_NINE,
    };
    expect(botWeightBoundsAreSound(realWeights)).toBe(true);

    // Flipping any sign or separating margin that would invalidate the upper bounds must fail loudly!
    expect(botWeightBoundsAreSound({ ...realWeights, openSpaces: -1 })).toBe(false);
    expect(botWeightBoundsAreSound({ ...realWeights, holes: 5 })).toBe(false);
    expect(botWeightBoundsAreSound({ ...realWeights, bigCoralRoom: -0.5 })).toBe(false);
    expect(botWeightBoundsAreSound({ ...realWeights, stuckPerPiece: 0 })).toBe(false);
    expect(botWeightBoundsAreSound({ ...realWeights, win: 100 })).toBe(false);
    expect(botWeightBoundsAreSound({ ...realWeights, makeTenFirstClear: BOT_WEIGHT_WIN })).toBe(false);
  });

  it("measures open spaces, enclosed single-cell holes, and room for big corals accurately", () => {
    const empty = Array<number>(BOARD_CELLS).fill(0);
    const emptyMetrics = reef3DBoardMetrics(empty);
    expect(emptyMetrics.openSpaces).toBe(64);
    expect(emptyMetrics.holes).toBe(0);
    expect(emptyMetrics.bigCoralRoom).toBe(
      49 * BOT_BIG_ROOM_BLOCK_WEIGHT +
        40 * BOT_BIG_ROOM_LONG_WEIGHT +
        48 * BOT_BIG_ROOM_TALL_WEIGHT +
        42 * BOT_BIG_ROOM_BRAIN_WEIGHT,
    );

    const holed = [...empty];
    for (const idx of [1, 8, 10, 17]) holed[idx] = 1;
    const holedMetrics = reef3DBoardMetrics(holed);
    expect(holedMetrics.openSpaces).toBe(60);
    expect(holedMetrics.holes).toBe(2);
    expect(holedMetrics.bigCoralRoom).toBeLessThan(emptyMetrics.bigCoralRoom);

    const openScore = scoreReef3DEndState(empty, 0, 0, { won: false, remainingUnplaced: 0 });
    const holedScore = scoreReef3DEndState(holed, 0, 0, { won: false, remainingUnplaced: 0 });
    expect(openScore).toBeGreaterThan(holedScore);
  });

  it("breaks equal-score ties strictly by smaller tray slot, then smaller space (8r + c)", () => {
    const base = createReef3D("endless", 101, false);
    const polyp: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
    const onePolyp: Reef3DState = { ...base, pieces: [null, polyp, null] };
    expect(validReef3DState(onePolyp)).toBe(true);

    const plan1 = planReef3DTray(onePolyp);
    expect(plan1.moves).toEqual([{ slot: 1, row: 0, col: 0, space: 0 }]);

    const twoPolyps: Reef3DState = { ...base, pieces: [null, polyp, polyp] };
    expect(validReef3DState(twoPolyps)).toBe(true);
    const plan2 = planReef3DTray(twoPolyps);
    expect(plan2.moves).toHaveLength(2);
    expect(plan2.moves[0].slot).toBe(1);
    expect(plan2.moves[1].slot).toBe(2);
    expect(plan2.moves[0].space).toBeLessThan(plan2.moves[1].space);

    const a: Reef3DBotMove[] = [{ slot: 0, row: 0, col: 5, space: 5 }];
    const b: Reef3DBotMove[] = [{ slot: 1, row: 0, col: 0, space: 0 }];
    const c: Reef3DBotMove[] = [{ slot: 0, row: 1, col: 0, space: 8 }];
    expect(compareReef3DMoveSequences(a, b)).toBeLessThan(0);
    expect(compareReef3DMoveSequences(a, c)).toBeLessThan(0);
    expect(compareReef3DMoveSequences(a, a)).toBe(0);
  });
});

describe("RB1.08 SF1 & B1 seeded exactness corpus (>= 100 states): fast search matches direct search bit-for-bit", () => {
  it("matches planReef3DTrayDirect across 120+ crowded, lattice, rock, Make Ten, Helper-on, bot-reached and stuck states", () => {
    let seed = 0x5f1b100;
    const rand = () => {
      let roll: number;
      [seed, roll] = nextRandom(seed);
      return roll;
    };
    const randInt = (n: number) => Math.floor(rand() * n);

    const corpus: { readonly label: string; readonly state: Reef3DState }[] = [];

    // A. Explicit B1 trigger: w3-8 sparse lattice with [Block, Polyp, Nook], fish [2], moves 9
    {
      const base = createReef3D("w3-8", 101, false);
      const board = Array<number>(BOARD_CELLS).fill(0);
      const app = Array<number>(BOARD_CELLS).fill(-1);
      for (let r = 0; r < BOARD_SIZE; r += 2) {
        for (let c = 0; c < BOARD_SIZE; c += 2) {
          board[r * BOARD_SIZE + c] = 1;
          app[r * BOARD_SIZE + c] = 1;
        }
      }
      board[28] = 1;
      app[28] = 1;
      const st: Reef3DState = {
        ...base,
        board,
        appearance: app,
        fish: [2],
        moves: 9,
        pieces: [
          { shape: 6, value: 1, color: 1, source: "dealt" }, // Block 2x2 (stuck on lattice!)
          { shape: 0, value: 1, color: 2, source: "dealt" }, // Polyp
          { shape: 5, value: 1, color: 3, source: "dealt" }, // Nook
        ],
      };
      expect(validReef3DState(st)).toBe(true);
      corpus.push({ label: "B1 exact lattice w3-8 [Block,Polyp,Nook]", state: st });
    }

    // B. 25 sparse lattice world boards with stuck big corals (B1 triggers, Helper on & off, with & without rocks)
    for (let i = 0; i < 30; i++) {
      const levelId: Reef3DLevelId = i % 2 === 0 ? "w3-8" : "w6-8";
      const base = createReef3D(levelId, 200 + i, i % 3 === 0);
      const rockSet = new Set(base.rules.rocks);
      const board = Array<number>(BOARD_CELLS).fill(0);
      const app = Array<number>(BOARD_CELLS).fill(-1);
      for (let r = 0; r < BOARD_SIZE; r++) {
        for (let c = 0; c < BOARD_SIZE; c++) {
          const idx = r * BOARD_SIZE + c;
          if (rockSet.has(idx)) {
            board[idx] = ROCK_VALUE;
            app[idx] = 0;
          } else if (r % 2 === 0 && c % 2 === 0) {
            board[idx] = 1;
            app[idx] = 1;
          }
        }
      }
      for (let extra = 0; extra < 4; extra++) {
        const idx = randInt(BOARD_CELLS);
        if (!rockSet.has(idx)) {
          board[idx] = 1;
          app[idx] = 2;
        }
      }
      const clr = clearReefLines(board, { rocks: base.rules.rocks });
      for (const ci of clr.cells) {
        board[ci] = 0;
        app[ci] = -1;
      }
      const st: Reef3DState = {
        ...base,
        board,
        appearance: app,
        fish: i % 3 === 0 ? [] : [board.findIndex((v) => v === 1)].filter((x) => x >= 0),
        moves: i % 6,
        pieces: [
          { shape: i % 2 === 0 ? 6 : 13, value: 1, color: 1, source: "dealt" },
          { shape: randInt(6), value: 1, color: 2, source: "dealt" },
          { shape: randInt(6), value: 1, color: 3, source: "dealt" },
        ],
      };
      if (validReef3DState(st)) corpus.push({ label: `lattice-${i}`, state: st });
    }

    // C. 35 crowded world boards with rocks (w4, w5, w6) and Free Play, Helper on & off
    for (let i = 0; i < 45; i++) {
      const levelId: Reef3DLevelId = (["w4-5", "w5-4", "w6-8", "endless"] as const)[i % 4];
      const base = createReef3D(levelId, 300 + i, i % 2 === 1);
      const rockSet = new Set(base.rules.rocks);
      const board = Array<number>(BOARD_CELLS).fill(0);
      const app = Array<number>(BOARD_CELLS).fill(-1);
      for (let idx = 0; idx < BOARD_CELLS; idx++) {
        if (rockSet.has(idx)) {
          board[idx] = ROCK_VALUE;
          app[idx] = 0;
        } else if (rand() < 0.62) {
          board[idx] = 1;
          app[idx] = idx % 4;
        }
      }
      const clr = clearReefLines(board, { rocks: base.rules.rocks });
      for (const ci of clr.cells) {
        board[ci] = 0;
        app[ci] = -1;
      }
      const coralCells = board.flatMap((v, idx) => (v === 1 ? [idx] : []));
      const fish = i % 3 === 0 ? [] : coralCells.slice(0, 1 + (i % 2));
      const pool = base.rules.pool;
      const pieces: (Reef3DTrayPiece | null)[] = [0, 1, 2].map((slot) =>
        i % 4 === 0 && slot === 2
          ? null
          : { shape: randInt(pool), value: 1, color: slot + 1, source: "dealt" },
      );
      const st: Reef3DState = { ...base, board, appearance: app, fish, moves: i % 6, pieces };
      if (validReef3DState(st)) corpus.push({ label: `crowded-${levelId}-${i}`, state: st });
    }

    // D. 35 Make Ten states including `learn-8` with tray `[8, 4, 5]` (B1 Make Ten trigger) and Helper on
    for (let i = 0; i < 45; i++) {
      const base = createReef3D("learn-8", 500 + i, i % 2 === 1);
      const board = Array<number>(BOARD_CELLS).fill(0);
      const app = Array<number>(BOARD_CELLS).fill(-1);
      const rSum = new Int8Array(BOARD_SIZE);
      const cSum = new Int8Array(BOARD_SIZE);
      for (let t = 0; t < 42; t++) {
        const r = randInt(BOARD_SIZE);
        const c = randInt(BOARD_SIZE);
        const sp = r * BOARD_SIZE + c;
        if (board[sp] !== 0) continue;
        const maxV = Math.min(9, 9 - rSum[r], 9 - cSum[c]);
        if (maxV < 1) continue;
        const v = 1 + randInt(maxV);
        board[sp] = v;
        app[sp] = 1;
        rSum[r] += v;
        cSum[c] += v;
      }
      const pieces: (Reef3DTrayPiece | null)[] =
        i < 15
          ? [8, 4, 5].map((value, slot) => ({ shape: POLYP_INDEX, value, color: slot + 1, source: "dealt" }))
          : [0, 1, 2].map((slot) =>
              i % 4 === 0 && slot === 2
                ? null
                : { shape: POLYP_INDEX, value: 1 + randInt(9), color: slot + 1, source: "dealt" },
            );
      const fish = i % 3 === 0 ? [] : [board.findIndex((v) => v > 0)].filter((x) => x >= 0);
      const st: Reef3DState = { ...base, board, appearance: app, fish, moves: i % 6, pieces };
      if (validReef3DState(st)) corpus.push({ label: `maketen-${i}`, state: st });
    }

    // E. Bot-reached states (including mid-tray states across w1-1, w6-8, endless, learn-3, Helper on & off)
    for (const [levelId, helper] of [
      ["w1-1", false],
      ["w6-8", true],
      ["endless", false],
      ["learn-3", true],
    ] as const) {
      let st = createReef3D(levelId, 909, helper);
      for (let step = 0; step < 8 && st.status === "playing"; step++) {
        const remaining = st.pieces.filter((p) => p !== null).length;
        // Include mid-tray (1 or 2 pieces) and crowded 3-piece bot-reached states so direct search stays fast.
        if (remaining <= 2 || st.board.filter((v) => v > 0).length >= 16) {
          corpus.push({ label: `reached-${levelId}-h${helper ? 1 : 0}-s${step}`, state: st });
        }
        const first = planReef3DTray(st).moves[0];
        if (!first) break;
        st = reduceReef3D(st, { type: "place", slot: first.slot, row: first.row, col: first.col });
      }
    }

    // F. B1 empty-reef & sparse Make Ten exactness states (2-piece empty/1-num + win-in-1 + fish-placed)
    {
      const baseMT8 = createReef3D("learn-8", 101, false);
      const baseMT5 = createReef3D("learn-5", 101, false);
      const emptyBoard = Array<number>(BOARD_CELLS).fill(0);
      const emptyApp = Array<number>(BOARD_CELLS).fill(-1);
      const oneNumBoard = [...emptyBoard];
      const oneNumApp = [...emptyApp];
      oneNumBoard[0] = 1;
      oneNumApp[0] = 1;

      const b1DirectCases: { readonly label: string; readonly state: Reef3DState }[] = [
        {
          label: "B1 MT [4,6,null] empty reef",
          state: {
            ...baseMT8,
            board: [...emptyBoard],
            appearance: [...emptyApp],
            fish: [],
            moves: 3,
            lines: 2,
            pieces: [
              { shape: POLYP_INDEX, value: 4, color: 1, source: "dealt" },
              { shape: POLYP_INDEX, value: 6, color: 2, source: "dealt" },
              null,
            ],
          },
        },
        {
          label: "B1 MT [6,4,null] 1-num with fish",
          state: {
            ...baseMT8,
            board: [...oneNumBoard],
            appearance: [...oneNumApp],
            fish: [0],
            moves: 2,
            lines: 2,
            pieces: [
              { shape: POLYP_INDEX, value: 6, color: 1, source: "dealt" },
              { shape: POLYP_INDEX, value: 4, color: 2, source: "dealt" },
              null,
            ],
          },
        },
        {
          label: "B1 MT learn-5 [8,9,null] win-in-1 empty reef",
          state: {
            ...baseMT5,
            board: [...emptyBoard],
            appearance: [...emptyApp],
            fish: [],
            moves: 6,
            lines: 3,
            pieces: [
              { shape: POLYP_INDEX, value: 8, color: 1, source: "dealt" },
              { shape: POLYP_INDEX, value: 9, color: 2, source: "dealt" },
              null,
            ],
          },
        },
      ];
      for (const entry of b1DirectCases) {
        expect(validReef3DState(entry.state), entry.label).toBe(true);
        corpus.push(entry);
      }
    }

    expect(corpus.length).toBeGreaterThanOrEqual(115);

    for (const { label, state } of corpus) {
      const fast = planReef3DTray(state, realReef3DEngine);
      const direct = planReef3DTrayDirect(state, realReef3DEngine);
      expect(fast.score, `${label}: score mismatch`).toBe(direct.score);
      expect(fast.moves, `${label}: moves mismatch`).toEqual(direct.moves);
    }
  });

  it("B1/SF2/N2 Make Ten exactness pins: 12 reached empty-reef trays, repeated-number trays, [1,4,6] with/without fish, P4b tie-breaks, N2 fish-dedup collision, and 500 sparse boards", () => {
    const baseMT8 = createReef3D("learn-8", 101, false);
    const baseMT7 = createReef3D("learn-7", 101, false);
    const baseMT6 = createReef3D("learn-6", 101, false);
    const baseMT5 = createReef3D("learn-5", 101, false);
    const emptyBoard = Array<number>(BOARD_CELLS).fill(0);
    const emptyApp = Array<number>(BOARD_CELLS).fill(-1);

    const makeBoardState = (
      base: Reef3DState,
      values: [number, number, number],
      opts: { boardCells?: readonly (readonly [number, number])[]; fish?: number[]; moves: number; lines: number },
    ): Reef3DState => {
      const board = [...emptyBoard];
      const appearance = [...emptyApp];
      for (const [idx, v] of opts.boardCells ?? []) {
        board[idx] = v;
        appearance[idx] = 1;
      }
      const pieces: Reef3DTrayPiece[] = values.map((value, i) => ({
        shape: POLYP_INDEX,
        value,
        color: i + 1,
        source: "dealt",
      }));
      const st: Reef3DState = {
        ...base,
        board,
        appearance,
        fish: opts.fish ?? [],
        pieces,
        moves: opts.moves,
        lines: opts.lines,
      };
      expect(validReef3DState(st)).toBe(true);
      return st;
    };

    const reachOpeningEmptyTray = (levelId: Reef3DLevelId, seed: number, helper: boolean): Reef3DState => {
      let st = createReef3D(levelId, seed, helper);
      st = reduceReef3D(st, { type: "place", slot: 0, row: 7, col: 1 });
      st = reduceReef3D(st, { type: "place", slot: 1, row: 0, col: 0 });
      st = reduceReef3D(st, { type: "place", slot: 2, row: 0, col: 1 });
      expect(validReef3DState(st)).toBe(true);
      expect(st.board.every((v) => v === 0)).toBe(true);
      expect(st.pieces.every((p) => p !== null)).toBe(true);
      return st;
    };

    // 1. Direct-oracle-verified exact optimal plans (each verified against `planReef3DTrayDirect`):
    //    - 9 empty/near-empty key trays: `[4,4,6]`, `[1,1,9]`, `[2,2,8]`, `[8,2,8]`, `[3,7,3]`,
    //      `[1,4,6]` with and without fish, and near-win `[8,9,1]`;
    //    - 12 reached empty-reef trays from ordinary Make Ten play across `learn-3`..`learn-8` (Helper on/off);
    //    - 4 P4b tie-break / `isPrefixStrictlyWorse` traps (empty & sparse boards);
    //    - 1 N2 depth-2 fish-dedup-key collision state (fails if `relFishLo`/`relFishHi` is removed).
    const pinnedExactCases: {
      readonly label: string;
      readonly state: Reef3DState;
      readonly expectedScore: number;
      readonly expectedMoves: readonly { readonly slot: number; readonly space: number }[];
    }[] = [
      // Key repeated-number, `[1, 4, 6]` with/without fish, and near-win trays
      {
        label: "[4,4,6] empty reef repeated ten-maker (moves=3)",
        state: makeBoardState(baseMT8, [4, 4, 6], { moves: 3, lines: 2 }),
        expectedScore: 1904,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 1, space: 9 },
          { slot: 2, space: 1 },
        ],
      },
      {
        label: "[1,1,9] empty reef repeated ten-maker (moves=3)",
        state: makeBoardState(baseMT8, [1, 1, 9], { moves: 3, lines: 2 }),
        expectedScore: 1904,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 1, space: 9 },
          { slot: 2, space: 1 },
        ],
      },
      {
        label: "[2,2,8] empty reef repeated ten-maker (moves=3)",
        state: makeBoardState(baseMT7, [2, 2, 8], { moves: 3, lines: 2 }),
        expectedScore: 1904,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 1, space: 9 },
          { slot: 2, space: 1 },
        ],
      },
      {
        label: "[8,2,8] empty reef repeated ten-maker near-win (learn-6, moves=3)",
        state: makeBoardState(baseMT6, [8, 2, 8], { moves: 3, lines: 2 }),
        expectedScore: 1_000_580,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 9 },
          { slot: 1, space: 1 },
        ],
      },
      {
        label: "[3,7,3] empty reef duplicate ten-maker (moves=3)",
        state: makeBoardState(baseMT8, [3, 7, 3], { moves: 3, lines: 2 }),
        expectedScore: 1904,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 9 },
          { slot: 1, space: 1 },
        ],
      },
      {
        label: "[1,4,6] empty reef without fish (moves=3)",
        state: makeBoardState(baseMT8, [1, 4, 6], { moves: 3, lines: 2 }),
        expectedScore: 1682.75,
        expectedMoves: [
          { slot: 1, space: 0 },
          { slot: 0, space: 7 },
          { slot: 2, space: 8 },
        ],
      },
      {
        label: "[1,4,6] 1-num reef with fish already placed (moves=0)",
        state: makeBoardState(baseMT8, [1, 4, 6], { boardCells: [[27, 2]], fish: [27], moves: 0, lines: 2 }),
        expectedScore: 1496.5,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 1, space: 1 },
          { slot: 2, space: 9 },
        ],
      },
      {
        label: "[1,4,6] 1-num reef with fish placed and arriving (moves=2)",
        state: makeBoardState(baseMT8, [1, 4, 6], { boardCells: [[27, 2]], fish: [27], moves: 2, lines: 2 }),
        expectedScore: 1496.5,
        expectedMoves: [
          { slot: 1, space: 0 },
          { slot: 0, space: 7 },
          { slot: 2, space: 8 },
        ],
      },
      {
        label: "[8,9,1] learn-5 win-in-1 empty reef (moves=6, lines=3)",
        state: makeBoardState(baseMT5, [8, 9, 1], { moves: 6, lines: 3 }),
        expectedScore: 1_000_380,
        expectedMoves: [
          { slot: 1, space: 0 },
          { slot: 0, space: 9 },
          { slot: 2, space: 1 },
        ],
      },
      // 12 reached empty-reef Make Ten trays from ordinary opening play (Helper on & off)
      {
        label: "reached-1 learn-8 seed=3035 helper=on [9,1,1]",
        state: reachOpeningEmptyTray("learn-8", 3035, true),
        expectedScore: 1904,
        expectedMoves: [
          { slot: 1, space: 0 },
          { slot: 2, space: 9 },
          { slot: 0, space: 1 },
        ],
      },
      {
        label: "reached-2 learn-4 seed=6735 helper=on [3,9,1]",
        state: reachOpeningEmptyTray("learn-4", 6735, true),
        expectedScore: 1_000_380,
        expectedMoves: [
          { slot: 1, space: 0 },
          { slot: 0, space: 9 },
          { slot: 2, space: 1 },
        ],
      },
      {
        label: "reached-3 learn-4 seed=7031 helper=on [1,9,3]",
        state: reachOpeningEmptyTray("learn-4", 7031, true),
        expectedScore: 1_000_380,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 1 },
          { slot: 1, space: 8 },
        ],
      },
      {
        label: "reached-4 learn-7 seed=8030 helper=off [1,9,1]",
        state: reachOpeningEmptyTray("learn-7", 8030, false),
        expectedScore: 1904,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 9 },
          { slot: 1, space: 1 },
        ],
      },
      {
        label: "reached-5 learn-3 seed=11138 helper=off [1,9,5]",
        state: reachOpeningEmptyTray("learn-3", 11138, false),
        expectedScore: 1_000_380,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 1 },
          { slot: 1, space: 8 },
        ],
      },
      {
        label: "reached-6 learn-3 seed=12026 helper=off [2,8,3]",
        state: reachOpeningEmptyTray("learn-3", 12026, false),
        expectedScore: 1_000_380,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 1 },
          { slot: 1, space: 8 },
        ],
      },
      {
        label: "reached-7 learn-6 seed=13025 helper=on [2,8,1]",
        state: reachOpeningEmptyTray("learn-6", 13025, true),
        expectedScore: 1682.75,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 7 },
          { slot: 1, space: 8 },
        ],
      },
      {
        label: "reached-8 learn-7 seed=15134 helper=off [2,8,7]",
        state: reachOpeningEmptyTray("learn-7", 15134, false),
        expectedScore: 1682.75,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 7 },
          { slot: 1, space: 8 },
        ],
      },
      {
        label: "reached-9 learn-5 seed=18316 helper=off [9,6,4]",
        state: reachOpeningEmptyTray("learn-5", 18316, false),
        expectedScore: 1668.75,
        expectedMoves: [
          { slot: 1, space: 0 },
          { slot: 0, space: 63 },
          { slot: 2, space: 1 },
        ],
      },
      {
        label: "reached-10 learn-8 seed=19019 helper=on [3,7,9]",
        state: reachOpeningEmptyTray("learn-8", 19019, true),
        expectedScore: 1668.75,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 2, space: 63 },
          { slot: 1, space: 1 },
        ],
      },
      {
        label: "reached-11 learn-3 seed=19722 helper=off [6,7,4]",
        state: reachOpeningEmptyTray("learn-3", 19722, false),
        expectedScore: 1_000_380,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 1, space: 9 },
          { slot: 2, space: 2 },
        ],
      },
      {
        label: "reached-12 learn-6 seed=20721 helper=on [6,7,3]",
        state: reachOpeningEmptyTray("learn-6", 20721, true),
        expectedScore: 1682.75,
        expectedMoves: [
          { slot: 1, space: 0 },
          { slot: 0, space: 63 },
          { slot: 2, space: 1 },
        ],
      },
      // SF2 P4b tie-break traps (fail if `isPrefixStrictlyWorse` slot comparison is inverted)
      {
        label: "P4b empty reef [2,1,8] (moves=5)",
        state: makeBoardState(baseMT8, [2, 1, 8], { moves: 5, lines: 0 }),
        expectedScore: 1592.75,
        expectedMoves: [
          { slot: 0, space: 0 },
          { slot: 1, space: 7 },
          { slot: 2, space: 8 },
        ],
      },
      {
        label: "P4b sparse [8,7,1] (10 cells, moves=4)",
        state: makeBoardState(baseMT8, [8, 7, 1], {
          boardCells: [
            [5, 2],
            [6, 7],
            [9, 7],
            [39, 9],
            [41, 2],
            [42, 6],
            [52, 3],
            [59, 3],
            [60, 2],
            [61, 2],
          ],
          fish: [5],
          moves: 4,
          lines: 0,
        }),
        expectedScore: 4_001_270,
        expectedMoves: [
          { slot: 1, space: 51 },
          { slot: 2, space: 1 },
          { slot: 0, space: 4 },
        ],
      },
      {
        label: "P4b sparse [3,2,1] (4 cells, moves=1)",
        state: makeBoardState(baseMT8, [3, 2, 1], {
          boardCells: [
            [3, 5],
            [12, 4],
            [45, 2],
            [60, 5],
          ],
          fish: [3],
          moves: 1,
          lines: 0,
        }),
        expectedScore: 3_001_812.75,
        expectedMoves: [
          { slot: 2, space: 4 },
          { slot: 0, space: 0 },
          { slot: 1, space: 1 },
        ],
      },
      {
        label: "P4b sparse [3,2,1] (6 cells, moves=0)",
        state: makeBoardState(baseMT8, [3, 2, 1], {
          boardCells: [
            [1, 3],
            [8, 1],
            [32, 4],
            [38, 2],
            [42, 9],
            [51, 9],
          ],
          fish: [32],
          moves: 0,
          lines: 0,
        }),
        expectedScore: 3_001_994,
        expectedMoves: [
          { slot: 2, space: 43 },
          { slot: 0, space: 0 },
          { slot: 1, space: 16 },
        ],
      },
      // N2 depth-2 fish-dedup-key collision trap (fails if `relFishLo`/`relFishHi` is omitted from `seenDepth2Clear`)
      {
        label: "N2 depth-2 fish-dedup collision [4,3,5] (moves=0)",
        state: makeBoardState(baseMT8, [4, 3, 5], {
          boardCells: [
            [0, 3],
            [56, 3],
            [1, 4],
            [41, 1],
          ],
          fish: [0],
          moves: 0,
          lines: 0,
        }),
        expectedScore: 3_001_972.75,
        expectedMoves: [
          { slot: 1, space: 2 },
          { slot: 0, space: 1 },
          { slot: 2, space: 9 },
        ],
      },
    ];

    for (const tc of pinnedExactCases) {
      const plan = planReef3DTray(tc.state);
      expect(plan.score, tc.label).toBe(tc.expectedScore);
      expect(
        plan.moves.map((m) => ({ slot: m.slot, space: m.space })),
        tc.label,
      ).toEqual(tc.expectedMoves);
      const hint = showReef3DFit(tc.state);
      expect(hint?.slot, tc.label).toBe(plan.moves[0].slot);
      expect(hint?.space, tc.label).toBe(plan.moves[0].space);
    }

    // 2. Reached empty-reef Make Ten trays right after opening 4 + 6 + pair clear (learn-1..learn-8, Helper on/off).
    const mtLevels = ["learn-1", "learn-2", "learn-3", "learn-4", "learn-5", "learn-6", "learn-7", "learn-8"] as const;
    const emptyReached: Reef3DState[] = [];
    for (let i = 0; i < 3000 && emptyReached.length < 155; i++) {
      let st = createReef3D(mtLevels[i % mtLevels.length], 1000 + i * 37, i % 2 === 1);
      // Opening move: slot 0 (6) at (7, 1) always clears the starting 4 at (7, 0).
      st = reduceReef3D(st, { type: "place", slot: 0, row: 7, col: 1 });
      const p1 = st.pieces[1];
      const p2 = st.pieces[2];
      if (!p1 || !p2 || p1.value + p2.value !== MAKE_TEN_SUM) continue;
      st = reduceReef3D(st, { type: "place", slot: 1, row: 0, col: 0 });
      st = reduceReef3D(st, { type: "place", slot: 2, row: 0, col: 1 });
      if (st.status === "playing" && st.pieces.every((p) => p !== null) && st.board.every((v) => v === 0)) {
        emptyReached.push(st);
      }
    }
    expect(emptyReached.length).toBeGreaterThanOrEqual(151);

    for (const st of emptyReached) {
      const plan = planReef3DTray(st);
      expect(plan.moves.length).toBeGreaterThan(0);
      const hint = showReef3DFit(st);
      expect(hint?.slot).toBe(plan.moves[0].slot);
      expect(hint?.space).toBe(plan.moves[0].space);
    }

    // 3. 500 random sparse Make Ten boards (0–11 numbers, 3 distinct values, random fish & moves).
    let seed = 0x517cc1b7;
    const rand = () => {
      let r: number;
      [seed, r] = nextRandom(seed);
      return r;
    };
    let sparseChecked = 0;
    for (let t = 0; t < 500; t++) {
      const count = Math.floor(rand() * 12);
      const board = Array<number>(BOARD_CELLS).fill(0);
      const appearance = Array<number>(BOARD_CELLS).fill(-1);
      const rowSum = new Int8Array(BOARD_SIZE);
      const colSum = new Int8Array(BOARD_SIZE);
      const rowCnt = new Int8Array(BOARD_SIZE);
      const colCnt = new Int8Array(BOARD_SIZE);
      for (let k = 0; k < count; k++) {
        for (let tries = 0; tries < 20; tries++) {
          const idx = Math.floor(rand() * BOARD_CELLS);
          if (board[idx] !== 0) continue;
          const r = idx >>> 3;
          const c = idx & 7;
          const val = 1 + Math.floor(rand() * 9);
          if (rowSum[r] + val > 10 || colSum[c] + val > 10) continue;
          if (rowCnt[r] + 1 >= 2 && rowSum[r] + val === 10) continue;
          if (colCnt[c] + 1 >= 2 && colSum[c] + val === 10) continue;
          board[idx] = val;
          appearance[idx] = val % 4;
          rowSum[r] += val;
          colSum[c] += val;
          rowCnt[r]++;
          colCnt[c]++;
          break;
        }
      }
      const occ = board.flatMap((v, idx) => (v > 0 ? [idx] : []));
      const fish = occ.length > 0 && rand() < 0.65 ? [occ[Math.floor(rand() * occ.length)]] : [];
      const vals: number[] = [];
      while (vals.length < 3) {
        const v = 1 + Math.floor(rand() * 9);
        if (!vals.includes(v)) vals.push(v);
      }
      const pieces: Reef3DTrayPiece[] = vals.map((value, i) => ({
        shape: POLYP_INDEX,
        value,
        color: i + 1,
        source: "dealt",
      }));
      const st: Reef3DState = { ...baseMT8, board, appearance, fish, pieces, moves: Math.floor(rand() * 12) };
      if (!validReef3DState(st)) continue;

      const plan = planReef3DTray(st);
      expect(plan.moves.length).toBeGreaterThan(0);
      const afterFirst = reduceReef3D(st, {
        type: "place",
        slot: plan.moves[0].slot,
        row: plan.moves[0].row,
        col: plan.moves[0].col,
      });
      expect(afterFirst.pastTen).toBe(0);
      expect(validReef3DState(afterFirst)).toBe(true);
      sparseChecked++;
    }
    expect(sparseChecked).toBe(500);
  });
});

describe("RB1.08 planning bot plays real pure engines across Worlds 1–6, Free Play and Make Ten", () => {
  it("is deterministic and blind to hidden seed changes (opening and mid-round)", () => {
    const startA = createReef3D("w3-4", 12345, false);
    const startB = createReef3D("w3-4", 12345, false);
    const runA = playReef3DBotRound(startA);
    const runB = playReef3DBotRound(startB);
    expect(runA.ok, runA.problems.join("; ")).toBe(true);
    expect(runA.moves).toEqual(runB.moves);
    expect(runA.state).toEqual(runB.state);

    // Flipping hidden `seed` on both opening and mid-round states never changes the plan or hint.
    const mid = reduceReef3D(startA, {
      type: "place",
      slot: runA.moves[0].slot,
      row: runA.moves[0].row,
      col: runA.moves[0].col,
    });
    for (const st of [startA, mid]) {
      const twin: Reef3DState = { ...st, seed: (st.seed ^ 0x5bd1e995) >>> 0 };
      expect(planReef3DTray(twin)).toEqual(planReef3DTray(st));
      expect(showReef3DFit(twin)).toEqual(showReef3DFit(st));
    }
  });

  it("clears representative Worlds (including rocky dare level), Free Play, and Make Ten", () => {
    const seed = candidateReef3DSeeds(1).next().value as number;
    const levels: readonly Reef3DLevelId[] = ["w1-4", "w5-4", "w6-8", "learn-1", "learn-8"];

    for (const levelId of levels) {
      const run = playReef3DBotRound(createReef3D(levelId, seed, false));
      expect(run.ok, `${levelId}: ${run.problems.join("; ")}`).toBe(true);
      expect(run.state.status, levelId).toBe("cleared");
      expect(run.result?.cleared, levelId).toBe(true);
      expect(run.result?.stars, levelId).toBe(3);
      expect(run.state.helped, levelId).toBe(false);
      if (levelId.startsWith("learn-")) {
        expect(run.state.pastTen, levelId).toBe(0);
        expect(run.state.hearts, levelId).toBe(0);
      }
      if (levelId === "w1-4") expect(run.state.rescued).toBeGreaterThanOrEqual(4);
      if (levelId === "w5-4") expect(run.state.rescued).toBeGreaterThanOrEqual(8);
    }

    const endlessRun = playReef3DBotRound(createReef3D("endless", seed, false), {
      until: (s) => s.lines >= 15,
    });
    expect(endlessRun.ok, endlessRun.problems.join("; ")).toBe(true);
    expect(endlessRun.state.lines).toBeGreaterThanOrEqual(15);
    expect(endlessRun.state.tides).toBe(0);
  });

  it("in Make Ten, never picks a past-ten refusal even when only one valid spot exists", () => {
    const base = createReef3D("learn-2", 99, false);
    const board = Array<number>(BOARD_CELLS).fill(0);
    const appearance = Array<number>(BOARD_CELLS).fill(-1);
    board[0] = 5;
    appearance[0] = 1;
    for (let i = 1; i < BOARD_SIZE; i++) {
      board[i * BOARD_SIZE + i] = 4;
      appearance[i * BOARD_SIZE + i] = 1;
    }

    const state: Reef3DState = {
      ...base,
      board,
      appearance,
      fish: [0],
      pieces: [
        { shape: POLYP_INDEX, value: 8, color: 1, source: "dealt" },
        { shape: POLYP_INDEX, value: 5, color: 2, source: "dealt" },
        null,
      ],
    };
    expect(validReef3DState(state)).toBe(true);
    expect(legalReef3DMoves(state, 0)).toHaveLength(0);
    expect(previewMakeTenHover(state, state.pieces[0]!, 0, 1)?.kind).toBe("past-ten");

    const plan = planReef3DTray(state);
    expect(plan.moves.length).toBeGreaterThanOrEqual(1);
    expect(plan.moves[0].slot).toBe(1);
    const after = reduceReef3D(state, {
      type: "place",
      slot: plan.moves[0].slot,
      row: plan.moves[0].row,
      col: plan.moves[0].col,
    });
    expect(after.pastTen).toBe(0);
    expect(after.lines).toBe(1);
  });
});

describe('RB1.08 "Show a fit" chooser', () => {
  it("returns the planning bot's exact first move across many reached states in Worlds, Free Play and Make Ten", () => {
    const levels: readonly Reef3DLevelId[] = ["w1-1", "w3-8", "w6-8", "endless", "learn-1", "learn-8"];
    let statesChecked = 0;

    for (const levelId of levels) {
      let state = createReef3D(levelId, 2026, false);
      const maxSteps = levelId === "endless" ? 9 : 12;
      for (let step = 0; step < maxSteps && state.status === "playing"; step++) {
        const plan = planReef3DTray(state);
        const hint = showReef3DFit(state);
        expect(plan.moves.length).toBeGreaterThan(0);
        expect(hint).not.toBeNull();
        expect({ slot: hint!.slot, row: hint!.row, col: hint!.col, space: hint!.space }).toEqual(plan.moves[0]);
        expect(hint!.preview).toEqual(
          previewReef3DPlacement(state, state.pieces[hint!.slot]!, hint!.row, hint!.col, false),
        );
        statesChecked++;

        state = reduceReef3D(state, { type: "place", slot: hint!.slot, row: hint!.row, col: hint!.col });
        expect(validReef3DState(state)).toBe(true);
      }
    }

    expect(statesChecked).toBeGreaterThan(35);
  });

  it("in Make Ten, returns a ten-maker whenever a ten-maker exists (checked against independent brute-force scan)", () => {
    let tenMakerStates = 0;
    let nonTenMakerStates = 0;

    // One seed per level (N6) with no duplicate `planReef3DTray` call — hint-equals-plan is verified above.
    for (const [levelId, seed] of [
      ["learn-1", 101],
      ["learn-4", 202],
      ["learn-8", 303],
    ] as const) {
      let state = createReef3D(levelId, seed, false);
      let guard = 0;
      while (state.status === "playing" && guard < 30) {
        guard++;
        const tenMakers = bruteForceMakeTenMakers(state);
        const hint = showReef3DFit(state);

        expect(hint).not.toBeNull();
        if (tenMakers.length > 0) {
          tenMakerStates++;
          expect(
            tenMakers.some((m) => m.slot === hint!.slot && m.space === hint!.space),
            `${levelId} seed=${seed} move=${state.moves}: hint was not a ten-maker`,
          ).toBe(true);
          expect(hint!.preview.clear.count).toBeGreaterThan(0);
        } else {
          nonTenMakerStates++;
          expect(hint!.preview.clear.count).toBe(0);
        }

        state = reduceReef3D(state, { type: "place", slot: hint!.slot, row: hint!.row, col: hint!.col });
        expect(state.pastTen).toBe(0);
      }
    }

    // Crafted adversarial state: ten-maker sits in slot 2 while slots 0 and 1 are smaller slot indices.
    const mt = createReef3D("learn-5", 55, false);
    const crafted: Reef3DState = {
      ...mt,
      pieces: [
        { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" },
        { shape: POLYP_INDEX, value: 2, color: 2, source: "dealt" },
        { shape: POLYP_INDEX, value: 6, color: 3, source: "dealt" },
      ],
    };
    const craftedMakers = bruteForceMakeTenMakers(crafted);
    expect(craftedMakers.length).toBeGreaterThan(0);
    const craftedHint = showReef3DFit(crafted);
    expect(craftedHint).not.toBeNull();
    expect(craftedHint!.slot).toBe(2);
    expect(craftedMakers.some((m) => m.slot === craftedHint!.slot && m.space === craftedHint!.space)).toBe(true);
    expect(craftedHint!.preview.clear.count).toBeGreaterThan(0);

    // Crafted state with NO immediate ten-maker: falls back to bot's choice.
    const emptyMt: Reef3DState = {
      ...mt,
      board: Array<number>(BOARD_CELLS).fill(0),
      appearance: Array<number>(BOARD_CELLS).fill(-1),
      fish: [],
      pieces: [
        { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" },
        { shape: POLYP_INDEX, value: 2, color: 2, source: "dealt" },
        { shape: POLYP_INDEX, value: 3, color: 3, source: "dealt" },
      ],
    };
    expect(bruteForceMakeTenMakers(emptyMt)).toHaveLength(0);
    const fallbackHint = showReef3DFit(emptyMt);
    expect(fallbackHint).not.toBeNull();
    expect({ slot: fallbackHint!.slot, row: fallbackHint!.row, col: fallbackHint!.col, space: fallbackHint!.space }).toEqual(
      planReef3DTray(emptyMt).moves[0],
    );

    expect(tenMakerStates).toBeGreaterThanOrEqual(8);
    expect(nonTenMakerStates).toBeGreaterThan(0);
  });

  it("returns null (never a wrong move) when no tray coral fits anywhere or the round is ended", () => {
    const cleared = playReef3DBotRound(createReef3D("w1-1", 101, false)).state;
    expect(cleared.status).toBe("cleared");
    expect(showReef3DFit(cleared)).toBeNull();

    const stopped = reduceReef3D(createReef3D("endless", 101, false), { type: "finish" });
    expect(stopped.status).toBe("stopped");
    expect(stopped.pieces.some((p) => p !== null)).toBe(true);
    expect(showReef3DFit(stopped)).toBeNull();

    const base = createReef3D("w3-8", 101, false);
    const board = Array<number>(BOARD_CELLS).fill(0);
    const appearance = Array<number>(BOARD_CELLS).fill(-1);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if ((r + c) % 2 === 0) {
          board[r * BOARD_SIZE + c] = 1;
          appearance[r * BOARD_SIZE + c] = 1;
        }
      }
    }
    const noFit: Reef3DState = {
      ...base,
      board,
      appearance,
      fish: [],
      pieces: [{ shape: 13, value: 1, color: 1, source: "dealt" }, null, null],
    };
    expect(legalReef3DMoves(noFit)).toHaveLength(0);
    expect(showReef3DFit(noFit)).toBeNull();

    const mt = createReef3D("learn-1", 101, false);
    const mtBoard = Array<number>(BOARD_CELLS).fill(0);
    const mtApp = Array<number>(BOARD_CELLS).fill(-1);
    for (let i = 0; i < BOARD_SIZE; i++) {
      mtBoard[i * BOARD_SIZE + i] = MAKE_TEN_SUM - 1;
      mtApp[i * BOARD_SIZE + i] = 1;
    }
    const mtNoFit: Reef3DState = {
      ...mt,
      board: mtBoard,
      appearance: mtApp,
      fish: [],
      pieces: [{ shape: POLYP_INDEX, value: 5, color: 1, source: "dealt" }, null, null],
    };
    expect(legalReef3DMoves(mtNoFit)).toHaveLength(0);
    expect(showReef3DFit(mtNoFit)).toBeNull();
  });
});
