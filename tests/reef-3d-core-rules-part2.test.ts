import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nextRandom } from "../src/arcade/types";
import {
  BOARD_CELLS,
  BOARD_SIZE,
  POLYP_INDEX,
  ROCK_VALUE,
  TRAY_SIZE,
} from "../src/arcade/games/reef-builder/play/corals";
import {
  HELPER_HEARTS,
  reef3DLevel,
  reef3DLevels,
  WORLD_HEARTS,
} from "../src/arcade/games/reef-builder/play/levels3d";
import {
  hasLegalReef3DMove,
  validReef3DState,
  type Reef3DLevelId,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "../src/arcade/games/reef-builder/play/state";
import {
  applyReef3DHelper,
  createReef3D,
  createReef3DRuntime,
  dealKindReef3DTray,
  dimmedTraySlots,
  hintReef3DMove,
  isReef3DInputLocked,
  KIND_DEALER_MAX_DRAWS,
  KIND_DEALER_MAX_PLACEMENTS,
  KIND_DEALER_MAX_TOTAL_PLACEMENTS,
  legalReef3DMoves,
  previewReef3DPlacement,
  proveReef3DTray,
  reduceReef3D,
  reduceReef3DRuntime,
  REEF_3D_CLEAN_REEF_MS,
  REEF_3D_CLEAR_MS,
  REEF_3D_FLOAT_HOME_MS,
  REEF_3D_OVER_HOLD_MS,
  REEF_3D_OVER_LOCK_MS,
  REEF_3D_OVER_SETTLE_MS,
  REEF_3D_TIDE_HOLD_MS,
  REEF_3D_TIDE_LOCK_MS,
  REEF_3D_TIDE_WASH_MS,
  REEF_3D_TRAY_BUD_MS,
  REEF_3D_WIN_LOCK_MS,
  reef3DDisplay,
  reef3DResult,
  reef3DResultReady,
  resolveDropSpot,
  resumeReef3DRuntime,
  stepReef3DRuntime,
  washFullestRows,
  type Reef3DEvent,
  type Reef3DRuntime,
  type Reef3DRuntimeInput,
} from "../src/arcade/games/reef-builder/play/engine3d";

const ROOT = path.resolve(__dirname, "..");
const PLAY_DIR = path.join(ROOT, "src/arcade/games/reef-builder/play");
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

function makeBoard(coralCells: readonly number[], rocks: readonly number[] = []): number[] {
  const board = Array<number>(BOARD_CELLS).fill(0);
  for (const idx of rocks) board[idx] = ROCK_VALUE;
  for (const idx of coralCells) board[idx] = 1;
  return board;
}

function makeCustomState(
  levelId: Reef3DLevelId,
  coralCells: readonly number[],
  pieces: (Reef3DTrayPiece | null)[],
  overrides: Partial<Reef3DState> = {},
): Reef3DState {
  const base = createReef3D(levelId, 77, overrides.helper ?? false);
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
  return {
    ...base,
    board,
    appearance,
    fish: [],
    pieces,
    ...overrides,
  };
}

/**
 * Builds a valid crowded board where dropping slot 0 Polyp at (6, 6) fills row 6 to 7/8
 * while slot 1 Block 2×2 fits nowhere before or after -> guarantees a full reef (tide or over).
 */
function makeForcedFullReefState(
  levelId: "w1-1" | "w4-1" | "w6-8" | "endless",
  overrides: Partial<Reef3DState> = {},
): Reef3DState {
  const level = levelId === "endless" ? null : reef3DLevel(levelId)!;
  const rockSet = new Set<number>(level?.rocks ?? []);
  const coralCells: number[] = [];
  const add = (idx: number) => {
    if (!rockSet.has(idx)) coralCells.push(idx);
  };
  for (const r of [0, 3, 7]) {
    for (const c of [0, 2, 4, 6]) add(r * BOARD_SIZE + c);
  }
  for (const r of [1, 5]) {
    for (const c of [1, 3, 5, 7]) add(r * BOARD_SIZE + c);
  }
  for (const c of [1, 2, 3, 4, 5, 6]) add(2 * BOARD_SIZE + c);
  for (const c of [0, 2, 3, 4, 5, 6]) add(4 * BOARD_SIZE + c);
  for (const c of [0, 1, 2, 3, 4, 5]) add(6 * BOARD_SIZE + c);

  return makeCustomState(
    levelId,
    coralCells,
    [
      { shape: 0, value: 1, color: 1, source: "dealt" }, // Polyp at (6, 6)
      { shape: 6, value: 1, color: 2, source: "dealt" }, // Block 2×2 fits nowhere
      null,
    ],
    {
      seed: 515,
      hearts: WORLD_HEARTS,
      tides: 0,
      streak: 3,
      emptyDrops: 1,
      fish: [0, 48],
      moves: 1,
      score: 500,
      ...overrides,
    },
  );
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    let r: number;
    [s, r] = nextRandom(s);
    return r;
  };
  return {
    next,
    int: (n: number) => Math.floor(next() * n),
    pick: <T,>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)],
  };
}

/** Generates a random settled board (no complete lines) at target coral density `fill`. */
function makeRandomSettledBoard(
  seed: number,
  fill: number,
  rocks: readonly number[],
): number[] {
  const r = makeRng(seed);
  const rockSet = new Set<number>(rocks);
  const board = Array<number>(BOARD_CELLS).fill(0);
  for (const idx of rocks) board[idx] = ROCK_VALUE;

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const idx = row * BOARD_SIZE + col;
      if (rockSet.has(idx)) continue;
      if (r.next() < fill) board[idx] = 1;
    }
  }

  // Break any accidentally completed row or column so the board is settled.
  for (let row = 0; row < BOARD_SIZE; row++) {
    const nonRocks: number[] = [];
    let full = true;
    for (let col = 0; col < BOARD_SIZE; col++) {
      const idx = row * BOARD_SIZE + col;
      if (rockSet.has(idx)) continue;
      nonRocks.push(idx);
      if (board[idx] === 0) full = false;
    }
    if (full && nonRocks.length > 0) {
      board[nonRocks[r.int(nonRocks.length)]] = 0;
    }
  }
  for (let col = 0; col < BOARD_SIZE; col++) {
    const nonRocks: number[] = [];
    let full = true;
    for (let row = 0; row < BOARD_SIZE; row++) {
      const idx = row * BOARD_SIZE + col;
      if (rockSet.has(idx)) continue;
      nonRocks.push(idx);
      if (board[idx] === 0) full = false;
    }
    if (full && nonRocks.length > 0) {
      board[nonRocks[r.int(nonRocks.length)]] = 0;
    }
  }

  return board;
}

describe("RB1.05 isolation, unwired guard and REEF_3D empty", () => {
  it("keeps every Reef play/ engine file pure and unwired, and leaves REEF_3D empty", () => {
    const playFiles = walkTsFiles(PLAY_DIR).filter((f) => path.basename(f) !== "choose.ts");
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
    for (const file of playFiles) {
      const src = readFileSync(file, "utf8");
      for (const pattern of forbidden) {
        expect(src, `${path.basename(file)} matched ${pattern}`).not.toMatch(pattern);
      }
    }

    const chooseSrc = readFileSync(path.join(PLAY_DIR, "choose.ts"), "utf8");
    expect(chooseSrc).toMatch(/REEF_3D[^=]*=\s*new Set(?:<[^>]+>)?\(\s*(?:\[\s*\])?\s*\)/);

    const appFiles = walkTsFiles(path.join(ROOT, "src")).filter(
      (f) => !f.startsWith(PLAY_DIR + path.sep),
    );
    for (const file of appFiles) {
      const src = readFileSync(file, "utf8");
      expect(src, path.relative(ROOT, file)).not.toMatch(/reef-builder\/play\/(?:engine3d|dealer)\b/);
    }
  });
});

