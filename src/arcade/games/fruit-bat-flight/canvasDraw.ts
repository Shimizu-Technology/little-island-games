import type { Atmosphere } from "../../../atmosphere/palette";
import { clamp, lerp, rgba, type Draw2D, type Point2D } from "../../../gamekit/draw2d";
import {
  stepHitstop,
  stepShake,
  triggerHitstop,
  triggerShake,
  type Hitstop,
  type Shake,
} from "../../../gamekit/motion";
import {
  burst,
  createParticlePool,
  drawParticles,
  stepParticles,
  type ParticlePool,
} from "../../../gamekit/particles";
import { HIT_SECONDS } from "../../lives";
import type { OutfitId } from "../../progress";
import type { WorldId } from "../../types";
import { FLAP_DURATION } from "./animation";
import { flightGap, flightLearning, type FlightState } from "./engine";
import { BAT_RX, BAT_RY, FLIGHT_H, FLIGHT_W, GROUND, TRUNK_HALF } from "./hull";
import { BAT_X, FRUIT_SIZE, PORTAL_HEIGHTS, PORTAL_SIZE } from "./presentation";

/** Parallax depth ratios: sky clouds, Two Lovers Point cliffs, coastal canopy, and 1:1 Tumon beach sand. */
export const PARALLAX_SKY = 0.12;
export const PARALLAX_CLIFFS = 0.30;
export const PARALLAX_CANOPY = 0.60;
export const PARALLAX_GROUND = 1.00;

/** Authentic Flappy Bird pitch limits in radians: -25° nose-up snap, +90° steep nose-dive. */
export const PITCH_UP = -0.436;
export const PITCH_DIVE = 1.57;
export const HITSTOP_SECONDS = 0.05;

export type FlightViewport = Readonly<{
  scale: number;
  offsetX: number;
  offsetY: number;
  groundY: number;
  groundStripH: number;
}>;

export type PrevGate = { x: number; center: number; phase: number };

export type FlightFx = {
  particles: ParticlePool;
  hitstop: Hitstop;
  shake: Shake;
  flash: number;
  flapAge: number;
  combo: number;
  streakGlow: number;
  scorePopX: number;
  scorePopY: number;
  scorePopGain: number;
  scorePopCombo: number;
  scorePopAge: number;
  tumble: number;
  tumbleY: number;
  tumbleVy: number;
  postClockMs: number;
  prevY: number;
  prevVy: number;
  prevTravel: number;
  prevWing: number;
  prevTime: number;
  prevHover: number;
  prevGates: PrevGate[];
};

export type FlightSceneOptions = Readonly<{
  atmosphere: Atmosphere;
  world: WorldId;
  storm: boolean;
  outfit: OutfitId;
  reduced: boolean;
  debug: boolean;
}>;

const DAY_SKY: readonly string[] = ["#58C5D6", "#9CE0E0", "#E3F2DE", "#FCE8C0"];
const SUNSET_SKY: readonly string[] = ["#5A578B", "#C47B90", "#F39C74", "#FDE09E"];
const NIGHT_SKY: readonly string[] = ["#10193C", "#21315E", "#384E75", "#5B718A"];

const DAY_WATER: readonly string[] = ["#2A949A", "#4CC2BD", "#85DDD0"];
const SUNSET_WATER: readonly string[] = ["#7D5A7E", "#C4847A", "#E9B583"];
const NIGHT_WATER: readonly string[] = ["#162749", "#1F3B5C", "#2E5470"];

const DAY_SAND: readonly string[] = ["#ECC484", "#D8A25B", "#BC8242"];
const SUNSET_SAND: readonly string[] = ["#D99F64", "#BD7C47", "#945934"];
const NIGHT_SAND: readonly string[] = ["#6E6059", "#554947", "#3D3538"];

const TRUNK_DAY: readonly string[] = ["#734938", "#A97151", "#D49E72", "#8E5A42", "#5A3528"];
const TRUNK_NIGHT: readonly string[] = ["#3A2B36", "#59434F", "#7A6067", "#4D3944", "#2D202A"];

const CAP_DAY: readonly string[] = ["#23604B", "#3E936C", "#71CA91", "#2F7A5B", "#1A4A3A"];
const CAP_NIGHT: readonly string[] = ["#1A413B", "#2C6356", "#468974", "#214F46", "#13302D"];

const PORTAL_FILLS: readonly string[] = ["#FFF0B8", "#C8F3EE", "#EED6FA"];
const PORTAL_RIMS: readonly string[] = ["#D69838", "#2B9186", "#8B5BB3"];

const STAR_X: readonly number[] = [0.08, 0.19, 0.31, 0.44, 0.56, 0.68, 0.79, 0.91, 0.14, 0.38, 0.62, 0.85];
const STAR_Y: readonly number[] = [0.06, 0.14, 0.08, 0.19, 0.05, 0.16, 0.09, 0.18, 0.24, 0.27, 0.22, 0.28];

/** Allocate once outside the frame loop so 120fps frames stay allocation-free. */
export function createFlightFx(initial: FlightState, seed = 1): FlightFx {
  "worklet";
  const prevGates: PrevGate[] = [];
  for (let i = 0; i < initial.gates.length; i++) {
    const g = initial.gates[i];
    prevGates.push({ x: g.x, center: g.center, phase: g.phase });
  }
  return {
    particles: createParticlePool(80, seed || 1),
    hitstop: { remaining: 0 },
    shake: { remaining: 0, duration: 0.24, strength: 0, x: 0, y: 0 },
    flash: 0,
    flapAge: 0,
    combo: 0,
    streakGlow: 0,
    scorePopX: 0,
    scorePopY: 0,
    scorePopGain: 0,
    scorePopCombo: 0,
    scorePopAge: 1,
    tumble: 0,
    tumbleY: 0,
    tumbleVy: 0,
    postClockMs: 0,
    prevY: initial.y,
    prevVy: initial.vy,
    prevTravel: initial.travel,
    prevWing: initial.wing,
    prevTime: initial.time,
    prevHover: initial.hover,
    prevGates,
  };
}

/** Map logical arena (390×650 playable) cleanly onto any phone or tablet with a thick Tumon beach floor. */
export function computeFlightViewport(w: number, h: number): FlightViewport {
  "worklet";
  const safeW = Math.max(1, w);
  const safeH = Math.max(1, h);
  const groundStripH = clamp(safeH * 0.115, 52, 92);
  const playableH = Math.max(120, safeH - groundStripH);
  const scale = Math.min(safeW / FLIGHT_W, playableH / GROUND);
  const offsetX = (safeW - FLIGHT_W * scale) / 2;
  const offsetY = playableH - GROUND * scale;
  return { scale, offsetX, offsetY, groundY: playableH, groundStripH };
}

/**
 * Authentic Flappy Bird pitch curve:
 * - Instant snap to -25° (-0.436 rad) on flap
 * - Hold nose-up through the rise and apex while velocity is upward/near-zero
 * - Smooth accelerating quadratic nose-dive toward +90° (+1.57 rad) during steep fall
 */
