/**
 * When Tavi cheers (spec: Tavi; p2.09, issue #193): every 10 trees passed, when a level's last tree
 * is passed, and in Endless when the score passes the best on the family board for the player name
 * chosen on the card. A name with no score there gets no such cheer. He reads the flight; the rules
 * never hear him, and nothing about him is saved.
 */
import type { ArcadeId } from '../../../types';
import { boardName } from '../../../progress';
import type { FlightCheerReason } from '../three/companion';

/** What a cheer reads from the flight, before and after one drawn frame. */
export type CheerView = { readonly passed: number; readonly score: number };

/**
 * The cheer one frame brings, if any. `target` is the level's tree count (null in Endless); `best` the
 * chosen name's best on the family board (null when the name has none, and always in a level). When
 * two come together, one cheer plays: the last tree first, then the child's own best.
 */
export function cheerFor(before: CheerView, after: CheerView, target: number | null, best: number | null): FlightCheerReason | null {
  if (target !== null && before.passed < target && after.passed >= target) return 'last-tree';
  if (target === null && best !== null && before.score <= best && after.score > best) return 'own-best';
  if (Math.floor(after.passed / 10) > Math.floor(before.passed / 10)) return 'ten-trees';
  return null;
}

/** The best Endless score on the family board for the name on the card, or null when it has none. */
export function flightEndlessBest(scores: readonly { game: ArcadeId; name: string; score: number }[], name: string): number | null {
  const own = boardName(name),
    saved = scores.find(s => s.game === 'fruit-bat-flight' && s.name === own);
  return saved ? saved.score : null;
}
