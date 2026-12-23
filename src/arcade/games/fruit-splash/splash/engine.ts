/**
 * Fruit Splash's pure engine: the arcade's usual seam (create, step, input, result, validate) over one round
 * (spec-fruit-splash; design note §1 and §4). Swipes and time go in, state and the result come out; nothing here
 * knows about screens, React or GL.
 *
 * - Time runs in fixed 240 Hz ticks with a carried remainder, so the same inputs at the same ticks give the same
 *   round however time is cut into steps. Inputs act on the engine's current tick.
 * - Fruit fly in plain arcs (arc.ts) inside the centred band, tossed from the round's seed (tosses.ts).
 * - Fingers and the rest rule live in fingers.ts; cuts are tested along each sample's segment (cut.ts). A fruit
 *   splits on the sample that reaches it, for 1 point. A missed fruit splashes back at no cost.
 * - A level tosses for 60 s; the round ends when the last fruit is down, always cleared, with at least 1 star.
 *   Free Play tosses until Finish.
 * - Pause lifts every finger and freezes the round; resume waits for a tap, then a 3, 2, 1 count of 1.5 s.
 *
 * splash p1.08 is the tracer: single fruit, Helper recorded but not yet changing the arcs (splash p1.10), and no
 * big-splash chains yet (splash p1.09).
 */
import type { ArcadeEngine, ArcadeResult, LevelId } from '../../../types';
import { validLevelId } from '../../../types';
import { objectAt, type SplashObject } from './arc';
import { segmentHits, type Point } from './cut';
import { cloneHands, emptyHands, MAX_IGNORED, MAX_TRACE, releaseAll, restTick, touchDown, touchMove, touchUp, type Hands, type Stroke } from './fingers';
import { splashLevel, splashLevels, TRACER_TOSS_TICKS, type SplashLevel } from './levels';
import { tossFruit } from './tosses';
import {
  APEX, BAND_HALF, COUNT_TICKS, CUT_MARGIN, EVENT_TICKS, FIRST_TOSS_TICKS, MAX_FINGERS, MAX_STEP_SECONDS, PULL, ROUND_TICKS, SIDEWAYS, SIZE,
  TICK_SLACK, TICKS_PER_SECOND,
} from './tuning';

export type SplashHold = 'none' | 'paused' | 'tap' | 'count';
/** A split or a splash-back, kept for `EVENT_TICKS` so the view can play it. */
export type SplashEvent =
  | { kind: 'split'; tick: number; id: number; look: number; x: number; y: number; r: number; dx: number; dy: number; finger: number; swipe: number }
  | { kind: 'splash'; tick: number; id: number; x: number };

export type SplashState = {
  v: 1;
  level: LevelId | 'endless';
  seed: number;
  helper: boolean;
  /** Helper was on at some moment of the round. */
  helped: boolean;
  phase: 'play' | 'done';
  hold: SplashHold;
  /** Ticks left in the 3, 2, 1 count. */
  count: number;
  /** Ticks of play so far; frozen while held. */
  tick: number;
  /** Seconds carried to the next step, under one tick. */
  carry: number;
  /** The toss generator's state. */
  rng: number;
  /** The tick the next toss leaves, or -1 when the round tosses no more. */
  nextToss: number;
  /** Ticks between tosses. */
  tossTicks: number;
  nextId: number;
  objects: SplashObject[];
  hands: Hands;
  score: number;
  sliced: number;
  missed: number;
  events: SplashEvent[];
};

export type SplashInput =
  | { type: 'tick' }
  | { type: 'down'; id: number; x: number; y: number }
  | { type: 'move'; id: number; x: number; y: number }
  | { type: 'up'; id: number }
  | { type: 'cancel'; id: number }
  | { type: 'releaseAll' }
  | { type: 'tap' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'helper'; on: boolean }
  | { type: 'finish' };

export type SplashResult = ArcadeResult & { helped: boolean };

/** At most this many objects are in the air; a round never comes close. */
export const MAX_OBJECTS = 12;
export const MAX_EVENTS = 64;
const SCORE_CAP = 99_999_999;

