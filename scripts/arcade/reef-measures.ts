/**
 * Deterministic slipping bot and Phase 1 difficulty measures (M1, M2 and Ceiling) for
 * Reef Builder 3D (RB1.10, issue #584).
 *
 * Driven strictly on the 8 served seeds per level from `proved.ts` (`provedReef.levels`)
 * using RB1.08's planning bot (`planReef3DTray` / `playReef3DBotRound`) without modifying
 * `bot.ts` or any engine file. Zero `Math.random`, zero clock decisions.
 *
 * Run from the repository root:
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/reef-measures.ts
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/reef-measures.ts --write
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { nextRandom, type LevelId, type WorldId } from "../../src/arcade/types";
import {
  planReef3DTray,
  playReef3DBotRound,
  realReef3DEngine,
  type Reef3DBotEngine,
  type Reef3DBotMove,
} from "../../src/arcade/games/reef-builder/play/bot";
import { BOARD_SIZE } from "../../src/arcade/games/reef-builder/play/corals";
import { reef3DLevels, type Reef3DLevel } from "../../src/arcade/games/reef-builder/play/levels3d";
import { provedReef } from "../../src/arcade/games/reef-builder/play/proved";
import { validReef3DState, type Reef3DState } from "../../src/arcade/games/reef-builder/play/state";

export const REEF_SLIP_PATTERNS_PER_SEED = 5 as const;
export const REEF_SLIP_RATE = 1 / 3;
export const REEF_M1_MIN_DELTA = 0.5 as const;
export const REEF_M2_MIN_RATIO = 1.5 as const;
export const REEF_CEILING_MAX_OUT_OF_HEARTS = 0.25 as const;
export const REEF_MEASURES_RECORD_PATH = "tests/fixtures/reef-difficulty-measures.json";
export const REEF_MEASURES_COMMAND =
  "node --import ./scripts/puzzles/register.mjs scripts/arcade/reef-measures.ts --write";

/** Deterministic uint32 slip-pattern seed derived solely from `(levelIndex, seed, slipIndex)`. */
export function reefSlipPatternSeed(levelIndex: number, seed: number, slipIndex: number): number {
  let s = ((seed >>> 0) ^ (((levelIndex + 1) * 0x9e3779b1) >>> 0) ^ (((slipIndex + 1) * 0x85ebca6b) >>> 0)) >>> 0;
  [s] = nextRandom(s);
  [s] = nextRandom(s);
  return s >>> 0;
}

export type Reef3DSlippingOptions = {
  readonly until?: (state: Reef3DState) => boolean;
  readonly maxMoves?: number;
  readonly onState?: (state: Reef3DState) => void;
  readonly onDrop?: (before: Reef3DState, move: Reef3DBotMove, after: Reef3DState, slipped: boolean) => void;
};

export type Reef3DSlippingRun = {
  readonly state: Reef3DState;
  readonly moves: number;
  readonly carefulDrops: number;
  readonly slipDrops: number;
  readonly tides: number;
  readonly cleared: boolean;
  readonly outOfHearts: boolean;
  readonly ok: boolean;
  readonly problems: readonly string[];
};

/**
 * Plays a single Reef Builder 3D round with the slipping bot:
 * - 2 drops in 3: takes the planning bot's choice (`planReef3DTray`);
 * - 1 drop in 3: takes a seeded random legal drop from `engine.legalMoves`.
 *
 * Re-plans on any slip, tide, tray refill, or Make Ten silent swap. Deterministic given
 * `(start, slipSeed)` and never reads a clock or `Math.random`.
 */
