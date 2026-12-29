/**
 * Which Shell Song worlds play the 3D shore. Empty: every world, Sound a Word and Free Play play today's 2D Shell
 * Song exactly as before (`tests/song-off-switch.test.ts`). Phase 1 enables World 1 and Free Play.
 */
import type { WorldId } from '../../../types';

export const SONG_3D: ReadonlySet<WorldId | 'endless'> = new Set(['w1', 'endless']);
