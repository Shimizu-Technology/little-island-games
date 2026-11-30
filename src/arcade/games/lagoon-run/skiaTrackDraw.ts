import { clamp, lerp, type Draw2D, type Point2D } from '../../../gamekit/draw2d';
import {
  burst,
  createParticlePool,
  drawParticles,
  stepParticles,
  type ParticlePool,
} from '../../../gamekit/particles';
import {
  stepHitstop,
  stepShake,
  stepSpring,
  triggerHitstop,
  triggerShake,
  type Hitstop,
  type Shake,
  type Spring,
} from '../../../gamekit/motion';
import type { Atmosphere } from '../../../atmosphere/palette';
import type { OutfitId } from '../../progress';
import type { WorldId } from '../../types';
import { HAZARDS, type HazardKind, type PowerKind } from './course';
import {
  JUMP_SECONDS,
  SLIDE_SECONDS,
  obstacleLane,
  runLearning,
  runSpeed,
  runnerHeight,
  shellHeight,
  type RunState,
  type TrailRow,
} from './engine';
import { CANOE_DEPTH, isCanoe } from './geometry';
import { lagoonLook } from './look';
import { DECK_HEIGHT, DECK_TAIL, RAMP_DEPTH, surfaceProfile } from './surface';
import { runBumped } from './feedback';

/** Shared engine clearance contract (matches engine.ts:77-78). */
export const TALL_CLEARANCE_UNITS = 1.65;
export const JUMP_CLEARANCE_UNITS = 0.42;
/** Visible blocking height for tall lane obstacles: well above normal jump (1.0), below boosted clearance (1.65). */
export const TALL_BLOCK_UNITS = 1.55;
/** Upper bound of decorative crests (moss/tiki finial) so boosted jumps (> 1.65) visibly clear them too. */
export const TALL_CREST_UNITS = 1.60;

const FROND_ANGLES: readonly number[] = [-2.9, -2.4, -1.9, -1.2, -.6, -.12];
const FLAG_COLORS: readonly string[] = ['#FF7657', '#FFD55A', '#44B8B0', '#FF7657'];
const BADGE_COLORS: readonly string[] = ['#F6C76D', '#8CE2D8', '#D9AEF0'];
const SMALL_NUM_LABELS: readonly string[] = Array.from({ length: 120 }, (_, i) => String(i));

export type LagoonScenePalette = Readonly<{
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  skyGrad: readonly string[];
  seaGrad: readonly string[];
  sandGrad: readonly string[];
  promenadeGrad: readonly string[];
  skirtGrad: readonly string[];
  sunX: number;
  sunY: number;
  sunCore: string;
  sunGlow: string;
  isNight: boolean;
  isRain: boolean;
  isFestival: boolean;
  hillFar: string;
  hillMid: string;
  hillNear: string;
  cliffRock: string;
  cliffShade: string;
  cliffCap: string;
  seaFar: string;
  seaNear: string;
  seaGlint: string;
  sandLit: string;
  sandShade: string;
  plankLit: string;
  plankMid: string;
  plankShade: string;
  plankSeam: string;
  promenadeLit: string;
  promenadeShade: string;
  curb: string;
  skirt: string;
  accent: string;
  paint: readonly string[];
  palmTrunk: string;
  palmFrond: string;
  palmFrondLit: string;
  hutRoof: string;
  hutWall: string;
  lampGlow: string;
  shade: string;
  ink: string;
}>;

export type RunnerOutfitPalette = Readonly<{
  skin: string;
  skinShade: string;
  hair: string;
  shirt: string;
  shirtShade: string;
  shorts: string;
  trim: string;
  shoe: string;
  bandana: string;
  hat: 'none' | 'sunhat' | 'goggles' | 'star';
  kiteA: string;
  kiteB: string;
}>;

export type FloatingPopup = {
  life: number;
  duration: number;
  x: number;
  y: number;
  text: string;
  color: string;
};

type MutablePoint = { x: number; y: number };
export type ProjectedPoint = { x: number; y: number; scale: number };
// Engine z grows toward contact=1. Camera/world depth grows away from the viewer.
const WORLD_Z = 9;
const CAMERA_DISTANCE = 3.2;
// Close enough that ground-level trolley roofs have left even a landscape viewport
// before their stern reaches this plane. Clip geometry here, never flatten its depth.
const NEAR_DEPTH = .25;
export const NEAR_PLANE_Z = 1 + (CAMERA_DISTANCE - NEAR_DEPTH) / WORLD_Z;
const LANE_WIDTH = 1.05;
type SceneItem = { z: number; type: number; row: number; lane: number; detail: number; lateral: number; actorZ: number };
type TrailingGeometry = { row: TrailRow | null; z: number; travel: number; rate: number; extent: number };

export type TrackMetrics = {
  w: number;
  h: number;
  runnerX: number;
  pxPerZ: number;
  horizonY: number;
  trackTop: number;
  trackBottom: number;
  bandH: number;
  elevPx: number;
  cameraX: number;
  cameraLift: number;
  cameraHeight: number;
};

export type LagoonFxState = {
  particles: ParticlePool;
  hitstop: Hitstop;
  shake: Shake;
  camY: Spring;
  camX: Spring;
  camZoom: Spring;
  gaitPhase: number;
  footstepAccum: number;
  windPhase: number;
  comboCount: number;
  popups: FloatingPopup[];
  popupCursor: number;
  prevState: RunState | null;
  metrics: TrackMetrics;
  point: ProjectedPoint;
  queue: SceneItem[];
  trailing: TrailingGeometry[];
  trailingCursor: number;
  trailingTravel: number;
  queueCount: number;
  clipCount: number;
  clip5: MutablePoint[];
  poly3: MutablePoint[];
  poly4: MutablePoint[];
  poly5: MutablePoint[];
  poly6: MutablePoint[];
  poly7: MutablePoint[];
};

/** Plain JS builder (called in React useMemo once per world/atmosphere change). */
export function resolveLagoonPalette(
  world: WorldId,
  atmosphere?: Atmosphere,
): LagoonScenePalette {
  const look = lagoonLook(world);
  const time = atmosphere?.timeOfDay ?? 'day';
  const weather = atmosphere?.weather ?? 'clear';
  const isNight = time === 'night';
  const isSunset = time === 'sunset';
  const isRain = weather === 'rain' || look.id === 'rain';
  const isFestival = look.id === 'festival';

  const skyTop = isNight ? '#131D42' : isSunset ? '#594A82' : look.sky[0];
  const skyMid = isNight ? '#273C68' : isSunset ? '#DE7A78' : look.sky[1];
  const skyHorizon = isNight ? '#4B6B82' : isSunset ? '#FFCB82' : look.sky[2];

  const sunCore = isNight ? '#FFF8DA' : isSunset ? '#FFE099' : look.sun[2];
  const sunGlow = isNight ? '#9CC4F0' : isSunset ? '#FF9F68' : look.sun[3];

  const seaFar = isNight ? '#1D4D6B' : isSunset ? '#D67B7B' : look.water[0];
  const seaNear = isNight ? '#0D2C44' : isSunset ? '#2B4C72' : look.water[1];
  const seaGlint = isNight ? '#CFE6FF' : isSunset ? '#FFE0A3' : look.water[2];

  const sandLit = isNight ? '#948674' : isSunset ? '#EBBF8D' : '#F4D8A4';
  const sandShade = isNight ? '#6E6358' : isSunset ? '#C9986E' : '#DFBC82';
  const promenadeLit = isNight ? '#695C5A' : isSunset ? '#CFA07A' : '#E3C391';
  const promenadeShade = isNight ? '#4E4548' : isSunset ? '#A9785C' : '#C99E6B';
  const skirt = isNight ? '#241F2B' : look.side;

  return {
    skyTop,
    skyMid,
    skyHorizon,
    skyGrad: [skyTop, skyMid, skyHorizon],
    seaGrad: [seaFar, seaNear],
    sandGrad: [sandLit, sandShade],
    promenadeGrad: [promenadeLit, promenadeShade],
    skirtGrad: [skirt, look.shade],
    sunX: isNight ? 0.78 : look.sun[0],
    sunY: isNight ? 0.28 : isSunset ? 0.78 : look.sun[1],
    sunCore,
    sunGlow,
    isNight,
    isRain,
    isFestival,
    hillFar: isNight ? '#24365C' : isSunset ? '#7E547E' : look.hills[0],
    hillMid: isNight ? '#1B2D4E' : isSunset ? '#5A3E6A' : look.hills[1],
    hillNear: isNight ? '#13283B' : isSunset ? '#362D52' : look.hills[2],
    cliffRock: isNight ? '#445168' : isSunset ? '#B47D6A' : '#C9B28B',
    cliffShade: isNight ? '#2A364B' : isSunset ? '#754C52' : '#8D7A5E',
    cliffCap: isNight ? '#1D4C42' : isSunset ? '#4C6E52' : '#4E9A69',
    seaFar,
    seaNear,
    seaGlint,
    sandLit,
    sandShade,
    plankLit: isNight ? '#7E6557' : look.planks[0],
    plankMid: isNight ? '#6A5349' : look.planks[1],
    plankShade: isNight ? '#58443C' : look.planks[2],
    plankSeam: isNight ? '#2E2429' : look.seam,
    promenadeLit,
    promenadeShade,
    curb: isNight ? '#3C333B' : look.side,
    skirt,
    accent: look.cue,
    paint: look.paint ?? [],
    palmTrunk: isNight ? '#332C3B' : isSunset ? '#5E3D3F' : '#7D583F',
    palmFrond: isNight ? '#1B4B44' : isSunset ? '#346652' : '#35895D',
    palmFrondLit: isNight ? '#2C6A5F' : isSunset ? '#5C9066' : '#5BB476',
    hutRoof: isNight ? '#5C4B44' : isSunset ? '#B37A55' : '#CFA063',
    hutWall: isNight ? '#423841' : isSunset ? '#7E574D' : '#8E6748',
    lampGlow: look.glow,
    shade: look.shade,
    ink: look.ink,
  };
}