export function flightVisualPitch(
  vy: number,
  secondsSinceFlap: number,
  waiting: boolean,
  status: FlightState["status"],
  feedback: number,
  reduced: boolean,
  tumble = 0,
): number {
  "worklet";
  if (status === "cleared") return reduced ? 0 : -0.22;
  if (status === "bumped") {
    return reduced ? 0.45 : lerp(0.25, PITCH_DIVE, clamp(tumble * 1.4, 0, 1));
  }
  if (waiting) return 0;
  const wobble = !reduced && feedback > 0 ? Math.sin((0.45 - feedback) * 35) * feedback * 0.28 : 0;
  if (secondsSinceFlap <= 0.11) return PITCH_UP + wobble;
  // Hold nose-up through climb and apex; dive accelerates smoothly once past apex or downward velocity builds.
  const tTime = clamp((secondsSinceFlap - 0.34) / 0.50, 0, 1);
  const tVel = clamp((vy - 0.05) / 1.0, 0, 1);
  const diveT = Math.max(tTime * tTime, tVel * tVel);
  return clamp(PITCH_UP + (PITCH_DIVE - PITCH_UP) * diveT + wobble, PITCH_UP - 0.12, PITCH_DIVE);
}

/** Snapshot pre-step state for smooth 120fps interpolation. */
export function snapshotFlightPrev(fx: FlightFx, s: FlightState) {
  "worklet";
  fx.prevY = s.y;
  fx.prevVy = s.vy;
  fx.prevTravel = s.travel;
  fx.prevWing = s.wing;
  fx.prevTime = s.time;
  fx.prevHover = s.hover;
  for (let i = 0; i < s.gates.length; i++) {
    const g = s.gates[i];
    if (i < fx.prevGates.length) {
      fx.prevGates[i].x = g.x;
      fx.prevGates[i].center = g.center;
      fx.prevGates[i].phase = g.phase;
    } else {
      fx.prevGates.push({ x: g.x, center: g.center, phase: g.phase });
    }
  }
}

/** Flush interpolation history on discrete snaps (flap, respawn, gate recycle) for 0-frame input latency. */
export function reconcileFlightPrev(fx: FlightFx, before: FlightState, after: FlightState) {
  "worklet";
  if (
    after.command !== before.command ||
    after.lives.hit !== before.lives.hit ||
    after.waiting !== before.waiting
  ) {
    fx.prevY = after.y;
    fx.prevVy = after.vy;
  }
  for (let i = 0; i < after.gates.length && i < fx.prevGates.length; i++) {
    if (after.gates[i].phase !== before.gates[i].phase) {
      fx.prevGates[i].x = after.gates[i].x;
      fx.prevGates[i].center = after.gates[i].center;
      fx.prevGates[i].phase = after.gates[i].phase;
    }
  }
}

/** Advance particles, shake, white flash, score pop, and crash tumble — even while hitstop freezes simulation. */
export function stepFlightFxVisuals(fx: FlightFx, dt: number, reduced: boolean, bumped: boolean) {
  "worklet";
  const h = clamp(dt, 0, 0.05);
  stepParticles(fx.particles, h);
  stepShake(fx.shake, h, reduced);
  fx.flash = Math.max(0, fx.flash - h * 3.4);
  fx.scorePopAge = Math.min(1, fx.scorePopAge + h / 0.56);
  fx.streakGlow = Math.max(0, fx.streakGlow - h * 1.4);
  fx.flapAge = Math.min(4, fx.flapAge + h);
  if (bumped && !reduced && fx.hitstop.remaining <= 0) {
    fx.tumble = Math.min(1, fx.tumble + h / 0.28);
    fx.tumbleVy += 1950 * h;
    fx.tumbleY += fx.tumbleVy * h;
  }
}

/** Advance hitstop timer and return remaining dt available to physics simulation. */
export function advanceFlightHitstop(fx: FlightFx, dt: number): number {
  "worklet";
  return stepHitstop(fx.hitstop, dt);
}

/** Reset combo streak (e.g., on Learning World try-again). */
export function resetFlightCombo(fx: FlightFx) {
  "worklet";
  fx.combo = 0;
  fx.streakGlow = 0;
}

/** Clear post-outcome clock while the fixed-step loop owns timing. */
export function resetFlightPostClock(fx: FlightFx) {
  "worklet";
  fx.postClockMs = 0;
}

/** Keep crash particles, shake, white flash and tumble animating during the 320ms post-outcome hold. */
export function stepFlightPostOutcome(fx: FlightFx, nowMs: number, reduced: boolean, bumped: boolean) {
  "worklet";
  const dt = fx.postClockMs > 0 ? clamp((nowMs - fx.postClockMs) / 1000, 0, 0.05) : 0;
  fx.postClockMs = nowMs;
  if (dt > 0) {
    stepHitstop(fx.hitstop, dt);
    stepFlightFxVisuals(fx, dt, reduced, bumped);
  }
}

/** Emit GPU wing-gust puffs and reset flap pitch timer. */
export function emitFlapFx(fx: FlightFx, yLogical: number, reduced: boolean) {
  "worklet";
  fx.flapAge = 0;
  if (!reduced) {
    burst(fx.particles, "dust", BAT_X - 20, yLogical * FLIGHT_H + 8, 7, "#FFFBF0");
  }
}

/** Emit golden mango juice/sparkle burst and floating score popup, advancing combo streak. */
export function emitAwardFx(
  fx: FlightFx,
  xLogical: number,
  yLogical: number,
  gain: number,
  mango: boolean,
  learn: boolean,
  reduced: boolean,
): number {
  "worklet";
  const comboStep = Math.min(7, fx.combo);
  fx.combo = Math.min(7, fx.combo + 1);
  fx.streakGlow = 1;
  fx.scorePopX = xLogical;
  fx.scorePopY = yLogical;
  fx.scorePopGain = gain;
  fx.scorePopCombo = fx.combo;
  fx.scorePopAge = 0;
  if (!reduced) {
    if (mango) {
      burst(fx.particles, "juice", xLogical, yLogical, 11, "#FFB32C");
      burst(fx.particles, "sparkle", xLogical, yLogical, 9, "#FFF3B0");
    } else if (learn) {
      burst(fx.particles, "sparkle", xLogical, yLogical, 12, "#7AE6D7");
      burst(fx.particles, "sparkle", xLogical, yLogical, 6, "#FFE078");
    } else {
      burst(fx.particles, "sparkle", xLogical, yLogical, 8, "#FFF2B2");
    }
  }
  return comboStep;
}

