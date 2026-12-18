/**
 * Free Play's saved best for the name on the card (spec: "Pause-sheet hooks"). Passing it raises the
 * "passed best" cue once, for Poko's cheer; a name with no saved score has nothing to pass.
 */
import { boardName } from '../../../progress';
import type { ArcadeId } from '../../../types';

export function cargoBest(scores: readonly { game: ArcadeId; name: string; score: number }[], name: string): number | null {
  const own = boardName(name),
    saved = scores.find((s) => s.game === 'canoe-cargo' && s.name === own);
  return saved && saved.score > 0 ? saved.score : null;
}
