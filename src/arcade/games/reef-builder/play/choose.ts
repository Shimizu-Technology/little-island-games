/**
 * Which Reef Builder worlds play the 3D reef. Empty: every world, Make Ten Reef and Free Play play today's 2D reef,
 * saving and resuming exactly as today (`tests/reef-off-switch.test.ts`).
 */
import type { ArcadeLevel, WorldId } from '../../../types';

export const REEF_3D: ReadonlySet<WorldId | 'endless'> = new Set(['w1', 'endless']);

export function plays3D(level: ArcadeLevel | 'endless', on = REEF_3D): boolean {
  return on.has(level === 'endless' ? level : level.world);
}
