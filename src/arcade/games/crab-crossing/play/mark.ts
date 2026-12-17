/**
 * The row marked on the ground (spec: Endless). In Endless it is the best saved for the name on the
 * card, divided by 10 and rounded down; a name with no saved score gets no mark. A level marks its
 * distance instead.
 */
import type { ArcadeId } from '../../../types';
import { boardName } from '../../../progress';
import { POINTS_PER_ROW } from '../crossing/tuning';

export function endlessMarkRow(scores: readonly { game: ArcadeId; name: string; score: number }[], name: string): number | null {
  const own = boardName(name),
    saved = scores.find((s) => s.game === 'crab-crossing' && s.name === own);
  const row = saved ? Math.floor(saved.score / POINTS_PER_ROW) : 0;
  return row > 0 ? row : null;
}
