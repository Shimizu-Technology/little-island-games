import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nextRandom } from "../src/arcade/types";
import {
  BOARD_CELLS,
  BOARD_SIZE,
  POLYP_INDEX,
  TRAY_SIZE,
} from "../src/arcade/games/reef-builder/play/corals";
import {
  MAKE_TEN_SUM,
  reef3DLevel,
  reef3DLevels,
} from "../src/arcade/games/reef-builder/play/levels3d";
import {
  hasLegalReef3DMove,
  validReef3DState,
  type Reef3DState,
  type Reef3DTrayPiece,
} from "../src/arcade/games/reef-builder/play/state";
import {
  createMakeTenFallbackTray,
  createReef3D,
  createReef3DRuntime,
  dealMakeTenReef3DTray,
  isReef3DInputLocked,
  KIND_DEALER_MAX_DRAWS,
  KIND_DEALER_MAX_PLACEMENTS,
  KIND_DEALER_MAX_TOTAL_PLACEMENTS,
  legalReef3DMoves,
  MAKE_TEN_FIRST_TRAY_VALUE,
  MAKE_TEN_MAX_VALUE,
  MAKE_TEN_MIN_VALUE,
  MAKE_TEN_OPENING_CELL,
  MAKE_TEN_OPENING_VALUE,
  MAKE_TEN_TIDE_WASH_ROWS,
  makeTenFinishingValues,
  previewMakeTenHover,
  previewReef3DPlacement,
  proveReef3DTray,
  reduceReef3D,
  reduceReef3DRuntime,
  REEF_3D_CLEAR_MS,
  REEF_3D_FLOAT_HOME_MS,
  REEF_3D_TIDE_HOLD_MS,
  REEF_3D_TIDE_LOCK_MS,
  REEF_3D_TIDE_WASH_MS,
  REEF_3D_TRAY_BUD_MS,
  REEF_3D_WIN_LOCK_MS,
  reef3DDisplay,
  reef3DEngine,
  reef3DResult,
  reef3DResultReady,
  reef3DSkillAssisted,
  resolveDropSpot,
  resumeReef3DRuntime,
  scoreReef3DDrop,
  stepReef3DRuntime,
  type Reef3DEvent,
  type Reef3DPlaceMode,
  type Reef3DRuntime,
  type Reef3DRuntimeInput,
} from "../src/arcade/games/reef-builder/play/engine3d";
import { edgesOf } from "./helpers/import-graph";
import { greedyReef3DMove } from "./helpers/reef-greedy";

const ROOT = path.resolve(__dirname, "..");
const PLAY_DIR = path.join(ROOT, "src/arcade/games/reef-builder/play");
const LEARN_LEVELS = reef3DLevels.filter((level) => level.world === "learn");

const EXPECTED_LEARN_NAMES = [
  "Two corals make ten",
  "Ten along the reef",
  "Find a number partner",
  "A cross of ten",
  "Three number corals",
  "Ten in two directions",
  "Leave room for ten",
  "A reef full of tens",
] as const;

const EXPECTED_LEARN_TARGETS = [2, 2, 3, 3, 4, 4, 5, 5] as const;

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

function makePiece(value: number, color = 1): Reef3DTrayPiece {
  return { shape: POLYP_INDEX, value, color, source: "dealt" };
}

