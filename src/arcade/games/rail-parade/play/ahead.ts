/**
 * Which way the parade will turn at the square it is stepping into, read from the rules without
 * changing them (#382): the round and the garden use it to sound and draw a turn as soon as it is
 * certain, not when the step that makes it starts.
 */
import type { Direction } from '../../grid/rules';
import { paradeStep, type ParadeInput, type ParadeState } from '../parade/engine';

const TICK: ParadeInput = { type: 'tick' };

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
  const want = s.queue[0],
    // Whole milliseconds, no carry: exactly the rest of this step.
    next = paradeStep({ ...s, hold: null, carry: 0 }, TICK, (s.move.ms - s.move.elapsed) / 1000);
  return next.phase === 'step' && next.direction === want && next.move !== null && next.move.elapsed === 0 && next.cue === 'turn' ? want : null;
}
