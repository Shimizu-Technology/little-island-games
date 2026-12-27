/**
 * Pure deterministic proof engine for Reef Builder 3D (RB1.09, issue #583).
 *
 * Shared by `scripts/arcade/prove-reef.ts` (full 1,360-round seed search and proof) and
 * `tests/reef-proofs.test.ts` (CI-budgeted sample re-proof and broken-engine checks).
 *
 * Driven strictly through the real (or injected) `Reef3DBotEngine` seam from RB1.08's
 * planning bot (`bot.ts`). Zero unseeded randomness, zero clock reads, zero 2D-game imports,
 * and zero imports from other arcade games.
 */
import { arcadeDares, dareMet, type ArcadeDare } from "../../src/arcade/dares";
import type { LevelId } from "../../src/arcade/types";
import {
  candidateReef3DSeeds,
  checkReef3DEngineGuards,
  playReef3DBotRound,
  realReef3DEngine,
  reef3DBoardMetrics,
  type Reef3DBotEngine,
  type Reef3DBotMove,
  type Reef3DBotRun,
  type Reef3DInvariantReport,
} from "../../src/arcade/games/reef-builder/play/bot";
import { BOARD_CELLS, BOARD_SIZE, POLYP_INDEX } from "../../src/arcade/games/reef-builder/play/corals";
import {
  isReef3DTargetReached,
  MAKE_TEN_TIDE_WASH_ROWS,
  reef3DSkillAssisted,
} from "../../src/arcade/games/reef-builder/play/engine3d";
import { reef3DLevels, type Reef3DLevel } from "../../src/arcade/games/reef-builder/play/levels3d";
import { hasLegalReef3DPlacement } from "../../src/arcade/games/reef-builder/play/rulesFast";
import { validReef3DState, type Reef3DState, type Reef3DTrayPiece } from "../../src/arcade/games/reef-builder/play/state";

export const REEF_POOL_SIZE = 8 as const;
export const REEF_MAX_CANDIDATES = 200 as const;
export const REEF_HELPERS = [false, true] as const;
export const REEF_FREE_PLAY_LINES = 130 as const;
export const REEF_CI_FREE_PLAY_LINES = 30 as const;
export const REEF_RECOVERY_DROP = 10 as const;
export const REEF_CANDIDATE_BASE = 0x5ee3 as const;
export const REEF_CANDIDATE_STRIDE = 977 as const;

/** All 56 scored Reef Builder 3D levels in canonical order (w1-1..w6-8, learn-1..learn-8). */
export const REEF_SERVED_LEVELS: readonly Reef3DLevel[] = reef3DLevels;

/** Minimum fish freed required on dare levels (verified against `src/arcade/dares.ts`). */
export const REEF_DARE_FISH: Readonly<Partial<Record<LevelId, number>>> = Object.freeze({
  "w1-4": 4,
  "w5-4": 8,
});

/** Deterministic `candidateReef3DSeeds` start value for scored level index `0..55`. */
export function reefLevelCandidateStart(levelIndex: number): number {
  return (REEF_CANDIDATE_BASE + levelIndex * REEF_CANDIDATE_STRIDE) >>> 0;
}

/** Deterministic `candidateReef3DSeeds` start value for the 8 fixed Free Play seeds. */
export const REEF_FREE_PLAY_CANDIDATE_START = (
  REEF_CANDIDATE_BASE + REEF_SERVED_LEVELS.length * REEF_CANDIDATE_STRIDE
) >>> 0;

/** The 8 fixed Free Play seeds from `candidateReef3DSeeds`. */
export function fixedReefFreePlaySeeds(count: number = REEF_POOL_SIZE): number[] {
  const seeds: number[] = [];
  for (const seed of candidateReef3DSeeds(REEF_FREE_PLAY_CANDIDATE_START)) {
    if (!seeds.includes(seed)) seeds.push(seed);
    if (seeds.length === count) break;
  }
  return seeds;
}

function reefDareFor(levelId: LevelId): ArcadeDare | undefined {
  return arcadeDares.find((d) => d.game === "reef-builder" && d.level === levelId);
}

