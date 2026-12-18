/**
 * How a hit looks, as a pure function of the round (spec: Hits). A car bump squashes the Islander
 * and spins them off to the side; a tram carries them along and tumbles them head over heels; water
 * takes them with a plop, leaves their head bobbing, and pops them out again. Each ends on the square the engine already
 * put them on. The age comes from the engine's ticks, so a pause holds the pose and no clock drifts.
 *
 * With Reduce Motion nothing moves: a still pose where it happened (squashed, swept off their feet, or
 * half in the water), then the Islander is back on the strip.
 */
import type { CrossingImpact, CrossingState } from '../crossing/engine';
import { TICKS_PER_SECOND } from '../crossing/tuning';
import {
  CAMERA_COS_EL,
  CAMERA_COS_YAW,
  CAMERA_SIN_EL,
  CAMERA_SIN_YAW,
  CENTER_COLUMN,
  REST_SCREEN_Y,
  type CrossingCameraState,
} from '../three/camera';
import { ROW_SURFACE_Y } from '../three/rows';

/** Seconds a hit plays, and the still pose with Reduce Motion. */
export const HIT_SECONDS = 0.95;
export const HIT_SECONDS_REDUCED = 0.5;
/** The Islander stays plainly visible this long after a hit, then blinks while still protected. */
export const BLINK_FROM = 0.5;

type Vec = { x: number; y: number; z: number };
/** The Islander's pose on top of where the round stands them. */
export type HitPose = {
  offset: Vec;
  /** Radians added to the facing. */
  turn: number;
  /** Radians the body rolls about the world's forward axis, around its middle. */
  roll: number;
  scale: Vec;
  /** 0 arms down to 1 arms flung up and legs apart. */
  flail: number;
};
export const restingPose = (): HitPose => ({ offset: { x: 0, y: 0, z: 0 }, turn: 0, roll: 0, scale: { x: 1, y: 1, z: 1 }, flail: 0 });
export function clearPose(p: HitPose) {
  p.offset.x = p.offset.y = p.offset.z = p.turn = p.roll = p.flail = 0;
  p.scale.x = p.scale.y = p.scale.z = 1;
}

/** The hit still playing: from the impact until the child's next input, or until it has played out. */
export function hitAge(s: CrossingState, reduced: boolean): number | null {
  if (!s.impact || s.hop || (s.cue !== s.impact.kind && !(s.cue === 'safe' && s.impact.kind === 'splash'))) return null;
  const age = (s.tick - s.impact.tick) / TICKS_PER_SECOND + s.carry;
  return age < (reduced ? HIT_SECONDS_REDUCED : HIT_SECONDS) ? Math.max(0, age) : null;
}

/**
 * What the camera shows, in world units along the screen: the middle and half the width to the
 * right, and the bottom edge going up.
 */
export type ShownArea = { middle: number; half: number; bottom: number };
const alongRight = (x: number, z: number) => x * CAMERA_COS_YAW - z * CAMERA_SIN_YAW;
const alongUp = (x: number, y: number, z: number) => y * CAMERA_COS_EL - (x * CAMERA_SIN_YAW + z * CAMERA_COS_YAW) * CAMERA_SIN_EL;
/** The area a camera shows, written into `out`. */
export function shownArea(out: ShownArea, cam: CrossingCameraState, frustumWidth: number, frustumHeight: number): ShownArea {
  const x = cam.camCol - CENTER_COLUMN;
  out.middle = alongRight(x, -cam.camRow) + (cam.sideOffset ?? 0);
  out.half = frustumWidth / 2;
  out.bottom = alongUp(x, 0, -cam.camRow) - (1 - REST_SCREEN_Y) * frustumHeight;
  return out;
}

