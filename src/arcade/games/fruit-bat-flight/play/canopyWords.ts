/**
 * Number Canopy's own words (spec: "Number Canopy's card and Helper text", Result line, Controls and
 * access): wrong rings and answers, never hits, fruit or hearts. They follow Number Canopy's switch
 * (choose.ts): today's words stay wherever the old math world plays. The card's goals are the level's
 * own (flight/canopy.ts, canopyGoals) and the result line is the rules' (canopyDetail).
 */
import type { MathGate } from '../../scrolling/content';
import type { RingIndex } from '../flight/canopy';

/** What Helper does in Number Canopy, on the card and the Pause sheet. */
export const CANOPY_HELPER = 'A slower drift up to the rings. Take as long as you like. Same stars.';

/** What a screen reader hears over the forest: a tap away from the rings steps to the next one. */
export const CANOPY_SURFACE_LABEL = 'Number Canopy. Double-tap to step to the next ring.';

export const RING_PLACES: Readonly<Record<RingIndex, string>> = { 0: 'Top', 1: 'Middle', 2: 'Bottom' };
const sum = (q: MathGate) => `${q.a} ${q.subtract ? 'minus' : 'plus'} ${q.b}`;

/** The sum and the three numbers with their places. */
export const describeQuestion = (q: MathGate) =>
  `${sum(q)}. ${([0, 1, 2] as const).map((i) => `${RING_PLACES[i]} ring ${q.choices[i]}`).join('. ')}.`;
/** A ring's button. */
export const ringLabel = (ring: RingIndex, n: number) => `${RING_PLACES[ring]} ring, ${n}`;
/** A right ring: the answer, then the next question, if any. */
export const sayRight = (q: MathGate, next: MathGate | null) =>
  `Right! ${sum(q)} is ${q.answer}. ${next ? `Next: ${describeQuestion(next)}` : 'All answers found.'}`;
/** A wrong ring: no hearts, the same question again. */
export const sayWrong = (q: MathGate, picked: number) => `Not ${picked}. Try again. ${describeQuestion(q)}`;