function makeLearnState(
  levelId: `learn-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`,
  entries: readonly (readonly [number, number])[],
  pieces: (Reef3DTrayPiece | null)[],
  overrides: Partial<Reef3DState> = {},
): Reef3DState {
  const base = createReef3D(levelId, 101, overrides.helper ?? false);
  const board = Array<number>(BOARD_CELLS).fill(0);
  const appearance = Array<number>(BOARD_CELLS).fill(-1);
  for (const [idx, value] of entries) {
    board[idx] = value;
    appearance[idx] = (idx + value) % 4;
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

/** Generates a random valid settled Make Ten board (every row/col sum <= 9, no complete 10-line). */
function makeRandomSettledMakeTenBoard(seed: number, attempts: number): number[] {
  const r = makeRng(seed);
  const board = Array<number>(BOARD_CELLS).fill(0);
  const rowSum = Array<number>(BOARD_SIZE).fill(0);
  const colSum = Array<number>(BOARD_SIZE).fill(0);

  for (let i = 0; i < attempts; i++) {
    const row = r.int(BOARD_SIZE);
    const col = r.int(BOARD_SIZE);
    const idx = row * BOARD_SIZE + col;
    if (board[idx] !== 0) continue;
    const maxAllowed = Math.min(9 - rowSum[row], 9 - colSum[col]);
    if (maxAllowed < 1) continue;
    const value = 1 + r.int(maxAllowed);
    board[idx] = value;
    rowSum[row] += value;
    colSum[col] += value;
  }
  return board;
}

describe("RB1.06 Make Ten isolation, levels and opening state", () => {
  it("keeps play/ engine files pure, unwired and REEF_3D empty, with skill num.make-ten preserved", () => {
    // RB1.12's board view files draw and take touches (React, the GL stage, gestures); tests/reef-3d-board-imports.test.ts
    // pins what they may import and that they read no clock or random. Its band.ts and run.ts stay pure and are checked here.
    // RB1.13's screen-facing wiring (the 3D round, its store reads, the Pause part and the frame meter) is pinned by
    // tests/reef-3d-core-rules-part2.test.ts and tests/reef-3d-wiring.test.ts; its other modules stay pure and are checked here.
    // RB1.16 adds the accessible tray and reef (ReaderReef.tsx), a board view file.
    const board = ["Board3D.tsx", "ReaderReef.tsx", "Surface.tsx", "Surface.native.tsx", "Surface.web.tsx", "touchSurface.ts"];
    // RB1.19's whole.ts wires the registry details to the world switch.
    // RB1.17's Show me picture (ShowMe.tsx) is screen-facing too; its round, framing and modes stay pure and are checked here.
    const screenWiring = ["whole.ts", "Round3D.tsx", "RoundStore.tsx", "PauseExtra.tsx", "PauseMeter.tsx", "meter.ts", "ShowMe.tsx"];
    const wiring = new Set(["choose.ts", "entry.tsx", ...screenWiring, ...board]);
    const playFiles = walkTsFiles(PLAY_DIR).filter((f) => !wiring.has(path.basename(f)));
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
    // Every way a module can name another, read from its syntax (tests/helpers/import-graph.ts): a side-effect-only
    // `import "…"`, an `import()` and a `require()` count as well as `import … from`.
    const forbiddenSpecs = [
      /\/engine$/, /\/View$/, /\/geometry$/, /\/illustrated$/, /choose$/, /ArcadeScreen$/, /progress$/, /plays$/, /registry$/,
      /\/state\//, /kit3d/, /^(?:react|react-native|three|expo-)/,
    ];
    for (const file of playFiles) {
      for (const edge of edgesOf(ROOT, path.relative(ROOT, file))) {
        for (const pattern of forbiddenSpecs) {
          expect(edge.spec, `${path.basename(file)} names "${edge.spec}" (${pattern})`).not.toMatch(pattern);
        }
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

    for (const file of ["entry.tsx", ...screenWiring]) {
      const src = readFileSync(path.join(PLAY_DIR, file), "utf8");
      expect(src, file).not.toMatch(/\b(?:engine3d|dealer)\b/);
    }

    const playsSrc = readFileSync(path.join(ROOT, "src/arcade/plays.tsx"), "utf8");
    expect(playsSrc).toContain('skill: "num.make-ten"');
  });

  it("initializes all eight Make Ten levels (learn-1..learn-8) with exact names, targets, 4+fish at 56, opening 6, and no hearts", () => {
    expect(LEARN_LEVELS).toHaveLength(8);
    expect(LEARN_LEVELS.map((l) => l.id)).toEqual([
      "learn-1",
      "learn-2",
      "learn-3",
      "learn-4",
      "learn-5",
      "learn-6",
      "learn-7",
      "learn-8",
    ]);
    expect(LEARN_LEVELS.map((l) => l.name)).toEqual([...EXPECTED_LEARN_NAMES]);
    expect(LEARN_LEVELS.map((l) => l.target)).toEqual([...EXPECTED_LEARN_TARGETS]);

    for (const [idx, level] of LEARN_LEVELS.entries()) {
      expect(level.pool).toBe(1);
      expect(level.rocks).toEqual([]);
      expect(level.hearts).toBe(0);
      expect(level.helperHearts).toBe(0);
      expect(level.targetSum).toBe(MAKE_TEN_SUM);

      for (const helper of [false, true]) {
        const state = createReef3D(level.id, 300 + idx, helper);
        expect(validReef3DState(state), `${level.id} helper=${helper}`).toBe(true);
        expect(state.level).toBe(level.id);
        expect(state.rules.target).toBe(EXPECTED_LEARN_TARGETS[idx]);
        expect(state.rules.pool).toBe(1);
        expect(state.rules.rocks).toEqual([]);
        expect(state.rules.hearts).toBe(0);
        expect(state.rules.helperHearts).toBe(0);
        expect(state.rules.targetSum).toBe(MAKE_TEN_SUM);
        expect(state.hearts).toBe(0);
        expect(state.helper).toBe(helper);
        expect(state.helped).toBe(helper);
        expect(state.streak).toBe(0);
        expect(state.emptyDrops).toBe(0);
        expect(state.pastTen).toBe(0);
        expect(state.tides).toBe(0);
        expect(state.status).toBe("playing");

        // Starting 4 at space 56 with a trapped fish at 56
        expect(state.board[MAKE_TEN_OPENING_CELL]).toBe(MAKE_TEN_OPENING_VALUE);
        expect(state.board.filter((v) => v > 0)).toEqual([MAKE_TEN_OPENING_VALUE]);
        expect(state.fish).toEqual([MAKE_TEN_OPENING_CELL]);

        // Polyp-only tray with first tray number 6 and numbers 1..9
        expect(state.pieces.map((p) => p?.color)).toEqual([1, 2, 3]);
        expect(state.pieces[0]?.value).toBe(MAKE_TEN_FIRST_TRAY_VALUE);
        for (const piece of state.pieces) {
          expect(piece).not.toBeNull();
          expect(piece!.shape).toBe(POLYP_INDEX);
          expect(piece!.source).toBe("dealt");
          expect(piece!.value).toBeGreaterThanOrEqual(MAKE_TEN_MIN_VALUE);
          expect(piece!.value).toBeLessThanOrEqual(MAKE_TEN_MAX_VALUE);
        }
      }
    }
  });
});

describe("RB1.06 Make Ten clears, running-total previews and past-ten sum bubbles", () => {
  it("clears lines at exactly 10 with >= 2 numbers (2 numbers, 3+ numbers, and simultaneous row+col cross) and never at 9", () => {
    // 2-number clear: 4 at (7,0) + 6 at (7,1) clears row 7 and frees fish at 56
    const start = createReef3D("learn-1", 42, false);
    const afterSix = reduceReef3D(start, { type: "place", slot: 0, row: 7, col: 1 });
    expect(validReef3DState(afterSix)).toBe(true);
    expect(afterSix.lines).toBe(1);
    expect(afterSix.rescued).toBe(1);
    expect(afterSix.lastClear).toEqual([56, 57]);
    expect(afterSix.lastFishCells).toEqual([56]);
    expect(afterSix.board.every((v) => v === 0)).toBe(true);

    // 3-number clear: 2 + 3 + 5 = 10 on row 2; 9 does not clear
    const threeState = makeLearnState(
      "learn-5",
      [
        [2 * 8 + 0, 2],
        [2 * 8 + 3, 3],
      ],
      [makePiece(4, 1), makePiece(5, 2), makePiece(1, 3)],
    );
    const toNine = reduceReef3D(threeState, { type: "place", slot: 0, row: 2, col: 5 });
    expect(validReef3DState(toNine)).toBe(true);
    expect(toNine.lines).toBe(0);
    expect(toNine.board[2 * 8 + 5]).toBe(4);

    const toTen = reduceReef3D(threeState, { type: "place", slot: 1, row: 2, col: 5 });
    expect(validReef3DState(toTen)).toBe(true);
    expect(toTen.lines).toBe(1);
    expect(toTen.lastClear).toEqual([16, 19, 21]);
    expect(toTen.board[16]).toBe(0);
    expect(toTen.board[19]).toBe(0);
    expect(toTen.board[21]).toBe(0);

    // Cross of ten: row 3 has 4 + 2 = 6, col 4 has 3 + 3 = 6 -> placing 4 at (3,4) clears BOTH lines!
    const crossState = makeLearnState(
      "learn-4",
      [
        [3 * 8 + 0, 4],
        [3 * 8 + 2, 2],
        [0 * 8 + 4, 3],
        [6 * 8 + 4, 3],
      ],
      [makePiece(4, 1), makePiece(1, 2), makePiece(2, 3)],
      { fish: [3 * 8 + 2] },
    );
    const afterCross = reduceReef3D(crossState, { type: "place", slot: 0, row: 3, col: 4 });
    expect(validReef3DState(afterCross)).toBe(true);
    expect(afterCross.lines).toBe(2);
    expect(afterCross.rescued).toBe(1);
    // Shared intersection (3,4)=28 appears once in lastClear
    expect(afterCross.lastClear).toEqual([4, 24, 26, 28, 52]);
    // No multi-line bonus, no streak, no Clean Reef bonus: 1*10 + 2*80 + 1*50 = 220
    expect(afterCross.score).toBe(220);
    expect(afterCross.lastPoints).toBe(220);
    expect(afterCross.streak).toBe(0);
  });

  it("computes running row and column totals on valid hovers and exact sum bubbles on past-ten hovers", () => {
    const state = makeLearnState(
      "learn-2",
      [
        [7 * 8 + 0, 4], // row 7 has 4
        [2 * 8 + 1, 6], // col 1 has 6
        [4 * 8 + 0, 3], // row 4 has 3, col 0 has 4+3=7
        [4 * 8 + 4, 4], // row 4 has 3+4=7
      ],
      [makePiece(6, 1), makePiece(7, 2), makePiece(5, 3)],
    );

    // Valid non-clearing hover: 5 at (7, 3) -> row 7 = 4+5=9, col 3 = 5
    const fitHover = previewMakeTenHover(state, makePiece(5), 7, 3);
    expect(fitHover?.kind).toBe("fit");
    if (fitHover?.kind === "fit") {
      expect(fitHover.row).toBe(7);
      expect(fitHover.col).toBe(3);
      expect(fitHover.space).toBe(59);
      expect(fitHover.forgiven).toBe(false);
      expect(fitHover.rowSum).toEqual({
        axis: "row",
        index: 7,
        values: [4, 5],
        sum: 9,
        clears: false,
        exceeds: false,
        bubble: "4 + 5 = 9",
      });
      expect(fitHover.colSum).toEqual({
        axis: "col",
        index: 3,
        values: [5],
        sum: 5,
        clears: false,
        exceeds: false,
        bubble: "5 = 5",
      });
    }

    // Valid clearing hover: 6 at (7, 2) -> row 7 = 4+6=10 (clears!), col 2 = 6
    const clearHover = previewMakeTenHover(state, makePiece(6), 7, 2);
    expect(clearHover?.kind).toBe("fit");
    if (clearHover?.kind === "fit") {
      expect(clearHover.rowSum.sum).toBe(10);
      expect(clearHover.rowSum.clears).toBe(true);
      expect(clearHover.rowSum.bubble).toBe("4 + 6 = 10");
      expect(clearHover.colSum.sum).toBe(6);
      expect(clearHover.colSum.clears).toBe(false);
    }

    // Row-only past-ten hover: 7 at (7, 2) -> "4 + 7 = 11"
    const rowOver = previewMakeTenHover(state, makePiece(7), 7, 2);
    expect(rowOver?.kind).toBe("past-ten");
    if (rowOver?.kind === "past-ten") {
      expect(rowOver.overLines).toHaveLength(1);
      expect(rowOver.overLines[0]).toEqual({
        axis: "row",
        index: 7,
        values: [4, 7],
        sum: 11,
        clears: false,
        exceeds: true,
        bubble: "4 + 7 = 11",
      });
      expect(rowOver.colSum.exceeds).toBe(false);
    }

    // Column-only past-ten hover: 6 at (0, 1) -> col 1 has 6 -> "6 + 6 = 12"
    const colOver = previewMakeTenHover(state, makePiece(6), 0, 1);
    expect(colOver?.kind).toBe("past-ten");
    if (colOver?.kind === "past-ten") {
      expect(colOver.overLines).toHaveLength(1);
      expect(colOver.overLines[0].axis).toBe("col");
      expect(colOver.overLines[0].bubble).toBe("6 + 6 = 12");
    }

    // Dual-axis past-ten hover: 7 at (7, 1) -> row 7 "4 + 7 = 11" AND col 1 "6 + 7 = 13"
    const bothOver = previewMakeTenHover(state, makePiece(7), 7, 1);
    expect(bothOver?.kind).toBe("past-ten");
    if (bothOver?.kind === "past-ten") {
      expect(bothOver.overLines.map((l) => `${l.axis}:${l.bubble}`)).toEqual([
        "row:4 + 7 = 11",
        "col:6 + 7 = 13",
      ]);
    }

    // 3-number past-ten hover: 5 at (4, 2) -> row 4 has 3 at col 0 and 4 at col 4 -> "3 + 5 + 4 = 12"
    const threeOver = previewMakeTenHover(state, makePiece(5), 4, 2);
    expect(threeOver?.kind).toBe("past-ten");
    if (threeOver?.kind === "past-ten") {
      expect(threeOver.overLines.map((l) => l.bubble)).toEqual(["3 + 5 + 4 = 12"]);
    }

    // Occupied space with Helper off -> blocked (no past-ten bubble)
    expect(previewMakeTenHover(state, makePiece(7), 7, 0)).toEqual({
      kind: "blocked",
      row: 7,
      col: 0,
      space: 56,
    });

    // Edge forgiveness: 7.5 snaps to 7; 7.51 is off-board -> null
    expect(previewMakeTenHover(state, makePiece(7), 7.5, 2)?.kind).toBe("past-ten");
    expect(previewMakeTenHover(state, makePiece(7), 7.51, 2)).toBeNull();
    expect(previewMakeTenHover(state, makePiece(7), -0.51, 2)).toBeNull();

    // Non-Make-Ten state returns null
    const w1 = createReef3D("w1-1", 1, false);
    expect(previewMakeTenHover(w1, makePiece(1), 0, 0)).toBeNull();
  });
});

describe("RB1.06 past-ten refusal, confirm-twice (R9) and at-most-once counting", () => {
  it("refuses drag past-ten immediately at zero cost, counts at most once per piece+space, and counts again on new space or later tray", () => {
    const start = makeLearnState(
      "learn-1",
      [[7 * 8 + 0, 4]],
      [makePiece(7, 1), makePiece(7, 2), makePiece(1, 3)],
      { fish: [56] },
    );
    let rt = resumeReef3DRuntime(start);

    // Drag slot 0 (7) onto (7, 1) -> 4 + 7 = 11 -> immediate refused drop, counts once
    const drop1 = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: "drag" });
    rt = drop1.state;
    expect(validReef3DState(rt.round)).toBe(true);
    expect(rt.round.pastTen).toBe(1);
    expect(rt.round.helped).toBe(false);
    expect(rt.round.hearts).toBe(0);
    expect(rt.round.moves).toBe(0);
    expect(rt.round.pieces[0]?.value).toBe(7);
    expect(drop1.events.map((e) => e.kind)).toEqual(["past-ten-refused", "float-home-start"]);
    expect(drop1.events[0]).toMatchObject({
      kind: "past-ten-refused",
      slot: 0,
      row: 7,
      col: 1,
      space: 57,
      counted: true,
      pastTen: 1,
    });
    expect(isReef3DInputLocked(rt)).toBe(false);

    // Same slot (0) dragged onto same space (7, 1) again -> floats home, NOT counted again
    const drop2 = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1 });
    rt = drop2.state;
    expect(rt.round.pastTen).toBe(1);
    expect(drop2.events[0]).toMatchObject({ kind: "past-ten-refused", counted: false, pastTen: 1 });

    // Same slot (0) dragged onto a DIFFERENT past-ten space (7, 2) -> counts again!
    const drop3 = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 2, mode: "drag" });
    rt = drop3.state;
    expect(rt.round.pastTen).toBe(2);
    expect(drop3.events[0]).toMatchObject({ kind: "past-ten-refused", space: 58, counted: true, pastTen: 2 });

    // Different piece in slot 1 (also value 7) on space (7, 1) -> counts once for slot 1
    const drop4 = reduceReef3DRuntime(rt, { type: "place", slot: 1, row: 7, col: 1, mode: "drag" });
    rt = drop4.state;
    expect(rt.round.pastTen).toBe(3);
    expect(drop4.events[0]).toMatchObject({ kind: "past-ten-refused", slot: 1, counted: true, pastTen: 3 });

    // Place all 3 pieces legally elsewhere so a fresh tray is dealt, then test a new number on (7, 1)
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 1 }).state;
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 1, row: 1, col: 2 }).state;
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 2, row: 2, col: 3 }).state;
    expect(rt.round.pieces.every((p) => p !== null)).toBe(true);
    expect(rt.timeline.pastTenCounted).toEqual([]);

    // Inject a 7 in slot 0 of the new tray via board state? Even better: find a space where any new tray piece > 6
    // or verify directly on a freshly dealt tray by placing all 3 on a custom board with a 9 at (7,0)
    const laterBoard = makeLearnState(
      "learn-1",
      [[7 * 8 + 0, 9]], // row 7 has 9 -> any number 2..9 at (7,1) passes 10!
      [makePiece(2, 1), null, null],
    );
    let rtLater = resumeReef3DRuntime(laterBoard);
    // Drop slot 0 (2) on (7, 1) -> 9 + 2 = 11 -> pastTen = 1
    rtLater = reduceReef3DRuntime(rtLater, { type: "place", slot: 0, row: 7, col: 1 }).state;
    expect(rtLater.round.pastTen).toBe(1);
    // Place slot 0 legally at (0, 1) -> tray empties -> fresh tray dealt with new numbers
    rtLater = reduceReef3DRuntime(rtLater, { type: "place", slot: 0, row: 0, col: 1 }).state;
    expect(rtLater.round.pieces.every((p) => p !== null)).toBe(true);
    const overSlot = rtLater.round.pieces.findIndex((p) => p !== null && p.value >= 2);
    expect(overSlot).toBeGreaterThanOrEqual(0);
    // Drop the new tray's number on the SAME space (7, 1) -> counts again!
    const laterDrop = reduceReef3DRuntime(rtLater, { type: "place", slot: overSlot, row: 7, col: 1 });
    expect(laterDrop.state.round.pastTen).toBe(2);
    expect(laterDrop.events[0]).toMatchObject({ kind: "past-ten-refused", counted: true, pastTen: 2 });
  });

  it("enforces confirm-twice in tap, keyboard and VoiceOver play, and shares at-most-once memory across all four modes", () => {
    const confirmModes: readonly Reef3DPlaceMode[] = ["tap", "keyboard", "voiceover"];

    for (const mode of confirmModes) {
      const start = makeLearnState(
        "learn-1",
        [[7 * 8 + 0, 4]],
        [makePiece(7, 1), makePiece(2, 2), makePiece(3, 3)],
      );
      let rt = resumeReef3DRuntime(start);

      // 1st confirm shows sum bubble only: not a drop, no float home, not counted
      const first = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode });
      rt = first.state;
      expect(first.events.map((e) => e.kind)).toEqual(["past-ten-preview"]);
      expect(rt.round.pastTen).toBe(0);
      expect(rt.round.helped).toBe(false);
      expect(rt.timeline.floatHomes).toEqual([]);
      expect(reef3DDisplay(rt).pastTenPreview).toMatchObject({
        slot: 0,
        row: 7,
        col: 1,
        space: 57,
        value: 7,
      });
      expect(reef3DDisplay(rt).pastTenPreview?.overLines[0].bubble).toBe("4 + 7 = 11");

      // Confirming a different past-ten space moves the preview without counting
      const moved = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 2, mode });
      rt = moved.state;
      expect(moved.events.map((e) => e.kind)).toEqual(["past-ten-preview"]);
      expect(rt.round.pastTen).toBe(0);
      expect(reef3DDisplay(rt).pastTenPreview?.space).toBe(58);

      // Pause clears the preview without counting
      const paused = reduceReef3DRuntime(rt, { type: "pause" }).state;
      expect(paused.timeline.pastTenPreview).toBeNull();
      rt = reduceReef3DRuntime(paused, { type: "resume" }).state;

      // Confirm (7, 1) twice: 1st previews, 2nd refuses and counts ONCE
      rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode }).state;
      expect(rt.round.pastTen).toBe(0);
      const second = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode });
      rt = second.state;
      expect(second.events.map((e) => e.kind)).toEqual(["past-ten-refused", "float-home-start"]);
      expect(second.events[0]).toMatchObject({ counted: true, pastTen: 1 });
      expect(rt.round.pastTen).toBe(1);
      expect(rt.round.helped).toBe(false);
      expect(rt.timeline.pastTenPreview).toBeNull();

      // 3rd + 4th confirm on same space with same slot: 3rd previews, 4th refuses with counted: false
      const third = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode });
      rt = third.state;
      expect(third.events.map((e) => e.kind)).toEqual(["past-ten-preview"]);
      expect(rt.round.pastTen).toBe(1);

      const fourth = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode });
      rt = fourth.state;
      expect(fourth.events.map((e) => e.kind)).toEqual(["past-ten-refused", "float-home-start"]);
      expect(fourth.events[0]).toMatchObject({ counted: false, pastTen: 1 });
      expect(rt.round.pastTen).toBe(1);

      // Trying every OTHER mode (drag + other confirm modes) on the same slot+space still never double-counts!
      const dragAfter = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: "drag" });
      rt = dragAfter.state;
      expect(dragAfter.events[0]).toMatchObject({ kind: "past-ten-refused", counted: false, pastTen: 1 });
      expect(rt.round.pastTen).toBe(1);

      for (const otherMode of confirmModes) {
        rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: otherMode }).state;
        const again = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: otherMode });
        rt = again.state;
        expect(again.events[0]).toMatchObject({ kind: "past-ten-refused", counted: false, pastTen: 1 });
        expect(rt.round.pastTen).toBe(1);
      }
    }

    // Reverse cross-mode: drag counts first, then tap/keyboard/VoiceOver never increment pastTen
    const startDrag = makeLearnState("learn-1", [[7 * 8 + 0, 4]], [makePiece(7, 1), makePiece(1, 2), null]);
    let rt = resumeReef3DRuntime(startDrag);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: "drag" }).state;
    expect(rt.round.pastTen).toBe(1);
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: "tap" }).state;
    const tapConfirm = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: "tap" });
    expect(tapConfirm.state.round.pastTen).toBe(1);
    expect(tapConfirm.events[0]).toMatchObject({ kind: "past-ten-refused", counted: false, pastTen: 1 });

    // Off-board and occupied drops never increment pastTen
    const offBoard = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 8, col: 0, mode: "drag" });
    expect(offBoard.state.round.pastTen).toBe(1);
    expect(offBoard.events.map((e) => e.kind)).toEqual(["float-home-start"]);

    const occupied = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 0, mode: "drag" });
    expect(occupied.state.round.pastTen).toBe(1);
    expect(occupied.events.map((e) => e.kind)).toEqual(["float-home-start"]);
  });

  it("resets at-most-once memory on resume so the same number on the same space counts again while keeping credit and 3 stars unchanged", () => {
    const nearWin = makeLearnState(
      "learn-1",
      [[7 * 8 + 0, 4]],
      [makePiece(7, 1), makePiece(6, 2), makePiece(1, 3)],
      { fish: [56], lines: 1 },
    );
    let rt = resumeReef3DRuntime(nearWin);

    // Before resume: first drag counts once, repeat on same slot+space does not count again
    const first = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: "drag" });
    rt = first.state;
    expect(first.events[0]).toMatchObject({ kind: "past-ten-refused", counted: true, pastTen: 1 });
    expect(rt.round.pastTen).toBe(1);
    expect(rt.round.helped).toBe(false);
    expect(reef3DSkillAssisted(rt.round)).toBe(true);

    const repeatBeforeResume = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: "drag" });
    rt = repeatBeforeResume.state;
    expect(repeatBeforeResume.events[0]).toMatchObject({ kind: "past-ten-refused", counted: false, pastTen: 1 });
    expect(rt.round.pastTen).toBe(1);

    // After resume: at-most-once memory starts empty (accepted SF1 departure from :603),
    // so repeating the same slot on the same space increments pastTen again, while credit
    // (`pastTen > 0`), `helped` and 3-star completion remain identical.
    let resumed = resumeReef3DRuntime(rt.round);
    expect(resumed.timeline.pastTenCounted).toEqual([]);
    expect(resumed.round.pastTen).toBe(1);

    const afterResume = reduceReef3DRuntime(resumed, { type: "place", slot: 0, row: 7, col: 1, mode: "drag" });
    resumed = afterResume.state;
    expect(afterResume.events[0]).toMatchObject({ kind: "past-ten-refused", counted: true, pastTen: 2 });
    expect(resumed.round.pastTen).toBe(2);
    expect(resumed.round.helped).toBe(false);
    expect(reef3DSkillAssisted(resumed.round)).toBe(true);

    // Finish the level (slot 1 = 6 next to 4 at 56) -> still 3 stars and assisted credit
    const won = reduceReef3DRuntime(resumed, { type: "place", slot: 1, row: 7, col: 1, mode: "drag" });
    expect(won.state.round.status).toBe("cleared");
    expect(won.state.round.helped).toBe(false);
    expect(won.state.round.pastTen).toBe(2);
    expect(reef3DResult(won.state.round)?.stars).toBe(3);
    expect(reef3DSkillAssisted(won.state.round)).toBe(true);
  });
});

