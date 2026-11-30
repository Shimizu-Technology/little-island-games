import type { SceneEntity } from '../scene/types';
import type { DragSlot } from './useInteraction';
import { carryLift, carriedPropGrowth } from './carry';
import { settleProgress } from './settle';
import { poseHandoff, transformAboutPivot, type Point, type SupportPlane } from './poseHandoff';
import { dangle, giggleTilt, pickupFace, squashCurve, squashDepth, squashes, squashScale, SQUASH_MS } from './delight';

/**
 * Which expression carry frame shows (0 plain, 1 glance, 2 smile).
 * Continuous limb sway and vertical stretch now animate smoothly on the UI thread via
 * `carryArticulation` instead of stepping through quantized flipbook frames.
 */
export function carryDisplay(slot: DragSlot, now: number, _reduced: boolean): { sample: number; face: 0 | 1 | 2 } {
  'worklet';
  if (!slot.id || !slot.ready || slot.phase !== 'dragging') return { sample: 0, face: 0 };
  const face = pickupFace(now - slot.liftedAt);
  return { sample: 0, face };
}

/** Continuous momentum-coupled carry articulation driven by the damped carry spring. */
export function carryArticulation(slot: DragSlot, now: number, reduced: boolean): {
  skewDeg: number;
  counterTiltDeg: number;
  scaleX: number;
  scaleY: number;
} {
  'worklet';
  if (reduced || !slot.id || !slot.ready) return { skewDeg: 0, counterTiltDeg: 0, scaleX: 1, scaleY: 1 };
  const settling = slot.phase === 'settling' && slot.settleAt > 0 || slot.phase === 'pending' && slot.pausedElapsed > 0;
  const elapsed = settling ? (slot.phase === 'pending' ? slot.pausedElapsed : now - slot.settleAt) : 0;
  const damp = settling ? Math.max(0, 1 - settleProgress(elapsed - (slot.travelDelay ?? 0), reduced, slot.duration, slot.releaseProgressVel ?? 0)) : 1;
  const lag = (slot.lag ?? 0) * damp;
  const stretch = (slot.stretchY ?? 0) * damp;
  const skewDeg = Math.max(-7.5, Math.min(7.5, lag * 0.72));
  const counterTiltDeg = Math.max(-4, Math.min(4, lag * -0.32));
  return {
    skewDeg,
    counterTiltDeg,
    scaleX: 1 - stretch * 0.5,
    scaleY: 1 + stretch,
  };
}

/** Shared pivot Y for CarriedCharacter's continuous articulation transform. */
export function carryRigPivotY(frameTop: number): number {
  'worklet';
  return frameTop * 0.25;
}

/**
 * Exact RN transform stack of CarriedCharacter's carry-continuous-rig:
 * `rotate(counterTiltDeg) * skewX(skewDeg) * scaleX * scaleY` about `(0, pivotY)`.
 */
export function transformCarryPoint(
  point: Point,
  pivotY: number,
  articulation: { skewDeg: number; counterTiltDeg: number; scaleX: number; scaleY: number }
): Point {
  'worklet';
  const sx = point.x * articulation.scaleX;
  const sy = (point.y - pivotY) * articulation.scaleY;
  const skew = Math.tan((articulation.skewDeg * Math.PI) / 180);
  const kx = sx + skew * sy;
  const ky = sy;
  const rad = (articulation.counterTiltDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: kx * cos - ky * sin,
    y: kx * sin + ky * cos + pivotY,
  };
}

export type CarriedPoseSpec = {
  head: Point;
  hand: Point;
  bottom: number;
  angle: number;
  lean: number;
};

export type TargetSettleAffine = {
  outerRotateDeg: number;
  skewDeg: number;
  scaleX: number;
  scaleY: number;
  innerRotateDeg: number;
};

/**
 * Composes `poseHandoff`'s rotation with `carryArticulation`'s decaying affine transform
 * so the target pose inherits the exact visible carry orientation, skew, and stretch at
 * the opaque swap (0° jump even when `supportEntry === 0` with nonzero `lag`/`stretchY`),
 * and relaxes to identity (`outerRotateDeg = 0`, `skew = 0`, `scale = 1`, `inner = 0`) at arrival.
 *
 * Matrix order (right-to-left on target art authored at `R(angle)`):
 *   `R(outerRotateDeg) · SkewX(skewDeg) · Scale(scaleX, scaleY) · R(innerRotateDeg)`
 */
