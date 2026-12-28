import type { Mesh, Object3D } from 'three';
import type { IslanderRig } from '../../../kit3d/islander';

/**
 * The child's own Islander behind the nursery's far rim. The shared rig (`kit3d/islander.ts`) is posed
 * entirely from here through its exposed joints; the rig itself is not changed.
 *
 * They stand ankle-deep in the lagoon facing the child, so the face is always in view. Only the head,
 * shoulders and hands rise above the rim: the hands rest just over it, ready to build. Everything below
 * the rim (legs and hips) is hidden, since the frame stands in front of it.
 */

/** The Islander faces the camera (the rig itself faces -z). */
export const FACE_CAMERA_YAW = Math.PI;
/** Where the rim crosses the Islander's body, in rig metres (just under the shoulders, which sit at about 1.24). */
export const RIM_ON_BODY = 1.21;

/**
 * RB1.14's moods (play/celebrate.ts): a cheer on a clear (`size` 1, 2 for 2 or more lines, 3 for a Clean Reef and the
 * win), a wave in the tide, and a hopeful look through the out-of-hearts ending. `t` runs 0..1 through it. `still`
 * (Reduce Motion) holds each as one pose: nothing bounces, waves or shakes.
 */
export type ReefIslanderMood = { readonly kind: 'cheer' | 'wave' | 'hopeful'; readonly t: number; readonly size: 1 | 2 | 3; readonly still: boolean };

export type ReefIslanderPose = {
  /** The landing light's column, screen left (-1) to right (+1): the eyes and lean follow it. */
  readonly look?: number;
  readonly clock: number;
  readonly reducedMotion: boolean;
  readonly mood?: ReefIslanderMood;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The rig's parts the rim hides: legs, hips and the contact shadow (their feet are in the lagoon). */
export function hiddenBelowRim(rig: IslanderRig): Object3D[] {
  const own = rig.hips.children.filter(o => (o as Mesh).isMesh);
  return [rig.thighL, rig.thighR, rig.shadow, ...own];
}

/** Pose the rig's joints for this frame. Root position and scale are the world's job. */
export function poseReefIslander(rig: IslanderRig, input: ReefIslanderPose): void {
  const look = clamp(input.look ?? 0, -1, 1), still = input.reducedMotion;
  const breathe = still ? 0 : Math.sin(input.clock * 2.2) * 0.012;
  const lean = still ? 0 : look;
  rig.root.rotation.set(0, FACE_CAMERA_YAW, 0);
  rig.body.position.set(0, 0, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.hips.rotation.set(0, 0, 0);
  // Rotating +z tips the rig's up toward its -x: screen right once it faces the camera.
  rig.spine.rotation.set(0.04 + breathe, 0.05 * lean, 0.05 * lean);
  // Eyes on the reef: tipped a little down, turned toward the landing light's column (the eyes always follow, even when still).
  rig.head.rotation.set(0.12, 0.3 * look, 0.04 * lean);
  // Arms: upper arms down and a little forward, forearms bent up so both hands rest just above the rim.
  rig.armL.rotation.set(0.45 + breathe, 0, -0.32);
  rig.foreL.rotation.set(2.32, 0, 0.12);
  rig.armR.rotation.set(0.45 + breathe, 0, 0.32);
  rig.foreR.rotation.set(2.32, 0, -0.12);
  for (const leg of [rig.thighL, rig.shinL, rig.thighR, rig.shinR]) leg.rotation.set(0, 0, 0);
  if (input.mood) poseMood(rig, input.mood, input.clock);
}

/**
 * A mood over the rest pose. The hands rise no higher than the head, so the Islander keeps inside the band's room
 * under the score line, measured at rest (LagoonWorld `prepareRig`).
 */
function poseMood(rig: IslanderRig, mood: ReefIslanderMood, clock: number): void {
  const t = clamp(mood.t, 0, 1);
  // How far into the mood: up quickly, held, then back down at its end; a still pose holds it fully.
  const amount = mood.still ? 1 : Math.min(1, t / 0.18, (1 - t) / 0.22);
  if (mood.kind === 'cheer') {
    // Both arms open into a "yay": upper arms out to the side, forearms turned up in the picture's plane (never folded
    // toward the camera, where they would lie along the rim), hands at about head height. Bigger cheers open wider.
    const k = amount * (0.75 + 0.125 * (mood.size - 1));
    rig.armL.rotation.set(0.45 - 0.3 * k, 0, -0.32 - 0.85 * k);
    rig.foreL.rotation.set(2.32 - 2.07 * k, 0, 0.12 - 1.6 * k);
    rig.armR.rotation.set(0.45 - 0.3 * k, 0, 0.32 + 0.85 * k);
    rig.foreR.rotation.set(2.32 - 2.07 * k, 0, -0.12 + 1.6 * k);
    // A small happy bounce (bigger cheers bounce a little more), never under Reduce Motion.
    const bounce = mood.still ? 0 : Math.abs(Math.sin(Math.PI * t * (1 + mood.size))) * 0.025 * mood.size * amount;
    rig.body.position.set(0, bounce, 0);
    rig.head.rotation.x -= 0.12 * k;
  } else if (mood.kind === 'wave') {
    // The right hand rises beside the head and waves the tide in (the forearm swings in the picture's plane); the left
    // stays at the rim.
    rig.armR.rotation.set(0.45 - 0.3 * amount, 0, 0.32 + 0.95 * amount);
    const wave = mood.still ? 0 : Math.sin(clock * 9) * 0.35 * amount;
    rig.foreR.rotation.set(2.32 - 2.07 * amount, 0, -0.12 + 1.55 * amount + wave);
  } else {
    // Hopeful: chin up a little, hands together at the rim, a small soft tilt of the head.
    rig.head.rotation.x -= 0.16 * amount;
    rig.head.rotation.z += 0.08 * amount;
    rig.armL.rotation.z += 0.12 * amount;
    rig.armR.rotation.z -= 0.12 * amount;
  }
}
