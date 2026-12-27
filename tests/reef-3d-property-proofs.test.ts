/**
 * RB1.10 (issue #584): Dealer property proof, Make Ten property proof, slipping-bot difficulty
 * measures (M1, M2 and Ceiling) checks, and deliberate break probes.
 *
 * CI runs a fixed deterministic sample within the 2 CPU-minute budget; full 10,000-reef property
 * runs and full 48-level x 40-round difficulty measures live in:
 *   - `scripts/arcade/prove-reef-properties.ts`
 *   - `scripts/arcade/reef-measures.ts`
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BOARD_SIZE, POLYP_INDEX } from "../src/arcade/games/reef-builder/play/corals";
import { dealKindReef3DTray } from "../src/arcade/games/reef-builder/play/dealer";
import { createReef3D, reduceReef3D } from "../src/arcade/games/reef-builder/play/engine3d";
import { reef3DLevel, reef3DLevels } from "../src/arcade/games/reef-builder/play/levels3d";
import { provedReef } from "../src/arcade/games/reef-builder/play/proved";
import {
  evaluateReefDifficultyMeasures,
  playReef3DSlippingRound,
  REEF_CEILING_MAX_OUT_OF_HEARTS,
  REEF_M1_MIN_DELTA,
  REEF_M2_MIN_RATIO,
  REEF_MEASURES_RECORD_PATH,
  reefSlipPatternSeed,
  type ReefDifficultyReport,
  type ReefLevelMeasureRow,
} from "../scripts/arcade/reef-measures";
import {
  realDealerSeams,
  realMakeTenSeams,
  REEF_DEALER_MAX_CHECK_PLACEMENTS,
  REEF_DEALER_MAX_DEAL_PLACEMENTS,
  runDealerPropertyProof,
  runMakeTenPropertyProof,
} from "../scripts/arcade/reef-property-helpers";

/** Fixed CI level sample spanning all 6 worlds (first + last level of each world = 12 levels). */
const CI_WORLD_LEVELS = reef3DLevels.filter(
  (l) => l.world !== "learn" && (l.index === 1 || l.index === 8),
);
const CI_LEARN_LEVELS = reef3DLevels.filter((l) => l.world === "learn");

describe("RB1.10 kind-dealer property proof (bot-reached reefs + seeded 20–80% random reefs)", () => {
  it("every dealt tray is proved placeable (or 3 Polyps with >=3 open), <=2,000/check and <=24,000/deal, and every post-tide tray fits", () => {
    const stats = runDealerPropertyProof({
      levels: CI_WORLD_LEVELS,
      seedsPerLevel: 2,
      slipPatternsPerSeed: 1,
      randomReefs: 2_000,
    });

    expect(stats.ok, stats.failures.slice(0, 10).join("; ")).toBe(true);
    expect(stats.botReefsChecked).toBeGreaterThan(200);
    expect(stats.randomReefsChecked).toBe(2_000);
    expect(stats.randomTidesChecked).toBe(2_000);
    expect(stats.maxCheckPlacements).toBeLessThanOrEqual(REEF_DEALER_MAX_CHECK_PLACEMENTS);
    expect(stats.maxDealPlacements).toBeLessThanOrEqual(REEF_DEALER_MAX_DEAL_PLACEMENTS);
  });

  it("deliberate break probe: fails loudly when a dealer sometimes deals an unplaceable tray", () => {
    let calls = 0;
    const brokenDealer: typeof dealKindReef3DTray = (board, seed, poolSize, rocks, options) => {
      calls++;
      if (calls === 5) {
        // Inject three 2x3 Brain corals onto a dense board — guaranteed unplaceable on a high-fill reef,
        // or force an unplaceable deal on a reef where 3 Brain corals cannot fit.
        return {
          kind: "dealt",
          seed: seed >>> 0,
          pieces: [
            { shape: 13, value: 1, color: 1, source: "dealt" },
            { shape: 13, value: 1, color: 2, source: "dealt" },
            { shape: 13, value: 1, color: 3, source: "dealt" },
          ],
          draws: 1,
          triedPlacements: 1,
          fallback: false,
        };
      }
      return dealKindReef3DTray(board, seed, poolSize, rocks, options);
    };

    const stats = runDealerPropertyProof({
      levels: [],
      seedsPerLevel: 0,
      slipPatternsPerSeed: 0,
      randomReefs: 30,
      baseSeed: 0x12345678,
      seams: {
        ...realDealerSeams,
        dealKind: (board, seed, poolSize, rocks, options) => {
          // Force the unplaceable tray on the first high-fill random reef so 3 Brain corals cannot fit.
          const open = board.filter((v) => v === 0).length;
          if (open <= 20 && calls < 5) {
            calls = 4;
          }
          return brokenDealer(board, seed, poolSize, rocks, options);
        },
      },
    });

    expect(stats.ok).toBe(false);
    expect(stats.failures.some((f) => f.includes("dealt unplaceable tray"))).toBe(true);
  });
});

