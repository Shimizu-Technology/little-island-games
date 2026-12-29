/**
 * Pure deterministic proof helpers for Reef Builder 3D (RB1.09, issue #583).
 *
 * Shared by `scripts/arcade/prove-reef.ts` (full 1,360-round seed search and proof) and
 * `tests/reef-proofs.test.ts` (CI-budgeted sample re-proof and broken-engine checks).
 *
 * Driven strictly through the real (or injected) `Reef3DProofEngine` seam built on RB1.08's
 * planning bot (`bot.ts`) and `engine3d.ts`'s exported `applyReef3DTide`. Zero unseeded
 * randomness, zero clock reads, zero 2D-game imports, and zero imports from other arcade games.
 */
import { arcadeDares, dareMet, type ArcadeDare } from "../../src/arcade/dares";
import type { LevelId } from "../../src/arcade/types";
import {
  candidateReef3DSeeds,
  checkReef3DEngineGuards,
  playReef3DBotRound,
  realReef3DEngine,
  type Reef3DBotEngine,
  type Reef3DBotMove,
  type Reef3DBotRun,
  type Reef3DInvariantReport,
} from "../../src/arcade/games/reef-builder/play/bot";
import { BOARD_CELLS, BOARD_SIZE, POLYP_INDEX } from "../../src/arcade/games/reef-builder/play/corals";
import {
  applyReef3DTide,
  MAKE_TEN_TIDE_WASH_ROWS,
  reef3DSkillAssisted,
} from "../../src/arcade/games/reef-builder/play/engine3d";
import { reef3DLevels, type Reef3DLevel } from "../../src/arcade/games/reef-builder/play/levels3d";
import { validReef3DState, type Reef3DState, type Reef3DTrayPiece } from "../../src/arcade/games/reef-builder/play/state";

export const REEF_POOL_SIZE = 8 as const;
export const REEF_MAX_CANDIDATES = 200 as const;
export const REEF_HELPERS = [false, true] as const;
export const REEF_FREE_PLAY_LINES = 130 as const;
export const REEF_CI_FREE_PLAY_LINES = 30 as const;
export const REEF_RECOVERY_DROP = 10 as const;
export const REEF_CANDIDATE_BASE = 0x5ee3 as const;
export const REEF_CANDIDATE_STRIDE = 977 as const;

/** Proof engine seam extending `Reef3DBotEngine` with the engine's own pure tide step. */
export type Reef3DProofEngine = Reef3DBotEngine & {
  readonly tide: typeof applyReef3DTide;
};

/** The real pure Reef Builder 3D proof engine seam. */
export const realReef3DProofEngine: Reef3DProofEngine = Object.freeze({
  ...realReef3DEngine,
  tide: applyReef3DTide,
});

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
  engine: Reef3DBotEngine = realReef3DProofEngine,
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

export type ReefRecoveryProofResult = {
  readonly levelId: LevelId;
  readonly seed: number;
  /** Exact drop count at which the forced tide was applied (`min(10, baselineMoves - 1)`). */
  readonly dropIndex: number;
  /** Move count on the state immediately after the forced tide (equals `dropIndex`). */
  readonly postTideMoves: number;
  readonly state: Reef3DState;
  readonly ok: boolean;
  readonly problems: readonly string[];
};

/**
 * Proves tide recovery on `level` + `seed` (Helper off) for Worlds 1–6 and Make Ten alike:
 * plays the bot's own moves up to drop 10 (or its last drop before the target, if sooner),
 * applies the engine's own `engine.tide` step directly to the bot's actual state at that exact
 * drop, and proves the planning bot finishes the level with 0 further tides (`tides === 1`)
 * plus the level's own rule (Worlds finish with 2 stars; Make Ten 0 drops past ten and `helped: false`).
 */
