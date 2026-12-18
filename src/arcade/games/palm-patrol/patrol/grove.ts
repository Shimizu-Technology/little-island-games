/**
 * Where things are in the grove at a moment, as pure functions. The rules, the validator and the view
 * all ask these same questions, so a position can't differ between what a child sees, what the
 * rules use and what is checked.
 */
import type { BeetleKind, PatrolWave, Slot } from "./levels";
import {
  AIM_SLOPE_MAX,
  BEETLE_RX,
  BEETLE_RY,
  BOB,
  BOB_TICKS,
  BREATH_TICKS,
  CROWN_BREATH,
  CROWN_PITCH,
  CROWN_ROWS,
  CROWN_RX,
  CROWN_RY,
  EDGE_HI,
  EDGE_LO,
  FIELD_W,
  FLOOR,
  GLOW_SHARE,
  HELPER_SPEED,
  LOOP,
  MID_X,
  PALM_Y,
  RAIL_MAX,
  RAIL_MIN,
  S_AMP,
  S_WAVE,
  STANDARD_BREATH,
  STANDARD_PITCH,
  STANDARD_ROWS,
  TICKS_PER_SECOND,
  ticksOf,
} from "./tuning";

export type Point = { x: number; y: number };
const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export const rxOf = (kind: BeetleKind) => (kind === "crown" ? CROWN_RX : BEETLE_RX);
export const ryOf = (kind: BeetleKind) => (kind === "crown" ? CROWN_RY : BEETLE_RY);
export const rowsOf = (wave: PatrolWave) => (wave.formation === "crown" ? CROWN_ROWS : STANDARD_ROWS);
const basePitch = (wave: PatrolWave) => (wave.formation === "crown" ? CROWN_PITCH : STANDARD_PITCH);
const breathOf = (wave: PatrolWave) => (wave.formation === "crown" ? CROWN_BREATH : STANDARD_BREATH);
export const minPitch = (wave: PatrolWave) => basePitch(wave) * (1 - breathOf(wave));
export const maxPitch = (wave: PatrolWave) => basePitch(wave) * (1 + breathOf(wave));
/** Column spacing at formation tick `form`: breathing ±12% (Crown ±10%) every 5.85 s. */
export const pitchAt = (wave: PatrolWave, form: number) => basePitch(wave) * (1 + breathOf(wave) * Math.sin((TAU * form) / BREATH_TICKS));
/** Neighbouring beetles bob in opposite phase, ±3 u. */
export const bobAt = (slot: Slot, form: number) => BOB * Math.sin((TAU * form) / BOB_TICKS + ((slot.row + Math.round(slot.col + 8)) % 2 ? Math.PI : 0));

/** A slot's base height: its row's, less any lift that shapes the formation (an arch or a V). Never below its row. */
export const baseYOf = (wave: PatrolWave, slot: Slot) => rowsOf(wave)[slot.row] - (slot.lift ?? 0);
/** A slot's centre: the formation's middle moved by the sway and step-down, the breathing column, and the bob. */
export function slotAt(wave: PatrolWave, slot: Slot, form: number, marchX: number, marchY: number): Point {
  return { x: MID_X + marchX + slot.col * pitchAt(wave, form), y: baseYOf(wave, slot) + marchY + bobAt(slot, form) };
}

/**
 * How far the formation may sway either way while these slots are filled: every outer edge stays
 * inside [10, 350] at any breath.
 */
export function swayBounds(wave: PatrolWave, ids: Iterable<number>): [number, number] {
  const lo = minPitch(wave),
    hi = maxPitch(wave);
  let min = -Infinity,
    max = Infinity;
  for (const id of ids) {
    const slot = wave.slots[id],
      rx = rxOf(slot.kind);
    min = Math.max(min, EDGE_LO + rx - MID_X - Math.min(slot.col * lo, slot.col * hi));
    max = Math.min(max, EDGE_HI - rx - MID_X - Math.max(slot.col * lo, slot.col * hi));
  }
  return [min, max];
}
/** How far the formation may step down while these slots are filled: no living row's base below y = 205. */
export function marchCap(wave: PatrolWave, ids: Iterable<number>): number {
  let low = -Infinity;
  for (const id of ids) low = Math.max(low, baseYOf(wave, wave.slots[id]));
  return low === -Infinity ? 0 : Math.max(0, FLOOR - low);
}

