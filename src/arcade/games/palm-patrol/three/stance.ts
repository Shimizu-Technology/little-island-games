import type { IslanderRig } from '../../../kit3d/islander';

/**
 * The child's own Islander at Coco's push bar. The shared rig (`kit3d/islander.ts`) is posed entirely
 * from here through its exposed joints; the rig itself is not changed.
 *
 * Stance: a 3/4 turn toward the canopy (the rig faces -z), one foot forward, both hands on the bar.
 * Cheer: on a wave clear, a power-up, an Endless best or victory, the Islander turns back toward the
 * camera, lifts their chin so the smile reads from 70° above, throws both arms up, then turns back.
 */

/** Logical units per metre: the 1.55 m rig stands about 56 u tall. */
export const ISLANDER_SCALE = 36;
/** 3/4 stance: turned this far from facing straight up the beach (radians). */
export const STANCE_YAW = 0.52;

export type CheerReason = 'wave-clear' | 'power-up' | 'endless-best' | 'victory';
export const CHEER_REASONS: readonly CheerReason[] = ['wave-clear', 'power-up', 'endless-best', 'victory'];
/** How long each cheer lasts (s). */
export const CHEER_SECONDS: Record<CheerReason, number> = { 'wave-clear': 1.2, 'power-up': 1.0, 'endless-best': 1.6, victory: 2.0 };
/** Seconds to turn round, and to turn back. */
export const CHEER_TURN_IN = 0.22;
export const CHEER_TURN_OUT = 0.28;
/** Facing at the cheer's peak: back toward the camera, a little to one side. */
export const CHEER_YAW = Math.PI - 0.22;
/** Chin lift at the peak, so the face meets the 70° camera. */
export const CHEER_CHIN = 0.62;

const smooth = (u: number) => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };

/** How far into the cheer pose the Islander is: 0 at stance, 1 fully turned round and cheering. */
export function cheerBlend(reason: CheerReason, t: number): number {
  const d = CHEER_SECONDS[reason];
  if (!(t >= 0) || t >= d) return 0;
  return Math.min(smooth(t / CHEER_TURN_IN), smooth((d - t) / CHEER_TURN_OUT));
}

export type StanceInput = {
  readonly cheer?: { readonly reason: CheerReason; readonly t: number } | null;
  /** Scene clock, for the gentle breathing and the cheer bounce. */
  readonly clock: number;
  readonly reducedMotion: boolean;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Pose the rig's joints for this frame. Root position is the world's job; this sets rotations only. */
export function poseGroveIslander(rig: IslanderRig, input: StanceInput): number {
  const c = input.cheer ? cheerBlend(input.cheer.reason, input.cheer.t) : 0;
  const still = input.reducedMotion;
  const breathe = still ? 0 : Math.sin(input.clock * 2.4) * 0.018;
  const bounce = still || c <= 0 ? 0 : Math.abs(Math.sin((input.cheer?.t ?? 0) * 9)) * 0.07 * c;

  rig.root.rotation.set(0, lerp(STANCE_YAW, CHEER_YAW, c), 0);
  rig.body.position.set(0, bounce, 0);
  // Lean into the bar (negative x tips the rig toward -z, the way it faces); a small arch back to cheer.
  rig.body.rotation.set(lerp(-0.14, 0.05, c), 0, 0);
  rig.hips.rotation.set(0, lerp(-0.12, 0, c), 0);
  rig.spine.rotation.set(lerp(-0.08, 0.06, c) + breathe, lerp(-0.18, 0, c), 0);
  rig.head.rotation.set(lerp(0.12, CHEER_CHIN, c), lerp(0.22, 0, c), lerp(0, 0.1, c));
  // Hands forward on the push bar, or both arms up in a cheer.
  rig.armL.rotation.set(lerp(1.02, 0.2, c), 0, lerp(-0.16, -2.55, c));
  rig.armR.rotation.set(lerp(1.02, 0.2, c), 0, lerp(0.16, 2.55, c));
  rig.foreL.rotation.set(lerp(0.32, 0.25, c), 0, 0);
  rig.foreR.rotation.set(lerp(0.32, 0.25, c), 0, 0);
  // Braced stance, left foot forward; both feet together for the cheer.
  rig.thighL.rotation.set(lerp(0.32, 0.04, c), 0, lerp(-0.06, -0.04, c));
  rig.shinL.rotation.set(lerp(-0.18, 0, c), 0, 0);
  rig.thighR.rotation.set(lerp(-0.22, 0.04, c), 0, lerp(0.06, 0.04, c));
  rig.shinR.rotation.set(lerp(0.12, 0, c), 0, 0);
  return c;
}