/** Plain JS builder for runner outfit palette. */
export function resolveRunnerOutfit(outfit: OutfitId): RunnerOutfitPalette {
  if (outfit === 'sunhat') {
    return {
      skin: '#D69F73',
      skinShade: '#B67D55',
      hair: '#3F2A26',
      shirt: '#F07D63',
      shirtShade: '#C65B48',
      shorts: '#2F799E',
      trim: '#FFF2CE',
      shoe: '#FFF6E0',
      bandana: '#F6C861',
      hat: 'sunhat',
      kiteA: '#F59B5E',
      kiteB: '#4AC0C5',
    };
  }
  if (outfit === 'explorer') {
    return {
      skin: '#C89268',
      skinShade: '#A7724D',
      hair: '#2E262E',
      shirt: '#379B84',
      shirtShade: '#267465',
      shorts: '#C6A163',
      trim: '#E8F7E8',
      shoe: '#5B4639',
      bandana: '#6CD6C4',
      hat: 'goggles',
      kiteA: '#4BC6A8',
      kiteB: '#F5C453',
    };
  }
  if (outfit === 'starlight') {
    return {
      skin: '#DEAF86',
      skinShade: '#BC8C66',
      hair: '#2B2B52',
      shirt: '#4A4E94',
      shirtShade: '#343670',
      shorts: '#2E6F8E',
      trim: '#FFE07A',
      shoe: '#FFE9A8',
      bandana: '#FFDC6E',
      hat: 'star',
      kiteA: '#6E74D8',
      kiteB: '#FFE07A',
    };
  }
  return {
    skin: '#CB956D',
    skinShade: '#A8744F',
    hair: '#3E2B2A',
    shirt: '#2FA69C',
    shirtShade: '#227D78',
    shorts: '#EF7D5E',
    trim: '#FFF2CC',
    shoe: '#FFF7E4',
    bandana: '#FFCA57',
    hat: 'none',
    kiteA: '#49C7C8',
    kiteB: '#F59A62',
  };
}

function makePoints(count: number): MutablePoint[] {
  'worklet';
  const out: MutablePoint[] = [];
  for (let i = 0; i < count; i++) out.push({ x: 0, y: 0 });
  return out;
}

/** Update a TrackMetrics buffer in-place when dimensions change (zero per-frame allocation). */
export function syncTrackMetrics(m: TrackMetrics, w: number, h: number): TrackMetrics {
  'worklet';
  const safeW = w > 10 ? w : 390;
  const safeH = h > 10 ? h : 660;
  if (m.w === safeW && m.h === safeH && m.bandH > 0) return m;
  const runnerX = safeW * .5;
  const elevPx = Math.min(safeW * .245, safeH * .24);
  const pxPerZ = elevPx * CAMERA_DISTANCE;
  const horizonY = safeH * .34;
  const trackTop = horizonY + safeH * .07;
  const trackBottom = safeH * .82;
  const bandH = elevPx * LANE_WIDTH;
  m.cameraHeight = (trackBottom - horizonY) / elevPx;
  m.w = safeW;
  m.h = safeH;
  m.runnerX = runnerX;
  m.pxPerZ = pxPerZ;
  m.horizonY = horizonY;
  m.trackTop = trackTop;
  m.trackBottom = trackBottom;
  m.bandH = bandH;
  m.elevPx = elevPx;
  return m;
}

export function computeTrackMetrics(w: number, h: number): TrackMetrics {
  'worklet';
  return syncTrackMetrics(
    { w: 0, h: 0, runnerX: 0, pxPerZ: 0, horizonY: 0, trackTop: 0, trackBottom: 0, bandH: 0, elevPx: 0, cameraX: 0, cameraLift: 0, cameraHeight: 0 },
    w,
    h,
  );
}

export function createLagoonFxState(seed = 17, w = 390, h = 660): LagoonFxState {
  'worklet';
  const popups: FloatingPopup[] = [];
  for (let i = 0; i < 6; i++) {
    popups.push({ life: 0, duration: 0.48, x: 0, y: 0, text: '', color: '#FFF3CE' });
  }
  return {
    particles: createParticlePool(80, seed),
    hitstop: { remaining: 0 },
    shake: { remaining: 0, duration: 0.22, strength: 0, x: 0, y: 0 },
    camY: { value: 0, velocity: 0 },
    camX: { value: 0, velocity: 0 },
    camZoom: { value: 1, velocity: 0 },
    gaitPhase: 0,
    footstepAccum: 0,
    windPhase: 0,
    comboCount: 0,
    popups,
    popupCursor: 0,
    prevState: null,
    metrics: computeTrackMetrics(w, h),
    point: { x: 0, y: 0, scale: 0 },
    queue: Array.from({ length: 192 }, () => ({ z: 0, type: 0, row: 0, lane: 0, detail: 0, lateral: 0, actorZ: 0 })),
    trailing: Array.from({ length: 10 }, () => ({ row: null, z: 0, travel: 0, rate: 1, extent: 0 })),
    trailingCursor: 0,
    trailingTravel: 0,
    queueCount: 0,
    clipCount: 0,
    clip5: makePoints(5),
    poly3: makePoints(3),
    poly4: makePoints(4),
    poly5: makePoints(5),
    poly6: makePoints(6),
    poly7: makePoints(7),
  };
}

/** In-place pinhole projection. x/y are world units, z is engine contact depth.
 * Clipping the near plane prevents infinite/negative Draw2D dimensions as solids pass us. */
export function project3D(m: TrackMetrics, x: number, y: number, z: number, out: ProjectedPoint): void {
  'worklet';
  const depth = Math.max(NEAR_DEPTH, CAMERA_DISTANCE + (1 - z) * WORLD_Z);
  const scale = m.pxPerZ / depth;
  out.x = m.w * .5 + (x - m.cameraX) * scale;
  out.y = m.horizonY + (m.cameraHeight + m.cameraLift - y) * scale;
  out.scale = scale;
}
/** Interpolate row z safely across 60->120 Hz frames; snap on row recycle or learning pushback. */
export function interpolatedRowZ(prev: RunState, curr: RunState, idx: number, alpha: number): number {
  'worklet';
  const cr = curr.rows[idx];
  if (alpha >= 1 || prev === curr) return cr.z;
  const pr = prev.rows[idx];
  if (!pr || pr.serial !== cr.serial || cr.z < pr.z - 0.1) return cr.z;
  return lerp(pr.z, cr.z, alpha);
}

/** Interpolate world travel safely; snap on reset or jump backwards. */
export function interpolatedTravel(prev: RunState, curr: RunState, alpha: number): number {
  'worklet';
  if (alpha >= 1 || prev === curr || curr.travel < prev.travel) return curr.travel;
  return lerp(prev.travel, curr.travel, alpha);
}

/** The same lane/support profile as the engine, at the interpolated presentation depth. */
function runnerSupport(s: RunState, prev: RunState, alpha: number, lane: number): number {
  'worklet';
  if (runLearning(s)) return 0;
  let support = 0;
  for (let i = 0; i < s.rows.length; i++) {
    const row = s.rows[i];
    if (Math.abs(lane - row.shellLane) < .4) support = Math.max(support, surfaceProfile(row, interpolatedRowZ(prev, s, i, alpha) - 1, lane));
  }
  return support;
}
export function laneGroundY(m: TrackMetrics, _lane: number): number {
  'worklet';
  return m.horizonY + (m.cameraHeight + m.cameraLift) * m.elevPx;
}
export function verticalLiftPx(m: TrackMetrics, heightUnits: number, _lane: number): number {
  'worklet';
  return heightUnits * m.elevPx;
}
export function tallObstacleTopY(m: TrackMetrics, baseUnits: number, lane: number): number {
  'worklet';
  return laneGroundY(m, lane) - verticalLiftPx(m, baseUnits + TALL_BLOCK_UNITS, lane);
}
function runnerScreenX(m: TrackMetrics, lane: number): number {
  'worklet';
  return m.w * .5 + ((lane - 1) * LANE_WIDTH - m.cameraX) * m.elevPx;
}

export function spawnPopup(
  fx: LagoonFxState,
  x: number,
  y: number,
  text: string,
  color: string,
): void {
  'worklet';
  const slot = fx.popups[fx.popupCursor % fx.popups.length];
  fx.popupCursor = (fx.popupCursor + 1) % fx.popups.length;
  slot.life = 0.52;
  slot.duration = 0.52;
  slot.x = x;
  slot.y = y;
  slot.text = text;
  slot.color = color;
}

