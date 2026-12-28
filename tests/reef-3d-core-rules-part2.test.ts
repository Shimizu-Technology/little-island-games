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
import { greedyReef3DMove } from "./helpers/reef-greedy";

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
  it("keeps every Reef play/ engine file pure, the wiring off the engine, and REEF_3D empty", () => {
    // `choose.ts` holds the switch; tests/reef-off-switch.test.ts pins its readers.
    // RB1.12's board view files draw and take touches (React, the GL stage, gestures); tests/reef-3d-board-imports.test.ts
    // pins what they may import and that they read no clock or random. Its band.ts and run.ts stay pure and are checked here.
    // RB1.13 (issue #587) adds the screen-facing wiring: the 3D round (Round3D.tsx, which loads the board, the Pause part and
    // RoundStore.tsx, the store reads, lazily), the Pause sheet part (PauseExtra.tsx, PauseMeter.tsx) and the frame meter (meter.ts, which reads the GL
    // stage's shown-frame times). Its idle prompt, first-time hint, Free Play best, words and resume stay pure and are checked here.
    // RB1.16 (issue #590) adds one board view file, the accessible tray and reef (ReaderReef.tsx, React views); its reader
    // words (a11y.ts) and web keys (keys.ts) stay pure and are checked here.
    const board = ["Board3D.tsx", "ReaderReef.tsx", "Surface.tsx", "Surface.native.tsx", "Surface.web.tsx", "touchSurface.ts"];
    // RB1.19's whole.ts wires the registry details to the world switch.
    // RB1.17 (issue #591) adds the Show me lesson's picture (ShowMe.tsx: React, the GL stage, its stills' timers), loaded
    // only by Round3D.tsx's lazy import; its round, framing and modes (lesson.ts, lessonView.ts, lessonModes.ts) stay pure.
    const screenWiring = ["entry.tsx", "whole.ts", "Round3D.tsx", "RoundStore.tsx", "PauseExtra.tsx", "PauseMeter.tsx", "meter.ts", "ShowMe.tsx"];
    const wiring = new Set(["choose.ts", ...screenWiring, ...board]);
    const playFiles = walkTsFiles(PLAY_DIR).filter((f) => !wiring.has(path.basename(f)));
    expect(playFiles.map((f) => path.basename(f))).toEqual(expect.arrayContaining(["engine3d.ts", "dealer.ts"]));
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
    // The screen-facing wiring never names the engine or the dealer at all: no static import, no dynamic
    // `import("./engine3d")` and no `require`. Only the board (Board3D.tsx, loaded lazily) and the pure files reach them.
    const offEngine = /\b(?:engine3d|dealer)\b/;
    for (const probe of ['import { x } from "./engine3d";', 'const m = await import("./engine3d");', 'const d = require("./dealer");', 'export * from "../play/dealer";']) {
      expect(probe, "the guard catches it").toMatch(offEngine);
    }
    for (const file of screenWiring) {
      const src = readFileSync(path.join(PLAY_DIR, file), "utf8");
      expect(src, file).not.toMatch(offEngine);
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

  it("enforces the 2,000 tried-placement cap per check and the 24,000 cap across 12 draws", () => {
    // Twelve blockers at r in {1, 3, 5, 7}, c in {1, 4, 7} hit every possible 2×3 Brain coral
    // placement on the 8×8 board while leaving 52 open spaces and at most 3 coral per row/col
    // (so placing two smaller corals can never clear a line).
    const blockers: number[] = [];
    for (const r of [1, 3, 5, 7]) {
      for (const c of [1, 4, 7]) blockers.push(r * BOARD_SIZE + c);
    }
    const board = makeBoard(blockers);
    // Polyp (52 spots) × Pair across (~40 spots) > 4,000 branches while Brain fits nowhere -> hits 2,000 cap.
    const tray: Reef3DTrayPiece[] = [
      { shape: 0, value: 1, color: 1, source: "dealt" },
      { shape: 1, value: 1, color: 2, source: "dealt" },
      { shape: 13, value: 1, color: 3, source: "dealt" },
    ];
    const proof = proveReef3DTray(board, tray, []);
    expect(proof.placeable).toBe(false);
    expect(proof.capped).toBe(true);
    expect(proof.triedPlacements).toBe(KIND_DEALER_MAX_PLACEMENTS);

    // Across 12 capped draws (using a tight per-proof cap of 200 to verify multiplication cleanly,
    // plus the real 2,000 cap), total tried placements never exceed maxDraws × maxPlacements (<= 24,000).
    const checker = Array.from({ length: BOARD_CELLS }, (_, i) => {
      const r = Math.floor(i / BOARD_SIZE);
      const c = i % BOARD_SIZE;
      return (r + c) % 2 === 0 ? 0 : 1;
    });
    const cappedDeal = dealKindReef3DTray(checker, 12345, 14, [], { maxPlacements: 200 });
    expect(cappedDeal.kind).toBe("dealt");
    expect(cappedDeal.draws).toBe(KIND_DEALER_MAX_DRAWS);
    expect(cappedDeal.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_DRAWS * 200);
    expect(cappedDeal.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);

    const realCapDeal = dealKindReef3DTray(checker, 12345, 14, []);
    expect(realCapDeal.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
  });

  it("retries up to 12 draws, falls back to three Polyps when >= 3 spaces are open, and reports full when < 3", () => {
    // Pure checkerboard: 32 isolated open spaces (4 per row and 4 per col, zero adjacent open pairs).
    // Placing 1..3 Polyps leaves >= 1 open space in every row and column, so no line can clear and no
    // multi-cell coral fits; any draw with a non-Polyp fails all 12 proofs and falls back to 3 Polyps.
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

    // Determinism: exact same call gives exact same result.
    expect(dealKindReef3DTray(checker, 12345, 14, [])).toEqual(dealFallback);

    // Zero open spaces: every draw fails and fewer than 3 open spaces remain -> full reef.
    const board0 = Array<number>(BOARD_CELLS).fill(1);
    const dealFull0 = dealKindReef3DTray(board0, 99, 14, []);
    expect(dealFull0.kind).toBe("full");
    expect(dealFull0.draws).toBe(KIND_DEALER_MAX_DRAWS);
    expect(dealFull0.triedPlacements).toBe(0);

    // Two isolated open spaces at (0,0) and (0,2): no draw without two Polyps can clear row 0,
    // and with fewer than 3 spaces open step 5 reports a full reef after 12 draws.
    const board2 = Array<number>(BOARD_CELLS).fill(1);
    board2[0] = 0;
    board2[2] = 0;
    const dealFull2 = dealKindReef3DTray(board2, 777, 14, []);
    expect(dealFull2.kind).toBe("full");
    expect(dealFull2.draws).toBe(KIND_DEALER_MAX_DRAWS);
    expect(dealFull2.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
  });

  it("deals zero unplaceable trays at deal time across 300 random 20–80% full reefs and guarantees post-tide fit", () => {
    // Runs 300 random reefs across 20%–80% fill to keep the unit test file within a few seconds;
    // the full 10,000-reef and every-bot-reef sweep belongs to the proof script (RB1.08).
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
      const fill = 0.2 + (i % 7) * 0.1; // 20%..80% full
      const pool = 7 + (i % 8); // pools 7..14
      const board = makeRandomSettledBoard(2026 + i * 7919, fill, rocks);
      const openSpaces = board.filter((v) => v === 0).length;

      const dealt = dealKindReef3DTray(board, 9000 + i * 31, pool, rocks);
      expect(dealt.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
      if (dealt.triedPlacements > maxTriedSeen) maxTriedSeen = dealt.triedPlacements;

      if (dealt.kind === "dealt") {
        totalDeals++;
        // Every dealt tray is proved placeable (at least one coral fits right now).
        expect(hasLegalReef3DMove(board, dealt.pieces, rocks)).toBe(true);
        expect(proveReef3DTray(board, dealt.pieces, rocks).placeable).toBe(true);
      } else {
        expect(openSpaces).toBeLessThan(TRAY_SIZE);
      }

      // Forced tide on this random reef: washing 3 fullest rows always yields a kind tray that fits.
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

    // During 0.6 s hold: locked, display shows pre-tide reef + dimmed tray + settled hearts + 1 (heart spent after hold, spec :498)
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
  it("uses the same R16 neighbours when the rounded footprint covers a rock", () => {
    const polyp: Reef3DTrayPiece = { shape: 0, value: 1, color: 1, source: "dealt" };
    const pieces = [polyp, null, null];
    const reef = makeCustomState("w4-1", [], pieces, { helper: true });
    expect(reef.board[18]).toBe(ROCK_VALUE);
    expect(resolveDropSpot(reef, polyp, 1.7, 2)).toEqual({ row: 1, col: 2, forgiven: true });
    expect(resolveDropSpot(reef, polyp, 2, 2)).toEqual({ row: 3, col: 2, forgiven: true });
    const diagonal = makeCustomState("w4-1", [10, 17, 19, 26], pieces, { helper: true });
    expect(resolveDropSpot(diagonal, polyp, 2, 2)).toEqual({ row: 3, col: 1, forgiven: true });

    const after = reduceReef3D(reef, { type: "place", slot: 0, row: 2, col: 2 });
    expect([after.moves, after.hearts, after.board[18], after.board[26]]).toEqual([1, reef.hearts, ROCK_VALUE, 1]);
    const withoutHelper = makeCustomState("w4-1", [], pieces);
    const noNeighbour = makeCustomState("w4-1", [9, 10, 11, 17, 19, 25, 26, 27], pieces, { helper: true });
    for (const rejected of [withoutHelper, noNeighbour]) {
      expect(resolveDropSpot(rejected, polyp, 2, 2)).toBeNull();
      expect(reduceReef3D(rejected, { type: "place", slot: 0, row: 2, col: 2 })).toEqual(rejected);
    }
  });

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

    // With 3 or 4 tides spent under Helper -> turning OFF while playing (unpaused) runs the normal 1.6 s ending
    for (const spentTides of [3, 4]) {
      const s = makeCustomState(
        "w2-1",
        [0],
        [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
        { helper: true, helped: true, tides: spentTides, hearts: HELPER_HEARTS - spentTides },
      );
      expect(validReef3DState(s)).toBe(true);

      const rt = resumeReef3DRuntime(s);
      const off = reduceReef3DRuntime(rt, { type: "helper", enabled: false });
      expect(validReef3DState(off.state.round)).toBe(true);
      expect(off.state.round.status).toBe("over");
      expect(off.state.round.hearts).toBe(0);
      expect(off.state.round.tides).toBe(spentTides);
      expect(off.state.round.helper).toBe(false);
      expect(off.state.round.helped).toBe(true);
      expect(off.state.timeline.stage.kind).toBe("ending");
      expect(reef3DResultReady(off.state)).toBeNull();
      expect(reef3DResultReady(stepReef3DRuntime(off.state, REEF_3D_OVER_LOCK_MS - 1).state)).toBeNull();
      const finished = stepReef3DRuntime(off.state, REEF_3D_OVER_LOCK_MS);
      expect(finished.state.timeline.stage).toEqual({ kind: "ended", reason: "over" });
      expect(reef3DResultReady(finished.state)?.outcome).toBe("game-over");
      expect(reef3DResultReady(finished.state)?.stars).toBe(0);
    }
  });

  it("Pause-sheet Helper switch during a win ending leaves the finished round, helped, stars and dare fish untouched", () => {
    const winPre = makeCustomState(
      "w1-4",
      [0, 1, 2, 3, 4, 5, 6],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { lines: reef3DLevel("w1-4")!.target - 1, fish: [0], rescued: 3, helper: false, helped: false, tides: 0, hearts: WORLD_HEARTS },
    );
    let rt = resumeReef3DRuntime(winPre);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 7 }).state;
    expect(rt.round.status).toBe("cleared");
    expect(rt.timeline.stage.kind).toBe("ending");

    rt = stepReef3DRuntime(rt, 300).state;
    rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
    const toggled = reduceReef3DRuntime(rt, { type: "helper", enabled: true });
    expect(toggled.state).toBe(rt);
    expect(toggled.events).toEqual([]);
    expect(toggled.state.round.helper).toBe(false);
    expect(toggled.state.round.helped).toBe(false);
    expect(reef3DResult(toggled.state.round)?.stars).toBe(3);
    expect(reef3DResult(toggled.state.round)?.facts?.fish).toBe(4);
    expect(validReef3DState(toggled.state.round)).toBe(true);
  });

  it("Pause-sheet Helper switch during an out-of-hearts ending leaves the finished round, helped, stars and score untouched", () => {
    const overPre = makeForcedFullReefState("w1-1", {
      hearts: 1,
      tides: WORLD_HEARTS - 1,
      streak: 0,
      emptyDrops: 0,
      helper: false,
      helped: false,
      score: 420,
    });
    let rt = resumeReef3DRuntime(overPre);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 }).state;
    expect(rt.round.status).toBe("over");
    expect(rt.timeline.stage.kind).toBe("ending");

    rt = stepReef3DRuntime(rt, 250).state;
    rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
    const toggled = reduceReef3DRuntime(rt, { type: "helper", enabled: true });
    expect(toggled.state).toBe(rt);
    expect(toggled.events).toEqual([]);
    expect(toggled.state.round.helper).toBe(false);
    expect(toggled.state.round.helped).toBe(false);
    expect(toggled.state.round.hearts).toBe(0);
    expect(reef3DResult(toggled.state.round)?.stars).toBe(0);
    expect(reef3DResult(toggled.state.round)?.score).toBe(430);
    expect(validReef3DState(toggled.state.round)).toBe(true);
  });

  it("Pause-sheet Helper ON during a tide hold or wash applies immediately (+2 hearts), showing settled+1 during hold and settled during wash", () => {
    for (const phaseWaitMs of [200, 900]) {
      const inHold = phaseWaitMs < REEF_3D_TIDE_HOLD_MS;
      const pre = makeForcedFullReefState("w4-1", {
        hearts: WORLD_HEARTS,
        tides: 0,
        helper: false,
        helped: false,
      });
      let rt = resumeReef3DRuntime(pre);
      rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 }).state; // settles tide 1 -> 2 hearts
      rt = stepReef3DRuntime(rt, phaseWaitMs).state;
      expect(rt.timeline.stage.kind).toBe("tide");
      expect(reef3DDisplay(rt).hearts).toBe(inHold ? 3 : 2);

      rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
      const on = reduceReef3DRuntime(rt, { type: "helper", enabled: true });
      expect(validReef3DState(on.state.round)).toBe(true);
      expect(on.state.round.helper).toBe(true);
      expect(on.state.round.helped).toBe(true);
      expect(on.state.round.hearts).toBe(4); // 5 - 1 tide
      expect(on.state.round.tides).toBe(1);
      expect(reef3DDisplay(on.state).hearts).toBe(inHold ? 5 : 4);

      const resumed = reduceReef3DRuntime(on.state, { type: "resume" }).state;
      if (inHold) {
        const atWash = stepReef3DRuntime(resumed, REEF_3D_TIDE_HOLD_MS - phaseWaitMs);
        expect(atWash.events.some((e) => e.kind === "tide-wash-start" && e.hearts === 4)).toBe(true);
        expect(reef3DDisplay(atWash.state).hearts).toBe(4);
      }
      const remaining = REEF_3D_TIDE_LOCK_MS - phaseWaitMs;
      const done = stepReef3DRuntime(resumed, remaining).state;
      expect(done.timeline.stage).toEqual({ kind: "playing" });
      expect(done.round.hearts).toBe(4);
      expect(reef3DDisplay(done).hearts).toBe(4);
    }
  });

  it("Pause-sheet Helper OFF during a tide hold or wash with < 3 tides spent drops the 2 extra hearts (hold shows settled+1, wash shows settled)", () => {
    for (const phaseWaitMs of [200, 900]) {
      const inHold = phaseWaitMs < REEF_3D_TIDE_HOLD_MS;
      const pre = makeForcedFullReefState("w4-1", {
        hearts: HELPER_HEARTS - 1, // 1 tide spent so far; this drop triggers tide 2 (< 3)
        tides: 1,
        helper: true,
        helped: true,
      });
      let rt = resumeReef3DRuntime(pre);
      rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 }).state; // settles tide 2 -> 3 Helper hearts
      rt = stepReef3DRuntime(rt, phaseWaitMs).state;
      expect(rt.timeline.stage.kind).toBe("tide");
      expect(reef3DDisplay(rt).hearts).toBe(inHold ? 4 : 3);

      rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
      const off = reduceReef3DRuntime(rt, { type: "helper", enabled: false });
      expect(validReef3DState(off.state.round)).toBe(true);
      expect(off.state.round.status).toBe("playing");
      expect(off.state.round.helper).toBe(false);
      expect(off.state.round.helped).toBe(true);
      expect(off.state.round.tides).toBe(2);
      expect(off.state.round.hearts).toBe(1); // 3 - 2 tides
      expect(reef3DDisplay(off.state).hearts).toBe(inHold ? 2 : 1);

      const resumed = reduceReef3DRuntime(off.state, { type: "resume" }).state;
      const done = stepReef3DRuntime(resumed, REEF_3D_TIDE_LOCK_MS - phaseWaitMs).state;
      expect(done.timeline.stage).toEqual({ kind: "playing" });
      expect(done.round.hearts).toBe(1);
    }
  });

  it("Helper ON with 2 tides spent shows 3 hearts during the third tide's 0.6 s hold and 2 hearts during wash", () => {
    const pre = makeForcedFullReefState("w4-1", {
      hearts: HELPER_HEARTS - 2, // 3 hearts before the 3rd tide
      tides: 2,
      helper: true,
      helped: true,
    });
    let rt = resumeReef3DRuntime(pre);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 }).state; // settles tide 3 -> 2 hearts
    expect(rt.round.tides).toBe(3);
    expect(rt.round.hearts).toBe(2);
    // Hold shows settled hearts + 1 = 3 before the 3rd tide spends its heart.
    expect(reef3DDisplay(rt).hearts).toBe(3);
    const atWash = stepReef3DRuntime(rt, REEF_3D_TIDE_HOLD_MS);
    expect(atWash.events.some((e) => e.kind === "tide-wash-start" && e.hearts === 2)).toBe(true);
    expect(reef3DDisplay(atWash.state).hearts).toBe(2);
  });

  it("Pause-sheet Helper OFF while playing with >= 3 tides spent waits for Pause to close, then runs the full 1.6 s out-of-hearts ending", () => {
    for (const spentTides of [3, 4]) {
      const s = makeCustomState(
        "w2-1",
        [0],
        [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
        { helper: true, helped: true, tides: spentTides, hearts: HELPER_HEARTS - spentTides },
      );
      let rt = resumeReef3DRuntime(s);
      rt = reduceReef3DRuntime(rt, { type: "pause" }).state;

      const off = reduceReef3DRuntime(rt, { type: "helper", enabled: false });
      expect(validReef3DState(off.state.round)).toBe(true);
      expect(off.state.round.status).toBe("over");
      expect(off.state.round.hearts).toBe(0);
      expect(off.state.round.helped).toBe(true);
      expect(off.state.timeline.pendingOver).toBe(true);
      // Nothing plays and no result is ready while Pause is open.
      expect(off.events).toEqual([{ kind: "helper-changed", at: 0, enabled: false, hearts: 0 }]);
      expect(reef3DResultReady(off.state)).toBeNull();

      const stillPaused = stepReef3DRuntime(off.state, 5_000);
      expect(stillPaused.state).toBe(off.state);
      expect(stillPaused.events).toEqual([]);
      expect(reef3DResultReady(stillPaused.state)).toBeNull();

      // Closing Pause starts the normal 1.6 s out-of-hearts ending (0.6 s dimmed hold + 1.0 s calm settle).
      const resumed = reduceReef3DRuntime(stillPaused.state, { type: "resume" });
      expect(resumed.events.map((e) => e.kind)).toEqual(["resumed", "ending-start"]);
      expect(resumed.state.timeline.stage.kind).toBe("ending");
      expect(reef3DDisplay(resumed.state).dimmed).toEqual([true, false, false]);
      expect(reef3DDisplay(resumed.state).hearts).toBe(0);
      expect(reef3DResultReady(resumed.state)).toBeNull();

      const at599 = stepReef3DRuntime(resumed.state, REEF_3D_OVER_HOLD_MS - 1).state;
      expect(reef3DResultReady(at599)).toBeNull();
      const at600 = stepReef3DRuntime(at599, 1);
      expect(at600.events).toEqual([
        { kind: "over-settle-start", at: REEF_3D_OVER_HOLD_MS, durationMs: REEF_3D_OVER_SETTLE_MS },
      ]);
      expect(reef3DResultReady(at600.state)).toBeNull();

      const at1599 = stepReef3DRuntime(at600.state, REEF_3D_OVER_SETTLE_MS - 1).state;
      expect(reef3DResultReady(at1599)).toBeNull();
      const at1600 = stepReef3DRuntime(at1599, 1);
      expect(at1600.state.timeline.stage).toEqual({ kind: "ended", reason: "over" });
      expect(reef3DResultReady(at1600.state)?.outcome).toBe("game-over");
      expect(reef3DResultReady(at1600.state)?.stars).toBe(0);
    }
  });

  it("Pause-sheet Helper OFF during a tide hold or wash with >= 3 tides spent plays remaining tide time first, then the full 1.6 s ending", () => {
    for (const phaseWaitMs of [250, 950]) {
      const pre = makeForcedFullReefState("w4-1", {
        hearts: HELPER_HEARTS - 2, // 2 tides spent; this drop triggers tide 3!
        tides: 2,
        helper: true,
        helped: true,
      });
      let rt = resumeReef3DRuntime(pre);
      rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 }).state; // settles tide 3 -> 2 Helper hearts
      rt = stepReef3DRuntime(rt, phaseWaitMs).state;
      expect(rt.timeline.stage.kind).toBe("tide");

      rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
      const off = reduceReef3DRuntime(rt, { type: "helper", enabled: false });
      expect(validReef3DState(off.state.round)).toBe(true);
      expect(off.state.round.status).toBe("over");
      expect(off.state.round.hearts).toBe(0);
      expect(off.state.round.tides).toBe(3);
      const inHold = phaseWaitMs < REEF_3D_TIDE_HOLD_MS;
      expect(off.state.timeline.stage.kind).toBe("tide");
      expect(off.state.timeline.pendingOver).toBe(true);
      expect(reef3DDisplay(off.state).hearts).toBe(inHold ? 1 : 0);
      expect(reef3DResultReady(off.state)).toBeNull();

      // Nothing plays under Pause.
      expect(stepReef3DRuntime(off.state, 4_000).state).toBe(off.state);

      // Resume: remaining tide plays first, then transitions straight into the 1.6 s out-of-hearts ending.
      const resumed = reduceReef3DRuntime(off.state, { type: "resume" });
      expect(resumed.events).toEqual([{ kind: "resumed", at: phaseWaitMs }]);
      const remainingTideMs = REEF_3D_TIDE_LOCK_MS - phaseWaitMs;

      const beforeTideEnd = stepReef3DRuntime(resumed.state, remainingTideMs - 1).state;
      expect(beforeTideEnd.timeline.stage.kind).toBe("tide");
      expect(reef3DResultReady(beforeTideEnd)).toBeNull();

      const atTideEnd = stepReef3DRuntime(beforeTideEnd, 1);
      expect(atTideEnd.events.map((e) => e.kind)).toEqual(["tide-done", "ending-start"]);
      expect(atTideEnd.state.timeline.stage.kind).toBe("ending");
      expect(atTideEnd.state.timeline.pendingOver).toBe(false);
      expect(reef3DDisplay(atTideEnd.state).dimmed).toEqual([true, true, true]);
      expect(reef3DResultReady(atTideEnd.state)).toBeNull();

      // 0.6 s hold -> 1.0 s settle -> result ready at remainingTideMs + 1600 ms.
      const atHoldEnd = stepReef3DRuntime(atTideEnd.state, REEF_3D_OVER_HOLD_MS);
      expect(atHoldEnd.events.map((e) => e.kind)).toEqual(["over-settle-start"]);
      expect(reef3DResultReady(atHoldEnd.state)).toBeNull();

      const at1599 = stepReef3DRuntime(atHoldEnd.state, REEF_3D_OVER_SETTLE_MS - 1).state;
      expect(reef3DResultReady(at1599)).toBeNull();

      const atEnd = stepReef3DRuntime(at1599, 1);
      expect(atEnd.state.timeline.stage).toEqual({ kind: "ended", reason: "over" });
      expect(reef3DResultReady(atEnd.state)?.outcome).toBe("game-over");
      expect(reef3DResultReady(atEnd.state)?.stars).toBe(0);
    }
  });
});