describe("RB1.06 Helper forgiving drop and mid-round Helper toggle in Make Ten", () => {
  it("redirects only from an occupied space and never from a past-ten space (reusing resolveDropSpot)", () => {
    const state = makeLearnState(
      "learn-1",
      [[7 * 8 + 0, 4]], // space (7, 0) occupied by 4
      [makePiece(7, 1), makePiece(2, 2), makePiece(3, 3)],
      { helper: true, helped: true },
    );

    // Occupied space (7, 0) with 7: neighbours (6, 0) and (7, 1) exceed 10, so redirects to (6, 1)!
    const fromOccupied = resolveDropSpot(state, makePiece(7), 7, 0);
    expect(fromOccupied).toEqual({ row: 6, col: 1, forgiven: true });

    const hoverOccupied = previewMakeTenHover(state, makePiece(7), 7, 0);
    expect(hoverOccupied?.kind).toBe("fit");
    if (hoverOccupied?.kind === "fit") {
      expect(hoverOccupied.forgiven).toBe(true);
      expect(hoverOccupied.row).toBe(6);
      expect(hoverOccupied.col).toBe(1);
    }

    // Empty past-ten space (7, 1) with 7: even though (6, 1) right above it is legal, NEVER redirects!
    expect(resolveDropSpot(state, makePiece(7), 7, 1)).toBeNull();
    expect(previewReef3DPlacement(state, makePiece(7), 7, 1)).toBeNull();
    const hoverPastTen = previewMakeTenHover(state, makePiece(7), 7, 1);
    expect(hoverPastTen?.kind).toBe("past-ten");

    // Dropping on past-ten space with Helper ON still counts as past-ten refusal
    let rt = resumeReef3DRuntime(state);
    const dropPastTen = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1, mode: "drag" });
    expect(dropPastTen.state.round.pastTen).toBe(1);
    expect(dropPastTen.events[0]).toMatchObject({ kind: "past-ten-refused", counted: true });

    // Dropping on occupied space (7, 0) with Helper ON lands at (6, 1) with forgiven: true, pastTen: 0
    const dropOccupied = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 0, mode: "drag" });
    expect(dropOccupied.state.round.pastTen).toBe(0);
    expect(dropOccupied.state.round.board[6 * 8 + 1]).toBe(7);
    expect(dropOccupied.events[0]).toMatchObject({ kind: "place", row: 6, col: 1, forgiven: true });

    // Helper ON with fractional coordinates: (7.1, 0.1) redirects from occupied (7,0) -> (6,1);
    // (7.1, 1.1) snaps to empty past-ten (7,1) -> NEVER redirects!
    expect(resolveDropSpot(state, makePiece(7), 7.1, 0.1)).toEqual({ row: 6, col: 1, forgiven: true });
    expect(resolveDropSpot(state, makePiece(7), 7.1, 1.1)).toBeNull();

    // Helper off does not redirect from occupied space
    const helperOffState = { ...state, helper: false };
    expect(resolveDropSpot(helperOffState, makePiece(7), 7, 0)).toBeNull();

    // Helper toggle in Make Ten keeps hearts 0 and never ends out-of-hearts even with >= 3 tides
    const multiTideState = makeLearnState("learn-2", [[7 * 8 + 0, 4]], [makePiece(6, 1), null, null], {
      helper: true,
      helped: true,
      tides: 4,
    });
    rt = resumeReef3DRuntime(multiTideState);
    const turnedOff = reduceReef3DRuntime(rt, { type: "helper", enabled: false });
    expect(turnedOff.state.round.helper).toBe(false);
    expect(turnedOff.state.round.helped).toBe(true);
    expect(turnedOff.state.round.hearts).toBe(0);
    expect(turnedOff.state.round.status).toBe("playing");
    expect(turnedOff.state.timeline.stage).toEqual({ kind: "playing" });
    expect(turnedOff.state.timeline.pendingOver).toBe(false);
  });
});