/** Trigger 50ms hitstop, damped shake, crisp white flash, and feather/leaf particle burst on crash. */
export function emitCrashFx(fx: FlightFx, yLogical: number, fatal: boolean, reduced: boolean) {
  "worklet";
  fx.combo = 0;
  fx.streakGlow = 0;
  triggerHitstop(fx.hitstop, HITSTOP_SECONDS);
  triggerShake(fx.shake, fatal ? 8.5 : 6.5, 0.24);
  fx.flash = reduced ? 0.16 : 0.5;
  if (fatal) {
    fx.tumble = 0;
    fx.tumbleY = 0;
    fx.tumbleVy = -140;
  }
  if (!reduced) {
    const py = yLogical * FLIGHT_H;
    burst(fx.particles, "feather", BAT_X, py, 12, "#754C82");
    burst(fx.particles, "debris", BAT_X + 6, py, 10, "#4B9669");
  }
}

function drawSkyAndClouds(
  ctx: Draw2D,
  w: number,
  groundY: number,
  travelPx: number,
  idlePx: number,
  time: number,
  hover: number,
  mood: "day" | "sunset" | "night",
  storm: boolean,
  reduced: boolean,
) {
  "worklet";
  const skyColors = mood === "night" ? NIGHT_SKY : mood === "sunset" ? SUNSET_SKY : DAY_SKY;
  ctx.fillLinearRect(0, 0, w, groundY + 4, 0, 0, 0, groundY, skyColors);

  // Night stars (twinkle smoothly without any extra timer)
  if (mood === "night") {
    const clock = time + hover;
    for (let i = 0; i < STAR_X.length; i++) {
      const sx = STAR_X[i] * w;
      const sy = STAR_Y[i] * groundY;
      const twinkle = reduced ? 0.78 : 0.45 + 0.45 * Math.sin(clock * 1.4 + i * 1.9);
      const r = i % 3 === 0 ? 2.1 : 1.3;
      ctx.save();
      ctx.alpha(twinkle);
      ctx.fillCircle(sx, sy, r, "#FFF6CC");
      if (i % 3 === 0) {
        ctx.strokeLine(sx - 4.5, sy, sx + 4.5, sy, "#FFF6CC", 1);
        ctx.strokeLine(sx, sy - 4.5, sx, sy + 4.5, "#FFF6CC", 1);
      }
      ctx.restore();
    }
  }

  // Sun or moon glow (distant celestial anchor)
  const orbX = w * 0.78;
  const orbY = mood === "sunset" ? groundY * 0.52 : groundY * 0.19;
  const orbR = mood === "sunset" ? Math.min(w, groundY) * 0.11 : Math.min(w, groundY) * 0.068;
  if (mood === "night") {
    ctx.fillCircle(orbX, orbY, orbR * 2.2, "rgba(220,235,255,0.09)");
    ctx.fillCircle(orbX, orbY, orbR * 1.4, "rgba(235,244,255,0.16)");
    ctx.fillCircle(orbX, orbY, orbR, "#F8F3D8");
    ctx.fillCircle(orbX + orbR * 0.34, orbY - orbR * 0.16, orbR * 0.82, "#1C2A52");
  } else if (mood === "sunset") {
    ctx.fillCircle(orbX, orbY, orbR * 2.3, "rgba(255,212,135,0.16)");
    ctx.fillCircle(orbX, orbY, orbR * 1.5, "rgba(255,222,150,0.28)");
    ctx.fillCircle(orbX, orbY, orbR, "#FFE8A8");
  } else {
    ctx.fillCircle(orbX, orbY, orbR * 2.4, "rgba(255,250,218,0.18)");
    ctx.fillCircle(orbX, orbY, orbR * 1.5, "rgba(255,247,204,0.32)");
    ctx.fillCircle(orbX, orbY, orbR, "#FFF8D4");
  }

  // Layer 1 (0.12x parallax): Trade-wind tropical cumulus clouds
  const tileW = 420;
  const scroll = ((travelPx * PARALLAX_SKY + idlePx) % tileW + tileW) % tileW;
  const cloudFill = mood === "night" ? "rgba(130,152,190,0.22)" : mood === "sunset" ? "rgba(255,228,196,0.52)" : "rgba(255,253,246,0.72)";
  const cloudShade = mood === "night" ? "rgba(84,104,142,0.18)" : mood === "sunset" ? "rgba(232,162,148,0.32)" : "rgba(202,232,235,0.45)";
  const count = Math.ceil(w / tileW) + 2;
  for (let i = -1; i < count; i++) {
    const bx = i * tileW - scroll;
    // Cloud A
    const ax = bx + 48;
    const ay = groundY * 0.15;
    ctx.fillPill(ax, ay + 12, 114, 24, cloudShade);
    ctx.fillOval(ax + 8, ay + 6, 48, 28, cloudFill);
    ctx.fillOval(ax + 34, ay - 6, 56, 38, cloudFill);
    ctx.fillOval(ax + 68, ay + 8, 42, 24, cloudFill);
    ctx.fillPill(ax + 4, ay + 16, 106, 16, cloudFill);

    // Cloud B
    const cx = bx + 245;
    const cy = groundY * 0.28;
    ctx.fillPill(cx, cy + 10, 96, 20, cloudShade);
    ctx.fillOval(cx + 8, cy + 4, 38, 22, cloudFill);
    ctx.fillOval(cx + 28, cy - 5, 48, 30, cloudFill);
    ctx.fillOval(cx + 58, cy + 6, 34, 20, cloudFill);
    ctx.fillPill(cx + 4, cy + 12, 88, 14, cloudFill);
  }

  if (storm) {
    ctx.fillRect(0, 0, w, groundY, "rgba(38,44,78,0.2)");
  }
}