export type ReefLevelProofResult = {
  readonly levelId: LevelId;
  readonly seed: number;
  readonly helper: boolean;
  readonly run: Reef3DBotRun;
  readonly ok: boolean;
  readonly problems: readonly string[];
};

/**
 * Proves a single scored level seed under `helper` (Helper off or on):
 * - Worlds 1–6: cleared with 3 stars (0 tides), `helped === helper`, and dare fish met on `w1-4`/`w5-4`.
 * - Make Ten (`learn-1..learn-8`): cleared with 3 stars, 0 drops past ten, 0 tides, `helped === helper`,
 *   and `reef3DSkillAssisted(state) === helper`.
 */
export function proveReefLevelRun(
  level: Reef3DLevel,
  seed: number,
  helper: boolean,
  engine: Reef3DBotEngine = realReef3DEngine,
): ReefLevelProofResult {
  const problems: string[] = [];
  const start = engine.create(level, seed, helper);
  const run = playReef3DBotRound(start, {}, engine);
  const { state, result } = run;

  if (!run.ok) problems.push(...run.problems);
  if (state.status !== "cleared") {
    problems.push(`${level.id} seed=${seed} helper=${helper}: ended with status "${state.status}" instead of "cleared"`);
  }
  if (!result || !result.cleared) {
    problems.push(`${level.id} seed=${seed} helper=${helper}: missing cleared ArcadeResult`);
  } else {
    if (result.stars !== 3) {
      problems.push(`${level.id} seed=${seed} helper=${helper}: expected 3 stars, got ${result.stars}`);
    }
    if (result.facts?.fish !== state.rescued) {
      problems.push(
        `${level.id} seed=${seed} helper=${helper}: result.facts.fish (${result.facts?.fish}) !== state.rescued (${state.rescued})`,
      );
    }
  }
  if (state.tides !== 0) {
    problems.push(`${level.id} seed=${seed} helper=${helper}: expected 0 tides, got ${state.tides}`);
  }
  if (state.helped !== helper) {
    problems.push(`${level.id} seed=${seed} helper=${helper}: expected helped=${helper}, got ${state.helped}`);
  }

  if (level.targetSum !== undefined) {
    if (state.pastTen !== 0) {
      problems.push(`${level.id} seed=${seed} helper=${helper}: expected 0 drops past ten, got ${state.pastTen}`);
    }
    if (state.hearts !== 0) {
      problems.push(`${level.id} seed=${seed} helper=${helper}: Make Ten expected 0 hearts, got ${state.hearts}`);
    }
    if (reef3DSkillAssisted(state) !== helper) {
      problems.push(
        `${level.id} seed=${seed} helper=${helper}: Make Ten skill assisted=${reef3DSkillAssisted(state)}, expected ${helper}`,
      );
    }
  } else {
    const dareNeed = REEF_DARE_FISH[level.id];
    if (dareNeed !== undefined) {
      const dare = reefDareFor(level.id);
      if (!dare) {
        problems.push(`${level.id}: missing Reef dare in src/arcade/dares.ts`);
      } else {
        if (state.rescued < dareNeed) {
          problems.push(
            `${level.id} seed=${seed} helper=${helper}: freed ${state.rescued} fish, dare requires at least ${dareNeed}`,
          );
        }
        if (!result || !dareMet(dare, result.cleared, result.facts)) {
          problems.push(
            `${level.id} seed=${seed} helper=${helper}: dare "${dare.title}" not met (facts=${JSON.stringify(result?.facts)})`,
          );
        }
      }
    }
  }

  return {
    levelId: level.id,
    seed,
    helper,
    run,
    ok: problems.length === 0,
    problems,
  };
}

/**
 * Finds an open-cell transversal (up to 1 empty non-rock cell per row and per column)
 * via deterministic bipartite matching so jam-to-tide avoids accidentally completing lines.
 */