describe("RB1.10 Make Ten property proof (bot-reached reefs + seeded random number reefs)", () => {
  it("sums stay <= 9 after every drop, a 1 fits every open space, and silent swap & 0-open-space tide trigger exactly when specified", () => {
    const stats = runMakeTenPropertyProof({
      levels: CI_LEARN_LEVELS,
      seedsPerLevel: 2,
      slipPatternsPerSeed: 1,
      randomReefs: 2_000,
    });

    expect(stats.ok, stats.failures.slice(0, 10).join("; ")).toBe(true);
    expect(stats.botReefsChecked).toBeGreaterThan(100);
    expect(stats.randomReefsChecked).toBe(2_000);
    expect(stats.swapTriggerChecks).toBeGreaterThan(0);
    expect(stats.noSwapChecks).toBeGreaterThan(100);
    expect(stats.tideTriggerChecks).toBeGreaterThan(0);
    expect(stats.maxCheckPlacements).toBeLessThanOrEqual(REEF_DEALER_MAX_CHECK_PLACEMENTS);
    expect(stats.maxDealPlacements).toBeLessThanOrEqual(REEF_DEALER_MAX_DEAL_PLACEMENTS);
  });

  it("deliberate break probe: fails loudly when a Make Ten silent swap fires one drop late", () => {
    // Broken reducer: when a drop leaves >= 1 open space and remaining tray numbers don't fit,
    // skips the silent swap on this drop (leaving the unplayable piece in the tray, 1 drop late).
    const lateSwapReduce: typeof reduceReef3D = (state, input) => {
      const realNext = reduceReef3D(state, input);
      if (input.type === "place" && state.rules.targetSum !== undefined && realNext.status === "playing") {
        const beforeNulls = state.pieces.filter((p) => p === null).length;
        const afterNulls = realNext.pieces.filter((p) => p === null).length;
        // Detect a silent swap (non-empty tray refilled to 0 nulls with no tide).
        if (beforeNulls === 1 && afterNulls === 0 && realNext.tides === state.tides) {
          const piece = state.pieces[input.slot]!;
          const board = state.board.slice();
          board[input.row * BOARD_SIZE + input.col] = piece.value;
          const remaining = state.pieces.map((p, i) => (i === input.slot ? null : p));
          return { ...realNext, board, pieces: remaining };
        }
      }
      return realNext;
    };

    const stats = runMakeTenPropertyProof({
      levels: [],
      seedsPerLevel: 0,
      slipPatternsPerSeed: 0,
      randomReefs: 20,
      seams: {
        ...realMakeTenSeams,
        reduce: lateSwapReduce,
      },
    });

    expect(stats.ok).toBe(false);
    expect(stats.failures.some((f) => f.includes("silent number swap failed to fire"))).toBe(true);
  });
});

