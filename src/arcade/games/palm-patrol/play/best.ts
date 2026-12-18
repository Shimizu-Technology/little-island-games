/**
 * The Endless best the Islander cheers for passing (spec: "Launchers (Coco) and outfits", Endless): the
 * best saved on the family's free-play board for the chosen player name. A name with no saved score gets
 * no cheer.
 */
import { boardName } from '../../../progress';
import type { ArcadeId } from '../../../types';

export function endlessBest(scores: readonly { game: ArcadeId; name: string; score: number }[], name: string): number | null {
  const own = boardName(name),
    saved = scores.find((s) => s.game === 'palm-patrol' && s.name === own);
  return saved ? saved.score : null;
}

/** The score has just passed the saved best. */
export const passedBest = (best: number | null, score: number) => best !== null && score > best;