describe("RB1.05 kind dealer (spec steps 1–5)", () => {
  it("proves trays that only fit when an earlier piece clears a line, and rejects unplaceable trays", () => {
    // Fill every cell except:
    //   row 0: (0,7) -> Polyp clears row 0 (opening all 8 cells in row 0)
    //   row 1: (1,7) -> Polyp clears row 1 (now rows 0 & 1 are BOTH empty, so Brain 2x3 fits!)
    //   rows 2..7: checkerboard open across ALL 8 columns so no column (including col 6 and col 7)
    //   is complete, no other row/col has fewer than 3 open cells, and no 2x2 or 2x3 fits anywhere.
    const open = new Set<number>([
      7, // (0,7): sole open cell in row 0
      15, // (1,7): sole open cell in row 1
    ]);
    for (let r = 2; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if ((r + c) % 2 === 0) open.add(r * BOARD_SIZE + c);
      }
    }
    const coral: number[] = [];
    for (let i = 0; i < BOARD_CELLS; i++) {
      if (!open.has(i)) coral.push(i);
    }
    const board = makeBoard(coral);

    // Order MUST place Polyp at (0,7) and Polyp at (1,7) BEFORE Brain 2x3 (shape 13) can fit!
    // Put Brain FIRST in tray to ensure DFS tries permutations.
    const tray: Reef3DTrayPiece[] = [
      { shape: 13, value: 1, color: 1, source: "dealt" }, // Brain 2x3 (doesn't fit initially!)
      { shape: 0, value: 1, color: 2, source: "dealt" }, // Polyp
      { shape: 0, value: 1, color: 3, source: "dealt" }, // Polyp
    ];
    expect(hasLegalReef3DMove(board, [tray[0]], [])).toBe(false);
    const proof = proveReef3DTray(board, tray, []);
    expect(proof.placeable).toBe(true);
    expect(proof.capped).toBe(false);
    expect(proof.triedPlacements).toBeGreaterThan(0);
    expect(proof.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_PLACEMENTS);

    // Replace one Polyp with a Block 2x2: placing the sole Polyp at (0,7) clears only row 0 (1 row tall),
    // or at (1,7) clears only row 1 (1 row tall); neither opens any 2x2 or 2x3 space anywhere!
    const impossible: Reef3DTrayPiece[] = [
      { shape: 13, value: 1, color: 1, source: "dealt" },
      { shape: 6, value: 1, color: 2, source: "dealt" },
      { shape: 0, value: 1, color: 3, source: "dealt" },
    ];
    const failProof = proveReef3DTray(board, impossible, []);
    expect(failProof.placeable).toBe(false);
    expect(failProof.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_PLACEMENTS);
  });

  it("enforces the 2,000 tried-placement cap per check and 24,000 cap across 12 draws", () => {
    // Checkerboard with NO 2x2 open spaces anywhere (32 open isolated 1x1 spaces, 0 full rows/cols):
    // [Polyp, Polyp, Block 2x2] has 32 * 31 = 992 -> with 32 open + two 1x1 pieces, let's make an
    // unsolvable tray that branches > 2,000 times:
    // Leave 40 open spaces with zero 2x3 open regions -> two Polyps + Brain 2x3 tries 40 * 39 = 1,560,
    // wait: with 48 open spaces and NO 2x3 block (e.g. coral at every (r % 2 === 0 && c % 3 === 0) plus a few more
    // so Brain 2x3 NEVER fits even after two Polyps, wait: 10 coral cells blocking every 2x3 = 54 open spaces ->
    // 54 * 53 = 2,862 > 2,000!).
    // Place coral at rows 1, 3, 5, 7 cols 2, 5 -> wait, Brain is 2 rows x 3 cols:
    // Blocking (r, c) where r in {1, 3, 5, 7} and c in {1, 4, 7} leaves max 1x2 empty strips vertically?
    // Let's check: any 2x3 rectangle spans 2 consecutive rows (must hit one of {1,3,5,7}) and 3 consecutive cols
    // (must hit one of {1,4,7})! So ALL 12 cells {(1,1),(1,4),(1,7),(3,1),(3,4),(3,7),(5,1),(5,4),(5,7),(7,1),(7,4),(7,7)}
    // block EVERY possible 2x3 Brain placement on the entire 8x8 board, leaving 52 open spaces!
    // No row has more than 3 coral, so placing 2 Polyps can NEVER clear any line -> 52 * 51 = 2,652 > 2,000!
    const blockers: number[] = [];
    for (const r of [1, 3, 5, 7]) {
      for (const c of [1, 4, 7]) blockers.push(r * BOARD_SIZE + c);
    }
    const board = makeBoard(blockers);
    // Use two distinct 1x1/1x2 shapes that fit everywhere while Brain 2x3 fits nowhere:
    // Polyp (shape 0, 52 spots) + Pair across (shape 1, ~40 spots) + Brain (shape 13, 0 spots)
    // Branching: 52 * 40 + 40 * 50 > 4,000 -> MUST hit the exact 2,000 cap!
    const tray: Reef3DTrayPiece[] = [
      { shape: 0, value: 1, color: 1, source: "dealt" },
      { shape: 1, value: 1, color: 2, source: "dealt" },
      { shape: 13, value: 1, color: 3, source: "dealt" },
    ];
    const proof = proveReef3DTray(board, tray, []);
    expect(proof.placeable).toBe(false);
    expect(proof.capped).toBe(true);
    expect(proof.triedPlacements).toBe(KIND_DEALER_MAX_PLACEMENTS);
  });

  it("retries up to 12 draws, falls back to three Polyps when >= 3 spaces are open, and reports full when < 3", () => {
    // Pure checkerboard: 32 isolated open spaces (4 per row and 4 per col, zero adjacent open pairs).
    // Placing 1..3 Polyps can never clear any row or column (leaves >= 1 open in every line), so NO shape
    // other than Polyp can ever fit. Any draw containing a non-Polyp fails proof -> exhausts all 12 draws
    // and triggers the 3-Polyp fallback!
    const checker = Array.from({ length: BOARD_CELLS }, (_, i) => {
      const r = Math.floor(i / BOARD_SIZE);
      const c = i % BOARD_SIZE;
      return (r + c) % 2 === 0 ? 0 : 1;
    });

    const dealFallback = dealKindReef3DTray(checker, 12345, 14, []);
    expect(dealFallback.kind).toBe("dealt");
    if (dealFallback.kind === "dealt") {
      expect(dealFallback.draws).toBe(KIND_DEALER_MAX_DRAWS);
      expect(dealFallback.fallback).toBe(true);
      expect(dealFallback.pieces.map((p) => p.shape)).toEqual([POLYP_INDEX, POLYP_INDEX, POLYP_INDEX]);
      expect(dealFallback.pieces.map((p) => p.color)).toEqual([1, 2, 3]);
      expect(dealFallback.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
    }

    // Determinism: exact same call gives exact same result
    expect(dealKindReef3DTray(checker, 12345, 14, [])).toEqual(dealFallback);

    // Fewer than 3 open spaces where nothing clears (0 open spaces -> definitely full; also 2 non-clearing
    // open spaces in a board with rocks where placing 1 Polyp cannot clear because the row/col still has the other
    // open cell, e.g. only (0,0) and (0,2) open in row 0, with col 0 having (1,0) ALSO open? That's 3 spaces.
    // With 2 open spaces in the SAME row (0,0) and (0,2), placing 2 Polyps DOES clear row 0;
    // with 1 open space at (0,0) on a board with 1 open space total, placing 1 Polyp clears row 0 & col 0;
    // with 0 open spaces, nothing can ever be placed -> ALWAYS returns kind: "full"!)
    const board0 = Array<number>(BOARD_CELLS).fill(1);
    const dealFull0 = dealKindReef3DTray(board0, 99, 14, []);
    expect(dealFull0.kind).toBe("full");
    expect(dealFull0.draws).toBe(KIND_DEALER_MAX_DRAWS);
    expect(dealFull0.triedPlacements).toBe(0);

    // Also test 2 open spaces when no 12-draw succeeds with pool that has no Polyps?
    // With 2 open spaces (0,0) and (0,2) and pool 14: any draw without 2 Polyps fails all 12 draws,
    // and since openSpaces === 2 < 3, step 5 reports kind: "full"!
    const board2 = Array<number>(BOARD_CELLS).fill(1);
    board2[0] = 0;
    board2[2] = 0;
    // Find a seed where none of the 12 draws contains two Polyps (almost every seed)
    const dealFull2 = dealKindReef3DTray(board2, 777, 14, []);
    expect(dealFull2.kind).toBe("full");
    expect(dealFull2.draws).toBe(KIND_DEALER_MAX_DRAWS);
    expect(dealFull2.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
  });

  it("deals zero unplaceable trays at deal time across 300 random crowded reefs and guarantees post-tide fit", () => {
    const rockLayouts: readonly (readonly number[])[] = [
      [],
      reef3DLevel("w4-1")!.rocks,
      reef3DLevel("w5-1")!.rocks,
      reef3DLevel("w6-1")!.rocks,
    ];
    let maxTriedSeen = 0;
    let totalDeals = 0;
    let totalForcedTides = 0;

    for (let i = 0; i < 300; i++) {
      const rocks = rockLayouts[i % rockLayouts.length];
      const fill = 0.25 + (i % 6) * 0.1; // 25%..75% full
      const pool = 7 + (i % 8); // pools 7..14
      const board = makeRandomSettledBoard(2026 + i * 7919, fill, rocks);
      const openSpaces = board.filter((v) => v === 0).length;

      const dealt = dealKindReef3DTray(board, 9000 + i * 31, pool, rocks);
      expect(dealt.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
      if (dealt.triedPlacements > maxTriedSeen) maxTriedSeen = dealt.triedPlacements;

      if (dealt.kind === "dealt") {
        totalDeals++;
        // Every dealt tray is proved placeable (at least one coral fits right now!)
        expect(hasLegalReef3DMove(board, dealt.pieces, rocks)).toBe(true);
        expect(proveReef3DTray(board, dealt.pieces, rocks).placeable).toBe(true);
      } else {
        expect(openSpaces).toBeLessThan(TRAY_SIZE);
      }

      // Forced tide on this random reef: washing 3 fullest rows MUST always yield a kind tray that fits!
      const appearance = board.map((v, idx) => (v > 0 ? (idx + v) % 4 : -1));
      const washed = washFullestRows(board, appearance, [], rocks);
      const postTide = dealKindReef3DTray(washed.board, 50000 + i * 17, pool, rocks);
      expect(postTide.kind).toBe("dealt");
      if (postTide.kind === "dealt") {
        expect(hasLegalReef3DMove(washed.board, postTide.pieces, rocks)).toBe(true);
        expect(proveReef3DTray(washed.board, postTide.pieces, rocks).placeable).toBe(true);
        expect(postTide.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
      }
      totalForcedTides++;
    }

    expect(totalDeals).toBeGreaterThan(250);
    expect(totalForcedTides).toBe(300);
    expect(maxTriedSeen).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
  });
});

describe("RB1.05 hearts, dimmed corals, tides, endings, stars and Free Play Finish", () => {
  it("flags unplaceable tray corals as dimmed while another still fits (no tide) and floats them home if dropped", () => {
    // Checkerboard with open spaces at (0,1), (0,3), (0,5), (0,7)... no 2x2 open space anywhere,
    // so Block 2x2 (slot 1) fits nowhere while Polyp (slot 0) fits!
    const coralCells: number[] = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if ((r + c) % 2 === 0) coralCells.push(r * BOARD_SIZE + c);
      }
    }
    const state = makeCustomState("w1-1", coralCells, [
      { shape: 0, value: 1, color: 1, source: "dealt" }, // Polyp fits
      { shape: 6, value: 1, color: 2, source: "dealt" }, // Block 2x2 dimmed
      null,
    ]);
    expect(validReef3DState(state)).toBe(true);
    expect(dimmedTraySlots(state)).toEqual([false, true, false]);

    let rt = resumeReef3DRuntime(state);
    expect(reef3DDisplay(rt).dimmed).toEqual([false, true, false]);
    expect(isReef3DInputLocked(rt)).toBe(false);

    // Dimmed coral can still be picked up and dropped -> floats home over 90 ms, no tide, round unchanged
    const picked = reduceReef3DRuntime(rt, { type: "pick", slot: 1 });
    expect(picked.events).toEqual([{ kind: "pick", at: 0, slot: 1 }]);
    const dropped = reduceReef3DRuntime(picked.state, { type: "place", slot: 1, row: 0, col: 0 });
    expect(dropped.state.round).toBe(state);
    expect(dropped.state.round.tides).toBe(0);
    expect(dropped.state.round.hearts).toBe(WORLD_HEARTS);
    expect(dropped.events).toEqual([
      { kind: "float-home-start", at: 0, slot: 1, durationMs: REEF_3D_FLOAT_HOME_MS },
    ]);
    expect(isReef3DInputLocked(dropped.state)).toBe(false);

    // Finishes floating home at exact 90 ms
    const at89 = stepReef3DRuntime(dropped.state, 89);
    expect(at89.state.timeline.floatHomes).toHaveLength(1);
    const at90 = stepReef3DRuntime(at89.state, 1);
    expect(at90.state.timeline.floatHomes).toEqual([]);
    expect(at90.events).toEqual([{ kind: "float-home-done", at: 90, slot: 1 }]);
  });

  it("runs exact 0.6 s hold + 0.9 s tide (1.5 s lock), settles round immediately, preserves goals, and waits indefinitely", () => {
    const pre = makeForcedFullReefState("w4-1", {
      lines: 4,
      rescued: 3,
      score: 1200,
      moves: 10,
      streak: 4,
      emptyDrops: 1,
      hearts: WORLD_HEARTS,
      tides: 0,
      fish: [0, 48], // row 0 stays, row 6 (washed) swims off uncounted
    });
    expect(validReef3DState(pre)).toBe(true);
    let rt = resumeReef3DRuntime(pre);

    const dropped = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 });
    rt = dropped.state;

    // Saved round is ALWAYS valid immediately at the drop!
    expect(validReef3DState(rt.round)).toBe(true);
    expect(rt.round.status).toBe("playing");
    expect(rt.round.hearts).toBe(WORLD_HEARTS - 1);
    expect(rt.round.tides).toBe(1);
    expect(rt.round.streak).toBe(0);
    expect(rt.round.emptyDrops).toBe(0);
    expect(rt.round.lines).toBe(4);
    expect(rt.round.rescued).toBe(3); // washed fish at 48 NOT counted
    expect(rt.round.fish).toEqual([0]);
    expect(rt.round.moves).toBe(11);
    expect(rt.round.score).toBe(1200 + 10 + 3 * 40); // Polyp drop points kept, tide untouched
    // Rocks in W4-1 stay intact
    expect(rt.round.board[18]).toBe(ROCK_VALUE);
    expect(rt.round.board[45]).toBe(ROCK_VALUE);
    // Fresh kind tray after tide ALWAYS has a legal move
    expect(hasLegalReef3DMove(rt.round.board, rt.round.pieces, rt.round.rules.rocks)).toBe(true);

    // During 0.6 s hold: locked, display shows pre-tide reef + dimmed tray + pre-tide hearts & streak
    expect(isReef3DInputLocked(rt)).toBe(true);
    expect(rt.timeline.stage.kind).toBe("tide");
    const holdDisp = reef3DDisplay(rt);
    expect(holdDisp.locked).toBe(true);
    expect(holdDisp.hearts).toBe(WORLD_HEARTS);
    expect(holdDisp.streak).toBe(4);
    expect(holdDisp.dimmed).toEqual([false, true, false]);
    expect(holdDisp.board[54]).toBe(1); // the Polyp just placed on (6,6) is visible before wash!
    expect(holdDisp.washingRows).toEqual([]);

    // Input is ignored during hold
    const blockedHold = reduceReef3DRuntime(rt, { type: "pick", slot: 0 });
    expect(blockedHold.state).toBe(rt);
    expect(blockedHold.events).toEqual([]);

    // At 599 ms: still holding
    const at599 = stepReef3DRuntime(rt, REEF_3D_TIDE_HOLD_MS - 1);
    expect(at599.state.timeline.stage.kind === "tide" && at599.state.timeline.stage.phase).toBe("hold");
    expect(isReef3DInputLocked(at599.state)).toBe(true);

    // At 600 ms: transitions to 0.9 s wash
    const at600 = stepReef3DRuntime(at599.state, 1);
    expect(at600.events).toEqual([
      {
        kind: "tide-wash-start",
        at: REEF_3D_TIDE_HOLD_MS,
        durationMs: REEF_3D_TIDE_WASH_MS,
        washedRows: [6, 4, 2],
        hearts: WORLD_HEARTS - 1,
        tides: 1,
      },
    ]);
    const washDisp = reef3DDisplay(at600.state);
    expect(washDisp.locked).toBe(true);
    expect(washDisp.hearts).toBe(WORLD_HEARTS - 1);
    expect(washDisp.streak).toBe(0);
    expect(washDisp.washingRows).toEqual([6, 4, 2]);

    // Input is ignored during wash
    expect(reduceReef3DRuntime(at600.state, { type: "place", slot: 0, row: 2, col: 0 }).state).toBe(at600.state);

    // At 1499 ms: still washing and locked
    const at1499 = stepReef3DRuntime(at600.state, REEF_3D_TIDE_WASH_MS - 1);
    expect(isReef3DInputLocked(at1499.state)).toBe(true);

    // At 1500 ms: tide finishes, unlocked immediately, tray buds for 150 ms
    const at1500 = stepReef3DRuntime(at1499.state, 1);
    expect(isReef3DInputLocked(at1500.state)).toBe(false);
    expect(at1500.state.timeline.stage).toEqual({ kind: "playing" });
    expect(at1500.state.timeline.trayBud).toEqual({
      remainingMs: REEF_3D_TRAY_BUD_MS,
      durationMs: REEF_3D_TRAY_BUD_MS,
    });
    expect(at1500.events).toEqual([
      { kind: "tide-done", at: REEF_3D_TIDE_LOCK_MS },
      { kind: "tray-bud-start", at: REEF_3D_TIDE_LOCK_MS, durationMs: REEF_3D_TRAY_BUD_MS },
    ]);

    // Waits indefinitely after tray bud finishes: stepping 60 s leaves round untouched
    const afterWait = stepReef3DRuntime(at1500.state, 60_000);
    expect(afterWait.state.round).toEqual(at1500.state.round);
    expect(afterWait.state.timeline.stage).toEqual({ kind: "playing" });
    expect(afterWait.events).toEqual([{ kind: "tray-bud-done", at: REEF_3D_TIDE_LOCK_MS + REEF_3D_TRAY_BUD_MS }]);
  });

  it("runs exact 0.6 s hold + 1.0 s settle (1.6 s lock) when out of hearts (0 stars, Free Play keeps score)", () => {
    for (const levelId of ["w1-1", "endless"] as const) {
      const pre = makeForcedFullReefState(levelId, {
        hearts: 1,
        tides: WORLD_HEARTS - 1,
        streak: 0,
        emptyDrops: 0,
        score: 880,
      });
      expect(validReef3DState(pre)).toBe(true);
      let rt = resumeReef3DRuntime(pre);

      const dropped = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 });
      rt = dropped.state;
      expect(validReef3DState(rt.round)).toBe(true);
      expect(rt.round.status).toBe("over");
      expect(rt.round.hearts).toBe(0);
      expect(rt.round.score).toBe(890);

      // Fixed result available immediately on `round` for `onEnd`, but result card waits 1.6 s!
      expect(reef3DResult(rt.round)?.outcome).toBe("game-over");
      expect(reef3DResult(rt.round)?.stars).toBe(0);
      expect(reef3DResult(rt.round)?.score).toBe(890);
      expect(reef3DResultReady(rt)).toBeNull();
      expect(isReef3DInputLocked(rt)).toBe(true);

      // Hold phase shows 1 heart & dimmed tray until 600 ms
      expect(reef3DDisplay(rt).hearts).toBe(1);
      const at599 = stepReef3DRuntime(rt, REEF_3D_OVER_HOLD_MS - 1);
      expect(reef3DResultReady(at599.state)).toBeNull();
      const at600 = stepReef3DRuntime(at599.state, 1);
      expect(at600.events).toEqual([
        { kind: "over-settle-start", at: REEF_3D_OVER_HOLD_MS, durationMs: REEF_3D_OVER_SETTLE_MS },
      ]);
      expect(reef3DDisplay(at600.state).hearts).toBe(0);
      expect(isReef3DInputLocked(at600.state)).toBe(true);

      // Still locked at 1599 ms, finishes at 1600 ms
      const at1599 = stepReef3DRuntime(at600.state, REEF_3D_OVER_SETTLE_MS - 1);
      expect(reef3DResultReady(at1599.state)).toBeNull();
      const at1600 = stepReef3DRuntime(at1599.state, 1);
      expect(at1600.state.timeline.stage).toEqual({ kind: "ended", reason: "over" });
      expect(reef3DResultReady(at1600.state)).toEqual({
        cleared: false,
        outcome: "game-over",
        stars: 0,
        score: 890,
        facts: { fish: 0 },
        detail: "0 lines · 0 fish · 2 moves",
      });
      expect(at1600.events).toEqual([
        {
          kind: "result-ready",
          at: REEF_3D_OVER_LOCK_MS,
          reason: "over",
          result: reef3DResultReady(at1600.state)!,
        },
      ]);
    }
  });

  it("runs exact 1.2 s win lock and awards 3 / 2 / 1 stars for 0 / 1 / >=2 tides", () => {
    const cases: readonly { tides: number; helper: boolean; expectedStars: 1 | 2 | 3 }[] = [
      { tides: 0, helper: false, expectedStars: 3 },
      { tides: 1, helper: false, expectedStars: 2 },
      { tides: 2, helper: false, expectedStars: 1 },
      { tides: 3, helper: true, expectedStars: 1 },
      { tides: 4, helper: true, expectedStars: 1 },
    ];

    for (const c of cases) {
      const maxHearts = c.helper ? HELPER_HEARTS : WORLD_HEARTS;
      const state = makeCustomState(
        "w1-1",
        [0, 1, 2, 3, 4, 5, 6],
        [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
        {
          lines: 2, // W1-1 target is 3
          tides: c.tides,
          helper: c.helper,
          helped: c.helper,
          hearts: maxHearts - c.tides,
        },
      );
      expect(validReef3DState(state)).toBe(true);
      let rt = resumeReef3DRuntime(state);

      const won = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 7 });
      rt = won.state;
      expect(validReef3DState(rt.round)).toBe(true);
      expect(rt.round.status).toBe("cleared");
      expect(isReef3DInputLocked(rt)).toBe(true);
      expect(reef3DResultReady(rt)).toBeNull();
      expect(reef3DResult(rt.round)?.stars).toBe(c.expectedStars);

      // Input ignored during 1.2 s win lock
      expect(reduceReef3DRuntime(rt, { type: "pick", slot: 0 }).state).toBe(rt);

      const at1199 = stepReef3DRuntime(rt, REEF_3D_WIN_LOCK_MS - 1);
      expect(reef3DResultReady(at1199.state)).toBeNull();
      const at1200 = stepReef3DRuntime(at1199.state, 1);
      expect(at1200.state.timeline.stage).toEqual({ kind: "ended", reason: "cleared" });
      expect(reef3DResultReady(at1200.state)?.stars).toBe(c.expectedStars);
      expect(at1200.events.some((e) => e.kind === "result-ready" && e.at === REEF_3D_WIN_LOCK_MS)).toBe(true);
    }
  });

  it("Free Play Finish ends immediately when idle and waits for any clear in flight (normal or Clean Reef)", () => {
    // 1. Immediate when no clear is in flight
    let rt = createReef3DRuntime("endless", 10, false);
    const p = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 0 }).state;
    const fin = reduceReef3DRuntime(p, { type: "finish" });
    expect(validReef3DState(fin.state.round)).toBe(true);
    expect(fin.state.round.status).toBe("stopped");
    expect(fin.state.timeline.stage).toEqual({ kind: "ended", reason: "stopped" });
    expect(reef3DResultReady(fin.state)?.stars).toBe(0);
    expect(reef3DResultReady(fin.state)?.score).toBe(fin.state.round.score);

    // 2. Clear in flight (750 ms): Finish tapped at +200 ms -> waits 550 ms, keeps score, 0 stars
    const preClear = makeCustomState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6, 56],
      [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 0, value: 1, color: 2, source: "dealt" },
        null,
      ],
      { fish: [56], moves: 1 },
    );
    let rtClear = resumeReef3DRuntime(preClear);
    rtClear = reduceReef3DRuntime(rtClear, { type: "place", slot: 0, row: 0, col: 7 }).state;
    expect(rtClear.timeline.clear?.remainingMs).toBe(REEF_3D_CLEAR_MS);
    rtClear = stepReef3DRuntime(rtClear, 200).state;
    expect(rtClear.timeline.clear?.remainingMs).toBe(550);

    const finMid = reduceReef3DRuntime(rtClear, { type: "finish" });
    expect(validReef3DState(finMid.state.round)).toBe(true);
    expect(finMid.state.round.status).toBe("stopped");
    expect(isReef3DInputLocked(finMid.state)).toBe(true);
    expect(reef3DResultReady(finMid.state)).toBeNull();
    // Cannot drop another piece while waiting for Finish's clear in flight
    expect(reduceReef3DRuntime(finMid.state, { type: "place", slot: 1, row: 3, col: 3 }).state).toBe(finMid.state);

    const at549 = stepReef3DRuntime(finMid.state, 549);
    expect(reef3DResultReady(at549.state)).toBeNull();
    const at550 = stepReef3DRuntime(at549.state, 1);
    expect(at550.state.timeline.stage).toEqual({ kind: "ended", reason: "stopped" });
    expect(reef3DResultReady(at550.state)?.stars).toBe(0);
    expect(reef3DResultReady(at550.state)?.score).toBe(finMid.state.round.score);

    // 3. Clean Reef clear in flight (1200 ms): waits full Clean Reef duration
    const preClean = makeCustomState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { fish: [0], moves: 1 },
    );
    let rtClean = resumeReef3DRuntime(preClean);
    rtClean = reduceReef3DRuntime(rtClean, { type: "place", slot: 0, row: 0, col: 7 }).state;
    expect(rtClean.timeline.clear?.remainingMs).toBe(REEF_3D_CLEAN_REEF_MS);
    const finClean = reduceReef3DRuntime(rtClean, { type: "finish" }).state;
    expect(reef3DResultReady(stepReef3DRuntime(finClean, REEF_3D_CLEAN_REEF_MS - 1).state)).toBeNull();
    const doneClean = stepReef3DRuntime(finClean, REEF_3D_CLEAN_REEF_MS).state;
    expect(reef3DResultReady(doneClean)?.score).toBe(10 + 80 + 50 + 400);

    // 4. Finish is ignored on world levels
    const w1 = createReef3DRuntime("w1-1", 10, false);
    expect(reduceReef3DRuntime(w1, { type: "finish" }).state).toBe(w1);
  });
});