export function createSplash(level: SplashLevel | 'endless', seed: number, helper: boolean): SplashState {
  return {
    v: 1,
    level: level === 'endless' ? 'endless' : level.id,
    seed: seed >>> 0,
    helper,
    helped: helper,
    phase: 'play',
    hold: 'none',
    count: 0,
    tick: 0,
    carry: 0,
    rng: seed >>> 0,
    nextToss: FIRST_TOSS_TICKS,
    tossTicks: level === 'endless' ? TRACER_TOSS_TICKS : level.tossTicks,
    nextId: 0,
    objects: [],
    hands: emptyHands(),
    score: 0,
    sliced: 0,
    missed: 0,
    events: [],
  };
}

const clone = (s: SplashState): SplashState => ({
  ...s,
  objects: s.objects.map(o => ({ ...o })),
  hands: cloneHands(s.hands),
  events: s.events.map(e => ({ ...e })),
});

/** Cuts every fruit the stroke reaches, in order along it, each for 1 point. */
function cut(s: SplashState, stroke: Stroke) {
  const hits: { t: number; o: SplashObject; at: Point }[] = [];
  for (const o of s.objects) {
    const at = objectAt(o, s.tick), t = segmentHits(stroke.from, stroke.to, at, o.r + CUT_MARGIN);
    if (t !== null) hits.push({ t, o, at });
  }
  if (!hits.length) return;
  hits.sort((a, b) => a.t - b.t || a.o.id - b.o.id);
  const dx = stroke.to.x - stroke.from.x, dy = stroke.to.y - stroke.from.y, len = Math.hypot(dx, dy) || 1;
  for (const { o, at } of hits) {
    s.objects.splice(s.objects.indexOf(o), 1);
    s.score = Math.min(SCORE_CAP, s.score + 1);
    s.sliced++;
    s.events.push({ kind: 'split', tick: s.tick, id: o.id, look: o.look, x: at.x, y: at.y, r: o.r, dx: dx / len, dy: dy / len, finger: stroke.finger, swipe: stroke.swipe });
  }
  if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
}

/** Applies one input (not a tick) to a copy of the state, or returns the same state when it changes nothing. */
export function splashReduce(s: SplashState, input: SplashInput): SplashState {
  if (s.phase === 'done') return s;
  switch (input.type) {
    case 'tick':
      return s;
    case 'down': {
      const next = clone(s);
      const frozen = s.hold !== 'none';
      if (!touchDown(next.hands, input.id, input.x, input.y, s.tick, frozen) && !next.hands.ignored.includes(input.id)) return s;
      // The resuming tap: any touchdown while waiting for it starts the count. Its finger is stale.
      if (s.hold === 'tap') {
        next.hold = 'count';
        next.count = COUNT_TICKS;
      }
      return next;
    }
    case 'move': {
      if (!s.hands.fingers.some(f => f.id === input.id)) return s;
      const next = clone(s);
      const stroke = touchMove(next.hands, input.id, input.x, input.y, s.tick);
      if (stroke && s.hold === 'none') cut(next, stroke);
      return next;
    }
    case 'up':
    case 'cancel': {
      if (!s.hands.fingers.some(f => f.id === input.id) && !s.hands.ignored.includes(input.id)) return s;
      const next = clone(s);
      touchUp(next.hands, input.id);
      return next;
    }
    case 'releaseAll': {
      if (!s.hands.fingers.length && !s.hands.ignored.length) return s;
      const next = clone(s);
      releaseAll(next.hands);
      return next;
    }
    case 'tap': {
      if (s.hold !== 'tap') return s;
      return { ...clone(s), hold: 'count', count: COUNT_TICKS };
    }
    case 'pause': {
      if (s.hold === 'paused') return s;
      const next = clone(s);
      // The engine's own pause lifts every finger before it freezes.
      releaseAll(next.hands);
      next.hold = 'paused';
      next.count = 0;
      next.carry = 0;
      return next;
    }
    case 'resume':
      return s.hold === 'paused' ? { ...clone(s), hold: 'tap' } : s;
    case 'helper':
      return input.on === s.helper ? s : { ...clone(s), helper: input.on, helped: s.helped || input.on };
    case 'finish':
      return s.level === 'endless' ? { ...clone(s), phase: 'done', carry: 0 } : s;
  }
}

