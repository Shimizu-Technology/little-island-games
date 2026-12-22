/**
 * A3a certification (AR-04). Writes the certified seed pools that the engines read, from legal witness
 * replays with Helper off and on:
 * - Crab Crossing: eight bot-proved seeds per crossing level (W1–W6) with no bump and three stars,
 *   Helper off and on, with no hop limits (written to crossing/proved.ts and crossing-proofs.json by
 *   prove-crossing.ts).
 * Palm Patrol serves only the seeds its planning bots prove, with no time par: `prove-patrol.ts` writes
 * patrol/proved.ts (all 48 arcade levels and Endless) and `prove-number-grove.ts` writes
 * patrol/numberGroveProved.ts (the 8 Number Grove levels). This script writes nothing for Palm; it checks
 * that those pools cover every level.
 * - Canoe Cargo: eight bot-proved three-star seeds for each of its 56 levels (48 arcade levels and 8 Number
 *   Voyage levels) and its Endless seeds, Helper off and on (written to cargo/proved.ts,
 *   cargo-proofs.json and cargo-voyage-proofs.json by prove-cargo.ts).
 * Rail Parade's served seeds are proved by its planning bot instead: `npm run prove:parade` writes
 * parade/proved.ts (scripts/arcade/prove-parade.ts).
 * Run with `npm run arcade:certify`. tests/arcade-curves-a3a.test.ts replays Crab Crossing's pooled seeds again;
 * tests/patrol-proofs.test.ts and tests/patrol-number-grove-proofs.test.ts replay Palm Patrol's.
 */
import { proveCrossing } from "./prove-crossing";

const only = process.argv.slice(2);
const want = (game: string) => !only.length || only.includes(game);

if (want("crab-crossing")) {
  // Writes the bot-proved crossing seeds for all 48 levels (no hop limits).
  proveCrossing("levels");
}

if (want("palm-patrol")) {
  // Palm writes nothing here: it serves only its bot-proved pools. Check they cover every level.
  const { provedPatrol } = await import("../../src/arcade/games/palm-patrol/patrol/proved");
  const { provedGrove } = await import("../../src/arcade/games/palm-patrol/patrol/numberGroveProved");
  const { patrolLevels } = await import("../../src/arcade/games/palm-patrol/patrol/levels");
  const { groveLevels } = await import("../../src/arcade/games/palm-patrol/patrol/numberGrove");
  const pools: [string, readonly { id: string }[], Record<string, readonly number[]>][] = [["arcade", patrolLevels, provedPatrol.levels], ["Number Grove", groveLevels, provedGrove.levels]];
  for (const [name, levels, pool] of pools) {
    const short = levels.filter((l) => pool[l.id]?.length !== 8).map((l) => l.id);
    if (short.length || Object.keys(pool).length !== levels.length) throw new Error(`palm ${name}: not eight proved seeds for ${short.join(", ") || "an unknown level"}`);
    console.log(`palm ${name}: ${levels.length} levels, eight proved seeds each`);
  }
  if (!provedPatrol.endless.seeds.length) throw new Error("palm Endless: no proved seeds");
  console.log(`palm Endless: ${provedPatrol.endless.seeds.length} proved seeds`);
}

if (want("canoe-cargo")) {
  // Proves and writes Canoe Cargo's served seeds for all 56 levels and Endless. CARGO_PROOF_WORKERS proves levels in parallel.
  const { certifyCargo } = await import("./prove-cargo");
  await certifyCargo("all");
}