export function playReef3DSlippingRound(
  start: Reef3DState,
  slipSeed: number,
  options: Reef3DSlippingOptions = {},
  engine: Reef3DBotEngine = realReef3DEngine,
): Reef3DSlippingRun {
  const maxMoves = options.maxMoves ?? 600;
  const problems: string[] = [];
  let state = start;
  let rng = slipSeed >>> 0;
  let carefulDrops = 0;
  let slipDrops = 0;
  let pendingPlan: Reef3DBotMove[] = [];

  const startTides = state.tides;
  const startStatus = state.status;
  if (!validReef3DState(state) || !engine.validate(state)) {
    problems.push("Initial state failed validation.");
    return {
      state,
      moves: 0,
      carefulDrops: 0,
      slipDrops: 0,
      tides: startTides,
      cleared: startStatus === "cleared",
      outOfHearts: startStatus === "over",
      ok: false,
      problems,
    };
  }

  while (state.status === "playing" && state.moves < maxMoves) {
    if (options.until?.(state)) break;
    options.onState?.(state);

    let slipRoll: number;
    [rng, slipRoll] = nextRandom(rng);
    const slipped = slipRoll < REEF_SLIP_RATE;

    let move: Reef3DBotMove;
    if (slipped) {
      pendingPlan = [];
      const legal = engine.legalMoves(state);
      if (legal.length === 0) {
        problems.push(`Slipping bot found no legal move while status remained playing at move ${state.moves}.`);
        break;
      }
      let pickRoll: number;
      [rng, pickRoll] = nextRandom(rng);
      const chosen = legal[Math.floor(pickRoll * legal.length)];
      move = { ...chosen, space: chosen.row * BOARD_SIZE + chosen.col };
      slipDrops++;
    } else {
      if (pendingPlan.length === 0) {
        const plan = planReef3DTray(state, engine);
        if (plan.moves.length === 0) {
          problems.push(`Planning bot found no legal move while status remained playing at move ${state.moves}.`);
          break;
        }
        pendingPlan = [...plan.moves];
      }
      move = pendingPlan.shift()!;
      carefulDrops++;
    }

    const before = state;
    const after = engine.reduce(before, { type: "place", slot: move.slot, row: move.row, col: move.col });
    if (after === before) {
      problems.push(
        `Engine refused ${slipped ? "slipping" : "careful"} move (slot=${move.slot} row=${move.row} col=${move.col}) at move ${before.moves}.`,
      );
      break;
    }
    const afterMoves = after.moves;
    if (!validReef3DState(after) || !engine.validate(after)) {
      problems.push(`State failed validation after move ${afterMoves}.`);
      state = after;
      break;
    }

    options.onDrop?.(before, move, after, slipped);
    state = after;

    // Any tide, tray refill, or silent Make Ten swap invalidates the previous tray plan.
    if (state.tides > before.tides) {
      pendingPlan = [];
    } else {
      const beforeNulls = before.pieces.filter((p) => p === null).length;
      const afterNulls = state.pieces.filter((p) => p === null).length;
      if (afterNulls < beforeNulls) {
        pendingPlan = [];
      }
    }
  }

  if (state.status === "playing" && !options.until?.(state)) {
    problems.push(`Slipping round did not finish within ${maxMoves} moves (lines ${state.lines}/${state.rules.target ?? "endless"}).`);
  }

  return {
    state,
    moves: state.moves - start.moves,
    carefulDrops,
    slipDrops,
    tides: state.tides,
    cleared: state.status === "cleared",
    outOfHearts: state.status === "over",
    ok: problems.length === 0,
    problems,
  };
}

export type ReefLevelMeasureRow = {
  readonly level: LevelId;
  readonly world: WorldId;
  readonly pool: number;
  readonly target: number;
  readonly rocks: number;
  readonly seeds: number;
  readonly slipRounds: number;
  readonly carefulTideShare: number;
  readonly carefulMeanDrops: number;
  readonly slipMeanTides: number;
  readonly slipOutOfHeartsShare: number;
  readonly slipMeanDrops: number;
  readonly noRocksSlipMeanTides: number | null;
  readonly noRocksSlipOutOfHeartsShare: number | null;
  readonly noRocksSlipMeanDrops: number | null;
};

export type ReefDifficultyEvaluation = {
  readonly ok: boolean;
  readonly failures: readonly string[];
  readonly m1: {
    readonly w12MeanTides: number;
    readonly w56MeanTides: number;
    readonly delta: number;
    readonly w12MaxLevel: LevelId;
    readonly w12MaxTides: number;
    readonly w56MinLevel: LevelId;
    readonly w56MinTides: number;
  };
  readonly m2: {
    readonly w56WithRocksMeanTides: number;
    readonly w56WithoutRocksMeanTides: number;
    readonly ratio: number;
  };
  readonly ceiling: {
    readonly maxOutOfHeartsLevel: LevelId;
    readonly maxOutOfHeartsShare: number;
  };
};

export type ReefDifficultyReport = {
  readonly version: 1;
  readonly provedHash: string;
  readonly slipPatternsPerSeed: number;
  readonly levels: readonly ReefLevelMeasureRow[];
  readonly evaluation: ReefDifficultyEvaluation;
};

const round4 = (n: number) => Number(n.toFixed(4));