function tick(s: SplashState) {
  s.tick++;
  if (s.nextToss >= 0 && s.tick >= s.nextToss) {
    const { rng, fruit } = tossFruit(s.rng, s.nextId, s.tick);
    s.rng = rng;
    s.nextId++;
    s.objects.push(fruit);
    s.nextToss += s.tossTicks;
    if (s.level !== 'endless' && s.nextToss > ROUND_TICKS) s.nextToss = -1;
  }
  for (let i = s.objects.length - 1; i >= 0; i--) {
    const o = s.objects[i];
    if (s.tick < o.land) continue;
    s.objects.splice(i, 1);
    s.missed++;
    s.events.push({ kind: 'splash', tick: s.tick, id: o.id, x: objectAt(o, o.land).x });
  }
  restTick(s.hands, s.tick);
  while (s.events.length && s.tick - s.events[0].tick > EVENT_TICKS) s.events.shift();
  if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
  if (s.level !== 'endless' && s.nextToss < 0 && !s.objects.length) {
    s.phase = 'done';
    s.carry = 0;
  }
}

/** `dt` seconds of play. A frozen round, and a finished one, take no time. */
export function splashStep(s: SplashState, input: SplashInput, dt: number): SplashState {
  if (input.type !== 'tick') return splashReduce(s, input);
  if (s.phase !== 'play' || (s.hold !== 'none' && s.hold !== 'count') || !Number.isFinite(dt) || dt <= 0) return s;
  const total = s.carry + Math.min(MAX_STEP_SECONDS, dt);
  const ticks = Math.max(0, Math.floor(total * TICKS_PER_SECOND + TICK_SLACK));
  const next = clone(s);
  const left = total - ticks / TICKS_PER_SECOND;
  // Float dust a hair either side of a whole tick (within the slack, in seconds) carries nothing, so stepping to a tick
  // exactly lands with no carry; any real remainder is kept.
  next.carry = left < TICK_SLACK / TICKS_PER_SECOND ? 0 : left;
  for (let i = 0; i < ticks && next.phase === 'play'; i++) {
    if (next.hold === 'count') {
      next.count--;
      if (next.count <= 0) {
        next.count = 0;
        next.hold = 'none';
      }
    } else tick(next);
  }
  return next;
}

const starsFor = (level: LevelId, score: number) => {
  const [two, three] = splashLevel(level).targets;
  return (score >= three ? 3 : score >= two ? 2 : 1) as 1 | 2 | 3;
};

export function splashResult(s: SplashState): SplashResult | null {
  if (s.phase !== 'done') return null;
  const detail = `${s.score} point${s.score === 1 ? '' : 's'} · ${s.sliced} fruit sliced`;
  if (s.level === 'endless') return { cleared: false, outcome: 'stopped', stars: 0, score: s.score, detail, helped: s.helped };
  return { cleared: true, outcome: 'cleared', stars: starsFor(s.level, s.score), score: s.score, detail, helped: s.helped };
}

// ---- Validation: refuses any state a real round cannot reach. ----

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> => record(v) && Object.keys(v).sort().join() === [...keys].sort().join();
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
/** Lagoon points a touch can reach: any screen maps inside this. */
const REACH = 1000;
const MAX_TICK = 2 ** 31;
const EPS = 1e-9;

