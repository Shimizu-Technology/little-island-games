/**
 * Which Reef Builder worlds play the 3D reef. Empty: every world, Make Ten Reef and Free Play play today's 2D reef,
 * saving and resuming exactly as today (`tests/reef-off-switch.test.ts`). Later tickets switch worlds on here.
 */
import type { WorldId } from '../../../types';

export const REEF_3D: ReadonlySet<WorldId | 'endless'> = new Set();
