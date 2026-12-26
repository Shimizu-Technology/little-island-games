/**
 * RB1.08 (#582) tests: deterministic planning bot and "Show a fit" hint chooser.
 *
 * Covers:
 * - Zero screen/store/renderer/choose/2D imports, zero clock/Math.random usage, unwired guard, REEF_3D empty.
 * - Exported named scoring weights and fixed lexicographic tie-breaking (`slot` asc, `8r + c` asc).
 * - Exact equivalence between the fast exact search and the direct engine-driven reference search.
 * - Determinism and hidden-seed blindness across Worlds 1–6, Free Play, and Make Ten.
 * - "Show a fit" equals the planning bot's exact first move across many reached states,
 *   returns a ten-maker in Make Ten whenever one exists (verified by an independent brute-force scan),
 *   and returns `null` when no tray coral fits or the round is not playing.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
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
import { BOARD_CELLS, BOARD_SIZE, POLYP_INDEX } from "../src/arcade/games/reef-builder/play/corals";
import {
  createReef3D,
  legalReef3DMoves,
  previewMakeTenHover,
  previewReef3DPlacement,
  reduceReef3D,
} from "../src/arcade/games/reef-builder/play/engine3d";
import { showReef3DFit } from "../src/arcade/games/reef-builder/play/hint";
import { MAKE_TEN_SUM } from "../src/arcade/games/reef-builder/play/levels3d";
import {
  canPlaceCoralAt,
  validReef3DState,
  type Reef3DLevelId,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "../src/arcade/games/reef-builder/play/state";

const ROOT = path.resolve(__dirname, "..");
const PLAY_DIR = path.join(ROOT, "src/arcade/games/reef-builder/play");

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkTsFiles(full));
    else if (/\.[jt]sx?$/.test(entry)) out.push(full);
  }
  return out;
}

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

describe("RB1.08 isolation, purity, unwired guard and REEF_3D empty", () => {
  it("keeps bot.ts and hint.ts free of screen, store, renderer, choose, 2D, clock and Math.random references", () => {
    const forbidden = [
      /from\s+["'][^"']*\/engine["']/,
      /from\s+["'][^"']*\/View["']/,
      /from\s+["'][^"']*\/geometry["']/,
      /from\s+["'][^"']*\/illustrated["']/,
      /from\s+["'][^"']*choose["']/,
      /from\s+["'][^"']*ArcadeScreen["']/,
      /from\s+["'][^"']*progress["']/,
      /from\s+["'][^"']*plays["']/,
      /from\s+["'][^"']*registry["']/,
      /from\s+["'][^"']*\/state\//,
      /from\s+["'][^"']*kit3d/,
      /from\s+["'][^"']*canoe-cargo/,
      /from\s+["'](?:react|react-native|three|expo-)/,
      /\bMath\.random\b/,
      /\bDate\.now\b/,
      /\bnew\s+Date\b/,
      /\bperformance\.now\b/,
      /\bsetTimeout\b/,
      /\bsetInterval\b/,
    ];

    for (const name of ["bot.ts", "hint.ts"]) {
      const src = readFileSync(path.join(PLAY_DIR, name), "utf8");
      for (const pattern of forbidden) {
        expect(src, `${name} matched ${pattern}`).not.toMatch(pattern);
      }
    }

    // No app file outside play/ (and not entry.tsx) imports bot.ts or hint.ts yet.
    const appFiles = walkTsFiles(path.join(ROOT, "src")).filter(
      (f) => !f.startsWith(PLAY_DIR + path.sep),
    );
    for (const file of appFiles) {
      const src = readFileSync(file, "utf8");
      expect(src, path.relative(ROOT, file)).not.toMatch(/reef-builder\/play\/(?:bot|hint)\b/);
    }
    const entrySrc = readFileSync(path.join(PLAY_DIR, "entry.tsx"), "utf8");
    expect(entrySrc).not.toMatch(/from\s+["'][^"']*\/(?:bot|hint)["']/);

    // REEF_3D stays empty.
    const chooseSrc = readFileSync(path.join(PLAY_DIR, "choose.ts"), "utf8");
    expect(chooseSrc).toMatch(/REEF_3D[^=]*=\s*new Set(?:<[^>]+>)?\(\s*(?:\[\s*\])?\s*\)/);
  });
});

describe("RB1.08 exported weights, board metrics and deterministic tie-breaking", () => {
  it("exports all named scoring weights with sensible signs and documented tie-break order", () => {
    expect(BOT_TIE_BREAK_ORDER).toBe("slot-asc,space-asc,length-asc");
    expect(BOT_WEIGHT_WIN).toBeGreaterThan(0);
    expect(BOT_WEIGHT_MAKE_TEN_FIRST_CLEAR).toBeGreaterThan(BOT_WEIGHT_WIN);
    expect(BOT_WEIGHT_STUCK_PER_PIECE).toBeLessThan(0);
    expect(BOT_WEIGHT_LINES_CLEARED).toBeGreaterThan(0);
    expect(BOT_WEIGHT_MAKE_TEN_LINES_CLEARED).toBeGreaterThan(0);
    expect(BOT_WEIGHT_FISH_FREED).toBeGreaterThan(0);
    expect(BOT_WEIGHT_OPEN_SPACES).toBeGreaterThan(0);
    expect(BOT_WEIGHT_HOLES).toBeLessThan(0);
    expect(BOT_WEIGHT_BIG_CORAL_ROOM).toBeGreaterThan(0);
    expect(BOT_BIG_ROOM_BLOCK_WEIGHT).toBeGreaterThan(0);
    expect(BOT_BIG_ROOM_LONG_WEIGHT).toBeGreaterThan(0);
    expect(BOT_BIG_ROOM_TALL_WEIGHT).toBeGreaterThan(0);
    expect(BOT_BIG_ROOM_BRAIN_WEIGHT).toBeGreaterThan(0);
    expect(BOT_WEIGHT_MAKE_TEN_LINE_MODERATE).toBeGreaterThan(BOT_WEIGHT_MAKE_TEN_LINE_EIGHT);
    expect(BOT_WEIGHT_MAKE_TEN_LINE_NINE).toBeLessThan(0);
  });

  it("measures open spaces, enclosed single-cell holes, and room for big corals accurately", () => {
    const empty = Array<number>(BOARD_CELLS).fill(0);
    const emptyMetrics = reef3DBoardMetrics(empty);
    expect(emptyMetrics.openSpaces).toBe(64);
    expect(emptyMetrics.holes).toBe(0);
    // Empty 8x8 board: Block 2x2 = 49, Long 1x4 = 40, Trio-up 3x1 = 48, Brain 2x3 = 42
    expect(emptyMetrics.bigCoralRoom).toBe(
      49 * BOT_BIG_ROOM_BLOCK_WEIGHT +
        40 * BOT_BIG_ROOM_LONG_WEIGHT +
        48 * BOT_BIG_ROOM_TALL_WEIGHT +
        42 * BOT_BIG_ROOM_BRAIN_WEIGHT,
    );

    // Surround cell (1, 1) on all 4 orthogonal sides: (0,1), (2,1), (1,0), (1,2) -> 1 enclosed hole
    const holed = [...empty];
    for (const idx of [1, 8, 10, 17]) holed[idx] = 1;
    const holedMetrics = reef3DBoardMetrics(holed);
    expect(holedMetrics.openSpaces).toBe(60);
    expect(holedMetrics.holes).toBe(2); // (0, 0) is also walled on top/left by border and bottom/right by coral!
    expect(holedMetrics.bigCoralRoom).toBeLessThan(emptyMetrics.bigCoralRoom);

    const openScore = scoreReef3DEndState(empty, 0, 0, { won: false, remainingUnplaced: 0 });
    const holedScore = scoreReef3DEndState(holed, 0, 0, { won: false, remainingUnplaced: 0 });
    expect(openScore).toBeGreaterThan(holedScore);
  });

  it("breaks equal-score ties strictly by smaller tray slot, then smaller space (8r + c)", () => {
    // Symmetric corner placements on an empty Free Play board with two identical Polyps in slots 1 and 2:
    // Four corners (0,0)=0, (0,7)=7, (7,0)=56, (7,7)=63 have identical openSpaces, holes, and bigCoralRoom.
    const base = createReef3D("endless", 101, false);
    const polyp: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
    const onePolyp: Reef3DState = { ...base, pieces: [null, polyp, null] };
    expect(validReef3DState(onePolyp)).toBe(true);

    const plan1 = planReef3DTray(onePolyp);
    expect(plan1.moves).toHaveLength(1);
    // Among symmetric corners (0, 7, 56, 63), space 0 (row 0, col 0) wins tie-break!
    expect(plan1.moves[0]).toEqual({ slot: 1, row: 0, col: 0, space: 0 });

    // With two identical Polyps in slots 1 and 2, slot 1 is placed first at space 0.
    const twoPolyps: Reef3DState = { ...base, pieces: [null, polyp, polyp] };
    expect(validReef3DState(twoPolyps)).toBe(true);
    const plan2 = planReef3DTray(twoPolyps);
    expect(plan2.moves).toHaveLength(2);
    expect(plan2.moves[0].slot).toBe(1);
    expect(plan2.moves[1].slot).toBe(2);
    expect(plan2.moves[0].space).toBeLessThan(plan2.moves[1].space);

    // Direct sequence comparator check.
    const a: Reef3DBotMove[] = [{ slot: 0, row: 0, col: 5, space: 5 }];
    const b: Reef3DBotMove[] = [{ slot: 1, row: 0, col: 0, space: 0 }];
    const c: Reef3DBotMove[] = [{ slot: 0, row: 1, col: 0, space: 8 }];
    expect(compareReef3DMoveSequences(a, b)).toBeLessThan(0);
    expect(compareReef3DMoveSequences(a, c)).toBeLessThan(0);
    expect(compareReef3DMoveSequences(a, a)).toBe(0);
  });
});

describe("RB1.08 exactness: fast search matches direct engine-driven reference bit-for-bit", () => {
  it("matches planReef3DTrayDirect on Worlds (including rocks, clears, fish arrival, stuck trays), Free Play, and Make Ten", () => {
    const cases: { readonly label: string; readonly state: Reef3DState }[] = [];

    // 1. Mid-tray (2 pieces left) on W1-1 opening
    const w1 = createReef3D("w1-1", 101, false);
    const w1After1 = reduceReef3D(w1, { type: "place", slot: 0, row: 7, col: 3 });
    cases.push({ label: "w1-1 mid-tray (2 pieces)", state: w1After1 });

    // 2. Crowded rocky W6-8 board with 3 pieces (including potential line clear and fish)
    let w6 = createReef3D("w6-8", 1015568748, false);
    for (let i = 0; i < 4; i++) {
      const p = planReef3DTray(w6);
      for (const m of p.moves) {
        if (w6.status !== "playing") break;
        w6 = reduceReef3D(w6, { type: "place", slot: m.slot, row: m.row, col: m.col });
      }
    }
    if (w6.status === "playing") {
      cases.push({ label: "w6-8 mid-round (3 pieces, rocks + fish)", state: w6 });
      const w6m1 = planReef3DTray(w6).moves[0];
      if (w6m1) {
        const w6After1 = reduceReef3D(w6, { type: "place", slot: w6m1.slot, row: w6m1.row, col: w6m1.col });
        if (w6After1.status === "playing") {
          cases.push({ label: "w6-8 mid-tray (2 pieces)", state: w6After1 });
        }
      }
    }

    // 3. Free Play state with 0 fish on board (exercises fish arrival on step 0!)
    const fp = createReef3D("endless", 777, false);
    const fp2: Reef3DState = { ...fp, pieces: [fp.pieces[0], fp.pieces[1], null] };
    cases.push({ label: "endless 0-fish arrival (2 pieces)", state: fp2 });

    // 4. Crowded board with 3 pieces where clears are required in a specific order to place all 3!
    const w3 = createReef3D("w3-8", 42, false);
    const board = Array<number>(BOARD_CELLS).fill(1);
    // Open (0,7) to clear row 0, (1,7) to clear row 1, and checkerboard open in rows 2..7 so no other line is full
    const openCells = new Set<number>([7, 15]);
    for (let r = 2; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if ((r + c) % 2 === 0) openCells.add(r * BOARD_SIZE + c);
      }
    }
    for (const idx of openCells) board[idx] = 0;
    const appearance = board.map((v, i) => (v > 0 ? (i % 4) : -1));
    const orderedState: Reef3DState = {
      ...w3,
      board,
      appearance,
      fish: [0],
      pieces: [
        { shape: 13, value: 1, color: 1, source: "dealt" }, // Brain 2x3 (only fits AFTER rows 0 and 1 clear!)
        { shape: 0, value: 1, color: 2, source: "dealt" }, // Polyp
        { shape: 0, value: 1, color: 3, source: "dealt" }, // Polyp
      ],
    };
    expect(validReef3DState(orderedState)).toBe(true);
    cases.push({ label: "order-dependent 2-clear into Brain 2x3", state: orderedState });

    // 5. Make Ten state with immediate ten-maker (2 pieces left)
    const mt = createReef3D("learn-3", 101, false);
    const mt2: Reef3DState = {
      ...mt,
      pieces: [
        { shape: POLYP_INDEX, value: 3, color: 1, source: "dealt" },
        { shape: POLYP_INDEX, value: 6, color: 2, source: "dealt" },
        null,
      ],
    };
    expect(validReef3DState(mt2)).toBe(true);
    cases.push({ label: "Make Ten immediate ten-maker in slot 1 (2 pieces)", state: mt2 });

    // 6. Make Ten state with NO immediate ten-maker, where 2 pieces combine to make 10!
    const mtCombo: Reef3DState = {
      ...mt,
      pieces: [
        { shape: POLYP_INDEX, value: 2, color: 1, source: "dealt" },
        { shape: POLYP_INDEX, value: 4, color: 2, source: "dealt" },
        null,
      ],
    };
    expect(validReef3DState(mtCombo)).toBe(true);
    cases.push({ label: "Make Ten 2-step ten combo (4 + 2 + 4 = 10)", state: mtCombo });

    for (const { label, state } of cases) {
      const fast = planReef3DTray(state, realReef3DEngine);
      const direct = planReef3DTrayDirect(state, realReef3DEngine);
      expect(fast.score, `${label}: score mismatch`).toBe(direct.score);
      expect(fast.moves, `${label}: moves mismatch`).toEqual(direct.moves);
    }
  });
});

describe("RB1.08 planning bot plays real pure engines across Worlds 1–6, Free Play and Make Ten", () => {
  it("is deterministic and blind to hidden seed changes", () => {
    const startA = createReef3D("w3-4", 12345, false);
    const startB = createReef3D("w3-4", 12345, false);
    const runA = playReef3DBotRound(startA);
    const runB = playReef3DBotRound(startB);
    expect(runA.ok, runA.problems.join("; ")).toBe(true);
    expect(runA.moves).toEqual(runB.moves);
    expect(runA.state).toEqual(runB.state);

    // Changing only the hidden `seed` field never changes the tray plan or hint.
    const twin: Reef3DState = { ...startA, seed: (startA.seed ^ 0x5bd1e995) >>> 0 };
    expect(planReef3DTray(twin)).toEqual(planReef3DTray(startA));
    expect(showReef3DFit(twin)).toEqual(showReef3DFit(startA));
  });

  it("clears Worlds 1–6 levels (including rocky worlds and dare levels), Free Play, and Make Ten", () => {
    const seed = candidateReef3DSeeds(1).next().value as number;
    const levels: readonly Reef3DLevelId[] = [
      "w1-1",
      "w1-4",
      "w2-8",
      "w3-8",
      "w4-1",
      "w5-4",
      "w6-8",
      "learn-1",
      "learn-8",
    ];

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

    // Free Play: clears past pool growth (25 lines) with zero tides and valid states throughout.
    const endlessRun = playReef3DBotRound(createReef3D("endless", seed, false), {
      until: (s) => s.lines >= 25,
    });
    expect(endlessRun.ok, endlessRun.problems.join("; ")).toBe(true);
    expect(endlessRun.state.lines).toBeGreaterThanOrEqual(25);
    expect(endlessRun.state.tides).toBe(0);
  });

  it("in Make Ten, never picks a past-ten refusal even when only one valid spot exists", () => {
    // Board with rows 0..7 filled with 5s except (0, 0) where row 0 sum = 5, col 0 sum = 5 -> placing 5 clears!
    // And slot 0 holds 8 (past ten everywhere except empty row/col), slot 1 holds 5.
    const base = createReef3D("learn-2", 99, false);
    const board = Array<number>(BOARD_CELLS).fill(0);
    const appearance = Array<number>(BOARD_CELLS).fill(-1);
    for (let i = 0; i < BOARD_SIZE; i++) {
      // Put a 6 on every row and col via diagonal (i, i) except (0, 0) has 0 and (0, 1) has 5
      if (i > 0) {
        board[i * BOARD_SIZE + i] = 6;
        appearance[i * BOARD_SIZE + i] = 1;
      }
    }
    board[1] = 5; // row 0 sum = 5, col 1 sum = 5 + 6 = 11? Wait: avoid col 1 > 10 -> put 5 at (0, 0) and leave (0,1) open!
    board[1] = 0;
    board[0] = 5; // (0,0) = 5: row 0 sum = 5, col 0 sum = 5. Every other row/col i>=1 has sum 6.
    appearance[0] = 1;
    // Tray: [8, 5, null]. Placing 8 anywhere in rows 1..7 or cols 1..7 or row 0 or col 0 exceeds 10!
    // Only 5 at (0, c) or (r, 0)? Wait: col c>=1 has sum 6, so 5+6=11 past ten!
    // Let's set diagonal (i,i) = 4 for i>=1 so row/col i>=1 has sum 4; then 8 is past-ten EVERYWHERE (4+8=12, 5+8=13),
    // while 5 fits at (0, 1) (row 0: 5+5=10 clears! col 1: 4+5=9 legal!).
    for (let i = 1; i < BOARD_SIZE; i++) board[i * BOARD_SIZE + i] = 4;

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
    // Confirm 8 has zero legal moves (every open space is past-ten)
    expect(legalReef3DMoves(state, 0)).toHaveLength(0);
    expect(previewMakeTenHover(state, state.pieces[0]!, 0, 1)?.kind).toBe("past-ten");

    const plan = planReef3DTray(state);
    expect(plan.moves.length).toBeGreaterThanOrEqual(1);
    expect(plan.moves[0].slot).toBe(1); // Must pick 5, never past-ten 8!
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
      const maxSteps = levelId === "endless" ? 12 : 18;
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

    expect(statesChecked).toBeGreaterThan(40);
  });

  it("in Make Ten, returns a ten-maker whenever a ten-maker exists (checked against independent brute-force scan)", () => {
    let tenMakerStates = 0;
    let nonTenMakerStates = 0;

    // 1. Check many reached states across Make Ten levels and seeds.
    for (const levelId of ["learn-1", "learn-4", "learn-8"] as const) {
      for (const seed of [101, 202, 303]) {
        let state = createReef3D(levelId, seed, false);
        let guard = 0;
        while (state.status === "playing" && guard < 30) {
          guard++;
          const tenMakers = bruteForceMakeTenMakers(state);
          const hint = showReef3DFit(state);
          const plan = planReef3DTray(state);

          expect(hint).not.toBeNull();
          expect({ slot: hint!.slot, row: hint!.row, col: hint!.col, space: hint!.space }).toEqual(plan.moves[0]);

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
    }

    // 2. Crafted adversarial state: ten-maker sits in slot 2 while slots 0 and 1 are smaller slot indices.
    const mt = createReef3D("learn-5", 55, false);
    const crafted: Reef3DState = {
      ...mt,
      pieces: [
        { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" },
        { shape: POLYP_INDEX, value: 2, color: 2, source: "dealt" },
        { shape: POLYP_INDEX, value: 6, color: 3, source: "dealt" }, // pairs with starting 4 at space 56!
      ],
    };
    const craftedMakers = bruteForceMakeTenMakers(crafted);
    expect(craftedMakers.length).toBeGreaterThan(0);
    const craftedHint = showReef3DFit(crafted);
    expect(craftedHint).not.toBeNull();
    expect(craftedHint!.slot).toBe(2);
    expect(craftedMakers.some((m) => m.slot === craftedHint!.slot && m.space === craftedHint!.space)).toBe(true);
    expect(craftedHint!.preview.clear.count).toBeGreaterThan(0);

    // 3. Crafted state with NO immediate ten-maker (empty board, tray [1, 2, 3]): falls back to bot's choice.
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

    expect(tenMakerStates).toBeGreaterThan(15);
    expect(nonTenMakerStates).toBeGreaterThan(0);
  });

  it("returns null (never a wrong move) when no tray coral fits anywhere or the round is ended", () => {
    // Non-playing states: cleared (even when unused tray corals still fit) and Free Play stopped
    const cleared = playReef3DBotRound(createReef3D("w1-1", 101, false)).state;
    expect(cleared.status).toBe("cleared");
    expect(showReef3DFit(cleared)).toBeNull();

    const stopped = reduceReef3D(createReef3D("endless", 101, false), { type: "finish" });
    expect(stopped.status).toBe("stopped");
    expect(stopped.pieces.some((p) => p !== null)).toBe(true);
    expect(showReef3DFit(stopped)).toBeNull();

    // Synthetic playing state whose remaining tray coral (Brain 2x3) fits nowhere on a checkerboard reef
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

    // Make Ten board where every row/col sums to 9 and tray only has a 5 (past ten everywhere)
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
