import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allLevelIds, levelNumber, nextRandom, worldOf, type WorldId } from "../src/arcade/types";
import {
  createReef,
  legalReefMoves,
  placementCells,
  reefLevel,
  reefLevels,
  reefTransition,
  SHAPES,
  validReef,
} from "../src/arcade/games/reef-builder/engine";
import {
  BOARD_CELLS,
  BOARD_SIZE,
  CORAL_COLORS,
  CORAL_COUNT,
  CORALS,
  coralById,
  coralByIndex,
  coralPool,
  findCoralByCells,
  MAX_CORAL_CELLS,
  MAX_CORAL_COLS,
  MAX_CORAL_ROWS,
  POLYP_INDEX,
  ROCK_VALUE,
  TRAY_SIZE,
  W1_OPENING_CORALS,
} from "../src/arcade/games/reef-builder/play/corals";
import {
  endlessPoolAtLines,
  HELPER_HEARTS,
  MAKE_TEN_SUM,
  REEF_3D_FREE_PLAY,
  reef3DLevel,
  reef3DLevelIds,
  reef3DLevels,
  WORLD_HEARTS,
} from "../src/arcade/games/reef-builder/play/levels3d";
import { applyReefClear, clearReefLines } from "../src/arcade/games/reef-builder/play/clear";
import {
  canPlaceCoralAt,
  effectiveReef3DPool,
  hasLegalReef3DMove,
  REEF_3D_SCORE_CAP,
  REEF_3D_STATE_VERSION,
  rulesForReef3DLevel,
  validReef3DState,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "../src/arcade/games/reef-builder/play/state";
import { fromSavedReef, type SavedV2ReefSession } from "../src/arcade/games/reef-builder/play/fromSavedReef";

const ROOT = path.resolve(__dirname, "..");
const PLAY_DIR = path.join(ROOT, "src/arcade/games/reef-builder/play");
const FOUNDATION_FILES = ["corals.ts", "levels3d.ts", "clear.ts", "state.ts", "fromSavedReef.ts"] as const;

/** Literal spec table for every level's line target (Worlds 1–6 and Make Ten). */
const SPEC_LINE_TARGETS: Readonly<Record<WorldId, readonly number[]>> = {
  w1: [3, 3, 3, 4, 4, 4, 5, 5],
  w2: [5, 5, 5, 6, 6, 6, 7, 7],
  w3: [7, 7, 7, 8, 8, 8, 9, 9],
  w4: [9, 9, 9, 10, 10, 10, 11, 11],
  w5: [11, 11, 11, 12, 12, 12, 13, 13],
  w6: [13, 13, 13, 14, 14, 14, 15, 15],
  learn: [2, 2, 3, 3, 4, 4, 5, 5],
};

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

function emptyBoard(rocks: readonly number[] = []): { board: number[]; appearance: number[] } {
  const board = Array<number>(BOARD_CELLS).fill(0);
  const appearance = Array<number>(BOARD_CELLS).fill(-1);
  for (const r of rocks) {
    board[r] = ROCK_VALUE;
    appearance[r] = (r + ROCK_VALUE) % 4;
  }
  return { board, appearance };
}

function makeValidState(overrides: Partial<Reef3DState> = {}): Reef3DState {
  const levelId = overrides.level ?? "w1-1";
  const rules =
    overrides.rules ??
    (levelId === "endless" ? rulesForReef3DLevel("endless") : rulesForReef3DLevel(reef3DLevel(levelId)!));
  const { board, appearance } = emptyBoard(rules.rocks);
  const hasTargetSum = rules.targetSum !== undefined;
  const helper = overrides.helper ?? false;
  const helped = overrides.helped ?? helper;
  const defaultPieces: (Reef3DTrayPiece | null)[] = hasTargetSum
    ? [{ shape: 0, value: 6, color: 1, source: "dealt" }, { shape: 0, value: 4, color: 2, source: "dealt" }, null]
    : [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 1, value: 1, color: 2, source: "dealt" },
        { shape: 5, value: 1, color: 3, source: "dealt" },
      ];
  return {
    version: REEF_3D_STATE_VERSION,
    level: levelId,
    rules,
    board,
    appearance,
    fish: [],
    pieces: defaultPieces,
    seed: 42,
    helper,
    helped,
    hearts: rules.hearts === 0 ? 0 : helper ? rules.helperHearts : rules.hearts,
    tides: 0,
    streak: 0,
    emptyDrops: 0,
    moves: 0,
    lines: 0,
    rescued: 0,
    score: 0,
    pastTen: 0,
    status: "playing",
    lastClear: [],
    lastFishCells: [],
    lastPoints: 0,
    ...overrides,
  };
}

describe("RB1.02 import isolation and untouched wiring", () => {
  it("has zero screen, store, renderer, choose or 2D-game imports", () => {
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
      /from\s+["'](?:react|react-native|three|expo-)/,
    ];
    for (const file of FOUNDATION_FILES) {
      const src = readFileSync(path.join(PLAY_DIR, file), "utf8");
      for (const pattern of forbidden) {
        expect(src, `${file} matched forbidden import ${pattern}`).not.toMatch(pattern);
      }
    }
  });

  it("is reached from outside play/ only by RB1.03's wiring and RB1.10's boundary table", () => {
    const srcFiles = walkTsFiles(path.join(ROOT, "src")).filter(
      (f) => !f.startsWith(PLAY_DIR + path.sep),
    );
    const playImport = /^.*reef-builder\/play\/(?:corals|levels3d|clear|state|fromSavedReef)\b.*$/gm;
    // RB1.03 (issue #577): the Store checks each device record with `validReef3DState`, and `ArcadeBoardProps` carries
    // the 3D state's type. RB1.10 (issue #584): `boundaries.ts` reads `reef3DLevel` gated by `REEF_3D`.
    // Nothing else outside play/ reaches the foundation, and the screen never does.
    const allowed: Record<string, string[]> = {
      "src/arcade/boundaries.ts": ['import { reef3DLevel } from "./games/reef-builder/play/levels3d";'],
      "src/state/Store.tsx": ['import { validReef3DState } from "../arcade/games/reef-builder/play/state";'],
      "src/arcade/plays.tsx": ['import type { Reef3DState } from "./games/reef-builder/play/state";'],
    };
    const seen: Record<string, string[]> = {};
    for (const file of srcFiles) {
      const lines = readFileSync(file, "utf8").match(playImport);
      if (lines) seen[path.relative(ROOT, file)] = lines;
    }
    expect(seen).toEqual(allowed);
  });
});