function drawCliffsAndLagoon(
  ctx: Draw2D,
  w: number,
  groundY: number,
  travelPx: number,
  idlePx: number,
  time: number,
  mood: "day" | "sunset" | "night",
  reduced: boolean,
) {
  "worklet";
  // Layer 2 (0.30x parallax): Distant Guam limestone cliffs (Two Lovers Point headland) & Tumon Bay lagoon
  const waterTop = groundY * 0.72;
  const cliffTileW = 480;
  const scroll = ((travelPx * PARALLAX_CLIFFS + idlePx * 0.35) % cliffTileW + cliffTileW) % cliffTileW;
  const farHill = mood === "night" ? "#263B5B" : mood === "sunset" ? "#9C758F" : "#6FB8BA";
  const cliffMain = mood === "night" ? "#1E354E" : mood === "sunset" ? "#7C6479" : "#4E9A92";
  const cliffFace = mood === "night" ? "#344E6B" : mood === "sunset" ? "#BD8A84" : "#8CC9B8";
  const count = Math.ceil(w / cliffTileW) + 2;

  for (let i = -1; i < count; i++) {
    const bx = i * cliffTileW - scroll;
    // Far rolling Guam ridge (Mount Lamlam silhouette)
    const farPts: Point2D[] = [
      { x: bx, y: waterTop + 4 },
      { x: bx + 60, y: waterTop - 36 },
      { x: bx + 135, y: waterTop - 52 },
      { x: bx + 225, y: waterTop - 22 },
      { x: bx + 315, y: waterTop - 44 },
      { x: bx + 410, y: waterTop - 26 },
      { x: bx + cliffTileW + 2, y: waterTop + 4 },
    ];
    ctx.fillPolygon(farPts, farHill);

    // Iconic Two Lovers Point sheer limestone cliff headland
    const headland: Point2D[] = [
      { x: bx + 150, y: waterTop + 4 },
      { x: bx + 168, y: waterTop - 78 },
      { x: bx + 188, y: waterTop - 86 },
      { x: bx + 242, y: waterTop - 82 },
      { x: bx + 286, y: waterTop - 54 },
      { x: bx + 332, y: waterTop - 22 },
      { x: bx + 356, y: waterTop + 4 },
    ];
    ctx.fillPolygon(headland, cliffMain);

    // Sun-kissed limestone cliff face highlight
    const highlight: Point2D[] = [
      { x: bx + 160, y: waterTop + 4 },
      { x: bx + 170, y: waterTop - 76 },
      { x: bx + 190, y: waterTop - 84 },
      { x: bx + 198, y: waterTop - 42 },
      { x: bx + 186, y: waterTop + 4 },
    ];
    ctx.fillPolygon(highlight, cliffFace);
  }

  // Shimmering turquoise Tumon Bay lagoon band
  const waterColors = mood === "night" ? NIGHT_WATER : mood === "sunset" ? SUNSET_WATER : DAY_WATER;
  ctx.fillLinearRect(0, waterTop, w, groundY - waterTop + 4, 0, waterTop, 0, groundY, waterColors);

  // Subtle lagoon shimmer glints
  const glintColor = mood === "night" ? "rgba(180,210,240,0.22)" : mood === "sunset" ? "rgba(255,232,175,0.42)" : "rgba(240,255,252,0.45)";
  const shimmerOffset = reduced ? 0 : Math.sin(time * 2.2) * 8;
  for (let i = -1; i < count; i++) {
    const bx = i * cliffTileW - scroll;
    ctx.fillPill(bx + 42 + shimmerOffset, waterTop + 14, 52, 3.5, glintColor);
    ctx.fillPill(bx + 184 - shimmerOffset * 0.7, waterTop + 28, 68, 4, glintColor);
    ctx.fillPill(bx + 322 + shimmerOffset * 0.5, waterTop + 18, 44, 3, glintColor);
    ctx.fillPill(bx + 110 + shimmerOffset * 0.6, waterTop + 44, 56, 3.5, glintColor);
    ctx.fillPill(bx + 365 - shimmerOffset * 0.5, waterTop + 42, 48, 3.5, glintColor);
  }
}

function drawMidCanopy(
  ctx: Draw2D,
  w: number,
  groundY: number,
  travelPx: number,
  mood: "day" | "sunset" | "night",
) {
  "worklet";
  // Layer 3 (0.60x parallax): Lush coastal palm fronds & mid-ground tropical canopy silhouettes
  const tileW = 260;
  const scroll = ((travelPx * PARALLAX_CANOPY) % tileW + tileW) % tileW;
  const bushBack = mood === "night" ? "#1A3742" : mood === "sunset" ? "#4F6B60" : "#388E6D";
  const bushFront = mood === "night" ? "#234952" : mood === "sunset" ? "#66826E" : "#4BA87A";
  const palmColor = mood === "night" ? "#162E3B" : mood === "sunset" ? "#3D5552" : "#2D775C";
  const count = Math.ceil(w / tileW) + 2;

  for (let i = -1; i < count; i++) {
    const bx = i * tileW - scroll;
    // Soft canopy mounds hugging the shoreline
    ctx.fillOval(bx - 16, groundY - 46, 118, 72, bushBack);
    ctx.fillOval(bx + 76, groundY - 36, 108, 60, bushBack);
    ctx.fillOval(bx + 158, groundY - 50, 126, 78, bushBack);

    ctx.fillOval(bx + 22, groundY - 28, 92, 52, bushFront);
    ctx.fillOval(bx + 128, groundY - 32, 98, 54, bushFront);
    ctx.fillOval(bx + 205, groundY - 24, 78, 46, bushFront);

    // Mid-ground coconut palm silhouette
    const px = bx + 98;
    const py = groundY - 82;
    ctx.strokeLine(px - 6, groundY - 12, px, py + 4, palmColor, 6);
    // Arched palm fronds
    const leftFrond: Point2D[] = [
      { x: px, y: py + 4 },
      { x: px - 24, y: py - 10 },
      { x: px - 44, y: py + 6 },
      { x: px - 22, y: py + 4 },
    ];
    const rightFrond: Point2D[] = [
      { x: px, y: py + 4 },
      { x: px + 26, y: py - 12 },
      { x: px + 46, y: py + 8 },
      { x: px + 22, y: py + 5 },
    ];
    const topFrond: Point2D[] = [
      { x: px, y: py + 4 },
      { x: px - 14, y: py - 24 },
      { x: px + 14, y: py - 22 },
    ];
    ctx.fillPolygon(leftFrond, palmColor);
    ctx.fillPolygon(rightFrond, palmColor);
    ctx.fillPolygon(topFrond, palmColor);
  }
}