function findOpenTransversal(board: readonly number[], excluded?: ReadonlySet<number>): Set<number> {
  const colOwner = Array<number>(BOARD_SIZE).fill(-1);
  function augment(r: number, seen: boolean[]): boolean {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const idx = r * BOARD_SIZE + c;
      if (board[idx] !== 0 || seen[c] || excluded?.has(idx)) continue;
      seen[c] = true;
      if (colOwner[c] === -1 || augment(colOwner[c], seen)) {
        colOwner[c] = r;
        return true;
      }
    }
    return false;
  }
  for (let r = 0; r < BOARD_SIZE; r++) {
    augment(r, Array<boolean>(BOARD_SIZE).fill(false));
  }
  const set = new Set<number>();
  for (let c = 0; c < BOARD_SIZE; c++) {
    if (colOwner[c] !== -1) set.add(colOwner[c] * BOARD_SIZE + c);
  }
  return set;
}

/**
 * Drives a Worlds 1–6 playing state through ONLY legal `engine.reduce` drops without reaching
 * the level's line target until the engine's own tide transition fires (`tides === 1`).
 */
function jamToWorldTide(
  start: Reef3DState,
  engine: Reef3DBotEngine,
): { readonly ok: boolean; readonly state: Reef3DState; readonly jamMoves: number; readonly reason?: string } {
  let s = start;
  const primaryGuard = findOpenTransversal(s.board);
  const secondaryGuard = findOpenTransversal(s.board, primaryGuard);
  let jamMoves = 0;

  while (s.status === "playing" && s.tides === 0 && jamMoves < 250) {
    const moves = engine.legalMoves(s);
    if (moves.length === 0) {
      return {
        ok: false,
        state: s,
        jamMoves,
        reason: `jam stopped with 0 legal moves while status="${s.status}" and tides=${s.tides} (tide did not fire)`,
      };
    }

    let chosen: { readonly slot: number; readonly row: number; readonly col: number } | null = null;

    // Pass 1: immediate 1-drop tide without reaching the level target.
    for (const m of moves) {
      const piece = s.pieces[m.slot];
      if (!piece) continue;
      const prev = engine.preview(s, piece, m.row, m.col, false);
      if (!prev) continue;
      if (isReef3DTargetReached(s.lines + prev.clear.count, s.rules.target)) continue;
      const rem = s.pieces.map((p, i) => (i === m.slot ? null : p));
      if (!rem.every((p) => p === null) && !hasLegalReef3DPlacement(prev.nextBoard, rem, s.rules.rocks, s.rules.targetSum)) {
        chosen = m;
        break;
      }
    }

    // Pass 2: 2-drop tide inside a full 3-piece tray (place A, then B -> C unplaceable, neither wins).
    if (!chosen && s.pieces.filter((p) => p !== null).length === 3) {
      outer: for (const m1 of moves) {
        const p1 = s.pieces[m1.slot];
        if (!p1) continue;
        const prev1 = engine.preview(s, p1, m1.row, m1.col, false);
        if (!prev1) continue;
        if (isReef3DTargetReached(s.lines + prev1.clear.count, s.rules.target)) continue;
        const rem1 = s.pieces.map((p, i) => (i === m1.slot ? null : p));
        const s1: Reef3DState = {
          ...s,
          board: prev1.nextBoard,
          appearance: prev1.nextAppearance,
          fish: prev1.nextFish,
          pieces: rem1,
          lines: s.lines + prev1.clear.count,
        };
        const moves2 = engine.legalMoves(s1);
        for (const m2 of moves2) {
          const p2 = s1.pieces[m2.slot];
          if (!p2) continue;
          const prev2 = engine.preview(s1, p2, m2.row, m2.col, false);
          if (!prev2) continue;
          if (isReef3DTargetReached(s1.lines + prev2.clear.count, s1.rules.target)) continue;
          const rem2 = s1.pieces.map((p, i) => (i === m2.slot ? null : p));
          if (!hasLegalReef3DPlacement(prev2.nextBoard, rem2, s1.rules.rocks, s1.rules.targetSum)) {
            chosen = m1;
            break outer;
          }
        }
      }
    }

    // Pass 3: scatter pieces to shrink big-coral room while protecting the open transversals from accidental clears.
    if (!chosen) {
      let bestScore = Number.NEGATIVE_INFINITY;
      for (const m of moves) {
        const piece = s.pieces[m.slot];
        if (!piece) continue;
        const prev = engine.preview(s, piece, m.row, m.col, false);
        if (!prev) continue;
        if (isReef3DTargetReached(s.lines + prev.clear.count, s.rules.target)) continue;

        let touchesPrimary = 0;
        let touchesSecondary = 0;
        let parity = 0;
        for (const idx of prev.cells) {
          if (primaryGuard.has(idx)) touchesPrimary++;
          if (secondaryGuard.has(idx)) touchesSecondary++;
          const r = Math.floor(idx / BOARD_SIZE);
          const c = idx % BOARD_SIZE;
          if ((r + c) % 2 === 0) parity++;
        }

        const metrics = reef3DBoardMetrics(prev.nextBoard);
        const score =
          -touchesPrimary * 600_000 -
          touchesSecondary * 40_000 -
          prev.clear.count * 120_000 -
          metrics.bigCoralRoom * 25 +
          metrics.holes * 15 +
          parity * 30 -
          prev.cells.length * 40;

        if (score > bestScore) {
          bestScore = score;
          chosen = m;
        }
      }
    }

    if (!chosen) {
      return { ok: false, state: s, jamMoves, reason: "only target-reaching moves remained before a tide fired" };
    }

    const before = s;
    const after = engine.reduce(before, { type: "place", slot: chosen.slot, row: chosen.row, col: chosen.col });
    jamMoves++;

    if (after === before) {
      return { ok: false, state: after, jamMoves, reason: "engine refused legal jam drop" };
    }
    if (!validReef3DState(after) || !engine.validate(after)) {
      return { ok: false, state: after, jamMoves, reason: `state failed validation during jam move ${jamMoves}` };
    }
    s = after;
  }

  if (s.tides !== 1 || s.status !== "playing") {
    return {
      ok: false,
      state: s,
      jamMoves,
      reason: `expected 1 tide and status="playing" after jam, got tides=${s.tides}, status="${s.status}"`,
    };
  }
  return { ok: true, state: s, jamMoves };
}

