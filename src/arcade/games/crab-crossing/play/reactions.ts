/**
 * Reactions: how the Islander shows touch and hits. A finger down crouches them; after a hit they
 * blink while protected, or stay still and visible with Reduce Motion. The car, tram and splash
 * animations are p1.08's and belong in this module.
 */
import type { CrossingState } from '../crossing/engine';

/** Seconds for the crouch to reach full depth, and to let go. */
export const CROUCH_IN = 0.06;
export const CROUCH_OUT = 0.05;
/** Blinks a second while protected after a hit. */
export const BLINK_HZ = 9;

export type IslanderReaction = { crouch: number; visible: boolean };

export function react(out: IslanderReaction, s: CrossingState, held: boolean, dt: number, clock: number, reduced: boolean): IslanderReaction {
  const want = held && !s.hop && s.phase === 'play' ? 1 : 0;
  if (s.hop) out.crouch = 0;
  else if (want > out.crouch) out.crouch = Math.min(1, out.crouch + dt / CROUCH_IN);
  else out.crouch = Math.max(0, out.crouch - dt / CROUCH_OUT);
  const protectedNow = s.lives.invulnerable > 0 || s.phase === 'ending';
  out.visible = !protectedNow || reduced || Math.floor(clock * BLINK_HZ * 2) % 2 === 0;
  return out;
}
