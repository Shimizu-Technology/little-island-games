/**
 * Shell Song's own entry wrapper (spec *Off switch and shared code*, issue #607). `"shell-song": withSong3D({ … })` in
 * `plays.tsx` takes today's 2D entry. Later tickets extend this file with the 3D board, lesson, header and words.
 *
 * - With `SONG_3D` empty it returns the very entry it was given, so the game plays exactly as today.
 * - Every swapped field decides by level: a world switched on plays as 3D, one switched off plays as today. For now
 *   the swapped fields are `quietDuringPlay`, so a 3D round plays with the music loop paused, and `heroWithIslander`.
 * - `heroWithIslander` (SS1.15, issue #614, ruling H8) decides by world: true only for a world that plays 3D. There the
 *   level card, map and Pause show the child's Islander with Mina, and the result Mina alone beside the shared Islander
 *   (`mina/pictures.tsx`). A 2D world keeps today's pictures.
 * - Nothing runs when this module loads.
 * - It uses only fields `ArcadePlay` already has.
 */
import type { ArcadePlay } from '../../../plays';
import type { ArcadeLevel, WorldId } from '../../../types';
import { SONG_3D } from './choose';

export type Song3DSwitch = ReadonlySet<WorldId | 'endless'>;
export type Song3DOptions = {
  /** Which worlds play the 3D shore; `SONG_3D` unless a test supplies its own. */
  on?: Song3DSwitch;
};

export function withSong3D(entry: ArcadePlay, { on = SONG_3D }: Song3DOptions = {}): ArcadePlay {
  if (on.size === 0) return entry;
  const plays3D = (level: ArcadeLevel | 'endless') => on.has(level === 'endless' ? level : level.world);
  return { ...entry, quietDuringPlay: plays3D, heroWithIslander: world => on.has(world) };
}
