/**
 * The seat each match's opening serve goes to (spec-beach-ball: "Serve flow"). A solo match always
 * opens toward the child at Seat 0. Two-player matches take turns: each new two-player board opens
 * toward the other seat from the last one, for the rest of the app's life.
 */
import type { Mode, Seat } from './controls';

let last: Seat = 1;
export function nextOpening(mode: Mode): Seat {
  if (mode === 'solo') return 0;
  last = last === 0 ? 1 : 0;
  return last;
}
/** This is for tests only: the next two-player match opens toward Seat 0 again. */
export const resetOpening = () => {
  last = 1;
};