describe("RB1.05 zero-lockout animations and Pause rules", () => {
  it("allows immediate pick-up and placement during clears (into sparkling spaces), 150 ms tray bud, and 90 ms float home", () => {
    // 1. Opening 150 ms tray bud has zero lockout: place at t = 0 ms!
    let rt = createReef3DRuntime("w1-1", 42, false);
    expect(rt.timeline.trayBud?.remainingMs).toBe(REEF_3D_TRAY_BUD_MS);
    expect(isReef3DInputLocked(rt)).toBe(false);
    const placed0 = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 0 });
    expect(placed0.state.round.moves).toBe(1);
    expect(placed0.state.timeline.trayBud?.remainingMs).toBe(REEF_3D_TRAY_BUD_MS);

    // 2. Drop during a clear directly into a sparkling space that just cleared!
    const preClear = makeCustomState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6, 56],
      [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 0, value: 1, color: 2, source: "dealt" },
        { shape: 0, value: 1, color: 3, source: "dealt" },
      ],
      { fish: [56], moves: 1 },
    );
    rt = resumeReef3DRuntime(preClear);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 7 }).state;
    expect(rt.timeline.clear?.cells).toContain(3);
    expect(rt.timeline.clear?.remainingMs).toBe(REEF_3D_CLEAR_MS);
    expect(isReef3DInputLocked(rt)).toBe(false);

    // Advance 50 ms (still 700 ms of clear sparkle left) and drop slot 1 directly into sparkling cell (0,3)=3!
    rt = stepReef3DRuntime(rt, 50).state;
    const dropSparkle = reduceReef3DRuntime(rt, { type: "place", slot: 1, row: 0, col: 3 });
    expect(dropSparkle.state.round.board[3]).toBe(1);
    expect(dropSparkle.state.round.moves).toBe(3);
    expect(validReef3DState(dropSparkle.state.round)).toBe(true);

    // 3. Bad drop starts 90 ms float home with zero lockout: pick & place another slot at +20 ms!
    const bad = reduceReef3DRuntime(dropSparkle.state, { type: "place", slot: 2, row: 0, col: 3 }); // occupied!
    expect(bad.state.timeline.floatHomes).toEqual([
      { slot: 2, remainingMs: REEF_3D_FLOAT_HOME_MS, durationMs: REEF_3D_FLOAT_HOME_MS },
    ]);
    expect(isReef3DInputLocked(bad.state)).toBe(false);

    // At +20 ms (70 ms left on slot 2's float home), re-picking slot 2 succeeds immediately!
    const at20 = stepReef3DRuntime(bad.state, 20).state;
    expect(at20.timeline.floatHomes[0].remainingMs).toBe(70);
    const repicked = reduceReef3DRuntime(at20, { type: "pick", slot: 2 });
    expect(repicked.state.timeline.drag).toEqual({ slot: 2, helper: false });
    expect(repicked.state.timeline.floatHomes).toEqual([]);
    const placedRefill = reduceReef3DRuntime(repicked.state, { type: "place", slot: 2, row: 1, col: 0 });
    expect(placedRefill.state.round.moves).toBe(4);
    expect(placedRefill.state.timeline.trayBud?.remainingMs).toBe(REEF_3D_TRAY_BUD_MS);
    expect(validReef3DState(placedRefill.state.round)).toBe(true);
  });

  it("Pause freezes every timer identically, cancels an active drag, and lets an in-progress 90 ms float home finish", () => {
    // A. Pause during 90 ms float home + active clear + tray bud:
    // float home finishes going home while clear and trayBud stay completely frozen!
    const pre = makeCustomState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6, 56],
      [
        { shape: 0, value: 1, color: 1, source: "dealt" },
        { shape: 0, value: 1, color: 2, source: "dealt" },
        null,
      ],
      { fish: [56], moves: 1 },
    );
    let rt = resumeReef3DRuntime(pre);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 7 }).state; // starts 750 ms clear
    rt = stepReef3DRuntime(rt, 100).state; // clear has 650 ms left
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 1, row: 7, col: 0 }).state; // blocked by 56 -> 90 ms float home
    rt = stepReef3DRuntime(rt, 30).state; // clear has 620 ms left; float home has 60 ms left

    // Open Pause mid-float-home
    const paused = reduceReef3DRuntime(rt, { type: "pause" });
    expect(paused.state.timeline.paused).toBe(true);
    expect(paused.events).toEqual([{ kind: "paused", at: 130 }]);

    // Step 59 ms while paused: clear still frozen at 620 ms, float home at 1 ms
    const p59 = stepReef3DRuntime(paused.state, 59);
    expect(p59.state.timeline.playTimeMs).toBe(130);
    expect(p59.state.timeline.clear?.remainingMs).toBe(620);
    expect(p59.state.timeline.floatHomes).toEqual([{ slot: 1, remainingMs: 1, durationMs: 90 }]);

    // Step 1 ms: float home completes cleanly even while paused! Clear STILL frozen at 620 ms!
    const p60 = stepReef3DRuntime(p59.state, 1);
    expect(p60.state.timeline.floatHomes).toEqual([]);
    expect(p60.events).toEqual([{ kind: "float-home-done", at: 130, slot: 1 }]);
    expect(p60.state.timeline.clear?.remainingMs).toBe(620);

    // Step another 10,000 ms while paused: absolutely nothing changes
    const p10k = stepReef3DRuntime(p60.state, 10_000);
    expect(p10k.state).toBe(p60.state);
    expect(p10k.events).toEqual([]);

    // Resume: immediate play (no countdown), clear finishes after exact remaining 620 ms
    const resumed = reduceReef3DRuntime(p10k.state, { type: "resume" }).state;
    expect(resumed.timeline.paused).toBe(false);
    expect(stepReef3DRuntime(resumed, 619).state.timeline.clear?.remainingMs).toBe(1);
    const clearDone = stepReef3DRuntime(resumed, 620);
    expect(clearDone.state.timeline.clear).toBeNull();
    expect(clearDone.events).toEqual([{ kind: "clear-done", at: 750 }]);

    // B. Pause during active drag cancels the drag and floats the coral home (finishes while paused)
    const picked = reduceReef3DRuntime(clearDone.state, { type: "pick", slot: 1 }).state;
    expect(picked.timeline.drag).toEqual({ slot: 1, helper: false });
    const pausedDrag = reduceReef3DRuntime(picked, { type: "pause" });
    expect(pausedDrag.state.timeline.drag).toBeNull();
    expect(pausedDrag.state.timeline.floatHomes).toEqual([
      { slot: 1, remainingMs: REEF_3D_FLOAT_HOME_MS, durationMs: REEF_3D_FLOAT_HOME_MS },
    ]);
    expect(pausedDrag.events.map((e) => e.kind)).toEqual(["drag-cancelled", "float-home-start", "paused"]);
    const dragHomeDone = stepReef3DRuntime(pausedDrag.state, REEF_3D_FLOAT_HOME_MS);
    expect(dragHomeDone.state.timeline.floatHomes).toEqual([]);
    expect(dragHomeDone.events).toEqual([{ kind: "float-home-done", at: 750, slot: 1 }]);

    // C. Pause during a tide lock and during a win ending freezes them identically to never pausing
    const full = makeForcedFullReefState("w1-1");
    let noPause = resumeReef3DRuntime(full);
    noPause = reduceReef3DRuntime(noPause, { type: "place", slot: 0, row: 6, col: 6 }).state;
    let withPause = noPause;

    noPause = stepReef3DRuntime(noPause, REEF_3D_TIDE_LOCK_MS).state;

    withPause = stepReef3DRuntime(withPause, 300).state;
    withPause = reduceReef3DRuntime(withPause, { type: "pause" }).state;
    withPause = stepReef3DRuntime(withPause, 25_000).state; // frozen for 25 s!
    withPause = reduceReef3DRuntime(withPause, { type: "resume" }).state;
    withPause = stepReef3DRuntime(withPause, 700).state; // mid-wash
    withPause = reduceReef3DRuntime(withPause, { type: "pause" }).state;
    withPause = stepReef3DRuntime(withPause, 8_000).state; // frozen again!
    withPause = reduceReef3DRuntime(withPause, { type: "resume" }).state;
    withPause = stepReef3DRuntime(withPause, 500).state; // exact remaining 500 ms

    expect(withPause).toEqual(noPause);
  });
});

