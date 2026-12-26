import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nextRandom, type WorldId } from "../src/arcade/types";
import {
  BOARD_CELLS,
  BOARD_SIZE,
  CORAL_COUNT,
  CORALS,
  ROCK_VALUE,
  TRAY_SIZE,
  W1_OPENING_CORALS,
} from "../src/arcade/games/reef-builder/play/corals";
import {
  HELPER_HEARTS,
  REEF_3D_FREE_PLAY,
  reef3DLevel,
  reef3DLevels,
  WORLD_HEARTS,
} from "../src/arcade/games/reef-builder/play/levels3d";
import {
  effectiveReef3DPool,
  REEF_3D_MAX_STREAK,
  REEF_3D_SCORE_CAP,
  validReef3DState,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "../src/arcade/games/reef-builder/play/state";
import {
  createReef3D,
  hintReef3DMove,
  legalReef3DMoves,
  nextFishWithArrival,
  nextReef3DStreak,
  OPENING_CORAL_CELLS,
  OPENING_FISH_CELL,
  previewReef3DPlacement,
  reduceReef3D,
  reef3DEngine,
  reef3DResult,
  scoreReef3DDrop,
  snapDropAxis,
  snapDropSpot,
  stepReef3D,
  streakDisplayCount,
  washFullestRows,
  type Reef3DInput,
} from "../src/arcade/games/reef-builder/play/engine3d";

const ROOT = path.resolve(__dirname, "..");
const PLAY_DIR = path.join(ROOT, "src/arcade/games/reef-builder/play");
const ENGINE_FILE = path.join(PLAY_DIR, "engine3d.ts");
const DEALER_FILE = path.join(PLAY_DIR, "dealer.ts");
const ARCADE_LEVELS = reef3DLevels.filter((level) => level.world !== "learn");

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

function makeCustomBoardState(
  levelId: "w1-1" | "w4-1" | "w5-4" | "w6-8" | "endless",
  coralCells: readonly number[],
  pieces: (Reef3DTrayPiece | null)[],
  overrides: Partial<Reef3DState> = {},
): Reef3DState {
  const base = createReef3D(levelId, 77, false);
  const board = Array<number>(BOARD_CELLS).fill(0);
  const appearance = Array<number>(BOARD_CELLS).fill(-1);
  for (const rockIdx of base.rules.rocks) {
    board[rockIdx] = ROCK_VALUE;
    appearance[rockIdx] = (rockIdx + ROCK_VALUE) % 4;
  }
  for (const idx of coralCells) {
    board[idx] = 1;
    appearance[idx] = 1;
  }
  const state: Reef3DState = {
    ...base,
    board,
    appearance,
    fish: [],
    pieces,
    ...overrides,
  };
  return state;
}

describe("RB1.04 import isolation, purity and unwired guard", () => {
  it("has zero screen, store, renderer, choose or 2D-game imports and zero clock/Math.random usage", () => {
    const engineSrc = readFileSync(ENGINE_FILE, "utf8");
    const dealerSrc = readFileSync(DEALER_FILE, "utf8");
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
      /\bMath\.random\b/,
      /\bDate\.now\b/,
      /\bnew\s+Date\b/,
      /\bperformance\.now\b/,
      /\bsetTimeout\b/,
      /\bsetInterval\b/,
    ];
    for (const [label, src] of [
      ["engine3d.ts", engineSrc],
      ["dealer.ts", dealerSrc],
    ] as const) {
      for (const pattern of forbidden) {
        expect(src, `${label} matched forbidden pattern ${pattern}`).not.toMatch(pattern);
      }
    }

    // Calls RB1.02's canonical clear module directly rather than duplicating clear logic,
    // and draws all randomness via `nextRandom`.
    expect(engineSrc).toMatch(/import\s*\{[^}]*\bapplyReefClear\b[^}]*\}\s*from\s*["']\.\/clear["']/);
    expect(dealerSrc).toMatch(/import\s*\{[^}]*\bclearReefLines\b[^}]*\}\s*from\s*["']\.\/clear["']/);
    expect(dealerSrc).toMatch(/import\s*\{[^}]*\bnextRandom\b[^}]*\}\s*from\s*["']\.\.\/\.\.\/\.\.\/types["']/);
  });

  it("is not imported by any app file outside play/ yet", () => {
    const srcFiles = walkTsFiles(path.join(ROOT, "src")).filter(
      (f) => !f.startsWith(PLAY_DIR + path.sep),
    );
    const engineImport = /reef-builder\/play\/(?:engine3d|dealer)\b/;
    for (const file of srcFiles) {
      const src = readFileSync(file, "utf8");
      expect(src, path.relative(ROOT, file)).not.toMatch(engineImport);
    }
  });
});

