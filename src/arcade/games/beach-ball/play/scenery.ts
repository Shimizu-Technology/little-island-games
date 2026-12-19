/**
 * Which world's beach a 3D round is drawn on (spec-beach-ball: "Two-player Islanders, match tally, and Free
 * Play"). A level is drawn on its own world's beach. Free Play plays a named level at each of its six tiers, one
 * from each world in order, and is drawn on that level's beach, so the scenery steps with the tier and nothing
 * else. The engine only moves `tier` on while no ball is live, so the beach never changes in a rally.
 *
 * This is scenery only: no rule, speed or twist reads it.
 */
import type { ArcadeLevel, WorldId } from '../../../types';
import { BEACH_3D } from './choose';
import { FREE_TIERS, freeTierStep } from './court';

/** The worlds with a beach of their own. Counting Coast is drawn on World 1's beach until it has its own. */
export type BeachWorldId = Exclude<WorldId, 'learn'>;

/** The world of the level Free Play plays at this tier: tier 0 plays w1-1 and tier 5 plays w6-8. */
export const tierWorld = (tier: number) => `w${Math.floor(freeTierStep(tier) / 8) + 1}` as BeachWorldId;

/**
 * The beaches a round is drawn on, by the engine's tier. A level has one. Free Play has one for each tier: the
 * tier's own world while the switch plays that world in 3D, and otherwise the beach before it. So with only
 * World 1 and Free Play on, every tier stays on Sunny Sands.
 */
export function beachScenery(level: Pick<ArcadeLevel, 'world'> | 'endless', on: ReadonlySet<WorldId | 'endless'> = BEACH_3D): readonly BeachWorldId[] {
  if (level !== 'endless') return [level.world === 'learn' ? 'w1' : level.world];
  const out: BeachWorldId[] = [];
  for (let tier = 0; tier < FREE_TIERS; tier++) {
    const world = tierWorld(tier);
    out.push(on.has(world) ? world : out[tier - 1] ?? 'w1');
  }
  return out;
}

/** The beach to draw now, from the engine's own tier. */
export const sceneryAt = (scenery: readonly BeachWorldId[], tier: number): BeachWorldId => scenery[Math.min(Math.max(0, tier), scenery.length - 1)] ?? 'w1';