describe("RB1.05 Helper forgiving drop and mid-round toggle", () => {
  it("searches only the 8 adjacent spots around a blocked on-board spot, picks nearest Euclidean, breaks ties larger r then smaller c, never reaches > 0.5 off board", () => {
    const polyp: Reef3DTrayPiece = { shape: 0, value: 1, color: 1, source: "dealt" };
    const block: Reef3DTrayPiece = { shape: 6, value: 1, color: 2, source: "dealt" };

    // 1. Exact integer tie at blocked (3,3): 4 orthogonal neighbors equidistant (distSq = 1)
    // Order by tie-break (larger r, then smaller c): (4,3) > (3,2) > (3,4) > (2,3)
    const center = 3 * BOARD_SIZE + 3;
    const s1 = makeCustomState("endless", [center], [polyp, null, null], { helper: true });
    expect(resolveDropSpot(s1, polyp, 3, 3)).toEqual({ row: 4, col: 3, forgiven: true });
    // Helper OFF refuses the same blocked drop
    expect(resolveDropSpot({ ...s1, helper: false }, polyp, 3, 3)).toBeNull();

    // Block (4,3) -> (3,2) beats (3,4) and (2,3)
    const s2 = makeCustomState("endless", [center, 4 * 8 + 3], [polyp, null, null], { helper: true });
    expect(resolveDropSpot(s2, polyp, 3, 3)).toEqual({ row: 3, col: 2, forgiven: true });

    // Block (4,3) and (3,2) -> (3,4) beats (2,3)
    const s3 = makeCustomState("endless", [center, 4 * 8 + 3, 3 * 8 + 2], [polyp, null, null], { helper: true });
    expect(resolveDropSpot(s3, polyp, 3, 3)).toEqual({ row: 3, col: 4, forgiven: true });

    // Block all 4 orthogonal neighbors -> 4 diagonal neighbors equidistant (distSq = 2):
    // Tie-break: (4,2) > (4,4) > (2,2) > (2,4)
    const ortho = [center, 4 * 8 + 3, 3 * 8 + 2, 3 * 8 + 4, 2 * 8 + 3];
    const s4 = makeCustomState("endless", ortho, [polyp, null, null], { helper: true });
    expect(resolveDropSpot(s4, polyp, 3, 3)).toEqual({ row: 4, col: 2, forgiven: true });

    const s5 = makeCustomState("endless", [...ortho, 4 * 8 + 2], [polyp, null, null], { helper: true });
    expect(resolveDropSpot(s5, polyp, 3, 3)).toEqual({ row: 4, col: 4, forgiven: true });

    const s6 = makeCustomState("endless", [...ortho, 4 * 8 + 2, 4 * 8 + 4], [polyp, null, null], { helper: true });
    expect(resolveDropSpot(s6, polyp, 3, 3)).toEqual({ row: 2, col: 2, forgiven: true });

    // 2. Nearest Euclidean distance wins over tie-break: nudge toward (2, 3) at (2.6, 3.0)
    expect(resolveDropSpot(s1, polyp, 2.6, 3.0)).toEqual({ row: 2, col: 3, forgiven: true });
    // Nudge toward diagonal (2, 4) when orthogonal (2,3) & (3,4) are blocked:
    const sDiag = makeCustomState("endless", [center, 2 * 8 + 3, 3 * 8 + 4], [polyp, null, null], { helper: true });
    // At (2.6, 3.4): distSq to (2,4) = 0.6^2 + 0.6^2 = 0.72; distSq to (3,2) = 0.4^2 + 1.4^2 = 2.12;
    // distSq to (4,3) = 1.4^2 + 0.4^2 = 2.12 -> (2,4) is strictly closest!
    expect(resolveDropSpot(sDiag, polyp, 2.6, 3.4)).toEqual({ row: 2, col: 4, forgiven: true });

    // 3. IEEE-754 decimal tie check: at (2.1, 3.9), rounded is (2, 4). Block (2, 4) and (2, 5) and (1, 4),
    // leaving (2, 3) and (3, 4) both mathematically distSq = 0.1^2 + 0.9^2 = 0.82!
    // Larger row r=3 -> (3, 4) MUST win!
    const sFloatTie = makeCustomState(
      "endless",
      [2 * 8 + 4, 2 * 8 + 5, 1 * 8 + 4, 1 * 8 + 3, 1 * 8 + 5, 3 * 8 + 5],
      [polyp, null, null],
      { helper: true },
    );
    expect(resolveDropSpot(sFloatTie, polyp, 2.1, 3.9)).toEqual({ row: 3, col: 4, forgiven: true });

    // 4. Searches ONLY the 8 adjacent spots: when all 9 spots in the 3x3 block around (3,3) are blocked,
    // even though (3,5) is open 2 spaces away, Helper returns null!
    const block3x3: number[] = [];
    for (let r = 2; r <= 4; r++) {
      for (let c = 2; c <= 4; c++) block3x3.push(r * 8 + c);
    }
    const sBlocked9 = makeCustomState("endless", block3x3, [polyp, null, null], { helper: true });
    expect(resolveDropSpot(sBlocked9, polyp, 3.4, 3.4)).toBeNull();

    // 5. Never reaches more than 0.5 space off any board edge, Helper or not!
    const sEdge = makeCustomState("endless", [0], [polyp, block, null], { helper: true });
    // (-0.5, 0) rounds to (0,0) on board -> distSq to (0,1) is 0.5^2+1^2=1.25 < distSq to (1,0)=1.5^2=2.25 -> (0,1) wins!
    expect(resolveDropSpot(sEdge, polyp, -0.5, 0)).toEqual({ row: 0, col: 1, forgiven: true });
    expect(resolveDropSpot(sEdge, polyp, -0.5001, 0)).toBeNull(); // > 0.5 off top -> refused!
    expect(resolveDropSpot(sEdge, polyp, 0, -0.5001)).toBeNull(); // > 0.5 off left -> refused!
    expect(resolveDropSpot(sEdge, polyp, 7.5001, 0)).toBeNull(); // > 0.5 off bottom -> refused!
    expect(resolveDropSpot(sEdge, polyp, 0, 7.5001)).toBeNull(); // > 0.5 off right -> refused!
    // Block 2x2 maxValid is 6: 6.5001 is > 0.5 off right/bottom edge -> refused!
    expect(resolveDropSpot(sEdge, block, 6.5001, 0)).toBeNull();
    expect(resolveDropSpot(sEdge, block, 0, 6.5001)).toBeNull();

    // 6. Preview and reducer agree on a forgiving drop
    const preview = previewReef3DPlacement(s1, polyp, 2.6, 3.0);
    expect(preview).not.toBeNull();
    expect(preview!.row).toBe(2);
    expect(preview!.col).toBe(3);
    expect(preview!.forgiven).toBe(true);
    const after = reduceReef3D(s1, { type: "place", slot: 0, row: 2.6, col: 3.0 });
    expect(after.board).toEqual(preview!.nextBoard);
    expect(validReef3DState(after)).toBe(true);
  });

  it("mid-round Helper keeps spent tides, adds 2 hearts on ON, ends out of hearts immediately when OFF with >= 3 tides, and latches helped", () => {
    // Start Helper OFF with 2 spent tides (1 heart left)
    let state = makeCustomState(
      "w1-1",
      [0],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { helper: false, helped: false, tides: 2, hearts: 1 },
    );
    expect(validReef3DState(state)).toBe(true);

    // Turn Helper ON -> +2 hearts (1 -> 3), tides kept at 2, helped latched true
    state = applyReef3DHelper(state, true);
    expect(validReef3DState(state)).toBe(true);
    expect(state.helper).toBe(true);
    expect(state.helped).toBe(true);
    expect(state.tides).toBe(2);
    expect(state.hearts).toBe(3);

    // Turn Helper back OFF while tides === 2 (< 3) -> back to 1 heart, still playing, helped stays true!
    state = applyReef3DHelper(state, false);
    expect(validReef3DState(state)).toBe(true);
    expect(state.helper).toBe(false);
    expect(state.helped).toBe(true);
    expect(state.tides).toBe(2);
    expect(state.hearts).toBe(1);
    expect(state.status).toBe("playing");

    // With 3 tides spent (and 4 tides spent) under Helper -> turning OFF ends out of hearts at once!
    for (const spentTides of [3, 4]) {
      const s = makeCustomState(
        "w2-1",
        [0],
        [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
        { helper: true, helped: true, tides: spentTides, hearts: HELPER_HEARTS - spentTides },
      );
      expect(validReef3DState(s)).toBe(true);

      // Through runtime (including while paused from Pause sheet!)
      let rt = resumeReef3DRuntime(s);
      rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
      const off = reduceReef3DRuntime(rt, { type: "helper", enabled: false });
      expect(validReef3DState(off.state.round)).toBe(true);
      expect(off.state.round.status).toBe("over");
      expect(off.state.round.hearts).toBe(0);
      expect(off.state.round.tides).toBe(spentTides);
      expect(off.state.round.helper).toBe(false);
      expect(off.state.round.helped).toBe(true);
      expect(off.state.timeline.stage).toEqual({ kind: "ended", reason: "over" });
      expect(reef3DResultReady(off.state)?.outcome).toBe("game-over");
      expect(reef3DResultReady(off.state)?.stars).toBe(0);
    }
  });
});

describe("RB1.05 real determinism across time slicing", () => {
  type ScriptEntry = { readonly waitMs: number; readonly input: Reef3DRuntimeInput | null };
  type Slicer = (waitMs: number) => number[];

  const whole: Slicer = (w) => (w > 0 ? [w] : []);
  const oneMs: Slicer = (w) => Array<number>(w).fill(1);
  const boundarySlices = (seed: number): Slicer => {
    const r = makeRng(seed);
    const boundaries = [
      REEF_3D_FLOAT_HOME_MS,
      REEF_3D_TRAY_BUD_MS,
      REEF_3D_TIDE_HOLD_MS,
      REEF_3D_CLEAR_MS,
      REEF_3D_WIN_LOCK_MS,
      REEF_3D_TIDE_LOCK_MS,
      REEF_3D_OVER_LOCK_MS,
    ];
    const marks = [...new Set(boundaries.flatMap((b) => [b - 1, b, b + 1]))]
      .filter((m) => m > 0)
      .sort((a, b) => a - b);

    return (w) => {
      if (w <= 0) return [];
      const cuts: number[] = [];
      let pos = 0;
      for (const m of marks) {
        if (m > pos && m < w) {
          cuts.push(m - pos);
          pos = m;
        }
      }
      if (w > pos) cuts.push(w - pos);
      // Occasionally insert a 0 ms step to verify zero-length steps are no-ops
      if (r.next() < 0.3) cuts.splice(r.int(cuts.length + 1), 0, 0);
      return cuts;
    };
  };
  const randomSlices = (seed: number): Slicer => {
    const r = makeRng(seed);
    return (w) => {
      const cuts: number[] = [];
      let left = w;
      while (left > 0) {
        const chunk = r.next() < 0.1 ? 0 : Math.min(left, 1 + r.int(r.next() < 0.5 ? 50 : 500));
        cuts.push(chunk);
        left -= chunk;
      }
      return cuts;
    };
  };

  function runScript(
    initial: () => Reef3DRuntime,
    script: readonly ScriptEntry[],
    slice: Slicer,
  ): { readonly states: string[]; readonly events: Reef3DEvent[]; readonly invalid: number } {
    let rt = initial();
    const states: string[] = [];
    const events: Reef3DEvent[] = [];
    let invalid = validReef3DState(rt.round) ? 0 : 1;

    for (const { waitMs, input } of script) {
      for (const chunk of slice(waitMs)) {
        const stepped = stepReef3DRuntime(rt, chunk);
        rt = stepped.state;
        events.push(...stepped.events);
        if (!validReef3DState(rt.round)) invalid++;
      }
      if (input) {
        const reduced = reduceReef3DRuntime(rt, input);
        rt = reduced.state;
        events.push(...reduced.events);
        if (!validReef3DState(rt.round)) invalid++;
      }
      states.push(JSON.stringify(rt));
    }

    return { states, events, invalid };
  }

  it("produces identical round, timeline and events for one big step, 1 ms steps, random cuts and exact ±1 ms boundary cuts", () => {
    // Scenario 1: Tide hold (600 ms) + wash (900 ms = 1500 ms) + tray bud (150 ms) + bad drop float home (90 ms) +
    // Pause mid-float-home + Pause mid-tide + stray inputs during lock
    const tideScenario: ScriptEntry[] = [
      { waitMs: 0, input: { type: "pick", slot: 0 } },
      { waitMs: 25, input: { type: "place", slot: 0, row: 6, col: 6 } }, // triggers 1500 ms tide lock
      { waitMs: 300, input: { type: "pick", slot: 0 } }, // ignored during hold
      { waitMs: 0, input: { type: "pause" } },
      { waitMs: 120, input: { type: "resume" } },
      { waitMs: 400, input: { type: "place", slot: 0, row: 0, col: 0 } }, // crosses 600 ms hold->wash, ignored during wash
      { waitMs: 900, input: null }, // crosses 1500 ms tide-done + tray-bud-start + 100 ms into bud
      { waitMs: 100, input: { type: "place", slot: 0, row: -2, col: -2 } }, // bad drop -> 90 ms float home
      { waitMs: 30, input: { type: "pause" } }, // pause mid-float-home (60 ms left)
      { waitMs: 95, input: { type: "resume" } }, // float home finishes during pause
      { waitMs: 100, input: null },
    ];

    // Scenario 2: Out-of-hearts ending (600 ms hold + 1000 ms settle = 1600 ms) with Pause mid-settle
    const overScenario: ScriptEntry[] = [
      { waitMs: 0, input: { type: "place", slot: 0, row: 6, col: 6 } },
      { waitMs: 650, input: { type: "pick", slot: 0 } }, // crosses 600 ms hold->settle, ignored
      { waitMs: 0, input: { type: "pause" } },
      { waitMs: 200, input: { type: "resume" } },
      { waitMs: 1000, input: null }, // crosses 1600 ms result-ready
    ];

    // Scenario 3: Win ending (1200 ms) with clear (750 ms) inside it
    const winState = makeCustomState(
      "w1-1",
      [0, 1, 2, 3, 4, 5, 6, 56],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { lines: 2, fish: [56] },
    );
    const winScenario: ScriptEntry[] = [
      { waitMs: 0, input: { type: "place", slot: 0, row: 0, col: 7 } }, // clears row 0 (750 ms) & wins (1200 ms)
      { waitMs: 1300, input: null },
    ];

    // Scenario 4: Free Play clear-in-flight + Finish + Helper toggle
    const fpClearState = makeCustomState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6, 56],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { fish: [56], moves: 1 },
    );
    const finishScenario: ScriptEntry[] = [
      { waitMs: 0, input: { type: "helper", enabled: true } },
      { waitMs: 10, input: { type: "place", slot: 0, row: 0, col: 7 } }, // 750 ms clear
      { waitMs: 160, input: { type: "finish" } }, // 590 ms remaining
      { waitMs: 700, input: null }, // finishes at +590 ms
    ];

    const scenarios: readonly {
      name: string;
      initial: () => Reef3DRuntime;
      script: readonly ScriptEntry[];
    }[] = [
      { name: "tide+pause+floatHome", initial: () => resumeReef3DRuntime(makeForcedFullReefState("w4-1")), script: tideScenario },
      {
        name: "over+pause",
        initial: () => resumeReef3DRuntime(makeForcedFullReefState("w1-1", { hearts: 1, tides: 2 })),
        script: overScenario,
      },
      { name: "win+clear", initial: () => resumeReef3DRuntime(winState), script: winScenario },
      { name: "finish+clearInFlight", initial: () => resumeReef3DRuntime(fpClearState), script: finishScenario },
    ];

    for (const sc of scenarios) {
      const ref = runScript(sc.initial, sc.script, whole);
      expect(ref.invalid, `${sc.name} whole invalid`).toBe(0);
      expect(ref.events.length, `${sc.name} emitted events`).toBeGreaterThan(0);

      for (const [label, slicer] of [
        ["1ms steps", oneMs],
        ["random cuts", randomSlices(4242)],
        ["boundary ±1ms cuts", boundarySlices(9999)],
      ] as const) {
        const variant = runScript(sc.initial, sc.script, slicer);
        expect(variant.invalid, `${sc.name} ${label} invalid`).toBe(0);
        expect(variant.states, `${sc.name} ${label} states`).toEqual(ref.states);
        expect(variant.events, `${sc.name} ${label} events`).toEqual(ref.events);
      }
    }
  });
});