export type HitPlace = { row: number; x: number };
/** Where it happened, where the Islander was drawn just before, how the lane was moving (squares a second, signed), and what the camera shows (null: no limit). */
export type HitScene = { impact: CrossingImpact; home: HitPlace; from: Vec | null; drift: number; shown: ShownArea | null };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** 0 to 1 between two ages. */
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a), 0, 1);
const out = (t: number) => 1 - (1 - t) * (1 - t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const arch = (t: number) => Math.sin(Math.PI * t);

/** Beside a vehicle, on the side the camera sees: the Islander is never drawn inside it. */
const BESIDE = 0.64;
/** How deep the plop goes, and where they bob with their head and hands out: in over their shoulders, never gone. */
const PLUNGE = -1.2;
const BOB = -0.86;
/** Half the Islander's height: what a tumble turns around. */
const MIDDLE = 0.6;
/** Squares a car knocks them along, and the most a tram carries them. */
const CAR_KNOCK = 1.1;
const TRAM_CARRY = 2.2;
/** Seconds carried by the tram before the tumble. */
const CARRIED = 0.28;
const LANDED = 0.84;
const ROOM = 4.2;
/** How far the Islander reaches from their middle, arms flung, with a little to spare: kept this far inside the screen. */
const REACH = 0.95;

export function poseHit(p: HitPose, age: number, { impact, home, from, drift, shown }: HitScene, reduced: boolean) {
  clearPose(p);
  const way = drift < 0 ? -1 : 1,
    homeX = home.x - CENTER_COLUMN,
    homeZ = -home.row,
    spotZ = -impact.row + (impact.kind === 'splash' ? 0 : BESIDE);
  let spotX = impact.x - CENTER_COLUMN,
    x: number,
    y: number,
    z: number;
  if (impact.kind !== 'splash') spotX = clamp(spotX, -ROOM, ROOM);
  if (reduced) {
    x = spotX;
    z = spotZ;
    // Half in the water, just off the ground beside the tram, or squashed on the road.
    y = impact.kind === 'splash' ? ROW_SURFACE_Y.lagoon - 0.5 : impact.kind === 'tram' ? 0.12 : ROW_SURFACE_Y.road;
    if (impact.kind === 'car') {
      p.scale.y = 0.6;
      p.scale.x = p.scale.z = 1.3;
    } else if (impact.kind === 'tram') p.roll = way * 0.7;
    p.flail = impact.kind === 'car' ? 0.4 : 1;
  } else {
    // From where the Islander was drawn to the spot, in a blink.
    const meet = out(span(age, 0, 0.08)),
      fromX = from ? from.x : spotX,
      fromY = from ? from.y : 0,
      fromZ = from ? from.z : spotZ;
    x = mix(fromX, spotX, meet);
    z = mix(fromZ, spotZ, meet);
    y = mix(fromY, 0, meet);
    if (impact.kind === 'car') {
      const aside = clamp(spotX + way * CAR_KNOCK, -ROOM, ROOM),
        knock = out(span(age, 0.1, 0.46)),
        back = span(age, 0.46, LANDED),
        squash = age < 0.1 ? out(span(age, 0, 0.1)) : (1 - span(age, 0.1, 0.42)) * Math.cos(span(age, 0.1, 0.42) * Math.PI * 1.5);
      x = mix(mix(x, aside, knock), homeX, back);
      z = mix(z, homeZ, back);
      y += 0.5 * arch(span(age, 0.1, 0.46)) + 0.62 * arch(back);
      p.turn = way * Math.PI * 4 * out(span(age, 0.08, LANDED));
      p.scale.y = 1 - 0.48 * squash;
      p.scale.x = p.scale.z = 1 + 0.34 * squash;
      p.flail = Math.min(span(age, 0.08, 0.2), 1 - span(age, 0.6, LANDED)) * 0.75;
    } else if (impact.kind === 'tram') {
      const carried = clamp(spotX + way * Math.min(TRAM_CARRY, Math.abs(drift) * Math.min(age, CARRIED)), -ROOM, ROOM),
        back = span(age, CARRIED, LANDED);
      x = age < 0.08 ? mix(fromX, carried, meet) : carried;
      x = mix(x, homeX, back);
      z = mix(z, homeZ, back);
      y += 0.16 * out(span(age, 0, 0.1)) * (1 - back) + 1.05 * arch(back);
      // Leaning back as they are swept along, then one somersault the way the tram was going.
      p.roll = age < CARRIED ? way * 0.6 * out(span(age, 0, 0.14)) : way * mix(0.6, -Math.PI * 2, back);
      if (back >= 1) p.roll = 0;
      p.flail = Math.min(span(age, 0, 0.1), 1 - span(age, 0.7, LANDED));
    } else {
      const up = span(age, 0.46, LANDED),
        down = span(age, 0.02, 0.18),
        bob = span(age, 0.18, 0.34);
      y = up > 0 ? mix(BOB, 0, out(Math.min(1, up * 1.5))) + 0.75 * arch(up) : bob > 0 ? mix(PLUNGE, BOB, out(bob)) : mix(fromY, PLUNGE, down * down);
      x = mix(x, homeX, up);
      z = mix(z, homeZ, up);
      p.turn = way * Math.PI * 2 * up;
      p.scale.y = 1 + 0.14 * (up > 0 ? 1 - up : 0);
      p.flail = up > 0 ? 1 - span(up, 0.5, 1) : Math.min(1, age / 0.08);
    }
    // A small give in the knees as they land.
    if (age > LANDED) {
      const give = arch(span(age, LANDED, HIT_SECONDS));
      p.scale.y = 1 - 0.16 * give;
      p.scale.x = p.scale.z = 1 + 0.09 * give;
    }
  }
  // The camera is already on its way back to the strip, so a hit many rows away can be leaving the
  // screen: they stay inside its sides, and above its bottom edge.
  if (shown && impact.kind !== 'splash') {
    const room = shown.half - REACH,
      right = alongRight(x, z);
    x += (clamp(right, shown.middle - room, shown.middle + room) - right) / CAMERA_COS_YAW;
    y += Math.max(0, shown.bottom + REACH - alongUp(x, y + MIDDLE, z)) / CAMERA_COS_EL;
  }
  p.offset.x = x - homeX + (p.roll ? MIDDLE * Math.sin(p.roll) : 0);
  p.offset.y = y + (p.roll ? MIDDLE * (1 - Math.cos(p.roll)) : 0);
  p.offset.z = z - homeZ;
}

const nearestTurn = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
/** Let go of a pose the child's input cut short: `k` 1 is all of it, 0 none. */
export function fadePose(p: HitPose, last: Readonly<HitPose>, k: number) {
  p.offset.x = last.offset.x * k;
  p.offset.y = Math.max(0, last.offset.y) * k;
  p.offset.z = last.offset.z * k;
  p.turn = nearestTurn(last.turn) * k;
  p.roll = nearestTurn(last.roll) * k;
  p.flail = last.flail * k;
  p.scale.x = mix(1, last.scale.x, k);
  p.scale.y = mix(1, last.scale.y, k);
  p.scale.z = mix(1, last.scale.z, k);
}
export function copyPose(p: HitPose, q: Readonly<HitPose>) {
  Object.assign(p.offset, q.offset);
  Object.assign(p.scale, q.scale);
  p.turn = q.turn;
  p.roll = q.roll;
  p.flail = q.flail;
}