describe("RB1.02 canonical 14-coral set (corals.ts)", () => {
  it("exports all 14 non-rotating corals ordered by pool growth 1..14 with exact bounds", () => {
    expect(BOARD_SIZE).toBe(8);
    expect(BOARD_CELLS).toBe(64);
    expect(TRAY_SIZE).toBe(3);
    expect(CORAL_COUNT).toBe(14);
    expect(CORALS).toHaveLength(14);
    expect(CORAL_COLORS).toEqual(["#F47B7B", "#FFBE47", "#41C4A5", "#A87CE0"]);
    expect(POLYP_INDEX).toBe(0);
    expect(W1_OPENING_CORALS).toEqual([3, 6, 5]);

    const seenIds = new Set<string>();
    const seenKeys = new Set<string>();
    for (let i = 0; i < CORALS.length; i++) {
      const coral = CORALS[i];
      expect(coral.index).toBe(i);
      expect(seenIds.has(coral.id)).toBe(false);
      seenIds.add(coral.id);

      const key = JSON.stringify(coral.cells);
      expect(seenKeys.has(key)).toBe(false);
      seenKeys.add(key);

      expect(coral.size).toBe(coral.cells.length);
      expect(coral.size).toBeGreaterThanOrEqual(1);
      expect(coral.size).toBeLessThanOrEqual(MAX_CORAL_CELLS);
      expect(coral.rows).toBeLessThanOrEqual(MAX_CORAL_ROWS);
      expect(coral.cols).toBeLessThanOrEqual(MAX_CORAL_COLS);

      // Normalized to top-left [0, 0] bounding box
      expect(Math.min(...coral.cells.map(([r]) => r))).toBe(0);
      expect(Math.min(...coral.cells.map(([, c]) => c))).toBe(0);
      expect(Math.max(...coral.cells.map(([r]) => r)) + 1).toBe(coral.rows);
      expect(Math.max(...coral.cells.map(([, c]) => c)) + 1).toBe(coral.cols);

      expect(coralById(coral.id)).toBe(coral);
      expect(coralByIndex(i)).toBe(coral);
      expect(findCoralByCells(coral.cells)).toBe(coral);
    }

    expect(Math.max(...CORALS.map((c) => c.size))).toBe(6);
    expect(Math.max(...CORALS.map((c) => c.rows))).toBe(3);
    expect(Math.max(...CORALS.map((c) => c.cols))).toBe(4);
  });

  it("preserves all 11 v2 SHAPES verbatim and adds the 3 new nook turns at indices 8..10", () => {
    for (let legacyIdx = 0; legacyIdx < SHAPES.length; legacyIdx++) {
      const matched = findCoralByCells(SHAPES[legacyIdx]);
      expect(matched, `v2 shape ${legacyIdx}`).toBeDefined();
      expect(matched!.legacyIndex).toBe(legacyIdx);
      expect(matched!.cells).toEqual(SHAPES[legacyIdx]);
    }

    // New nook turns sit at indices 8, 9, 10
    expect(CORALS[8]).toMatchObject({ id: "nook-br", name: "Nook ┘", cells: [[0, 1], [1, 0], [1, 1]], legacyIndex: null });
    expect(CORALS[9]).toMatchObject({ id: "nook-tl", name: "Nook ┌", cells: [[0, 0], [0, 1], [1, 0]], legacyIndex: null });
    expect(CORALS[10]).toMatchObject({ id: "nook-tr", name: "Nook ┐", cells: [[0, 0], [0, 1], [1, 1]], legacyIndex: null });

    // Fan, Boot, Brain shift to indices 11, 12, 13
    expect(CORALS[11]).toMatchObject({ id: "fan", legacyIndex: 8, size: 4 });
    expect(CORALS[12]).toMatchObject({ id: "boot", legacyIndex: 9, size: 4 });
    expect(CORALS[13]).toMatchObject({ id: "brain", legacyIndex: 10, size: 6 });

    // Pool cell sums match spec
    const sumCells = (n: number) => coralPool(n).reduce((acc, c) => acc + c.size, 0);
    expect(sumCells(7)).toBe(18);
    expect(sumCells(8)).toBe(22);
    expect(sumCells(11)).toBe(31);
    expect(sumCells(12)).toBe(35);
    expect(sumCells(13)).toBe(39);
    expect(sumCells(14)).toBe(45);
  });

  it("rejects out-of-range lookups and malformed cell arrays", () => {
    expect(coralByIndex(-1)).toBeUndefined();
    expect(coralByIndex(14)).toBeUndefined();
    expect(coralByIndex(1.5)).toBeUndefined();
    expect(coralById("unknown")).toBeUndefined();
    expect(coralPool(0)).toEqual([]);
    expect(coralPool(15)).toEqual([]);
    expect(findCoralByCells([])).toBeUndefined();
    expect(findCoralByCells([[0, 0], [0, 0]])).toBeUndefined();
    expect(findCoralByCells([[0, 1], [0, 0]])).toBeUndefined();
    expect(findCoralByCells("bad")).toBeUndefined();
  });
});

