/**
 * Cards and words for the 3D parade (spec: Everything around the game, Goals). Level names and star
 * goals come from the level itself (parade/levels.ts); this file holds the lines around them: the
 * goal line on the card, the result line, and what a screen reader hears over the garden. Lesson
 * and teaching text follow in p1.08.
 */
import type { ArcadeResult } from '../../../types';
import type { ParadeResult } from '../parade/engine';
import type { ParadeLevel } from '../parade/levels';

/** The card's goal line: no snake is promised where none patrols (World 1, levels 1 to 4). */
export function paradeGoal(level: Pick<ParadeLevel, 'snake'> | 'endless'): string {
  return level !== 'endless' && !level.snake ? 'Lead the chicks home. Swipe to turn.' : 'Lead the chicks home. Watch for the tree snake!';
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The result line: chicks gathered and bumps (steps no longer judge stars). */
export const paradeDetail = (collected: number, bumps: number) => `${count(collected, 'chick', 'chicks')} gathered · ${count(bumps, 'bump', 'bumps')}`;

/**
 * The result the app saves: the engine's own stars, score, facts and `helped`, with the result line.
 * The engine's reason for ending stays here; a saved result carries only the shared fields.
 */
export function paradeTerminal(r: ParadeResult, collected: number, bumps: number): ArcadeResult & { helped: boolean } {
  return { cleared: r.cleared, outcome: r.outcome, stars: r.stars, score: r.score, detail: paradeDetail(collected, bumps), facts: r.facts, helped: r.helped };
}

/** What a screen reader hears over the garden. Constant for the round, so it never re-renders the surface. */
export const surfaceLabel = (endless: boolean) =>
  endless ? 'Rail Parade, Endless. Swipe to turn the parade.' : 'Rail Parade. Swipe to turn the parade and lead the chicks to the nest.';
