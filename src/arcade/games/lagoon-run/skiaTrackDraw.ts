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
  LANE_SECONDS,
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

const FROND_ANGLES: readonly number[] = [-2.55, -2.05, -1.35, -0.55, 0.12, 0.65];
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
};

export type LagoonFxState = {
  particles: ParticlePool;
  hitstop: Hitstop;
  shake: Shake;
  camY: Spring;
  camZoom: Spring;
  gaitPhase: number;
  footstepAccum: number;
  windPhase: number;
  comboCount: number;
  popups: FloatingPopup[];
  popupCursor: number;
  prevState: RunState | null;
  metrics: TrackMetrics;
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
  const runnerX = clamp(safeW * 0.24, 72, 250);
  const aheadW = Math.max(200, safeW - runnerX);
  const pxPerZ = clamp(aheadW / 1.48, 185, 410);
  const compact = safeH < 500;
  const horizonY = safeH * (compact ? 0.36 : 0.43);
  const trackTop = safeH * (compact ? 0.50 : 0.56);
  const trackBottom = safeH * (compact ? 0.86 : 0.87);
  const bandH = (trackBottom - trackTop) / 3;
  // Unified vertical unit scale so tall obstacles (1.55..1.60u) rise clearly above normal jump (1.0u)
  // while boosted clearance (> 1.65u) clears them cleanly across all 3 lanes & viewports.
  const elevPx = clamp(bandH * 0.62, 34, 54);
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
    { w: 0, h: 0, runnerX: 0, pxPerZ: 0, horizonY: 0, trackTop: 0, trackBottom: 0, bandH: 0, elevPx: 0 },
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
    camZoom: { value: 1, velocity: 0 },
    gaitPhase: 0,
    footstepAccum: 0,
    windPhase: 0,
    comboCount: 0,
    popups,
    popupCursor: 0,
    prevState: null,
    metrics: computeTrackMetrics(w, h),
    poly3: makePoints(3),
    poly4: makePoints(4),
    poly5: makePoints(5),
    poly6: makePoints(6),
    poly7: makePoints(7),
  };
}

export function laneGroundY(m: TrackMetrics, lane: number): number {
  'worklet';
  return m.trackTop + (lane + 0.64) * m.bandH;
}

export function laneDepthScale(lane: number): number {
  'worklet';
  return 0.90 + lane * 0.10;
}

/** Unified engine-unit vertical lift (used identically by runner jump, decks, shells & obstacles). */
export function verticalLiftPx(m: TrackMetrics, heightUnits: number, lane: number): number {
  'worklet';
  return heightUnits * m.elevPx * laneDepthScale(lane);
}

/** Screen Y of the blocking top of a tall lane obstacle (rock/wall/canoe) on a lane & surface base. */
export function tallObstacleTopY(m: TrackMetrics, baseUnits: number, lane: number): number {
  'worklet';
  return laneGroundY(m, lane) - verticalLiftPx(m, baseUnits + TALL_BLOCK_UNITS, lane);
}