describe("RB1.06 Make Ten number dealer (proved trays, 10-finisher guarantee, 12-draw three-1s fallback)", () => {
  it("computes exact finishing values and deals proved trays containing a 10-finisher across varied boards", () => {
    // Empty board: no number 1..9 finishes a line
    expect(makeTenFinishingValues(Array<number>(BOARD_CELLS).fill(0))).toEqual([]);

    // Opening board (4 at 56): only 6 finishes a 10-line
    const opening = Array<number>(BOARD_CELLS).fill(0);
    opening[56] = 4;
    expect(makeTenFinishingValues(opening)).toEqual([6]);

    // Conflicting sums: single open cell (0,0) has rowSum=7, colSum=9.
    // To clear row 0 would need 3, which makes col 0 = 12 > 10 (illegal!), so only 1 is a valid finisher!
    const conflict = Array<number>(BOARD_CELLS).fill(1);
    conflict[0] = 0; // (0,0) open -> row 0 has seven 1s (sum 7)
    conflict[8] = 3; // col 0 has 3 + six 1s = sum 9
    expect(makeTenFinishingValues(conflict)).toEqual([1]);

    // Test 80 random settled boards across densities: every dealt tray is proved placeable,
    // respects bounds, is deterministic, and includes a finisher whenever one exists.
    for (let i = 0; i < 80; i++) {
      const board = makeRandomSettledMakeTenBoard(5000 + i, 5 + (i % 50));
      const finishers = makeTenFinishingValues(board);
      const dealt = dealMakeTenReef3DTray(board, 9000 + i);
      const again = dealMakeTenReef3DTray(board, 9000 + i);
      expect(dealt).toEqual(again);

      expect(dealt.kind).toBe("dealt");
      if (dealt.kind !== "dealt") continue;
      expect(dealt.draws).toBeGreaterThanOrEqual(1);
      expect(dealt.draws).toBeLessThanOrEqual(KIND_DEALER_MAX_DRAWS);
      expect(dealt.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_TOTAL_PLACEMENTS);
      expect(dealt.pieces).toHaveLength(TRAY_SIZE);
      expect(dealt.pieces.every((p) => p.shape === POLYP_INDEX && p.value >= 1 && p.value <= 9)).toBe(true);

      const proof = proveReef3DTray(board, dealt.pieces, [], { targetSum: MAKE_TEN_SUM });
      expect(proof.placeable).toBe(true);
      if (finishers.length > 0 && !dealt.fallback) {
        expect(dealt.pieces.some((p) => finishers.includes(p.value))).toBe(true);
      }
    }
  });

  it("enforces the 12-draw and 2,000-placement cap with three-1s fallback, handles 1–2 open spaces, and returns full only at 0 open spaces", () => {
    const board = Array<number>(BOARD_CELLS).fill(0);
    board[56] = 4;

    // Force 12 failed draws via placement cap = 0 -> falls back to three 1s after exactly 12 draws
    const capped = dealMakeTenReef3DTray(board, 77, [], { maxPlacements: 0 });
    expect(capped.kind).toBe("dealt");
    if (capped.kind === "dealt") {
      expect(capped.fallback).toBe(true);
      expect(capped.draws).toBe(KIND_DEALER_MAX_DRAWS);
      expect(capped.triedPlacements).toBe(0);
      expect(capped.pieces).toEqual(createMakeTenFallbackTray());
      expect(capped.pieces.map((p) => p.value)).toEqual([1, 1, 1]);
    }

    // With maxPlacements = 1 (can never prove a 3-piece tray), stops after 12 draws and at most 12 tried placements
    const oneStep = dealMakeTenReef3DTray(board, 77, [], { maxPlacements: 1 });
    expect(oneStep.kind).toBe("dealt");
    if (oneStep.kind === "dealt") {
      expect(oneStep.fallback).toBe(true);
      expect(oneStep.draws).toBe(KIND_DEALER_MAX_DRAWS);
      expect(oneStep.triedPlacements).toBeLessThanOrEqual(KIND_DEALER_MAX_DRAWS);
      expect(oneStep.pieces.map((p) => p.value)).toEqual([1, 1, 1]);
    }

    // Default cap constant check & direct DFS cap test with targetSum: 10
    expect(KIND_DEALER_MAX_PLACEMENTS).toBe(2_000);
    expect(KIND_DEALER_MAX_DRAWS).toBe(12);
    expect(KIND_DEALER_MAX_TOTAL_PLACEMENTS).toBe(24_000);

    // Unplaceable 3-piece Make Ten tray (two 5s fit on board, third 9 cannot fit anywhere on row/col sums 5+):
    // proveReef3DTray enforces maxPlacements and sets capped: true when budget runs out
    const capBoard = Array<number>(BOARD_CELLS).fill(0);
    for (let i = 0; i < BOARD_SIZE; i++) capBoard[i * BOARD_SIZE + i] = 5; // every row/col sum = 5 -> 6..9 never fit
    const unplaceableTray = [makePiece(1, 1), makePiece(1, 2), makePiece(6, 3)];
    const cappedProof = proveReef3DTray(capBoard, unplaceableTray, [], { targetSum: MAKE_TEN_SUM, maxPlacements: 25 });
    expect(cappedProof.placeable).toBe(false);
    expect(cappedProof.capped).toBe(true);
    expect(cappedProof.triedPlacements).toBe(25);

    // 1 open space at (7, 7) where row 7 sums to 7 and col 7 sums to 7 (all other cells 1, sums 8):
    // 3 clears row 7 + col 7 (opening 15 spaces), so a normal draw proves all 3 placeable!
    const oneOpenClearable = Array<number>(BOARD_CELLS).fill(1);
    oneOpenClearable[63] = 0;
    const dealtOneOpen = dealMakeTenReef3DTray(oneOpenClearable, 123);
    expect(dealtOneOpen.kind).toBe("dealt");
    if (dealtOneOpen.kind === "dealt") {
      expect(dealtOneOpen.fallback).toBe(false);
      expect(dealtOneOpen.pieces.some((p) => p.value === 3)).toBe(true);
      expect(proveReef3DTray(oneOpenClearable, dealtOneOpen.pieces, [], { targetSum: MAKE_TEN_SUM }).placeable).toBe(true);
    }

    // 2 open spaces where no draw clears enough room (forced via maxPlacements: 2) -> three 1s fallback,
    // and the child can place as many 1s as fit (up to the 2 open spaces)!
    const twoOpen = Array<number>(BOARD_CELLS).fill(1);
    twoOpen[62] = 0;
    twoOpen[63] = 0;
    const dealtTwoOpenFallback = dealMakeTenReef3DTray(twoOpen, 123, [], { maxPlacements: 2 });
    expect(dealtTwoOpenFallback.kind).toBe("dealt");
    if (dealtTwoOpenFallback.kind === "dealt") {
      expect(dealtTwoOpenFallback.fallback).toBe(true);
      expect(dealtTwoOpenFallback.pieces.map((p) => p.value)).toEqual([1, 1, 1]);
      expect(hasLegalReef3DMove(twoOpen, dealtTwoOpenFallback.pieces, [], MAKE_TEN_SUM)).toBe(true);
    }

    // 0 open spaces (64 ones, every row/col sums to 8 <= 9) -> returns full
    const zeroOpen = Array<number>(BOARD_CELLS).fill(1);
    expect(dealMakeTenReef3DTray(zeroOpen, 123).kind).toBe("full");
  });
});