describe("RB1.04 board creation, opening tray, colour by slot and steady pools", () => {
  it("initializes every World 1–6 level with exact rocks, opening coral 56–58, fish at 57, steady pools and W1 fixed tray", () => {
    const expectedPools: Readonly<Record<Exclude<WorldId, "learn">, readonly [number, number]>> = {
      w1: [7, 8],
      w2: [11, 12],
      w3: [13, 14],
      w4: [14, 14],
      w5: [14, 14],
      w6: [14, 14],
    };

    for (const level of ARCADE_LEVELS) {
      const state = createReef3D(level, 1001, false);
      expect(validReef3DState(state), level.id).toBe(true);
      expect(state.level).toBe(level.id);
      expect(state.hearts).toBe(WORLD_HEARTS);
      expect(state.helper).toBe(false);
      expect(state.helped).toBe(false);
      expect(state.streak).toBe(0);
      expect(state.emptyDrops).toBe(0);
      expect(state.score).toBe(0);
      expect(state.lines).toBe(0);
      expect(state.rescued).toBe(0);
      expect(state.status).toBe("playing");

      const expectedPool =
        level.index <= 4
          ? expectedPools[level.world as Exclude<WorldId, "learn">][0]
          : expectedPools[level.world as Exclude<WorldId, "learn">][1];
      expect(state.rules.pool).toBe(expectedPool);

      // Opening coral at row 7 cols 0..2 (spaces 56..58) and fish at 57
      for (const idx of OPENING_CORAL_CELLS) {
        expect(state.board[idx]).toBe(1);
        expect(state.appearance[idx]).toBeGreaterThanOrEqual(0);
        expect(state.appearance[idx]).toBeLessThanOrEqual(3);
      }
      expect(state.fish).toEqual([OPENING_FISH_CELL]);

      // Exact rock cells
      for (const rockIdx of level.rocks) {
        expect(state.board[rockIdx]).toBe(ROCK_VALUE);
      }
      const nonEmpty = state.board.filter((v) => v > 0).length;
      expect(nonEmpty).toBe(level.rocks.length + OPENING_CORAL_CELLS.length);

      // Tray slot colours: 1, 2, 3
      expect(state.pieces.map((p) => p?.color)).toEqual([1, 2, 3]);
      expect(state.pieces.every((p) => p !== null && p.source === "dealt" && p.value === 1)).toBe(true);

      // World 1 fixed opening tray: Trio across (3), Block 2x2 (6), Nook └ (5)
      if (level.world === "w1") {
        expect(state.pieces.map((p) => p?.shape)).toEqual([...W1_OPENING_CORALS]);
      } else {
        for (const p of state.pieces) {
          expect(p!.shape).toBeGreaterThanOrEqual(0);
          expect(p!.shape).toBeLessThan(expectedPool);
        }
      }

      // Helper on starts with 5 hearts and latched helped
      const helperState = createReef3D(level.id, 1001, true);
      expect(validReef3DState(helperState)).toBe(true);
      expect(helperState.hearts).toBe(HELPER_HEARTS);
      expect(helperState.helper).toBe(true);
      expect(helperState.helped).toBe(true);
    }
  });

  it("keeps per-level pools steady across tray refills and colours placed cells by tray slot", () => {
    let state = createReef3D("w1-1", 42, false);
    // Place all 3 opening tray corals in open rows and verify colours match slot 0->1, 1->2, 2->3
    const drops: readonly [number, number, number][] = [
      [0, 0, 0], // Trio across at row 0 cols 0..2 -> colour 1
      [1, 0, 4], // Block 2x2 at rows 0..1 cols 4..5 -> colour 2
      [2, 2, 0], // Nook └ at (2,0),(3,0),(3,1) -> colour 3
    ];
    for (const [slot, row, col] of drops) {
      const piece = state.pieces[slot]!;
      state = reduceReef3D(state, { type: "place", slot, row, col });
      expect(validReef3DState(state)).toBe(true);
      for (const [dr, dc] of CORALS[piece.shape].cells) {
        const idx = (row + dr) * BOARD_SIZE + (col + dc);
        expect(state.appearance[idx]).toBe(slot + 1);
      }
    }
    // After 3 drops, tray refilled with steady w1-1 pool (7, indices 0..6) and colours 1, 2, 3
    expect(state.pieces.every((p) => p !== null)).toBe(true);
    expect(state.pieces.map((p) => p!.color)).toEqual([1, 2, 3]);
    for (const p of state.pieces) {
      expect(p!.shape).toBeGreaterThanOrEqual(0);
      expect(p!.shape).toBeLessThan(7);
    }
  });

  it("initializes Free Play empty with no rocks, pool 7 and 3/5 hearts, and rejects Make Ten in RB1.04", () => {
    const fp = createReef3D("endless", 999, false);
    expect(validReef3DState(fp)).toBe(true);
    expect(fp.level).toBe("endless");
    expect(fp.board.every((cell) => cell === 0)).toBe(true);
    expect(fp.appearance.every((app) => app === -1)).toBe(true);
    expect(fp.rules.rocks).toEqual([]);
    expect(fp.fish).toEqual([]);
    expect(fp.rules.pool).toBe(REEF_3D_FREE_PLAY.initialPool);
    expect(fp.rules.maxPool).toBe(REEF_3D_FREE_PLAY.maxPool);
    expect(fp.rules.poolStepLines).toBe(REEF_3D_FREE_PLAY.poolStepLines);
    expect(fp.hearts).toBe(WORLD_HEARTS);
    for (const p of fp.pieces) {
      expect(p).not.toBeNull();
      expect(p!.shape).toBeLessThan(7);
    }

    const fpHelper = createReef3D("endless", 999, true);
    expect(validReef3DState(fpHelper)).toBe(true);
    expect(fpHelper.hearts).toBe(HELPER_HEARTS);

    expect(() => createReef3D("learn-1", 1, false)).toThrow(/RB1\.06/);
  });
});