/** The streams a wave swoops in along: each beetle's side, its place in its stream and the stream's size. */
export type Stream = { side: "left" | "right"; index: number; size: number };
const streams = new WeakMap<PatrolWave, Stream[]>();
export function streamsOf(wave: PatrolWave): Stream[] {
  const known = streams.get(wave);
  if (known) return known;
  const sideOf = (s: Slot): "left" | "right" =>
    wave.entry.sides !== "both" ? wave.entry.sides : s.col < 0 || (s.col === 0 && s.row % 2 === 0) ? "left" : "right";
  const ids = wave.slots.map((_, i) => i),
    out: Stream[] = [];
  for (const side of ["left", "right"] as const) {
    const mine = ids
      .filter((i) => sideOf(wave.slots[i]) === side)
      .sort((a, b) => wave.slots[a].row - wave.slots[b].row || (side === "left" ? 1 : -1) * (wave.slots[a].col - wave.slots[b].col) || a - b);
    mine.forEach((id, index) => (out[id] = { side, index, size: mine.length }));
  }
  streams.set(wave, out);
  return out;
}
/** Top arcs fly over the whole entry; side arcs wait out the first third behind the canopy glow. */
const ENTRY_SHAPE = { top: { start: 0, span: 1, flight: 0.5 }, side: { start: GLOW_SHARE, span: 1 - GLOW_SHARE, flight: 0.45 } } as const;
/** Each arc's first two points, on the left; the right side is the mirror image. */
const ARC = { top: [{ x: 110, y: -50 }, { x: 20, y: 200 }], side: [{ x: -50, y: 40 }, { x: 150, y: 0 }] } as const;
/** How far along its arc beetle `id` is, 0 to 1, when the entry is `p` (0 to 1) of the way through. */
export function arcProgress(wave: PatrolWave, id: number, p: number): number {
  const shape = ENTRY_SHAPE[wave.entry.from],
    st = streamsOf(wave)[id],
    start = shape.start + (st.size > 1 ? (st.index * (shape.span - shape.flight)) / (st.size - 1) : 0),
    u = clamp((p - start) / shape.flight, 0, 1);
  return u * u * (3 - 2 * u);
}
/**
 * A beetle swooping in: a curve from the canopy (or off the side) into its slot. Every control point
 * is at y ≤ 200 and the slot at y ≤ 208, so an entering beetle never comes lower than its slot can.
 */
export function entryAt(wave: PatrolWave, id: number, p: number, form: number): Point {
  const slot = wave.slots[id],
    st = streamsOf(wave)[id],
    mirror = (q: { x: number; y: number }) => (st.side === "left" ? q : { x: FIELD_W - q.x, y: q.y }),
    [p0, p1] = ARC[wave.entry.from].map(mirror),
    p2 = { x: MID_X + slot.col * pitchAt(wave, 0), y: 200 },
    p3 = slotAt(wave, slot, form, 0, 0),
    t = arcProgress(wave, id, p),
    a = (1 - t) ** 3,
    b = 3 * (1 - t) ** 2 * t,
    c = 3 * (1 - t) * t * t,
    d = t ** 3;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}
/** The side canopy glows while side arcs wait to come in. */
export function glowAt(wave: PatrolWave, p: number): { left: boolean; right: boolean } {
  const on = wave.entry.from === "side" && p < GLOW_SHARE;
  return { left: on && wave.entry.sides !== "right", right: on && wave.entry.sides !== "left" };
}

/** A telegraph loops outward, away from the formation's middle, unless the beach edge is too near. */
export function telegraphSide(x0: number, middle: number): 1 | -1 {
  const out = x0 >= middle ? 1 : -1;
  return x0 + out * LOOP > RAIL_MAX || x0 + out * LOOP < RAIL_MIN ? (-out as 1 | -1) : out;
}
/** A telegraph `q` (0 to 1) of the way through: up and outward 24 u, then back to where it began. */
export function telegraphAt(x0: number, y0: number, side: number, q: number): Point {
  const lift = Math.sin(Math.PI * q);
  return { x: x0 + side * LOOP * lift, y: y0 - LOOP * lift };
}
/** An aimed dive's drift toward the Islander, fixed when its telegraph ends. */
export const aimSlope = (x0: number, y0: number, launcher: number) => clamp((launcher - x0) / (PALM_Y - y0), -AIM_SLOPE_MAX, AIM_SLOPE_MAX);
/** A dive's x at height y: a straight aimed line, or a gentle S-curve; never homing. */
export const diveX = (x0: number, y0: number, slope: number, side: number, y: number) =>
  clamp(x0 + slope * (y - y0) + side * S_AMP * Math.sin((TAU * (y - y0)) / S_WAVE), RAIL_MIN, RAIL_MAX);
/** Dive speed in u per tick: Helper flies at 0.82 of it. */
export const diveStep = (speed: number, helper: boolean) => (speed * (helper ? HELPER_SPEED : 1)) / TICKS_PER_SECOND;
/** Sway in u per tick. */
export const swayStep = (sway: number, helper: boolean) => (sway * (helper ? HELPER_SPEED : 1)) / TICKS_PER_SECOND;
/** Ticks between dives: Helper spaces them by 1 / 0.82. */
export const diveTicks = (every: number, helper: boolean) => ticksOf(helper ? every / HELPER_SPEED : every);