describe("RB1.06 silent number swap and no-open-space 2-row gentle tide", () => {
  it("swaps tray silently at zero cost without setting helped or locking input when no number fits while >= 1 space is open", () => {
    // Every row has sum 7 (one 7 per row on the diagonal? Wait: 7 on diagonal (r,r) means EVERY row has sum 7
    // AND EVERY col has sum 7, so ONLY values 1..3 fit anywhere, while 56 spaces are open!)
    const diagSevens: [number, number][] = Array.from({ length: BOARD_SIZE }, (_, i) => [i * BOARD_SIZE + i, 7]);
    // Tray has slot 0 = 2 (fits everywhere open, sum 9), slot 1 = 8 (fits nowhere!), slot 2 = 9 (fits nowhere!)
    const state = makeLearnState("learn-3", diagSevens, [makePiece(2, 1), makePiece(8, 2), makePiece(9, 3)], {
      pastTen: 1,
    });
    expect(validReef3DState(state)).toBe(true);

    let rt = resumeReef3DRuntime(state);
    // Count a past-ten refusal on slot 1 at (0, 1) before the swap (row 0 has 7 -> 7+8=15 > 10)
    rt = reduceReef3DRuntime(rt, { type: "place", slot: 1, row: 0, col: 1, mode: "drag" }).state;
    expect(rt.round.pastTen).toBe(2);
    expect(rt.timeline.pastTenCounted).toContain(1 * BOARD_CELLS + 1);
    // Before placing slot 0, slots 1 and 2 are dimmed
    expect(reef3DDisplay(rt).dimmed).toEqual([false, true, true]);

    // Place slot 0 (2) at (0, 1) -> row 0 becomes 7+2=9, col 1 becomes 7+2=9 (no clear).
    // Remaining tray [null, 8, 9] fits nowhere while 55 spaces are open -> silent swap!
    const placed = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 0, col: 1 });
    rt = placed.state;
    expect(validReef3DState(rt.round)).toBe(true);
    expect(placed.events.map((e) => e.kind)).toEqual(["place", "tray-swap", "tray-bud-start"]);
    expect(isReef3DInputLocked(rt)).toBe(false);
    expect(rt.timeline.stage).toEqual({ kind: "playing" });
    expect(rt.round.helped).toBe(false);
    expect(rt.round.hearts).toBe(0);
    expect(rt.round.tides).toBe(0);
    expect(rt.round.pastTen).toBe(2); // unchanged
    expect(rt.round.pieces.every((p) => p !== null)).toBe(true);
    expect(hasLegalReef3DMove(rt.round.board, rt.round.pieces, [], MAKE_TEN_SUM)).toBe(true);
    // New tray is proved placeable and resets pastTenCounted
    expect(proveReef3DTray(rt.round.board, rt.round.pieces, [], { targetSum: MAKE_TEN_SUM }).placeable).toBe(true);
    expect(rt.timeline.pastTenCounted).toEqual([]);
  });

  it("triggers a 2-row gentle tide ONLY at 0 open spaces (64 numbers) with no hearts, unchanged helped/pastTen, and fresh fitting tray", () => {
    // 63 ones + 1 open space at (7, 7). Every row/col sums to 8 (row 7 & col 7 sum to 7).
    // Fish at (0, 0) (kept!) and (7, 0) (washed off uncounted!).
    const entries: [number, number][] = [];
    for (let i = 0; i < BOARD_CELLS - 1; i++) entries.push([i, 1]);
    const state = makeLearnState("learn-4", entries, [makePiece(1, 1), makePiece(8, 2), makePiece(9, 3)], {
      fish: [0, 56],
      lines: 1,
      rescued: 2,
      score: 300,
      pastTen: 1,
    });
    expect(validReef3DState(state)).toBe(true);

    let rt = resumeReef3DRuntime(state);
    // Drop 1 at (7, 7) -> all 64 cells hold 1 (every row/col sum = 8 < 10, 0 open spaces) -> 2-row gentle tide!
    const dropped = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 7 });
    rt = dropped.state;
    expect(validReef3DState(rt.round)).toBe(true);
    expect(dropped.events.map((e) => e.kind)).toEqual(["place", "tide-hold-start"]);

    // Settled round already has rows 7 and 6 washed (16 open spaces), hearts 0, helped false, fresh fitting tray
    expect(rt.round.hearts).toBe(0);
    expect(rt.round.helped).toBe(false);
    expect(rt.round.pastTen).toBe(1);
    expect(rt.round.tides).toBe(1);
    expect(rt.round.lines).toBe(1);
    expect(rt.round.rescued).toBe(2); // washed fish at 56 is NOT counted
    expect(rt.round.score).toBe(310); // +10 for placing the 1-cell Polyp, 0 tide penalty
    expect(rt.round.fish).toEqual([0]); // fish at row 0 kept, fish at row 7 swam off
    expect(rt.round.status).toBe("playing");

    // Exactly 2 rows washed (rows 7 and 6 -> 16 open spaces), rows 0..5 untouched
    const openCount = rt.round.board.filter((v) => v === 0).length;
    expect(openCount).toBe(MAKE_TEN_TIDE_WASH_ROWS * BOARD_SIZE);
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        expect(rt.round.board[r * BOARD_SIZE + c]).toBe(1);
      }
    }
    for (let r = 6; r < 8; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        expect(rt.round.board[r * BOARD_SIZE + c]).toBe(0);
      }
    }
    expect(rt.round.pieces.every((p) => p !== null)).toBe(true);
    expect(hasLegalReef3DMove(rt.round.board, rt.round.pieces, [], MAKE_TEN_SUM)).toBe(true);
    expect(proveReef3DTray(rt.round.board, rt.round.pieces, [], { targetSum: MAKE_TEN_SUM }).placeable).toBe(true);
    // Rows 0..5 sum to 8 and cols 0..7 sum to 6 -> 4 finishes any column -> dealt tray includes 4!
    expect(rt.round.pieces.some((p) => p?.value === 4)).toBe(true);

    // During 0.6 s hold: locked, hearts = 0 (NEVER 1!), pre-tide 64-number board shown, input refused
    expect(isReef3DInputLocked(rt)).toBe(true);
    const holdDisp = reef3DDisplay(rt);
    expect(holdDisp.hearts).toBe(0);
    expect(holdDisp.board.every((v) => v === 1)).toBe(true);
    expect(holdDisp.washingRows).toEqual([]);
    expect(reduceReef3DRuntime(rt, { type: "pick", slot: 0 }).events).toEqual([]);

    // Advance 599 ms: still in hold
    const at599 = stepReef3DRuntime(rt, REEF_3D_TIDE_HOLD_MS - 1);
    expect(at599.events).toEqual([]);
    expect(reef3DDisplay(at599.state).hearts).toBe(0);

    // Advance 1 ms (600 ms): enters 0.9 s wash showing rows [7, 6] and hearts = 0
    const at600 = stepReef3DRuntime(at599.state, 1);
    expect(at600.events).toEqual([
      {
        kind: "tide-wash-start",
        at: REEF_3D_TIDE_HOLD_MS,
        durationMs: REEF_3D_TIDE_WASH_MS,
        washedRows: [7, 6],
        hearts: 0,
        tides: 1,
      },
    ]);
    expect(reef3DDisplay(at600.state).hearts).toBe(0);
    expect(reef3DDisplay(at600.state).washingRows).toEqual([7, 6]);

    // Advance 899 ms (1499 ms): still locked in wash
    const at1499 = stepReef3DRuntime(at600.state, REEF_3D_TIDE_WASH_MS - 1);
    expect(isReef3DInputLocked(at1499.state)).toBe(true);

    // Advance 1 ms (1500 ms): tide done, unlocked, fresh tray buds 150 ms
    const at1500 = stepReef3DRuntime(at1499.state, 1);
    expect(at1500.events).toEqual([
      { kind: "tide-done", at: REEF_3D_TIDE_LOCK_MS },
      { kind: "tray-bud-start", at: REEF_3D_TIDE_LOCK_MS, durationMs: REEF_3D_TRAY_BUD_MS },
    ]);
    expect(isReef3DInputLocked(at1500.state)).toBe(false);
    expect(reef3DDisplay(at1500.state).hearts).toBe(0);
    expect(reef3DDisplay(at1500.state).washingRows).toEqual([]);

    // Also verify when the LAST piece in the tray ([1, null, null]) fills the 64th cell:
    // tide runs first (never attempts a 0-open-space refill), washes 2 rows, deals fresh fitting tray.
    const lastPieceState = makeLearnState("learn-4", entries, [makePiece(1, 1), null, null], { lines: 1 });
    const lastDropped = reduceReef3DRuntime(resumeReef3DRuntime(lastPieceState), {
      type: "place",
      slot: 0,
      row: 7,
      col: 7,
    });
    expect(validReef3DState(lastDropped.state.round)).toBe(true);
    expect(lastDropped.events.map((e) => e.kind)).toEqual(["place", "tide-hold-start"]);
    expect(lastDropped.state.round.board.filter((v) => v === 0)).toHaveLength(16);
    expect(lastDropped.state.round.pieces.every((p) => p !== null)).toBe(true);
  });
});

