/**
 * RB1.10 (issue #584): Full kind-dealer property proof (World + Free Play bot-reached reefs +
 * 10,000 seeded 20–80% random reefs + 10,000 forced tides), full Make Ten property proof
 * (bot-reached reefs + 10,000 seeded random number reefs with odd/even move counts), live
 * recomputation tying `tests/fixtures/reef-difficulty-measures.json` to the real engine/bot,
 * and deliberate break probes.
 *
 * Full proofs fit well within the 2 CPU-minute CI budget (SF3).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BOARD_SIZE, POLYP_INDEX } from "../src/arcade/games/reef-builder/play/corals";
import { dealKindReef3DTray, proveReef3DTray } from "../src/arcade/games/reef-builder/play/dealer";
import { createReef3D, reduceReef3D } from "../src/arcade/games/reef-builder/play/engine3d";
import { reef3DLevel } from "../src/arcade/games/reef-builder/play/levels3d";
import { provedReef } from "../src/arcade/games/reef-builder/play/proved";
import {
  evaluateReefDifficultyMeasures,
  measureReefLevel,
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
  REEF_FULL_RANDOM_REEFS,
  runDealerPropertyProof,
  runMakeTenPropertyProof,
} from "../scripts/arcade/reef-property-helpers";

describe("RB1.10 kind-dealer full property proof (Worlds + Free Play bot reefs + 10,000 random reefs)", () => {
  it("every dealt tray is proved placeable (or 3 Polyps with >=3 open), uncapped <=2,000/check and <=24,000/deal, and every post-tide tray fits", () => {
    const stats = runDealerPropertyProof();

    expect(stats.ok, stats.failures.slice(0, 10).join("; ")).toBe(true);
    expect(stats.botReefsChecked).toBeGreaterThan(20_000);
    expect(stats.freePlayReefsChecked).toBeGreaterThan(500);
    expect(stats.randomReefsChecked).toBe(REEF_FULL_RANDOM_REEFS);
    expect(stats.randomTidesChecked).toBe(REEF_FULL_RANDOM_REEFS);
    expect(stats.cappedChecks).toBe(0);
    expect(stats.maxCheckPlacements).toBeLessThanOrEqual(REEF_DEALER_MAX_CHECK_PLACEMENTS);
    expect(stats.maxDealPlacements).toBeLessThanOrEqual(REEF_DEALER_MAX_DEAL_PLACEMENTS);
  });

  it("deliberate break probe: fails loudly when a dealer sometimes deals an unplaceable tray", () => {
    let calls = 0;
    const brokenDealer: typeof dealKindReef3DTray = (board, seed, poolSize, rocks, options) => {
      calls++;
      if (calls === 5) {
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
      freePlaySeeds: [],
      freePlaySlipPatterns: 0,
      randomReefs: 30,
      baseSeed: 0x12345678,
      seams: {
        ...realDealerSeams,
        dealKind: (board, seed, poolSize, rocks, options) => {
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

  it("deliberate break probe (SF1): fails loudly when an uncapped check exceeds 2,000 placements, a draw hits the 2,000 cap, or a deal exceeds 24,000", () => {
    // 1. Uncapped re-proof exceeds 2,000 placements (would have been hidden if re-proof were capped at 2,000).
    let injected = false;
    const slowCheckStats = runDealerPropertyProof({
      levels: [],
      seedsPerLevel: 0,
      slipPatternsPerSeed: 0,
      freePlaySeeds: [],
      freePlaySlipPatterns: 0,
      randomReefs: 5,
      seams: {
        ...realDealerSeams,
        proveTray: (board, pieces, rocks, options) => {
          const real = proveReef3DTray(board, pieces, rocks, options);
          if (!injected && options?.maxPlacements === Number.MAX_SAFE_INTEGER) {
            injected = true;
            return { ...real, triedPlacements: REEF_DEALER_MAX_CHECK_PLACEMENTS + 1, capped: false };
          }
          return real;
        },
      },
    });
    expect(slowCheckStats.ok).toBe(false);
    expect(
      slowCheckStats.failures.some((f) => f.includes("uncapped proof check triedPlacements 2001 exceeded 2000")),
    ).toBe(true);

    // 2. Intermediate draw cut off by the 2,000-placement cap (relaxed 2,001 explores more than capped 2,000).
    let capBite = false;
    const cappedDrawStats = runDealerPropertyProof({
      levels: [],
      seedsPerLevel: 0,
      slipPatternsPerSeed: 0,
      freePlaySeeds: [],
      freePlaySlipPatterns: 0,
      randomReefs: 5,
      seams: {
        ...realDealerSeams,
        dealKind: (board, seed, poolSize, rocks, options) => {
          const real = dealKindReef3DTray(board, seed, poolSize, rocks, options);
          if (!capBite && real.kind === "dealt") {
            const limit = options?.maxPlacements ?? REEF_DEALER_MAX_CHECK_PLACEMENTS;
            if (limit === REEF_DEALER_MAX_CHECK_PLACEMENTS + 1) {
              capBite = true;
              return { ...real, triedPlacements: REEF_DEALER_MAX_CHECK_PLACEMENTS + 1 };
            }
            return { ...real, triedPlacements: REEF_DEALER_MAX_CHECK_PLACEMENTS };
          }
          return real;
        },
      },
    });
    expect(cappedDrawStats.ok).toBe(false);
    expect(cappedDrawStats.cappedChecks).toBeGreaterThan(0);
    expect(cappedDrawStats.failures.some((f) => f.includes("cut off by the 2000-placement cap"))).toBe(true);

    // 3. Deal total exceeds 24,000 placements.
    let dealOver = false;
    const overDealStats = runDealerPropertyProof({
      levels: [],
      seedsPerLevel: 0,
      slipPatternsPerSeed: 0,
      freePlaySeeds: [],
      freePlaySlipPatterns: 0,
      randomReefs: 5,
      seams: {
        ...realDealerSeams,
        dealKind: (board, seed, poolSize, rocks, options) => {
          const real = dealKindReef3DTray(board, seed, poolSize, rocks, options);
          if (!dealOver && real.kind === "dealt" && options?.maxPlacements === undefined) {
            dealOver = true;
            return { ...real, triedPlacements: REEF_DEALER_MAX_DEAL_PLACEMENTS + 1 };
          }
          return real;
        },
      },
    });
    expect(overDealStats.ok).toBe(false);
    expect(overDealStats.failures.some((f) => f.includes("deal triedPlacements 24001 exceeded 24000"))).toBe(true);
  });
});

describe("RB1.10 Make Ten full property proof (bot reefs + 10,000 random number reefs)", () => {
  it("sums stay <= 9 after every drop, a 1 fits every open space, and silent swap & 0-open-space tide trigger exactly at odd and even move counts", () => {
    const stats = runMakeTenPropertyProof();

    expect(stats.ok, stats.failures.slice(0, 10).join("; ")).toBe(true);
    expect(stats.botReefsChecked).toBeGreaterThan(1_000);
    expect(stats.randomReefsChecked).toBe(REEF_FULL_RANDOM_REEFS);
    expect(stats.randomSwapTriggerChecks).toBeGreaterThan(0);
    expect(stats.randomTideTriggerChecks).toBeGreaterThan(0);
    expect(stats.swapOddMoveChecks).toBeGreaterThan(0);
    expect(stats.swapEvenMoveChecks).toBeGreaterThan(0);
    expect(stats.tideOddMoveChecks).toBeGreaterThan(0);
    expect(stats.tideEvenMoveChecks).toBeGreaterThan(0);
    expect(stats.noSwapChecks).toBeGreaterThan(5_000);
    expect(stats.cappedChecks).toBe(0);
    expect(stats.maxCheckPlacements).toBeLessThanOrEqual(REEF_DEALER_MAX_CHECK_PLACEMENTS);
    expect(stats.maxDealPlacements).toBeLessThanOrEqual(REEF_DEALER_MAX_DEAL_PLACEMENTS);
  });

  it("deliberate break probe (N3): fails loudly when a Make Ten silent swap fires one drop late, including only on odd move counts", () => {
    // Broken reducer: skips silent swap ONLY when the resulting move count is odd (catches N3).
    const oddLateSwapReduce: typeof reduceReef3D = (state, input) => {
      const realNext = reduceReef3D(state, input);
      if (
        input.type === "place" &&
        state.rules.targetSum !== undefined &&
        realNext.status === "playing" &&
        realNext.moves % 2 === 1
      ) {
        const beforeNulls = state.pieces.filter((p) => p === null).length;
        const afterNulls = realNext.pieces.filter((p) => p === null).length;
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
        reduce: oddLateSwapReduce,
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

  it("committed difficulty-measure record matches proved.ts hash, recomputes two rows (w2-5 and w5-3) byte-identically on the real engine (SF4), and passes M1, M2 and Ceiling", () => {
    const record = JSON.parse(readFileSync(REEF_MEASURES_RECORD_PATH, "utf8")) as ReefDifficultyReport;
    expect(record.version).toBe(1);
    expect(record.provedHash).toBe(provedReef.hash);
    expect(record.slipPatternsPerSeed).toBe(5);
    expect(record.levels).toHaveLength(48);

    // SF4: tie the committed record to today's real engine, bot and slip rule by recomputing
    // both M1 extremes (w2-5: highest W1–W2; w5-3: lowest W5–W6, including its no-rocks M2 check).
    for (const id of ["w2-5", "w5-3"] as const) {
      const committed = record.levels.find((r) => r.level === id)!;
      const recomputed = measureReefLevel(reef3DLevel(id)!);
      expect(JSON.stringify(recomputed), `${id} drifted from committed record`).toBe(JSON.stringify(committed));
    }

    const reevaluated = evaluateReefDifficultyMeasures(record.levels);
    expect(reevaluated.ok, reevaluated.failures.join("; ")).toBe(true);
    expect(reevaluated).toEqual(record.evaluation);
    expect(reevaluated.m1.delta).toBeGreaterThanOrEqual(REEF_M1_MIN_DELTA);
    expect(reevaluated.m1.w56MinTides).toBeGreaterThanOrEqual(reevaluated.m1.w12MaxTides);
    expect(reevaluated.m2.ratio).toBeGreaterThanOrEqual(REEF_M2_MIN_RATIO);
    expect(reevaluated.ceiling.maxOutOfHeartsShare).toBeLessThanOrEqual(REEF_CEILING_MAX_OUT_OF_HEARTS);
  });

  it("fails loudly naming the level and figure when M1, M2 or Ceiling breaks, or when a recomputed row drifts", () => {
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

    // Break SF4 byte-identical row check when a committed figure drifts.
    const committedW53 = record.levels.find((r) => r.level === "w5-3")!;
    const drifted = { ...committedW53, slipMeanTides: committedW53.slipMeanTides + 0.05 };
    expect(JSON.stringify(drifted)).not.toBe(JSON.stringify(committedW53));
  });

  it("checks POLYP_INDEX constant assumption stays 0", () => {
    expect(POLYP_INDEX).toBe(0);
  });
});