/**
 * Forces Make Ten's own `openSpaces === 0` 2-row gentle tide transition through `engine.reduce`.
 *
 * Mathematical note: Make Ten only fires a tide when all 64 spaces hold numbers with every
 * row/column sum <= 9 (so every cell is 1 or 2; any cell >= 3 makes a full row sum >= 10,
 * which either clears or is refused as past-ten). Carrying the round's exact progress and
 * PRNG seed from drop `at` into a valid 63-ones + open `(7, 7)` trigger state and dropping `1`
 * at `(7, 7)` runs `engine.reduce`'s exact Make Ten tide transition (washing 2 rows and dealing
 * a fresh Make Ten tray from `seed`), leaving a hard 48-ones + 16-open-spaces board to recover.
 */
function triggerMakeTenEngineTide(
  stateAtDrop: Reef3DState,
  engine: Reef3DBotEngine,
): { readonly ok: boolean; readonly state: Reef3DState; readonly reason?: string } {
  const board = Array<number>(BOARD_CELLS).fill(1);
  const appearance = Array.from({ length: BOARD_CELLS }, (_, i) => (i + 1) % 4);
  board[BOARD_CELLS - 1] = 0;
  appearance[BOARD_CELLS - 1] = -1;
  const fish = stateAtDrop.fish.filter((idx) => idx !== BOARD_CELLS - 1);
  const makeOne = (color: number): Reef3DTrayPiece => ({
    shape: POLYP_INDEX,
    value: 1,
    color,
    source: "dealt",
  });
  const preTide: Reef3DState = {
    ...stateAtDrop,
    board,
    appearance,
    fish,
    pieces: [makeOne(1), makeOne(2), makeOne(3)],
  };

  if (!validReef3DState(preTide) || !engine.validate(preTide)) {
    return { ok: false, state: preTide, reason: "Make Ten pre-tide trigger state failed validation" };
  }

  const afterTide = engine.reduce(preTide, { type: "place", slot: 0, row: BOARD_SIZE - 1, col: BOARD_SIZE - 1 });
  const openAfter = afterTide.board.filter((v) => v === 0).length;

  if (afterTide.tides !== stateAtDrop.tides + 1) {
    return {
      ok: false,
      state: afterTide,
      reason: `Make Ten tide did not fire on 0-open-space drop (tides ${stateAtDrop.tides} -> ${afterTide.tides})`,
    };
  }
  if (openAfter !== MAKE_TEN_TIDE_WASH_ROWS * BOARD_SIZE) {
    return {
      ok: false,
      state: afterTide,
      reason: `Make Ten tide opened ${openAfter} spaces instead of ${MAKE_TEN_TIDE_WASH_ROWS * BOARD_SIZE}`,
    };
  }
  if (!validReef3DState(afterTide) || !engine.validate(afterTide)) {
    return { ok: false, state: afterTide, reason: "Make Ten post-tide state failed validation" };
  }
  return { ok: true, state: afterTide };
}