describe("RB1.04 placement, Math.round edge forgiveness and overlap rejection", () => {
  it("snaps interior coordinates with Math.round and lands up to and including 0.5 space off every edge, rejecting past 0.5", () => {
    // Interior Math.round behaviour
    expect(snapDropAxis(0.49, 7)).toBe(0);
    expect(snapDropAxis(0.5, 7)).toBe(1);
    expect(snapDropAxis(2.49, 7)).toBe(2);
    expect(snapDropAxis(2.5, 7)).toBe(3);
    expect(Object.is(snapDropAxis(-0.5, 7), 0)).toBe(true); // +0, never -0

    // Test across representative shapes spanning every bounding-box size:
    // Polyp (1x1), Long across (1x4), Trio up (3x1), Nook ┘ (2x2 with empty [0,0]), Brain (2x3)
    for (const shapeIdx of [0, 7, 4, 8, 13]) {
      const coral = CORALS[shapeIdx];
      const maxRow = BOARD_SIZE - coral.rows;
      const maxCol = BOARD_SIZE - coral.cols;
      const piece: Reef3DTrayPiece = { shape: shapeIdx, value: 1, color: 1, source: "dealt" };
      const state = makeCustomBoardState("endless", [], [piece, null, null], { lines: 70 });
      expect(validReef3DState(state)).toBe(true);

      // Up to and including 0.5 space off all 4 edges + all 4 corners -> lands cleanly
      const validEdgeDrops: readonly [number, number, number, number][] = [
        [-0.5, 2, 0, 2], // top edge exact -0.5
        [2, -0.5, 2, 0], // left edge exact -0.5
        [maxRow + 0.5, 2, maxRow, 2], // bottom edge exact +0.5
        [2, maxCol + 0.5, 2, maxCol], // right edge exact +0.5
        [-0.5, -0.5, 0, 0], // top-left corner
        [-0.5, maxCol + 0.5, 0, maxCol], // top-right corner
        [maxRow + 0.5, -0.5, maxRow, 0], // bottom-left corner
        [maxRow + 0.5, maxCol + 0.5, maxRow, maxCol], // bottom-right corner
      ];
      for (const [fRow, fCol, expRow, expCol] of validEdgeDrops) {
        const preview = previewReef3DPlacement(state, piece, fRow, fCol);
        expect(preview, `shape ${coral.id} at (${fRow}, ${fCol})`).not.toBeNull();
        expect(preview!.row).toBe(expRow);
        expect(preview!.col).toBe(expCol);

        const next = reduceReef3D(state, { type: "place", slot: 0, row: fRow, col: fCol });
        expect(next.moves).toBe(1);
        for (const [dr, dc] of coral.cells) {
          expect(next.board[(expRow + dr) * BOARD_SIZE + (expCol + dc)]).toBe(1);
        }
        expect(validReef3DState(next)).toBe(true);
      }

      // Past 0.5 space off every edge -> fails cleanly and leaves state untouched
      const invalidEdgeDrops: readonly [number, number][] = [
        [-0.5001, 2], // past top
        [2, -0.5001], // past left
        [maxRow + 0.5001, 2], // past bottom
        [2, maxCol + 0.5001], // past right
        [-1, 0],
        [0, -1],
        [maxRow + 1, 0],
        [0, maxCol + 1],
        [Number.NaN, 0],
        [0, Number.POSITIVE_INFINITY],
        [Number.NEGATIVE_INFINITY, 0],
      ];
      for (const [fRow, fCol] of invalidEdgeDrops) {
        expect(previewReef3DPlacement(state, piece, fRow, fCol), `shape ${coral.id} at (${fRow}, ${fCol})`).toBeNull();
        expect(reduceReef3D(state, { type: "place", slot: 0, row: fRow, col: fCol })).toBe(state);
      }
    }

    expect(snapDropSpot({ shape: 99 }, 0, 0)).toBeNull();
  });

  it("rejects drops overlapping existing coral or rocks on every edge and interior space", () => {
    // W6-8 has rocks at [9, 22, 33, 46, 49, 62] (including row 7 edge space 62 and interior spaces)
    // Add edge coral on top (0), left (24), right (31), bottom (59) and interior (27)
    const existingCoral = [0, 24, 31, 59, 27];
    const polyp: Reef3DTrayPiece = { shape: 0, value: 1, color: 1, source: "dealt" };
    const block: Reef3DTrayPiece = { shape: 6, value: 1, color: 2, source: "dealt" };
    const state = makeCustomBoardState("w6-8", existingCoral, [polyp, block, null]);
    expect(validReef3DState(state)).toBe(true);

    // Every occupied coral cell and every rock cell rejects a Polyp drop
    for (const blocked of [...existingCoral, ...state.rules.rocks]) {
      const row = Math.floor(blocked / BOARD_SIZE);
      const col = blocked % BOARD_SIZE;
      expect(previewReef3DPlacement(state, polyp, row, col)).toBeNull();
      expect(reduceReef3D(state, { type: "place", slot: 0, row, col })).toBe(state);
    }

    // 2x2 Block partially overlapping a rock (e.g. rock at 18 = (2,2) in W4-1) fails cleanly from all 4 offsets
    const w4 = makeCustomBoardState("w4-1", [], [block, polyp, null]);
    for (const [row, col] of [
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
    ]) {
      expect(previewReef3DPlacement(w4, block, row, col)).toBeNull();
      expect(reduceReef3D(w4, { type: "place", slot: 0, row, col })).toBe(w4);
    }

    // Invalid slots / empty slots fail cleanly
    expect(reduceReef3D(state, { type: "place", slot: -1, row: 0, col: 1 })).toBe(state);
    expect(reduceReef3D(state, { type: "place", slot: 2, row: 0, col: 1 })).toBe(state);
    expect(reduceReef3D(state, { type: "place", slot: 3, row: 0, col: 1 })).toBe(state);
    expect(reduceReef3D(state, { type: "place", slot: 0.5, row: 0, col: 1 })).toBe(state);
  });

  it("shares the exact same placement, clear and scoring engine between preview, hints and reducer", () => {
    // Row 0 has 7 cells filled (cols 0..6); Polyp at (0,7) clears row 0 and frees fish at space 3
    const state = makeCustomBoardState(
      "w1-1",
      [0, 1, 2, 3, 4, 5, 6],
      [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 1, value: 1, color: 2, source: "dealt" },
        null,
      ],
      { fish: [3] },
    );
    expect(validReef3DState(state)).toBe(true);

    const hint = hintReef3DMove(state);
    expect(hint).not.toBeNull();
    expect(hint!.slot).toBe(0);
    expect(hint!.row).toBe(0);
    expect(hint!.col).toBe(7);
    expect(hint!.preview.clear.rows).toEqual([0]);
    expect(hint!.preview.clear.freedFish).toEqual([3]);

    const after = reduceReef3D(state, { type: "place", slot: hint!.slot, row: hint!.row, col: hint!.col });
    expect(after.board).toEqual(hint!.preview.nextBoard);
    expect(after.appearance).toEqual(hint!.preview.nextAppearance);
    expect(after.fish).toEqual(hint!.preview.nextFish);
    expect(after.lastClear).toEqual(hint!.preview.clear.cells);
    expect(after.lastFishCells).toEqual(hint!.preview.clear.freedFish);
    expect(after.lastPoints).toBe(hint!.preview.points);
    expect(after.streak).toBe(hint!.preview.nextStreak);
    expect(validReef3DState(after)).toBe(true);
  });
});

