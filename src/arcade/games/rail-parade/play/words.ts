/**
 * Cards and words for the 3D parade (spec: Everything around the game, Goals). Level names and star
 * goals come from the level itself (parade/levels.ts); this file holds the lines around them: the
 * goal line on the card, the "Show me" and Helper lines, the result line, and what a screen reader
 * hears over the garden.
 */
import type { ArcadeLevel, ArcadeResult } from '../../../types';
import type { ParadeResult } from '../parade/engine';
import { learnDetail } from '../parade/learn';
import { paradeLevel, type ParadeLevel } from '../parade/levels';

/** The card's goal line: no snake is promised where none patrols (World 1, levels 1 to 4). */
export function paradeGoal(level: Pick<ParadeLevel, 'snake'> | 'endless'): string {
  return level !== 'endless' && !level.snake ? 'Lead the chicks home. Swipe to turn.' : 'Lead the chicks home. Watch for the tree snake!';
}

/**
 * The words under "Show me" (spec: Everything around the game). The child's Islander leads, so the
 * parade is theirs; the snake is mentioned only where he patrols (from World 1's fifth level, and in
 * Endless).
 */
export function paradeTeaching(level: Pick<ArcadeLevel, 'id'> | 'endless'): string {
  const walk = 'Your parade keeps walking on its own. Swipe to turn toward a mango, and a new chick joins the line. Turn before you reach the fence or your own parade.';
  return level !== 'endless' && !paradeLevel(level.id)?.snake ? walk : `${walk} The brown tree snake slides along his row, so steer around him.`;
}
/** What Helper does in the 3D parade: it walks slower, gives a moment more to turn before a bump, and five hearts. */
export const PARADE_HELPER = 'The parade walks slower, with a moment more to turn before a bump. Five hearts. Same stars.';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** The result line: chicks gathered and bumps (steps no longer judge stars). */
export const paradeDetail = (collected: number, bumps: number) => `${count(collected, 'chick', 'chicks')} gathered · ${count(bumps, 'bump', 'bumps')}`;

/**
 * The result the app saves: the engine's own stars, score, facts and `helped`, with the result line:
 * chicks and bumps in the arcade worlds, answers and wrong tiles in Clever Chicks (`wrong` not null).
 * The engine's reason for ending stays here; a saved result carries only the shared fields.
 */
export function paradeTerminal(r: ParadeResult, collected: number, bumps: number, wrong: number | null = null): ArcadeResult & { helped: boolean } {
  return { cleared: r.cleared, outcome: r.outcome, stars: r.stars, score: r.score, detail: wrong === null ? paradeDetail(collected, bumps) : learnDetail(collected, wrong), facts: r.facts, helped: r.helped };
}

/** What a screen reader hears over the garden. Constant for the round, so it never re-renders the surface. */
export const surfaceLabel = (endless: boolean, learning = false) =>
  learning
    ? 'Rail Parade, Clever Chicks. Swipe or use an arrow to step, one square at a time.'
    : endless ? 'Rail Parade, Endless. Swipe to turn the parade.' : 'Rail Parade. Swipe to turn the parade and lead the chicks to the nest.';

/** Clever Chicks' card line (spec: Everything around the game): the answers in order, and only a wrong tile costs a star. */
export function learnGoal(word: string | null | undefined): string {
  return word ? `Spell ${word}. Step onto each letter in order. Only wrong tiles cost stars.` : 'Step onto the answers in order. Only wrong tiles cost stars.';
}
/** The words under Clever Chicks' "Show me". */
export const LEARN_TEACHING =
  'The garden waits for every swipe: one swipe, one step. Step onto the answers in order. Bumping the fence or your own parade is fine, and if you get boxed in, the parade makes room.';
/** What Helper does in Clever Chicks: the right answer glows. */
export const LEARN_HELPER = 'The right answer glows gold. Wrong tiles still count, so the stars stay the same.';