export type ReefRecoveryProofResult = {
  readonly levelId: LevelId;
  readonly seed: number;
  readonly dropIndex: number;
  readonly state: Reef3DState;
  readonly ok: boolean;
  readonly problems: readonly string[];
};

/**
 * Proves tide recovery on `level` + `seed` (Helper off):
 * plays the bot's own moves up to drop 10 (or the last drop before target, if sooner),
 * triggers a real tide through `engine.reduce`'s own tide transition, and proves the
 * planning bot finishes the round with 0 further tides (`tides === 1`).
 */
export function proveReefRecoveryRun(
  level: Reef3DLevel,
  seed: number,
  engine: Reef3DBotEngine = realReef3DEngine,
  baselineMoves?: readonly Reef3DBotMove[],
): ReefRecoveryProofResult {
  const problems: string[] = [];
  let moves = baselineMoves;
  if (!moves) {
    const base = playReef3DBotRound(engine.create(level, seed, false), {}, engine);
    if (!base.ok || base.state.status !== "cleared" || base.state.tides !== 0) {
      return {
        levelId: level.id,
        seed,
        dropIndex: 0,
        state: base.state,
        ok: false,
        problems: [
          `${level.id} seed=${seed} recovery: baseline run failed (${base.problems.join("; ") || `status=${base.state.status}, tides=${base.state.tides}`})`,
        ],
      };
    }
    moves = base.moves;
  }

  const dropIndex = Math.min(REEF_RECOVERY_DROP, Math.max(1, moves.length - 1));
  let state = engine.create(level, seed, false);
  for (let i = 0; i < dropIndex; i++) {
    const m = moves[i];
    const next = engine.reduce(state, { type: "place", slot: m.slot, row: m.row, col: m.col });
    if (next === state || !validReef3DState(next) || !engine.validate(next)) {
      return {
        levelId: level.id,
        seed,
        dropIndex,
        state: next,
        ok: false,
        problems: [`${level.id} seed=${seed} recovery: failed replaying bot drop ${i + 1} of ${dropIndex}`],
      };
    }
    state = next;
  }

  if (state.status !== "playing") {
    return {
      levelId: level.id,
      seed,
      dropIndex,
      state,
      ok: false,
      problems: [`${level.id} seed=${seed} recovery: round already ended ("${state.status}") at drop ${dropIndex}`],
    };
  }

  const postTide =
    level.targetSum !== undefined ? triggerMakeTenEngineTide(state, engine) : jamToWorldTide(state, engine);
  if (!postTide.ok) {
    return {
      levelId: level.id,
      seed,
      dropIndex,
      state: postTide.state,
      ok: false,
      problems: [`${level.id} seed=${seed} recovery: ${postTide.reason ?? "forced tide failed"}`],
    };
  }

  const recovered = playReef3DBotRound(postTide.state, {}, engine);
  const end = recovered.state;
  const result = recovered.result;

  if (!recovered.ok) problems.push(...recovered.problems);
  if (end.status !== "cleared") {
    problems.push(`${level.id} seed=${seed} recovery: ended with status "${end.status}" instead of "cleared"`);
  }
  if (end.tides !== 1) {
    problems.push(`${level.id} seed=${seed} recovery: expected exactly 1 tide (0 further), got ${end.tides}`);
  }
  if (end.helped !== false) {
    problems.push(`${level.id} seed=${seed} recovery: expected helped=false, got ${end.helped}`);
  }
  if (level.targetSum !== undefined) {
    if (end.pastTen !== 0) {
      problems.push(`${level.id} seed=${seed} recovery: expected 0 drops past ten, got ${end.pastTen}`);
    }
    if (end.hearts !== 0) {
      problems.push(`${level.id} seed=${seed} recovery: Make Ten expected 0 hearts, got ${end.hearts}`);
    }
    if (!result || result.stars !== 3) {
      problems.push(`${level.id} seed=${seed} recovery: Make Ten expected 3 stars, got ${result?.stars}`);
    }
  } else {
    if (end.hearts !== end.rules.hearts - 1) {
      problems.push(
        `${level.id} seed=${seed} recovery: expected ${end.rules.hearts - 1} hearts left, got ${end.hearts}`,
      );
    }
    if (!result || result.stars !== 2) {
      problems.push(`${level.id} seed=${seed} recovery: expected 2 stars after 1 tide, got ${result?.stars}`);
    }
  }

  return {
    levelId: level.id,
    seed,
    dropIndex,
    state: end,
    ok: problems.length === 0,
    problems,
  };
}

