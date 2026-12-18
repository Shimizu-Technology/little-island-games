/**
 * How the child's Islander stands and walks at the front of the parade, on the kit's jointed rig.
 * Shared by the scene and its tests, so the face the tests see is the face the child sees.
 */
import type { IslanderRig } from '../../../kit3d/islander';
import { FOOTPRINT } from './pieces';

/** The Islander rig's width, arms at its sides as it stands in the parade, for the default look, in rig units. */
export const RIG_WIDTH = 0.652;
/** Scale that gives the Islander a 0.82-square footprint. */
export const ISLANDER_SCALE = FOOTPRINT.islander / RIG_WIDTH;
/** Chin lifted when facing the camera, so the face reads under any hat or fringe at 65°. */
export const FACE_CAMERA_TILT = 0.3;
/** Facing the camera (toward +z): what the Islander turns to after standing still a moment. */
export const FACING_CHILD = Math.PI;

export type IslanderPose = {
  x: number;
  z: number;
  /** Turn about y; 0 faces -z (up the garden), π faces the camera. */
  yaw: number;
  moving: boolean;
  /** Squares walked so far: one stride per square. */
  travelled: number;
  reduceMotion: boolean;
};

export function poseParadeIslander(rig: IslanderRig, p: IslanderPose): void {
  const phase = p.travelled * Math.PI;
  const swing = p.moving ? Math.sin(phase) : 0;
  const bob = p.moving && !p.reduceMotion ? Math.abs(Math.cos(phase)) * 0.04 : 0;
  rig.root.position.set(p.x, bob, p.z);
  rig.root.rotation.set(0, p.yaw, 0);
  rig.root.scale.setScalar(ISLANDER_SCALE);
  rig.thighL.rotation.x = swing * 0.55;
  rig.thighR.rotation.x = -swing * 0.55;
  rig.shinL.rotation.x = -Math.max(0, -swing) * 0.6;
  rig.shinR.rotation.x = -Math.max(0, swing) * 0.6;
  rig.armL.rotation.x = -swing * 0.5;
  rig.armR.rotation.x = swing * 0.5;
  rig.armL.rotation.z = -0.03;
  rig.armR.rotation.z = 0.03;
  rig.foreL.rotation.x = -0.25;
  rig.foreR.rotation.x = -0.25;
  // Facing the child, the chin lifts so the face reads at 65°.
  rig.head.rotation.x = FACE_CAMERA_TILT * Math.max(0, Math.cos(p.yaw - FACING_CHILD));
}