/** Full trailing extent, including the limestone cap, in engine z units. */
function hazardDepth(kind: HazardKind): number {
  'worklet';
  return isCanoe(kind) ? CANOE_DEPTH : HAZARDS[kind] === 'jump' ? .052 : HAZARDS[kind] === 'duck' ? .055 : .107;
}

/** Engine rows recycle before their geometry has necessarily passed the camera.
 * Retain immutable row references in a bounded presentation pool, never extend
 * engine support/collision lifetime or alter spawn timing. Travel drives these too. */
function rememberTrailingGeometry(fx: LagoonFxState, before: RunState, after: RunState): void {
  'worklet';
  if (after.travel < fx.trailingTravel) {
    for (let i = 0; i < fx.trailing.length; i++) fx.trailing[i].row = null;
  }
  fx.trailingTravel = after.travel;
  for (let i = 0; i < before.rows.length; i++) {
    const row = before.rows[i];
    if (!after.rows[i] || after.rows[i].serial === row.serial) continue;
    const slot = fx.trailing[fx.trailingCursor];
    fx.trailingCursor = (fx.trailingCursor + 1) % fx.trailing.length;
    slot.row = row; slot.z = row.z; slot.travel = before.travel;
    slot.rate = row.kind === 'moving-canoe' || row.kind === 'coconut' ? 1.12 : 1;
    slot.extent = runLearning(before) ? .045 : Math.max(row.surface === 'sand' ? 0 : row.length + DECK_TAIL,
      hazardDepth(row.kind), row.second >= 0 ? hazardDepth(row.secondKind) : 0);
  }
}

/** Emit discrete gameplay FX bursts (particles, popups, hitstop, shake triggers) once per fixed tick. */
export function emitLagoonFxEvents(
  fx: LagoonFxState,
  before: RunState,
  after: RunState,
  m: TrackMetrics,
  reduced: boolean,
): void {
  'worklet';
  rememberTrailingGeometry(fx, before, after);
  const rx = runnerScreenX(m, after.poseLane);
  const trackGroundY = laneGroundY(m, after.poseLane);
  const groundY = trackGroundY - verticalLiftPx(m, runnerSupport(after, after, 1, after.poseLane), after.poseLane);
  const ry = trackGroundY - verticalLiftPx(m, runnerHeight(after), after.poseLane);

  // Jump takeoff puff
  if (!reduced && after.jump > before.jump) {
    burst(fx.particles, 'dust', rx, groundY - 2, 7, '#FFF3D6');
  }

  // Lane switch puff
  if (!reduced && after.lane !== before.lane && before.jump <= 0 && before.kite <= 0) {
    burst(fx.particles, 'dust', rx, laneGroundY(m, before.poseLane) - 2, 5, '#F5DEB0');
  }

  // Touchdown / fast-drop slam landing dust burst + subtle slam shake
  const fastDropLanded = before.fastDrop && !after.fastDrop && !runBumped(before, after);
  if (!reduced && (after.landing > before.landing || fastDropLanded)) {
    burst(
      fx.particles,
      'dust',
      rx,
      groundY - 2,
      fastDropLanded ? 12 : 7,
      fastDropLanded ? '#FFF6DB' : '#F2D29B',
    );
    if (fastDropLanded) {
      triggerShake(fx.shake, 3.2, 0.14);
    }
  }

  // Shell pickup golden sparkle burst + combo popup
  if (!runLearning(after) && after.shells > before.shells) {
    const gained = after.shells - before.shells;
    fx.comboCount += gained;
    if (!reduced) {
      burst(fx.particles, 'sparkle', rx + 8, ry - 26, Math.min(18, 8 * gained), '#FFE066');
      burst(fx.particles, 'sparkle', rx + 8, ry - 26, 4, '#FFFDF8');
    }
    spawnPopup(
      fx,
      rx + 12,
      ry - 48,
      gained === 1 ? '+10' : gained === 2 ? '+20' : '+30',
      '#FFE57F',
    );
  }

  // Learning answer clear burst
  if (runLearning(after) && after.passed > before.passed) {
    if (!reduced) {
      burst(fx.particles, 'sparkle', rx + 12, ry - 28, 16, '#7EF5DE');
      burst(fx.particles, 'sparkle', rx + 12, ry - 28, 8, '#FFE47A');
    }
    spawnPopup(fx, rx + 10, ry - 52, '+40', '#8BF7E2');
  }

  // Power pickup burst
  if (after.powerEvent !== before.powerEvent) {
    const pColor =
      after.lastPower === 'kite'
        ? '#6FD4D8'
        : after.lastPower === 'sandals'
          ? '#FFE066'
          : after.lastPower === 'shield'
            ? '#8EE09C'
            : '#FF9E80';
    if (!reduced) {
      burst(fx.particles, 'sparkle', rx + 4, ry - 24, 16, pColor);
    }
  }

  // Canoe splash burst when near-missing or hitting a canoe
  let nearCanoe = false;
  if (!runLearning(after)) {
    for (let i = 0; i < after.rows.length; i++) {
      const r = after.rows[i];
      if (
        r.z >= 0.96 &&
        r.z <= 1 + CANOE_DEPTH &&
        (isCanoe(r.kind) || (r.second >= 0 && isCanoe(r.secondKind)))
      ) {
        nearCanoe = true;
        break;
      }
    }
  }
  if (!reduced && nearCanoe && (after.nearMissEvent > before.nearMissEvent || runBumped(before, after))) {
    burst(fx.particles, 'splash', rx + 6, groundY - 6, 14, '#7CE6E8');
  }

  // Bump / crash: 50ms hitstop + damped shake + star/leaf crash debris!
  if (runBumped(before, after)) {
    fx.comboCount = 0;
    triggerHitstop(fx.hitstop, 0.05);
    triggerShake(fx.shake, 7.5, 0.24);
    if (!reduced) {
      burst(fx.particles, 'debris', rx + 6, ry - 24, 12, '#FF9E6D');
      burst(fx.particles, 'sparkle', rx + 6, ry - 30, 8, '#FFE87A');
      burst(fx.particles, 'feather', rx + 4, ry - 20, 6, '#6AC47B');
    }
  }
}

/** Step continuous display-rate FX (particles, shake, camera springs, gait, wind, popups) at 60 or 120 Hz. */
export function stepLagoonVisualFx(
  fx: LagoonFxState,
  s: RunState,
  dt: number,
  m: TrackMetrics,
  reduced: boolean,
): void {
  'worklet';
  const safeDt = clamp(dt, 0, 0.05);
  fx.windPhase += safeDt * (reduced ? 0.4 : 2.1);

  if (s.status === 'playing' && fx.hitstop.remaining <= 0) {
    const spd = runSpeed(s);
    const support = runnerSupport(s, s, 1, s.poseLane);
    const airborne = s.jump > 0 || s.kite > 0 || s.fastDrop || s.elevation > support + .05;
    fx.gaitPhase += safeDt * spd * (airborne ? 6.5 : 15.5);
    const rx = runnerScreenX(m, s.poseLane);
    const groundY = laneGroundY(m, s.poseLane) - verticalLiftPx(m, support, s.poseLane);
    if (!reduced && !airborne && s.duck <= 0) {
      fx.footstepAccum += safeDt * spd;
      if (fx.footstepAccum >= 0.13) {
        fx.footstepAccum = 0;
        const dustCol = s.poseLane < 0.5 ? '#F5DFB0' : '#E7C896';
        burst(fx.particles, 'dust', rx, groundY - 2, 2, dustCol);
      }
    } else if (!reduced && s.duck > 0 && !s.fastDrop && s.elevation <= 0.05) {
      fx.footstepAccum += safeDt * 1.4;
      if (fx.footstepAccum >= 0.08) {
        fx.footstepAccum = 0;
        burst(fx.particles, 'dust', rx, groundY - 2, 2, '#F7E1B8');
      }
    }
  }

  // Particles, shake and popups finish during hitstop; the optical camera stays frozen.
  stepParticles(fx.particles, safeDt);
  stepShake(fx.shake, safeDt, reduced);

  for (let i = 0; i < fx.popups.length; i++) {
    const pop = fx.popups[i];
    if (pop.life > 0) pop.life = Math.max(0, pop.life - safeDt);
  }

  // Smooth vertical camera follow (lifts gently on jumps, ramps, and kite glide)
  const height = runnerHeight(s);
  const targetCamY = reduced ? 0 : clamp(height * .18, 0, .5);
  // Freeze the optical camera along with the world on impact. Particles/shake still finish.
  if (s.status === 'playing' && fx.hitstop.remaining <= 0) {
    stepSpring(fx.camY, targetCamY, safeDt, 4.2, .85);
    stepSpring(fx.camX, reduced ? 0 : (s.poseLane - 1) * LANE_WIDTH * .36, safeDt, 3.8, .92);
  }

  // Subtle speed-zoom breath (gentle zoom-out as pace rises or kite glides)
  const speedNorm = clamp((runSpeed(s) - 0.42) / 0.42, 0, 1);
  const targetZoom = reduced ? 1 : 1 - speedNorm * 0.032 - (s.kite > 0 ? 0.025 : 0);
  if (s.status === 'playing' && fx.hitstop.remaining <= 0) stepSpring(fx.camZoom, targetZoom, safeDt, 2.8, .9);
}