describe("RB1.02 56-level 3D table and Free Play config (levels3d.ts)", () => {
  it("exports all 56 levels matching the literal spec target table, pools, frozen per-level rocks, hearts and goals", () => {
    expect(reef3DLevels).toHaveLength(56);
    expect(reef3DLevelIds).toEqual(allLevelIds);

    for (let i = 0; i < reef3DLevels.length; i++) {
      const level = reef3DLevels[i];
      const v2 = reefLevels[i];
      const id = allLevelIds[i];
      const world = worldOf(id);
      const index = levelNumber(id);

      expect(level.id).toBe(id);
      expect(level.world).toBe(world);
      expect(level.index).toBe(index);
      expect(level.name).toBe(v2.name);
      expect(level.target).toBe(SPEC_LINE_TARGETS[world][index - 1]);
      expect(Object.isFrozen(level.rocks)).toBe(true);
      expect(reef3DLevel(id)).toBe(level);

      if (world === "learn") {
        expect(level.pool).toBe(1);
        expect(level.rocks).toEqual([]);
        expect(level.hearts).toBe(0);
        expect(level.helperHearts).toBe(0);
        expect(level.targetSum).toBe(MAKE_TEN_SUM);
        expect(level.goals[0]).toBe(`Make ${level.target} lines of 10`);
        expect(level.goals.join(" ").toLowerCase()).not.toContain("heart");
      } else {
        expect(level.hearts).toBe(WORLD_HEARTS);
        expect(level.helperHearts).toBe(HELPER_HEARTS);
        expect(level.targetSum).toBeUndefined();
        expect(level.goals).toEqual([`Clear ${level.target} lines`, "Need one tide at most", "Need no tide"]);

        if (world === "w1") {
          expect(level.pool).toBe(index <= 4 ? 7 : 8);
          expect(level.rocks).toEqual([]);
        } else if (world === "w2") {
          expect(level.pool).toBe(index <= 4 ? 11 : 12);
          expect(level.rocks).toEqual([]);
        } else if (world === "w3") {
          expect(level.pool).toBe(index <= 4 ? 13 : 14);
          expect(level.rocks).toEqual([]);
        } else if (world === "w4") {
          expect(level.pool).toBe(14);
          expect(level.rocks).toEqual([18, 45]);
        } else if (world === "w5") {
          expect(level.pool).toBe(14);
          expect(level.rocks).toEqual([10, 26, 37, 53]);
        } else if (world === "w6") {
          expect(level.pool).toBe(14);
          expect(level.rocks).toEqual([9, 22, 33, 46, 49, 62]);
        }
      }
    }

    // Distinct frozen rock arrays per level (never shared mutable references)
    expect(reef3DLevel("w4-1")!.rocks).not.toBe(reef3DLevel("w4-2")!.rocks);
    expect(reef3DLevel("w5-1")!.rocks).not.toBe(reef3DLevel("w5-4")!.rocks);
    expect(reef3DLevel("w6-1")!.rocks).not.toBe(reef3DLevel("w6-8")!.rocks);

    expect(reef3DLevel("w7-1")).toBeUndefined();
    expect(reef3DLevel("endless")).toBeUndefined();
  });

  it("exports Free Play configuration and monotonic pool growth from 7 to 14 over 70 lines", () => {
    expect(Object.isFrozen(REEF_3D_FREE_PLAY)).toBe(true);
    expect(Object.isFrozen(REEF_3D_FREE_PLAY.rocks)).toBe(true);
    expect(REEF_3D_FREE_PLAY).toEqual({
      id: "endless",
      initialPool: 7,
      maxPool: 14,
      poolStepLines: 10,
      rocks: [],
      hearts: 3,
      helperHearts: 5,
      sceneryStepLines: 15,
    });

    expect(endlessPoolAtLines(0)).toBe(7);
    expect(endlessPoolAtLines(9)).toBe(7);
    expect(endlessPoolAtLines(10)).toBe(8);
    expect(endlessPoolAtLines(19)).toBe(8);
    expect(endlessPoolAtLines(20)).toBe(9);
    expect(endlessPoolAtLines(60)).toBe(13);
    expect(endlessPoolAtLines(69)).toBe(13);
    expect(endlessPoolAtLines(70)).toBe(14);
    expect(endlessPoolAtLines(200)).toBe(14);
  });
});

describe("RB1.02 canonical rock-line clear rule (clear.ts)", () => {
  it("clears simultaneous crossing row and column once, deduplicates duplicate fish and preserves origins", () => {
    const { board, appearance } = emptyBoard();
    for (let i = 0; i < 8; i++) {
      board[3 * 8 + i] = 1; // row 3
      appearance[3 * 8 + i] = 1;
      board[i * 8 + 4] = 1; // col 4
      appearance[i * 8 + 4] = 2;
    }
    const fish = [24, 28, 4, 0]; // 28 is the crossing cell (row 3, col 4); 0 is outside
    board[0] = 1;
    appearance[0] = 3;

    const beforeBoard = [...board];
    const beforeApp = [...appearance];
    const beforeFish = [...fish];

    const settled = applyReefClear(board, appearance, fish, { rocks: [] });
    expect(board).toEqual(beforeBoard);
    expect(appearance).toEqual(beforeApp);
    expect(fish).toEqual(beforeFish);

    expect(settled.clear.rows).toEqual([3]);
    expect(settled.clear.cols).toEqual([4]);
    expect(settled.clear.count).toBe(2);
    expect(settled.clear.cells).toHaveLength(15); // 8 + 8 - 1 crossing cell
    expect(settled.clear.cells.filter((c) => c === 28)).toHaveLength(1);
    expect(settled.clear.freedFish).toEqual([24, 28, 4]);
    expect(settled.fish).toEqual([0]);
    expect(settled.cleanReef).toBe(false);
    for (const idx of settled.clear.cells) {
      expect(settled.board[idx]).toBe(0);
      expect(settled.appearance[idx]).toBe(-1);
    }
    expect(settled.board[0]).toBe(1);

    // Duplicate fish passed to clearReefLines are reported once each with origin preserved
    const dupFishRes = clearReefLines(board, { rocks: [], fish: [28, 28, 24, 28, 4, 24, 0, 0] });
    expect(dupFishRes.freedFish).toEqual([28, 24, 4]);
  });

  it("clears rocky rows and multi-rock columns around rocks while keeping every rock intact", () => {
    // W5 rocks: [10, 26, 37, 53]. Row 1 has rock 10; col 2 has TWO rocks (10 and 26).
    const rocks = reef3DLevel("w5-4")!.rocks;
    const { board, appearance } = emptyBoard(rocks);

    // Fill every non-rock cell in row 1 (indices 8..15 except 10) and col 2 (2, 18, 34, 42, 50, 58)
    for (let c = 0; c < 8; c++) {
      const idx = 8 + c;
      if (!rocks.includes(idx)) {
        board[idx] = 1;
        appearance[idx] = 1;
      }
    }
    for (let r = 0; r < 8; r++) {
      const idx = r * 8 + 2;
      if (!rocks.includes(idx)) {
        board[idx] = 1;
        appearance[idx] = 2;
      }
    }
    const fish = [12, 34];

    const settled = applyReefClear(board, appearance, fish, { rocks });
    expect(settled.clear.rows).toEqual([1]);
    expect(settled.clear.cols).toEqual([2]);
    expect(settled.clear.count).toBe(2);
    // 7 coral cells in row 1 + 6 coral cells in col 2 (intersection at rock 10 is excluded from both) = 13
    expect(settled.clear.cells).toHaveLength(13);
    for (const r of rocks) {
      expect(settled.clear.cells).not.toContain(r);
      expect(settled.board[r]).toBe(ROCK_VALUE);
      expect(settled.appearance[r]).toBe((r + ROCK_VALUE) % 4);
    }
    expect(settled.clear.freedFish).toEqual([12, 34]);
    expect(settled.fish).toEqual([]);
    // All non-rock coral cleared, only rocks remain -> Clean Reef!
    expect(settled.cleanReef).toBe(true);
  });

  it("clears W6 three-rock column (rocks 9, 33, 49 in col 1) and does not clear incomplete or all-rock lines", () => {
    const rocks = reef3DLevel("w6-8")!.rocks;
    const { board } = emptyBoard(rocks);
    const col1Coral = [1, 17, 25, 41, 57];
    for (const idx of col1Coral) board[idx] = 1;

    const res = clearReefLines(board, { rocks });
    expect(res.cols).toEqual([1]);
    expect(res.rows).toEqual([]);
    expect(res.count).toBe(1);
    expect(res.cells).toEqual(col1Coral);

    // Missing one coral cell -> no clear
    board[57] = 0;
    expect(clearReefLines(board, { rocks }).count).toBe(0);

    // Synthetic all-rock row never phantom-clears
    const allRockRow = [0, 1, 2, 3, 4, 5, 6, 7];
    const b2 = emptyBoard(allRockRow).board;
    expect(clearReefLines(b2, { rocks: allRockRow }).count).toBe(0);
  });

  it("handles Make Ten targetSum clears (2+ numbers summing to 10) with no Clean Reef bonus", () => {
    const { board, appearance } = emptyBoard();
    board[56] = 4;
    appearance[56] = 1;
    board[57] = 6;
    appearance[57] = 2;
    board[0] = 6; // col 0: 6 + 4 = 10 too!
    appearance[0] = 3;

    const settled = applyReefClear(board, appearance, [56], { rocks: [], targetSum: MAKE_TEN_SUM });
    expect(settled.clear.rows).toEqual([7]);
    expect(settled.clear.cols).toEqual([0]);
    expect(settled.clear.count).toBe(2);
    expect(settled.clear.cells).toEqual([0, 56, 57]); // only occupied cells, crossing cell 56 once
    expect(settled.clear.freedFish).toEqual([56]);
    expect(settled.board.every((v) => v === 0)).toBe(true);
    // Make Ten never triggers Clean Reef even when clearing empties the board
    expect(settled.cleanReef).toBe(false);

    // Sum 9 or 11 does not clear
    const b9 = emptyBoard().board;
    b9[0] = 4;
    b9[1] = 5;
    expect(clearReefLines(b9, { rocks: [], targetSum: MAKE_TEN_SUM }).count).toBe(0);

    const b11 = emptyBoard().board;
    b11[0] = 5;
    b11[1] = 6;
    expect(clearReefLines(b11, { rocks: [], targetSum: MAKE_TEN_SUM }).count).toBe(0);
  });
});