describe("RB1.05 resumeReef3DRuntime from rounds saved mid-lock", () => {
  it("resumes a round saved mid-tide (hold or wash) straight into playing on the settled post-tide board", () => {
    for (const waitMs of [200, 900]) {
      const pre = makeForcedFullReefState("w4-1");
      let rt = resumeReef3DRuntime(pre);
      rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 }).state;
      rt = stepReef3DRuntime(rt, waitMs).state;
      expect(rt.timeline.stage.kind).toBe("tide");

      const savedRound = rt.round;
      expect(validReef3DState(savedRound)).toBe(true);
      const resumed = resumeReef3DRuntime(savedRound);
      expect(resumed.timeline.stage).toEqual({ kind: "playing" });
      expect(resumed.timeline.trayBud).toBeNull();
      expect(isReef3DInputLocked(resumed)).toBe(false);
      expect(resumed.round).toEqual(savedRound);
      expect(reef3DDisplay(resumed).board).toEqual(savedRound.board);
      // Washed rows (2, 4, 6) are already clean and a legal drop succeeds right away.
      const moves = legalReef3DMoves(resumed.round);
      expect(moves.length).toBeGreaterThan(0);
      const afterDrop = reduceReef3DRuntime(resumed, { type: "place", ...moves[0] }).state;
      expect(afterDrop.round.moves).toBe(savedRound.moves + 1);
      expect(validReef3DState(afterDrop.round)).toBe(true);
    }
  });

  it("resumes a round saved while the over ending was pending under Pause (Helper off with >= 3 tides): plays full 1.6 s ending and fires ending-start once", () => {
    const s = makeCustomState(
      "w2-1",
      [0],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { helper: true, helped: true, tides: 3, hearts: HELPER_HEARTS - 3, score: 720 },
    );
    let rt = resumeReef3DRuntime(s);
    rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
    rt = reduceReef3DRuntime(rt, { type: "helper", enabled: false }).state;
    expect(rt.round.status).toBe("over");
    expect(rt.timeline.pendingOver).toBe(true);
    expect(reef3DResultReady(rt)).toBeNull();

    // Quit while paused under the sheet, then resume from the saved `over` round.
    const savedRound = rt.round;
    expect(validReef3DState(savedRound)).toBe(true);
    const resumed = resumeReef3DRuntime(savedRound);
    expect(resumed.timeline.stage.kind).toBe("ending");
    expect(reef3DDisplay(resumed).board).toEqual(savedRound.board);
    expect(reef3DDisplay(resumed).dimmed).toEqual([true, false, false]);
    expect(reef3DDisplay(resumed).hearts).toBe(0);
    expect(reef3DResultReady(resumed)).toBeNull();

    // Stepping across the 0.6 s hold + 1.0 s calm fires `ending-start` exactly once, then `over-settle-start`, then `result-ready`.
    const events: Reef3DEvent[] = [];
    let cur = resumed;
    for (const ms of [300, 300, 500, 499]) {
      const step = stepReef3DRuntime(cur, ms);
      cur = step.state;
      events.push(...step.events);
      expect(reef3DResultReady(cur)).toBeNull();
    }
    const last = stepReef3DRuntime(cur, 1);
    cur = last.state;
    events.push(...last.events);

    expect(events.filter((e) => e.kind === "ending-start")).toHaveLength(1);
    expect(events.map((e) => [e.kind, e.at])).toEqual([
      ["ending-start", 0],
      ["over-settle-start", REEF_3D_OVER_HOLD_MS],
      ["result-ready", REEF_3D_OVER_LOCK_MS],
    ]);
    expect(cur.timeline.stage).toEqual({ kind: "ended", reason: "over" });
    expect(reef3DResultReady(cur)?.outcome).toBe("game-over");
    expect(reef3DResultReady(cur)?.stars).toBe(0);
    expect(reef3DResultReady(cur)?.score).toBe(720);
  });

  it("resumes a round saved mid out-of-hearts ending (hold or settle): replays the full 1.6 s ending from the start", () => {
    for (const waitMs of [250, 1000]) {
      const pre = makeForcedFullReefState("w1-1", {
        hearts: 1,
        tides: WORLD_HEARTS - 1,
        streak: 0,
        emptyDrops: 0,
        score: 640,
      });
      let rt = resumeReef3DRuntime(pre);
      rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 6, col: 6 }).state;
      rt = stepReef3DRuntime(rt, waitMs).state;
      expect(rt.timeline.stage.kind).toBe("ending");
      expect(reef3DDisplay(rt).hearts).toBe(waitMs < REEF_3D_OVER_HOLD_MS ? 1 : 0);

      const savedRound = rt.round;
      expect(validReef3DState(savedRound)).toBe(true);
      const resumed = resumeReef3DRuntime(savedRound);
      expect(resumed.timeline.stage.kind).toBe("ending");
      expect(resumed.timeline.stage.kind === "ending" && resumed.timeline.stage.reason).toBe("over");
      expect(resumed.timeline.stage.kind === "ending" && resumed.timeline.stage.remainingMs).toBe(
        REEF_3D_OVER_HOLD_MS,
      );
      expect(reef3DDisplay(resumed).board).toEqual(savedRound.board);
      expect(reef3DDisplay(resumed).dimmed).toEqual([false, true, false]);
      // The replayed hold shows the last heart, exactly as the live hold did; the calm shows 0.
      expect(reef3DDisplay(resumed).hearts).toBe(1);
      expect(reef3DDisplay(stepReef3DRuntime(resumed, REEF_3D_OVER_HOLD_MS - 1).state).hearts).toBe(1);
      expect(reef3DDisplay(stepReef3DRuntime(resumed, REEF_3D_OVER_HOLD_MS).state).hearts).toBe(0);
      expect(reef3DResultReady(resumed)).toBeNull();

      const beforeEnd = stepReef3DRuntime(resumed, REEF_3D_OVER_LOCK_MS - 1);
      expect(reef3DResultReady(beforeEnd.state)).toBeNull();
      expect(beforeEnd.events.filter((e) => e.kind === "ending-start")).toHaveLength(1);
      expect(beforeEnd.events.some((e) => e.kind === "over-settle-start" && e.at === REEF_3D_OVER_HOLD_MS)).toBe(true);

      const atEnd = stepReef3DRuntime(beforeEnd.state, 1);
      expect(atEnd.state.timeline.stage).toEqual({ kind: "ended", reason: "over" });
      expect(reef3DResultReady(atEnd.state)?.outcome).toBe("game-over");
      expect(reef3DResultReady(atEnd.state)?.stars).toBe(0);
      expect(reef3DResultReady(atEnd.state)?.score).toBe(650);
    }
  });

  it("resumes a round saved mid-win into the 1.2 s win ending lock on the settled post-clear board", () => {
    const pre = makeCustomState(
      "w1-1",
      [0, 1, 2, 3, 4, 5, 6, 56],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { lines: 2, fish: [56] },
    );
    let rt = resumeReef3DRuntime(pre);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 7 }).state;
    rt = stepReef3DRuntime(rt, 400).state;
    expect(rt.timeline.stage.kind).toBe("ending");

    const savedRound = rt.round;
    expect(validReef3DState(savedRound)).toBe(true);
    const resumed = resumeReef3DRuntime(savedRound);
    expect(resumed.timeline.stage).toEqual({
      kind: "ending",
      reason: "cleared",
      remainingMs: REEF_3D_WIN_LOCK_MS,
      durationMs: REEF_3D_WIN_LOCK_MS,
    });
    expect(reef3DDisplay(resumed).board).toEqual(savedRound.board);
    expect(reef3DResultReady(resumed)).toBeNull();
    const finished = stepReef3DRuntime(resumed, REEF_3D_WIN_LOCK_MS).state;
    expect(finished.timeline.stage).toEqual({ kind: "ended", reason: "cleared" });
    expect(reef3DResultReady(finished)?.stars).toBe(3);
  });

  it("resumes a Free Play round saved during a pending Finish directly as ended with its score intact", () => {
    const pre = makeCustomState(
      "endless",
      [0, 1, 2, 3, 4, 5, 6, 56],
      [{ shape: 0, value: 1, color: 1, source: "dealt" }, null, null],
      { fish: [56], moves: 1, score: 300 },
    );
    let rt = resumeReef3DRuntime(pre);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 7 }).state; // 750 ms clear
    rt = stepReef3DRuntime(rt, 150).state;
    rt = reduceReef3DRuntime(rt, { type: "finish" }).state;
    expect(rt.timeline.stage.kind).toBe("ending");

    const savedRound = rt.round;
    expect(validReef3DState(savedRound)).toBe(true);
    const resumed = resumeReef3DRuntime(savedRound);
    expect(resumed.timeline.stage).toEqual({ kind: "ended", reason: "stopped" });
    expect(reef3DDisplay(resumed).board).toEqual(savedRound.board);
    expect(reef3DResultReady(resumed)?.outcome).toBe("stopped");
    expect(reef3DResultReady(resumed)?.stars).toBe(0);
    expect(reef3DResultReady(resumed)?.score).toBe(savedRound.score);
  });
});