/** Evaluates M1, M2 and Ceiling thresholds against measured per-level rows. */
export function evaluateReefDifficultyMeasures(rows: readonly ReefLevelMeasureRow[]): ReefDifficultyEvaluation {
  const failures: string[] = [];

  const w12 = rows.filter((r) => r.world === "w1" || r.world === "w2");
  const w56 = rows.filter((r) => r.world === "w5" || r.world === "w6");

  if (w12.length === 0 || w56.length === 0) {
    throw new Error("Difficulty evaluation requires W1–W2 and W5–W6 rows.");
  }

  const mean = (vals: readonly number[]) => vals.reduce((a, b) => a + b, 0) / vals.length;

  const w12MeanTides = mean(w12.map((r) => r.slipMeanTides));
  const w56MeanTides = mean(w56.map((r) => r.slipMeanTides));
  const delta = w56MeanTides - w12MeanTides;

  let w12MaxRow = w12[0];
  for (const r of w12) {
    if (r.slipMeanTides > w12MaxRow.slipMeanTides) w12MaxRow = r;
  }

  let w56MinRow = w56[0];
  for (const r of w56) {
    if (r.slipMeanTides < w56MinRow.slipMeanTides) w56MinRow = r;
  }

  if (delta < REEF_M1_MIN_DELTA - 1e-12) {
    failures.push(
      `M1 mean gap failed: W5–W6 mean ${w56MeanTides.toFixed(4)} - W1–W2 mean ${w12MeanTides.toFixed(4)} = ${delta.toFixed(4)} < ${REEF_M1_MIN_DELTA}`,
    );
  }
  for (const r of w56) {
    if (r.slipMeanTides < w12MaxRow.slipMeanTides - 1e-12) {
      failures.push(
        `M1 separation failed: ${r.level} mean tides ${r.slipMeanTides.toFixed(4)} < highest W1–W2 level ${w12MaxRow.level} (${w12MaxRow.slipMeanTides.toFixed(4)})`,
      );
    }
  }

  const w56WithoutVals = w56.map((r) => {
    if (r.noRocksSlipMeanTides === null) {
      throw new Error(`Missing no-rocks M2 measurement for ${r.level}`);
    }
    return r.noRocksSlipMeanTides;
  });
  const w56WithRocksMeanTides = w56MeanTides;
  const w56WithoutRocksMeanTides = mean(w56WithoutVals);
  const ratio =
    w56WithoutRocksMeanTides > 0
      ? w56WithRocksMeanTides / w56WithoutRocksMeanTides
      : w56WithRocksMeanTides > 0
        ? Number.POSITIVE_INFINITY
        : 0;

  if (w56WithRocksMeanTides < REEF_M2_MIN_RATIO * w56WithoutRocksMeanTides - 1e-12 || w56WithRocksMeanTides <= 0) {
    failures.push(
      `M2 rock effect failed: W5–W6 with rocks ${w56WithRocksMeanTides.toFixed(4)} vs without rocks ${w56WithoutRocksMeanTides.toFixed(4)} (ratio ${Number.isFinite(ratio) ? ratio.toFixed(4) : "Inf"}x < ${REEF_M2_MIN_RATIO}x)`,
    );
  }

  let maxOutRow = rows[0];
  for (const r of rows) {
    if (r.slipOutOfHeartsShare > maxOutRow.slipOutOfHeartsShare) maxOutRow = r;
    if (r.slipOutOfHeartsShare > REEF_CEILING_MAX_OUT_OF_HEARTS + 1e-12) {
      failures.push(
        `Ceiling failed: ${r.level} out-of-hearts ${(r.slipOutOfHeartsShare * 100).toFixed(1)}% > ${(REEF_CEILING_MAX_OUT_OF_HEARTS * 100).toFixed(0)}%`,
      );
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    m1: {
      w12MeanTides: round4(w12MeanTides),
      w56MeanTides: round4(w56MeanTides),
      delta: round4(delta),
      w12MaxLevel: w12MaxRow.level,
      w12MaxTides: round4(w12MaxRow.slipMeanTides),
      w56MinLevel: w56MinRow.level,
      w56MinTides: round4(w56MinRow.slipMeanTides),
    },
    m2: {
      w56WithRocksMeanTides: round4(w56WithRocksMeanTides),
      w56WithoutRocksMeanTides: round4(w56WithoutRocksMeanTides),
      ratio: Number.isFinite(ratio) ? round4(ratio) : 9999,
    },
    ceiling: {
      maxOutOfHeartsLevel: maxOutRow.level,
      maxOutOfHeartsShare: round4(maxOutRow.slipOutOfHeartsShare),
    },
  };
}

export type RunMeasuresOptions = {
  readonly levels?: readonly Reef3DLevel[];
  readonly slipPatternsPerSeed?: number;
  readonly engine?: Reef3DBotEngine;
  readonly log?: (line: string) => void;
};

const ALL_WORLD_LEVELS: readonly Reef3DLevel[] = reef3DLevels.filter((l) => l.world !== "learn");

/**
 * Measures one canonical World level (`w1-1`..`w6-8`) on its 8 served seeds using its canonical
 * world index (0..47) for `reefSlipPatternSeed`, so recomputing any subset of rows in CI is
 * byte-identical to running the full 48-level sweep.
 */
export function measureReefLevel(
  level: Reef3DLevel,
  options: {
    readonly slipPatternsPerSeed?: number;
    readonly engine?: Reef3DBotEngine;
  } = {},
): ReefLevelMeasureRow {
  const levelIndex = ALL_WORLD_LEVELS.findIndex((l) => l.id === level.id);
  if (levelIndex < 0) {
    throw new Error(`measureReefLevel expects a World level (w1-1..w6-8), got ${level.id}`);
  }
  const slipPatterns = options.slipPatternsPerSeed ?? REEF_SLIP_PATTERNS_PER_SEED;
  const engine = options.engine ?? realReef3DEngine;
  const seeds = provedReef.levels[level.id];
  if (!seeds || seeds.length !== 8) {
    throw new Error(`Missing 8 served seeds for ${level.id} in proved.ts`);
  }

  let carefulTideRounds = 0;
  let carefulDropsTotal = 0;
  for (const seed of seeds) {
    const run = playReef3DBotRound(engine.create(level, seed, false), {}, engine);
    if (!run.ok || run.state.status !== "cleared") {
      throw new Error(`Careful bot failed on served seed ${level.id} seed=${seed}: ${run.problems.join("; ")}`);
    }
    if (run.state.tides > 0) carefulTideRounds++;
    carefulDropsTotal += run.moves.length;
  }

  let slipTidesTotal = 0;
  let slipOutTotal = 0;
  let slipDropsTotal = 0;
  const slipRounds = seeds.length * slipPatterns;

  for (const seed of seeds) {
    for (let slipIndex = 0; slipIndex < slipPatterns; slipIndex++) {
      const slipSeed = reefSlipPatternSeed(levelIndex, seed, slipIndex);
      const run = playReef3DSlippingRound(engine.create(level, seed, false), slipSeed, {}, engine);
      if (!run.ok) {
        throw new Error(
          `Slipping bot invariant error on ${level.id} seed=${seed} slip=${slipIndex}: ${run.problems.join("; ")}`,
        );
      }
      slipTidesTotal += run.tides;
      if (run.outOfHearts) slipOutTotal++;
      slipDropsTotal += run.moves;
    }
  }

  let noRocksSlipMeanTides: number | null = null;
  let noRocksSlipOutOfHeartsShare: number | null = null;
  let noRocksSlipMeanDrops: number | null = null;

  if (level.rocks.length > 0) {
    const noRockLevel: Reef3DLevel = { ...level, rocks: Object.freeze([]) };
    let nrTides = 0;
    let nrOut = 0;
    let nrDrops = 0;
    for (const seed of seeds) {
      for (let slipIndex = 0; slipIndex < slipPatterns; slipIndex++) {
        const slipSeed = reefSlipPatternSeed(levelIndex, seed, slipIndex);
        const run = playReef3DSlippingRound(engine.create(noRockLevel, seed, false), slipSeed, {}, engine);
        if (!run.ok) {
          throw new Error(
            `Slipping bot (no-rocks) invariant error on ${level.id} seed=${seed} slip=${slipIndex}: ${run.problems.join("; ")}`,
          );
        }
        nrTides += run.tides;
        if (run.outOfHearts) nrOut++;
        nrDrops += run.moves;
      }
    }
    noRocksSlipMeanTides = round4(nrTides / slipRounds);
    noRocksSlipOutOfHeartsShare = round4(nrOut / slipRounds);
    noRocksSlipMeanDrops = round4(nrDrops / slipRounds);
  }

  return {
    level: level.id,
    world: level.world,
    pool: level.pool,
    target: level.target,
    rocks: level.rocks.length,
    seeds: seeds.length,
    slipRounds,
    carefulTideShare: round4(carefulTideRounds / seeds.length),
    carefulMeanDrops: round4(carefulDropsTotal / seeds.length),
    slipMeanTides: round4(slipTidesTotal / slipRounds),
    slipOutOfHeartsShare: round4(slipOutTotal / slipRounds),
    slipMeanDrops: round4(slipDropsTotal / slipRounds),
    noRocksSlipMeanTides,
    noRocksSlipOutOfHeartsShare,
    noRocksSlipMeanDrops,
  };
}

/**
 * Runs the careful bot and the slipping bot over the 8 served seeds of every World level
 * (`w1-1`..`w6-8`, plus no-rocks variants for `w4-1`..`w6-8`), evaluates M1, M2 and Ceiling,
 * and returns the complete report.
 */
export function runReefDifficultyMeasures(options: RunMeasuresOptions = {}): ReefDifficultyReport {
  const worldLevels = options.levels ?? ALL_WORLD_LEVELS;
  const slipPatterns = options.slipPatternsPerSeed ?? REEF_SLIP_PATTERNS_PER_SEED;
  const engine = options.engine ?? realReef3DEngine;
  const log = options.log;

  const rows: ReefLevelMeasureRow[] = [];

  for (const level of worldLevels) {
    const row = measureReefLevel(level, { slipPatternsPerSeed: slipPatterns, engine });
    rows.push(row);

    if (log) {
      const nrText =
        row.noRocksSlipMeanTides !== null
          ? ` | no-rocks tides=${row.noRocksSlipMeanTides.toFixed(2)} ooh=${(row.noRocksSlipOutOfHeartsShare! * 100).toFixed(1)}%`
          : "";
      log(
        `${row.level.padEnd(4)} careful: tides=${(row.carefulTideShare * 100).toFixed(1)}% drops=${row.carefulMeanDrops.toFixed(1)} | slip: tides=${row.slipMeanTides.toFixed(2)} ooh=${(row.slipOutOfHeartsShare * 100).toFixed(1)}% drops=${row.slipMeanDrops.toFixed(1)}${nrText}`,
      );
    }
  }

  const evaluation = evaluateReefDifficultyMeasures(rows);
  return {
    version: 1,
    provedHash: provedReef.hash,
    slipPatternsPerSeed: slipPatterns,
    levels: rows,
    evaluation,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const shouldWrite = process.argv.includes("--write");
  const cpuStart = process.cpuUsage();
  const wallStart = Date.now();

  const report = runReefDifficultyMeasures({ log: console.log });

  const cpu = process.cpuUsage(cpuStart);
  const cpuSeconds = (cpu.user + cpu.system) / 1e6;
  const wallSeconds = (Date.now() - wallStart) / 1000;

  const { m1, m2, ceiling } = report.evaluation;
  console.log("");
  console.log(
    `M1: W1–W2 mean=${m1.w12MeanTides.toFixed(3)} (max ${m1.w12MaxLevel}=${m1.w12MaxTides.toFixed(3)}), W5–W6 mean=${m1.w56MeanTides.toFixed(3)} (min ${m1.w56MinLevel}=${m1.w56MinTides.toFixed(3)}), delta=${m1.delta.toFixed(3)} (need >= ${REEF_M1_MIN_DELTA})`,
  );
  console.log(
    `M2: W5–W6 with rocks=${m2.w56WithRocksMeanTides.toFixed(3)} vs without rocks=${m2.w56WithoutRocksMeanTides.toFixed(3)}, ratio=${m2.ratio.toFixed(3)}x (need >= ${REEF_M2_MIN_RATIO}x)`,
  );
  console.log(
    `Ceiling: max out-of-hearts=${(ceiling.maxOutOfHeartsShare * 100).toFixed(1)}% at ${ceiling.maxOutOfHeartsLevel} (need <= ${(REEF_CEILING_MAX_OUT_OF_HEARTS * 100).toFixed(0)}%)`,
  );
  console.log(`Time: cpu=${cpuSeconds.toFixed(2)}s wall=${wallSeconds.toFixed(2)}s`);

  if (!report.evaluation.ok) {
    console.error("DIFFICULTY MEASURES FAILED:");
    for (const f of report.evaluation.failures) console.error(`  - ${f}`);
    process.exit(1);
  }

  if (shouldWrite) {
    writeFileSync(REEF_MEASURES_RECORD_PATH, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    console.log(`Wrote ${REEF_MEASURES_RECORD_PATH}`);
  }
}