function drawTumonGround(
  ctx: Draw2D,
  w: number,
  h: number,
  groundY: number,
  scale: number,
  travelPx: number,
  mood: "day" | "sunset" | "night",
) {
  "worklet";
  // Layer 4 (EXACT 1.00x lock with pipes/scroll speed): Thick golden Tumon beach sand + surf foam
  const stripH = Math.max(24, h - groundY);
  const sandColors = mood === "night" ? NIGHT_SAND : mood === "sunset" ? SUNSET_SAND : DAY_SAND;
  ctx.fillLinearRect(0, groundY, w, stripH, 0, groundY, 0, h, sandColors);

  // Top surf-foam rim + crisp speed-reading chevron band locked 1:1 to travelPx
  const tileW = Math.max(36, 56 * scale);
  const scroll = ((travelPx * PARALLAX_GROUND) % tileW + tileW) % tileW;
  const count = Math.ceil(w / tileW) + 2;

  const waterEdge = mood === "night" ? "#26596E" : mood === "sunset" ? "#3A8D87" : "#25988E";
  const foamColor = mood === "night" ? "#A7C4CE" : "#FFFDF6";
  const trimBg = mood === "night" ? "#3E544C" : mood === "sunset" ? "#6D9969" : "#5AA869";
  const trimStripe = mood === "night" ? "#547263" : mood === "sunset" ? "#89B77B" : "#7ECC7C";
  const borderDark = mood === "night" ? "#242A36" : "#5A3D28";
  const pebbleColor = mood === "night" ? "#453B3C" : "#B87E45";
  const shellColor = mood === "night" ? "#9AA8B5" : "#FFF1D0";

  // Turquoise surf edge
  ctx.fillRect(0, groundY, w, 6, waterEdge);
  // Crisp grass/coastal speed stripe band right beneath surf edge (classic Flappy Bird readability!)
  ctx.fillRect(0, groundY + 6, w, 12, trimBg);

  for (let i = -1; i < count; i++) {
    const bx = i * tileW - scroll;
    // Diagonal bright green/gold chevrons scrolling 1.00x with pipes
    const chevron: Point2D[] = [
      { x: bx + 4, y: groundY + 18 },
      { x: bx + 16, y: groundY + 6 },
      { x: bx + 32, y: groundY + 6 },
      { x: bx + 20, y: groundY + 18 },
    ];
    ctx.fillPolygon(chevron, trimStripe);

    // Surf-foam scallops on the very top lip
    ctx.fillOval(bx, groundY + 1.5, tileW * 0.56, 6.5, foamColor);
    ctx.fillOval(bx + tileW * 0.44, groundY + 2.5, tileW * 0.58, 5.5, foamColor);

    // Scrolling golden beach pebbles, tufts & tiny seashells in the sand below
    ctx.fillOval(bx + tileW * 0.18, groundY + 28, 9, 4.5, pebbleColor);
    ctx.fillOval(bx + tileW * 0.64, groundY + 40, 12, 5, pebbleColor);
    ctx.fillCircle(bx + tileW * 0.44, groundY + 32, 2.8, shellColor);
    // Little sea-grass tuft
    const gx = bx + tileW * 0.82;
    const gy = groundY + 26;
    ctx.strokeLine(gx, gy + 5, gx - 4, gy - 2, trimBg, 2);
    ctx.strokeLine(gx, gy + 5, gx + 4, gy - 1, trimStripe, 2);
  }

  // Crisp top & bottom edge lines separating the speed stripe cleanly from sky and sand
  ctx.fillRect(0, groundY, w, 1.5, borderDark);
  ctx.fillRect(0, groundY + 18, w, 2, borderDark);
}

function drawPalmPipe(
  ctx: Draw2D,
  gateX: number,
  topEdgeY: number,
  bottomEdgeY: number,
  phase: number,
  time: number,
  mood: "day" | "sunset" | "night",
  reduced: boolean,
) {
  "worklet";
  const trunkW = TRUNK_HALF * 2;
  const trunkLeft = gateX - TRUNK_HALF;
  const capW = trunkW + 14;
  const capH = 18;
  const capLeft = gateX - capW / 2;
  const trunkColors = mood === "night" ? TRUNK_NIGHT : TRUNK_DAY;
  const capColors = mood === "night" ? CAP_NIGHT : CAP_DAY;
  const outline = mood === "night" ? "#1C1824" : "#3E261B";
  const ringDark = mood === "night" ? "rgba(20,16,30,0.45)" : "rgba(74,40,24,0.38)";
  const ringLight = mood === "night" ? "rgba(180,160,175,0.22)" : "rgba(255,232,196,0.32)";
  const frondColor = mood === "night" ? "#26574C" : "#449A6E";
  const frondHighlight = mood === "night" ? "#3B7A69" : "#6DC78C";
  const sway = reduced ? 0 : Math.sin(time * 2.8 + phase) * 2.5;

  // --- UPPER PALM TRUNK ---
  const upperShaftH = Math.max(0, topEdgeY - capH + 140);
  if (topEdgeY > -20) {
    // Shaft extends above logical y=0 so tall viewports never show a cut top!
    ctx.fillLinearRect(trunkLeft, -140, trunkW, upperShaftH, trunkLeft, 0, trunkLeft + trunkW, 0, trunkColors);
    // Bamboo/palm trunk segment rings
    for (let ry = topEdgeY - capH - 18; ry > -130; ry -= 26) {
      ctx.fillRect(trunkLeft + 1, ry, trunkW - 2, 3, ringDark);
      ctx.fillRect(trunkLeft + 2, ry + 3, trunkW - 4, 1.5, ringLight);
    }
    ctx.strokeRRect(trunkLeft, -140, trunkW, upperShaftH + 4, 2, outline, 2);

    // Decorative swaying frond tips beside upper lip
    const ufy = topEdgeY - capH + 3;
    ctx.fillPolygon(
      [
        { x: capLeft + 4, y: ufy + 6 },
        { x: capLeft - 14, y: ufy - 4 + sway },
        { x: capLeft - 4, y: ufy - 10 + sway * 0.6 },
        { x: capLeft + 10, y: ufy + 1 },
      ],
      frondColor,
    );
    ctx.fillPolygon(
      [
        { x: capLeft + capW - 4, y: ufy + 6 },
        { x: capLeft + capW + 14, y: ufy - 4 - sway },
        { x: capLeft + capW + 4, y: ufy - 10 - sway * 0.6 },
        { x: capLeft + capW - 10, y: ufy + 1 },
      ],
      frondHighlight,
    );

    // Rounded lip cap aligned flush with collision topEdgeY
    const upperCapY = topEdgeY - capH;
    ctx.fillLinearRect(capLeft, upperCapY, capW, capH, capLeft, upperCapY, capLeft + capW, upperCapY, capColors);
    ctx.fillRect(capLeft + 5, upperCapY + 2.5, 6, capH - 5, "rgba(255,255,240,0.3)");
    ctx.strokeRRect(capLeft, upperCapY, capW, capH, 5, outline, 2.2);
  }

  // --- LOWER PALM TRUNK ---
  const lowerShaftTop = bottomEdgeY + capH - 2;
  const lowerShaftH = Math.max(0, GROUND - lowerShaftTop + 12);
  if (bottomEdgeY < GROUND + 20) {
    ctx.fillLinearRect(trunkLeft, lowerShaftTop, trunkW, lowerShaftH, trunkLeft, 0, trunkLeft + trunkW, 0, trunkColors);
    for (let ry = lowerShaftTop + 16; ry < GROUND + 4; ry += 26) {
      ctx.fillRect(trunkLeft + 1, ry, trunkW - 2, 3, ringDark);
      ctx.fillRect(trunkLeft + 2, ry + 3, trunkW - 4, 1.5, ringLight);
    }
    ctx.strokeRRect(trunkLeft, lowerShaftTop - 2, trunkW, lowerShaftH + 4, 2, outline, 2);

    // Decorative swaying frond tips beside lower lip
    const lfy = bottomEdgeY + capH - 3;
    ctx.fillPolygon(
      [
        { x: capLeft + 4, y: lfy - 6 },
        { x: capLeft - 14, y: lfy + 4 - sway },
        { x: capLeft - 4, y: lfy + 10 - sway * 0.6 },
        { x: capLeft + 10, y: lfy - 1 },
      ],
      frondColor,
    );
    ctx.fillPolygon(
      [
        { x: capLeft + capW - 4, y: lfy - 6 },
        { x: capLeft + capW + 14, y: lfy + 4 + sway },
        { x: capLeft + capW + 4, y: lfy + 10 + sway * 0.6 },
        { x: capLeft + capW - 10, y: lfy - 1 },
      ],
      frondHighlight,
    );

    // Rounded lip cap aligned flush with collision bottomEdgeY
    ctx.fillLinearRect(capLeft, bottomEdgeY, capW, capH, capLeft, bottomEdgeY, capLeft + capW, bottomEdgeY, capColors);
    ctx.fillRect(capLeft + 5, bottomEdgeY + 2.5, 6, capH - 5, "rgba(255,255,240,0.3)");
    ctx.strokeRRect(capLeft, bottomEdgeY, capW, capH, 5, outline, 2.2);
  }
}