describe("RB1.05 real determinism across time slicing", () => {
  type ScriptEntry = { readonly waitMs: number; readonly input: Reef3DRuntimeInput | null };
  type Slicer = (rt: Reef3DRuntime, waitMs: number) => number[];

  const whole: Slicer = (_rt, w) => (w > 0 ? [w] : []);
  const oneMs: Slicer = (_rt, w) => Array<number>(w).fill(1);

  /** Reads every active timer's actual due offset from `rt.timeline`, including chained stage transitions. */
  function collectRuntimeDueOffsets(rt: Reef3DRuntime): number[] {
    const due: number[] = [];
    const tl = rt.timeline;
    for (const fh of tl.floatHomes) due.push(fh.remainingMs);
    if (tl.paused) return due;

    if (tl.trayBud) due.push(tl.trayBud.remainingMs);
    if (tl.clear) due.push(tl.clear.remainingMs);
    const st = tl.stage;
    if (st.kind === "tide") {
      if (st.phase === "hold") {
        const toWash = st.remainingMs;
        const toDone = toWash + st.washMs;
        due.push(toWash, toDone);
        if (tl.pendingOver) {
          due.push(toDone + REEF_3D_OVER_HOLD_MS, toDone + REEF_3D_OVER_LOCK_MS);
        } else {
          due.push(toDone + REEF_3D_TRAY_BUD_MS);
        }
      } else {
        const toDone = st.remainingMs;
        due.push(toDone);
        if (tl.pendingOver) {
          due.push(toDone + REEF_3D_OVER_HOLD_MS, toDone + REEF_3D_OVER_LOCK_MS);
        } else {
          due.push(toDone + REEF_3D_TRAY_BUD_MS);
        }
      }
    } else if (st.kind === "ending") {
      if (st.reason === "over" && st.phase === "hold") {
        due.push(st.remainingMs, st.remainingMs + st.settleMs);
      } else {
        due.push(st.remainingMs);
      }
    }
    return due;
  }

  type TimerLabel =
    | "float-home"
    | "tray-bud"
    | "clear"
    | "tide-hold-to-wash"
    | "tide-done"
    | "win-done"
    | "over-hold-to-settle"
    | "over-done"
    | "finish-done";

  /**
   * Independent list of expected active timer due offsets for a wait, kept separate from
   * `collectRuntimeDueOffsets` so dropping any timer from the collector fails coverage.
   */
  function expectedDueTimers(rt: Reef3DRuntime, waitMs: number): { readonly label: TimerLabel; readonly due: number }[] {
    const out: { label: TimerLabel; due: number }[] = [];
    const push = (label: TimerLabel, due: number) => {
      if (due > 1 && due < waitMs - 1) out.push({ label, due });
    };
    const tl = rt.timeline;
    for (const fh of tl.floatHomes) push("float-home", fh.remainingMs);
    if (tl.paused) return out;
    if (tl.trayBud) push("tray-bud", tl.trayBud.remainingMs);
    if (tl.clear) push("clear", tl.clear.remainingMs);
    const st = tl.stage;
    if (st.kind === "tide") {
      const tideEnd = st.phase === "hold" ? st.remainingMs + st.washMs : st.remainingMs;
      if (st.phase === "hold") push("tide-hold-to-wash", st.remainingMs);
      push("tide-done", tideEnd);
      if (tl.pendingOver) {
        push("over-hold-to-settle", tideEnd + REEF_3D_OVER_HOLD_MS);
        push("over-done", tideEnd + REEF_3D_OVER_LOCK_MS);
      } else {
        push("tray-bud", tideEnd + REEF_3D_TRAY_BUD_MS);
      }
    } else if (st.kind === "ending") {
      if (st.reason === "cleared") push("win-done", st.remainingMs);
      else if (st.reason === "stopped") push("finish-done", st.remainingMs);
      else if (st.reason === "over") {
        if (st.phase === "hold") {
          push("over-hold-to-settle", st.remainingMs);
          push("over-done", st.remainingMs + st.settleMs);
        } else {
          push("over-done", st.remainingMs);
        }
      }
    }
    return out;
  }

  /** Cuts each wait at every active timer's real due time (read from `rt`) ±1 ms. */
  const dueTimeSlices = (seed: number): Slicer => {
    const r = makeRng(seed);
    return (rt, w) => {
      if (w <= 0) return [];
      const offsets = collectRuntimeDueOffsets(rt);
      const marks = [...new Set(offsets.flatMap((d) => [d - 1, d, d + 1]))]
        .filter((m) => m > 0 && m < w)
        .sort((a, b) => a - b);

      const cuts: number[] = [];
      let pos = 0;
      for (const m of marks) {
        cuts.push(m - pos);
        pos = m;
      }
      if (w > pos) cuts.push(w - pos);
      // Occasionally insert a 0 ms step to verify zero-length steps are no-ops.
      if (r.next() < 0.3) cuts.splice(r.int(cuts.length + 1), 0, 0);
      return cuts;
    };
  };

  const randomSlices = (seed: number): Slicer => {
    const r = makeRng(seed);
    return (_rt, w) => {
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
    recordVerifiedCuts?: Set<TimerLabel>,
  ): { readonly states: string[]; readonly events: Reef3DEvent[]; readonly invalid: number } {
    let rt = initial();
    const states: string[] = [];
    const events: Reef3DEvent[] = [];
    let invalid = validReef3DState(rt.round) ? 0 : 1;

    for (const { waitMs, input } of script) {
      const expected = recordVerifiedCuts ? expectedDueTimers(rt, waitMs) : [];
      const actualCuts = new Set<number>();
      let elapsed = 0;
      for (const chunk of slice(rt, waitMs)) {
        const stepped = stepReef3DRuntime(rt, chunk);
        rt = stepped.state;
        events.push(...stepped.events);
        if (!validReef3DState(rt.round)) invalid++;
        elapsed += chunk;
        if (elapsed > 0 && elapsed < waitMs) actualCuts.add(elapsed);
      }
      if (recordVerifiedCuts) {
        for (const { label, due } of expected) {
          // Verify the actual cuts made hit all three of d-1, d, and d+1 for every expected due time.
          expect(actualCuts.has(due - 1), `missing actual cut at ${label} due-1 (${due - 1})`).toBe(true);
          expect(actualCuts.has(due), `missing actual cut at ${label} due (${due})`).toBe(true);
          expect(actualCuts.has(due + 1), `missing actual cut at ${label} due+1 (${due + 1})`).toBe(true);
          recordVerifiedCuts.add(label);
        }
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

  it("produces identical round, timeline and events for one big step, 1 ms steps, random cuts and real due-time ±1 ms cuts", () => {
    // Scenario 1: Tide hold (600 ms) + wash (900 ms = 1500 ms) + tray bud (150 ms) + bad drop float home (90 ms) +
    // Pause mid-float-home + Pause mid-tide + stray inputs during lock
    const tideScenario: ScriptEntry[] = [
      { waitMs: 0, input: { type: "pick", slot: 0 } },
      { waitMs: 25, input: { type: "place", slot: 0, row: 6, col: 6 } }, // triggers 1500 ms tide lock
      { waitMs: 300, input: { type: "pick", slot: 0 } }, // ignored during hold
      { waitMs: 0, input: { type: "pause" } },
      { waitMs: 120, input: { type: "resume" } },
      { waitMs: 400, input: { type: "place", slot: 0, row: 0, col: 0 } }, // crosses 600 ms hold->wash at +300 ms
      { waitMs: 1100, input: null }, // crosses tide-done at +800 ms AND tray-bud-done at +950 ms
      { waitMs: 50, input: { type: "place", slot: 0, row: -2, col: -2 } }, // bad drop -> 90 ms float home
      { waitMs: 30, input: { type: "pause" } }, // pause mid-float-home (60 ms left)
      { waitMs: 95, input: { type: "resume" } }, // float home finishes during pause at +60 ms
      { waitMs: 100, input: null },
    ];

    // Scenario 2: Out-of-hearts ending (600 ms hold + 1000 ms settle = 1600 ms) with Pause mid-settle
    const overScenario: ScriptEntry[] = [
      { waitMs: 0, input: { type: "place", slot: 0, row: 6, col: 6 } },
      { waitMs: 650, input: { type: "pick", slot: 0 } }, // crosses 600 ms hold->settle
      { waitMs: 0, input: { type: "pause" } },
      { waitMs: 200, input: { type: "resume" } },
      { waitMs: 1000, input: null }, // crosses 1600 ms result-ready at +950 ms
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

    // Scenario 5: Helper OFF from Pause during tide hold with 3 tides spent -> remaining tide -> 1.6 s ending
    const tideThenOverScenario: ScriptEntry[] = [
      { waitMs: 0, input: { type: "place", slot: 0, row: 6, col: 6 } }, // tide 3 starts (600+900 ms)
      { waitMs: 250, input: { type: "pause" } },
      { waitMs: 50, input: { type: "helper", enabled: false } }, // pendingOver = true
      { waitMs: 100, input: { type: "resume" } },
      { waitMs: 3000, input: null }, // crosses hold->wash (+350), tide-done (+1250), over-settle (+1850), result-ready (+2850)
    ];

    // Scenario 6: Resumed `over` round replaying the full 1.6 s ending and firing `ending-start` once
    const resumedOverRound = reduceReef3D(
      makeForcedFullReefState("w1-1", { hearts: 1, tides: 2, streak: 0, emptyDrops: 0 }),
      { type: "place", slot: 0, row: 6, col: 6 },
    );
    const resumedOverScenario: ScriptEntry[] = [{ waitMs: 1700, input: null }];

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
      {
        name: "tide+helperOff+over",
        initial: () =>
          resumeReef3DRuntime(
            makeForcedFullReefState("w4-1", { hearts: HELPER_HEARTS - 2, tides: 2, helper: true, helped: true }),
          ),
        script: tideThenOverScenario,
      },
      { name: "resumed+over", initial: () => resumeReef3DRuntime(resumedOverRound), script: resumedOverScenario },
    ];

    const verifiedBoundaryCuts = new Set<TimerLabel>();
    for (const sc of scenarios) {
      const ref = runScript(sc.initial, sc.script, whole);
      expect(ref.invalid, `${sc.name} whole invalid`).toBe(0);
      expect(ref.events.length, `${sc.name} emitted events`).toBeGreaterThan(0);

      for (const [label, slicer, record] of [
        ["1ms steps", oneMs, undefined],
        ["random cuts", randomSlices(4242), undefined],
        ["due-time ±1ms cuts", dueTimeSlices(9999), verifiedBoundaryCuts],
      ] as const) {
        const variant = runScript(sc.initial, sc.script, slicer, record);
        expect(variant.invalid, `${sc.name} ${label} invalid`).toBe(0);
        expect(variant.states, `${sc.name} ${label} states`).toEqual(ref.states);
        expect(variant.events, `${sc.name} ${label} events`).toEqual(ref.events);
      }
    }

    // Confirm actual d-1, d, and d+1 cuts were verified for every timer kind independently of the collector.
    const requiredTimers: readonly TimerLabel[] = [
      "float-home",
      "tray-bud",
      "clear",
      "tide-hold-to-wash",
      "tide-done",
      "win-done",
      "over-hold-to-settle",
      "over-done",
      "finish-done",
    ];
    for (const key of requiredTimers) {
      expect(verifiedBoundaryCuts.has(key), `missing verified d-1/d/d+1 cuts for ${key}`).toBe(true);
    }
  });
});

describe("RB1.05 seeded property test across all 48 levels and Free Play", () => {
  it("passes validReef3DState on every reachable round (including random Pauses and Helper switches inside every lock) and never triggers two tides without a drop", () => {
    let totalDrops = 0;
    let totalTides = 0;
    let multiTideRounds = 0;
    let totalWins = 0;
    let totalOvers = 0;
    let totalFinishes = 0;
    let totalPauses = 0;
    let totalLockPauses = 0;
    let totalCalmPauses = 0;
    let totalLateWinPauses = 0;
    let totalHelperToggles = 0;
    let totalLockHelperToggles = 0;
    let totalHelperOffOvers = 0;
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
      const pushOver = level.world === "w6" && level.index >= 4;
      configs.push({
        level,
        seed: 3000 + i * 41,
        // Give some W6 pushOver rounds Helper ON so they reach >= 3 tides and exercise Helper-off out-of-hearts.
        helper: pushOver ? level.index % 2 === 0 : i % 3 === 0,
        maxDrops: useHint ? 70 : pushOver ? 140 : 25,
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
      let tidesThisRound = 0;

      const maybePauseAndToggle = (inLock: boolean, forceToggle = false) => {
        rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
        check(rt);
        totalPauses++;
        if (inLock) totalLockPauses++;
        rt = stepReef3DRuntime(rt, 20 + r.int(120)).state;
        check(rt);
        if (forceToggle || r.next() < 0.65) {
          const beforeStatus = rt.round.status;
          const nextHelper = !rt.round.helper;
          rt = reduceReef3DRuntime(rt, { type: "helper", enabled: nextHelper }).state;
          check(rt);
          totalHelperToggles++;
          if (inLock) totalLockHelperToggles++;
          if (beforeStatus === "playing" && rt.round.status === "over") totalHelperOffOvers++;
        }
        rt = reduceReef3DRuntime(rt, { type: "resume" }).state;
        check(rt);
      };

      const stepThroughOverEnding = (settledBefore: Reef3DState) => {
        expect(rt.timeline.stage.kind).toBe("ending");
        const holdSplit = 1 + r.int(REEF_3D_OVER_HOLD_MS - 1);
        rt = stepReef3DRuntime(rt, holdSplit).state;
        check(rt);
        maybePauseAndToggle(true);
        expect(rt.round).toEqual(settledBefore);
        rt = stepReef3DRuntime(rt, REEF_3D_OVER_HOLD_MS - holdSplit).state;
        check(rt);
        // Pause at a seeded random time inside the 1.0 s calm settle.
        const calmSplit = 1 + r.int(REEF_3D_OVER_SETTLE_MS - 1);
        rt = stepReef3DRuntime(rt, calmSplit).state;
        check(rt);
        totalCalmPauses++;
        maybePauseAndToggle(true);
        expect(rt.round).toEqual(settledBefore);
        rt = stepReef3DRuntime(rt, REEF_3D_OVER_SETTLE_MS - calmSplit).state;
        check(rt);
        expect(rt.timeline.stage).toEqual({ kind: "ended", reason: "over" });
      };

      for (let drop = 0; drop < cfg.maxDrops && rt.round.status === "playing"; drop++) {
        // Occasionally exercise bad drop -> float home + Pause during float home, or mid-round Helper toggle
        if (drop === 3) {
          const validSlot = rt.round.pieces.findIndex((p) => p !== null);
          if (validSlot >= 0) {
            rt = reduceReef3DRuntime(rt, { type: "place", slot: validSlot, row: -2, col: -2 }).state;
            check(rt);
            const fhSplit = 1 + r.int(REEF_3D_FLOAT_HOME_MS - 1);
            rt = stepReef3DRuntime(rt, fhSplit).state;
            rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
            totalPauses++;
            rt = stepReef3DRuntime(rt, REEF_3D_FLOAT_HOME_MS - fhSplit + 15).state; // finishes float home while paused
            rt = reduceReef3DRuntime(rt, { type: "resume" }).state;
            check(rt);
          }
        } else if (r.next() < 0.08 || (rt.round.helper && rt.round.tides >= 3)) {
          const shouldDropHelper = rt.round.helper && rt.round.tides >= 3;
          maybePauseAndToggle(false, shouldDropHelper);
          if (rt.round.status !== "playing") {
            // Helper turned off with >= 3 tides -> step through full 1.6 s ending lock with random Pauses
            stepThroughOverEnding(rt.round);
            break;
          }
        }

        const moves = legalReef3DMoves(rt.round);
        expect(moves.length).toBeGreaterThan(0);
        const chosen = cfg.useHint ? (greedyReef3DMove(rt.round) ?? moves[0]) : r.pick(moves);

        const prevTides = rt.round.tides;
        rt = reduceReef3DRuntime(rt, { type: "place", ...chosen }).state;
        check(rt);
        totalDrops++;

        // If a tide started, verify round validity across seeded random Pause/Helper times inside hold & wash.
        if (rt.timeline.stage.kind === "tide") {
          totalTides++;
          tidesThisRound++;
          expect(rt.round.tides).toBe(prevTides + 1);
          if (lastTideMove >= 0) {
            expect(rt.round.moves - lastTideMove).toBeGreaterThanOrEqual(1);
          }
          lastTideMove = rt.round.moves;

          const holdSplit = 1 + r.int(REEF_3D_TIDE_HOLD_MS - 1);
          rt = stepReef3DRuntime(rt, holdSplit).state;
          check(rt);
          expect(isReef3DInputLocked(rt)).toBe(true);
          if (r.next() < 0.5 || (rt.round.helper && rt.round.tides >= 3)) {
            maybePauseAndToggle(true, rt.round.helper && rt.round.tides >= 3);
          }

          // Cross hold -> wash at 600 ms
          rt = stepReef3DRuntime(rt, REEF_3D_TIDE_HOLD_MS - holdSplit).state;
          check(rt);
          expect(isReef3DInputLocked(rt)).toBe(true);

          const washSplit = 1 + r.int(REEF_3D_TIDE_WASH_MS - 1);
          rt = stepReef3DRuntime(rt, washSplit).state;
          check(rt);
          if (r.next() < 0.5) maybePauseAndToggle(true);

          // Finish tide at 1500 ms
          rt = stepReef3DRuntime(rt, REEF_3D_TIDE_WASH_MS - washSplit).state;
          check(rt);

          if (rt.round.status === "over") {
            stepThroughOverEnding(rt.round);
          } else {
            expect(isReef3DInputLocked(rt)).toBe(false);
            // After a tide, a coral ALWAYS fits and the whole tray is proved placeable.
            expect(hasLegalReef3DMove(rt.round.board, rt.round.pieces, rt.round.rules.rocks)).toBe(true);
            expect(proveReef3DTray(rt.round.board, rt.round.pieces, rt.round.rules.rocks).placeable).toBe(true);
          }
        } else if (rt.timeline.stage.kind === "ending") {
          const settledBefore = rt.round;
          if (rt.timeline.stage.reason === "over") {
            stepThroughOverEnding(settledBefore);
          } else {
            // Pause at a seeded random time late in the 1.2 s win lock (700..1198 ms).
            const lateWinSplit = 700 + r.int(REEF_3D_WIN_LOCK_MS - 701);
            rt = stepReef3DRuntime(rt, lateWinSplit).state;
            check(rt);
            totalLateWinPauses++;
            maybePauseAndToggle(true);
            expect(rt.round).toEqual(settledBefore);
            rt = stepReef3DRuntime(rt, REEF_3D_WIN_LOCK_MS - lateWinSplit).state;
            check(rt);
            expect(rt.timeline.stage).toEqual({ kind: "ended", reason: "cleared" });
          }
        } else {
          // Advance partial time so clears & tray buds overlap with drops
          rt = stepReef3DRuntime(rt, 75).state;
          check(rt);
        }
      }

      if (tidesThisRound >= 2) multiTideRounds++;

      if (rt.round.status === "cleared") totalWins++;
      else if (rt.round.status === "over") totalOvers++;
      else if (cfg.level === "endless") {
        rt = reduceReef3DRuntime(rt, { type: "finish" }).state;
        check(rt);
        if (rt.timeline.stage.kind === "ending") {
          const settledBefore = rt.round;
          const rem = rt.timeline.stage.remainingMs;
          const split = rem > 1 ? 1 + r.int(rem - 1) : 0;
          if (split > 0) rt = stepReef3DRuntime(rt, split).state;
          maybePauseAndToggle(true);
          expect(rt.round).toEqual(settledBefore);
          rt = stepReef3DRuntime(rt, rem - split).state;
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
    expect(multiTideRounds).toBeGreaterThan(0);
    expect(totalWins).toBeGreaterThan(0);
    expect(totalOvers).toBeGreaterThan(0);
    expect(totalFinishes).toBeGreaterThan(0);
    expect(totalPauses).toBeGreaterThan(0);
    expect(totalLockPauses).toBeGreaterThan(0);
    expect(totalCalmPauses).toBeGreaterThan(0);
    expect(totalLateWinPauses).toBeGreaterThan(0);
    expect(totalHelperToggles).toBeGreaterThan(0);
    expect(totalLockHelperToggles).toBeGreaterThan(0);
    expect(totalHelperOffOvers).toBeGreaterThan(0);
  });
});
