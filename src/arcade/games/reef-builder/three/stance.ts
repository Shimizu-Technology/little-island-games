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

export type ReefIslanderPose = {
  /** The landing light's column, screen left (-1) to right (+1): the eyes and lean follow it. */
  readonly look?: number;
  readonly clock: number;
  readonly reducedMotion: boolean;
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
}
