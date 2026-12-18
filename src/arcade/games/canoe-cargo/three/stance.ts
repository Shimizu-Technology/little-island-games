import { Group, Mesh, type BufferGeometry, type Material } from 'three';
import type { IslanderRig } from '../../../kit3d/islander';
import { inflate } from '../../../kit3d/paint';
import { paddleGeometry } from './pieces';

/**
 * The child's own Islander on the harbor dock. The shared rig (`kit3d/islander.ts`) is posed entirely
 * from here through its exposed joints; the rig itself is not changed, and the paddle is a prop this
 * game attaches to the right hand.
 *
 * Poses (all subtle, all blendable 0..1):
 * - steer: lean and look toward the side a bundle slides to (-1 left, +1 right on screen), hands guiding it;
 * - lift: both hands raised in front, knees bent, as a bundle is loaded and dropped;
 * - paddle wave: the right hand lifts a wooden paddle overhead and waves it when rows sail away.
 * CC1.06 drives steer and lift from slides and drops; CC1.09 drives the paddle wave on clears and victory.
 */

/** The Islander faces the camera (the rig itself faces -z). */
export const FACE_CAMERA_YAW = Math.PI;

export type HarborIslanderPose = {
  /** -1 (screen left) .. +1 (screen right). */
  readonly steer?: number;
  /** 0 .. 1. */
  readonly lift?: number;
  /** 0 .. 1: how far into the paddle wave. */
  readonly wave?: number;
};

export type PoseInput = HarborIslanderPose & { readonly clock: number; readonly reducedMotion: boolean };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type Paddle = { group: Group; dispose(): void };

/** The Islander's wooden paddle, outlined, gripped in the right hand. Hidden until a paddle wave. */
export function attachPaddle(rig: IslanderRig, materials: { lit: Material; ink: Material }): Paddle {
  const geo: BufferGeometry = paddleGeometry(), ink = inflate(geo, 0.012);
  const group = new Group();
  // The hand sits 0.28 down the forearm.
  group.position.set(0, -0.28, 0);
  group.add(new Mesh(geo, materials.lit), new Mesh(ink, materials.ink));
  group.visible = false;
  rig.foreR.add(group);
  return { group, dispose() { geo.dispose(); ink.dispose(); group.removeFromParent(); } };
}

/**
 * Pose the rig's joints for this frame (rotations, plus a small crouch). Root position and scale are
 * the world's job. Screen right is the rig's -x once it faces the camera.
 */
export function poseHarborIslander(rig: IslanderRig, input: PoseInput, paddle?: Paddle): void {
  const steer = clamp(input.steer ?? 0, -1, 1), lift = clamp(input.lift ?? 0, 0, 1), wave = clamp(input.wave ?? 0, 0, 1);
  const still = input.reducedMotion;
  const breathe = still ? 0 : Math.sin(input.clock * 2.2) * 0.015;
  const swing = still ? 0 : Math.sin(input.clock * 9) * 0.22;

  rig.root.rotation.set(0, FACE_CAMERA_YAW, 0);
  // A slight crouch to lift.
  rig.body.position.set(0, -0.05 * lift, 0);
  // Rotating +z tips the rig's up toward its -x: screen right.
  rig.body.rotation.set(0.06 * lift, 0, 0.1 * steer);
  rig.hips.rotation.set(0, 0.08 * steer, 0);
  rig.spine.rotation.set(0.1 * lift + breathe, 0.06 * steer, 0.04 * steer);
  rig.head.rotation.set(lerp(0.08, -0.1, wave) + 0.06 * lift, 0.28 * steer, 0.05 * steer);

  // Arms: relaxed by the sides; guiding forward to steer; raised in front to lift.
  const guide = Math.abs(steer);
  const forward = Math.max(0.55 * guide, 1.25 * lift);
  rig.armL.rotation.set(forward + breathe, 0, lerp(-0.14, -0.14 + 0.28 * steer, guide * (1 - lift)));
  rig.foreL.rotation.set(0.35 * guide + 0.65 * lift, 0, 0);
  // The right arm swaps to the paddle wave: overhead, swinging side to side.
  const rightZ = lerp(0.14 + 0.28 * Math.min(0, steer) * (1 - lift), 2.85 + swing, wave);
  rig.armR.rotation.set(lerp(forward + breathe, 0.15, wave), 0, rightZ);
  rig.foreR.rotation.set(lerp(0.35 * guide + 0.65 * lift, 0.3, wave), 0, 0);

  // Legs: a gentle knee bend to lift, weight shifted toward the steer.
  const bend = 0.32 * lift;
  rig.thighL.rotation.set(bend, 0, -0.05 + 0.04 * steer);
  rig.shinL.rotation.set(-bend * 1.6, 0, 0);
  rig.thighR.rotation.set(bend, 0, 0.05 + 0.04 * steer);
  rig.shinR.rotation.set(-bend * 1.6, 0, 0);

  if (paddle) paddle.group.visible = wave > 0.02;
}