function drawMango(ctx: Draw2D, cx: number, cy: number, phase: number, time: number, reduced: boolean) {
  "worklet";
  const pulse = reduced ? 0 : Math.sin(time * 4.2 + phase);
  const y = cy + pulse * 3;
  const s = 1 + pulse * 0.055;
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(s, s);
  // Warm golden aura rings
  ctx.fillCircle(0, 0, 23, "rgba(255,214,98,0.24)");
  ctx.fillCircle(0, 0, 17, "rgba(255,235,158,0.38)");
  // Crisp vector Guam golden mango core (ensures frame-0 visibility before sprite decode)
  ctx.fillOval(-11, -12, 22, 24, "#F8A627");
  ctx.fillOval(-7, -9, 13, 16, "#FFD861");
  ctx.fillOval(0, -4, 9, 12, "rgba(240,98,64,0.45)");
  ctx.fillOval(-5, -8, 5, 7, "rgba(255,253,240,0.75)");
  // Tiny emerald leaf
  ctx.fillPolygon(
    [
      { x: 0, y: -12 },
      { x: 9, y: -17 },
      { x: 11, y: -11 },
      { x: 3, y: -9 },
    ],
    "#3E9D68",
  );
  // Layer illustrated mango sprite cleanly on top once decoded
  ctx.drawImage("mango", -FRUIT_SIZE / 2, -FRUIT_SIZE / 2, FRUIT_SIZE, FRUIT_SIZE, 1);
  ctx.restore();
}

function drawLearningPortals(ctx: Draw2D, gateX: number, choices: readonly number[], time: number, phase: number, reduced: boolean) {
  "worklet";
  const half = PORTAL_SIZE / 2;
  // Subtle vertical thread linking the 3 answer portals
  ctx.strokeLine(gateX, PORTAL_HEIGHTS[0], gateX, PORTAL_HEIGHTS[2], "rgba(255,253,244,0.45)", 3);

  for (let c = 0; c < PORTAL_HEIGHTS.length; c++) {
    const py = PORTAL_HEIGHTS[c] + (reduced ? 0 : Math.sin(time * 3 + phase + c * 1.1) * 2);
    const x = gateX - half;
    const y = py - half;
    // Soft shadow
    ctx.fillRRect(x + 2, y + 4, PORTAL_SIZE, PORTAL_SIZE, 18, "rgba(23,61,58,0.22)");
    // Outer island-teal / colored frame
    ctx.fillRRect(x, y, PORTAL_SIZE, PORTAL_SIZE, 18, PORTAL_RIMS[c]);
    ctx.strokeRRect(x, y, PORTAL_SIZE, PORTAL_SIZE, 18, "#3E2A22", 2);
    // Warm cream inner card
    ctx.fillRRect(x + 5, y + 5, PORTAL_SIZE - 10, PORTAL_SIZE - 10, 13, PORTAL_FILLS[c]);
    ctx.strokeRRect(x + 5, y + 5, PORTAL_SIZE - 10, PORTAL_SIZE - 10, 13, "#FFFDF8", 2);
    // Bold high-contrast numeral
    ctx.fillText(String(choices[c]), gateX, py + 11, 30, "#173D3A", "center");
  }
}

function drawOutfitAccessory(ctx: Draw2D, outfit: OutfitId) {
  "worklet";
  if (outfit === "island") return;
  ctx.save();
  ctx.translate(9, -20);
  if (outfit === "sunhat") {
    ctx.fillOval(-12, -1, 24, 6, "#FFE39A");
    ctx.strokeRRect(-12, -1, 24, 6, 3, "#82573C", 1.2);
    ctx.fillRRect(-7, -9, 14, 9, 5, "#F3C36A");
    ctx.strokeRRect(-7, -9, 14, 9, 5, "#82573C", 1.2);
    ctx.fillRect(-7, -3, 14, 2.5, "#D96B4F");
  } else if (outfit === "explorer") {
    ctx.fillPolygon(
      [
        { x: -11, y: 1 },
        { x: 0, y: -4 },
        { x: 11, y: 1 },
        { x: 8, y: 5 },
        { x: -8, y: 5 },
      ],
      "#6EC7B1",
    );
    ctx.strokeLine(-10, 2, 10, 2, "#245B55", 1.5);
  } else if (outfit === "starlight") {
    ctx.fillPolygon(
      [
        { x: 0, y: -11 },
        { x: 3, y: -4 },
        { x: 10, y: -4 },
        { x: 4.5, y: 0.5 },
        { x: 6.5, y: 7 },
        { x: 0, y: 3.5 },
        { x: -6.5, y: 7 },
        { x: -4.5, y: 0.5 },
        { x: -10, y: -4 },
        { x: -3, y: -4 },
      ],
      "#FFE07D",
    );
  }
  ctx.restore();
}

