/**
 * The words the drawn Beach Ball HUD shows (spec-beach-ball: "Match-end celebration" and "Controls, HUD and
 * access"). The Match point ribbon uses the same words a screen reader hears, from voice.ts. Nothing here is
 * spoken: voice.ts announces each point, match point and the result, so the pops, the ribbon, "Phew!" and the
 * banners are hidden from a screen reader, and only the scores, Pause and Finish can be read.
 */
import type { Mode, Seat } from './controls';
import type { SpokenNames } from './voice';

/** This shows beside Bibi from her 6th return until the next point. */
export const PHEW = 'Phew!';

/** The match-end banner's words for the player at `seat`. In a solo match only Seat 0 reads one. */
export function bannerWords(mode: Mode, seat: Seat, winner: Seat, names: SpokenNames): string {
  if (mode === 'solo') return winner === 0 ? 'What a splash!' : 'Good match, Bibi!';
  return seat === winner ? `${names[winner]} wins!` : 'Great match!';
}

/** A score pop's words. */
export const popWords = (value: number) => `+${value}`;

/** Counting Coast's subtitle, in the words the retired 2D game's badge used. Every other court counts by ones and shows none. */
export const countWords = (countBy: number): string | null => (countBy > 1 ? `Count +${countBy}` : null);
/** What a screen reader reads on that subtitle. */
export const countLabel = (countBy: number) => `Count by ${countBy}.`;

/** What a screen reader reads on one player's score. */
export const scoreLabel = (name: string, points: number) => `${name} has ${points} ${points === 1 ? 'point' : 'points'}.`;