describe("RB1.02 3D round state and validReef3DState (state.ts)", () => {
  it("accepts valid states across worlds, Free Play, Make Ten, Helper switches and terminal statuses", () => {
    expect(validReef3DState(makeValidState())).toBe(true);
    expect(validReef3DState(makeValidState({ level: "w6-8", helper: true, helped: true, hearts: 4, tides: 1 }))).toBe(true);
    expect(validReef3DState(makeValidState({ level: "learn-4", pastTen: 3, helped: false }))).toBe(true);
    expect(validReef3DState(makeValidState({ level: "endless", lines: 70, status: "stopped" }))).toBe(true);
    expect(
      validReef3DState(
        makeValidState({
          level: "w1-1",
          lines: 3,
          status: "cleared",
          pieces: [null, null, null],
        }),
      ),
    ).toBe(true);

    // Helper switched on mid-round after 2 tides: 5 - 2 = 3 hearts remaining
    expect(
      validReef3DState(
        makeValidState({
          level: "w3-2",
          helper: true,
          helped: true,
          tides: 2,
          hearts: 3,
          status: "playing",
        }),
      ),
    ).toBe(true);

    // Out of hearts on last heart with Helper off (2 tides)
    expect(validReef3DState(makeValidState({ level: "w2-1", hearts: 0, tides: 2, status: "over" }))).toBe(true);
    // Out of hearts on last heart with Helper on (4 tides)
    expect(
      validReef3DState(
        makeValidState({
          level: "w2-1",
          helper: true,
          helped: true,
          hearts: 0,
          tides: 4,
          status: "over",
        }),
      ),
    ).toBe(true);
    // Helper on with only 3 tides cannot be out of hearts yet
    expect(
      validReef3DState(
        makeValidState({
          level: "w2-1",
          helper: true,
          helped: true,
          hearts: 0,
          tides: 3,
          status: "over",
        }),
      ),
    ).toBe(false);
    // Out of hearts after turning Helper off with 3 tides already used
    expect(
      validReef3DState(makeValidState({ level: "w2-1", helper: false, helped: true, hearts: 0, tides: 3, status: "over" })),
    ).toBe(true);
  });

  it("validates against embedded v1 rules so future level, Free Play and Make Ten retunes never invalidate saved records", () => {
    // Retuned world level
    const retunedWorld = makeValidState({
      level: "w1-1",
      rules: { pool: 10, target: 7, rocks: [18], hearts: 4, helperHearts: 6 },
      hearts: 4,
      pieces: [{ shape: 9, value: 1, color: 1, source: "dealt" }, null, null], // shape 9 < embedded pool 10
    });
    expect(validReef3DState(retunedWorld)).toBe(true);

    // Retuned Free Play growth rules (pool: 5, maxPool: 12, poolStepLines: 6 instead of 7/14/10)
    const retunedEndlessRules = {
      pool: 5,
      maxPool: 12,
      poolStepLines: 6,
      target: null,
      rocks: [],
      hearts: 4,
      helperHearts: 6,
    };
    // At 6 lines: embedded active pool is min(12, 5 + 1) = 6 -> shape 5 valid, shape 6 invalid
    expect(effectiveReef3DPool("endless", retunedEndlessRules, 6)).toBe(6);
    expect(
      validReef3DState(
        makeValidState({
          level: "endless",
          rules: retunedEndlessRules,
          hearts: 4,
          lines: 6,
          pieces: [{ shape: 5, value: 1, color: 1, source: "dealt" }, null, null],
        }),
      ),
    ).toBe(true);
    expect(
      validReef3DState(
        makeValidState({
          level: "endless",
          rules: retunedEndlessRules,
          hearts: 4,
          lines: 6,
          pieces: [{ shape: 6, value: 1, color: 1, source: "dealt" }, null, null],
        }),
      ),
    ).toBe(false);
    // At 60 lines: capped by embedded maxPool = 12 (not 14) -> shape 11 valid, shape 12 invalid
    expect(effectiveReef3DPool("endless", retunedEndlessRules, 60)).toBe(12);
    expect(
      validReef3DState(
        makeValidState({
          level: "endless",
          rules: retunedEndlessRules,
          hearts: 4,
          lines: 60,
          pieces: [{ shape: 11, value: 1, color: 1, source: "dealt" }, null, null],
        }),
      ),
    ).toBe(true);
    expect(
      validReef3DState(
        makeValidState({
          level: "endless",
          rules: retunedEndlessRules,
          hearts: 4,
          lines: 60,
          pieces: [{ shape: 12, value: 1, color: 1, source: "dealt" }, null, null],
        }),
      ),
    ).toBe(false);

    // Retuned Make Ten record with non-default target and hearts validates by range while keeping
    // Make Ten's pinned invariants (pool: 1, targetSum: 10, rocks: [], Polyp-only tray).
    const retunedLearn = makeValidState({
      level: "learn-1",
      rules: { pool: 1, target: 6, rocks: [], hearts: 2, helperHearts: 4, targetSum: MAKE_TEN_SUM },
      hearts: 2,
      pieces: [{ shape: 0, value: 5, color: 1, source: "dealt" }, null, null],
    });
    retunedLearn.board[0] = 4;
    retunedLearn.appearance[0] = 1;
    expect(validReef3DState(retunedLearn)).toBe(true);
  });

  it("rejects records that violate Make Ten and Free Play invariants", () => {
    // 1. Converted Brain coral (or any non-Polyp) in a Make Ten tray
    expect(
      validReef3DState(
        makeValidState({
          level: "learn-1",
          pieces: [{ shape: 13, value: 4, color: 1, source: "converted" }, null, null],
        }),
      ),
    ).toBe(false);
    expect(
      validReef3DState(
        makeValidState({
          level: "learn-1",
          pieces: [{ shape: 1, value: 4, color: 1, source: "converted" }, null, null],
        }),
      ),
    ).toBe(false);

    // 2. Make Ten pool of 14 (must be exactly 1)
    expect(
      validReef3DState(
        makeValidState({
          level: "learn-1",
          rules: { pool: 14, target: 2, rocks: [], hearts: 0, helperHearts: 0, targetSum: MAKE_TEN_SUM },
        }),
      ),
    ).toBe(false);

    // 3. Make Ten targetSum from 2 to 9 (single number could sit at sum and never clear)
    for (const badSum of [2, 8, 9]) {
      const s = makeValidState({ level: "learn-1" });
      expect(
        validReef3DState({
          ...s,
          rules: { ...s.rules, targetSum: badSum },
        }),
      ).toBe(false);
    }

    // 4. Make Ten targetSum of 72 with rocks
    const s72 = makeValidState({
      level: "learn-1",
      rules: { pool: 1, target: 2, rocks: [18, 45], hearts: 0, helperHearts: 0, targetSum: MAKE_TEN_SUM },
    });
    expect(
      validReef3DState({
        ...s72,
        rules: { ...s72.rules, targetSum: 72 },
      }),
    ).toBe(false);

    // 5. Free Play record with rocks (Free Play has no rocks)
    expect(
      validReef3DState(
        makeValidState({
          level: "endless",
          rules: {
            ...rulesForReef3DLevel("endless"),
            rocks: [18],
          },
        }),
      ),
    ).toBe(false);
  });

  it("enforces pool on dealt slots while accepting all 14 corals in converted slots", () => {
    // W1-1 pool is 7 (indices 0..6). Fan (11), Boot (12), Brain (13) are outside pool 7.
    const withConvertedBigCorals = makeValidState({
      level: "w1-1",
      pieces: [
        { shape: 11, value: 1, color: 1, source: "converted" }, // Fan
        { shape: 13, value: 1, color: 2, source: "converted" }, // Brain 2x3
        { shape: 6, value: 1, color: 3, source: "dealt" }, // Block (inside pool 7)
      ],
    });
    expect(validReef3DState(withConvertedBigCorals)).toBe(true);

    // Same Fan/Brain marked as 3D-dealt in W1-1 must fail
    const withDealtOutOfPool = makeValidState({
      level: "w1-1",
      pieces: [
        { shape: 11, value: 1, color: 1, source: "dealt" },
        { shape: 0, value: 1, color: 2, source: "dealt" },
        null,
      ],
    });
    expect(validReef3DState(withDealtOutOfPool)).toBe(false);

    // Free Play grows pool by 1 every 10 lines: shape 7 (Long) invalid at 0 lines, valid at 10 lines
    expect(effectiveReef3DPool("endless", rulesForReef3DLevel("endless"), 0)).toBe(7);
    expect(effectiveReef3DPool("endless", rulesForReef3DLevel("endless"), 10)).toBe(8);
    expect(
      validReef3DState(
        makeValidState({
          level: "endless",
          lines: 0,
          pieces: [{ shape: 7, value: 1, color: 1, source: "dealt" }, null, null],
        }),
      ),
    ).toBe(false);
    expect(
      validReef3DState(
        makeValidState({
          level: "endless",
          lines: 10,
          pieces: [{ shape: 7, value: 1, color: 1, source: "dealt" }, null, null],
        }),
      ),
    ).toBe(true);
  });

  it("requires zero complete lines on a settled board and rejects malformed or tampered states", () => {
    // Full normal row on settled board -> rejected
    const fullRow = makeValidState();
    for (let c = 0; c < 8; c++) {
      fullRow.board[c] = 1;
      fullRow.appearance[c] = 1;
    }
    expect(validReef3DState(fullRow)).toBe(false);

    // Full rocky row (W5 row 1 around rock 10) on settled board -> rejected
    const fullRocky = makeValidState({ level: "w5-4" });
    for (let c = 0; c < 8; c++) {
      const idx = 8 + c;
      if (idx !== 10) {
        fullRocky.board[idx] = 1;
        fullRocky.appearance[idx] = 1;
      }
    }
    expect(validReef3DState(fullRocky)).toBe(false);

    // Make Ten line summing to 10 or > 10 -> rejected
    const tenComplete = makeValidState({ level: "learn-1" });
    tenComplete.board[0] = 4;
    tenComplete.appearance[0] = 1;
    tenComplete.board[1] = 6;
    tenComplete.appearance[1] = 2;
    expect(validReef3DState(tenComplete)).toBe(false);

    const tenOver = makeValidState({ level: "learn-1" });
    tenOver.board[0] = 5;
    tenOver.appearance[0] = 1;
    tenOver.board[1] = 6;
    tenOver.appearance[1] = 2;
    expect(validReef3DState(tenOver)).toBe(false);

    // Playing state with no legal move (checkerboard + 2x2 block only) -> rejected
    const stuck = makeValidState({
      pieces: [{ shape: 6, value: 1, color: 1, source: "dealt" }, null, null],
    });
    for (let i = 0; i < 64; i++) {
      if ((Math.floor(i / 8) + (i % 8)) % 2 === 1) {
        stuck.board[i] = 1;
        stuck.appearance[i] = 1;
      }
    }
    expect(hasLegalReef3DMove(stuck.board, stuck.pieces, [])).toBe(false);
    expect(validReef3DState(stuck)).toBe(false);
    expect(canPlaceCoralAt(stuck.board, { shape: 6, value: 1 }, 0, 0, [])).toBe(false);

    // With rocks explicitly passed on a sum check, a rock's sentinel 9 is not summed as a number
    const rockySumBoard = emptyBoard([0]).board;
    expect(canPlaceCoralAt(rockySumBoard, { shape: 0, value: 5 }, 0, 1, [0], MAKE_TEN_SUM)).toBe(true);
    expect(canPlaceCoralAt(rockySumBoard, { shape: 0, value: 5 }, 0, 1, [], MAKE_TEN_SUM)).toBe(false);

    const base = makeValidState();
    const tampered: unknown[] = [
      null,
      {},
      { ...base, injected: true },
      { ...base, version: 2 },
      { ...base, level: "w7-1" },
      { ...base, seed: NaN },
      { ...base, helper: true, helped: false },
      { ...base, hearts: 5, tides: 0, helper: false },
      { ...base, tides: 3, hearts: 0, helper: false, helped: false, status: "over" },
      { ...base, pastTen: 1 },
      { ...base, streak: 0, emptyDrops: 1 },
      { ...base, score: REEF_3D_SCORE_CAP + 1 },
      { ...base, status: "cleared", lines: 2 },
      { ...base, status: "playing", lines: 3 },
      { ...base, status: "stopped" },
      { ...base, pieces: [null, null, null] },
      { ...base, fish: [0] }, // empty cell
      { ...base, lastClear: [1], lastFishCells: [2] }, // fish not in lastClear
      // World tray slot with value !== 1 (both dealt and converted)
      { ...base, pieces: [{ shape: 0, value: 2, color: 1, source: "dealt" }, null, null] },
      { ...base, pieces: [{ shape: 0, value: 2, color: 1, source: "converted" }, null, null] },
      // Dealt Make Ten slot that isn't a Polyp (rules.pool === 1)
      makeValidState({
        level: "learn-1",
        pieces: [{ shape: 1, value: 4, color: 1, source: "dealt" }, null, null],
      }),
      makeValidState({ level: "learn-1", streak: 1 }),
      makeValidState({ level: "learn-1", status: "over" }),
    ];
    for (const candidate of tampered) {
      expect(validReef3DState(candidate)).toBe(false);
    }
  });
});