function drawArticulatedBat(
  ctx: Draw2D,
  x: number,
  y: number,
  pitch: number,
  wingAngle: number,
  kick: number,
  bonked: boolean,
  opacity: number,
  combo: number,
  streakGlow: number,
  outfit: OutfitId,
  reduced: boolean,
  debug: boolean,
) {
  "worklet";
  ctx.save();
  ctx.translate(x, y);
  ctx.alpha(opacity);

  // Warm golden streak aura when on a combo streak!
  if (!reduced && (combo >= 2 || streakGlow > 0.05)) {
    const strength = clamp((combo >= 2 ? 0.14 + Math.min(5, combo - 2) * 0.04 : 0) + streakGlow * 0.22, 0, 0.45);
    ctx.fillCircle(-4, 0, 36 + streakGlow * 6, rgba(255, 214, 96, strength));
    ctx.fillCircle(0, 0, 26, rgba(255, 240, 170, strength * 0.85));
  }

  ctx.rotate(pitch);

  // Flap impulse squash & stretch
  const sx = 1 + kick * 0.14;
  const sy = 1 - kick * 0.11;
  ctx.scale(sx, sy);

  // Gently tuck wings when nose-diving steeply (> 45°)
  const diveTuck = clamp((pitch - 0.7) / 0.85, 0, 1);
  // Map continuous engine wing spring ([-0.95 downstroke, +0.12 glide]) into expressive sweep radians
  const flapSpan = lerp(wingAngle * 1.18, -0.35, diveTuck * 0.65);

  // --- BACK WING (articulated around shoulder; positive angle lifts up, negative sweeps downstroke) ---
  ctx.save();
  ctx.translate(-3, -6);
  ctx.rotate(flapSpan * 0.85 + 0.16);
  const backWing: Point2D[] = [
    { x: 0, y: 0 },
    { x: -14, y: -24 },
    { x: -32, y: -20 },
    { x: -24, y: -6 },
    { x: -18, y: 2 },
    { x: -8, y: 6 },
  ];
  ctx.fillPolygon(backWing, "#4A2E52");
  ctx.strokeLine(0, 0, -14, -23, "#6F486E", 2);
  ctx.strokeLine(-14, -23, -31, -19, "#6F486E", 1.5);
  ctx.restore();

  // --- PLUSH BODY & GOLDEN MANTLE (Mariana Fruit Bat / Fanihi) ---
  // Outer outline shadow
  ctx.fillOval(-22, -16, 44, 34, "#3A2029");
  // Main chestnut-mahogany torso
  ctx.fillOval(-20, -14, 40, 30, "#6A3E43");
  // Warm golden-amber Fanihi neck ruff / mantle
  ctx.fillOval(-8, -14, 24, 22, "#D88E4A");
  ctx.fillOval(-4, -11, 18, 16, "#EBB066");
  // Cute round belly highlight
  ctx.fillOval(-15, -4, 22, 16, "#855255");
  // Tiny tucked feet
  ctx.fillCircle(-15, 13, 3.2, "#4B2A30");
  ctx.fillCircle(-9, 14, 3.2, "#4B2A30");

  // --- HEAD, EARS & EXPRESSIVE FACE ---
  // Left & right pointed fruit-bat ears
  ctx.fillPolygon(
    [
      { x: 2, y: -12 },
      { x: 1, y: -26 },
      { x: 11, y: -15 },
    ],
    "#573138",
  );
  ctx.fillPolygon(
    [
      { x: 3.5, y: -14 },
      { x: 3, y: -22 },
      { x: 9, y: -15.5 },
    ],
    "#F2A39E",
  );
  ctx.fillPolygon(
    [
      { x: 11, y: -13 },
      { x: 16, y: -26 },
      { x: 20, y: -11 },
    ],
    "#573138",
  );
  ctx.fillPolygon(
    [
      { x: 13, y: -14 },
      { x: 15.5, y: -22 },
      { x: 18, y: -13 },
    ],
    "#F2A39E",
  );

  // Rounded head & cute fox-like snout
  ctx.fillCircle(12, -6, 13.5, "#3A2029");
  ctx.fillCircle(12, -6, 12, "#6E4145");
  ctx.fillOval(15, -7, 13, 10, "#845050");
  // Rosy cheek
  ctx.fillOval(11, -2, 6, 4, "rgba(244,148,142,0.5)");
  // Cute nose button
  ctx.fillCircle(26, -3.5, 2.8, "#321B22");
  ctx.fillCircle(25.3, -4.3, 0.9, "#FFD5D0");

  // Expressive eye
  if (bonked) {
    // Dizzy X-eye + startled mouth
    ctx.strokeLine(11, -11, 18, -4, "#FFFDF8", 2.4);
    ctx.strokeLine(18, -11, 11, -4, "#FFFDF8", 2.4);
    ctx.fillCircle(21, 1, 2.8, "#321B22");
  } else {
    ctx.fillCircle(15.5, -8, 5.2, "#FFFDF8");
    const lookY = pitch < -0.1 ? -0.9 : pitch > 0.4 ? 1.1 : 0;
    ctx.fillCircle(16.9, -7.8 + lookY, 3.1, "#1D1624");
    ctx.fillCircle(17.9, -9.2 + lookY, 1.2, "#FFFFFF");
    // Happy little smile
    ctx.strokeLine(19, 0.5, 23, -0.5, "#321B22", 1.6);
  }

  // Optional unlocked cosmetic outfit on head
  drawOutfitAccessory(ctx, outfit);

  // --- FRONT WING (articulated smoothly every frame by continuous `s.wing`) ---
  ctx.save();
  ctx.translate(-5, 0);
  ctx.rotate(flapSpan);
  // Wing membrane polygon (sweeps dynamically from high arched glide to strong downstroke!)
  const frontWing: Point2D[] = [
    { x: 0, y: 0 },
    { x: -12, y: -27 },
    { x: -38, y: -25 },
    { x: -34, y: -6 },
    { x: -24, y: -11 },
    { x: -20, y: 5 },
    { x: -11, y: -2 },
    { x: -6, y: 10 },
  ];
  // Darker membrane rim + rich plum-violet inner membrane
  ctx.fillPolygon(frontWing, "#5B3869");
  const innerWing: Point2D[] = [
    { x: -3, y: -2 },
    { x: -13, y: -22 },
    { x: -33, y: -21 },
    { x: -29, y: -8 },
    { x: -21, y: -12 },
    { x: -18, y: 1 },
    { x: -10, y: -4 },
    { x: -6, y: 6 },
  ];
  ctx.fillPolygon(innerWing, "#774B85");
  // Wing arm bone + finger ribs
  ctx.strokeLine(0, 0, -12, -26, "#A66A56", 3.2);
  ctx.strokeLine(-12, -26, -37, -24, "#A66A56", 2.2);
  ctx.strokeLine(-12, -26, -33, -7, "#8F5A62", 1.4);
  ctx.strokeLine(-12, -26, -20, 4, "#8F5A62", 1.4);
  ctx.restore();

  ctx.restore();

  // Optional debug collision hull ellipse
  if (debug) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(pitch);
    ctx.fillOval(-BAT_RX, -BAT_RY, BAT_RX * 2, BAT_RY * 2, "rgba(114,255,183,0.18)");
    ctx.strokeCircle(0, 0, BAT_RY, "#368658", 1.5);
    ctx.restore();
  }
}

function drawScorePopup(ctx: Draw2D, fx: FlightFx, reduced: boolean) {
  "worklet";
  if (fx.scorePopAge >= 1 || fx.scorePopGain <= 0) return;
  const t = fx.scorePopAge;
  const alpha = clamp((1 - t) * 2.6, 0, 1);
  const rise = reduced ? 0 : (1 - (1 - t) * (1 - t)) * 34;
  const py = clamp(fx.scorePopY - 26 - rise, 20, GROUND - 26);
  const px = clamp(fx.scorePopX, 34, FLIGHT_W - 34);
  const label = fx.scorePopCombo >= 3 ? `+${fx.scorePopGain} ×${fx.scorePopCombo}` : `+${fx.scorePopGain}`;
  const pillW = fx.scorePopCombo >= 3 ? 64 : 42;

  ctx.save();
  ctx.alpha(alpha);
  ctx.fillPill(px - pillW / 2, py - 14, pillW, 26, "#FFF4CC");
  ctx.strokeRRect(px - pillW / 2, py - 14, pillW, 26, 13, "#D6943A", 1.6);
  ctx.fillText(label, px, py + 5, 16, "#744218", "center");
  ctx.restore();
}