export function targetSettleAffine(
  sample: { rotation: number; carryRotation: number },
  angle: number,
  articulation: { skewDeg: number; counterTiltDeg: number; scaleX: number; scaleY: number },
  reduced: boolean
): TargetSettleAffine {
  'worklet';
  if (reduced) {
    return { outerRotateDeg: 0, skewDeg: 0, scaleX: 1, scaleY: 1, innerRotateDeg: 0 };
  }
  const hasCarry =
    articulation.skewDeg !== 0 ||
    articulation.counterTiltDeg !== 0 ||
    articulation.scaleX !== 1 ||
    articulation.scaleY !== 1;
  if (!hasCarry) {
    const rot = sample.rotation === 0 ? 0 : sample.rotation;
    return { outerRotateDeg: rot, skewDeg: 0, scaleX: 1, scaleY: 1, innerRotateDeg: 0 };
  }
  const outer = sample.carryRotation + articulation.counterTiltDeg;
  const inner = angle === 0 ? 0 : -angle;
  return {
    outerRotateDeg: outer === 0 ? 0 : outer,
    skewDeg: articulation.skewDeg === 0 ? 0 : articulation.skewDeg,
    scaleX: articulation.scaleX,
    scaleY: articulation.scaleY,
    innerRotateDeg: inner,
  };
}

/**
 * Applies `TargetPose`'s exact RN transform stack:
 * `translate(tx, ty) · R(outerRotateDeg) · SkewX(skewDeg) · Scale(scaleX, scaleY) · R(innerRotateDeg)`
 * about `pivot`.
 */
export function transformTargetPoint(
  point: Point,
  pivot: Point,
  tx: number,
  ty: number,
  affine: TargetSettleAffine
): Point {
  'worklet';
  let dx = point.x - pivot.x;
  let dy = point.y - pivot.y;
  if (affine.innerRotateDeg !== 0) {
    const r1 = (affine.innerRotateDeg * Math.PI) / 180;
    const c1 = Math.cos(r1);
    const s1 = Math.sin(r1);
    const nx = dx * c1 - dy * s1;
    const ny = dx * s1 + dy * c1;
    dx = nx;
    dy = ny;
  }
  dx *= affine.scaleX;
  dy *= affine.scaleY;
  if (affine.skewDeg !== 0) {
    dx += Math.tan((affine.skewDeg * Math.PI) / 180) * dy;
  }
  if (affine.outerRotateDeg !== 0) {
    const r2 = (affine.outerRotateDeg * Math.PI) / 180;
    const c2 = Math.cos(r2);
    const s2 = Math.sin(r2);
    const nx = dx * c2 - dy * s2;
    const ny = dx * s2 + dy * c2;
    dx = nx;
    dy = ny;
  }
  return {
    x: pivot.x + dx + tx,
    y: pivot.y + dy + ty,
  };
}

/**
 * Computes the exact room-space hand attachment `(x, y)` and rotation (degrees) for a prop
 * held by a carried or settling character, sharing CarriedCharacter's continuous rig
 * transform and SettleArt's head-pivoted pose handoff for zero hand-to-prop drift.
 */
export function carriedPropPose(
  slot: DragSlot,
  now: number,
  reduced: boolean,
  carryHand: Point,
  carryHead: Point,
  carryPivotY: number,
  start: Point,
  pose: CarriedPoseSpec,
  landed: boolean,
  support?: SupportPlane
): { x: number; y: number; rotateDeg: number; target: boolean } {
  'worklet';
  const active = (slot.phase === 'settling' && slot.settleAt > 0) || (slot.phase === 'pending' && slot.pausedElapsed > 0);
  const elapsed = slot.phase === 'pending' ? slot.pausedElapsed : now - slot.settleAt;
  const p = active ? settleProgress(elapsed - (slot.travelDelay ?? 0), reduced, slot.duration, slot.releaseProgressVel ?? 0) : 0;
  const sample = poseHandoff(
    p,
    { x: slot.releaseX, y: slot.releaseY },
    { x: slot.targetX, y: slot.targetY },
    { x: carryHead.x + start.x, y: carryHead.y + start.y },
    pose.head,
    pose.bottom,
    pose.angle,
    support,
    pose.lean
  );
  const articulation = carryArticulation(slot, now, reduced);
  if (active && landed && sample.targetOpacity > 0) {
    const affine = targetSettleAffine(sample, pose.angle, articulation, reduced);
    const hand = transformTargetPoint(pose.hand, pose.head, sample.x, sample.y, affine);
    const rawRot = reduced ? 0 : affine.outerRotateDeg + affine.innerRotateDeg;
    return { x: hand.x, y: hand.y, rotateDeg: rawRot === 0 ? 0 : rawRot, target: true };
  }
  const articulatedHand = transformCarryPoint(carryHand, carryPivotY, articulation);
  const carryRot = active && !reduced && sample.carryOpacity > 0 ? sample.carryRotation : 0;
  const tx = start.x + (pose.head.x - carryHead.x - start.x) * p;
  const ty = start.y + (pose.head.y - carryHead.y - start.y) * p;
  const hand = transformAboutPivot(articulatedHand, carryHead, carryRot, tx, ty);
  const rawRot = reduced ? 0 : carryRot + articulation.counterTiltDeg;
  return { x: hand.x, y: hand.y, rotateDeg: rawRot === 0 ? 0 : rawRot, target: false };
}

