/**
 * Full deterministic dealer & Make Ten property proof runner for Reef Builder 3D (RB1.10, #584).
 *
 * Runs:
 * - Kind dealer over every reef reached by careful + slipping bots on all 48 served World levels
 *   (384 careful + 384 slipping rounds), all 8 Free Play seeds to 130 lines (8 careful + 8 slipping
 *   rounds, pool 7 -> 14), PLUS 10,000 random reefs 20–80% full, seeded, plus 10,000 forced tides.
 * - Make Ten over every reef reached by careful + slipping bots on all 8 served Make Ten levels
 *   (64 careful + 128 slipping rounds) PLUS 10,000 random number reefs, seeded.
 *
 * Run from the repository root:
 *   node --import ./scripts/puzzles/register.mjs scripts/arcade/prove-reef-properties.ts
 */
import { pathToFileURL } from "node:url";
import {
  REEF_DEALER_MAX_CHECK_PLACEMENTS,
  REEF_DEALER_MAX_DEAL_PLACEMENTS,
  REEF_FULL_RANDOM_REEFS,
  runDealerPropertyProof,
  runMakeTenPropertyProof,
} from "./reef-property-helpers";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cpuStart = process.cpuUsage();
  const wallStart = Date.now();

  const dealerCpuStart = process.cpuUsage();
  const dealerWallStart = Date.now();
  const dealer = runDealerPropertyProof({
    seedsPerLevel: 8,
    slipPatternsPerSeed: 1,
    randomReefs: REEF_FULL_RANDOM_REEFS,
  });
  const dealerCpu = process.cpuUsage(dealerCpuStart);
  const dealerCpuS = (dealerCpu.user + dealerCpu.system) / 1e6;
  const dealerWallS = (Date.now() - dealerWallStart) / 1000;

  console.log(
    `Dealer proof: ok=${dealer.ok} botReefs=${dealer.botReefsChecked} (freePlayReefs=${dealer.freePlayReefsChecked}) botTides=${dealer.botTidesChecked} (freePlayTides=${dealer.freePlayTidesChecked}) randomReefs=${dealer.randomReefsChecked} randomTides=${dealer.randomTidesChecked} totalDeals=${dealer.totalDealsChecked} fallbacks=${dealer.fallbackDeals} fulls=${dealer.fullDeals} capped=${dealer.cappedChecks}`,
  );
  console.log(
    `Dealer uncapped placement highs: maxCheck=${dealer.maxCheckPlacements}/${REEF_DEALER_MAX_CHECK_PLACEMENTS} maxDeal=${dealer.maxDealPlacements}/${REEF_DEALER_MAX_DEAL_PLACEMENTS} | cpu=${dealerCpuS.toFixed(2)}s wall=${dealerWallS.toFixed(2)}s`,
  );

  const mtCpuStart = process.cpuUsage();
  const mtWallStart = Date.now();
  const makeTen = runMakeTenPropertyProof({
    seedsPerLevel: 8,
    slipPatternsPerSeed: 2,
    randomReefs: REEF_FULL_RANDOM_REEFS,
  });
  const mtCpu = process.cpuUsage(mtCpuStart);
  const mtCpuS = (mtCpu.user + mtCpu.system) / 1e6;
  const mtWallS = (Date.now() - mtWallStart) / 1000;

  console.log(
    `Make Ten proof: ok=${makeTen.ok} botReefs=${makeTen.botReefsChecked} botDrops=${makeTen.botDropsChecked} botSwaps=${makeTen.botSwapsChecked} botTides=${makeTen.botTidesChecked} randomReefs=${makeTen.randomReefsChecked} randomDrops=${makeTen.randomDropsChecked} swapChecks=${makeTen.swapTriggerChecks} (random=${makeTen.randomSwapTriggerChecks}, odd=${makeTen.swapOddMoveChecks}, even=${makeTen.swapEvenMoveChecks}) noSwapChecks=${makeTen.noSwapChecks} tideChecks=${makeTen.tideTriggerChecks} (random=${makeTen.randomTideTriggerChecks}, odd=${makeTen.tideOddMoveChecks}, even=${makeTen.tideEvenMoveChecks}) fallbacks=${makeTen.fallbackDeals} capped=${makeTen.cappedChecks}`,
  );
  console.log(
    `Make Ten uncapped placement highs: maxCheck=${makeTen.maxCheckPlacements}/${REEF_DEALER_MAX_CHECK_PLACEMENTS} maxDeal=${makeTen.maxDealPlacements}/${REEF_DEALER_MAX_DEAL_PLACEMENTS} | cpu=${mtCpuS.toFixed(2)}s wall=${mtWallS.toFixed(2)}s`,
  );

  const totalCpu = process.cpuUsage(cpuStart);
  const totalCpuS = (totalCpu.user + totalCpu.system) / 1e6;
  const totalWallS = (Date.now() - wallStart) / 1000;
  console.log(`Total property proof time: cpu=${totalCpuS.toFixed(2)}s wall=${totalWallS.toFixed(2)}s`);

  if (!dealer.ok || !makeTen.ok) {
    console.error("PROPERTY PROOFS FAILED:");
    for (const f of [...dealer.failures.slice(0, 20), ...makeTen.failures.slice(0, 20)]) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }
}