/** Master GPU canvas renderer for Fruit Bat Flight: 4-layer Guam parallax, 1:1 sand ground, articulated bat, particles & flash. */
export function drawFlightScene(
  ctx: Draw2D,
  w: number,
  h: number,
  s: FlightState,
  fx: FlightFx,
  interp: number,
  options: FlightSceneOptions,
) {
  "worklet";
  const vp = computeFlightViewport(w, h);
  const { atmosphere, world, storm, outfit, reduced, debug } = options;
  const mood: "day" | "sunset" | "night" =
    atmosphere.timeOfDay === "night"
      ? "night"
      : atmosphere.timeOfDay === "sunset" || storm || world === "w4" || world === "w5" || world === "w6"
        ? "sunset"
        : "day";

  const tInterp = clamp(interp, 0, 1);
  const travel = lerp(fx.prevTravel, s.travel, tInterp);
  const time = lerp(fx.prevTime, s.time, tInterp);
  const hover = lerp(fx.prevHover, s.hover, tInterp);
  const travelPx = travel * FLIGHT_W * vp.scale;
  const idlePx = reduced ? 0 : hover * 18 * vp.scale;

  ctx.save();
  // Apply damped screen shake (zeroed automatically when reduced-motion is enabled)
  if (fx.shake.x !== 0 || fx.shake.y !== 0) {
    ctx.translate(fx.shake.x, fx.shake.y);
  }

  // Layer 1 (0.12x): Tropical Guam sky gradient + sun/moon + trade-wind clouds
  drawSkyAndClouds(ctx, w, vp.groundY, travelPx, idlePx, time, hover, mood, storm, reduced);

  // Layer 2 (0.30x): Distant Guam limestone cliffs (Two Lovers Point) + turquoise lagoon
  drawCliffsAndLagoon(ctx, w, vp.groundY, travelPx, idlePx, time, mood, reduced);

  // Layer 3 (0.60x): Mid-ground lush palm fronds & coastal canopy
  drawMidCanopy(ctx, w, vp.groundY, travelPx, mood);

  // Storm rain streaks in world-space background
  if (storm) {
    const rainShift = reduced ? 0 : (time * 320) % 90;
    const cols = Math.ceil(w / 68) + 2;
    for (let i = 0; i < cols; i++) {
      const rx = i * 68 - (rainShift * 0.45);
      const ry = ((i * 53 + rainShift * 2.2) % Math.max(80, vp.groundY));
      ctx.strokeLine(rx, ry, rx - 8, ry + 18, "rgba(255,253,248,0.34)", 1.5);
    }
  }

  // --- WORLD COORDINATE SPACE (exact match with hull.ts collision coordinates!) ---
  ctx.save();
  ctx.translate(vp.offsetX, vp.offsetY);
  ctx.scale(vp.scale, vp.scale);

  const learn = flightLearning(s);
  const gap = flightGap(s);
  const visibleLeft = -vp.offsetX / vp.scale - 70;
  const visibleRight = (w - vp.offsetX) / vp.scale + 70;

  for (let i = 0; i < s.gates.length; i++) {
    const g = s.gates[i];
    const prev = i < fx.prevGates.length && fx.prevGates[i].phase === g.phase ? fx.prevGates[i] : g;
    const gx = lerp(prev.x, g.x, tInterp);
    const gc = lerp(prev.center, g.center, tInterp);
    const screenX = gx * FLIGHT_W;
    if (screenX < visibleLeft || screenX > visibleRight) continue;

    // Gentle edge fade on extra-wide tablets so gates recycling at x = -0.15 never pop abruptly
    const leftFade = clamp((gx + 0.14) / 0.12, 0, 1);
    const rightFade = clamp((2.1 - gx) / 0.25, 0, 1);
    const gateAlpha = Math.min(leftFade, rightFade);

    ctx.save();
    if (gateAlpha < 1) ctx.alpha(gateAlpha);
    if (!learn) {
      const topEdgeY = (gc - gap / 2) * FLIGHT_H;
      const bottomEdgeY = (gc + gap / 2) * FLIGHT_H;
      drawPalmPipe(ctx, screenX, topEdgeY, bottomEdgeY, g.phase, time, mood, reduced);
      if (g.fruit && !g.passed) {
        drawMango(ctx, screenX, gc * FLIGHT_H, g.phase, time, reduced);
      }
    } else if (!g.passed) {
      drawLearningPortals(ctx, screenX, g.fact.choices, time, g.phase, reduced);
    }
    ctx.restore();
  }

  // Articulated Tavi Fruit Bat
  const batYBase = lerp(fx.prevY, s.y, tInterp) * FLIGHT_H;
  const bob = !reduced && s.waiting ? Math.sin(hover * 4.2) * 4.5 : 0;
  const batY = Math.min(GROUND - 14, batYBase + bob + (s.status === "bumped" ? fx.tumbleY : 0));
  const batVy = lerp(fx.prevVy, s.vy, tInterp);
  const wing = lerp(fx.prevWing, s.wing, tInterp);
  const bonked = s.status === "bumped" || (s.cue === "bump" && s.feedback > 0);
  const age = FLAP_DURATION - s.flap;
  const kick = reduced || bonked || s.flap <= 0 ? 0 : Math.exp(-age * 24) * Math.cos(age * 32);
  const pitch = flightVisualPitch(batVy, fx.flapAge, s.waiting, s.status, s.feedback, reduced, fx.tumble);

  const protectedFlight = s.status === "playing" && !s.waiting && s.lives.invulnerable > 0;
  const blink = Math.floor((HIT_SECONDS - s.lives.invulnerable) * 10) % 2 === 0;
  const batOpacity = protectedFlight ? (reduced ? 0.72 : blink ? 0.45 : 1) : 1;

  drawArticulatedBat(
    ctx,
    BAT_X,
    batY,
    pitch,
    wing,
    kick,
    bonked,
    batOpacity,
    fx.combo,
    fx.streakGlow,
    outfit,
    reduced,
    debug,
  );

  // GPU Particles (wing gusts, golden mango bursts, sparkle trails, crash feathers/leaves)
  drawParticles(ctx, fx.particles);

  // Floating +1 / combo streak score popup
  drawScorePopup(ctx, fx, reduced);

  ctx.restore(); // end world coordinate space

  // Layer 4 (1.00x exact lock with pipes): Thick golden Tumon beach sand + surf-foam ground strip
  drawTumonGround(ctx, w, h, vp.groundY, vp.scale, travelPx, mood);

  // Crisp decaying white impact flash overlay
  if (fx.flash > 0.005) {
    ctx.fillRect(0, 0, w, h, rgba(255, 255, 255, fx.flash));
  }

  ctx.restore();
}