/** Combined step helper (used by deterministic tests and single-rate callers). */
export function stepLagoonFx(
  fx: LagoonFxState,
  before: RunState,
  after: RunState,
  dt: number,
  m: TrackMetrics,
  reduced: boolean,
): void {
  'worklet';
  emitLagoonFxEvents(fx, before, after, m, reduced);
  stepLagoonVisualFx(fx, after, dt, m, reduced);
}

/** Store the previous fixed-step state snapshot inside LagoonFxState (zero allocations). */
export function setLagoonPrevState(fx: LagoonFxState, prev: RunState): void {
  'worklet';
  fx.prevState = prev;
}

/** Advance hitstop timer and return remaining simulation dt (0 during 50ms impact freeze). */
export function consumeLagoonHitstop(fx: LagoonFxState, dt: number): number {
  'worklet';
  return stepHitstop(fx.hitstop, dt);
}

/**
 * Advance bounded presentation FX during terminal crash/clear delay while gameplay stays stopped.
 * Returns true while particles, hitstop, shake, or popups remain active.
 */
export function stepLagoonTerminalFx(
  fx: LagoonFxState,
  s: RunState,
  dt: number,
  reduced: boolean,
): boolean {
  'worklet';
  const safeDt = clamp(dt, 0, 0.05);
  stepHitstop(fx.hitstop, safeDt);
  stepLagoonVisualFx(fx, s, safeDt, fx.metrics, reduced);
  if (fx.hitstop.remaining > 0 || fx.shake.remaining > 0) return true;
  for (let i = 0; i < fx.particles.particles.length; i++) {
    if (fx.particles.particles[i].life > 0) return true;
  }
  for (let i = 0; i < fx.popups.length; i++) {
    if (fx.popups[i].life > 0) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Zero-allocation scratch polygon writers (strict bottom-up worklet ordering)
// ---------------------------------------------------------------------------

function fillPoly3(
  ctx: Draw2D,
  buf: MutablePoint[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
): void {
  'worklet';
  buf[0].x = x0; buf[0].y = y0;
  buf[1].x = x1; buf[1].y = y1;
  buf[2].x = x2; buf[2].y = y2;
  ctx.fillPolygon(buf as readonly Point2D[], color);
}

function fillPoly4(
  ctx: Draw2D,
  buf: MutablePoint[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  color: string,
): void {
  'worklet';
  buf[0].x = x0; buf[0].y = y0;
  buf[1].x = x1; buf[1].y = y1;
  buf[2].x = x2; buf[2].y = y2;
  buf[3].x = x3; buf[3].y = y3;
  ctx.fillPolygon(buf as readonly Point2D[], color);
}

function fillPoly5(
  ctx: Draw2D,
  buf: MutablePoint[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
  color: string,
): void {
  'worklet';
  buf[0].x = x0; buf[0].y = y0;
  buf[1].x = x1; buf[1].y = y1;
  buf[2].x = x2; buf[2].y = y2;
  buf[3].x = x3; buf[3].y = y3;
  buf[4].x = x4; buf[4].y = y4;
  ctx.fillPolygon(buf as readonly Point2D[], color);
}

function fillPoly7(
  ctx: Draw2D,
  buf: MutablePoint[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
  x5: number,
  y5: number,
  x6: number,
  y6: number,
  color: string,
): void {
  'worklet';
  buf[0].x = x0; buf[0].y = y0;
  buf[1].x = x1; buf[1].y = y1;
  buf[2].x = x2; buf[2].y = y2;
  buf[3].x = x3; buf[3].y = y3;
  buf[4].x = x4; buf[4].y = y4;
  buf[5].x = x5; buf[5].y = y5;
  buf[6].x = x6; buf[6].y = y6;
  ctx.fillPolygon(buf as readonly Point2D[], color);
}

function wrapScroll(offset: number, period: number): number {
  'worklet';
  const r = offset % period;
  return r < 0 ? r + period : r;
}

function drawSkyAndCelestial(
  ctx: Draw2D,
  m: TrackMetrics,
  pal: LagoonScenePalette,
  scrollPx: number,
  windPhase: number,
): void {
  'worklet';
  // 1. Tropical sky gradient (precomputed array -> zero allocation)
  const pad = Math.ceil(Math.max(m.w, m.h) * .12) + 24;
  ctx.fillLinearRect(-pad, -pad, m.w + pad * 2, m.horizonY + 8 + pad, 0, 0, 0, m.horizonY + 8, pal.skyGrad);

  // 2. Sun or Moon
  const sx = m.w * pal.sunX;
  const sy = m.horizonY * pal.sunY;
  const sunR = clamp(Math.min(m.w, m.h) * 0.068, 22, 42);

  if (pal.isNight) {
    for (let i = 0; i < 16; i++) {
      const starX = ((i * 97 + 23) % 100) * 0.01 * m.w;
      const starY = ((i * 53 + 11) % 72) * 0.01 * m.horizonY + 12;
      const twinkle = clamp(.45 + .55 * Math.sin(windPhase * 1.4 + i * 1.7), 0, 1);
      ctx.save();
      ctx.alpha(twinkle);
      ctx.fillCircle(starX, starY, i % 3 === 0 ? 2.1 : 1.3, '#FFF8DA');
      ctx.restore();
    }
    ctx.save();
    ctx.alpha(0.18);
    ctx.fillCircle(sx, sy, sunR * 2.1, pal.sunGlow);
    ctx.alpha(0.32);
    ctx.fillCircle(sx, sy, sunR * 1.35, pal.sunGlow);
    ctx.restore();
    ctx.fillCircle(sx, sy, sunR * 0.85, pal.sunCore);
    ctx.fillCircle(sx + sunR * 0.34, sy - sunR * 0.16, sunR * 0.72, pal.skyTop);
  } else {
    ctx.save();
    ctx.alpha(0.22);
    ctx.fillCircle(sx, sy, sunR * 2.3, pal.sunGlow);
    ctx.alpha(0.38);
    ctx.fillCircle(sx, sy, sunR * 1.45, pal.sunGlow);
    ctx.restore();
    ctx.fillCircle(sx, sy, sunR, pal.sunCore);
  }

  // 3. Soft cumulus clouds at 0.10x parallax
  const cloudPeriod = Math.max(520, m.w + 220);
  const cloudShift = wrapScroll(windPhase * 6, cloudPeriod);
  const cloudColor = pal.isNight ? '#3A537C' : pal.isRain ? '#8FA3A6' : '#FFFDF8';
  const cloudShade = pal.isNight ? '#283C60' : pal.isRain ? '#6D8287' : '#EFE7D8';

  for (let i = 0; i < 4; i++) {
    const rawX = i * (cloudPeriod / 4) - cloudShift;
    const cx = rawX < -120 ? rawX + cloudPeriod : rawX;
    const cy = m.horizonY * (0.20 + (i % 3) * 0.19);
    const cw = 68 + (i % 2) * 28;
    ctx.save();
    ctx.alpha(pal.isNight ? 0.34 : pal.isRain ? 0.65 : 0.82);
    ctx.fillOval(cx - cw * 0.48, cy + 5, cw * 0.96, 18, cloudShade);
    ctx.fillOval(cx - cw * 0.45, cy, cw * 0.55, 22, cloudColor);
    ctx.fillOval(cx - cw * 0.15, cy - 10, cw * 0.58, 28, cloudColor);
    ctx.fillOval(cx + cw * 0.12, cy + 1, cw * 0.42, 20, cloudColor);
    ctx.restore();
  }
}

function drawGoldenShell(
  ctx: Draw2D,
  x: number,
  y: number,
  scale: number,
  time: number,
): void {
  'worklet';
  const bob = Math.sin(time * 6 + x * .05) * scale;
  const cy = y + bob;
  const r = 11 * scale;

  ctx.save();
  ctx.alpha(0.32 + 0.14 * Math.sin(time * 8 + x));
  ctx.fillCircle(x, cy, r * 1.55, '#FFE066');
  ctx.restore();

  ctx.save();
  ctx.translate(x, cy);
  ctx.scale(.25 + .75 * Math.abs(Math.cos(time * 4 + x * .01)), 1);
  ctx.translate(-x, -cy);
  ctx.fillOval(x - r + 2 * scale, cy - r, r * 2, r * 2, '#AD731D');
  ctx.fillCircle(x, cy, r, '#F5B835');
  ctx.fillOval(x - r * 0.72, cy - r * 0.66, r * 1.44, r * 1.15, '#FFE078');
  ctx.strokeCircle(x, cy, r, '#8C591E', 1.8);
  ctx.strokeLine(x, cy + r * 0.65, x - r * 0.45, cy - r * 0.45, '#B57924', 1.3);
  ctx.strokeLine(x, cy + r * 0.65, x, cy - r * 0.62, '#B57924', 1.3);
  ctx.strokeLine(x, cy + r * 0.65, x + r * 0.45, cy - r * 0.45, '#B57924', 1.3);
  ctx.fillCircle(x - r * .3, cy - r * .3, 2.4 * scale, '#FFFDF8');
  ctx.restore();
}

function drawPowerRing(
  ctx: Draw2D,
  fx: LagoonFxState,
  kind: PowerKind,
  x: number,
  y: number,
  scale: number,
  time: number,
): void {
  'worklet';
  if (kind === 'none') return;
  const bob = Math.sin(time * 5.2) * 4.5;
  const cy = y + bob;
  const r = 18 * scale;
  const ringColor =
    kind === 'kite'
      ? '#4CC8CC'
      : kind === 'sandals'
        ? '#F6C84C'
        : kind === 'shield'
          ? '#65C47C'
          : '#F27D63';

  ctx.save();
  ctx.alpha(0.28 + 0.14 * Math.sin(time * 7));
  ctx.fillCircle(x, cy, r * 1.48, ringColor);
  ctx.restore();

  ctx.fillCircle(x, cy, r, '#FFF6DA');
  ctx.strokeCircle(x, cy, r, ringColor, 3.2);
  ctx.strokeCircle(x, cy, r + 2, '#3D4250', 1.2);

  if (kind === 'kite') {
    fillPoly4(
      ctx,
      fx.poly4,
      x, cy - 10 * scale,
      x + 9 * scale, cy,
      x, cy + 10 * scale,
      x - 9 * scale, cy,
      '#4CC8CC',
    );
  } else if (kind === 'shield') {
    ctx.fillOval(x - 8 * scale, cy - 10 * scale, 16 * scale, 20 * scale, '#5AB572');
    ctx.strokeCircle(x, cy, 6 * scale, '#E3F8C8', 1.6);
  } else if (kind === 'sandals') {
    ctx.fillPill(x - 10 * scale, cy - 3 * scale, 16 * scale, 7 * scale, '#F4B940');
    ctx.strokeLine(x - 9 * scale, cy - 5 * scale, x - 3 * scale, cy - 10 * scale, '#2F8F84', 2.4);
  } else {
    ctx.strokeCircle(x, cy + 1, 7.5 * scale, '#EA6B56', 4.5 * scale);
    ctx.fillRect(x - 10 * scale, cy - 10 * scale, 20 * scale, 7 * scale, '#FFF6DA');
  }
}


/** Emit one clipped edge into fixed scratch storage (Sutherland–Hodgman, one plane).
 * A convex quad yields at most five vertices. Interpolate world x/y before projection. */
function clipEdge(fx: LagoonFxState, m: TrackMetrics,
  ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  'worklet';
  const aInside = az <= NEAR_PLANE_Z, bInside = bz <= NEAR_PLANE_Z;
  if (aInside !== bInside && az !== NEAR_PLANE_Z && bz !== NEAR_PLANE_Z) {
    const t = (NEAR_PLANE_Z - az) / (bz - az);
    project3D(m, lerp(ax, bx, t), lerp(ay, by, t), NEAR_PLANE_Z, fx.point);
    const out = fx.clip5[fx.clipCount++]; out.x = fx.point.x; out.y = fx.point.y;
  }
  if (bInside) {
    project3D(m, bx, by, bz, fx.point);
    const out = fx.clip5[fx.clipCount++]; out.x = fx.point.x; out.y = fx.point.y;
  }
}

/** Project a quad directly into the shared scratch buffer; no return objects or closures. */
function worldQuad(ctx: Draw2D, fx: LagoonFxState, m: TrackMetrics,
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
  x2: number, y2: number, z2: number, x3: number, y3: number, z3: number, color: string): void {
  'worklet';
  if (z0 > NEAR_PLANE_Z && z1 > NEAR_PLANE_Z && z2 > NEAR_PLANE_Z && z3 > NEAR_PLANE_Z) return;
  if (z0 > NEAR_PLANE_Z || z1 > NEAR_PLANE_Z || z2 > NEAR_PLANE_Z || z3 > NEAR_PLANE_Z) {
    fx.clipCount = 0;
    clipEdge(fx, m, x3, y3, z3, x0, y0, z0);
    clipEdge(fx, m, x0, y0, z0, x1, y1, z1);
    clipEdge(fx, m, x1, y1, z1, x2, y2, z2);
    clipEdge(fx, m, x2, y2, z2, x3, y3, z3);
    if (fx.clipCount < 3) return;
    const out = fx.clipCount === 3 ? fx.poly3 : fx.clipCount === 4 ? fx.poly4 : fx.poly5;
    for (let i = 0; i < fx.clipCount; i++) { out[i].x = fx.clip5[i].x; out[i].y = fx.clip5[i].y; }
    ctx.fillPolygon(out, color);
    return;
  }
  const p = fx.point, q = fx.poly4;
  project3D(m, x0, y0, z0, p); q[0].x = p.x; q[0].y = p.y;
  project3D(m, x1, y1, z1, p); q[1].x = p.x; q[1].y = p.y;
  project3D(m, x2, y2, z2, p); q[2].x = p.x; q[2].y = p.y;
  project3D(m, x3, y3, z3, p); q[3].x = p.x; q[3].y = p.y;
  ctx.fillPolygon(q, color);
}

/** Solid box, visible inward side and roof before its opaque front. z is the near face. */
function solid(ctx: Draw2D, fx: LagoonFxState, m: TrackMetrics, x: number, base: number,
  z: number, width: number, height: number, depth: number, front: string, roof: string, side: string): void {
  'worklet';
  const l = x - width / 2, r = x + width / 2, top = base + height, back = z - depth;
  const inner = x > m.cameraX ? l : r;
  if (m.cameraX < l || m.cameraX > r) {
    worldQuad(ctx, fx, m, inner, base, back, inner, top, back, inner, top, z, inner, base, z, side);
  }
  worldQuad(ctx, fx, m, l, top, back, r, top, back, r, top, z, l, top, z, roof);
  worldQuad(ctx, fx, m, l, base, z, l, top, z, r, top, z, r, base, z, front);
}

function drawCoast(ctx: Draw2D, fx: LagoonFxState, m: TrackMetrics, pal: LagoonScenePalette): void {
  'worklet';
  const hz = m.horizonY;
  const pad = Math.ceil(Math.max(m.w, m.h) * .12) + 24;
  ctx.fillLinearRect(-pad, hz, m.w + pad * 2, m.h - hz + pad, 0, hz, 0, m.h, pal.seaGrad);
  // Stationary distant headland: forward travel must never make the horizon scroll sideways.
  fillPoly7(ctx, fx.poly7, m.w * .03, hz + 2, m.w * .10, hz - 24,
    m.w * .18, hz - 31, m.w * .23, hz - 60, m.w * .30, hz - 61,
    m.w * .33, hz - 26, m.w * .36, hz + 2, pal.cliffRock);
  fillPoly5(ctx, fx.poly5, m.w * .23, hz - 60, m.w * .30, hz - 61,
    m.w * .33, hz - 26, m.w * .36, hz + 2, m.w * .28, hz + 2, pal.cliffShade);
  fillPoly4(ctx, fx.poly4, m.w * .10, hz - 26, m.w * .23, hz - 64,
    m.w * .30, hz - 65, m.w * .31, hz - 53, pal.cliffCap);
  for (let i = 0; i < 7; i++) {
    ctx.fillPill(i * m.w / 6 - 18, hz + 12 + i % 3 * 5, 38, 2, pal.seaGlint);
  }
}

function drawTrack(ctx: Draw2D, fx: LagoonFxState, m: TrackMetrics, pal: LagoonScenePalette,
  travel: number, lane: number): void {
  'worklet';
  // Shoulders, three straight tracks and rails all share the same camera and world speed.
  worldQuad(ctx, fx, m, -5, 0, -9, 5, 0, -9, 5, 0, 1.29, -5, 0, 1.29, pal.sandLit);
  worldQuad(ctx, fx, m, -1.65, -.04, -9, 1.65, -.04, -9, 1.65, -.04, 1.29, -1.65, -.04, 1.29, pal.plankShade);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * LANE_WIDTH;
    worldQuad(ctx, fx, m, x - .49, 0, -9, x + .49, 0, -9, x + .49, 0, 1.29, x - .49, 0, 1.29,
      i === lane ? pal.plankLit : pal.plankMid);
  }
  const step = .055, shift = wrapScroll(travel, step);
  for (let i = 0; i < 100; i++) {
    const z = 1.28 - i * step + shift;
    if (z < -1.8) break; // Subpixel distant seams only create invisible native paths.
    worldQuad(ctx, fx, m, -1.55, .008, z - .004, 1.55, .008, z - .004,
      1.55, .008, z, -1.55, .008, z, pal.plankSeam);
  }
  for (let i = 0; i < 6; i++) {
    const x = -1.05 + Math.floor(i / 2) * LANE_WIDTH + (i % 2 === 0 ? -.38 : .38);
    worldQuad(ctx, fx, m, x - .015, .025, -9, x + .015, .025, -9,
      x + .015, .025, 1.29, x - .015, .025, 1.29, '#FFF0C9');
  }
  // Separators and coastal curb remain parallel all the way to the vanishing point.
  for (let i = 0; i < 4; i++) {
    const x = -1.575 + i * LANE_WIDTH;
    worldQuad(ctx, fx, m, x - .025, .02, -9, x + .025, .02, -9,
      x + .025, .02, 1.29, x - .025, .02, 1.29, pal.accent);
  }
}

function drawScenery(ctx: Draw2D, fx: LagoonFxState, m: TrackMetrics, pal: LagoonScenePalette,
  x: number, z: number, kind: number): void {
  'worklet';
  project3D(m, x, 0, z, fx.point);
  const sx = fx.point.x, sy = fx.point.y, scale = fx.point.scale / 80;
  if (sx < -220 * scale || sx > m.w + 220 * scale) return;
  ctx.save(); ctx.translate(sx, sy); ctx.scale(scale, scale);
  ctx.save(); ctx.alpha(.17); ctx.fillOval(-28, -4, 56, 9, pal.shade); ctx.restore();
  if (kind === 0) {
    const sway = Math.sin(fx.windPhase + x) * 3;
    ctx.strokeLine(0, 0, -8, -74, pal.palmTrunk, 9);
    ctx.strokeLine(-8, -74, 2, -156, pal.palmTrunk, 6);
    for (let i = 0; i < FROND_ANGLES.length; i++) {
      const a = FROND_ANGLES[i], tx = 2 + Math.cos(a) * 70, ty = -150 + Math.sin(a) * 47;
      fillPoly4(ctx, fx.poly4, 2, -154, tx * .65, ty - 18 + sway, tx, ty + 20 + sway, tx * .45, ty + 2, i % 2 ? pal.palmFrond : pal.palmFrondLit);
    }
    ctx.fillCircle(-3, -149, 5, '#805137'); ctx.fillCircle(6, -147, 5, '#A47C41');
  } else if (kind === 1) {
    fillPoly4(ctx, fx.poly4, -13, 0, -8, -46, 8, -46, 13, 0, pal.cliffRock);
    ctx.fillOval(-21, -61, 42, 19, pal.cliffRock);
    ctx.fillOval(-21, -61, 42, 8, '#F0DBB0');
  } else if (kind === 2) {
    ctx.fillRect(-30, -48, 6, 48, pal.hutWall); ctx.fillRect(24, -48, 6, 48, pal.hutWall);
    fillPoly3(ctx, fx.poly3, -49, -43, 0, -88, 49, -43, pal.hutRoof);
    for (let i = 0; i < 7; i++) ctx.strokeLine(-36 + i * 12, -45, 0, -82, pal.plankShade, 1.2);
    ctx.fillCircle(0, -48, 5, pal.lampGlow);
  } else {
    ctx.strokeLine(0, 0, 0, -100, '#FFF2CF', 3);
    fillPoly4(ctx, fx.poly4, 0, -100, 35, -92, 29, -57 + Math.sin(fx.windPhase) * 4, 0, -66, FLAG_COLORS[kind % FLAG_COLORS.length]);
  }
  ctx.restore();
}

function drawSurface(ctx: Draw2D, fx: LagoonFxState, m: TrackMetrics, pal: LagoonScenePalette,
  row: TrailRow, z: number): void {
  'worklet';
  const x = (row.shellLane - 1) * LANE_WIDTH, l = x - .47, r = x + .47;
  const start = z - (row.surface === 'gap' ? RAMP_DEPTH : 0), end = z - row.length - DECK_TAIL;
  const color = row.surface === 'canoe-roof' ? '#48ADA7' : pal.plankLit;
  solid(ctx, fx, m, x, 0, start, .94, DECK_HEIGHT, start - end, pal.plankShade, color, pal.curb);
  if (row.surface === 'ramp') {
    // Near foot -> far crest; same exact support endpoints as surfaceProfile.
    worldQuad(ctx, fx, m, l, 0, z + RAMP_DEPTH, l, DECK_HEIGHT, z,
      l, 0, z, l, 0, z + RAMP_DEPTH, pal.plankShade);
    worldQuad(ctx, fx, m, r, 0, z + RAMP_DEPTH, r, DECK_HEIGHT, z,
      r, 0, z, r, 0, z + RAMP_DEPTH, pal.plankShade);
    worldQuad(ctx, fx, m, l, 0, z + RAMP_DEPTH, r, 0, z + RAMP_DEPTH,
      r, DECK_HEIGHT, z, l, DECK_HEIGHT, z, '#EBC47C');
    for (let i = 1; i < 7; i++) {
      const t = i / 7, rz = z + RAMP_DEPTH * (1 - t);
      worldQuad(ctx, fx, m, l, DECK_HEIGHT * t, rz, r, DECK_HEIGHT * t, rz,
        r, DECK_HEIGHT * t + .012, rz - .003, l, DECK_HEIGHT * t + .012, rz - .003, '#FFF0BF');
    }
  }
  for (let i = 1; i < 7; i++) {
    const rz = lerp(end, start, i / 7);
    worldQuad(ctx, fx, m, l, DECK_HEIGHT + .008, rz, r, DECK_HEIGHT + .008, rz,
      r, DECK_HEIGHT + .008, rz - .003, l, DECK_HEIGHT + .008, rz - .003, pal.plankSeam);
  }
}

function drawHazard(ctx: Draw2D, fx: LagoonFxState, m: TrackMetrics, pal: LagoonScenePalette,
  row: TrailRow, lane: number, kind: HazardKind, z: number, time: number): void {
  'worklet';
  const x = (lane - 1) * LANE_WIDTH, base = surfaceProfile(row, row.surface === 'gap' ? RAMP_DEPTH : 0, lane);
  const action = HAZARDS[kind];
  ctx.save(); ctx.alpha(.22);
  worldQuad(ctx, fx, m, x - .48, .01, z + .018, x + .48, .01, z + .018,
    x + .56, .01, z - .15, x - .56, .01, z - .15, pal.shade);
  ctx.restore();
  if (isCanoe(kind)) {
    const moving = kind === 'moving-canoe', front = moving ? '#E45E49' : '#269D99';
    solid(ctx, fx, m, x, base, z, .94, TALL_BLOCK_UNITS, CANOE_DEPTH, front, '#F9D894', '#206E77');
    // Roof rails and genuinely extruded side windows follow the same depth as the hull.
    const sideX = x > m.cameraX ? x - .472 : x + .472;
    for (let i = 0; i < 4 && Math.abs(x - m.cameraX) > .472; i++) {
      const zz = z - .035 - i * .047;
      worldQuad(ctx, fx, m, sideX, base + .74, zz, sideX, base + 1.35, zz,
        sideX, base + 1.35, zz - .033, sideX, base + .74, zz - .033, '#B2EBE5');
    }
    solid(ctx, fx, m, x, base + TALL_BLOCK_UNITS, z - .015, .84, .035, CANOE_DEPTH - .03, '#FFF0C9', '#FFF0C9', '#D8B570');
    if (z > NEAR_PLANE_Z) return;
    project3D(m, x, base, z, fx.point);
    const sx = fx.point.x, sy = fx.point.y, u = fx.point.scale;
    ctx.fillRRect(sx - .36 * u, sy - 1.30 * u, .72 * u, .49 * u, .06 * u, '#164D62');
    ctx.fillRRect(sx - .32 * u, sy - 1.27 * u, .64 * u, .18 * u, .03 * u, '#9AE2DF');
    ctx.strokeLine(sx, sy - 1.28 * u, sx, sy - .84 * u, '#FFF1CC', Math.max(1, .035 * u));
    ctx.fillRect(sx - .43 * u, sy - .61 * u, .86 * u, .12 * u, '#FFF0C9');
    if (.94 * u >= 52) ctx.fillText('Håfa Adai', sx, sy - .35 * u, Math.max(8, .13 * u), '#FFF5D8', 'center');
    for (let i = -1; i <= 1; i += 2) {
      if (moving) { ctx.save(); ctx.alpha(.22); ctx.fillCircle(sx + i * .31 * u, sy - .21 * u, .16 * u, '#FFF9B1'); ctx.restore(); }
      ctx.fillCircle(sx + i * .31 * u, sy - .21 * u, .065 * u, moving ? '#FFF9B1' : '#FFE2A0');
      ctx.fillPill(sx + i * .43 * u - .06 * u, sy - .04 * u, .16 * u, .07 * u, '#C4FBF1');
      if (moving) ctx.strokeLine(sx + i * .48 * u, sy, sx + i * .55 * u, sy + (.05 + Math.abs(Math.sin(time * 18)) * .04) * u, '#F6FFED', Math.max(1, .02 * u));
    }
  } else if (action === 'duck') {
    // Open gap: posts are narrow and only the overhead beam spans the lane.
    solid(ctx, fx, m, x - .43, base, z, .10, 1.48, .055, '#B57F49', '#FFE3A0', '#765239');
    solid(ctx, fx, m, x + .43, base, z, .10, 1.48, .055, '#B57F49', '#FFE3A0', '#765239');
    solid(ctx, fx, m, x, base + .74, z, .96, .58, .055, '#EE755B', '#FFE6AE', '#B54B4E');
    if (z + .002 > NEAR_PLANE_Z) return;
    project3D(m, x, base + 1.00, z + .002, fx.point);
    const u = fx.point.scale;
    if (u > 20) ctx.fillText(kind === 'banner' ? 'Håfa Adai' : '↓  ROLL  ↓', fx.point.x, fx.point.y, Math.max(8, .14 * u), '#FFF9DE', 'center');
    worldQuad(ctx, fx, m, x - .35, base + .79, z + .002, x + .35, base + .79, z + .002,
      x + .35, base + .84, z + .002, x - .35, base + .84, z + .002, '#FFF1D4');
  } else if (action === 'jump') {
    const front = kind === 'crate' ? '#BD8654' : kind === 'cooler' ? '#42B8B2' : '#EF795F';
    solid(ctx, fx, m, x, base, z, .87, .70, .052, front, '#FFE5B6', '#A55940');
    worldQuad(ctx, fx, m, x - .435, base + .34, z + .002, x + .435, base + .34, z + .002,
      x + .435, base + .48, z + .002, x - .435, base + .48, z + .002, '#FFF6DC');
    if (z > NEAR_PLANE_Z) return;
    project3D(m, x, base + .55, z, fx.point);
    if (fx.point.scale > 28) ctx.fillText('↑', fx.point.x, fx.point.y, Math.max(8, fx.point.scale * .16), '#603F37', 'center');
    if (kind === 'crab') {
      const u = fx.point.scale, sx = fx.point.x, sy = fx.point.y + .49 * u;
      for (let i = 0; i < 4; i++) {
        const side = i % 2 ? 1 : -1;
        ctx.strokeLine(sx + side * .38 * u, sy, sx + side * .54 * u, sy - (.05 + .05 * Math.sin(time * 20 + i)) * u, '#A44637', Math.max(1, .03 * u));
      }
    }
  } else {
    const rock = kind === 'rock';
    solid(ctx, fx, m, x, base, z, .95, TALL_BLOCK_UNITS, .10,
      rock ? '#7C838E' : '#A56840', rock ? '#BCC4BF' : '#E8C990', rock ? '#58606E' : '#775441');
    // A carved limestone cap stays below the boosted clearance of 1.65u.
    solid(ctx, fx, m, x, base + TALL_BLOCK_UNITS, z + .002, .97, TALL_CREST_UNITS - TALL_BLOCK_UNITS,
      .105, rock ? '#4EA168' : '#C98A54', '#E4D5A4', pal.cliffShade);
    if (!rock && z + .003 <= NEAR_PLANE_Z) {
      project3D(m, x, base + 1.00, z + .003, fx.point);
      const u = fx.point.scale;
      ctx.fillOval(fx.point.x - .23 * u, fx.point.y - .12 * u, .14 * u, .09 * u, '#4D493E');
      ctx.fillOval(fx.point.x + .09 * u, fx.point.y - .12 * u, .14 * u, .09 * u, '#4D493E');
      ctx.strokeLine(fx.point.x - .17 * u, fx.point.y + .19 * u, fx.point.x + .17 * u, fx.point.y + .19 * u, '#FFF0CA', Math.max(1, .04 * u));
    }
  }
}

function drawGate(ctx: Draw2D, fx: LagoonFxState, m: TrackMetrics, row: TrailRow, lane: number, z: number, aligned: boolean): void {
  'worklet';
  const x = (lane - 1) * LANE_WIDTH, color = BADGE_COLORS[lane];
  solid(ctx, fx, m, x - .47, 0, z, .055, 1.88, .04, '#FCE4AD', '#FFF8D9', '#9E835C');
  solid(ctx, fx, m, x + .47, 0, z, .055, 1.88, .04, '#FCE4AD', '#FFF8D9', '#9E835C');
  solid(ctx, fx, m, x, 1.12, z, .88, .72, .045, color, '#FFF6CD', '#846F9E');
  if (z + .003 > NEAR_PLANE_Z) return;
  project3D(m, x, 1.31, z + .003, fx.point);
  const u = fx.point.scale, sx = fx.point.x, sy = fx.point.y;
  if (aligned) { ctx.save(); ctx.alpha(.30); ctx.fillCircle(sx, sy - .17 * u, .39 * u, '#FFF9B1'); ctx.restore(); }
  const value = row.fact.choices[lane];
  if (u > 14) ctx.fillText(SMALL_NUM_LABELS[value] ?? '?', sx, sy, Math.max(8, .48 * u), '#23384F', 'center');
}

/** Rear-view runner: symmetric shoulders, back of head, alternating shoe soles towards camera. */
function drawRearIslander(ctx: Draw2D, s: RunState, poseLane: number, height: number, time: number,
  fx: LagoonFxState, m: TrackMetrics, pal: LagoonScenePalette, outfit: RunnerOutfitPalette, reduced: boolean, prev: RunState, alpha: number): void {
  'worklet';
  const rx = runnerScreenX(m, poseLane), ground = laneGroundY(m, poseLane);
  const ry = ground - height * m.elevPx, scale = m.elevPx / 66;
  // Floor shadow sits on actual support, never floats at the jump height.
  const support = runnerSupport(s, prev, alpha, poseLane);
  const shadow = 1 / (1 + Math.max(0, height - support) * .6);
  ctx.save(); ctx.alpha(.28 * shadow);
  ctx.fillOval(rx - 22 * scale * shadow, ground - support * m.elevPx - 4 * scale, 44 * scale * shadow, 9 * scale * shadow, pal.shade);
  ctx.restore();
  const airborne = s.jump > 0 || s.kite > 0 || s.fastDrop;
  const rolling = s.duck > 0 && !s.fastDrop;
  const gait = reduced ? 0 : fx.gaitPhase;
  const bounce = !airborne && !rolling && !reduced ? Math.abs(Math.sin(gait)) * 2 : 0;
  ctx.save();
  if (s.lives.invulnerable > 0) ctx.alpha(reduced ? .75 : .65 + .35 * Math.cos(time * 28));
  ctx.translate(rx, ry - bounce * scale); ctx.scale(scale, scale);
  if (s.shield) { ctx.save(); ctx.alpha(.32); ctx.fillOval(-29, -76, 58, 82, '#9CF0A5'); ctx.restore(); }
  if (s.magnet > 0) ctx.strokeCircle(0, -32, 31, '#9EF7ED', 1.6);
  const kite = s.kite > 0 || s.jump > 0 && s.jumpDuration > JUMP_SECONDS;
  if (kite) {
    ctx.strokeLine(-16, -40, -35, -101, '#FFF3CF', 1.5); ctx.strokeLine(16, -40, 35, -101, '#FFF3CF', 1.5);
    fillPoly4(ctx, fx.poly4, -49, -103, 0, -133, 49, -103, 0, -85, outfit.kiteA);
    fillPoly3(ctx, fx.poly3, -49, -103, 0, -133, 0, -85, outfit.kiteB);
    ctx.strokeLine(-49, -103, 49, -103, '#FFF3CF', 2); ctx.strokeLine(0, -133, 0, -85, '#FFF3CF', 2);
    ctx.strokeLine(0, -85, Math.sin(fx.windPhase * 3) * 8, -69, outfit.bandana, 2);
  }
  if (rolling) {
    ctx.translate(0, -13);
    // Forward somersault is foreshortened vertically, never a sideways wheel.
    const phase = (1 - s.duck / SLIDE_SECONDS) * Math.PI * 4;
    ctx.scale(1, reduced ? 1 : .72 + .28 * Math.abs(Math.cos(phase)));
    ctx.fillOval(-17, -15, 34, 29, outfit.shirtShade);
    ctx.fillRRect(-13, -14, 26, 15, 7, outfit.shirt);
    ctx.fillOval(-9, -13 + (reduced ? 0 : Math.sin(phase) * 9), 18, 13, outfit.hair);
    ctx.fillPill(-13, 4, 10, 6, outfit.shoe); ctx.fillPill(3, 4, 10, 6, outfit.shoe);
    ctx.restore(); return;
  }
  const lean = reduced ? 0 : clamp((s.lane - poseLane) * .26, -.23, .23);
  ctx.rotate(lean);
  const landing = reduced ? 0 : s.landing / .13;
  ctx.scale(1 + landing * .12, 1 - landing * .12);
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const kick = airborne ? (s.fastDrop ? -2 : 6) : Math.sin(gait + i * Math.PI) * 6;
    ctx.strokeLine(side * 6, -24, side * 8, -10 - Math.max(0, kick), outfit.skinShade, 7);
    ctx.strokeLine(side * 8, -10 - Math.max(0, kick), side * 9, -2 - kick, outfit.skin, 6);
    ctx.fillRRect(side * 9 - 6, -4 - kick, 12, 7, 3, s.sandals > 0 ? '#FFE066' : outfit.shoe);
    ctx.strokeLine(side * 9 - 4, 1 - kick, side * 9 + 4, 1 - kick, '#43454D', 1.8);
    const arm = airborne ? -9 : -Math.sin(gait + i * Math.PI) * 6;
    ctx.strokeLine(side * 11, -45, side * 16, -33 + arm, outfit.shirtShade, 7);
    ctx.strokeLine(side * 16, -33 + arm, side * 15, -25 + arm, outfit.skin, 5);
  }
  ctx.fillRRect(-11, -30, 22, 12, 4, outfit.shorts);
  ctx.fillRRect(-13, -50, 26, 24, 7, outfit.shirtShade);
  ctx.fillRRect(-10, -49, 20, 20, 6, outfit.shirt);
  ctx.fillPill(-7, -43, 14, 3, outfit.trim);
  if (outfit.hat === 'star') ctx.fillCircle(0, -36, 3, outfit.trim);
  ctx.fillCircle(0, -59, 12, outfit.skin);
  ctx.fillCircle(-11, -57, 3, outfit.skinShade); ctx.fillCircle(11, -57, 3, outfit.skinShade);
  ctx.fillOval(-12, -72, 24, 23, outfit.hair);
  ctx.fillRRect(-12, -64, 24, 4, 2, outfit.bandana);
  const wave = reduced ? 0 : Math.sin(fx.windPhase * 4) * 4;
  fillPoly4(ctx, fx.poly4, -3, -61, -8 + wave, -48, 1 + wave, -51, 3, -61, outfit.bandana);
  if (outfit.hat === 'sunhat') {
    ctx.fillOval(-19, -71, 38, 9, '#F7D17D'); ctx.fillRRect(-11, -82, 22, 14, 6, '#E8B852');
    ctx.fillRect(-11, -71, 22, 3, outfit.bandana);
  } else if (outfit.hat === 'goggles') ctx.strokeLine(-11, -68, 11, -68, '#80E7DE', 3);
  ctx.restore();
}

/** Fixed storage insertion sort. The runner and every actor participate in the same z ordering. */
function enqueue(fx: LagoonFxState, z: number, type: number, row: number, lane: number, detail = 0, actorZ = z): void {
  'worklet';
  if (fx.queueCount >= fx.queue.length) return;
  const slot = fx.queue[fx.queueCount];
  // Equal-depth solids paint outer lanes first, so their sterns cannot cover
  // the near front of a solid closer to the camera's sightline. Preserve true z.
  const lateral = type === 2 || type === 4 ? Math.abs((lane - 1) * LANE_WIDTH - fx.metrics.cameraX) : 0;
  slot.z = z; slot.type = type; slot.row = row; slot.lane = lane; slot.detail = detail; slot.lateral = lateral; slot.actorZ = actorZ;
  let i = fx.queueCount;
  while (i > 0 && (fx.queue[i - 1].z > z || fx.queue[i - 1].z === z && fx.queue[i - 1].lateral < lateral)) { fx.queue[i] = fx.queue[i - 1]; i--; }
  fx.queue[i] = slot; fx.queueCount++;
}

/** Negative row indexes name immutable recycled geometry in the presentation pool. */
function queueTrailRow(fx: LagoonFxState, row: TrailRow, index: number, z: number, time: number, learn: boolean): void {
  'worklet';
  if (z < -5) return;
  if (learn) {
    if (z - .045 <= NEAR_PLANE_Z) for (let lane = 0; lane < 3; lane++) enqueue(fx, z, 4, index, lane);
    return;
  }
  if (row.surface !== 'sand' && z - row.length - DECK_TAIL <= NEAR_PLANE_Z) enqueue(fx, Math.min(.999, z), 1, index, row.shellLane, 0, z);
  if (z - hazardDepth(row.kind) <= NEAR_PLANE_Z) enqueue(fx, z, 2, index, obstacleLane(row, time));
  if (row.second >= 0 && z - hazardDepth(row.secondKind) <= NEAR_PLANE_Z) enqueue(fx, z, 2, index, row.second, 1);
  if (row.third && z - hazardDepth(row.kind) <= NEAR_PLANE_Z) enqueue(fx, z, 2, index, row.shellLane);
  for (let c = 0; c < 3; c++) if (!(row.shellTaken & 1 << c) && z + c * .07 <= 1.25) enqueue(fx, z + c * .07, 3, index, row.shellLane, c);
  if (row.power !== 'none' && !row.powerDone && z + .23 <= 1.25) enqueue(fx, z + .23, 6, index, row.shellLane);
}

/** One Metal/Skia canvas; perspective world solids, never native-view billboards.
 * Scratch points, polygons, queue and palette gradients are allocated once in createLagoonFxState. */
export function drawLagoon3DFrame(ctx: Draw2D, w: number, h: number, curr: RunState,
  fx: LagoonFxState, pal: LagoonScenePalette, outfit: RunnerOutfitPalette, reduced: boolean,
  prev: RunState = curr, alpha = 1): void {
  'worklet';
  const m = syncTrackMetrics(fx.metrics, w, h);
  const frozen = fx.hitstop.remaining > 0 || curr.status !== 'playing' || prev === curr;
  const a = frozen ? 1 : clamp(alpha, 0, 1);
  const reset = curr.travel < prev.travel || Math.abs(curr.poseLane - prev.poseLane) > 1;
  const poseLane = reset ? curr.poseLane : lerp(prev.poseLane, curr.poseLane, a);
  const runnerH = reset ? runnerHeight(curr) : lerp(runnerHeight(prev), runnerHeight(curr), a);
  const travel = interpolatedTravel(prev, curr, a);
  const time = curr.time < prev.time ? curr.time : lerp(prev.time, curr.time, a);
  m.cameraX = reduced ? 0 : fx.camX.value;
  m.cameraLift = reduced ? 0 : fx.camY.value;
  const learn = runLearning(curr);
  ctx.save(); ctx.clipRect(0, 0, m.w, m.h);
  ctx.translate(fx.shake.x, fx.shake.y);
  ctx.translate(m.w * .5, m.horizonY);
  ctx.scale(fx.camZoom.value, fx.camZoom.value);
  ctx.translate(-m.w * .5, -m.horizonY);
  drawSkyAndCelestial(ctx, m, pal, 0, fx.windPhase);
  drawCoast(ctx, fx, m, pal);
  drawTrack(ctx, fx, m, pal, travel, curr.lane);
  fx.queueCount = 0;
  // Both shoulders use exactly the same travel as the rails and planks.
  for (let i = 0; i < 18; i++) {
    const z = 1.28 - wrapScroll(1.28 - (i * .30 + travel), 5.4);
    enqueue(fx, z, 0, i, -2.20 - (i % 3) * .25, i % 4);
    enqueue(fx, z - .14, 0, i, 2.20 + (i % 3) * .25, (i + 2) % 4);
  }
  enqueue(fx, 1, 5, 0, poseLane);
  for (let i = 0; i < curr.rows.length; i++) {
    const row = curr.rows[i], z = interpolatedRowZ(prev, curr, i, a);
    queueTrailRow(fx, row, i, z, time, learn);
  }
  for (let i = 0; i < fx.trailing.length; i++) {
    const slot = fx.trailing[i], row = slot.row;
    if (!row) continue;
    const z = slot.z + (travel - slot.travel) * slot.rate;
    if (z - slot.extent > NEAR_PLANE_Z) { slot.row = null; continue; }
    queueTrailRow(fx, row, -1 - i, z, time, learn);
  }
  for (let i = 0; i < fx.queueCount; i++) {
    const item = fx.queue[i], row = item.row >= 0 ? curr.rows[item.row] : fx.trailing[-1 - item.row].row!;
    if (item.type === 0) drawScenery(ctx, fx, m, pal, item.lane, item.z, item.detail);
    else if (item.type === 1) drawSurface(ctx, fx, m, pal, row, item.actorZ);
    else if (item.type === 2) drawHazard(ctx, fx, m, pal, row, item.lane, item.detail === 1 ? row.secondKind : row.kind, item.z, time);
    else if (item.type === 4) drawGate(ctx, fx, m, row, item.lane, item.z, !row.passed && Math.round(poseLane) === item.lane);
    else if (item.type === 5) drawRearIslander(ctx, curr, poseLane, runnerH, time, fx, m, pal, outfit, reduced, prev, a);
    else {
      const height = item.type === 3 ? shellHeight(row, item.detail) + .20 : surfaceProfile(row, -.23) + .40;
      project3D(m, (item.lane - 1) * LANE_WIDTH, height, item.z, fx.point);
      let sx = fx.point.x, sy = fx.point.y;
      const scale = fx.point.scale / 80;
      if (item.type === 3) {
        if (curr.magnet > 0 && item.z > .65) {
          const pull = clamp((item.z - .65) / .35, 0, 1) ** 2;
          sx = lerp(sx, runnerScreenX(m, poseLane), pull * .85);
          sy = lerp(sy, laneGroundY(m, poseLane) - (runnerH + .40) * m.elevPx, pull * .85);
        }
        drawGoldenShell(ctx, sx, sy, scale, time);
      } else drawPowerRing(ctx, fx, row.power, sx, sy, scale, time);
    }
  }
  drawParticles(ctx, fx.particles);
  for (let i = 0; i < fx.popups.length; i++) {
    const pop = fx.popups[i];
    if (pop.life <= 0) continue;
    const t = 1 - pop.life / pop.duration, py = pop.y - (reduced ? 0 : t * 26);
    ctx.save(); ctx.alpha(clamp(pop.life / (pop.duration * .45), 0, 1));
    ctx.fillPill(pop.x - 22, py - 15, 44, 20, '#23344A');
    ctx.fillText(pop.text, pop.x, py, 13, pop.color, 'center'); ctx.restore();
  }
  if (pal.isRain && !reduced) {
    ctx.save(); ctx.alpha(.28);
    for (let i = 0; i < 18; i++) {
      const dx = (i * 67 + 19) % m.w, dy = wrapScroll(i * 59 + time * 420, m.h + 40) - 20;
      ctx.strokeLine(dx, dy, dx - 3, dy + 16, '#D9F2F7', 1.4);
    }
    ctx.restore();
  }
  ctx.restore();
}