function validObject(v: unknown, tick: number): v is SplashObject {
  if (!exact(v, ['id', 'kind', 'look', 'launch', 'land', 'x0', 'vx', 'vy', 'pull', 'r'])) return false;
  if (v.kind !== 'fruit' || !int(v.id, 0, MAX_TICK) || !int(v.look, 0, 3) || !int(v.launch, 1, tick) || !int(v.land, tick + 1, MAX_TICK)) return false;
  if (!num(v.pull, PULL, PULL) || !num(v.r, SIZE[0] / 2 - EPS, SIZE[1] / 2 + EPS) || !num(v.vx, -SIDEWAYS - EPS, SIDEWAYS + EPS)) return false;
  const lo = Math.sqrt(2 * PULL * APEX[0]), hi = Math.sqrt(2 * PULL * APEX[1]);
  if (!num(v.vy, lo - EPS, hi + EPS)) return false;
  // Its whole body inside the band at launch and on its landing tick, which bounds the whole straight sideways path.
  const air = (2 * v.vy) / PULL, end = (v.x0 as number) + (v.vx * ((v.land as number) - (v.launch as number))) / TICKS_PER_SECOND;
  if (!num(v.x0, -BAND_HALF + v.r - EPS, BAND_HALF - v.r + EPS) || !num(end, -BAND_HALF + v.r - EPS, BAND_HALF - v.r + EPS)) return false;
  return v.land === v.launch + Math.ceil(air * TICKS_PER_SECOND);
}

function validHands(v: unknown, tick: number, frozen: boolean): v is Hands {
  if (!exact(v, ['fingers', 'ignored', 'nextSwipe']) || !Array.isArray(v.fingers) || !Array.isArray(v.ignored) || !int(v.nextSwipe, 0, MAX_TICK)) return false;
  if (v.fingers.length > MAX_FINGERS || v.ignored.length > MAX_IGNORED || !v.ignored.every(id => int(id, -MAX_TICK, MAX_TICK))) return false;
  const ids = new Set<number>(v.ignored as number[]);
  if (ids.size !== v.ignored.length) return false;
  let lastDown = -1;
  const swipes = new Set<number>();
  for (const f of v.fingers) {
    if (!exact(f, ['id', 'stale', 'down', 'x', 'y', 'ax', 'ay', 'cutting', 'resting', 'swipe', 'trace'])) return false;
    if (!int(f.id, -MAX_TICK, MAX_TICK) || ids.has(f.id)) return false;
    ids.add(f.id);
    if (!bool(f.stale) || !bool(f.cutting) || !bool(f.resting) || !int(f.down, 0, tick) || f.down < lastDown) return false;
    lastDown = f.down;
    if (!int(f.swipe, 0, (v.nextSwipe as number) - 1) || swipes.has(f.swipe)) return false;
    swipes.add(f.swipe);
    for (const k of ['x', 'y', 'ax', 'ay'] as const) if (!num(f[k], -REACH, REACH)) return false;
    // A stale finger never cuts or rests; a finger never cuts and rests at once; a frozen round has only stale fingers.
    if ((f.stale && (f.cutting || f.resting)) || (f.cutting && f.resting) || (frozen && !f.stale)) return false;
    if (f.resting && (f.ax !== f.x || f.ay !== f.y)) return false;
    const trace = f.trace;
    if (!Array.isArray(trace) || trace.length < 1 || trace.length > MAX_TRACE) return false;
    let t = -1;
    for (const p of trace) {
      if (!exact(p, ['t', 'x', 'y']) || !int(p.t, f.down, tick) || p.t <= t || !num(p.x, -REACH, REACH) || !num(p.y, -REACH, REACH)) return false;
      t = p.t;
    }
    const newest = trace[trace.length - 1] as { x: number; y: number };
    if (newest.x !== f.x || newest.y !== f.y) return false;
  }
  return true;
}

function validEvent(v: unknown, tick: number): v is SplashEvent {
  if (!record(v) || !int(v.tick, 0, tick) || tick - (v.tick as number) > EVENT_TICKS || !int(v.id, 0, MAX_TICK)) return false;
  if (v.kind === 'splash') return exact(v, ['kind', 'tick', 'id', 'x']) && num(v.x, -BAND_HALF, BAND_HALF);
  return v.kind === 'split' && exact(v, ['kind', 'tick', 'id', 'look', 'x', 'y', 'r', 'dx', 'dy', 'finger', 'swipe'])
    && int(v.look, 0, 3) && num(v.x, -BAND_HALF, BAND_HALF) && num(v.y, -1, 1) && num(v.r, SIZE[0] / 2 - EPS, SIZE[1] / 2 + EPS)
    && num(v.dx, -1 - EPS, 1 + EPS) && num(v.dy, -1 - EPS, 1 + EPS) && int(v.finger, -MAX_TICK, MAX_TICK) && int(v.swipe, 0, MAX_TICK);
}