describe("RB1.04 simultaneous line clears, rock-line rule, fish and target-win priority", () => {
  it("clears crossing row and column simultaneously at 0 ms, counting crossing cells and fish once with origin kept", () => {
    // Row 2 has cols 0,1,2,4,5,6,7 filled; col 3 has rows 0,1,3,4,5,6,7 filled.
    // Rock-free W1-1. Fish trapped at (2,1)=17 and (0,3)=3.
    // Dropping Polyp at (2,3)=19 completes row 2 and col 3 simultaneously; moves=2 spawns a fish at 19 (crossing space!)
    const row2 = [16, 17, 18, 20, 21, 22, 23];
    const col3 = [3, 11, 27, 35, 43, 51, 59];
    const state = makeCustomBoardState(
      "w1-1",
      [...row2, ...col3],
      [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 1, value: 1, color: 2, source: "dealt" },
        null,
      ],
      { fish: [17, 3], moves: 2 },
    );
    expect(validReef3DState(state)).toBe(true);

    const next = reduceReef3D(state, { type: "place", slot: 0, row: 2, col: 3 });
    expect(validReef3DState(next)).toBe(true);
    // 15 unique cells cleared (8 + 8 - 1 crossing cell at 19)
    expect(next.lastClear).toHaveLength(15);
    expect(new Set(next.lastClear).size).toBe(15);
    expect(next.lastClear).toContain(19);
    // Every cleared cell is immediately empty (0 ms in rules)
    for (const idx of next.lastClear) {
      expect(next.board[idx]).toBe(0);
      expect(next.appearance[idx]).toBe(-1);
    }
    // 2 lines cleared; all 3 fish (17, 3, and newly arrived 19 on crossing cell) freed once with origins kept
    expect(next.lines).toBe(2);
    expect(next.rescued).toBe(3);
    expect(next.lastFishCells).toEqual([17, 3, 19]);
    expect(next.fish).toEqual([]);
  });

  it("applies RB1.02 rock-line clear rule: clears coral around rocks and leaves rocks intact", () => {
    // W4-1 has rocks at 18 (row 2 col 2) and 45 (row 5 col 5).
    // Fill row 2 except rock 18 and empty (2,5)=21; fill col 5 except rock 45 and empty (2,5)=21.
    const row2Coral = [16, 17, 19, 20, 22, 23];
    const col5Coral = [5, 13, 29, 37, 53, 61];
    const state = makeCustomBoardState(
      "w4-1",
      [...row2Coral, ...col5Coral],
      [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 1, value: 1, color: 2, source: "dealt" },
        null,
      ],
      { fish: [16, 53] },
    );
    expect(validReef3DState(state)).toBe(true);

    const next = reduceReef3D(state, { type: "place", slot: 0, row: 2, col: 5 });
    expect(validReef3DState(next)).toBe(true);
    expect(next.lines).toBe(2);
    // Rocks stay at ROCK_VALUE and are never in lastClear
    expect(next.board[18]).toBe(ROCK_VALUE);
    expect(next.board[45]).toBe(ROCK_VALUE);
    expect(next.lastClear).not.toContain(18);
    expect(next.lastClear).not.toContain(45);
    // 13 unique coral cells cleared (6 + 6 + 1 placed)
    expect(next.lastClear).toHaveLength(13);
    expect(next.lastFishCells).toEqual([16, 53]);
    expect(next.rescued).toBe(2);
    // All non-rock cells are now empty -> Clean Reef bonus (+400) fired despite rocks staying!
    // Score: 1*10 + 2*80 + 2*50 + 2*40 (multi-line) + 0 (streak 1) + 400 (Clean Reef) = 750
    expect(next.lastPoints).toBe(750);
  });

  it("follows the existing next-fish arrival rule on empty-fish boards and every 3rd drop", () => {
    expect(nextFishWithArrival([], 0, 12)).toEqual([12]);
    expect(nextFishWithArrival([57], 0, 12)).toEqual([57]);
    expect(nextFishWithArrival([57], 1, 12)).toEqual([57]);
    expect(nextFishWithArrival([57], 2, 12)).toEqual([57, 12]);
    expect(nextFishWithArrival([57], 5, 20)).toEqual([57, 20]);

    // In Free Play (starts with 0 fish), move 0 spawns a fish on the placed coral's first cell
    let fp = createReef3D("endless", 123, false);
    expect(fp.fish).toEqual([]);
    const p0 = fp.pieces[0]!;
    const firstCell0 = CORALS[p0.shape].cells[0];
    fp = reduceReef3D(fp, { type: "place", slot: 0, row: 0, col: 0 });
    expect(fp.fish).toEqual([firstCell0[0] * BOARD_SIZE + firstCell0[1]]);

    // Move 1 (fish already present, 1 % 3 !== 2): no new fish
    const p1 = fp.pieces[1]!;
    fp = reduceReef3D(fp, { type: "place", slot: 1, row: 3, col: 0 });
    expect(fp.fish).toHaveLength(1);
    expect(p1).not.toBeNull();

    // Move 2 (2 % 3 === 2): spawns a second fish on placed coral's first cell
    const p2 = fp.pieces[2]!;
    const firstCell2 = CORALS[p2.shape].cells[0];
    fp = reduceReef3D(fp, { type: "place", slot: 2, row: 6, col: 0 });
    expect(fp.fish).toEqual([
      firstCell0[0] * BOARD_SIZE + firstCell0[1],
      (6 + firstCell2[0]) * BOARD_SIZE + firstCell2[1],
    ]);
    expect(validReef3DState(fp)).toBe(true);
  });

  it("wins immediately when a drop reaches the level target even if no remaining tray coral fits", () => {
    // W1-1 target is 3 lines; start at lines = 2.
    // Fill row 0 cols 0..6, alternate cols in row 1, and checkerboard rows 2..7 so NO 2x2 space
    // exists anywhere on the board even after row 0 clears.
    const blocked: number[] = [0, 1, 2, 3, 4, 5, 6];
    for (let r = 1; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if (r === 1 ? c % 2 === 0 : (r + c) % 2 === 0) blocked.push(r * BOARD_SIZE + c);
      }
    }

    const state = makeCustomBoardState(
      "w1-1",
      blocked,
      [
        { shape: 0, value: 1, color: 1, source: "dealt" }, // Polyp at (0,7) clears row 0 -> lines 3 === target
        { shape: 6, value: 1, color: 2, source: "dealt" }, // Block 2x2: fits NOWHERE even after row 0 clears!
        null,
      ],
      { lines: 2 },
    );
    expect(validReef3DState(state)).toBe(true);

    const won = reduceReef3D(state, { type: "place", slot: 0, row: 0, col: 7 });
    expect(validReef3DState(won)).toBe(true);
    expect(won.status).toBe("cleared");
    expect(won.lines).toBe(3);
    expect(won.tides).toBe(0);
    expect(won.hearts).toBe(WORLD_HEARTS);
    expect(legalReef3DMoves(won)).toEqual([]); // Remaining Block truly cannot fit!

    const res = reef3DResult(won);
    expect(res).toEqual({
      cleared: true,
      outcome: "cleared",
      stars: 3,
      score: won.score,
      facts: { fish: won.rescued },
      detail: `3 lines · ${won.rescued} fish · 1 move`,
    });
  });

  it("washes the three fullest rows excluding rocks (ties to larger row index) without losing rocks or counting washed fish", () => {
    // W4-1 has rocks at 18 (row 2 col 2) and 45 (row 5 col 5).
    // Row 0: 3 coral; Row 2: 3 coral + rock 18 (counts as 3 coral, NOT 4);
    // Row 4: 3 coral; Row 6: 4 coral; Row 7: 3 coral.
    // Top 3 fullest: Row 6 (4), then ties of 3 among rows 7, 4, 2, 0 -> rows 7 and 4 win tie-break!
    const corals = [
      0, 1, 2, // row 0 (3)
      16, 17, 19, // row 2 (3, plus rock at 18)
      32, 33, 34, // row 4 (3)
      48, 49, 50, 51, // row 6 (4)
      56, 57, 58, // row 7 (3)
    ];
    const state = makeCustomBoardState(
      "w4-1",
      corals,
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { fish: [0, 57] },
    );
    const washed = washFullestRows(state.board, state.appearance, state.fish, state.rules.rocks);
    expect(washed.washedRows).toEqual([6, 7, 4]);
    expect(washed.board[18]).toBe(ROCK_VALUE);
    expect(washed.board[45]).toBe(ROCK_VALUE);
    // Row 0 and Row 2 coral remain untouched; rows 4, 6, 7 coral cleared
    expect(washed.board[0]).toBe(1);
    expect(washed.board[16]).toBe(1);
    expect(washed.board[32]).toBe(0);
    expect(washed.board[48]).toBe(0);
    expect(washed.board[56]).toBe(0);
    // Fish on row 0 stays; fish on row 7 swims off
    expect(washed.fish).toEqual([0]);
  });

  it("the hint bot wins a level in the rocky worlds through the reducer, every state valid", () => {
    for (const level of ["w4-1", "w5-1"] as const) {
      let state = createReef3D(level, 42, false);
      for (let drop = 0; drop < 200 && state.status === "playing"; drop++) {
        const chosen = hintReef3DMove(state);
        expect(chosen, level).not.toBeNull();
        state = reduceReef3D(state, { type: "place", slot: chosen!.slot, row: chosen!.row, col: chosen!.col });
        expect(validReef3DState(state), level).toBe(true);
      }
      expect(state.status, level).toBe("cleared");
    }
  });

  it("applies spec-matching tide and out-of-hearts outcomes through reduceReef3D on a forced full reef", () => {
    // Non-adjacent fullest rows (rows 2, 4, 6 have 6 coral each; rows 0, 1, 3, 5, 7 have 4 coral each
    // in alternating columns, with zero full rows or columns, so no 2x2 Block fits anywhere before or
    // even after washing rows 2, 4, 6).
    // Note: verifies spec tide outcomes through the stateless reducer without pinning a specific kind-dealer draw.
    const coralCells: number[] = [];
    for (const r of [0, 3, 7]) {
      for (const c of [0, 2, 4, 6]) coralCells.push(r * BOARD_SIZE + c);
    }
    for (const r of [1, 5]) {
      for (const c of [1, 3, 5, 7]) coralCells.push(r * BOARD_SIZE + c);
    }
    for (const c of [1, 2, 3, 4, 5, 6]) coralCells.push(2 * BOARD_SIZE + c);
    for (const c of [0, 2, 3, 4, 5, 6]) coralCells.push(4 * BOARD_SIZE + c);
    for (const c of [0, 1, 2, 3, 4, 5]) coralCells.push(6 * BOARD_SIZE + c);
    // Leave (6, 6) = 54 open for slot 0 Polyp (brings row 6 to 7 coral, still not full);
    // slot 1 Block 2x2 fits nowhere before or after -> forces a tide!
    const preTide = makeCustomBoardState(
      "endless",
      coralCells,
      [
        { shape: 0, value: 1, color: 1, source: "dealt" }, // Polyp at (6, 6)
        { shape: 6, value: 1, color: 2, source: "dealt" }, // Block 2x2: fits nowhere
        null,
      ],
      {
        // Seed 515 drives a forced tide on this crowded board; post-tide tray comes from the kind dealer.
        seed: 515,
        hearts: WORLD_HEARTS,
        tides: 0,
        streak: 3,
        emptyDrops: 1,
        lines: 70,
        fish: [0, 48], // fish at row 0 (unwashed) and row 6 (washed)
        moves: 1,
        score: 500,
      },
    );
    expect(validReef3DState(preTide)).toBe(true);

    const afterTide = reduceReef3D(preTide, { type: "place", slot: 0, row: 6, col: 6 });
    expect(validReef3DState(afterTide)).toBe(true);
    expect(afterTide.status).toBe("playing");
    expect(afterTide.hearts).toBe(WORLD_HEARTS - 1);
    expect(afterTide.tides).toBe(1);
    expect(afterTide.streak).toBe(0);
    expect(afterTide.emptyDrops).toBe(0);
    // Goal progress preserved; washed fish on row 6 swam off uncounted; unwashed fish on row 0 stays
    expect(afterTide.lines).toBe(70);
    expect(afterTide.rescued).toBe(0);
    expect(afterTide.fish).toEqual([0]);
    expect(afterTide.moves).toBe(2);
    // Rows 2, 4, 6 were the 3 fullest -> washed empty; row 0 coral untouched
    for (const r of [2, 4, 6]) {
      for (let c = 0; c < BOARD_SIZE; c++) expect(afterTide.board[r * BOARD_SIZE + c]).toBe(0);
    }
    expect(afterTide.board[0]).toBe(1);
    expect(legalReef3DMoves(afterTide).length).toBeGreaterThan(0);

    // Same forced full reef on the last heart -> out of hearts ("over", 0 stars)
    const lastHeart = { ...preTide, hearts: 1, tides: WORLD_HEARTS - 1 };
    expect(validReef3DState(lastHeart)).toBe(true);
    const over = reduceReef3D(lastHeart, { type: "place", slot: 0, row: 6, col: 6 });
    expect(validReef3DState(over)).toBe(true);
    expect(over.status).toBe("over");
    expect(over.hearts).toBe(0);
    expect(over.tides).toBe(WORLD_HEARTS - 1);
    expect(reef3DResult(over)).toEqual({
      cleared: false,
      outcome: "game-over",
      stars: 0,
      score: over.score,
      facts: { fish: over.rescued },
      detail: `70 lines · 0 fish · 2 moves`,
    });
  });
});

