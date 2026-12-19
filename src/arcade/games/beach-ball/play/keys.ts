/**
 * Keys on the web (spec-beach-ball: "Keyboard (web)"). ArrowLeft and ArrowRight slide Seat 0's paddle,
 * and A and D slide Seat 1's in a two-player match: a held key slides smoothly and a quick tap nudges.
 * Space and Enter are "Tap to continue" after a pause. A key in a text field is the field's own, and
 * Space or Enter on a focused button is the button's.
 */
import type { Mode, Seat } from './controls';

/** A key code with the seat it slides and which way. */
type Slide = readonly [Seat, -1 | 1];
const SLIDES: Readonly<Record<string, Slide>> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], KeyA: [1, -1], KeyD: [1, 1] };
const RESUMES = new Set(['Space', 'Enter', 'NumpadEnter']);
/** A held key slides its paddle this fast, in court units a second. */
export const KEY_SPEED = 360;
/** A key press nudges its paddle at least this far, in court units. */
export const KEY_NUDGE = 18;
export const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
export const BUTTONS = 'button, a[href], [role="button"]:not([data-beach-surface]), [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;
export type BeachKey = { kind: 'slide'; seat: Seat; dir: -1 | 1 } | { kind: 'resume' };

/** What a key asks of the match with `target` focused, or null when the key is not the game's. */
export function beachKey(code: string, target: Focus, mode: Mode): BeachKey | null {
  const slide = SLIDES[code],
    resume = RESUMES.has(code);
  if (!slide && !resume) return null;
  if (slide && slide[0] === 1 && mode === 'solo') return null;
  if (typeof target?.closest === 'function') {
    if (target.closest(TEXT_FIELDS)) return null;
    if (resume && target.closest(BUTTONS)) return null;
  }
  return slide ? { kind: 'slide', seat: slide[0], dir: slide[1] } : { kind: 'resume' };
}

/** The slide key `code` lets go of, wherever focus is now: a key held for play is let go even from a field. */
export function beachKeyUp(code: string): BeachKey | null {
  const slide = SLIDES[code];
  return slide ? { kind: 'slide', seat: slide[0], dir: slide[1] } : null;
}
