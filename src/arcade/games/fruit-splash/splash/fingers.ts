/**
 * Every finger on the lagoon, as the rules see it (spec-fruit-splash: "Trail and cut", "Pausing"; design note §1,
 * rules 3–5, 7 and 9). Fingers live in the engine's state, so the main seam covers them and they are checked like
 * every other part of it.
 *
 * - Up to four fingers hold a slot, in touchdown order. A fifth touchdown is ignored until it lifts, even if a slot
 *   frees meanwhile.
 * - A finger keeps its `anchor` (where it touched down, or where it rests), whether it is `cutting`, its touchdown
 *   tick, and a trace of its last 0.2 s: one entry per engine tick, its latest position on that tick, with the last
 *   entry before the window standing for where it was at the window's start.
 * - Rest is one test for every finger, run on every sample and on every tick, because a still finger on a phone
 *   sends no samples. A finger rests when it has been down at least 0.2 s and every point of its last 0.2 s is less
 *   than 0.02 H from its latest position. While it rests, its anchor is its latest position and it does not cut.
 * - Before its first rest, a finger starts cutting once a sample lies 0.02 H or more from its touchdown point, and its
 *   first cut segment runs from there. Leaving a rest starts cutting at once, from where it last rested.
 * - A touchdown while the round is frozen (paused, waiting for the tap or counting down), the resuming tap included,
 *   is stale: it never cuts until it lifts.
 */
import { distance, type Point } from './cut';
import { MAX_FINGERS, REST_DISTANCE, REST_TICKS } from './tuning';

/** Where a finger was on one engine tick. */
export type TracePoint = { t: number; x: number; y: number };
export type Finger = {
  /** The touch or pointer id the surface gave it. */
  id: number;
  /** Put down while the round was frozen: it never cuts until it lifts. */
  stale: boolean;
  /** Its touchdown tick. */
  down: number;
  /** Its latest position. */
  x: number;
  y: number;
  /** Where it touched down, or where it rests. */
  ax: number;
  ay: number;
  cutting: boolean;
  resting: boolean;
  /** Its swipe: set at touchdown and again when cutting starts after a rest. */
  swipe: number;
  /** Its last 0.2 s, oldest first: at most 49 entries at 240 Hz. */
  trace: TracePoint[];
};
/** The fingers' part of the engine's state. */
export type Hands = {
  fingers: Finger[];
  /** Touches that came down while four fingers were already down: ignored until they lift. */
  ignored: number[];
  /** The next swipe id. */
  nextSwipe: number;
};
/** One cut segment from a sample, with the finger and swipe that made it. */
export type Stroke = { readonly from: Point; readonly to: Point; readonly finger: number; readonly swipe: number };

/** The most entries a trace holds: one per tick of the window, and the one before it. */
export const MAX_TRACE = REST_TICKS + 1;
/** The most ignored touches kept; a device has no more fingers than this. */
export const MAX_IGNORED = 16;

export const emptyHands = (): Hands => ({ fingers: [], ignored: [], nextSwipe: 0 });

/** Keeps the trace to the last 0.2 s, plus the last entry before it as the window's start. */
function prune(f: Finger, tick: number) {
  const start = tick - REST_TICKS;
  let drop = 0;
  while (drop + 1 < f.trace.length && f.trace[drop + 1].t <= start) drop++;
  if (drop) f.trace.splice(0, drop);
}

/** The rest test: down at least 0.2 s, and every point of its last 0.2 s less than 0.02 H from where it is now. */
export function rests(f: Finger, tick: number): boolean {
  if (tick - f.down < REST_TICKS) return false;
  for (const p of f.trace) if (distance(p, f) >= REST_DISTANCE) return false;
  return true;
}

function settle(f: Finger) {
  f.resting = true;
  f.cutting = false;
  f.ax = f.x;
  f.ay = f.y;
}

/** A touchdown. A frozen round makes it stale. Answers false when it is ignored (a fifth finger, or an id already down). */
export function touchDown(h: Hands, id: number, x: number, y: number, tick: number, frozen: boolean): boolean {
  if (h.fingers.some(f => f.id === id) || h.ignored.includes(id)) return false;
  if (h.fingers.length >= MAX_FINGERS) {
    if (h.ignored.length < MAX_IGNORED) h.ignored.push(id);
    return false;
  }
  h.fingers.push({ id, stale: frozen, down: tick, x, y, ax: x, ay: y, cutting: false, resting: false, swipe: h.nextSwipe++, trace: [{ t: tick, x, y }] });
  return true;
}

/**
 * A finger's new sample at `tick`. Returns the segment it cuts along, or null when it doesn't cut: a stale finger,
 * a resting one, or one that hasn't yet moved 0.02 H from where it touched down.
 */
export function touchMove(h: Hands, id: number, x: number, y: number, tick: number): Stroke | null {
  const f = h.fingers.find(g => g.id === id);
  if (!f) return null;
  const from = { x: f.x, y: f.y };
  f.x = x;
  f.y = y;
  const last = f.trace[f.trace.length - 1];
  if (last && last.t === tick) {
    last.x = x;
    last.y = y;
  } else f.trace.push({ t: tick, x, y });
  prune(f, tick);
  if (f.stale) return null;
  const still = rests(f, tick);
  if (f.resting) {
    if (still) {
      f.ax = x;
      f.ay = y;
      return null;
    }
    // Leaving a rest: it has moved 0.02 H from where it rested, so it cuts at once, from there, in a new swipe.
    f.resting = false;
    f.cutting = true;
    f.swipe = h.nextSwipe++;
    return { from: { x: f.ax, y: f.ay }, to: { x, y }, finger: id, swipe: f.swipe };
  }
  if (still) {
    settle(f);
    return null;
  }
  if (f.cutting) return { from, to: { x, y }, finger: id, swipe: f.swipe };
  if (distance({ x, y }, { x: f.ax, y: f.ay }) >= REST_DISTANCE) {
    f.cutting = true;
    return { from: { x: f.ax, y: f.ay }, to: { x, y }, finger: id, swipe: f.swipe };
  }
  return null;
}

/** A lift or a cancel. */
export function touchUp(h: Hands, id: number) {
  const i = h.fingers.findIndex(f => f.id === id);
  if (i >= 0) h.fingers.splice(i, 1);
  const j = h.ignored.indexOf(id);
  if (j >= 0) h.ignored.splice(j, 1);
}

/** Lifts every finger: the phone flipping, the board going away, and the engine's own pause. Their ids stay dead until they touch down again. */
export function releaseAll(h: Hands) {
  h.fingers.length = 0;
  h.ignored.length = 0;
}

/** One engine tick: a finger that has stayed still for 0.2 s rests now, with no sample to tell it. */
export function restTick(h: Hands, tick: number) {
  for (const f of h.fingers) {
    prune(f, tick);
    if (f.stale) continue;
    if (f.resting) {
      f.ax = f.x;
      f.ay = f.y;
    } else if (rests(f, tick)) settle(f);
  }
}

export const cloneHands = (h: Hands): Hands => ({
  fingers: h.fingers.map(f => ({ ...f, trace: f.trace.map(p => ({ ...p })) })),
  ignored: [...h.ignored],
  nextSwipe: h.nextSwipe,
});