describe("RB1.02 pure fromSavedReef conversion (fromSavedReef.ts)", () => {
  it("converts v2 sessions across every world, Make Ten and Free Play without mutating input", () => {
    const cases: { level: Parameters<typeof createReef>[0]; helper: boolean; dare?: number }[] = [
      { level: reefLevel("w1-3"), helper: false },
      { level: reefLevel("w1-4"), helper: true, dare: 4000 },
      { level: reefLevel("w2-5"), helper: false },
      { level: reefLevel("w3-2"), helper: false },
      { level: reefLevel("w4-6"), helper: false },
      { level: reefLevel("w5-4"), helper: false, dare: 4001 },
      { level: reefLevel("w6-7"), helper: true },
      { level: reefLevel("learn-3"), helper: false },
      { level: "endless", helper: false },
    ];

    for (const c of cases) {
      const v2State = createReef(c.level, 12345, c.helper);
      expect(validReef(v2State)).toBe(true);
      const session: SavedV2ReefSession = {
        version: 1,
        game: "reef-builder",
        round: `round-${c.level === "endless" ? "endless" : c.level.id}`,
        state: v2State,
        ...(c.dare !== undefined ? { dare: c.dare } : {}),
      };
      const snapshot = structuredClone(session);

      const converted = fromSavedReef(session);
      expect(session).toEqual(snapshot); // never mutates input
      expect(converted).not.toBeNull();
      expect(validReef3DState(converted!.state)).toBe(true);

      const expectedId = c.level === "endless" ? "endless" : c.level.id;
      expect(converted!.round).toBe(session.round);
      expect(converted!.level).toBe(expectedId);
      expect(converted!.dare).toBe(c.dare);
      expect(converted!.state.board).toEqual(v2State.board);
      expect(converted!.state.appearance).toEqual(v2State.appearance);
      expect(converted!.state.fish).toEqual(v2State.fish);
      expect(converted!.state.moves).toBe(v2State.moves);
      expect(converted!.state.lines).toBe(v2State.lines);
      expect(converted!.state.rescued).toBe(v2State.rescued);
      expect(converted!.state.score).toBe(v2State.score);
      expect(converted!.state.helper).toBe(c.helper);
      expect(converted!.state.helped).toBe(c.helper);
      expect(converted!.state.streak).toBe(0);
      expect(converted!.state.tides).toBe(0);
      expect(converted!.welcomeClear.count).toBe(0);
      expect(converted!.welcomePoints).toBe(0);

      if (expectedId.startsWith("learn-")) {
        expect(converted!.state.hearts).toBe(0);
        // Make Ten opening board value 4 at 56 and opening tray value 6 preserved
        expect(converted!.state.board[56]).toBe(4);
        expect(converted!.state.pieces[0]).toMatchObject({ shape: 0, value: 6, source: "converted" });
      } else {
        expect(converted!.state.hearts).toBe(c.helper ? HELPER_HEARTS : WORLD_HEARTS);
      }

      for (const slot of converted!.state.pieces) {
        if (slot) expect(slot.source).toBe("converted");
      }
    }
  });

  it("keeps the session's own rocks when the 3D table's rocks differ while keeping 3D target and pool", () => {
    const base = createReef(reefLevel("w4-1"), 55, false);
    const customRocks = [12, 30]; // differs from 3D table's w4-1 rocks [18, 45]
    const { board, appearance } = emptyBoard(customRocks);
    // Keep opening coral at 56..58 and pre-fill row 1 around custom rock 12
    for (const idx of [56, 57, 58, 8, 9, 10, 11, 13, 14, 15]) {
      board[idx] = 1;
      appearance[idx] = 1;
    }
    const session: SavedV2ReefSession = {
      version: 1,
      game: "reef-builder",
      round: "w4-custom-rocks",
      state: {
        ...base,
        level: { id: "w4-1", rocks: customRocks },
        board,
        appearance,
        fish: [13, 57],
        lines: 2,
        rescued: 1,
        score: 300,
      },
    };
    const before = structuredClone(session);

    const converted = fromSavedReef(session);
    expect(session).toEqual(before);
    expect(converted).not.toBeNull();
    // Rocks come from the saved session; target & pool come from 3D w4-1
    expect(converted!.state.rules.rocks).toEqual(customRocks);
    expect(converted!.state.rules.target).toBe(reef3DLevel("w4-1")!.target);
    expect(converted!.state.rules.pool).toBe(reef3DLevel("w4-1")!.pool);
    expect(converted!.welcomeClear).toEqual({
      rows: [1],
      cols: [],
      count: 1,
      cells: [8, 9, 10, 11, 13, 14, 15],
      freedFish: [13],
    });
    expect(converted!.state.board[12]).toBe(ROCK_VALUE);
    expect(converted!.state.board[30]).toBe(ROCK_VALUE);
    expect(converted!.state.board[18]).toBe(0);
    expect(converted!.state.board[45]).toBe(0);
    expect(validReef3DState(converted!.state)).toBe(true);
  });

  it("preserves Fan, Boot and Brain corals in a converted World 1 tray while keeping W1 pool for future 3D deals", () => {
    const base = createReef(reefLevel("w1-3"), 77, false);
    const v2State = {
      ...base,
      moves: 36,
      event: 36,
      helped: true,
      pieces: [
        { cells: SHAPES[8], value: 1, color: 1 }, // Fan
        { cells: SHAPES[9], value: 1, color: 2 }, // Boot
        { cells: SHAPES[10], value: 1, color: 3 }, // Brain 2x3
      ],
    };
    expect(validReef(v2State)).toBe(true);

    const converted = fromSavedReef({
      version: 1,
      game: "reef-builder",
      round: "w1-big-tray",
      state: v2State,
    });
    expect(converted).not.toBeNull();
    expect(converted!.state.rules.pool).toBe(7); // W1-3 3D pool for future 3D deals
    expect(converted!.state.helped).toBe(true); // latched helped preserved even with helper: false
    expect(converted!.state.hearts).toBe(WORLD_HEARTS);
    expect(converted!.state.pieces).toEqual([
      { shape: 11, value: 1, color: 1, source: "converted" },
      { shape: 12, value: 1, color: 2, source: "converted" },
      { shape: 13, value: 1, color: 3, source: "converted" },
    ]);
    expect(validReef3DState(converted!.state)).toBe(true);
  });

  it("runs one-shot welcome-back rocky-line settlement on w5-4 (counting toward dares and base points)", () => {
    const base = createReef(reefLevel("w5-4"), 99, false);
    const board = [...base.board];
    const appearance = [...base.appearance];
    // Pre-fill row 1 around rock 10: coral at 8, 9, 11, 12, 13, 14, 15 (legal in v2 because rock blocks line)
    for (const idx of [8, 9, 11, 12, 13, 14, 15]) {
      board[idx] = 1;
      appearance[idx] = 2;
    }
    const v2State = {
      ...base,
      board,
      appearance,
      fish: [12, 57],
      lines: 5,
      rescued: 3,
      score: 1000,
    };
    expect(validReef(v2State)).toBe(true);

    const session: SavedV2ReefSession = {
      version: 1,
      game: "reef-builder",
      round: "w5-4-rocky-welcome",
      state: v2State,
      dare: 4001, // Free 8 fish on w5-4
    };
    const before = structuredClone(session);

    const converted = fromSavedReef(session);
    expect(session).toEqual(before);
    expect(converted).not.toBeNull();
    expect(converted!.dare).toBe(4001);
    expect(converted!.welcomeClear).toEqual({
      rows: [1],
      cols: [],
      count: 1,
      cells: [8, 9, 11, 12, 13, 14, 15],
      freedFish: [12],
    });
    // Base points only: lines * 80 + fish * 50 = 130 (no cells, no streak)
    expect(converted!.welcomePoints).toBe(130);
    expect(converted!.state.lines).toBe(6);
    expect(converted!.state.rescued).toBe(4);
    expect(converted!.state.score).toBe(1130);
    expect(converted!.state.fish).toEqual([57]);
    expect(converted!.state.board[10]).toBe(ROCK_VALUE);
    for (const idx of [8, 9, 11, 12, 13, 14, 15]) {
      expect(converted!.state.board[idx]).toBe(0);
      expect(converted!.state.appearance[idx]).toBe(-1);
    }
    expect(converted!.state.status).toBe("playing");
    expect(converted!.state.lastClear).toEqual([8, 9, 11, 12, 13, 14, 15]);
    expect(converted!.state.lastFishCells).toEqual([12]);
    expect(converted!.state.lastPoints).toBe(130);
    expect(clearReefLines(converted!.state.board, { rocks: converted!.state.rules.rocks }).count).toBe(0);
    expect(validReef3DState(converted!.state)).toBe(true);
  });

  it("enters win-ready status when w5-4 welcome-back rocky clear reaches target lines", () => {
    const base = createReef(reefLevel("w5-4"), 101, false);
    const board = [...base.board];
    const appearance = [...base.appearance];
    // Pre-fill row 1 around rock 10 AND col 2 around rocks 10 & 26 -> 2 rocky lines clear at once!
    for (const idx of [8, 9, 11, 12, 13, 14, 15, 2, 18, 34, 42, 50, 58]) {
      board[idx] = 1;
      appearance[idx] = 1;
    }
    const v2State = {
      ...base,
      board,
      appearance,
      fish: [12, 34, 57],
      lines: 11, // W5-4 target is 12 -> +2 lines reaches 13 >= 12!
      rescued: 6,
      score: 2400,
    };
    expect(validReef(v2State)).toBe(true);

    const converted = fromSavedReef({
      version: 1,
      game: "reef-builder",
      round: "w5-4-win-ready",
      state: v2State,
      dare: 4001,
    });
    expect(converted).not.toBeNull();
    expect(converted!.welcomeClear.count).toBe(2);
    expect(converted!.welcomeClear.freedFish).toEqual([12, 34]);
    expect(converted!.welcomePoints).toBe(2 * 80 + 2 * 50); // 260 (base formula, no multi-line/streak bonus)
    expect(converted!.state.lines).toBe(13);
    expect(converted!.state.rescued).toBe(8); // satisfies Free 8 fish dare!
    expect(converted!.state.score).toBe(2660);
    expect(converted!.state.status).toBe("cleared");
    expect(converted!.state.board[10]).toBe(ROCK_VALUE);
    expect(converted!.state.board[26]).toBe(ROCK_VALUE);
    expect(validReef3DState(converted!.state)).toBe(true);
  });

  it("converts real v2 reducer play across all 56 levels and Free Play (3 seeds each, random moves, Helper switches, Make Ten past-ten tries, and final states)", () => {
    const targets: (Parameters<typeof createReef>[0])[] = [...reefLevels, "endless"];
    const SEEDS_PER_LEVEL = 3;
    let rng = 20261226;
    let totalConverted = 0;
    let finalStatesChecked = 0;
    let helperSwitches = 0;
    let makeTenPastTenCount = 0;

    const assertConvert = (
      state: ReturnType<typeof createReef>,
      label: string,
      roundTag: string,
    ) => {
      expect(validReef(state)).toBe(true);
      const session: SavedV2ReefSession = {
        version: 1,
        game: "reef-builder",
        round: roundTag,
        state,
      };
      const before = structuredClone(session);
      const converted = fromSavedReef(session);
      expect(session).toEqual(before);
      if (state.status !== "playing") {
        expect(converted, `${label} ${roundTag} non-playing`).toBeNull();
        return;
      }
      expect(converted, `${label} ${roundTag}`).not.toBeNull();
      expect(validReef3DState(converted!.state), `${label} ${roundTag}`).toBe(true);
      expect(
        clearReefLines(converted!.state.board, {
          rocks: converted!.state.rules.rocks,
          targetSum: converted!.state.rules.targetSum,
        }).count,
      ).toBe(0);
      if (state.helped || state.helper) {
        expect(converted!.state.helped).toBe(true);
      }
      totalConverted++;
    };

    for (let idx = 0; idx < targets.length; idx++) {
      const target = targets[idx];
      const label = target === "endless" ? "endless" : target.id;
      const isLearn = target !== "endless" && !!target.targetSum;

      for (let sIdx = 0; sIdx < SEEDS_PER_LEVEL; sIdx++) {
        let n: number;
        [rng, n] = nextRandom(rng);
        let state = createReef(
          target,
          (idx * SEEDS_PER_LEVEL + sIdx + 1) * 7919 + Math.floor(n * 1000),
          (idx + sIdx) % 5 === 0,
        );
        let triedPastTen = false;

        for (let step = 0; step < 6 && state.status === "playing"; step++) {
          // Periodically toggle Helper mid-round through the real v2 reducer
          if (step === 2 && (idx + sIdx) % 3 === 0) {
            state = reefTransition(state, { type: "helper", value: !state.helper });
            helperSwitches++;
          }

          // In Make Ten, deliberately attempt a past-ten drop once when an open spot causes sum > 10
          if (isLearn && !triedPastTen) {
            let pastTenSpot: { slot: number; row: number; col: number } | null = null;
            outer: for (let slot = 0; slot < state.pieces.length; slot++) {
              const piece = state.pieces[slot];
              if (!piece) continue;
              for (let r = 0; r < BOARD_SIZE; r++) {
                for (let c = 0; c < BOARD_SIZE; c++) {
                  if (state.board[r * BOARD_SIZE + c] !== 0) continue;
                  if (!placementCells(state, piece, r, c)) {
                    pastTenSpot = { slot, row: r, col: c };
                    break outer;
                  }
                }
              }
            }
            if (pastTenSpot) {
              state = reefTransition(state, { type: "place", ...pastTenSpot });
              triedPastTen = true;
              makeTenPastTenCount++;
              expect(state.helped).toBe(true);
            }
          }

          assertConvert(state, label, `prop-${label}-s${sIdx}-${step}`);

          const moves = legalReefMoves(state);
          if (moves.length === 0) break;
          [rng, n] = nextRandom(rng);
          const chosen = moves[Math.floor(n * moves.length)];
          state = reefTransition(state, { type: "place", ...chosen });
        }

        // Also convert and verify each run's final state after the last transition
        assertConvert(state, label, `prop-${label}-s${sIdx}-final`);
        finalStatesChecked++;
      }
    }

    expect(finalStatesChecked).toBe(targets.length * SEEDS_PER_LEVEL);
    expect(totalConverted).toBeGreaterThan(900);
    expect(helperSwitches).toBeGreaterThan(30);
    expect(makeTenPastTenCount).toBeGreaterThan(0);
  });

  it("rejects malformed, unknown-level, non-playing or corrupt v2 sessions cleanly", () => {
    const valid = createReef(reefLevel("w1-1"), 42, false);
    const baseSession: SavedV2ReefSession = {
      version: 1,
      game: "reef-builder",
      round: "r1",
      state: valid,
    };

    expect(fromSavedReef({ ...baseSession, round: "" })).toBeNull();
    expect(fromSavedReef({ ...baseSession, state: { ...valid, status: "cleared" } })).toBeNull();
    expect(fromSavedReef({ ...baseSession, state: { ...valid, level: { id: "w9-1" } } })).toBeNull();
    expect(
      fromSavedReef({
        ...baseSession,
        dare: 4000,
        state: createReef("endless", 42, false),
      }),
    ).toBeNull();
    expect(
      fromSavedReef({
        ...baseSession,
        state: {
          ...valid,
          pieces: [{ cells: [[0, 0], [0, 2]], value: 1, color: 1 }, null, null],
        },
      }),
    ).toBeNull();

    // Corrupt cell value inside a rocky row that would otherwise clear must still be rejected
    const w5 = createReef(reefLevel("w5-4"), 42, false);
    const badBoard = [...w5.board];
    const badApp = [...w5.appearance];
    for (const idx of [8, 9, 11, 12, 13, 14, 15]) {
      badBoard[idx] = idx === 8 ? 5 : 1; // 5 is illegal in w5!
      badApp[idx] = 1;
    }
    expect(
      fromSavedReef({
        version: 1,
        game: "reef-builder",
        round: "bad-w5",
        state: { ...w5, board: badBoard, appearance: badApp },
      }),
    ).toBeNull();
  });
});