describe("RB1.04 streak rules, spec worked scoring examples (110, 370, 620), Clean Reef and cap", () => {
  it("increments streak on clears, holds through 2 non-clearing drops, ends on 3rd, displays from 2 and caps at 999", () => {
    expect(streakDisplayCount(0)).toBeNull();
    expect(streakDisplayCount(1)).toBeNull();
    expect(streakDisplayCount(2)).toBe(2);
    expect(streakDisplayCount(12)).toBe(12);
    expect(streakDisplayCount(999)).toBe(999);
    expect(streakDisplayCount(1200)).toBe(999);

    // Pure streak helper checks
    expect(nextReef3DStreak(0, 0, 0)).toEqual({ streak: 0, emptyDrops: 0 });
    expect(nextReef3DStreak(0, 0, 1)).toEqual({ streak: 1, emptyDrops: 0 });
    expect(nextReef3DStreak(1, 0, 0)).toEqual({ streak: 1, emptyDrops: 1 });
    expect(nextReef3DStreak(1, 1, 0)).toEqual({ streak: 1, emptyDrops: 2 });
    expect(nextReef3DStreak(1, 2, 1)).toEqual({ streak: 2, emptyDrops: 0 });
    expect(nextReef3DStreak(2, 0, 0)).toEqual({ streak: 2, emptyDrops: 1 });
    expect(nextReef3DStreak(2, 1, 0)).toEqual({ streak: 2, emptyDrops: 2 });
    expect(nextReef3DStreak(2, 2, 0)).toEqual({ streak: 0, emptyDrops: 0 });
    expect(nextReef3DStreak(REEF_3D_MAX_STREAK, 0, 1)).toEqual({ streak: REEF_3D_MAX_STREAK, emptyDrops: 0 });

    // Drive through actual engine drops:
    // Setup row 0 cols 0..6 and row 1 cols 0..6 filled; drop Polyp at (0,7) -> clear (streak 1),
    // then 2 empty drops (holds streak 1, emptyDrops 1 -> 2), then Polyp at (1,7) -> clear (streak 2!),
    // then 3 empty drops -> streak ends at 0!
    let state = makeCustomBoardState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14],
      [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 0, value: 1, color: 2, source: "dealt" },
        { shape: 0, value: 1, color: 3, source: "dealt" },
      ],
      { fish: [0] },
    );
    expect(validReef3DState(state)).toBe(true);

    // Clearing drop 1 -> streak 1, emptyDrops 0
    state = reduceReef3D(state, { type: "place", slot: 0, row: 0, col: 7 });
    expect(state.streak).toBe(1);
    expect(state.emptyDrops).toBe(0);
    expect(streakDisplayCount(state.streak)).toBeNull();

    // Empty drop 1 -> streak holds at 1, emptyDrops 1
    state = reduceReef3D(state, { type: "place", slot: 1, row: 7, col: 0 });
    expect(state.streak).toBe(1);
    expect(state.emptyDrops).toBe(1);
    expect(state.lastPoints).toBe(10);

    // Empty drop 2 -> streak holds at 1, emptyDrops 2
    state = reduceReef3D(state, { type: "place", slot: 2, row: 7, col: 1 });
    expect(state.streak).toBe(1);
    expect(state.emptyDrops).toBe(2);
    expect(state.lastPoints).toBe(10);

    // Give fresh polyps to test clearing after 2 empty drops, then 3 empty drops ending streak
    state = {
      ...state,
      pieces: [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 0, value: 1, color: 2, source: "dealt" },
        { shape: 0, value: 1, color: 3, source: "dealt" },
      ],
    };
    expect(validReef3DState(state)).toBe(true);

    // Clearing drop 2 -> streak 2, emptyDrops 0 (displays as x2, +40 streak bonus)
    state = reduceReef3D(state, { type: "place", slot: 0, row: 1, col: 7 });
    expect(state.streak).toBe(2);
    expect(state.emptyDrops).toBe(0);
    expect(streakDisplayCount(state.streak)).toBe(2);
    // 1*10 + 1*80 + 0 + 0 + (2-1)*40 = 130
    expect(state.lastPoints).toBe(130);

    // Non-clearing drop 1 while streak 2 -> holds at 2 and earns streak bonus per spec line 441:
    // 1 * 10 + (2 - 1) * 40 = 50
    state = reduceReef3D(state, { type: "place", slot: 1, row: 7, col: 2 });
    expect(state.streak).toBe(2);
    expect(state.emptyDrops).toBe(1);
    expect(state.lastPoints).toBe(50);

    // Non-clearing drop 2 while streak 2 -> holds at 2 and earns streak bonus (50)
    state = reduceReef3D(state, { type: "place", slot: 2, row: 7, col: 3 });
    expect(state.streak).toBe(2);
    expect(state.emptyDrops).toBe(2);
    expect(state.lastPoints).toBe(50);

    state = {
      ...state,
      pieces: [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
    };
    // Non-clearing drop 3 -> streak ends back at 0; streak after drop is 0 so no streak bonus (10)
    state = reduceReef3D(state, { type: "place", slot: 0, row: 7, col: 4 });
    expect(state.streak).toBe(0);
    expect(state.emptyDrops).toBe(0);
    expect(state.lastPoints).toBe(10);
    expect(validReef3DState(state)).toBe(true);

    // Cap at 999 on board clear
    const atCap = makeCustomBoardState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { streak: REEF_3D_MAX_STREAK, fish: [0] },
    );
    const afterCap = reduceReef3D(atCap, { type: "place", slot: 0, row: 0, col: 7 });
    expect(afterCap.streak).toBe(REEF_3D_MAX_STREAK);
    expect(streakDisplayCount(afterCap.streak)).toBe(999);
    expect(validReef3DState(afterCap)).toBe(true);
  });

  it("matches the spec's three worked score examples literally (110, 370, 620) plus score cap", () => {
    // Worked example 1: 3-cell coral finishing 1 line, streak 1, no fish -> 30 + 80 = 110
    // Place Trio across (shape 3) at row 0 cols 5..7 when row 0 cols 0..4 are filled (and coral at (7,0) prevents Clean Reef)
    const ex1 = makeCustomBoardState(
      "endless",
      [0, 1, 2, 3, 4, 56],
      [{ shape: 3, value: 1, color: 1, source: "dealt" }, null, null],
      { streak: 0, fish: [56], moves: 1 },
    );
    expect(validReef3DState(ex1)).toBe(true);
    const ex1After = reduceReef3D(ex1, { type: "place", slot: 0, row: 0, col: 5 });
    expect(validReef3DState(ex1After)).toBe(true);
    expect(ex1After.lines).toBe(1);
    expect(ex1After.streak).toBe(1);
    expect(ex1After.rescued).toBe(0);
    expect(ex1After.lastPoints).toBe(110);
    expect(ex1After.score).toBe(110);

    // Worked example 2: 4-cell coral finishing a row and a column with 1 fish, streak 2 ->
    // 40 + 160 + 50 + 80 + 40 = 370
    // Use Block 2x2 (shape 6) at (0, 6): occupies (0,6),(0,7),(1,6),(1,7).
    // Fill row 0 cols 0..5 (so row 0 completes), col 6 rows 2..7 (so col 6 completes),
    // leave row 1 and col 7 incomplete, trap 1 fish at space 0, start with streak = 1 (so drop reaches streak 2).
    const ex2Cells = [0, 1, 2, 3, 4, 5, 22, 30, 38, 46, 54, 62];
    const ex2 = makeCustomBoardState(
      "endless",
      ex2Cells,
      [{ shape: 6, value: 1, color: 1, source: "dealt" }, null, null],
      { streak: 1, fish: [0], moves: 1 },
    );
    expect(validReef3DState(ex2)).toBe(true);
    const ex2After = reduceReef3D(ex2, { type: "place", slot: 0, row: 0, col: 6 });
    expect(validReef3DState(ex2After)).toBe(true);
    expect(ex2After.lines).toBe(2);
    expect(ex2After.rescued).toBe(1);
    expect(ex2After.streak).toBe(2);
    expect(ex2After.lastPoints).toBe(370);
    expect(ex2After.score).toBe(370);

    // Worked example 3: Clean Reef from a 2-cell coral finishing 1 line on streak 4 ->
    // 20 + 80 + 120 + 400 = 620.
    // Verify all three worked examples directly through `scoreReef3DDrop`, then verify a live
    // rocky-board Clean Reef drop (where next-fish arrival on an empty-fish board frees 1 fish for +50).
    expect(
      scoreReef3DDrop({
        cells: 2,
        lines: 1,
        fish: 0,
        streak: 4,
        cleanReef: true,
      }),
    ).toBe(620);
    expect(
      scoreReef3DDrop({
        cells: 3,
        lines: 1,
        fish: 0,
        streak: 1,
        cleanReef: false,
      }),
    ).toBe(110);
    expect(
      scoreReef3DDrop({
        cells: 4,
        lines: 2,
        fish: 1,
        streak: 2,
        cleanReef: false,
      }),
    ).toBe(370);

    // Live board Clean Reef with Pair across (2 cells) on streak 3 -> 4 (on W4-1 with rocks at 18, 45):
    // Row 2 has rock at 18 (col 2), coral at 16,17,19,20,21, empty at 22,23 -> Pair across at (2,6) clears row 2!
    // No other coral anywhere on board (rocks 18, 45 stay) -> Clean Reef!
    // Since fish starts empty, next-fish arrival spawns 1 fish on (2,6)=22 which frees immediately (+50 -> 670).
    const ex3Live = makeCustomBoardState(
      "w4-1",
      [16, 17, 19, 20, 21],
      [{ shape: 1, value: 1, color: 1, source: "dealt" }, null, null],
      { streak: 3, fish: [], moves: 1 },
    );
    expect(validReef3DState(ex3Live)).toBe(true);
    const ex3After = reduceReef3D(ex3Live, { type: "place", slot: 0, row: 2, col: 6 });
    expect(validReef3DState(ex3After)).toBe(true);
    expect(ex3After.lines).toBe(1);
    expect(ex3After.streak).toBe(4);
    expect(ex3After.rescued).toBe(1);
    // Rocks remain intact while all non-rock cells are empty
    expect(ex3After.board[18]).toBe(ROCK_VALUE);
    expect(ex3After.board[45]).toBe(ROCK_VALUE);
    expect(ex3After.board.filter((v) => v === 1)).toHaveLength(0);
    expect(ex3After.lastPoints).toBe(620 + 50);

    // Live rockless Clean Reef reducer fixture (endless): clearing the sole remaining row empties all 64 spaces
    const cleanOpen = makeCustomBoardState(
      "endless",
      [0, 1, 2, 3, 4, 5],
      [{ shape: 1, value: 1, color: 1, source: "dealt" }, null, null],
      { streak: 0, fish: [0], moves: 1 },
    );
    expect(validReef3DState(cleanOpen)).toBe(true);
    const cleanOpenAfter = reduceReef3D(cleanOpen, { type: "place", slot: 0, row: 0, col: 6 });
    expect(validReef3DState(cleanOpenAfter)).toBe(true);
    expect(cleanOpenAfter.board.every((v) => v === 0)).toBe(true);
    expect(cleanOpenAfter.lines).toBe(1);
    expect(cleanOpenAfter.rescued).toBe(1);
    // 2*10 + 1*80 + 1*50 + 400 (Clean Reef) = 550
    expect(cleanOpenAfter.lastPoints).toBe(550);

    // Score cap at 99,999,999
    const nearCap = makeCustomBoardState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { score: REEF_3D_SCORE_CAP - 25, fish: [0] },
    );
    const capped = reduceReef3D(nearCap, { type: "place", slot: 0, row: 0, col: 7 });
    expect(validReef3DState(capped)).toBe(true);
    expect(capped.score).toBe(REEF_3D_SCORE_CAP);
  });
});