describe("RB1.06 scoring, 3 stars, skill credit separation and no clock/idle", () => {
  it("scores strictly cells*10 + lines*80 + fish*50 with no streak, multi-line or Clean Reef bonus", () => {
    // Base formula vs Make Ten flag
    expect(scoreReef3DDrop({ cells: 1, lines: 2, fish: 1, streak: 5, cleanReef: true, makeTen: true })).toBe(
      1 * 10 + 2 * 80 + 1 * 50,
    );
    expect(scoreReef3DDrop({ cells: 1, lines: 1, fish: 1, streak: 3, cleanReef: true, makeTen: true })).toBe(140);

    // Clearing the whole board in Make Ten (6 next to starting 4) gives NO Clean Reef bonus and streak stays 0
    const s0 = createReef3D("learn-1", 11, false);
    const prev = previewReef3DPlacement(s0, s0.pieces[0]!, 7, 1);
    expect(prev).not.toBeNull();
    expect(prev!.nextBoard.every((v) => v === 0)).toBe(true);
    expect(prev!.cleanReef).toBe(false);
    expect(prev!.nextStreak).toBe(0);
    expect(prev!.nextEmptyDrops).toBe(0);
    expect(prev!.points).toBe(140); // 1*10 + 1*80 + 1*50

    const s1 = reduceReef3D(s0, { type: "place", slot: 0, row: 7, col: 1 });
    expect(s1.score).toBe(140);
    expect(s1.streak).toBe(0);
    expect(s1.emptyDrops).toBe(0);
  });

  it("always awards 3 stars on Make Ten finish while preserving helped, pastTen and skill credit cleanly", () => {
    const cases: readonly {
      readonly label: string;
      readonly helped: boolean;
      readonly pastTen: number;
      readonly tides: number;
      readonly expectedAssisted: boolean;
    }[] = [
      { label: "clean own learning", helped: false, pastTen: 0, tides: 0, expectedAssisted: false },
      { label: "no-open-space tides only (still own learning!)", helped: false, pastTen: 0, tides: 3, expectedAssisted: false },
      { label: "pastTen drop (assisted credit, still 3 stars)", helped: false, pastTen: 2, tides: 0, expectedAssisted: true },
      { label: "Helper used (assisted credit, still 3 stars)", helped: true, pastTen: 0, tides: 0, expectedAssisted: true },
      { label: "Helper + pastTen + tides (still 3 stars)", helped: true, pastTen: 4, tides: 2, expectedAssisted: true },
    ];

    for (const c of cases) {
      // One line away from target (learn-1 target = 2, start with lines = 1)
      const nearWin = makeLearnState("learn-1", [[7 * 8 + 0, 4]], [makePiece(6, 1), makePiece(1, 2), null], {
        fish: [56],
        lines: 1,
        rescued: 1,
        score: 140,
        helper: c.helped,
        helped: c.helped,
        pastTen: c.pastTen,
        tides: c.tides,
      });
      expect(validReef3DState(nearWin), c.label).toBe(true);

      let rt = resumeReef3DRuntime(nearWin);
      const win = reduceReef3DRuntime(rt, { type: "place", slot: 0, row: 7, col: 1 });
      rt = win.state;
      expect(validReef3DState(rt.round), c.label).toBe(true);
      expect(rt.round.status).toBe("cleared");
      expect(rt.round.helped).toBe(c.helped);
      expect(rt.round.pastTen).toBe(c.pastTen);
      expect(rt.round.tides).toBe(c.tides);

      const immediate = reef3DResult(rt.round);
      expect(immediate?.cleared, c.label).toBe(true);
      expect(immediate?.outcome, c.label).toBe("cleared");
      expect(immediate?.stars, c.label).toBe(3);
      expect(reef3DSkillAssisted(rt.round), c.label).toBe(c.expectedAssisted);

      // Result becomes ready at 1200 ms, never before
      expect(reef3DResultReady(stepReef3DRuntime(rt, REEF_3D_WIN_LOCK_MS - 1).state)).toBeNull();
      const ready = stepReef3DRuntime(rt, REEF_3D_WIN_LOCK_MS);
      expect(reef3DResultReady(ready.state)?.stars).toBe(3);

      // Resuming a Make Ten round preserves pastTen, helped and reef3DSkillAssisted
      const resumed = resumeReef3DRuntime(rt.round);
      expect(resumed.round.pastTen).toBe(c.pastTen);
      expect(resumed.round.helped).toBe(c.helped);
      expect(reef3DSkillAssisted(resumed.round)).toBe(c.expectedAssisted);
    }

    // No clock, no idle prompt, and Free Play Finish is a no-op in Make Ten
    let rt = createReef3DRuntime("learn-1", 55, false);
    const afterBud = stepReef3DRuntime(rt, REEF_3D_TRAY_BUD_MS);
    rt = afterBud.state;
    const afterIdle = stepReef3DRuntime(rt, 60_000);
    expect(afterIdle.events).toEqual([]);
    expect(afterIdle.state.round).toEqual(rt.round);
    expect(reduceReef3DRuntime(rt, { type: "finish" }).state).toBe(rt);
    expect(reef3DEngine.reduce(rt.round, { type: "finish" })).toBe(rt.round);
  });
});

