/**
 * Test helpers for the flight engine: a simple pilot that flies like a careful child, and drivers
 * that feed taps at given times with time cut into steps in different ways.
 */
import { flightEngine, flightIn, flightView, type FlightInput, type FlightState, type FlightView } from "../../src/arcade/games/fruit-bat-flight/flight/engine";
import { TICKS_PER_SECOND } from "../../src/arcade/games/fruit-bat-flight/flight/tuning";
import { fixedCourse, type CourseTree, type TrailPoint } from "../../src/arcade/games/fruit-bat-flight/flight/course";
import { flightLevel, sunsetForest, type FlightLevel } from "../../src/arcade/games/fruit-bat-flight/flight/levels";

export const tick = { type: "tick" } as const;
export const tap = { type: "tap" } as const;
export const FRAME = 1 / 60;

export type Engine = {
  step: (s: FlightState, input: FlightInput, dt: number) => FlightState;
  reduce: (s: FlightState, input: FlightInput) => FlightState;
  view: (s: FlightState) => FlightView;
  validate?: (v: unknown) => v is FlightState;
};
export const real: Engine = { step: flightEngine.step!, reduce: flightEngine.reduce, view: flightView, validate: flightEngine.validate };

/** Aim for the middle of the next opening, a little low, and lift when below it and not rising. */
export function wantsTap(v: FlightView, aim = -0.03): boolean {
  if (!v.next) return false;
  const target = v.next.mid + aim;
  return v.y < target && v.vy <= 0.05;
}

/** Fly to the end with the pilot, one tap per frame at most, from any state. */
export function pilot(s: FlightState, engine: Engine = real, opts: { maxSeconds?: number; onState?: (s: FlightState) => void; taps?: number[] } = {}) {
  const frames = Math.round((opts.maxSeconds ?? 600) / FRAME);
  for (let f = 0; f < frames && !["cleared", "over", "stopped"].includes(s.phase); f++) {
    if (s.phase === "start" || s.phase === "hover" || s.phase === "ready" || (s.phase === "fly" && wantsTap(engine.view(s)))) {
      opts.taps?.push(s.time);
      s = engine.reduce(s, tap);
      opts.onState?.(s);
    }
    s = engine.step(s, tick, FRAME);
    opts.onState?.(s);
  }
  return s;
}

/** Taps at flying-clock ticks, then `after` more seconds; time cut into steps by `cut`. */
export function replay(s: FlightState, taps: readonly number[], cut: (seconds: number) => number[], after = 2, engine: Engine = real) {
  const to = (target: number) => {
    while (s.time + (s.phase === "count" ? s.count : 0) < target && (s.phase === "fly" || s.phase === "count")) {
      const before = s.time;
      for (const dt of cut((target - s.time) / TICKS_PER_SECOND)) s = engine.step(s, tick, dt);
      if (s.time === before) break;
    }
  };
  for (const t of taps) {
    to(t);
    if (s.phase === "start" || s.phase === "hover" || s.phase === "fly") s = engine.reduce(s, tap);
  }
  for (const dt of cut(after)) s = engine.step(s, tick, dt);
  return s;
}

/** Steps of exactly `seconds`, at most a second each. */
export const exact = (seconds: number) => {
  const out: number[] = [];
  for (let left = seconds; left > 1e-12; left -= 1) out.push(Math.min(1, left));
  return out;
};
/** Frames at `hz`, with a short last one. */
export const frames = (hz: number) => (seconds: number) => {
  const out: number[] = [];
  let n = Math.floor(seconds * hz + 1e-9);
  while (n-- > 0) out.push(1 / hz);
  const rest = seconds - out.length / hz;
  if (rest > 1e-12) out.push(rest);
  return out;
};
/** Uneven steps from a fixed list, summing to `seconds`. */
export const ragged = (seconds: number) => {
  const pattern = [0.0031, 0.017, 0.0004, 0.041, 0.0111, 0.0663, 0.00009, 0.029];
  const out: number[] = [];
  let left = seconds,
    i = 0;
  while (left > 1e-12) {
    const dt = Math.min(left, pattern[i++ % pattern.length]);
    out.push(dt);
    left -= dt;
  }
  return out;
};
/** A state with the remainder rounded, for comparing flights cut differently. */
export const canonical = (s: FlightState) => JSON.stringify({ ...s, carry: Math.round(s.carry * 1e6) });

export const W11 = flightLevel("w1-1")!;
/** Still trees in a row, W1-1's pace: `mids` sets each opening's middle. */
export function row(mids: readonly number[], opts: { first?: number; spacing?: number; open?: number; width?: number } = {}): CourseTree[] {
  const first = opts.first ?? 0.85,
    spacing = opts.spacing ?? 0.4;
  return mids.map((mid, i) => ({ x: first + i * spacing, width: opts.width ?? 0.08, mid, open: opts.open ?? 0.38, drift: null, breathe: null }));
}
/** An engine over hand-built trees and trails, as a level of `target` trees (W1-1's pace). */
export function onCourse(trees: readonly CourseTree[], target: number, trails: readonly (readonly TrailPoint[] | null)[] = []) {
  const level: FlightLevel = { ...W11, target, fruitGoal: Math.ceil(target * 0.85) };
  const e = flightIn(fixedCourse(trees, sunsetForest(0), trails), level);
  return { ...e, level, engine: e as Engine };
}
/** Step frame by frame (1/60 s) until `until` holds, or `seconds` pass. */
export function run(e: Engine, s: FlightState, until: (s: FlightState) => boolean, seconds = 60, each?: (s: FlightState) => void) {
  for (let f = 0; f < seconds / FRAME && !until(s); f++) {
    s = e.step(s, tick, FRAME);
    each?.(s);
  }
  return s;
}
/** Step one tick at a time until `until` holds. */
export function ticksUntil(e: Engine, s: FlightState, until: (s: FlightState) => boolean, max = 240 * 60) {
  for (let i = 0; i < max && !until(s); i++) s = e.step(s, tick, 1 / TICKS_PER_SECOND);
  return s;
}

/**
 * Fly tick by tick, tapping whenever `wants` says so (and always from a hover), until `until`
 * holds. Returns every state and the flying-clock ticks of every tap.
 */
export function drive(e: Engine, s: FlightState, wants: (s: FlightState) => boolean, until: (s: FlightState) => boolean, maxTicks = 240 * 120) {
  const states: FlightState[] = [s],
    taps: number[] = [];
  for (let i = 0; i < maxTicks && !until(s) && !["cleared", "over", "stopped"].includes(s.phase); i++) {
    if (s.phase === "start" || s.phase === "hover" || (s.phase === "fly" && wants(s))) {
      taps.push(s.time);
      s = e.reduce(s, tap);
      states.push(s);
    }
    s = e.step(s, tick, 1 / TICKS_PER_SECOND);
    states.push(s);
  }
  return { s, states, taps };
}
/** Hold near a height: lift whenever below it and not rising. */
export const holdAt = (y: number) => (s: FlightState) => s.y < y && s.vy <= 0;
/** Fly through the next opening like the pilot, except that the trees in `crash` are flown into. */
export const through =
  (e: Engine, crash: ReadonlySet<number> = new Set()) =>
  (s: FlightState) => {
    const v = e.view(s);
    if (v.next && crash.has(v.next.index) && v.next.mark === "ahead") return false;
    return wantsTap(v);
  };