describe("RB1.04 Free Play pool growth and Finish", () => {
  it("grows the Free Play coral pool from 7 by +1 every 10 lines up to 14 at 70 lines through live reducer play", () => {
    const thresholds: readonly [number, number][] = [
      [0, 7],
      [9, 7],
      [10, 8],
      [19, 8],
      [20, 9],
      [30, 10],
      [40, 11],
      [50, 12],
      [60, 13],
      [70, 14],
      [120, 14],
    ];

    for (const [lines, expectedPool] of thresholds) {
      const state = makeCustomBoardState(
        "endless",
        [],
        [null, null, { shape: 0, value: 1, color: 3, source: "dealt" }],
        { lines },
      );
      expect(effectiveReef3DPool(state.level, state.rules, state.lines)).toBe(expectedPool);
    }

    // Play 2 long Free Play rounds (~400 drops each) with the interim hint bot and verify
    // actual pool-step crossings through reduceReef3D without pinning specific kind-dealer draws.
    let maxLinesReached = 0;
    let maxPoolReached = 7;
    const poolsObserved = new Set<number>();
    const unlockedHighShapes = new Set<number>();

    for (const seed of [101, 202]) {
      let state = createReef3D("endless", seed, true);
      expect(validReef3DState(state)).toBe(true);
      // Stops once the pool reaches its largest, 14 corals at 70 lines.
      for (let drop = 0; drop < 400 && state.status === "playing" && maxPoolReached < 14; drop++) {
        const chosen = hintReef3DMove(state);
        expect(chosen).not.toBeNull();
        const next = reduceReef3D(state, { type: "place", slot: chosen!.slot, row: chosen!.row, col: chosen!.col });
        expect(validReef3DState(next)).toBe(true);

        const activePool = effectiveReef3DPool(next.level, next.rules, next.lines);
        poolsObserved.add(activePool);
        if (next.lines > maxLinesReached) maxLinesReached = next.lines;
        if (activePool > maxPoolReached) maxPoolReached = activePool;

        for (const piece of next.pieces) {
          if (piece) {
            expect(piece.shape).toBeGreaterThanOrEqual(0);
            expect(piece.shape).toBeLessThan(activePool);
            if (piece.shape >= 7) unlockedHighShapes.add(piece.shape);
          }
        }
        state = next;
      }
    }

    // Must cross multiple 10-line pool thresholds through live reducer clears and deal unlocked shapes
    // Every pool from 7 to 14 is dealt, so all seven pool steps happen through the reducer.
    expect(maxLinesReached).toBeGreaterThanOrEqual(70);
    expect(maxPoolReached).toBe(14);
    expect([...poolsObserved].sort((a, b) => a - b)).toEqual([7, 8, 9, 10, 11, 12, 13, 14]);
    expect(unlockedHighShapes.size).toBeGreaterThan(0);
  });

  it("handles Free Play finish cleanly with 0 stars and ignores finish on world levels", () => {
    const fp = reduceReef3D(createReef3D("endless", 55, false), { type: "place", slot: 0, row: 0, col: 0 });
    const stopped = reduceReef3D(fp, { type: "finish" });
    expect(validReef3DState(stopped)).toBe(true);
    expect(stopped.status).toBe("stopped");
    expect(reef3DResult(stopped)).toEqual({
      cleared: false,
      outcome: "stopped",
      stars: 0,
      score: stopped.score,
      facts: { fish: stopped.rescued },
      detail: `0 lines · 0 fish · 1 move`,
    });

    const w1 = createReef3D("w1-1", 55, false);
    expect(reduceReef3D(w1, { type: "finish" })).toBe(w1);
    expect(reef3DResult(w1)).toBeNull();
  });
});