/** HD-01: a carried friend's giggle and dangle, as degrees about the grip. Zero for props. */
export function carrySway(slot: DragSlot, root: SceneEntity, now: number, reduced: boolean) {
  'worklet';
  if (reduced || !root.character || !slot.ready || slot.phase !== 'dragging') return 0;
  const springDriven = !!slot.springActive;
  return giggleTilt(now - slot.liftedAt) + (springDriven ? 0 : dangle(now - Math.max(slot.lastMoveAt, slot.liftedAt)).tilt);
}

/** Resting and overlay art use exactly the same transform during their one-frame handoff. */
export function pickupTransform(slot: DragSlot, root: SceneEntity, scale: number, now: number, reduced: boolean) {
  'worklet';
  const settling = slot.phase === 'settling' && slot.settleAt > 0 || slot.phase === 'pending' && slot.pausedElapsed > 0;
  const elapsed = settling ? slot.phase === 'pending' ? slot.pausedElapsed : now - slot.settleAt : 0;
  const lift = reduced || !slot.ready ? 0 : Math.min(1, Math.max(0, (now - slot.liftedAt) / 90));
  const blend = settling && slot.proposal?.kind !== 'mouth' ? Math.max(0, 1 - elapsed / 140) : 1;
  const growth = root.character ? .04 : carriedPropGrowth;
  const p = settling ? settleProgress(elapsed - (slot.travelDelay ?? 0), reduced, slot.duration, slot.releaseProgressVel ?? 0) : 0;
  const hop = !reduced && slot.synthetic && root.character && settling
    ? Math.sin(Math.PI * p) * Math.min(22 / scale, Math.hypot(slot.targetX - slot.releaseX, slot.targetY - slot.releaseY) * .12) : 0;
  const amount = reduced ? 0 : growth * (settling ? blend : lift);
  return { lift: (reduced ? 0 : carryLift(root, scale) * lift * blend) + hop,
    // HD-02: the landing squash is drawn about the contact by the overlay (`landingSquash`).
    tilt: reduced ? 0 : slot.tilt + carrySway(slot, root, now, reduced), scaleX: 1 + amount, scaleY: 1 + amount };
}

/**
 * HD-02: the landing squash, drawn about the contact point. It happens inside the settle (the
 * last SQUASH_MS of travel), so it is finished before the resting art takes over and nothing
 * pops. A catalog piece squashes after it lands, before its reveal (which waits 160 ms).
 */
export function landingSquash(slot: DragSlot, root: SceneEntity, give: number, scale: number, now: number, reduced: boolean) {
  'worklet';
  if (reduced || !slot.ready || !squashes(slot.proposal?.kind)) return { sx: 1, sy: 1 };
  let curve = 0;
  if (slot.catalog) curve = slot.landedAt ? squashCurve(now - slot.landedAt, SQUASH_MS) : 0;
  else if ((slot.phase === 'settling' && slot.settleAt > 0) || (slot.phase === 'pending' && slot.pausedElapsed > 0)) {
    const elapsed = (slot.phase === 'pending' ? slot.pausedElapsed : now - slot.settleAt) - slot.travelDelay;
    curve = squashCurve(elapsed, slot.duration ?? 240);
  }
  if (curve <= 0) return { sx: 1, sy: 1 };
  const fall = Math.max(0, (slot.targetY - slot.releaseY) * scale) + carryLift(root, scale) * scale;
  return squashScale(squashDepth(give, fall), curve);
}

/** A shadow follows the actual support footprint; no one-size-fits-all ellipse. */
export function footprintShadow(entity: SceneEntity) {
  const width = entity.character ? entity.bounds.width * .55 : Math.max(16, (entity.body?.w ?? 1) * 37.5);
  return { width, height: Math.max(5, Math.min(22, width * .2)) };
}
