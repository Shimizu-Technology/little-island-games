/**
 * Which way the parade will turn at the square it is stepping into, read from the rules without
 * changing them (#382): the round and the garden use it to sound and draw a turn as soon as it is
 * certain, not when the step that makes it starts.
 */
import type { Direction } from '../../grid/rules';
import { paradeStep, type ParadeInput, type ParadeState } from '../parade/engine';
import { MAX_MS } from '../parade/tuning';

const TICK: ParadeInput = { type: 'tick' };

/**
 * The last answer and what it was worked out from. Running a step to its end can scatter the next
 * chick (a breadth-first search over the garden), and the round and the garden ask several times a
 * frame, every frame of a step, so the answer is kept until something it depends on changes. The
 * engine replaces, never edits, what it changes, so these are compared by identity: within one step
 * only the step's clock, the time, the carry and the hearts' protection move, and none of them can
 * change the answer (the 6-hour cap is kept as whether the rest of the step still fits under it).
 */
type Key = {
  level: ParadeState['level'];
  helper: boolean;
  direction: Direction;
  queue: readonly Direction[];
  body: ParadeState['body'];
  grow: boolean;
  snake: ParadeState['snake'];
  pickup: ParadeState['pickup'];
  collected: number;
  rng: number;
  next: NonNullable<ParadeState['move']>['next'];
  snakeNext: NonNullable<ParadeState['move']>['snake'];
  fits: boolean;
};
let key: Key | null = null;
let answer: Direction | null = null;
/** How many times a step has been run to its end, kept answers aside: for the tests that pin the cache. */
let runs = 0;
export const paradeAheadRuns = () => runs;

const unchanged = (k: Key, s: ParadeState, fits: boolean) =>
  k.body === s.body && k.queue === s.queue && k.next === s.move!.next && k.snakeNext === s.move!.snake && k.snake === s.snake &&
  k.pickup === s.pickup && k.grow === s.grow && k.collected === s.collected && k.rng === s.rng && k.direction === s.direction &&
  k.level === s.level && k.helper === s.helper && k.fits === fits;

/**
 * The first queued turn, when the rules will take it at the next square if nothing else is swiped:
 * the step is run to its end on a copy, so the engine's own decision says whether that way is clear
 * (no fence, hedge, the parade or the snake; a blocked turn opens a grace or gives way to a saving
 * second turn, and is not certain). Null otherwise, in Clever Chicks, and on a straight step. A held
 * step answers as if it ran on, so a paused frame draws what it drew; only a swipe in Pause's count
 * can still change the answer.
 */
export function paradeAhead(s: ParadeState): Direction | null {
  if (s.learn || s.phase !== 'step' || !s.move || s.queue.length === 0) return null;
  // The engine finishes the step only if it ends by the 6-hour cap.
  const fits = s.time + s.move.ms - s.move.elapsed <= MAX_MS;
  if (key && unchanged(key, s, fits)) return answer;
  answer = freshParadeAhead(s);
  key = {
    level: s.level, helper: s.helper, direction: s.direction, queue: s.queue, body: s.body, grow: s.grow, snake: s.snake, pickup: s.pickup,
    collected: s.collected, rng: s.rng, next: s.move.next, snakeNext: s.move.snake, fits,
  };
  return answer;
}

/** `paradeAhead` worked out afresh, with nothing kept: what the kept answer must always equal. */
export function freshParadeAhead(s: ParadeState): Direction | null {
  if (s.learn || s.phase !== 'step' || !s.move || s.queue.length === 0) return null;
  const want = s.queue[0],
    // Whole milliseconds, no carry: exactly the rest of this step.
    next = paradeStep({ ...s, hold: null, carry: 0 }, TICK, (s.move.ms - s.move.elapsed) / 1000);
  runs++;
  return next.phase === 'step' && next.direction === want && next.move !== null && next.move.elapsed === 0 && next.cue === 'turn' ? want : null;
}