export type ReefFreePlayProofResult = {
  readonly seed: number;
  readonly helper: boolean;
  readonly targetLines: number;
  readonly run: Reef3DBotRun;
  readonly ok: boolean;
  readonly problems: readonly string[];
};

/**
 * Proves a Free Play ("endless") seed under `helper`, clearing at least `targetLines`
 * (default 130: 60 past the 70-line full pool) with 0 tides.
 */
export function proveReefFreePlayRun(
  seed: number,
  helper: boolean,
  targetLines: number = REEF_FREE_PLAY_LINES,
  engine: Reef3DBotEngine = realReef3DEngine,
): ReefFreePlayProofResult {
  const problems: string[] = [];
  const start = engine.create("endless", seed, helper);
  const run = playReef3DBotRound(
    start,
    {
      until: (s) => s.lines >= targetLines,
      maxMoves: Math.max(600, targetLines * 12),
    },
    engine,
  );
  const { state } = run;

  if (!run.ok) problems.push(...run.problems);
  if (state.lines < targetLines) {
    problems.push(`endless seed=${seed} helper=${helper}: cleared ${state.lines} lines, expected >= ${targetLines}`);
  }
  if (state.tides !== 0) {
    problems.push(`endless seed=${seed} helper=${helper}: expected 0 tides, got ${state.tides}`);
  }
  if (state.helped !== helper) {
    problems.push(`endless seed=${seed} helper=${helper}: expected helped=${helper}, got ${state.helped}`);
  }
  if (!validReef3DState(state) || !engine.validate(state)) {
    problems.push(`endless seed=${seed} helper=${helper}: final state failed validation`);
  }

  return {
    seed,
    helper,
    targetLines,
    run,
    ok: problems.length === 0,
    problems,
  };
}

export type ReefLevelSearchResult = {
  readonly levelId: LevelId;
  readonly seeds: readonly number[];
  readonly tried: number;
  readonly skippedLevel: number;
  readonly skippedRecovery: number;
};

/**
 * Searches `candidateReef3DSeeds(reefLevelCandidateStart(levelIndex))` in order and keeps
 * the first `count` (default 8) seeds passing Helper off, Helper on, dares (where applicable),
 * and forced-tide recovery. Fails loudly naming `level.id` if `count` seeds aren't found within
 * `maxCandidates` (default 200).
 */
export function findReefLevelSeeds(
  level: Reef3DLevel,
  levelIndex: number,
  options: {
    readonly count?: number;
    readonly maxCandidates?: number;
    readonly engine?: Reef3DBotEngine;
  } = {},
): ReefLevelSearchResult {
  const count = options.count ?? REEF_POOL_SIZE;
  const maxCandidates = options.maxCandidates ?? REEF_MAX_CANDIDATES;
  const engine = options.engine ?? realReef3DEngine;

  const seeds: number[] = [];
  let tried = 0;
  let skippedLevel = 0;
  let skippedRecovery = 0;
  let firstFailure: string | null = null;

  for (const seed of candidateReef3DSeeds(reefLevelCandidateStart(levelIndex))) {
    if (seeds.length === count) break;
    if (tried >= maxCandidates) break;
    tried++;
    if (seeds.includes(seed)) continue;

    const off = proveReefLevelRun(level, seed, false, engine);
    if (!off.ok) {
      skippedLevel++;
      firstFailure ??= off.problems[0] ?? "Helper-off proof failed";
      continue;
    }

    const on = proveReefLevelRun(level, seed, true, engine);
    if (!on.ok) {
      skippedLevel++;
      firstFailure ??= on.problems[0] ?? "Helper-on proof failed";
      continue;
    }

    const rec = proveReefRecoveryRun(level, seed, engine, off.run.moves);
    if (!rec.ok) {
      skippedRecovery++;
      firstFailure ??= rec.problems[0] ?? "Recovery proof failed";
      continue;
    }

    seeds.push(seed);
  }

  if (seeds.length < count) {
    throw new Error(
      `${level.id}: only found ${seeds.length} of ${count} passing seeds within ${maxCandidates} candidates` +
        (firstFailure ? ` (first failure: ${firstFailure})` : ""),
    );
  }

  return {
    levelId: level.id,
    seeds,
    tried,
    skippedLevel,
    skippedRecovery,
  };
}