export function validSplash(v: unknown): v is SplashState {
  if (!exact(v, ['v', 'level', 'seed', 'helper', 'helped', 'phase', 'hold', 'count', 'tick', 'carry', 'rng', 'nextToss', 'tossTicks', 'nextId', 'objects', 'hands', 'score', 'sliced', 'missed', 'events'])) return false;
  if (v.v !== 1 || !(v.level === 'endless' || (validLevelId(v.level) && splashLevels.some(l => l.id === v.level)))) return false;
  if (!int(v.seed, 0, 0xffffffff) || !int(v.rng, 0, 0xffffffff) || !bool(v.helper) || !bool(v.helped) || (v.helper && !v.helped)) return false;
  if (v.phase !== 'play' && v.phase !== 'done') return false;
  if (v.hold !== 'none' && v.hold !== 'paused' && v.hold !== 'tap' && v.hold !== 'count') return false;
  if (!int(v.count, 0, COUNT_TICKS) || (v.hold === 'count') !== (v.count > 0)) return false;
  if (!int(v.tick, 0, MAX_TICK) || !num(v.carry, 0, 1 / TICKS_PER_SECOND)) return false;
  const tick = v.tick as number;
  const tossTicks = v.level === 'endless' ? TRACER_TOSS_TICKS : splashLevel(v.level as LevelId).tossTicks;
  if (v.tossTicks !== tossTicks || !int(v.nextId, 0, MAX_TICK)) return false;
  // Tosses leave at 1.5 s and then every `tossTicks`; a level tosses none after 60 s.
  const tossed = v.nextToss === -1 ? v.nextId : (v.nextToss as number - FIRST_TOSS_TICKS) / tossTicks;
  if (!int(tossed, 0, MAX_TICK) || tossed !== v.nextId) return false;
  if (v.nextToss !== -1 && !(int(v.nextToss, tick + 1, MAX_TICK) && (v.level === 'endless' || (v.nextToss as number) <= ROUND_TICKS))) return false;
  if (v.nextToss === -1 && (v.level === 'endless' || FIRST_TOSS_TICKS + (v.nextId as number) * tossTicks <= ROUND_TICKS)) return false;
  if (!Array.isArray(v.objects) || v.objects.length > MAX_OBJECTS || !v.objects.every(o => validObject(o, tick))) return false;
  const objects = v.objects as SplashObject[];
  if (objects.some((o, i) => o.id >= (v.nextId as number) || (i > 0 && o.id <= objects[i - 1].id))) return false;
  if (!validHands(v.hands, tick, v.hold !== 'none')) return false;
  if (!int(v.score, 0, SCORE_CAP) || !int(v.sliced, 0, MAX_TICK) || !int(v.missed, 0, MAX_TICK) || v.score !== v.sliced) return false;
  if ((v.sliced as number) + (v.missed as number) + objects.length !== v.nextId) return false;
  if (!Array.isArray(v.events) || v.events.length > MAX_EVENTS || !v.events.every(e => validEvent(e, tick))) return false;
  // A finished level has nothing left in the air or to toss; a frozen or finished round carries no time.
  if (v.phase === 'done' && v.level !== 'endless' && (objects.length || v.nextToss !== -1)) return false;
  if ((v.phase === 'done' || v.hold === 'paused' || v.hold === 'tap') && v.carry !== 0) return false;
  return true;
}

export const splashEngine: ArcadeEngine<SplashState, SplashInput, SplashLevel> = {
  create: createSplash,
  step: splashStep,
  reduce: splashReduce,
  result: splashResult,
  validate: validSplash,
};
