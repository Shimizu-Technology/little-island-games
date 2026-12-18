import type { IslanderRig } from '../../../kit3d/islander';

/**
 * The child's own Islander at their paddle. The shared rig (`kit3d/islander.ts`) is posed entirely
 * from here through its exposed joints; the rig itself is not changed, and no pose or export is added
 * to it.
 *
 * Hold: a ready crouch facing up the court (the rig faces -z), knees bent, both hands resting on the
 * paddle's back edge with the arms a little apart. Swing: on a hit, both arms sweep toward the side the
 * ball went and the shoulders twist with them, which reads clearly from straight above. Cheer: both arms
 * up with a hop. Clap: arms forward, hands meeting in kind claps.
 */

/** Court units per metre: the 1.55 m rig stands about 62 u tall. */
export const ISLANDER_SCALE = 40;

/** One arm swing lasts this long after a paddle hit (s). */
export const SWING_SECONDS = 0.36;
/** A cheer or clap lasts as long as the match-end celebration (s), easing in and out at its ends. */
export const CELEBRATE_SECONDS = 1.6;
export const CELEBRATE_TURN_IN = 0.2;
export const CELEBRATE_TURN_OUT = 0.24;

export type CelebrateKind = 'cheer' | 'clap';

export type StanceInput = {
  /** Seconds since this paddle last hit the ball, and the side the ball went (+1 toward the rig's own right). */
  readonly swing?: { readonly t: number; readonly dir: -1 | 1 } | null;
  readonly celebrate?: { readonly kind: CelebrateKind; readonly t: number } | null;
  /** Scene clock in seconds, for gentle breathing. */
  readonly clock: number;
  readonly reducedMotion: boolean;
};

const smooth = (u: number) => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** How far into the swing the arms are: 0 at rest, 1 at the end of the sweep, back to 0 when it ends. */
export function swingBlend(t: number): number {
  if (!(t >= 0) || t >= SWING_SECONDS) return 0;
  return Math.sin(Math.PI * (t / SWING_SECONDS));
}

/** How far into a cheer or clap the Islander is: 0 at the hold, 1 fully celebrating. */
export function celebrateBlend(t: number): number {
  if (!(t >= 0) || t >= CELEBRATE_SECONDS) return 0;
  return Math.min(smooth(t / CELEBRATE_TURN_IN), smooth((CELEBRATE_SECONDS - t) / CELEBRATE_TURN_OUT));
}

export type StanceResult = {
  /** The swing and celebration blends used this frame. */
  readonly swing: number;
  readonly celebrate: number;
  /** How high the Islander hops this frame (metres, on the rig's own scale). */
  readonly hop: number;
};

/** Pose the rig's joints for this frame. The root's position and turn are the world's job. */
export function poseBeachIslander(rig: IslanderRig, input: StanceInput): StanceResult {
  const rm = input.reducedMotion;
  const s = input.swing ? swingBlend(input.swing.t) : 0;
  const dir = input.swing?.dir ?? 1;
  const c = input.celebrate ? celebrateBlend(input.celebrate.t) : 0;
  const clap = input.celebrate?.kind === 'clap';
  const ct = input.celebrate?.t ?? 0;
  const breathe = rm ? 0 : Math.sin(input.clock * 2.4) * 0.018;
  const hop = rm || clap || c <= 0 ? 0 : Math.abs(Math.sin(ct * 8)) * 0.16 * c;

  // The body leans toward the paddle in a ready crouch and rises to stand tall in a celebration.
  rig.body.position.set(0, hop, 0);
  rig.body.rotation.set(lerp(-0.2, clap ? -0.08 : 0.02, c), 0, 0);
  rig.hips.rotation.set(0, 0, 0);
  rig.spine.rotation.set(lerp(-0.12, 0.04, c) + breathe, dir * 0.42 * s * (1 - c), 0);
  rig.head.rotation.set(lerp(0.12, clap ? 0.2 : 0.3, c), 0, 0);

  // The hands rest on the paddle's back edge and sweep toward the hit side in a swing.
  const sweep = dir * 0.95 * s;
  let lx = lerp(0.95, 0.95 + 0.35, s), lz = -0.32 + sweep;
  let rx = lx, rz = 0.32 + sweep;
  let fore = 0.32;
  if (c > 0) {
    if (clap) {
      // The arms reach forward at chest height, and the hands meet and part in kind claps.
      const beat = rm ? 0.5 : 0.5 + 0.5 * Math.sin(ct * 14);
      lx = lerp(lx, 1.3, c); rx = lerp(rx, 1.3, c);
      // Each arm turns inward far enough for the hands to meet in front of the chest at the beat.
      lz = lerp(lz, 0.46 - 0.5 * beat, c); rz = lerp(rz, -0.46 + 0.5 * beat, c);
      fore = lerp(fore, 0.5, c);
    } else {
      // Both arms are thrown up high.
      lx = lerp(lx, 0.2, c); rx = lerp(rx, 0.2, c);
      lz = lerp(lz, -2.55, c); rz = lerp(rz, 2.55, c);
      fore = lerp(fore, 0.25, c);
    }
  }
  rig.armL.rotation.set(lx, 0, lz);
  rig.armR.rotation.set(rx, 0, rz);
  rig.foreL.rotation.set(fore, 0, 0);
  rig.foreR.rotation.set(fore, 0, 0);

  // The knees bend in the crouch and straighten to stand for the celebration.
  const bend = 1 - c;
  rig.thighL.rotation.set(0.6 * bend, 0, -0.08);
  rig.shinL.rotation.set(-0.8 * bend, 0, 0);
  rig.thighR.rotation.set(0.6 * bend, 0, 0.08);
  rig.shinR.rotation.set(-0.8 * bend, 0, 0);
  return { swing: s, celebrate: c, hop };
}
