import type { IslanderRig } from '../../../kit3d/islander';
import { CENTER_COLUMN } from './camera';

/** Shared contract: hop duration is 0.15 s; engine owns linear progress 0..1, view applies ease-out. */
export const HOP_DURATION = 0.15;
export const HOP_ARC_HEIGHT = 0.24;
export const HOP_ARC_HEIGHT_REDUCED = 0.14;

/**
 * Scale the kit3d Islander so the scaled rig is ~1.35 world units tall (~1.23 rows on screen)
 * and ~0.5 column wide under the 46° orthographic camera, matching the genre reference proportions.
 */
export const ISLANDER_SCALE = 0.74;
export const ISLANDER_SCALED_HEIGHT = 1.35;

export type HopDirection = 'forward' | 'back' | 'left' | 'right';

export type HopSampleInput = {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  /** Linear hop progress in [0, 1] from the engine. */
  progress: number;
  direction: HopDirection;
  /** Press-and-hold crouch anticipation in [0, 1] (0 when not crouched). */
  crouch?: number;
  reducedMotion?: boolean;
};

export type HopSample = {
  readonly row: number;
  readonly col: number;
  readonly worldX: number;
  readonly worldY: number;
  readonly worldZ: number;
  /** World Y rotation in radians; the kit3d Islander rig faces -z at yaw 0. */
  readonly yaw: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
  readonly eased: number;
  readonly arc: number;
};

export type MutableHopSample = {
  row: number;
  col: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  yaw: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  eased: number;
  arc: number;
};

export function createHopSampleScratch(): MutableHopSample {
  return {
    row: 0,
    col: CENTER_COLUMN,
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    yaw: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    eased: 0,
    arc: 0,
  };
}

/**
 * Quadratic ease-out for horizontal hop progress:
 * covers 5/9 (~55.6%) of the distance by 0.05 s (t = 1/3) and settles softly at t = 1.
 */
export function hopEaseOut(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return 1 - (1 - t) * (1 - t);
}

/** Vertical hop arc in world units, peaking smoothly at mid-hop. */
export function hopArcHeight(progress: number, reducedMotion = false): number {
  const t = Math.max(0, Math.min(1, progress));
  if (t <= 0 || t >= 1) return 0;
  return Math.sin(Math.PI * t) * (reducedMotion ? HOP_ARC_HEIGHT_REDUCED : HOP_ARC_HEIGHT);
}

/**
 * World Y rotation (radians) so the Islander (whose local forward is -z) faces the hop direction:
 * - forward (-z, +row): 0
 * - back (+z, -row): PI
 * - left (-x, -col): +PI/2
 * - right (+x, +col): -PI/2
 */
export function directionYaw(direction: HopDirection): number {
  switch (direction) {
    case 'forward': return 0;
    case 'back': return Math.PI;
    case 'left': return Math.PI / 2;
    case 'right': return -Math.PI / 2;
  }
}

/**
 * Sample world transform and squash/stretch for the Islander at a point in a hop or crouch.
 * Pass `out` (from `createHopSampleScratch()`) to avoid per-frame allocations.
 */
export function sampleHop(input: HopSampleInput, out?: MutableHopSample): HopSample {
  const t = Math.max(0, Math.min(1, input.progress));
  const eased = hopEaseOut(t);
  const row = input.fromRow + (input.toRow - input.fromRow) * eased;
  const col = input.fromCol + (input.toCol - input.fromCol) * eased;
  const arc = hopArcHeight(t, input.reducedMotion);
  const worldX = col - CENTER_COLUMN;
  const worldY = arc;
  const worldZ = -row;

  const crouch = Math.max(0, Math.min(1, input.crouch ?? 0));
  let sx = 1;
  let sy = 1;
  let sz = 1;
  if (!input.reducedMotion) {
    if (t > 0 && t < 1) {
      // Gentle vertical stretch on lift-off, easing back toward neutral before landing.
      const lift = Math.sin(Math.PI * t) * (1 - t * 0.45);
      sy = 1 + 0.14 * lift;
      sx = 1 - 0.07 * lift;
      sz = 1 - 0.07 * lift;
    } else if (crouch > 0) {
      // Anticipation squash while the finger is down before release.
      sy = 1 - 0.22 * crouch;
      sx = 1 + 0.13 * crouch;
      sz = 1 + 0.13 * crouch;
    }
  }

  const target = out ?? createHopSampleScratch();
  target.row = row;
  target.col = col;
  target.worldX = worldX;
  target.worldY = worldY;
  target.worldZ = worldZ;
  target.yaw = directionYaw(input.direction);
  target.scaleX = sx;
  target.scaleY = sy;
  target.scaleZ = sz;
  target.eased = eased;
  target.arc = arc;
  return target;
}

