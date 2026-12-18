import { APEX_SCALE, SUN_SHIFT_U } from '../play/framing';
import { CONTACT_Y } from './view';

/**
 * How the beach ball's height reads under a straight-down orthographic camera (spec-beach-ball.md,
 * "How the beach ball's height arc reads"). Height does not show by itself without perspective, so
 * three cues move together with the ball's altitude:
 *
 * 1. The ground contact shadow stays locked on the ball's exact logical (x, y) and shrinks from 1.00x
 *    to 0.82x (and softens) at the top of the arc.
 * 2. The drawn ball shifts along the sun vector by alt / 18 x 6 u, back to 0 u at paddle contact.
 * 3. The drawn ball grows from 1.00x at contact to 1.16x at the top of the arc. The collision radius
 *    stays 14 u.
 *
 * Under Reduce Motion every cue is flat: 1.00x, 0 u and a steady shadow, so the ball sits still right
 * over its shadow. This module is the only place that flattening happens.
 */

/** The bounce arc peaks at 18 u. */
export const MAX_ALT = 18;
/** The shadow shrinks to 0.82x at the top of the arc. */
export const SHADOW_APEX_SCALE = 0.82;
/** The contact shadow's strength on the sand at contact, and the share it keeps at the top of the arc. */
export const SHADOW_OPACITY = 0.42;
export const SHADOW_APEX_SOFTEN = 0.6;
export { APEX_SCALE, SUN_SHIFT_U };

/**
 * The direction the drawn ball shifts toward on screen as it rises: toward the sun, up and to the left
 * (court units, y down). It is a unit vector.
 */
export const SUN_DIR: readonly [number, number] = [-0.6, -0.8];

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);

/**
 * The ball's altitude for a court y: 0 u on both contact lines (y = 89 u and y = 511 u), rising on a
 * smooth arc to 18 u at midcourt. Past a contact line it stays on the sand.
 */
export function bounceAltitude(y: number): number {
  if (!Number.isFinite(y)) return 0;
  const t = (y - CONTACT_Y[1]) / (CONTACT_Y[0] - CONTACT_Y[1]);
  if (t <= 0 || t >= 1) return 0;
  return MAX_ALT * 4 * t * (1 - t);
}

export type BallCues = {
  /** The altitude the cues were read at, clamped to 0..18 u. */
  readonly altitude: number;
  /** How far along the arc the ball is: 0 at contact, 1 at the top. */
  readonly lift: number;
  readonly shadowScale: number;
  readonly shadowOpacity: number;
  /** The drawn ball's shift from its logical centre (court units). */
  readonly offsetX: number;
  readonly offsetY: number;
  /** The drawn ball's size against its 14 u collision radius. */
  readonly scale: number;
};

/** The three height cues for one ball, flattened under Reduce Motion. */
export function ballCues(altitude: number, reducedMotion: boolean): BallCues {
  const alt = Number.isFinite(altitude) ? Math.min(MAX_ALT, Math.max(0, altitude)) : 0;
  if (reducedMotion) return { altitude: alt, lift: 0, shadowScale: 1, shadowOpacity: SHADOW_OPACITY, offsetX: 0, offsetY: 0, scale: 1 };
  const lift = clamp01(alt / MAX_ALT);
  const shift = lift * SUN_SHIFT_U;
  return {
    altitude: alt,
    lift,
    shadowScale: 1 - (1 - SHADOW_APEX_SCALE) * lift,
    shadowOpacity: SHADOW_OPACITY * (1 - (1 - SHADOW_APEX_SOFTEN) * lift),
    // Adding zero turns a negative zero at contact into a plain zero.
    offsetX: SUN_DIR[0] * shift + 0,
    offsetY: SUN_DIR[1] * shift + 0,
    scale: 1 + (APEX_SCALE - 1) * lift,
  };
}