describe("RB1.06 Make Ten time-slicing determinism across every boundary ±1 ms", () => {
  type ScriptItem =
    | { readonly kind: "wait"; readonly ms: number }
    | { readonly kind: "input"; readonly input: Exclude<Reef3DRuntimeInput, { readonly type: "step" }> };

  function runScript(
    initial: Reef3DRuntime,
    script: readonly ScriptItem[],
    slicer: (rt: Reef3DRuntime, waitMs: number) => number[],
  ): { readonly state: Reef3DRuntime; readonly events: Reef3DEvent[] } {
    let state = initial;
    const events: Reef3DEvent[] = [];
    for (const item of script) {
      if (item.kind === "input") {
        const res = reduceReef3DRuntime(state, item.input);
        state = res.state;
        events.push(...res.events);
      } else {
        const chunks = slicer(state, item.ms);
        expect(chunks.reduce((a, b) => a + b, 0)).toBe(item.ms);
        for (const ms of chunks) {
          const res = stepReef3DRuntime(state, ms);
          state = res.state;
          events.push(...res.events);
        }
      }
    }
    return { state, events };
  }

  it("matches identically under big steps, 1 ms steps, random cuts, and ±1 ms cuts on every Make Ten timer boundary", () => {
    // Start from a 62-one board with 2 open spaces at (6, 7) and (7, 7) (learn-1 target = 2, lines = 1),
    // so one deterministic script hits EVERY Make Ten timer and lock:
    // opening trayBud (150), tap confirm-twice past-ten refusal + floatHome (90) paused partway,
    // silent tray-swap + swapTrayBud (150), 0-open-space 2-row tide hold (600) + wash (900) + postTideBud (150),
    // clear (750) + win ending (1200).
    const entries: [number, number][] = [];
    for (let i = 0; i < BOARD_CELLS; i++) {
      if (i !== 6 * BOARD_SIZE + 7 && i !== 7 * BOARD_SIZE + 7) entries.push([i, 1]);
    }
    // Choose a deterministic seed whose post-swap tray (for the 1 remaining open space at (7, 7))
    // contains a non-clearing 1 or 2 so step 4 fills the 64th cell and triggers the 2-row gentle tide.
    let chosenSeed = 1;
    let fillSlot = -1;
    for (let s = 1; s <= 50; s++) {
      const candidate = makeLearnState("learn-1", entries, [makePiece(1, 1), makePiece(8, 2), makePiece(9, 3)], {
        lines: 1,
        seed: s,
      });
      const afterSwap = reduceReef3DRuntime(resumeReef3DRuntime(candidate), {
        type: "place",
        slot: 0,
        row: 6,
        col: 7,
      });
      const idx = afterSwap.state.round.pieces.findIndex((p) => p !== null && p.value <= 2);
      if (afterSwap.events.some((e) => e.kind === "tray-swap") && idx >= 0) {
        chosenSeed = s;
        fillSlot = idx;
        break;
      }
    }
    expect(fillSlot).toBeGreaterThanOrEqual(0);

    const customStart = makeLearnState("learn-1", entries, [makePiece(1, 1), makePiece(8, 2), makePiece(9, 3)], {
      lines: 1,
      seed: chosenSeed,
    });
    expect(validReef3DState(customStart)).toBe(true);

    const initial: Reef3DRuntime = {
      ...resumeReef3DRuntime(customStart),
      timeline: {
        ...resumeReef3DRuntime(customStart).timeline,
        trayBud: { remainingMs: REEF_3D_TRAY_BUD_MS, durationMs: REEF_3D_TRAY_BUD_MS },
      },
    };

    // Probe post-swap -> post-tide tray so we pick a winning 10-finisher after the tide
    const probeAfterSwap = stepReef3DRuntime(
      reduceReef3DRuntime(initial, { type: "place", slot: 0, row: 6, col: 7 }).state,
      REEF_3D_TRAY_BUD_MS,
    ).state;
    const probeAfterTide = stepReef3DRuntime(
      reduceReef3DRuntime(probeAfterSwap, { type: "place", slot: fillSlot, row: 7, col: 7 }).state,
      REEF_3D_TIDE_LOCK_MS,
    ).state;
    const winMove = greedyReef3DMove(probeAfterTide.round);
    expect(winMove).not.toBeNull();
    expect(winMove!.preview.clear.count).toBeGreaterThanOrEqual(1);

    const script: ScriptItem[] = [
      // 1. Opening tray bud (150 ms)
      { kind: "wait", ms: REEF_3D_TRAY_BUD_MS + 20 },
      // 2. Tap confirm-twice past-ten refusal (8 at (6,7): row 6 sum 7+8=15) -> floatHome (90 ms), paused partway!
      { kind: "input", input: { type: "place", slot: 1, row: 6, col: 7, mode: "tap" } },
      { kind: "wait", ms: 25 },
      { kind: "input", input: { type: "place", slot: 1, row: 6, col: 7, mode: "tap" } },
      { kind: "wait", ms: 30 },
      { kind: "input", input: { type: "pause" } },
      { kind: "wait", ms: REEF_3D_FLOAT_HOME_MS }, // floatHome finishes at 60 ms while paused!
      { kind: "input", input: { type: "resume" } },
      // 3. Drop 1 at (6, 7) -> 1 open space remains, [null, 8, 9] fits nowhere -> silent tray-swap + 150 ms swapTrayBud!
      { kind: "input", input: { type: "place", slot: 0, row: 6, col: 7 } },
      { kind: "wait", ms: REEF_3D_TRAY_BUD_MS + 20 },
      // 4. Drop non-clearing <=2 at (7, 7) -> 0 open spaces -> Make Ten 2-row tide (600 hold + 900 wash + 150 postTideBud)
      { kind: "input", input: { type: "place", slot: fillSlot, row: 7, col: 7 } },
      { kind: "wait", ms: REEF_3D_TIDE_HOLD_MS + REEF_3D_TIDE_WASH_MS + REEF_3D_TRAY_BUD_MS + 10 },
      // 5. Winning 10-line drop -> clear (750 ms) + win lock (1200 ms)
      { kind: "input", input: { type: "place", slot: winMove!.slot, row: winMove!.row, col: winMove!.col } },
      { kind: "wait", ms: REEF_3D_WIN_LOCK_MS + 50 },
    ];

    const bigStep = runScript(initial, script, (_rt, ms) => [ms]);
    const oneMs = runScript(initial, script, (_rt, ms) => Array<number>(ms).fill(1));

    const rng = makeRng(2026);
    const randomCuts = runScript(initial, script, (_rt, ms) => {
      const out: number[] = [];
      let left = ms;
      while (left > 0) {
        const chunk = Math.min(left, 1 + rng.int(173));
        out.push(chunk);
        left -= chunk;
      }
      return out;
    });

    // Cut at every real Make Ten timer boundary d-1, d, d+1 (verified separately by timer category!)
    const hitTimers = new Set<string>();
    let boundaryCuts = 0;
    let sawSwap = false;
    const boundarySliced = runScript(initial, script, (rt, ms) => {
      const duePoints = new Set<number>();
      const addDue = (label: string, d: number) => {
        if (d > 0 && d <= ms) {
          hitTimers.add(label);
          if (d - 1 > 0) duePoints.add(d - 1);
          duePoints.add(d);
          if (d + 1 <= ms) duePoints.add(d + 1);
        }
      };

      const tl = rt.timeline;
      for (const fh of tl.floatHomes) addDue("floatHome", fh.remainingMs);
      if (!tl.paused) {
        if (tl.trayBud) {
          // Distinguish opening trayBud (moves === 0) from post-silent-swap trayBud (moves === 1)
          const budLabel = rt.round.moves === 0 ? "trayBud" : "swapTrayBud";
          if (budLabel === "swapTrayBud") sawSwap = true;
          addDue(budLabel, tl.trayBud.remainingMs);
        }
        if (tl.clear) addDue("clear", tl.clear.remainingMs);
        if (tl.stage.kind === "tide") {
          addDue("tideHold", tl.stage.remainingMs);
          if (tl.stage.phase === "hold") {
            addDue("tideWash", tl.stage.remainingMs + tl.stage.washMs);
            addDue("postTideBud", tl.stage.remainingMs + tl.stage.washMs + REEF_3D_TRAY_BUD_MS);
          }
        } else if (tl.stage.kind === "ending") {
          addDue("winEnding", tl.stage.remainingMs);
        }
      }

      const sorted = [...duePoints].sort((a, b) => a - b);
      boundaryCuts += sorted.length;
      const chunks: number[] = [];
      let prev = 0;
      for (const p of sorted) {
        chunks.push(p - prev);
        prev = p;
      }
      if (prev < ms) chunks.push(ms - prev);
      return chunks.length > 0 ? chunks : [ms];
    });

    // Verify all Make Ten timer categories (including swapTrayBud after a silent swap) were cut at d-1, d, d+1
    expect(sawSwap).toBe(true);
    expect(boundaryCuts).toBeGreaterThanOrEqual(18);
    expect([...hitTimers].sort()).toEqual([
      "clear",
      "floatHome",
      "postTideBud",
      "swapTrayBud",
      "tideHold",
      "tideWash",
      "trayBud",
      "winEnding",
    ]);

    expect(bigStep.state.round.status).toBe("cleared");
    expect(reef3DResultReady(bigStep.state)?.stars).toBe(3);
    expect(bigStep.events.some((e) => e.kind === "tray-swap")).toBe(true);
    expect(bigStep.events.some((e) => e.kind === "clear-done" && e.at > 0)).toBe(true);
    expect(bigStep.events.some((e) => e.kind === "tide-wash-start")).toBe(true);
    expect(bigStep.events.some((e) => e.kind === "past-ten-refused")).toBe(true);

    expect(oneMs).toEqual(bigStep);
    expect(randomCuts).toEqual(bigStep);
    expect(boundarySliced).toEqual(bigStep);
    expect(REEF_3D_CLEAR_MS).toBe(750);
  });
});