describe("RB1.04 determinism across time slicing and seed replay", () => {
  it("stateless stepReef3D replays identically for the same seed and actions (full timed slicing is proved in reef-3d-core-rules-part2.test.ts)", () => {
    const actions: Reef3DInput[] = [];
    let probe = createReef3D("w4-1", 20261226, false);
    for (let stepIdx = 0; stepIdx < 18 && probe.status === "playing"; stepIdx++) {
      const hint = hintReef3DMove(probe);
      if (!hint) break;
      // Mix exact integer drops and edge-forgiven fractional drops
      const jitter = stepIdx % 2 === 0 ? 0 : 0.25;
      const input: Reef3DInput = { type: "place", slot: hint.slot, row: hint.row + jitter, col: hint.col - jitter };
      actions.push(input);
      probe = reduceReef3D(probe, input);
    }
    expect(actions.length).toBeGreaterThanOrEqual(10);

    function runWithSlices(slicesBetweenActions: readonly number[]): {
      snapshots: Reef3DState[];
      final: Reef3DState;
      result: ReturnType<typeof reef3DResult>;
    } {
      let state = reef3DEngine.create(reef3DLevel("w4-1")!, 20261226, false);
      const snapshots: Reef3DState[] = [state];
      for (const action of actions) {
        for (const dt of slicesBetweenActions) {
          state = stepReef3D(state, { type: "tick" }, dt);
        }
        state = stepReef3D(state, action, slicesBetweenActions[0] ?? 0);
        snapshots.push(state);
      }
      return { snapshots, final: state, result: reef3DEngine.result(state) };
    }

    const direct = runWithSlices([]);
    const zeroDt = runWithSlices([0]);
    const sixtyHz = runWithSlices(Array.from({ length: 15 }, () => 1 / 60));
    const coarse = runWithSlices([2.5]);
    const irregular = runWithSlices([0.001, 0.017, 0.133, 0.42, 1.929]);

    for (const variant of [zeroDt, sixtyHz, coarse, irregular]) {
      expect(variant.snapshots).toEqual(direct.snapshots);
      expect(variant.final).toEqual(direct.final);
      expect(variant.result).toEqual(direct.result);
    }
  });
});