export type CrossingIslanderPose = {
  sample: HopSample;
  /** Ground elevation under the Islander (e.g. 0 on sand/road, slight deck height on logs/rafts). */
  supportY?: number;
  /** Hop progress in [0, 1] for limb posing. */
  progress: number;
  /** Crouch anticipation in [0, 1]. */
  crouch?: number;
  /** Idle breathing clock in seconds. */
  clock?: number;
  /** Visibility toggle (for post-hit blinking when Reduce Motion is off). */
  visible?: boolean;
};

/** Apply position, facing, squash/stretch, limb pose and ground shadow to a kit3d IslanderRig. */
export function poseCrossingIslander(rig: IslanderRig, pose: CrossingIslanderPose): void {
  const { sample, progress } = pose;
  const supportY = pose.supportY ?? 0;
  const crouch = Math.max(0, Math.min(1, pose.crouch ?? 0));
  const t = Math.max(0, Math.min(1, progress));
  const air = t > 0 && t < 1 ? Math.sin(Math.PI * t) : 0;
  const breathe = Math.sin((pose.clock ?? 0) * 3.2) * 0.015;

  rig.root.visible = pose.visible ?? true;
  rig.root.position.set(sample.worldX, supportY + sample.worldY, sample.worldZ);
  rig.root.rotation.set(0, sample.yaw, 0);
  rig.root.scale.set(
    ISLANDER_SCALE * sample.scaleX,
    ISLANDER_SCALE * sample.scaleY,
    ISLANDER_SCALE * sample.scaleZ,
  );

  // Limb articulation: lively tuck in mid-air, ready crouch on touch-down, relaxed stance idle.
  // Note: rig faces -z, so -x tilts the torso forward and +x tilts the head back/up toward the camera.
  const hipsDrop = crouch * 0.14 - air * 0.04;
  rig.body.position.set(0, 0, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.hips.position.y = 0.78 - hipsDrop + (air === 0 && crouch === 0 ? breathe : 0);
  rig.hips.rotation.set(0, 0, 0);
  rig.spine.rotation.set(-0.04 - crouch * 0.22 - air * 0.14, 0, 0);
  // Counter-pitch the head gently up so both eyes read cleanly from the 46° downward camera.
  rig.head.rotation.set(0.08 + crouch * 0.24 + air * 0.16, 0, 0);

  const legBend = crouch * 0.65 + air * 0.7;
  rig.thighL.rotation.set(-legBend, 0, 0);
  rig.thighR.rotation.set(-legBend * 0.85, 0, 0);
  rig.shinL.rotation.set(legBend * 1.35, 0, 0);
  rig.shinR.rotation.set(legBend * 1.15, 0, 0);

  const armLift = air * 1.15 - crouch * 0.35;
  const armOut = 0.14 + air * 0.36 + crouch * 0.12;
  rig.armL.rotation.set(-armLift, 0, -armOut);
  rig.armR.rotation.set(-armLift, 0, armOut);
  rig.foreL.rotation.set(-0.35 - crouch * 0.45 - air * 0.25, 0, 0);
  rig.foreR.rotation.set(-0.35 - crouch * 0.45 - air * 0.25, 0, 0);

  // Contact shadow remains anchored on the ground support and shrinks slightly at hop peak.
  const liftLocal = sample.worldY / (ISLANDER_SCALE * Math.max(0.4, sample.scaleY));
  rig.shadow.position.y = 0.02 - liftLocal;
  rig.shadow.scale.setScalar(Math.max(0.55, 1 - sample.arc * 1.1));
}