export function proveReefRecoveryRun(
  level: Reef3DLevel,
  seed: number,
  engine: Reef3DProofEngine = realReef3DProofEngine,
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
        postTideMoves: 0,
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
        postTideMoves: next.moves,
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
      postTideMoves: state.moves,
      state,
      ok: false,
      problems: [`${level.id} seed=${seed} recovery: round already ended ("${state.status}") at drop ${dropIndex}`],
    };
  }

  const postTide = engine.tide(state);
  const postTideMoves = postTide.moves;

  if (postTide.tides !== state.tides + 1) {
    return {
      levelId: level.id,
      seed,
      dropIndex,
      postTideMoves,
      state: postTide,
      ok: false,
      problems: [
        `${level.id} seed=${seed} recovery: forced tide did not fire at drop ${dropIndex} (tides ${state.tides} -> ${postTide.tides})`,
      ],
    };
  }
  if (postTide.moves !== dropIndex) {
    problems.push(
      `${level.id} seed=${seed} recovery: forced tide landed at move ${postTide.moves} instead of drop ${dropIndex}`,
    );
  }
  if (postTide.status !== "playing") {
    return {
      levelId: level.id,
      seed,
      dropIndex,
      postTideMoves,
      state: postTide,
      ok: false,
      problems: [
        `${level.id} seed=${seed} recovery: post-tide status is "${postTide.status}" instead of "playing"`,
      ],
    };
  }
  if (postTide.streak !== 0 || postTide.emptyDrops !== 0) {
    problems.push(
      `${level.id} seed=${seed} recovery: forced tide did not clear streak/emptyDrops (${postTide.streak}/${postTide.emptyDrops})`,
    );
  }
  if (!validReef3DState(postTide) || !engine.validate(postTide)) {
    return {
      levelId: level.id,
      seed,
      dropIndex,
      postTideMoves,
      state: postTide,
      ok: false,
      problems: [`${level.id} seed=${seed} recovery: post-tide state failed validation at drop ${dropIndex}`],
    };
  }

  const recovered = playReef3DBotRound(postTide, {}, engine);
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
    if (reef3DSkillAssisted(end) !== false) {
      problems.push(`${level.id} seed=${seed} recovery: Make Ten skill assisted should stay false`);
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
    postTideMoves,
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
  engine: Reef3DBotEngine = realReef3DProofEngine,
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
    readonly engine?: Reef3DProofEngine;
  } = {},
): ReefLevelSearchResult {
  const count = options.count ?? REEF_POOL_SIZE;
  const maxCandidates = options.maxCandidates ?? REEF_MAX_CANDIDATES;
  const engine = options.engine ?? realReef3DProofEngine;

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
 * - a full Worlds reef with hearts left must fire a tide via `reduce` and `tide`;
 * - a 0-open-space Make Ten reef must fire a 2-row tide via `reduce` and `tide`.
 */
export function checkReef3DProofEngineGuards(
  engine: Reef3DProofEngine = realReef3DProofEngine,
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

  // 2. Worlds tide guard: placing Polyp on a checkerboard leaves Brain 2x3 unplaceable -> tide must fire via reduce and tide.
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
    const afterReduce = engine.reduce(setup, { type: "place", slot: 0, row: 0, col: 1 });
    if (
      afterReduce.tides !== setup.tides + 1 ||
      afterReduce.hearts !== setup.hearts - 1 ||
      afterReduce.status !== "playing"
    ) {
      problems.push(
        `Broken engine: Worlds full reef did not fire a tide (tides ${setup.tides} -> ${afterReduce.tides}, hearts ${setup.hearts} -> ${afterReduce.hearts}, status=${afterReduce.status}).`,
      );
    }
    const afterTideStep = engine.tide(setup);
    if (
      afterTideStep.tides !== setup.tides + 1 ||
      afterTideStep.hearts !== setup.hearts - 1 ||
      afterTideStep.status !== "playing"
    ) {
      problems.push(
        `Broken engine: Worlds tide step did not fire a tide (tides ${setup.tides} -> ${afterTideStep.tides}, hearts ${setup.hearts} -> ${afterTideStep.hearts}, status=${afterTideStep.status}).`,
      );
    }
  }

  // 3. Make Ten tide guard: dropping 1 into the 64th open space must fire a 2-row tide via reduce and tide.
  {
    const init = engine.create("learn-1", 101, false);
    const board = Array<number>(BOARD_CELLS).fill(1);
    const appearance = Array.from({ length: BOARD_CELLS }, (_, i) => (i + 1) % 4);
    board[BOARD_CELLS - 1] = 0;
    appearance[BOARD_CELLS - 1] = -1;
    const one: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
    const setup: Reef3DState = {
      ...init,
      board,
      appearance,
      fish: [0],
      pieces: [one, { ...one, color: 2 }, { ...one, color: 3 }],
    };
    const afterReduce = engine.reduce(setup, { type: "place", slot: 0, row: BOARD_SIZE - 1, col: BOARD_SIZE - 1 });
    const openAfter = afterReduce.board.filter((v) => v === 0).length;
    if (afterReduce.tides !== setup.tides + 1 || openAfter !== MAKE_TEN_TIDE_WASH_ROWS * BOARD_SIZE) {
      problems.push(
        `Broken engine: Make Ten tide did not fire on 0-open-space drop (tides ${setup.tides} -> ${afterReduce.tides}, open=${openAfter}).`,
      );
    }
    const afterTideStep = engine.tide(init);
    if (afterTideStep.tides !== init.tides + 1 || afterTideStep.hearts !== 0 || afterTideStep.status !== "playing") {
      problems.push(
        `Broken engine: Make Ten tide step did not fire a tide (tides ${init.tides} -> ${afterTideStep.tides}, hearts=${afterTideStep.hearts}).`,
      );
    }
  }

  return { ok: problems.length === 0, problems };
}
