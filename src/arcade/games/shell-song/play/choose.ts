/**
 * Which Shell Song worlds play the 3D shore. Empty: every world, Sound a Word and Free Play play today's 2D Shell
 * Song exactly as before (`tests/song-off-switch.test.ts`). Later tickets switch worlds on here: first World 1 and
 * Free Play, then every world.
 */
import type { WorldId } from '../../../types';

export const SONG_3D: ReadonlySet<WorldId | 'endless'> = new Set();