describe("RB1.10 slipping bot determinism and difficulty-measure thresholds (M1, M2, Ceiling)", () => {
  it("slipping bot is 100% deterministic for a given served seed and slip pattern", () => {
    const level = reef3DLevel("w5-4")!;
    const seed = provedReef.levels["w5-4"][0];
    const slipSeed = reefSlipPatternSeed(35, seed, 2);

    const a = playReef3DSlippingRound(createReef3D(level, seed, false), slipSeed);
    const b = playReef3DSlippingRound(createReef3D(level, seed, false), slipSeed);

    expect(a.ok).toBe(true);
    expect(b).toEqual(a);
    expect(a.slipDrops).toBeGreaterThan(0);
    expect(a.carefulDrops).toBeGreaterThan(0);
  });

  it("committed difficulty-measure record matches proved.ts hash and passes M1, M2 and Ceiling thresholds", () => {
    const record = JSON.parse(readFileSync(REEF_MEASURES_RECORD_PATH, "utf8")) as ReefDifficultyReport;
    expect(record.version).toBe(1);
    expect(record.provedHash).toBe(provedReef.hash);
    expect(record.slipPatternsPerSeed).toBe(5);
    expect(record.levels).toHaveLength(48);

    const reevaluated = evaluateReefDifficultyMeasures(record.levels);
    expect(reevaluated.ok, reevaluated.failures.join("; ")).toBe(true);
    expect(reevaluated).toEqual(record.evaluation);
    expect(reevaluated.m1.delta).toBeGreaterThanOrEqual(REEF_M1_MIN_DELTA);
    expect(reevaluated.m1.w56MinTides).toBeGreaterThanOrEqual(reevaluated.m1.w12MaxTides);
    expect(reevaluated.m2.ratio).toBeGreaterThanOrEqual(REEF_M2_MIN_RATIO);
    expect(reevaluated.ceiling.maxOutOfHeartsShare).toBeLessThanOrEqual(REEF_CEILING_MAX_OUT_OF_HEARTS);
  });

  it("fails loudly naming the level and figure when M1, M2 or Ceiling breaks", () => {
    const record = JSON.parse(readFileSync(REEF_MEASURES_RECORD_PATH, "utf8")) as ReefDifficultyReport;

    // Break Ceiling on w6-8 (> 25%).
    const badCeiling: ReefLevelMeasureRow[] = record.levels.map((r) =>
      r.level === "w6-8" ? { ...r, slipOutOfHeartsShare: 0.275 } : r,
    );
    const ceilingEval = evaluateReefDifficultyMeasures(badCeiling);
    expect(ceilingEval.ok).toBe(false);
    expect(ceilingEval.failures.some((f) => f.includes("w6-8") && f.includes("27.5%"))).toBe(true);

    // Break M1 separation on w5-1 (below highest W1–W2 level).
    const badM1: ReefLevelMeasureRow[] = record.levels.map((r) =>
      r.level === "w5-1" ? { ...r, slipMeanTides: 0 } : r,
    );
    const m1Eval = evaluateReefDifficultyMeasures(badM1);
    expect(m1Eval.ok).toBe(false);
    expect(m1Eval.failures.some((f) => f.includes("M1 separation failed") && f.includes("w5-1"))).toBe(true);

    // Break M2 rock ratio (< 1.5x).
    const badM2: ReefLevelMeasureRow[] = record.levels.map((r) =>
      r.noRocksSlipMeanTides !== null ? { ...r, noRocksSlipMeanTides: r.slipMeanTides } : r,
    );
    const m2Eval = evaluateReefDifficultyMeasures(badM2);
    expect(m2Eval.ok).toBe(false);
    expect(m2Eval.failures.some((f) => f.includes("M2 rock effect failed"))).toBe(true);
  });

  it("checks POLYP_INDEX constant assumption stays 0", () => {
    expect(POLYP_INDEX).toBe(0);
  });
});
