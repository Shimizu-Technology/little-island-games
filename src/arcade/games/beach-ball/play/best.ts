/**
 * The Free Play best that Seat 0's Islander cheers for passing (spec-beach-ball: "Pause-sheet controls &
 * frame meter"). It is the best saved on the family's free-play board for the chosen player name, and a
 * name with no saved score gets no cheer.
 */
import { boardName } from '../../../progress';
import type { ArcadeId } from '../../../types';

export function freePlayBest(scores: readonly { game: ArcadeId; name: string; score: number }[], name: string): number | null {
  const own = boardName(name),
    saved = scores.find((s) => s.game === 'beach-ball' && s.name === own);
  return saved ? saved.score : null;
}

/** True once the score has passed the saved best. */
export const passedBest = (best: number | null, score: number) => best !== null && score > best;