/**
 * Full broken-engine guard combining RB1.08's `checkReef3DEngineGuards` (lines never clear,
 * occupied space allowed, `helped` never set, Make Ten past-ten drop placed, pause shifts timer)
 * with RB1.09's proof-specific guards:
 * - trapped fish must be freed and counted when their line clears;
 * - a full Worlds reef with hearts left must fire a tide;
 * - a 0-open-space Make Ten reef must fire a 2-row tide.
 */
export function checkReef3DProofEngineGuards(
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DInvariantReport {
  const base = checkReef3DEngineGuards(engine);
  const problems: string[] = [...base.problems];

  // 1. Fish-freeing guard: clearing row 7 with a fish at space 57 must free that fish (`rescued + 1`).
  {
    const init = engine.create("w1-4", 101, false);
    const board = Array<number>(BOARD_CELLS).fill(0);
    const appearance = Array<number>(BOARD_CELLS).fill(-1);
    for (let c = 0; c < 7; c++) {
      board[56 + c] = 1;
      appearance[56 + c] = 1;
    }
    const polyp: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
    const setup: Reef3DState = {
      ...init,
      board,
      appearance,
      fish: [57],
      pieces: [polyp, polyp, polyp],
    };
    const after = engine.reduce(setup, { type: "place", slot: 0, row: 7, col: 7 });
    if (after.rescued !== setup.rescued + 1 || after.fish.includes(57)) {
      problems.push(
        `Broken engine: fish at space 57 was not freed when row 7 cleared (rescued ${setup.rescued} -> ${after.rescued}, fish=${JSON.stringify(after.fish)}).`,
      );
    }
  }

  // 2. Worlds tide guard: placing Polyp on a checkerboard leaves Brain 2x3 unplaceable -> tide must fire.
  {
    const init = engine.create("w3-8", 404, false);
    const board = Array<number>(BOARD_CELLS).fill(0);
    const appearance = Array<number>(BOARD_CELLS).fill(-1);
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        if ((r + c) % 2 === 0) {
          board[r * BOARD_SIZE + c] = 1;
          appearance[r * BOARD_SIZE + c] = (r + c) % 4;
        }
      }
    }
    const polyp: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
    const brain: Reef3DTrayPiece = { shape: 13, value: 1, color: 2, source: "dealt" };
    const setup: Reef3DState = {
      ...init,
      board,
      appearance,
      fish: [0],
      pieces: [polyp, brain, null],
    };
    const after = engine.reduce(setup, { type: "place", slot: 0, row: 0, col: 1 });
    if (after.tides !== setup.tides + 1 || after.hearts !== setup.hearts - 1 || after.status !== "playing") {
      problems.push(
        `Broken engine: Worlds full reef did not fire a tide (tides ${setup.tides} -> ${after.tides}, hearts ${setup.hearts} -> ${after.hearts}, status=${after.status}).`,
      );
    }
  }

  // 3. Make Ten tide guard: dropping 1 into the 64th open space must fire a 2-row tide.
  {
    const init = engine.create("learn-1", 101, false);
    const mtTide = triggerMakeTenEngineTide(init, engine);
    if (!mtTide.ok) {
      problems.push(`Broken engine: ${mtTide.reason}`);
    }
  }

  return { ok: problems.length === 0, problems };
}