export function trackZToX(m: TrackMetrics, z: number): number {
  'worklet';
  return m.runnerX + (1 - z) * m.pxPerZ;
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

/** Emit discrete gameplay FX bursts (particles, popups, hitstop, shake triggers) once per fixed tick. */
export function emitLagoonFxEvents(
  fx: LagoonFxState,
  before: RunState,
  after: RunState,
  m: TrackMetrics,
  reduced: boolean,
): void {
  'worklet';
  const groundY = laneGroundY(m, after.poseLane);
  const ry = groundY - verticalLiftPx(m, runnerHeight(after), after.poseLane);

  // Jump takeoff puff
  if (!reduced && after.jump > before.jump) {
    burst(fx.particles, 'dust', m.runnerX - 4, groundY - 2, 7, '#FFF3D6');
  }

  // Lane switch puff
  if (!reduced && after.lane !== before.lane && before.jump <= 0 && before.kite <= 0) {
    burst(fx.particles, 'dust', m.runnerX - 6, laneGroundY(m, before.poseLane) - 2, 5, '#F5DEB0');
  }

  // Touchdown / fast-drop slam landing dust burst + subtle slam shake
  const fastDropLanded = before.fastDrop && !after.fastDrop && !runBumped(before, after);
  if (!reduced && (after.landing > before.landing || fastDropLanded)) {
    burst(
      fx.particles,
      'dust',
      m.runnerX,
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
      burst(fx.particles, 'sparkle', m.runnerX + 8, ry - 26, Math.min(18, 8 * gained), '#FFE066');
      burst(fx.particles, 'sparkle', m.runnerX + 8, ry - 26, 4, '#FFFDF8');
    }
    spawnPopup(
      fx,
      m.runnerX + 12,
      ry - 48,
      gained === 1 ? '+10' : gained === 2 ? '+20' : '+30',
      '#FFE57F',
    );
  }

  // Learning answer clear burst
  if (runLearning(after) && after.passed > before.passed) {
    if (!reduced) {
      burst(fx.particles, 'sparkle', m.runnerX + 12, ry - 28, 16, '#7EF5DE');
      burst(fx.particles, 'sparkle', m.runnerX + 12, ry - 28, 8, '#FFE47A');
    }
    spawnPopup(fx, m.runnerX + 10, ry - 52, '+40', '#8BF7E2');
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
      burst(fx.particles, 'sparkle', m.runnerX + 4, ry - 24, 16, pColor);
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
    burst(fx.particles, 'splash', m.runnerX + 6, groundY - 6, 14, '#7CE6E8');
  }

  // Bump / crash: 50ms hitstop + damped shake + star/leaf crash debris!
  if (runBumped(before, after)) {
    fx.comboCount = 0;
    triggerHitstop(fx.hitstop, 0.05);
    triggerShake(fx.shake, 7.5, 0.24);
    if (!reduced) {
      burst(fx.particles, 'debris', m.runnerX + 6, ry - 24, 12, '#FF9E6D');
      burst(fx.particles, 'sparkle', m.runnerX + 6, ry - 30, 8, '#FFE87A');
      burst(fx.particles, 'feather', m.runnerX + 4, ry - 20, 6, '#6AC47B');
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
    const airborne = s.jump > 0 || s.kite > 0 || s.elevation > 0.05;
    fx.gaitPhase += safeDt * spd * (airborne ? 6.5 : 15.5);
    const groundY = laneGroundY(m, s.poseLane);
    if (!reduced && !airborne && s.duck <= 0) {
      fx.footstepAccum += safeDt * spd;
      if (fx.footstepAccum >= 0.13) {
        fx.footstepAccum = 0;
        const dustCol = s.poseLane < 0.5 ? '#F5DFB0' : '#E7C896';
        burst(fx.particles, 'dust', m.runnerX - 10, groundY - 2, 2, dustCol);
      }
    } else if (!reduced && s.duck > 0 && !s.fastDrop && s.elevation <= 0.05) {
      fx.footstepAccum += safeDt * 1.4;
      if (fx.footstepAccum >= 0.08) {
        fx.footstepAccum = 0;
        burst(fx.particles, 'dust', m.runnerX - 14, groundY - 2, 2, '#F7E1B8');
      }
    }
  }

  // Always animate particles, shake, popups, and smooth camera even during hitstop!
  stepParticles(fx.particles, safeDt);
  stepShake(fx.shake, safeDt, reduced);

  for (let i = 0; i < fx.popups.length; i++) {
    const pop = fx.popups[i];
    if (pop.life > 0) pop.life = Math.max(0, pop.life - safeDt);
  }

  // Smooth vertical camera follow (lifts gently on jumps, ramps, and kite glide)
  const height = runnerHeight(s);
  const targetCamY = reduced ? 0 : clamp(verticalLiftPx(m, height, s.poseLane) * 0.28, 0, m.h * 0.14);
  stepSpring(fx.camY, targetCamY, safeDt, 4.2, 0.85);

  // Subtle speed-zoom breath (gentle zoom-out as pace rises or kite glides)
  const speedNorm = clamp((runSpeed(s) - 0.42) / 0.42, 0, 1);
  const targetZoom = reduced ? 1 : 1 - speedNorm * 0.032 - (s.kite > 0 ? 0.025 : 0);
  stepSpring(fx.camZoom, targetZoom, safeDt, 2.8, 0.9);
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

function fillPoly6(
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
  color: string,
): void {
  'worklet';
  buf[0].x = x0; buf[0].y = y0;
  buf[1].x = x1; buf[1].y = y1;
  buf[2].x = x2; buf[2].y = y2;
  buf[3].x = x3; buf[3].y = y3;
  buf[4].x = x4; buf[4].y = y4;
  buf[5].x = x5; buf[5].y = y5;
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

function drawSkyAndCelestial(
  ctx: Draw2D,
  m: TrackMetrics,
  pal: LagoonScenePalette,
  scrollPx: number,
  windPhase: number,
): void {
  'worklet';
  // 1. Tropical sky gradient (precomputed array -> zero allocation)
  ctx.fillLinearRect(0, 0, m.w, m.horizonY + 8, 0, 0, 0, m.horizonY + 8, pal.skyGrad);

  // 2. Sun or Moon
  const sx = m.w * pal.sunX;
  const sy = m.horizonY * pal.sunY;
  const sunR = clamp(Math.min(m.w, m.h) * 0.068, 22, 42);

  if (pal.isNight) {
    for (let i = 0; i < 16; i++) {
      const starX = ((i * 97 + 23) % 100) * 0.01 * m.w;
      const starY = ((i * 53 + 11) % 72) * 0.01 * m.horizonY + 12;
      const twinkle = 0.45 + 0.55 * Math.sin(windPhase * 1.4 + i * 1.7);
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
  const cloudShift = wrapScroll(scrollPx * 0.10 + windPhase * 6, cloudPeriod);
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

function drawTwoLoversAndSea(
  ctx: Draw2D,
  m: TrackMetrics,
  fx: LagoonFxState,
  pal: LagoonScenePalette,
  scrollPx: number,
  windPhase: number,
): void {
  'worklet';
  const hz = m.horizonY;

  // Far Guam volcanic ridges (0.25x parallax)
  const ridgePeriod = 540;
  const ridgeShift = wrapScroll(scrollPx * 0.25, ridgePeriod);
  const startX = -ridgeShift - ridgePeriod;
  for (let gx = startX; gx < m.w + ridgePeriod; gx += ridgePeriod) {
    fillPoly6(
      ctx,
      fx.poly6,
      gx, hz + 6,
      gx + 90, hz - 28,
      gx + 195, hz - 44,
      gx + 310, hz - 18,
      gx + 430, hz - 38,
      gx + 540, hz + 6,
      pal.hillFar,
    );
  }

  // Iconic Two Lovers Point (Puntan Dos Amantes) terraced limestone headland
  const cliffPeriod = 680;
  const cliffShift = wrapScroll(scrollPx * 0.25, cliffPeriod);
  const cliffH = clamp(m.h * 0.12, 54, 96);
  for (let cx = -cliffShift - cliffPeriod; cx < m.w + cliffPeriod; cx += cliffPeriod) {
    const base = cx + 290;
    fillPoly7(
      ctx,
      fx.poly7,
      base - 150, hz + 4,
      base - 88, hz - cliffH * 0.55,
      base - 24, hz - cliffH * 0.88,
      base + 52, hz - cliffH,
      base + 92, hz - cliffH * 0.92,
      base + 108, hz - cliffH * 0.42,
      base + 118, hz + 4,
      pal.cliffRock,
    );
    fillPoly5(
      ctx,
      fx.poly5,
      base + 52, hz - cliffH,
      base + 92, hz - cliffH * 0.92,
      base + 108, hz - cliffH * 0.42,
      base + 118, hz + 4,
      base + 60, hz + 4,
      pal.cliffShade,
    );
    fillPoly7(
      ctx,
      fx.poly7,
      base - 94, hz - cliffH * 0.50,
      base - 26, hz - cliffH * 0.92,
      base + 56, hz - cliffH - 6,
      base + 96, hz - cliffH * 0.92,
      base + 84, hz - cliffH * 0.74,
      base + 20, hz - cliffH * 0.76,
      base - 64, hz - cliffH * 0.42,
      pal.cliffCap,
    );
    fillPoly4(
      ctx,
      fx.poly4,
      base - 230, hz + 4,
      base - 160, hz - cliffH * 0.36,
      base - 78, hz - cliffH * 0.50,
      base - 18, hz + 4,
      pal.hillMid,
    );
  }

  // Turquoise Philippine Sea band
  const seaH = Math.max(36, m.trackTop - hz + 10);
  ctx.fillLinearRect(0, hz, m.w, seaH, 0, hz, 0, m.trackTop + 10, pal.seaGrad);

  // Reef turquoise shallows ribbon near shoreline
  ctx.save();
  ctx.alpha(pal.isNight ? 0.25 : 0.42);
  ctx.fillRect(0, m.trackTop - seaH * 0.28, m.w, seaH * 0.22, '#6CE2D5');
  ctx.restore();

  // Animated shimmering ocean sun-glints
  const glintPeriod = 140;
  const glintShift = wrapScroll(scrollPx * 0.30, glintPeriod);
  ctx.save();
  ctx.alpha(pal.isNight ? 0.32 : 0.48);
  for (let row = 0; row < 4; row++) {
    const gy = hz + 10 + row * (seaH * 0.21);
    const waveBob = Math.sin(windPhase + row * 1.4) * 4;
    for (let x = -glintShift + row * 34; x < m.w + glintPeriod; x += glintPeriod) {
      ctx.fillPill(x + waveBob, gy, 32 + row * 8, 2.6, pal.seaGlint);
    }
  }
  ctx.restore();

  // Rolling white shoreline surf foam along top edge of Lane 0
  const foamPeriod = 84;
  const foamShift = wrapScroll(scrollPx * 0.48, foamPeriod);
  ctx.save();
  ctx.alpha(pal.isNight ? 0.38 : 0.72);
  for (let x = -foamShift - foamPeriod; x < m.w + foamPeriod; x += foamPeriod) {
    const surge = Math.sin(windPhase * 1.6 + x * 0.04) * 2.2;
    ctx.fillPill(x, m.trackTop - 5 + surge, 54, 5, '#FFFDF8');
    ctx.fillPill(x + 38, m.trackTop - 2 - surge * 0.6, 36, 3.5, '#DDF8F5');
  }
  ctx.restore();
}

function drawPalmTree(
  ctx: Draw2D,
  fx: LagoonFxState,
  baseX: number,
  baseY: number,
  height: number,
  lean: number,
  pal: LagoonScenePalette,
  sway: number,
): void {
  'worklet';
  const topX = baseX + lean + sway * 4;
  const topY = baseY - height;
  const midX = baseX + lean * 0.42 + sway * 1.5;
  const midY = baseY - height * 0.52;

  ctx.strokeLine(baseX, baseY, midX, midY, pal.palmTrunk, 7.5);
  ctx.strokeLine(midX, midY, topX, topY, pal.palmTrunk, 5.2);

  for (let i = 0; i < FROND_ANGLES.length; i++) {
    const ang = FROND_ANGLES[i] + sway * 0.08;
    const len = height * (i % 2 === 0 ? 0.50 : 0.42);
    const tipX = topX + Math.cos(ang) * len;
    const tipY = topY + Math.sin(ang) * len + 10;
    const ctrlX = topX + Math.cos(ang - 0.25) * (len * 0.58);
    const ctrlY = topY + Math.sin(ang - 0.25) * (len * 0.58) - 4;
    const underX = topX + Math.cos(ang + 0.18) * (len * 0.52);
    const underY = topY + Math.sin(ang + 0.18) * (len * 0.52) + 5;
    fillPoly4(
      ctx,
      fx.poly4,
      topX, topY,
      ctrlX, ctrlY,
      tipX, tipY,
      underX, underY,
      i % 2 === 0 ? pal.palmFrond : pal.palmFrondLit,
    );
  }
  ctx.fillCircle(topX - 3, topY + 4, 3.6, '#6E4C2E');
  ctx.fillCircle(topX + 4, topY + 5, 3.4, '#5B3D24');
}

function drawMidParallaxCoast(
  ctx: Draw2D,
  m: TrackMetrics,
  fx: LagoonFxState,
  pal: LagoonScenePalette,
  scrollPx: number,
  windPhase: number,
): void {
  'worklet';
  const period = 360;
  const shift = wrapScroll(scrollPx * 0.50, period);
  const shoreY = m.trackTop - 2;
  const sway = Math.sin(windPhase);
  const tallPalmH = clamp(m.h * 0.13, 62, 102);
  const shortPalmH = clamp(m.h * 0.10, 48, 82);
  const farPalmH = clamp(m.h * 0.115, 54, 92);

  for (let x = -shift - period; x < m.w + period; x += period) {
    ctx.fillOval(x + 12, shoreY - 14, 72, 22, pal.hillNear);
    ctx.fillOval(x + 190, shoreY - 12, 84, 20, pal.palmFrond);

    drawPalmTree(ctx, fx, x + 52, shoreY, tallPalmH, -14, pal, sway);
    drawPalmTree(ctx, fx, x + 82, shoreY, shortPalmH, 18, pal, -sway * 0.8);

    // Traditional Guam Latte stone silhouette
    const lx = x + 158;
    fillPoly4(
      ctx,
      fx.poly4,
      lx - 5, shoreY,
      lx - 3.5, shoreY - 22,
      lx + 3.5, shoreY - 22,
      lx + 5, shoreY,
      pal.cliffRock,
    );
    ctx.fillOval(lx - 9, shoreY - 30, 18, 10, pal.cliffRock);

    // Coastal thatched palapa cabana
    const hx = x + 236;
    ctx.fillRect(hx - 24, shoreY - 24, 5, 24, pal.hutWall);
    ctx.fillRect(hx + 19, shoreY - 24, 5, 24, pal.hutWall);
    if (pal.isNight || pal.isFestival) {
      ctx.save();
      ctx.alpha(0.32);
      ctx.fillCircle(hx, shoreY - 16, 18, pal.lampGlow);
      ctx.restore();
    }
    ctx.fillCircle(hx, shoreY - 17, 4, pal.lampGlow);
    fillPoly3(
      ctx,
      fx.poly3,
      hx - 36, shoreY - 21,
      hx, shoreY - 46,
      hx + 36, shoreY - 21,
      pal.hutRoof,
    );
    ctx.strokeLine(hx - 34, shoreY - 21, hx + 34, shoreY - 21, pal.hutWall, 2.5);

    drawPalmTree(ctx, fx, x + 318, shoreY, farPalmH, -10, pal, sway * 0.9);
  }
}

function drawThreeLaneTrack(
  ctx: Draw2D,
  m: TrackMetrics,
  pal: LagoonScenePalette,
  scrollPx: number,
  activeLane: number,
  reduced: boolean,
): void {
  'worklet';
  const top = m.trackTop;
  const bh = m.bandH;

  // --- Lane 0 (Back): Reef-Edge Golden Sand Trail ---
  ctx.fillLinearRect(0, top, m.w, bh, 0, top, 0, top + bh, pal.sandGrad);
  const sandStep = 72;
  const sandShift = wrapScroll(scrollPx, sandStep);
  ctx.save();
  ctx.alpha(0.35);
  for (let x = -sandShift; x < m.w + sandStep; x += sandStep) {
    ctx.fillPill(x + 8, top + bh * 0.34, 26, 3.2, '#FFF5DC');
    ctx.fillCircle(x + 48, top + bh * 0.72, 2.4, pal.plankSeam);
  }
  ctx.restore();

  // --- Lane 1 (Middle): Sunlit Tumon Timber Boardwalk ---
  const l1Top = top + bh;
  ctx.fillRect(0, l1Top, m.w, bh, pal.plankMid);
  ctx.fillRect(0, l1Top - 2.5, m.w, 4.5, pal.curb);
  ctx.fillRect(0, l1Top + 1.5, m.w, 2, pal.accent);

  const plankW = 34;
  const plankShift = wrapScroll(scrollPx, plankW);
  const firstIdx = Math.floor(scrollPx / plankW);
  let idx = 0;
  for (let x = -plankShift; x < m.w + plankW; x += plankW) {
    const boardId = firstIdx + idx;
    idx++;
    const hasPaint = pal.paint.length > 0 && boardId % 5 === 0;
    const tone = hasPaint
      ? pal.paint[Math.abs(boardId) % pal.paint.length]
      : boardId % 3 === 0
        ? pal.plankLit
        : boardId % 3 === 1
          ? pal.plankMid
          : pal.plankShade;
    ctx.fillRect(x, l1Top + 3.5, plankW - 2, bh - 6, tone);
    ctx.fillRect(x + plankW - 2, l1Top + 3.5, 2, bh - 6, pal.plankSeam);
    ctx.fillCircle(x + 6, l1Top + 9, 1.3, pal.plankSeam);
    ctx.fillCircle(x + 6, l1Top + bh - 8, 1.3, pal.plankSeam);
  }

  // --- Lane 2 (Front): Shoreline Coral Promenade ---
  const l2Top = top + bh * 2;
  ctx.fillLinearRect(0, l2Top, m.w, bh, 0, l2Top, 0, l2Top + bh, pal.promenadeGrad);
  ctx.fillRect(0, l2Top - 2.5, m.w, 4.5, pal.curb);
  ctx.fillRect(0, l2Top + 1.5, m.w, 2, pal.accent);

  const tileW = 48;
  const tileShift = wrapScroll(scrollPx, tileW);
  ctx.save();
  ctx.alpha(0.32);
  for (let x = -tileShift; x < m.w + tileW; x += tileW) {
    ctx.strokeLine(x, l2Top + 4, x - 6, l2Top + bh - 2, pal.plankSeam, 1.8);
    ctx.fillPill(x + 12, l2Top + bh * 0.42, 18, 2.5, '#FFF5DC');
  }
  ctx.restore();

  // Active lane subtle luminous guide highlight
  if (!reduced) {
    const activeTop = top + clamp(activeLane, 0, 2) * bh;
    ctx.save();
    ctx.alpha(0.14);
    ctx.fillRect(0, activeTop + 3, m.w, bh - 5, '#FFFDF2');
    ctx.alpha(0.45);
    ctx.fillPill(m.runnerX - 24, activeTop + bh * 0.64 + 6, 48, 4, pal.accent);
    ctx.restore();
  }

  // Lower pier timber apron + pilings below Lane 2
  const skirtTop = m.trackBottom;
  const skirtH = Math.max(24, m.h - skirtTop + 20);
  ctx.fillRect(0, skirtTop, m.w, 6, pal.curb);
  ctx.fillLinearRect(0, skirtTop + 6, m.w, skirtH, 0, skirtTop + 6, 0, m.h + 20, pal.skirtGrad);
  const postStep = 96;
  const postShift = wrapScroll(scrollPx, postStep);
  for (let x = -postShift; x < m.w + postStep; x += postStep) {
    ctx.fillRRect(x, skirtTop + 2, 12, skirtH, 3, pal.plankSeam);
    ctx.fillOval(x + 28, m.h - 24, 34, 16, pal.palmFrond);
    ctx.fillOval(x + 48, m.h - 18, 28, 14, pal.palmFrondLit);
  }
}

function drawElevatedSurface(
  ctx: Draw2D,
  m: TrackMetrics,
  fx: LagoonFxState,
  pal: LagoonScenePalette,
  row: TrailRow,
  z: number,
): void {
  'worklet';
  if (row.surface === 'sand') return;
  const gy = laneGroundY(m, row.shellLane);
  const deckH = verticalLiftPx(m, DECK_HEIGHT, row.shellLane);
  const deckY = gy - deckH;

  const startBehind = row.surface === 'gap' ? RAMP_DEPTH : 0;
  const endBehind = row.length + DECK_TAIL;
  const xStart = trackZToX(m, z - startBehind);
  const xEnd = trackZToX(m, z - endBehind);

  if (xEnd < -80 || xStart > m.w + 120) return;

  if (row.surface === 'ramp') {
    const xFoot = trackZToX(m, z + RAMP_DEPTH);
    const xTop = trackZToX(m, z);
    fillPoly3(ctx, fx.poly3, xFoot, gy, xTop, deckY, xTop, gy, pal.plankShade);
    fillPoly4(ctx, fx.poly4, xFoot, gy, xTop, deckY, xTop, deckY + 9, xFoot + 8, gy, '#FFE08A');
    ctx.strokeLine(xFoot, gy, xTop, deckY, pal.plankSeam, 2.5);
    const midX = (xFoot + xTop) * 0.5;
    const midY = (gy + deckY) * 0.5 + 4;
    ctx.strokeLine(midX - 6, midY + 4, midX + 3, midY - 4, '#FFFDF8', 2.5);
  }

  const deckW = Math.max(8, xEnd - xStart);
  const deckColor =
    row.surface === 'canoe-roof'
      ? '#419EA0'
      : row.surface === 'gap'
        ? '#E6AC65'
        : pal.plankLit;
  const trimColor = row.surface === 'canoe-roof' ? '#FFF2D0' : pal.plankSeam;

  const pilingCount = Math.max(2, Math.floor(deckW / 54) + 1);
  for (let p = 0; p < pilingCount; p++) {
    const px = xStart + 6 + (p / Math.max(1, pilingCount - 1)) * Math.max(0, deckW - 12);
    ctx.fillRect(px - 3, deckY + 8, 6, deckH - 8, pal.curb);
  }

  ctx.save();
  ctx.alpha(0.24);
  ctx.fillPill(xStart, gy - 3, deckW, 6, pal.shade);
  ctx.restore();

  ctx.fillRRect(xStart, deckY, deckW, 11, 3, deckColor);
  ctx.fillRect(xStart + 2, deckY, Math.max(0, deckW - 4), 3, '#FFF5DC');
  ctx.strokeRRect(xStart, deckY, deckW, 11, 3, trimColor, 1.8);
}

function drawCanoeObstacle(
  ctx: Draw2D,
  fx: LagoonFxState,
  xBow: number,
  gy: number,
  hullLen: number,
  lane: number,
  moving: boolean,
  time: number,
  m: TrackMetrics,
  pal: LagoonScenePalette,
): void {
  'worklet';
  const scale = laneDepthScale(lane);
  const len = Math.max(46, hullLen);
  // Sail/mast apex reaches TALL_BLOCK_UNITS (1.55u) above gy — clearly above normal jump (1.0u), below boosted (>1.65u).
  const blockH = verticalLiftPx(m, TALL_BLOCK_UNITS, lane);
  const hullY = gy - 3 * scale;
  const hullTop = hullY - blockH * 0.44;
  const sailTopY = gy - blockH;

  // Turquoise lagoon water channel ribbon under canoe
  ctx.fillPill(xBow - 12, gy - 5 * scale, len + 24, 12 * scale, '#3EC4C6');
  ctx.save();
  ctx.alpha(0.65);
  ctx.fillPill(xBow - 4, gy - 2 * scale, len + 8, 4 * scale, '#D8FAF8');
  ctx.restore();

  // Side-profile traditional Chamorro proa hull
  fillPoly6(
    ctx,
    fx.poly6,
    xBow - 4, hullY - 12 * scale,
    xBow + 10, hullY,
    xBow + len - 10, hullY,
    xBow + len + 4, hullY - 12 * scale,
    xBow + len - 6, hullTop,
    xBow + 8, hullTop,
    moving ? '#D86B4A' : '#B57342',
  );
  ctx.strokeLine(
    xBow + 2,
    (hullY + hullTop) * 0.5,
    xBow + len - 2,
    (hullY + hullTop) * 0.5,
    '#FFF2CE',
    2.8 * scale,
  );

  // Tall lateen sail mast & glowing sail extending cleanly to gy - blockH (1.55u)
  const mastX = xBow + len * 0.44;
  ctx.strokeLine(mastX, hullTop + 3, mastX + 4, sailTopY, '#5A3A28', 3.4 * scale);
  fillPoly3(
    ctx,
    fx.poly3,
    mastX + 4, sailTopY,
    mastX + len * 0.48, sailTopY + blockH * 0.46,
    mastX + 2, hullTop + 2,
    moving ? '#FFF3D4' : '#F4DFB0',
  );
  ctx.strokeLine(
    mastX + 5,
    sailTopY + blockH * 0.30,
    mastX + len * 0.28,
    sailTopY + blockH * 0.42,
    moving ? '#FF7557' : '#2E968E',
    2.8 * scale,
  );

  // Animated white bow wave spray for moving canoes
  if (moving) {
    const bob = Math.sin(time * 16) * 2.5;
    ctx.fillCircle(xBow - 5, hullY - 6 * scale + bob, 5.5 * scale, '#FFFDF8');
    ctx.fillCircle(xBow - 11, hullY - 2 * scale - bob * 0.7, 3.8 * scale, '#CFF8F8');
  }

  ctx.save();
  ctx.alpha(0.22);
  ctx.fillPill(xBow, gy + 3 * scale, len, 5 * scale, pal.shade);
  ctx.restore();
}

function drawHazardActor(
  ctx: Draw2D,
  fx: LagoonFxState,
  kind: HazardKind,
  x: number,
  gy: number,
  lane: number,
  time: number,
  m: TrackMetrics,
  pal: LagoonScenePalette,
): void {
  'worklet';
  const action = HAZARDS[kind];
  const scale = laneDepthScale(lane);

  if (isCanoe(kind)) {
    drawCanoeObstacle(
      ctx,
      fx,
      x,
      gy,
      CANOE_DEPTH * m.pxPerZ,
      lane,
      kind === 'moving-canoe',
      time,
      m,
      pal,
    );
    return;
  }

  // Ground shadow
  ctx.save();
  ctx.alpha(0.28);
  ctx.fillOval(x - 20 * scale, gy - 4 * scale, 40 * scale, 9 * scale, pal.shade);
  ctx.restore();

  if (action === 'jump') {
    // Low compact obstacles sized around engine's 0.42u jump threshold -> clearly jumpable at 1.0u!
    const jumpUnitPx = verticalLiftPx(m, JUMP_CLEARANCE_UNITS, lane);
    if (kind === 'log') {
      const w = 34 * scale, h = Math.max(18 * scale, jumpUnitPx * 1.02);
      ctx.fillRRect(x - w / 2, gy - h, w, h, 8 * scale, '#8C5835');
      ctx.fillOval(x - w / 2 + 2, gy - h + 2, 12 * scale, h - 4, '#DFB47E');
      ctx.strokeCircle(x - w / 2 + 8 * scale, gy - h / 2, 4 * scale, '#8C5835', 1.4);
      ctx.strokeLine(x - 2, gy - h + 6, x + w * 0.34, gy - h + 6, '#B87C4E', 2);
      ctx.fillOval(x + 2, gy - h - 3 * scale, 12 * scale, 6 * scale, '#55A866');
    } else if (kind === 'crate') {
      const sz = Math.max(22 * scale, jumpUnitPx * 1.12);
      ctx.fillRRect(x - sz / 2, gy - sz, sz, sz, 4 * scale, '#D89B54');
      ctx.strokeRRect(x - sz / 2, gy - sz, sz, sz, 4 * scale, '#6E4524', 2.2);
      ctx.strokeLine(x - sz / 2 + 3, gy - sz + 3, x + sz / 2 - 3, gy - 3, '#8F5B31', 2.2);
      ctx.strokeLine(x + sz / 2 - 3, gy - sz + 3, x - sz / 2 + 3, gy - 3, '#8F5B31', 2.2);
      ctx.fillRect(x - sz / 2 + 2, gy - sz + 2, sz - 4, 3.5, '#F9D697');
    } else if (kind === 'cooler') {
      const w = 32 * scale, h = Math.max(20 * scale, jumpUnitPx * 1.08);
      ctx.fillRRect(x - w / 2, gy - h, w, h, 5 * scale, '#38A8A6');
      ctx.fillRRect(x - w / 2 - 1, gy - h - 2, w + 2, 8 * scale, 4 * scale, '#FFFDF8');
      ctx.strokeRRect(x - w / 2, gy - h, w, h, 5 * scale, '#225961', 2);
      ctx.fillRect(x - 4 * scale, gy - h + 8 * scale, 8 * scale, 5 * scale, '#FF7D5C');
    } else if (kind === 'coconut') {
      const r = Math.max(11 * scale, jumpUnitPx * 0.54);
      const cy = gy - r;
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(-time * 9);
      ctx.fillCircle(0, 0, r, '#6E452B');
      ctx.fillCircle(-3 * scale, -3 * scale, r * 0.65, '#8C5B3A');
      ctx.fillCircle(4 * scale, -2 * scale, 2.5 * scale, '#3D2418');
      ctx.fillCircle(2 * scale, 4 * scale, 2.5 * scale, '#3D2418');
      ctx.strokeCircle(0, 0, r, '#3D2418', 1.8);
      ctx.restore();
    } else {
      const bob = Math.abs(Math.sin(time * 14)) * 3 * scale;
      const cy = gy - 12 * scale - bob;
      ctx.strokeLine(x - 14 * scale, cy + 5, x - 19 * scale, gy - 1, '#B83D2E', 2.2);
      ctx.strokeLine(x - 8 * scale, cy + 6, x - 11 * scale, gy - 1, '#B83D2E', 2.2);
      ctx.strokeLine(x + 8 * scale, cy + 6, x + 11 * scale, gy - 1, '#B83D2E', 2.2);
      ctx.strokeLine(x + 14 * scale, cy + 5, x + 19 * scale, gy - 1, '#B83D2E', 2.2);
      ctx.fillOval(x - 15 * scale, cy - 9 * scale, 30 * scale, 18 * scale, '#E8573E');
      ctx.fillOval(x - 9 * scale, cy - 6 * scale, 18 * scale, 8 * scale, '#FF8468');
      const snap = Math.sin(time * 12) * 3;
      ctx.fillCircle(x - 14 * scale, cy - 10 * scale + snap, 5 * scale, '#E8573E');
      ctx.fillCircle(x + 14 * scale, cy - 10 * scale - snap, 5 * scale, '#E8573E');
      ctx.fillCircle(x - 5 * scale, cy - 10 * scale, 2.8 * scale, '#FFFDF8');
      ctx.fillCircle(x + 5 * scale, cy - 10 * scale, 2.8 * scale, '#FFFDF8');
      ctx.fillCircle(x - 5 * scale, cy - 10 * scale, 1.3 * scale, '#1F2430');
      ctx.fillCircle(x + 5 * scale, cy - 10 * scale, 1.3 * scale, '#1F2430');
    }
    return;
  }

  if (action === 'duck') {
    const totalH = clamp(m.bandH * 0.74, 56, 66) * scale;
    const clearance = totalH * 0.52;
    const span = 21 * scale;
    const barY = gy - totalH;
    const barH = totalH - clearance;

    ctx.fillRRect(x - span, gy - totalH, 6 * scale, totalH, 2.5, '#6C4A32');
    ctx.fillRRect(x + span - 6 * scale, gy - totalH, 6 * scale, totalH, 2.5, '#8B6242');

    const chevY = gy - clearance - 6 * scale + Math.sin(time * 8) * 2;
    ctx.strokeLine(x - 6 * scale, chevY - 4, x, chevY + 2, '#FFE066', 2.4);
    ctx.strokeLine(x + 6 * scale, chevY - 4, x, chevY + 2, '#FFE066', 2.4);

    if (kind === 'net') {
      ctx.fillRRect(x - span - 2, barY, span * 2 + 4, barH * 0.72, 4, '#2E8B92');
      ctx.strokeRRect(x - span - 2, barY, span * 2 + 4, barH * 0.72, 4, '#FFF2CE', 1.8);
      for (let g = -1; g <= 1; g++) {
        ctx.strokeLine(x + g * 10 * scale, barY + 2, x + g * 10 * scale, barY + barH * 0.7, '#A8EBE8', 1.2);
      }
      ctx.strokeLine(x - span, barY + barH * 0.36, x + span, barY + barH * 0.36, '#A8EBE8', 1.2);
    } else if (kind === 'banner') {
      ctx.fillRRect(x - span - 4, barY, span * 2 + 8, 9 * scale, 3, '#D89B54');
      for (let f = 0; f < 4; f++) {
        const fxX = x - span + 3 + f * (span * 0.5);
        const flutter = Math.sin(time * 9 + f) * 3;
        fillPoly3(
          ctx,
          fx.poly3,
          fxX, barY + 8 * scale,
          fxX + span * 0.46, barY + 8 * scale,
          fxX + span * 0.23 + flutter, gy - clearance,
          FLAG_COLORS[f],
        );
      }
    } else if (kind === 'frond') {
      ctx.fillRRect(x - span - 6, barY, span * 2 + 12, barH * 0.68, 12 * scale, '#2F8356');
      ctx.fillOval(x - span - 8, barY + 4, span * 1.4, barH * 0.52, '#4EA86D');
      ctx.fillOval(x - 4, barY + 2, span * 1.4, barH * 0.55, '#3E9661');
    } else {
      ctx.strokeLine(x - span, barY + 12 * scale, x + span, barY + 12 * scale, '#FFF2CE', 3);
      ctx.fillOval(x - 12 * scale, barY + 9 * scale, 10 * scale, 16 * scale, '#F0755A');
      ctx.fillOval(x + 2 * scale, barY + 10 * scale, 10 * scale, 16 * scale, '#F7CE5B');
    }
    return;
  }

  // Tall full-lane obstacles ('rock' | 'wall'): derived directly from engine's 1.65u clearance rule!
  // Solid blocking top sits at TALL_BLOCK_UNITS (1.55u) — visibly ABOVE normal jump apex (1.0u),
  // while decorative crests stay <= TALL_CREST_UNITS (1.60u) so boosted jumps (> 1.65u) visibly clear!
  const tallH = verticalLiftPx(m, TALL_BLOCK_UNITS, lane);
  const crestExtra = verticalLiftPx(m, TALL_CREST_UNITS - TALL_BLOCK_UNITS, lane);
  if (kind === 'rock') {
    const rw = 40 * scale;
    fillPoly6(
      ctx,
      fx.poly6,
      x - rw * 0.52, gy,
      x - rw * 0.44, gy - tallH * 0.65,
      x - rw * 0.14, gy - tallH,
      x + rw * 0.26, gy - tallH * 0.94,
      x + rw * 0.52, gy - tallH * 0.44,
      x + rw * 0.48, gy,
      '#7C838E',
    );
    fillPoly5(
      ctx,
      fx.poly5,
      x - rw * 0.14, gy - tallH,
      x + rw * 0.26, gy - tallH * 0.94,
      x + rw * 0.52, gy - tallH * 0.44,
      x + rw * 0.48, gy,
      x + rw * 0.04, gy,
      '#58606E',
    );
    // Moss cap stays within TALL_CREST_UNITS (1.60u)
    ctx.fillOval(x - rw * 0.28, gy - tallH - crestExtra, rw * 0.56, 12 * scale, '#4EA168');
  } else {
    // Tall carved bamboo/tiki harbor barrier wall spanning TALL_BLOCK_UNITS up to TALL_CREST_UNITS
    const ww = 34 * scale;
    const bodyH = tallH * 0.90;
    const capH = tallH * 0.10 + crestExtra;
    ctx.fillRRect(x - ww / 2, gy - bodyH, ww, bodyH, 5 * scale, '#A56840');
    ctx.strokeRRect(x - ww / 2, gy - bodyH, ww, bodyH, 5 * scale, '#4F3020', 2.4);
    ctx.fillRect(x - ww / 2 + 2, gy - bodyH * 0.80, ww - 4, 11 * scale, '#E85E47');
    ctx.fillRect(x - ww / 2 + 2, gy - bodyH * 0.48, ww - 4, 11 * scale, '#FFF2CE');
    // Tiki top finial capped cleanly at gy - (tallH + crestExtra)
    ctx.fillRRect(x - ww * 0.36, gy - bodyH - capH, ww * 0.72, capH + 3, 4, '#C98A54');
    ctx.fillCircle(x - 4 * scale, gy - bodyH - capH * 0.5, 2 * scale, '#FFFDF8');
    ctx.fillCircle(x + 4 * scale, gy - bodyH - capH * 0.5, 2 * scale, '#FFFDF8');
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
  const bob = Math.sin(time * 6 + x * 0.05) * 3.5;
  const cy = y + bob;
  const r = 11 * scale;

  ctx.save();
  ctx.alpha(0.32 + 0.14 * Math.sin(time * 8 + x));
  ctx.fillCircle(x, cy, r * 1.55, '#FFE066');
  ctx.restore();

  ctx.fillCircle(x, cy, r, '#F5B835');
  ctx.fillOval(x - r * 0.72, cy - r * 0.66, r * 1.44, r * 1.15, '#FFE078');
  ctx.strokeCircle(x, cy, r, '#8C591E', 1.8);
  ctx.strokeLine(x, cy + r * 0.65, x - r * 0.45, cy - r * 0.45, '#B57924', 1.3);
  ctx.strokeLine(x, cy + r * 0.65, x, cy - r * 0.62, '#B57924', 1.3);
  ctx.strokeLine(x, cy + r * 0.65, x + r * 0.45, cy - r * 0.45, '#B57924', 1.3);
  ctx.fillCircle(x - r * 0.3, cy - r * 0.3, 2.4 * scale, '#FFFDF8');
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

function drawLearningGate(
  ctx: Draw2D,
  x: number,
  gy: number,
  scale: number,
  value: number,
  aligned: boolean,
  laneIdx: number,
  m: TrackMetrics,
  pal: LagoonScenePalette,
): void {
  'worklet';
  const postH = clamp(m.bandH * 0.42, 28, 38) * scale;
  const badgeR = clamp(m.bandH * 0.25, 17, 22) * scale;
  const fill = BADGE_COLORS[laneIdx % 3];

  ctx.save();
  ctx.alpha(0.24);
  ctx.fillOval(x - 18 * scale, gy - 4 * scale, 36 * scale, 8 * scale, pal.shade);
  ctx.restore();

  ctx.fillRRect(x - 4 * scale, gy - postH, 8 * scale, postH, 3, '#7C5133');

  if (aligned) {
    ctx.save();
    ctx.alpha(0.42);
    ctx.fillCircle(x, gy - postH + 4, badgeR + 8 * scale, '#FFF3B0');
    ctx.restore();
  }

  ctx.fillRRect(
    x - badgeR,
    gy - postH - badgeR + 4,
    badgeR * 2,
    badgeR * 2,
    12 * scale,
    fill,
  );
  ctx.strokeRRect(
    x - badgeR,
    gy - postH - badgeR + 4,
    badgeR * 2,
    badgeR * 2,
    12 * scale,
    aligned ? '#FFFDF8' : '#2C3D58',
    aligned ? 3.2 : 2.2,
  );
  const inner = badgeR - 5 * scale;
  ctx.fillRRect(
    x - inner,
    gy - postH - inner + 4,
    inner * 2,
    inner * 2,
    8 * scale,
    '#FFFDF8',
  );
  const label = value >= 0 && value < SMALL_NUM_LABELS.length ? SMALL_NUM_LABELS[value] : String(value);
  ctx.fillText(
    label,
    x,
    gy - postH + 12 * scale,
    Math.round(21 * scale),
    '#1F3047',
    'center',
  );
}

/** Expressive articulated side-view Islander runner (facing RIGHT!) + Kite + Power Auras. */
function drawSideViewIslander(
  ctx: Draw2D,
  s: RunState,
  poseLane: number,
  totalH: number,
  time: number,
  fx: LagoonFxState,
  m: TrackMetrics,
  pal: LagoonScenePalette,
  outfit: RunnerOutfitPalette,
  reduced: boolean,
): void {
  'worklet';
  const scale = laneDepthScale(poseLane);
  const groundY = laneGroundY(m, poseLane);
  const liftPx = verticalLiftPx(m, totalH, poseLane);
  const rx = m.runnerX;
  const ry = groundY - liftPx;

  // 1. Ground shadow ALWAYS planted on runner's lane floor, shrinking smoothly with height!
  const shadowScale = 1 / (1 + totalH * 0.45);
  ctx.save();
  ctx.alpha(clamp(0.36 * shadowScale, 0.08, 0.38));
  ctx.fillOval(
    rx - 22 * scale * shadowScale,
    groundY - 4.5 * scale * shadowScale,
    44 * scale * shadowScale,
    10 * scale * shadowScale,
    pal.shade,
  );
  ctx.restore();

  const invulnAlpha =
    s.lives.invulnerable > 0 && !reduced
      ? 0.55 + 0.45 * Math.sin(time * 28)
      : s.lives.invulnerable > 0
        ? 0.72
        : 1;

  let scaleX = 1;
  let scaleY = 1;
  let leanRad = 0.14 + clamp((runSpeed(s) - 0.42) * 0.25, 0, 0.12);
  let laneHop = 0;

  if (!reduced && s.status === 'playing') {
    if (s.laneTime > 0 && s.jump <= 0 && !s.fastDrop) {
      const lt = Math.sin(Math.PI * (1 - s.laneTime / LANE_SECONDS));
      laneHop = -5 * lt * lt;
    }
    if (s.jump > 0) {
      const launchAge = Math.max(0, s.jumpDuration - s.jump);
      const stretch = Math.max(0, 1 - launchAge / 0.10) ** 2;
      scaleX = 1 - 0.12 * stretch;
      scaleY = 1 + 0.15 * stretch;
      const jumpFrac = 1 - s.jump / s.jumpDuration;
      leanRad = lerp(-0.18, 0.26, jumpFrac);
    } else if (s.landing > 0) {
      const lAge = 0.13 - s.landing;
      const squash = Math.cos(lAge * 36) * (s.landing / 0.13) ** 2;
      scaleX = 1 + 0.18 * squash;
      scaleY = 1 - 0.18 * squash;
    } else if (s.fastDrop) {
      scaleX = 1.08;
      scaleY = 0.90;
      leanRad = 0.45;
    } else if (s.cooldown > 0) {
      leanRad = -0.26;
    }
  }

  const isAirborne = s.jump > 0 || s.kite > 0 || totalH > 0.08;
  const isRolling = s.duck > 0 && !s.fastDrop;
  const strideBounce =
    !isAirborne && !isRolling && s.status === 'playing' && !reduced
      ? Math.abs(Math.sin(fx.gaitPhase)) * 4.5 * scale
      : 0;

  ctx.save();
  ctx.alpha(invulnAlpha);

  // 2. Kite-Glide Canopy unfolding overhead (during kite power or spring-sandals boosts!)
  const showKite = s.kite > 0 || (s.jump > 0 && s.jumpDuration > JUMP_SECONDS);
  if (showKite) {
    const kiteX = rx + 8 * scale;
    const kiteY = ry - 86 * scale + Math.sin(fx.windPhase * 2.4) * 3;
    const handX = rx + 10 * scale;
    const handY = ry - 44 * scale;

    ctx.strokeLine(handX - 5 * scale, handY, kiteX - 16 * scale, kiteY + 8 * scale, '#FFF5D6', 1.6);
    ctx.strokeLine(handX + 3 * scale, handY, kiteX + 14 * scale, kiteY + 8 * scale, '#FFF5D6', 1.6);

    const tailWave = Math.sin(fx.windPhase * 5) * 6;
    ctx.strokeLine(
      kiteX - 24 * scale,
      kiteY + 4 * scale,
      kiteX - 50 * scale,
      kiteY + 12 * scale + tailWave,
      '#FF8364',
      2.6,
    );
    ctx.fillCircle(kiteX - 36 * scale, kiteY + 8 * scale + tailWave * 0.5, 3.2 * scale, '#FFE066');
    ctx.fillCircle(kiteX - 48 * scale, kiteY + 11 * scale + tailWave, 3.2 * scale, '#6ED6D6');

    fillPoly4(
      ctx,
      fx.poly4,
      kiteX - 26 * scale, kiteY + 4 * scale,
      kiteX + 4 * scale, kiteY - 14 * scale,
      kiteX + 30 * scale, kiteY - 2 * scale,
      kiteX + 2 * scale, kiteY + 14 * scale,
      outfit.kiteA,
    );
    fillPoly3(
      ctx,
      fx.poly3,
      kiteX - 26 * scale, kiteY + 4 * scale,
      kiteX + 4 * scale, kiteY - 14 * scale,
      kiteX + 2 * scale, kiteY + 14 * scale,
      outfit.kiteB,
    );
    ctx.strokeLine(kiteX - 26 * scale, kiteY + 4 * scale, kiteX + 30 * scale, kiteY - 2 * scale, '#FFF4D0', 2);
    ctx.strokeLine(kiteX + 4 * scale, kiteY - 14 * scale, kiteX + 2 * scale, kiteY + 14 * scale, '#FFF4D0', 2);
  }

  // 3. Active Power Auras
  if (s.shield) {
    ctx.save();
    ctx.alpha(0.24);
    ctx.fillCircle(rx, ry - 28 * scale, 34 * scale, '#96F0A8');
    ctx.alpha(0.85);
    ctx.strokeCircle(rx, ry - 28 * scale, 34 * scale, '#D8FFD8', 2.6);
    ctx.restore();
  }
  if (s.magnet > 0) {
    ctx.save();
    ctx.alpha(0.55);
    ctx.strokeCircle(rx + 6 * scale, ry - 28 * scale, (28 + Math.sin(time * 10) * 4) * scale, '#9EF7ED', 2.4);
    ctx.restore();
  }

  // 4. Runner Root Transform anchored at feet!
  ctx.translate(rx, ry + laneHop - strideBounce);
  ctx.scale(scale * scaleX, scale * scaleY);

  if (isRolling) {
    const rollProgress = 1 - s.duck / SLIDE_SECONDS;
    const spin = reduced ? 0 : rollProgress * Math.PI * 4;
    ctx.save();
    ctx.translate(0, -14);
    ctx.rotate(spin);
    ctx.fillCircle(0, 0, 14, outfit.shirt);
    ctx.fillOval(-11, -11, 22, 11, outfit.shorts);
    ctx.fillCircle(6, -5, 7.5, outfit.skin);
    ctx.fillCircle(3, -8, 6.5, outfit.hair);
    ctx.strokeCircle(0, 0, 14, '#2E3440', 2);
    ctx.strokeCircle(0, 0, 17, '#FFF2CE', 1.8);
    ctx.restore();
    ctx.restore();
    return;
  }

  const phase = fx.gaitPhase;
  const legSwing = isAirborne ? (s.fastDrop ? 0.9 : 0.75) : Math.sin(phase) * 0.85;
  const backLegSwing = isAirborne ? (s.fastDrop ? -0.7 : -0.55) : Math.sin(phase + Math.PI) * 0.85;
  const armSwing = isAirborne ? -0.95 : Math.sin(phase + Math.PI) * 0.85;
  const frontArmSwing = isAirborne ? -0.65 : Math.sin(phase) * 0.85;

  const hipY = -24;
  const shoulderY = -43;

  // Back Arm
  ctx.save();
  ctx.translate(1, shoulderY);
  ctx.rotate(showKite ? -2.2 : armSwing + leanRad * 0.5);
  ctx.strokeLine(0, 0, 0, 13, outfit.skinShade, 4.8);
  ctx.fillCircle(0, 14, 3.2, outfit.skinShade);
  ctx.restore();

  // Back Leg
  ctx.save();
  ctx.translate(-2, hipY);
  ctx.rotate(backLegSwing);
  const backKneeY = 12;
  const backShinBend = isAirborne ? 0.65 : Math.max(0, -backLegSwing * 0.7);
  ctx.strokeLine(0, 0, 0, backKneeY, outfit.skinShade, 5.8);
  ctx.translate(0, backKneeY);
  ctx.rotate(backShinBend);
  ctx.strokeLine(0, 0, 0, 11, outfit.skinShade, 5.2);
  ctx.fillPill(-3, 9, 12, 5.5, s.sandals > 0 ? '#FFE066' : '#E0D6C0');
  ctx.restore();

  // Torso
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(leanRad);

  ctx.fillRRect(-8, -5, 16, 11, 4, outfit.shorts);
  ctx.fillRRect(-8.5, -23, 17, 20, 5.5, outfit.shirt);
  ctx.fillRRect(-4, -21, 9, 16, 3.5, outfit.trim);
  ctx.fillRRect(-6, -21, 10, 15, 3, outfit.shirt);
  if (outfit.hat === 'star') {
    ctx.fillCircle(2, -13, 3.5, outfit.trim);
  }
  ctx.strokeRRect(-8.5, -23, 17, 20, 5.5, '#2E3440', 1.6);

  // Head (facing RIGHT)
  const headY = -33;
  const streamWave = Math.sin(fx.windPhase * 4.5 + phase * 0.5) * 3.5;
  fillPoly4(
    ctx,
    fx.poly4,
    -6, headY - 2,
    -20, headY - 6 + streamWave,
    -23, headY + 1 + streamWave,
    -7, headY + 3,
    outfit.hair,
  );
  ctx.strokeLine(-6, headY - 3, -18, headY - 1 - streamWave * 0.8, outfit.bandana, 3.2);

  ctx.fillCircle(1, headY, 10.2, outfit.skin);
  ctx.fillOval(-9.5, headY - 11.2, 20.5, 11, outfit.hair);
  ctx.fillRRect(-9, headY - 6, 19.5, 3.8, 1.8, outfit.bandana);

  if (outfit.hat === 'sunhat') {
    ctx.fillOval(-13, headY - 10, 28, 6.5, '#F4CC70');
    ctx.fillRRect(-7, headY - 16, 16, 8, 4, '#E8B852');
    ctx.fillRect(-7, headY - 10, 16, 2.5, '#E86E55');
  } else if (outfit.hat === 'goggles') {
    ctx.fillCircle(7.5, headY - 4.5, 3.8, '#8CF0E8');
    ctx.strokeCircle(7.5, headY - 4.5, 3.8, '#2C4952', 1.5);
  } else if (outfit.hat === 'star') {
    ctx.fillCircle(7, headY - 5, 3.2, '#FFE066');
  }

  ctx.fillCircle(6.2, headY - 1, 1.9, '#232836');
  ctx.fillCircle(6.8, headY - 1.6, 0.7, '#FFFDF8');
  ctx.strokeLine(5.8, headY + 4.2, 9.2, headY + 3.2, '#7D4A38', 1.4);

  if (s.cooldown > 0 || s.lives.hearts === 0) {
    const orbit = time * 8;
    ctx.fillCircle(Math.cos(orbit) * 11, headY - 15, 2.6, '#FFE066');
    ctx.fillCircle(Math.cos(orbit + Math.PI) * 11, headY - 15, 2.6, '#FFFDF8');
  }
  ctx.restore();

  // Front Leg
  ctx.save();
  ctx.translate(2, hipY);
  ctx.rotate(legSwing);
  const frontKneeY = 12;
  const frontShinBend = isAirborne ? 0.85 : Math.max(0, -legSwing * 0.65);
  ctx.strokeLine(0, 0, 0, frontKneeY, outfit.skin, 6);
  ctx.translate(0, frontKneeY);
  ctx.rotate(frontShinBend);
  ctx.strokeLine(0, 0, 0, 11, outfit.skin, 5.4);
  ctx.fillPill(-3, 9, 13, 6, s.sandals > 0 ? '#FFE26A' : outfit.shoe);
  ctx.strokeLine(-2, 14, 9, 14, '#2E3440', 1.6);
  ctx.restore();

  // Front Arm
  ctx.save();
  ctx.translate(2, shoulderY);
  ctx.rotate(showKite ? -2.0 : frontArmSwing + leanRad * 0.4);
  ctx.strokeLine(0, 0, 0, 13.5, outfit.skin, 5);
  ctx.fillCircle(0, 14.5, 3.4, outfit.skin);
  ctx.restore();

  ctx.restore();
}

function drawSpeedLinesAndPopups(
  ctx: Draw2D,
  s: RunState,
  travel: number,
  fx: LagoonFxState,
  m: TrackMetrics,
  reduced: boolean,
): void {
  'worklet';
  if (!reduced && s.status === 'playing') {
    const spd = runSpeed(s);
    const intensity = clamp(
      (spd - 0.42) * 1.4 + (s.kite > 0 ? 0.45 : 0) + (s.sandals > 0 ? 0.25 : 0),
      0.08,
      0.65,
    );
    ctx.save();
    ctx.alpha(intensity * 0.45);
    const streakPeriod = m.w + 180;
    for (let i = 0; i < 6; i++) {
      const sx =
        m.w -
        wrapScroll(travel * m.pxPerZ * (1.35 + (i % 3) * 0.25) + i * 163, streakPeriod);
      const sy = m.horizonY * 0.35 + i * ((m.trackBottom - m.horizonY * 0.35) / 6);
      const len = 36 + (i % 3) * 24;
      ctx.strokeLine(sx, sy, sx + len, sy, '#FFFDF5', 1.8);
    }
    ctx.restore();
  }

  for (let i = 0; i < fx.popups.length; i++) {
    const pop = fx.popups[i];
    if (pop.life <= 0) continue;
    const t = 1 - pop.life / pop.duration;
    const alpha = clamp(pop.life / (pop.duration * 0.45), 0, 1);
    const py = pop.y - (reduced ? 0 : t * 26);
    ctx.save();
    ctx.alpha(alpha);
    ctx.fillPill(pop.x - 22, py - 15, 44, 20, '#23344A');
    ctx.fillText(pop.text, pop.x, py, 13, pop.color, 'center');
    ctx.restore();
  }
}

function drawRowEntitiesOnLane(
  ctx: Draw2D,
  prev: RunState,
  curr: RunState,
  alpha: number,
  poseLane: number,
  runnerH: number,
  time: number,
  fx: LagoonFxState,
  m: TrackMetrics,
  pal: LagoonScenePalette,
  lane: number,
  learn: boolean,
): void {
  'worklet';
  const gy = laneGroundY(m, lane);
  const scale = laneDepthScale(lane);

  // 1. Elevated surfaces belonging to this lane first
  if (!learn) {
    for (let i = 0; i < curr.rows.length; i++) {
      const row = curr.rows[i];
      if (row.shellLane === lane && row.surface !== 'sand') {
        const rz = interpolatedRowZ(prev, curr, i, alpha);
        drawElevatedSurface(ctx, m, fx, pal, row, rz);
      }
    }
  }

  // 2. Obstacles, learning gates, shells, and power-up rings belonging to this lane
  for (let i = 0; i < curr.rows.length; i++) {
    const row = curr.rows[i];
    const rz = interpolatedRowZ(prev, curr, i, alpha);
    if (rz < -1.1 || rz > 1.75) continue;

    if (learn) {
      const gx = trackZToX(m, rz);
      if (gx >= -60 && gx <= m.w + 60) {
        const aligned = !row.passed && Math.round(poseLane) === lane;
        drawLearningGate(ctx, gx, gy, scale, row.fact.choices[lane], aligned, lane, m, pal);
      }
      continue;
    }

    // Primary obstacle (may be a crossing crab!)
    const obsLane = obstacleLane(row, time);
    if (Math.round(obsLane) === lane) {
      const ox = trackZToX(m, rz);
      if (ox >= -140 && ox <= m.w + 120) {
        const base = surfaceProfile(row, 0, obsLane);
        const oy = laneGroundY(m, obsLane) - verticalLiftPx(m, base, obsLane);
        drawHazardActor(ctx, fx, row.kind, ox, oy, obsLane, time, m, pal);
      }
    }

    // Second obstacle
    if (row.second === lane) {
      const ox = trackZToX(m, rz);
      if (ox >= -140 && ox <= m.w + 120) {
        const base = surfaceProfile(row, 0, lane);
        const oy = gy - verticalLiftPx(m, base, lane);
        drawHazardActor(ctx, fx, row.secondKind, ox, oy, lane, time, m, pal);
      }
    }

    // Optional third obstacle on shellLane
    if (row.third && row.shellLane === lane) {
      const ox = trackZToX(m, rz);
      if (ox >= -140 && ox <= m.w + 120) {
        const base = surfaceProfile(row, 0, lane);
        const oy = gy - verticalLiftPx(m, base, lane);
        drawHazardActor(ctx, fx, row.kind, ox, oy, lane, time, m, pal);
      }
    }

    // Glowing golden shells (3 per row along shellLane)
    if (row.shellLane === lane) {
      for (let c = 0; c < 3; c++) {
        const bit = 1 << c;
        if (row.shellTaken & bit) continue;
        const sz = rz + c * 0.07;
        const sxRaw = trackZToX(m, sz);
        if (sxRaw < -40 || sxRaw > m.w + 40) continue;
        const syRaw = gy - verticalLiftPx(m, shellHeight(row, c), lane) - 18 * scale;
        let sx = sxRaw;
        let sy = syRaw;
        if (curr.magnet > 0 && sz > 0.65 && sz < 1.05) {
          const pull = clamp((sz - 0.65) / 0.35, 0, 1) ** 2;
          sx = lerp(sxRaw, m.runnerX, pull * 0.85);
          sy = lerp(syRaw, laneGroundY(m, poseLane) - verticalLiftPx(m, runnerH, poseLane) - 24, pull * 0.85);
        }
        drawGoldenShell(ctx, sx, sy, scale, time);
      }

      // Power-up ring
      if (row.power !== 'none' && !row.powerDone) {
        const pz = rz + 0.23;
        const px = trackZToX(m, pz);
        if (px >= -50 && px <= m.w + 50) {
          const py = gy - 32 * scale;
          drawPowerRing(ctx, fx, row.power, px, py, scale, time);
        }
      }
    }
  }
}

/**
 * Master zero-allocation pure-worklet entry point for the 120 Hz 2D side-scrolling Guam GPU canvas.
 * Smoothly interpolates `prev -> curr` by `alpha` (snapped to 1 during hitstop/terminal freeze).
 */
export function drawLagoon2DFrame(
  ctx: Draw2D,
  w: number,
  h: number,
  curr: RunState,
  fx: LagoonFxState,
  pal: LagoonScenePalette,
  outfit: RunnerOutfitPalette,
  reduced: boolean,
  prev: RunState = curr,
  alpha = 1,
): void {
  'worklet';
  const m = syncTrackMetrics(fx.metrics, w, h);
  const frozen = fx.hitstop.remaining > 0 || curr.status !== 'playing' || prev === curr;
  const a = frozen ? 1 : clamp(alpha, 0, 1);

  const travel = interpolatedTravel(prev, curr, a);
  const time = a >= 1 || curr.time < prev.time ? curr.time : lerp(prev.time, curr.time, a);
  const poseLane = a >= 1 ? curr.poseLane : lerp(prev.poseLane, curr.poseLane, a);
  const runnerH = a >= 1 ? runnerHeight(curr) : lerp(runnerHeight(prev), runnerHeight(curr), a);

  const scrollPx = travel * m.pxPerZ;
  const learn = runLearning(curr);

  ctx.save();
  ctx.clipRect(0, 0, m.w, m.h);

  const zoom = fx.camZoom.value;
  const shakeX = fx.shake.x;
  const shakeY = fx.shake.y;
  const camLiftY = fx.camY.value;

  if (Math.abs(zoom - 1) > 0.0005 || shakeX !== 0 || shakeY !== 0 || camLiftY !== 0) {
    ctx.translate(m.w * 0.5 + shakeX, m.h * 0.5 + shakeY + camLiftY);
    ctx.scale(zoom, zoom);
    ctx.translate(-m.w * 0.5, -m.h * 0.5);
  }

  // 1. Sky, Sun/Moon, Clouds (0.10x)
  drawSkyAndCelestial(ctx, m, pal, scrollPx, fx.windPhase);

  // 2. Two Lovers Point Headland + Turquoise Philippine Sea (0.25x)
  drawTwoLoversAndSea(ctx, m, fx, pal, scrollPx, fx.windPhase);

  // 3. Palm Grove, Latte Stones & Coastal Cabanas (0.50x)
  drawMidParallaxCoast(ctx, m, fx, pal, scrollPx, fx.windPhase);

  // 4. Three Crisp Depth-Sorted Side-View Track Lanes (1.0x)
  drawThreeLaneTrack(ctx, m, pal, scrollPx, curr.lane, reduced);

  // 5. Back-to-Front Depth-Sorted Lanes & Articulated Side-View Runner
  const runnerBand = poseLane < 0.5 ? 0 : poseLane < 1.5 ? 1 : 2;
  for (let lane = 0; lane < 3; lane++) {
    drawRowEntitiesOnLane(ctx, prev, curr, a, poseLane, runnerH, time, fx, m, pal, lane, learn);
    if (lane === runnerBand) {
      drawSideViewIslander(ctx, curr, poseLane, runnerH, time, fx, m, pal, outfit, reduced);
    }
  }

  // 6. GPU Particles
  drawParticles(ctx, fx.particles);

  // 7. Speed Wind Streaks & Floating Score Popups
  drawSpeedLinesAndPopups(ctx, curr, travel, fx, m, reduced);

  // 8. Rain ambience if Rain world or Rain atmosphere
  if (pal.isRain && !reduced) {
    ctx.save();
    ctx.alpha(0.28);
    const dropPeriod = 140;
    const dropShift = wrapScroll(time * 420, dropPeriod);
    for (let i = 0; i < 18; i++) {
      const dx = ((i * 67 + 19) % Math.max(100, Math.floor(m.w))) + 4;
      const dy = wrapScroll(i * 59 + dropShift, m.h + 40) - 20;
      ctx.strokeLine(dx, dy, dx - 6, dy + 16, '#D9F2F7', 1.4);
    }
    ctx.restore();
  }

  ctx.restore();
}
