/**
 * What a screen reader hears during a parade (spec: VoiceOver, arcade worlds): how to start, each
 * turn, the chick count, a warning as the Islander heads for the snake's row, bumps with the hearts
 * left, and the result. Pure: the round's controller hands it the state before and after each drawn
 * frame and speaks what it returns, only while a screen reader is on.
 */
import type { Direction } from '../../grid/rules';
import type { ParadeResult, ParadeState } from '../parade/engine';

export const START_WORDS = 'Swipe or use an arrow to start.';
export const SNAKE_WORDS = 'Careful! The snake row is next.';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const STEP: Record<Direction, number> = { up: -1, down: 1, left: 0, right: 0 };

export const turnWords = (d: Direction) => `Turning ${d}.`;
export const chickWords = (collected: number, target: number | null) =>
  target === null ? `${plural(collected, 'chick', 'chicks')}.` : `${collected} of ${target} chicks.`;
export const heartWords = (hearts: number) => (hearts > 0 ? `${plural(hearts, 'heart', 'hearts')} left.` : 'No hearts left.');
export const bumpWords = (hearts: number) => `Bump! ${heartWords(hearts)}`;
export const SOFT_WORDS = 'Soft bump. No heart lost.';

/** The result, said once as the round ends. */
export function resultWords(r: Pick<ParadeResult, 'end' | 'stars'>, collected: number, endless: boolean): string {
  const chicks = plural(collected, 'chick', 'chicks');
  if (r.end === 'nest') return `You reached the nest with ${chicks}. ${plural(r.stars, 'star', 'stars')}.`;
  if (r.end === 'finish') return `Parade finished with ${chicks}.`;
  return endless ? `Out of hearts. ${chicks} gathered.` : `Out of hearts. ${chicks} gathered. Try again!`;
}

/** True when the Islander waits for a swipe to start (the round's start, or after a regroup). */
const waiting = (s: ParadeState) => s.phase === 'wait' && !s.hold;

/**
 * True when a real step into the snake's row is under way from the row before it: the Islander has
 * just reached a square there and steps on toward the snake, or has just started or saved (out of a
 * grace pause) straight toward it. Never on a bump, a cleared nest, a regroup or while held.
 */
function nearSnake(before: ParadeState, after: ParadeState): boolean {
  if (after.phase !== 'step' || after.hold) return false;
  const row = after.snake?.cells[0]?.row;
  if (row === undefined) return false;
  const was = before.body[0], head = after.body[0];
  const moved = was.col !== head.col || was.row !== head.row;
  const started = after.event !== before.event && (after.cue === 'go' || after.cue === 'save');
  if (!moved && !started) return false;
  return head.row !== row && head.row + STEP[after.direction] === row;
}

export class ParadeAnnouncer {
  /** The event the start words were last said for, so each wait is announced once. */
  private startedAt = -1;
  constructor(private readonly target: number | null) {}

  /** The words for what changed from `before` to `after`; empty when there is nothing to say. */
  next(before: ParadeState, after: ParadeState): string {
    const words: string[] = [];
    if (after.event !== before.event && (after.cue === 'go' || after.cue === 'turn' || after.cue === 'save')) words.push(turnWords(after.direction));
    // The nest's chick is in the result.
    if (after.collected > before.collected && after.end !== 'nest') words.push(chickWords(after.collected, this.target));
    if (nearSnake(before, after)) words.push(SNAKE_WORDS);
    if (after.lives.hit > before.lives.hit) words.push(bumpWords(after.lives.hearts));
    else if (after.event !== before.event && after.cue === 'soft') words.push(SOFT_WORDS);
    words.push(this.start(after));
    return words.filter(Boolean).join(' ');
  }

  /** The start words, once for each wait: the round's opening, a regroup, or a screen reader turned on mid-wait. */
  start(s: ParadeState): string {
    if (!waiting(s) || this.startedAt === s.event) return '';
    this.startedAt = s.event;
    return START_WORDS;
  }
}
