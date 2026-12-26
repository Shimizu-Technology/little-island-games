/**
 * Reef Builder's own entry wrapper (spec *Off switch and shared code*, issue #577). `"reef-builder": withReef3D({ … })`
 * in `plays.tsx` takes today's 2D entry and adds `savedRound`, which tells the shared screen which levels keep their
 * unfinished round in the device record instead of the family save.
 *
 * - With `REEF_3D` empty, every field but `savedRound` is the very value it was given, and `plays3D` is false for every
 *   level and Free Play, so the screen behaves exactly as today unless a learner holds a device record.
 * - Every swapped field (`Board`, `savedRound.plays3D` and `heroWithIslander`) decides by level: a world switched on
 *   plays the 3D board, one switched off plays the 2D board.
 * - `heroWithIslander` (RB1.15, issue #589) is given only when some world plays 3D, and is true only for those worlds:
 *   there the level card, map and Pause show the child's Islander with Pip, and the result Pip alone beside the
 *   shared Islander (`play/pictures.tsx`). A 2D level keeps today's pictures.
 * - Nothing runs when this module loads.
 * - A level plays 3D only where its world is switched on and there is a 3D board to play it. Later tickets (RB1.13,
 *   RB1.15) pass the real board; until then only tests pass one.
 */
import type React from 'react';
import type { ArcadeBoardProps, ArcadePlay } from '../../../plays';
import type { ArcadeLevel, WorldId } from '../../../types';
import { REEF_3D } from './choose';

export type Reef3DSwitch = ReadonlySet<WorldId | 'endless'>;
export type Reef3DOptions = {
  /** Which worlds play the 3D reef; `REEF_3D` unless a test supplies its own. */
  on?: Reef3DSwitch;
  /** The board for a 3D level. It is given the saved round through `savedReef` and converts a v2 one with `fromSavedReef` itself. */
  Board3D?: (props: ArcadeBoardProps) => React.ReactElement;
};

const worldOf = (level: ArcadeLevel | 'endless') => (level === 'endless' ? 'endless' : level.world);

export function withReef3D(entry: Omit<ArcadePlay, 'savedRound'>, { on = REEF_3D, Board3D }: Reef3DOptions = {}): ArcadePlay {
  const plays3D = (level: ArcadeLevel | 'endless') => !!Board3D && on.has(worldOf(level));
  const some3D = !!Board3D && on.size > 0;
  const Board = some3D ? (p: ArcadeBoardProps) => (plays3D(p.level) ? Board3D(p) : entry.Board(p)) : entry.Board;
  return { ...entry, Board, ...(some3D && { heroWithIslander: (world: ArcadeLevel['world'] | 'endless') => on.has(world) }), savedRound: { plays3D } };
}