describe("RB1.06 seeded property test across learn-1..learn-8 and tampered-state rejection", () => {
  it("keeps validReef3DState true across every reachable Make Ten state, lock, resume, Helper switch, swap, tide and past-ten attempt", () => {
    const rng = makeRng(8080);
    let totalSteps = 0;
    let totalClears = 0;
    let totalPastTen = 0;
    let totalSwaps = 0;
    let totalTides = 0;
    let totalResumes = 0;

    // 1. Fresh-start rounds across all 8 levels (learn-1..learn-8):
    //    seeds 0..1 play mixed clearing/random play; seed 2 uses a non-clearing fill strategy to drive real silent swaps.
    for (const level of LEARN_LEVELS) {
      for (let seedIdx = 0; seedIdx < 3; seedIdx++) {
        let rt = createReef3DRuntime(level.id, 1000 + level.index * 31 + seedIdx, seedIdx === 2);
        expect(validReef3DState(rt.round)).toBe(true);

        for (let step = 0; step < 80 && rt.timeline.stage.kind !== "ended"; step++) {
          totalSteps++;

          // Periodically exercise Pause + Helper toggle (including during locks)
          if (rng.int(10) === 0) {
            rt = reduceReef3DRuntime(rt, { type: "pause" }).state;
            expect(validReef3DState(rt.round)).toBe(true);
            if (rng.int(2) === 0) {
              rt = reduceReef3DRuntime(rt, { type: "helper", enabled: !rt.round.helper }).state;
              expect(validReef3DState(rt.round)).toBe(true);
            }
            rt = stepReef3DRuntime(rt, 45).state;
            rt = reduceReef3DRuntime(rt, { type: "resume" }).state;
            expect(validReef3DState(rt.round)).toBe(true);
          }

          if (isReef3DInputLocked(rt)) {
            rt = stepReef3DRuntime(rt, 1200).state;
            expect(validReef3DState(rt.round)).toBe(true);
            continue;
          }

          // Occasionally test a past-ten drag or confirm-twice on an open past-ten space
          if (rng.int(5) === 0) {
            const slot = rt.round.pieces.findIndex((p) => p !== null);
            if (slot >= 0) {
              const piece = rt.round.pieces[slot]!;
              for (let space = 0; space < BOARD_CELLS; space++) {
                const r = Math.floor(space / BOARD_SIZE);
                const c = space % BOARD_SIZE;
                if (previewMakeTenHover(rt.round, piece, r, c)?.kind === "past-ten") {
                  const mode: Reef3DPlaceMode = rng.pick(["drag", "tap", "keyboard", "voiceover"]);
                  const r1 = reduceReef3DRuntime(rt, { type: "place", slot, row: r, col: c, mode });
                  rt = r1.state;
                  if (mode !== "drag") {
                    const r2 = reduceReef3DRuntime(rt, { type: "place", slot, row: r, col: c, mode });
                    rt = r2.state;
                  }
                  totalPastTen++;
                  expect(validReef3DState(rt.round)).toBe(true);
                  break;
                }
              }
            }
          }

          const moves = legalReef3DMoves(rt.round);
          expect(moves.length).toBeGreaterThan(0);
          let chosen = moves[0];
          if (seedIdx === 2) {
            // Fill strategy: pick non-clearing moves preferring small numbers to crowd rows/cols and trigger real swaps
            let bestScore = Number.POSITIVE_INFINITY;
            for (const m of moves) {
              const p = rt.round.pieces[m.slot]!;
              const prev = previewReef3DPlacement(rt.round, p, m.row, m.col, false)!;
              const sc = (prev.clear.count > 0 ? 1000 : 0) + p.value * 10 + (m.row + m.col) * 0.01;
              if (sc < bestScore) {
                bestScore = sc;
                chosen = m;
              }
            }
          } else {
            const hint = greedyReef3DMove(rt.round);
            chosen = hint && rng.int(5) < 3 ? hint : rng.pick(moves);
          }

          const placed = reduceReef3DRuntime(rt, {
            type: "place",
            slot: chosen.slot,
            row: chosen.row,
            col: chosen.col,
          });
          rt = placed.state;
          if (placed.events.some((e) => e.kind === "tray-swap")) totalSwaps++;
          if (placed.events.some((e) => e.kind === "tide-hold-start")) totalTides++;

          expect(validReef3DState(rt.round)).toBe(true);
          expect(rt.round.hearts).toBe(0);
          expect(rt.round.streak).toBe(0);
          expect(rt.round.emptyDrops).toBe(0);
          expect(rt.round.status).not.toBe("over");
          expect(rt.round.status).not.toBe("stopped");

          // Periodically resume from the saved round snapshot (including mid-win and mid-tide)
          if (rng.int(12) === 0) {
            const resumed = resumeReef3DRuntime(rt.round);
            expect(validReef3DState(resumed.round)).toBe(true);
            rt = resumed;
            totalResumes++;
          }

          rt = stepReef3DRuntime(rt, 100).state;
          expect(validReef3DState(rt.round)).toBe(true);
        }

        if (rt.round.status === "cleared") {
          totalClears++;
          expect(reef3DResult(rt.round)?.stars).toBe(3);
        }
      }
    }

    // 2. Near-full valid starts dealt by the real Make Ten dealer across learn-1..learn-8,
    //    driven by a fill strategy so real play reaches 0-open-space 2-row tides, plays through
    //    the tide lock (with mid-tide/mid-win resumes and Pause/Helper toggles), and finishes.
    for (const level of LEARN_LEVELS) {
      for (let variant = 0; variant < 3; variant++) {
        const base = createReef3D(level.id, 4000 + level.index * 17 + variant, variant === 2);
        const board = Array<number>(BOARD_CELLS).fill(1);
        const appearance = Array.from({ length: BOARD_CELLS }, (_, i) => (i + 1) % 4);
        // Leave 1 or 2 open spaces on rows 6..7; every row/col sums to 7..8 (valid settled board)
        const openSpaces = variant === 0 ? [7 * BOARD_SIZE + 7] : [6 * BOARD_SIZE + 6, 7 * BOARD_SIZE + 7];
        for (const idx of openSpaces) {
          board[idx] = 0;
          appearance[idx] = -1;
        }
        const dealt = dealMakeTenReef3DTray(board, 7000 + level.index * 53 + variant * 19);
        expect(dealt.kind).toBe("dealt");
        if (dealt.kind !== "dealt") continue;

        const startState: Reef3DState = {
          ...base,
          board,
          appearance,
          fish: [0, 56],
          pieces: dealt.pieces,
          seed: dealt.seed,
        };
        expect(validReef3DState(startState)).toBe(true);

        let rt = resumeReef3DRuntime(startState);
        for (let step = 0; step < 30 && rt.timeline.stage.kind !== "ended"; step++) {
          totalSteps++;
          if (isReef3DInputLocked(rt)) {
            // Exercise Pause/Helper and mid-lock resume inside real tides and win endings
            if (rt.timeline.stage.kind === "tide") {
              expect(reef3DDisplay(rt).hearts).toBe(0);
              const resumedMidTide = resumeReef3DRuntime(rt.round);
              expect(validReef3DState(resumedMidTide.round)).toBe(true);
              expect(resumedMidTide.timeline.stage).toEqual({ kind: "playing" });
              totalResumes++;
            } else if (rt.timeline.stage.kind === "ending" && rt.timeline.stage.reason === "cleared") {
              const resumedWin = resumeReef3DRuntime(rt.round);
              const finishedWin = stepReef3DRuntime(resumedWin, REEF_3D_WIN_LOCK_MS);
              expect(finishedWin.events.filter((e) => e.kind === "ending-start")).toHaveLength(1);
              expect(reef3DResultReady(finishedWin.state)?.stars).toBe(3);
              totalResumes++;
            }
            rt = stepReef3DRuntime(rt, REEF_3D_TIDE_LOCK_MS).state;
            expect(validReef3DState(rt.round)).toBe(true);
            continue;
          }

          const moves = legalReef3DMoves(rt.round);
          expect(moves.length).toBeGreaterThan(0);
          // Before a tide happens on this board, prefer non-clearing small numbers to fill the last spaces;
          // once a tide has happened, prefer clearing moves to finish the level!
          let chosen = moves[0];
          if (rt.round.tides === 0) {
            let bestScore = Number.POSITIVE_INFINITY;
            for (const m of moves) {
              const p = rt.round.pieces[m.slot]!;
              const prev = previewReef3DPlacement(rt.round, p, m.row, m.col, false)!;
              const sc = (prev.clear.count > 0 ? 1000 : 0) + p.value * 10;
              if (sc < bestScore) {
                bestScore = sc;
                chosen = m;
              }
            }
          } else {
            chosen = greedyReef3DMove(rt.round) ?? moves[0];
          }

          const placed = reduceReef3DRuntime(rt, {
            type: "place",
            slot: chosen.slot,
            row: chosen.row,
            col: chosen.col,
          });
          rt = placed.state;
          if (placed.events.some((e) => e.kind === "tray-swap")) totalSwaps++;
          if (placed.events.some((e) => e.kind === "tide-hold-start")) totalTides++;
          expect(validReef3DState(rt.round)).toBe(true);
          expect(rt.round.hearts).toBe(0);
          expect(rt.round.streak).toBe(0);
        }

        if (rt.round.status === "cleared") {
          totalClears++;
          expect(reef3DResult(rt.round)?.stars).toBe(3);
        }
      }
    }

    expect(totalSteps).toBeGreaterThan(200);
    expect(totalClears).toBeGreaterThanOrEqual(16);
    expect(totalPastTen).toBeGreaterThan(0);
    expect(totalResumes).toBeGreaterThan(0);
    expect(totalSwaps).toBeGreaterThan(0);
    expect(totalTides).toBeGreaterThan(0);
  });

  it("rejects tampered Make Ten states via validReef3DState", () => {
    const valid = createReef3D("learn-3", 77, false);
    expect(validReef3DState(valid)).toBe(true);

    // 1. Line summing past 10 (4 + 7 = 11)
    const pastTenBoard = [...valid.board];
    const pastTenApp = [...valid.appearance];
    pastTenBoard[57] = 7;
    pastTenApp[57] = 1;
    expect(validReef3DState({ ...valid, board: pastTenBoard, appearance: pastTenApp })).toBe(false);

    // 2. Unsettled line summing to 10 with >= 2 numbers (4 + 6 = 10)
    const exactTenBoard = [...valid.board];
    const exactTenApp = [...valid.appearance];
    exactTenBoard[57] = 6;
    exactTenApp[57] = 1;
    expect(validReef3DState({ ...valid, board: exactTenBoard, appearance: exactTenApp })).toBe(false);

    // 3. Streak or emptyDrops non-zero in Make Ten
    expect(validReef3DState({ ...valid, streak: 1 })).toBe(false);
    expect(validReef3DState({ ...valid, emptyDrops: 1 })).toBe(false);

    // 4. Non-zero hearts or illegal terminal statuses ("over" / "stopped")
    expect(validReef3DState({ ...valid, hearts: 1 })).toBe(false);
    expect(validReef3DState({ ...valid, status: "over" })).toBe(false);
    expect(validReef3DState({ ...valid, status: "stopped" })).toBe(false);

    // 5. Non-Polyp piece or out-of-range value in Make Ten tray
    expect(validReef3DState({ ...valid, pieces: [{ shape: 1, value: 4, color: 1, source: "dealt" }, null, null] })).toBe(false);
    expect(validReef3DState({ ...valid, pieces: [{ shape: 0, value: 0, color: 1, source: "dealt" }, null, null] })).toBe(false);
    expect(validReef3DState({ ...valid, pieces: [{ shape: 0, value: 10, color: 1, source: "dealt" }, null, null] })).toBe(false);

    // 6. Negative or non-integer pastTen
    expect(validReef3DState({ ...valid, pastTen: -1 })).toBe(false);
    expect(validReef3DState({ ...valid, pastTen: 1.5 })).toBe(false);

    // 7. Helper true with helped false
    expect(validReef3DState({ ...valid, helper: true, helped: false })).toBe(false);

    // 8. Playing state with zero legal moves (all 64 cells = 1, tray has 5)
    const fullBoard = Array<number>(BOARD_CELLS).fill(1);
    const fullApp = Array<number>(BOARD_CELLS).fill(1);
    expect(
      validReef3DState({
        ...valid,
        board: fullBoard,
        appearance: fullApp,
        fish: [],
        pieces: [makePiece(5, 1), null, null],
      }),
    ).toBe(false);

    // 9. Cleared status before reaching target
    const target = reef3DLevel("learn-3")!.target;
    expect(validReef3DState({ ...valid, lines: target - 1, status: "cleared" })).toBe(false);
  });
});