describe("RB1.05 seeded property test across all 48 levels and Free Play", () => {
  it("passes validReef3DState on every reachable round (including during and after every lock) and never triggers two tides without a drop", () => {
    let totalDrops = 0;
    let totalTides = 0;
    let totalWins = 0;
    let totalOvers = 0;
    let totalFinishes = 0;
    let totalRoundsChecked = 0;
    let invalidRounds = 0;

    const check = (rt: Reef3DRuntime) => {
      totalRoundsChecked++;
      if (!validReef3DState(rt.round)) invalidRounds++;
    };

    const configs: {
      level: (typeof ARCADE_LEVELS)[number] | "endless";
      seed: number;
      helper: boolean;
      maxDrops: number;
      useHint: boolean;
    }[] = [];

    for (let i = 0; i < ARCADE_LEVELS.length; i++) {
      const level = ARCADE_LEVELS[i];
      const useHint = level.index === 1 && (level.world === "w1" || level.world === "w3" || level.world === "w5");
      const pushOver = level.world === "w6" && level.index >= 5;
      configs.push({
        level,
        seed: 3000 + i * 41,
        helper: i % 3 === 0,
        maxDrops: useHint ? 70 : pushOver ? 110 : 25,
        useHint,
      });
    }
    for (let i = 0; i < 4; i++) {
      configs.push({ level: "endless", seed: 7000 + i * 83, helper: i % 2 === 1, maxDrops: 35, useHint: false });
    }

    for (const cfg of configs) {
      let rt = createReef3DRuntime(cfg.level, cfg.seed, cfg.helper);
      check(rt);
      const r = makeRng(cfg.seed ^ 0x517cc1b7);
      let lastTideMove = -1;

      for (let drop = 0; drop < cfg.maxDrops && rt.round.status === "playing"; drop++) {
        // Occasionally test a bad drop (float home) and Pause during float home
        if (drop === 3) {
          const validSlot = rt.round.pieces.findIndex((p) => p !== null);
          if (validSlot >= 0) {
            rt = reduceReef3DRuntime(rt, { type: "place", slot: validSlot, row: -2, col: -2 }).state;
            check(rt);
            rt = stepReef3DRuntime(rt, 45).state;
            rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
            rt = stepReef3DRuntime(rt, 60).state; // finishes float home while paused
            rt = reduceReef3DRuntime(rt, { type: "resume" }).state;
            check(rt);
          }
        }

        const moves = legalReef3DMoves(rt.round);
        expect(moves.length).toBeGreaterThan(0);
        const chosen = cfg.useHint ? (hintReef3DMove(rt.round) ?? moves[0]) : r.pick(moves);

        const prevTides = rt.round.tides;
        rt = reduceReef3DRuntime(rt, { type: "place", ...chosen }).state;
        check(rt);
        totalDrops++;

        // If a tide started, verify round validity DURING hold, DURING wash, and AFTER lock completes,
        // and verify moves strictly increased since any previous tide (never two tides without a drop!).
        if (rt.timeline.stage.kind === "tide") {
          totalTides++;
          expect(rt.round.tides).toBe(prevTides + 1);
          expect(rt.round.moves).toBeGreaterThan(lastTideMove);
          lastTideMove = rt.round.moves;

          // Step through hold & wash checking validReef3DState at every point
          rt = stepReef3DRuntime(rt, 300).state;
          check(rt);
          expect(isReef3DInputLocked(rt)).toBe(true);
          rt = stepReef3DRuntime(rt, 300).state; // hold -> wash at 600 ms
          check(rt);
          expect(isReef3DInputLocked(rt)).toBe(true);
          rt = stepReef3DRuntime(rt, 500).state;
          check(rt);
          rt = stepReef3DRuntime(rt, 400).state; // tide done at 1500 ms
          check(rt);
          expect(isReef3DInputLocked(rt)).toBe(false);
          // After a tide, a coral ALWAYS fits!
          expect(hasLegalReef3DMove(rt.round.board, rt.round.pieces, rt.round.rules.rocks)).toBe(true);
        } else if (rt.timeline.stage.kind === "ending") {
          // Verify validReef3DState during and after win / over ending lock
          rt = stepReef3DRuntime(rt, 600).state;
          check(rt);
          rt = stepReef3DRuntime(rt, 1000).state;
          check(rt);
          expect(rt.timeline.stage.kind).toBe("ended");
        } else {
          // Advance partial time so clears & tray buds overlap with drops
          rt = stepReef3DRuntime(rt, 75).state;
          check(rt);
        }
      }

      if (rt.round.status === "cleared") totalWins++;
      else if (rt.round.status === "over") totalOvers++;
      else if (cfg.level === "endless") {
        rt = reduceReef3DRuntime(rt, { type: "finish" }).state;
        check(rt);
        if (rt.timeline.stage.kind === "ending") {
          rt = stepReef3DRuntime(rt, rt.timeline.stage.remainingMs).state;
          check(rt);
        }
        expect(rt.timeline.stage).toEqual({ kind: "ended", reason: "stopped" });
        expect(reef3DResultReady(rt)?.stars).toBe(0);
        totalFinishes++;
      }
    }

    expect(invalidRounds).toBe(0);
    expect(totalRoundsChecked).toBeGreaterThan(2500);
    expect(totalDrops).toBeGreaterThan(1000);
    expect(totalTides).toBeGreaterThan(0);
    expect(totalWins).toBeGreaterThan(0);
    expect(totalOvers).toBeGreaterThan(0);
    expect(totalFinishes).toBeGreaterThan(0);
  });
});