describe("RB1.04 tampered state rejection and seeded property test across all levels and Free Play", () => {
  it("rejects tampered states produced from valid engine states", () => {
    const base = createReef3D("w1-1", 42, false);
    expect(reef3DEngine.validate(base)).toBe(true);

    const tampered: unknown[] = [
      { ...base, streak: REEF_3D_MAX_STREAK + 1 },
      { ...base, streak: 0, emptyDrops: 1 },
      { ...base, emptyDrops: 3 },
      { ...base, score: REEF_3D_SCORE_CAP + 1 },
      { ...base, hearts: 4, helper: false },
      { ...base, status: "over", hearts: 0, tides: 0 },
      { ...base, pieces: [{ shape: 13, value: 1, color: 1, source: "dealt" }, null, null] }, // Brain outside W1-1 pool
      { ...base, fish: [0] }, // fish on empty cell
      { ...base, status: "cleared", lines: 1 }, // below target
      { ...base, extraField: 1 },
    ];
    for (const candidate of tampered) {
      expect(reef3DEngine.validate(candidate)).toBe(false);
    }
  });

  it("satisfies validReef3DState and preview/reducer parity on every drop across all 48 arcade levels and Free Play", () => {
    let totalDrops = 0;
    let totalTides = 0;
    let totalClears = 0;
    let totalWins = 0;
    let totalOvers = 0;
    const worldsWon = new Set<string>();

    // Play 2 seeded rounds per arcade level (all 48 levels w1-1..w6-8: 1 normal + 1 Helper)
    // plus 4 seeded Free Play rounds, exercising preview/reducer parity on every drop,
    // wins across multiple worlds, tides and at least one real out-of-hearts ending.
    const runs: {
      level: (typeof ARCADE_LEVELS)[number] | "endless";
      seed: number;
      helper: boolean;
      maxDrops: number;
      useHint: boolean;
    }[] = [];

    for (let i = 0; i < ARCADE_LEVELS.length; i++) {
      const level = ARCADE_LEVELS[i];
      const useHint = level.index === 1 && (level.world === "w1" || level.world === "w2" || level.world === "w3");
      const pushOutOfHearts = level.world === "w6" && level.index >= 6;
      runs.push({
        level,
        seed: 1000 + i * 37,
        helper: false,
        maxDrops: useHint ? 75 : pushOutOfHearts ? 120 : 30,
        useHint,
      });
      runs.push({ level, seed: 5000 + i * 53, helper: true, maxDrops: 30, useHint: false });
    }
    for (let i = 0; i < 4; i++) {
      runs.push({ level: "endless", seed: 9000 + i * 71, helper: i % 2 === 1, maxDrops: 45, useHint: false });
    }

    for (const run of runs) {
      let state = createReef3D(run.level, run.seed, run.helper);
      expect(validReef3DState(state), `${typeof run.level === "string" ? run.level : run.level.id} initial`).toBe(true);

      let pickSeed = (run.seed ^ 0x9e3779b9) >>> 0;
      for (let drop = 0; drop < run.maxDrops && state.status === "playing"; drop++) {
        const moves = legalReef3DMoves(state);
        expect(moves.length).toBeGreaterThan(0);

        let chosen: { slot: number; row: number; col: number };
        if (run.useHint) {
          chosen = hintReef3DMove(state) ?? moves[0];
        } else if (drop % 3 === 0) {
          chosen = moves[0];
        } else {
          let roll: number;
          [pickSeed, roll] = nextRandom(pickSeed);
          chosen = moves[Math.floor(roll * moves.length)];
        }

        // N1: verify preview matches reducer on every single property-test drop
        const chosenPiece = state.pieces[chosen.slot]!;
        const preview = previewReef3DPlacement(state, chosenPiece, chosen.row, chosen.col);
        expect(preview).not.toBeNull();

        const prevTides = state.tides;
        const prevLines = state.lines;
        const next = reduceReef3D(state, { type: "place", ...chosen });
        expect(validReef3DState(next), `${state.level} drop ${drop}`).toBe(true);
        expect(next.moves).toBe(state.moves + 1);
        expect(next.lines).toBe(prevLines + preview!.clear.count);
        expect(next.rescued).toBe(state.rescued + preview!.clear.freedFish.length);
        expect(next.score).toBe(Math.min(REEF_3D_SCORE_CAP, state.score + preview!.points));
        expect(next.lastClear).toEqual(preview!.clear.cells);
        expect(next.lastFishCells).toEqual(preview!.clear.freedFish);
        expect(next.lastPoints).toBe(preview!.points);

        if (next.tides === prevTides) {
          expect(next.board).toEqual(preview!.nextBoard);
          expect(next.appearance).toEqual(preview!.nextAppearance);
          expect(next.fish).toEqual(preview!.nextFish);
          expect(next.streak).toBe(preview!.nextStreak);
          expect(next.emptyDrops).toBe(preview!.nextEmptyDrops);
        } else {
          expect(next.tides).toBe(prevTides + 1);
          expect(next.hearts).toBe(state.hearts - 1);
          expect(next.streak).toBe(0);
          expect(next.emptyDrops).toBe(0);
        }

        // Verify tray pieces stay within active pool
        const activePool = effectiveReef3DPool(next.level, next.rules, next.lines);
        for (const piece of next.pieces) {
          if (piece) {
            expect(piece.shape).toBeGreaterThanOrEqual(0);
            expect(piece.shape).toBeLessThan(activePool);
            expect(piece.shape).toBeLessThan(CORAL_COUNT);
          }
        }
        expect(next.pieces).toHaveLength(TRAY_SIZE);

        totalDrops++;
        if (next.tides > prevTides) totalTides++;
        if (next.lines > prevLines) totalClears++;
        state = next;
      }

      if (state.status !== "playing") {
        if (state.status === "cleared") {
          totalWins++;
          worldsWon.add(state.level.split("-")[0]);
        }
        if (state.status === "over") totalOvers++;
        const result = reef3DResult(state);
        expect(result).not.toBeNull();
        expect(result!.score).toBe(state.score);
        expect(result!.facts?.fish).toBe(state.rescued);
      } else if (run.level === "endless") {
        const stopped = reduceReef3D(state, { type: "finish" });
        expect(validReef3DState(stopped)).toBe(true);
        expect(reef3DResult(stopped)?.outcome).toBe("stopped");
      }
    }

    expect(totalDrops).toBeGreaterThan(2000);
    expect(totalClears).toBeGreaterThan(20);
    expect(totalTides).toBeGreaterThan(0);
    expect(totalWins).toBeGreaterThan(0);
    expect(worldsWon.size).toBeGreaterThanOrEqual(2);
    expect(totalOvers).toBeGreaterThan(0);
  });
});
