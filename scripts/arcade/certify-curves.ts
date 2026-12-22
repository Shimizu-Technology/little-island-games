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
 * Rail Parade's served seeds are proved by its planning bot instead: `npm run prove:parade` writes
 * parade/proved.ts (scripts/arcade/prove-parade.ts).
 * Run with `npm run arcade:certify`. tests/arcade-curves-a3a.test.ts replays every pooled seed again.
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
    const empty = levels.filter((l) => !pool[l.id]?.length).map((l) => l.id);
    if (empty.length || Object.keys(pool).length !== levels.length) throw new Error(`palm ${name}: no proved seeds for ${empty.join(", ") || "an unknown level"}`);
    console.log(`palm ${name}: ${levels.length} levels, proved seeds only`);
  }
}
