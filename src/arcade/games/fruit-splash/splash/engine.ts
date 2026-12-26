/**
 * Fruit Splash's pure engine: the arcade's usual seam (create, step, input, result, validate) over one round
 * (spec-fruit-splash; design note §1 and §4). Swipes and time go in, state and the result come out; nothing here
 * knows about screens, React or GL.
 *
 * - Time runs in fixed 240 Hz ticks with a carried remainder, so the same inputs at the same ticks give the same
 *   round however time is cut into steps. Inputs act on the engine's current tick.
 * - Fruit fly in plain arcs (arc.ts) inside the centred band, tossed one or two at a time from the round's seed at
 *   the level's pace (tosses.ts, levels.ts). A round's tosses depend only on its seed, never on the swipes.
 * - Fingers and the rest rule live in fingers.ts; cuts are tested along each sample's segment (cut.ts). A fruit
 *   splits on the sample that reaches it, for 1 point. A missed fruit splashes back at no cost.
 * - Fruit one finger slices in one swipe, each within 0.3 s of the one before, form a chain (chains.ts); a chain of 2
 *   or more is a big splash, its bonus paid when it closes. Every finger, up to four, adds to the one score.
 * - A sliced puffer fish takes away 3 points on the tick it is cut, the score never below 0, and the round goes on.
 *   It neither breaks a chain nor counts in it. Puffer fish come in Free Play and, from World 2 on, in a level's plan
 *   (splash p2.01); World 2's levels are known to the rules before Phase 2 lists them (levels.ts `knownSplashLevel`).
 * - A level tosses for 60 s; the round ends when the last fruit is down, always cleared, with at least 1 star.
 * - Free Play has no clock: it tosses its proved stretches (stretches.ts) one after another, each drawn from its
 *   step's library with a seeded pick, until Finish. Finish closes every open chain, then the result is fixed.
 * - Pause lifts every finger and freezes the round; resume waits for a tap, then a 3, 2, 1 count of 1.5 s.
 * - Helper is fixed per toss when it leaves (arc.ts): its fruit are 10% bigger, under a pull of 1.05 H/s², with a
 *   highest point of 0.78–0.84 H, at the same times from the same launch points, and its toss brings no puffer fish.
 *   Switching it changes the next toss, never one in the air. The round counts as helped from the first moment
 *   Helper was on.
 */
import type { ArcadeEngine, ArcadeResult, LevelId } from '../../../types';
import { validLevelId } from '../../../types';
import { objectAt, tossFlown, type SplashObject } from './arc';
import { segmentHits, type Point } from './cut';
import { cloneHands, emptyHands, MAX_IGNORED, MAX_TRACE, releaseAll, restTick, touchDown, touchMove, touchUp, type Hands, type Stroke } from './fingers';
import { closeChains, joinChain, type BigSplash, type Chain } from './chains';
import { isKnownSplashLevel, knownSplashLevel, roundTosses, type SplashLevel } from './levels';
import { freeTossed, librarySeeds, pickStretch, stepOf, stretchOf, stretchTicks } from './stretches';
import { roundPlan, type Toss } from './tosses';
import {
  APEX, BAND_HALF, CHAIN_TICKS, CLUSTER_TICKS, COUNT_TICKS, CUT_MARGIN, EVENT_TICKS, FIRST_TOSS_TICKS, HELPER_APEX, HELPER_PULL, HELPER_SIZE, MAX_FINGERS,
  MAX_STEP_SECONDS, PUFFER_COST, PUFFER_SIZE, PULL, ROUND_TICKS, SIDEWAYS, SIZE, STRETCH_TICKS, TICK_SLACK, TICKS_PER_SECOND,
} from './tuning';

export type SplashHold = 'none' | 'paused' | 'tap' | 'count';
/** A split, a splash-back or a big splash, kept for `EVENT_TICKS` so the view can play it. */
export type SplashEvent =
  | { kind: 'split'; tick: number; id: number; look: number; x: number; y: number; r: number; dx: number; dy: number; finger: number; swipe: number }
  | { kind: 'splash'; tick: number; id: number; x: number }
  /** A puffer fish sliced: it shows −3 where it was cut. */
  | { kind: 'puff'; tick: number; id: number; x: number; y: number }
  | BigSplash;

/**
 * Where Free Play is in its stretches: the stretch tossing now (0 from the start, one every 20 s), the seed its step's
 * library served for it (-1 until its first toss leaves, when it is drawn), the seed of the stretch before (-1 before
 * the first join), and its next toss.
 */
export type FreePlace = { stretch: number; seed: number; before: number; next: number };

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
  /** Free Play's stretch picks; a level's round is planned whole from its seed (tosses.ts), so this stays the seed. */
  rng: number;
  /** Free Play's place in its stretches; null in a level. */
  free: FreePlace | null;
  /** The tick the next toss leaves, or -1 when the round tosses no more. */
  nextToss: number;
  /** Ticks between a level's tosses; 0 in Free Play, whose stretches keep their own schedule. */
  tossTicks: number;
  /** Tosses made so far. */
  tossed: number;
  /** The latest toss as it flies, in the variant Helper fixed when it left, sliced fruit included: its later fruit launch from it. */
  toss: SplashObject[];
  nextId: number;
  /** Fruit in the air, in launch order. */
  objects: SplashObject[];
  hands: Hands;
  /** Each finger's open big-splash chain, in touchdown order. */
  chains: Chain[];
  /** The fruit sliced, plus every big splash's bonus, less what puffer fish took. */
  score: number;
  /** Fruit sliced. */
  sliced: number;
  /** Puffer fish sliced, and the points they took: 3 each, or what was left above 0. */
  puffed: number;
  lost: number;
  missed: number;
  /** Big-splash bonus points so far, and how many big splashes paid them. */
  bonus: number;
  bigSplashes: number;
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

/** The score its counters give: the fruit and the bonus, less what puffer fish took. */
const scoreOf = (s: Pick<SplashState, 'sliced' | 'bonus' | 'lost'>) => Math.max(0, Math.min(SCORE_CAP, s.sliced + s.bonus - s.lost));

/** Free Play's first place: stretch 0, drawn when its first toss leaves. */
const freeStart = (seed: number): { rng: number; free: FreePlace } => ({ rng: seed >>> 0, free: { stretch: 0, seed: -1, before: -1, next: 0 } });
/** The tick Free Play's next toss leaves. */
const freeNextTick = (f: FreePlace) => f.stretch * STRETCH_TICKS + stretchTicks(stepOf(f.stretch))[f.next];

export function createSplash(level: SplashLevel | 'endless', seed: number, helper: boolean): SplashState {
  const start = level === 'endless' ? freeStart(seed) : null;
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
    rng: start ? start.rng : seed >>> 0,
    free: start ? start.free : null,
    nextToss: start ? freeNextTick(start.free) : FIRST_TOSS_TICKS,
    tossTicks: level === 'endless' ? 0 : level.recipe.tossTicks,
    tossed: 0,
    toss: [],
    nextId: 0,
    objects: [],
    hands: emptyHands(),
    chains: [],
    score: 0,
    sliced: 0,
    puffed: 0,
    lost: 0,
    missed: 0,
    bonus: 0,
    bigSplashes: 0,
    events: [],
  };
}

const clone = (s: SplashState): SplashState => ({
  ...s,
  free: s.free && { ...s.free },
  toss: s.toss.map(o => ({ ...o })),
  objects: s.objects.map(o => ({ ...o })),
  hands: cloneHands(s.hands),
  chains: s.chains.map(c => ({ ...c })),
  events: s.events.map(e => ({ ...e })),
});

function pushEvent(s: SplashState, e: SplashEvent) {
  s.events.push(e);
  if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
}

/** A chain closing: 2 or more fruit pay their count as a bonus and raise one big splash. */
function closed(s: SplashState, c: Chain) {
  if (c.fruit < 2) return;
  s.bonus += c.fruit;
  s.bigSplashes++;
  s.score = scoreOf(s);
  pushEvent(s, { kind: 'bigSplash', tick: s.tick, fruit: c.fruit, finger: c.finger, swipe: c.swipe, x: c.x, y: c.y });
}
/** Closes every chain whose finger has lifted, rested or let go, or whose last fruit is more than 0.3 s old. */
const settle = (s: SplashState, all = false) => closeChains(s.chains, s.hands, s.tick, all, c => closed(s, c));

/**
 * Cuts every object the stroke reaches, in order along it: a fruit for 1 point and a place in its finger's chain, a
 * puffer fish for −3 (never below 0) and no place in any chain, so it neither breaks one nor counts in it.
 */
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
    if (o.kind === 'puffer') {
      s.puffed++;
      s.lost += Math.min(PUFFER_COST, s.score);
      s.score = scoreOf(s);
      pushEvent(s, { kind: 'puff', tick: s.tick, id: o.id, x: at.x, y: at.y });
      continue;
    }
    s.sliced++;
    s.score = scoreOf(s);
    pushEvent(s, { kind: 'split', tick: s.tick, id: o.id, look: o.look, x: at.x, y: at.y, r: o.r, dx: dx / len, dy: dy / len, finger: stroke.finger, swipe: stroke.swipe });
    joinChain(s.chains, s.hands, stroke.finger, stroke.swipe, s.tick, at.x, at.y, c => closed(s, c));
  }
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
      settle(next);
      return next;
    }
    case 'up':
    case 'cancel': {
      if (!s.hands.fingers.some(f => f.id === input.id) && !s.hands.ignored.includes(input.id)) return s;
      const next = clone(s);
      touchUp(next.hands, input.id);
      settle(next);
      return next;
    }
    case 'releaseAll': {
      if (!s.hands.fingers.length && !s.hands.ignored.length) return s;
      const next = clone(s);
      releaseAll(next.hands);
      settle(next);
      return next;
    }
    case 'tap': {
      if (s.hold !== 'tap') return s;
      return { ...clone(s), hold: 'count', count: COUNT_TICKS };
    }
    case 'pause': {
      if (s.hold === 'paused') return s;
      const next = clone(s);
      // The engine's own pause lifts every finger before it freezes, closing their chains as a lift does.
      releaseAll(next.hands);
      settle(next);
      next.hold = 'paused';
      next.count = 0;
      next.carry = 0;
      return next;
    }
    case 'resume':
      return s.hold === 'paused' ? { ...clone(s), hold: 'tap' } : s;
    case 'helper':
      return input.on === s.helper ? s : { ...clone(s), helper: input.on, helped: s.helped || input.on };
    case 'finish': {
      if (s.level !== 'endless') return s;
      // Every open chain closes, in touchdown order, before the result is fixed.
      const next = clone(s);
      settle(next, true);
      return { ...next, phase: 'done', carry: 0 };
    }
  }
}

/** Free Play's toss `index` of stretch `stretch`, planned from `seed`, as it flies, ids from `firstId`. */
export function freeToss(stretch: number, seed: number, index: number, helper: boolean, toss: number, firstId: number): SplashObject[] {
  const shift = stretch * STRETCH_TICKS;
  const planned = stretchOf(stepOf(stretch), seed).tosses[index].objects.map(o => ({ ...o, launch: o.launch + shift }));
  return tossFlown(planned, helper, toss).map((o, j) => ({ ...o, id: firstId + j }) as SplashObject);
}

/**
 * A level's toss `index` as it flies, ids from `firstId`: Helper's toss leaves its puffer fish out, so the ids are
 * counted from what flies, as Free Play's are. A World 1 plan has no puffer fish, so its ids are the plan's own.
 */
export const levelToss = (plan: readonly Toss[], index: number, helper: boolean, firstId: number): SplashObject[] =>
  tossFlown(plan[index].objects, helper, index).map((o, j) => ({ ...o, id: firstId + j }) as SplashObject);

function tick(s: SplashState) {
  s.tick++;
  if (s.nextToss >= 0 && s.tick >= s.nextToss) {
    // Helper is fixed for the whole toss as it leaves: a switch changes the next toss, never one in the air.
    if (s.free) {
      const f = s.free;
      // Each stretch is drawn from its step's library as its first toss leaves.
      if (f.seed < 0) {
        const p = pickStretch(s.rng, stepOf(f.stretch));
        s.rng = p.rng;
        f.seed = p.seed;
      }
      s.toss = freeToss(f.stretch, f.seed, f.next, s.helper, s.tossed, s.nextId);
      if (++f.next === stretchTicks(stepOf(f.stretch)).length) {
        // The stretch is done: the next is drawn when its first toss leaves.
        s.free = { stretch: f.stretch + 1, seed: -1, before: f.seed, next: 0 };
      }
      s.nextToss = freeNextTick(s.free);
    } else {
      s.toss = levelToss(roundPlan(knownSplashLevel(s.level as LevelId), s.seed), s.tossed, s.helper, s.nextId);
      s.nextToss += s.tossTicks;
      if (s.nextToss > ROUND_TICKS) s.nextToss = -1;
    }
    s.nextId += s.toss.length;
    s.tossed++;
  }
  // A toss's fruit leave within 0.15 s of each other, each on its own launch tick.
  for (const o of s.toss) if (o.launch === s.tick) s.objects.push({ ...o });
  for (let i = s.objects.length - 1; i >= 0; i--) {
    const o = s.objects[i];
    if (s.tick < o.land) continue;
    s.objects.splice(i, 1);
    s.missed++;
    pushEvent(s, { kind: 'splash', tick: s.tick, id: o.id, x: objectAt(o, o.land).x });
  }
  restTick(s.hands, s.tick);
  settle(s);
  while (s.events.length && s.tick - s.events[0].tick > EVENT_TICKS) s.events.shift();
  if (s.level !== 'endless' && s.nextToss < 0 && !s.objects.length && s.toss.every(o => o.launch <= s.tick)) {
    // The last fruit is down: every open chain closes first, in touchdown order, then the result is fixed.
    settle(s, true);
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
  const [two, three] = knownSplashLevel(level).targets;
  return (score >= three ? 3 : score >= two ? 2 : 1) as 1 | 2 | 3;
};

export function splashResult(s: SplashState): SplashResult | null {
  if (s.phase !== 'done') return null;
  const detail = `${s.score} point${s.score === 1 ? '' : 's'} · ${s.sliced} fruit sliced`;
  // Free Play never awards level stars: its score goes on the family board.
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

/** Whether an arc flies Helper's way: its pull says which, and its size and highest point must then agree. */
const helperArc = (o: Pick<SplashObject, 'pull'>) => o.pull === HELPER_PULL;

/**
 * An arc a toss can make, in either variant: its shape and toss index, its size, speed and highest point inside that
 * variant's table (Helper's 10% bigger, under 1.05 H/s², 0.78–0.84 H high), and its body in the band. A puffer fish is
 * 0.16 H across, drawn as look 0, and never flies Helper's way.
 */
function validArc(v: unknown): v is SplashObject {
  if (!exact(v, ['id', 'kind', 'look', 'toss', 'launch', 'land', 'x0', 'vx', 'vy', 'pull', 'r'])) return false;
  if ((v.kind !== 'fruit' && v.kind !== 'puffer') || !int(v.id, 0, MAX_TICK) || !int(v.look, 0, 3) || !int(v.toss, 0, MAX_TICK) || !int(v.launch, 1, MAX_TICK) || !int(v.land, 1, MAX_TICK)) return false;
  if (v.pull !== PULL && v.pull !== HELPER_PULL) return false;
  const helper = v.pull === HELPER_PULL, grow = helper ? HELPER_SIZE : 1, apex = helper ? HELPER_APEX : APEX, pull = v.pull as number;
  if (v.kind === 'puffer' ? helper || v.look !== 0 || !num(v.r, PUFFER_SIZE / 2 - EPS, PUFFER_SIZE / 2 + EPS) : !num(v.r, (grow * SIZE[0]) / 2 - EPS, (grow * SIZE[1]) / 2 + EPS)) return false;
  if (!num(v.vx, -SIDEWAYS - EPS, SIDEWAYS + EPS)) return false;
  const lo = Math.sqrt(2 * pull * apex[0]), hi = Math.sqrt(2 * pull * apex[1]);
  if (!num(v.vy, lo - EPS, hi + EPS)) return false;
  // Its whole body inside the band at launch and on its landing tick, which bounds the whole straight sideways path.
  const air = (2 * v.vy) / pull, end = (v.x0 as number) + (v.vx * ((v.land as number) - (v.launch as number))) / TICKS_PER_SECOND;
  if (!num(v.x0, -BAND_HALF + (v.r as number) - EPS, BAND_HALF - (v.r as number) + EPS) || !num(end, -BAND_HALF + (v.r as number) - EPS, BAND_HALF - (v.r as number) + EPS)) return false;
  return v.land === v.launch + Math.ceil(air * TICKS_PER_SECOND);
}

/** A fruit in the air on `tick`: launched, not yet down. */
const validObject = (v: unknown, tick: number): v is SplashObject => validArc(v) && v.launch <= tick && v.land > tick;

const sameArc = (a: SplashObject, b: SplashObject) => (Object.keys(a) as (keyof SplashObject)[]).every(k => a[k] === b[k]);
const samePlan = (a: readonly SplashObject[], b: readonly SplashObject[]) => a.length === b.length && a.every((o, i) => sameArc(o, b[i]));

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
  if (!record(v) || !int(v.tick, 0, tick) || tick - (v.tick as number) > EVENT_TICKS) return false;
  if (v.kind === 'bigSplash') {
    return exact(v, ['kind', 'tick', 'fruit', 'finger', 'swipe', 'x', 'y']) && int(v.fruit, 2, MAX_TICK) && int(v.finger, -MAX_TICK, MAX_TICK)
      && int(v.swipe, 0, MAX_TICK) && num(v.x, -BAND_HALF, BAND_HALF) && num(v.y, -1, 1);
  }
  if (!int(v.id, 0, MAX_TICK)) return false;
  if (v.kind === 'splash') return exact(v, ['kind', 'tick', 'id', 'x']) && num(v.x, -BAND_HALF, BAND_HALF);
  if (v.kind === 'puff') return exact(v, ['kind', 'tick', 'id', 'x', 'y']) && num(v.x, -BAND_HALF, BAND_HALF) && num(v.y, -1, 1);
  return v.kind === 'split' && exact(v, ['kind', 'tick', 'id', 'look', 'x', 'y', 'r', 'dx', 'dy', 'finger', 'swipe'])
    && int(v.look, 0, 3) && num(v.x, -BAND_HALF, BAND_HALF) && num(v.y, -1, 1) && num(v.r, SIZE[0] / 2 - EPS, (HELPER_SIZE * SIZE[1]) / 2 + EPS)
    && num(v.dx, -1 - EPS, 1 + EPS) && num(v.dy, -1 - EPS, 1 + EPS) && int(v.finger, -MAX_TICK, MAX_TICK) && int(v.swipe, 0, MAX_TICK);
}

/**
 * Each open chain belongs to a finger still cutting in that swipe, one per finger, in touchdown order, its last fruit
 * recent. Returns the fruit the open chains hold, or -1 when they are not valid.
 */
function openChainFruit(v: unknown, hands: Hands, tick: number): number {
  if (!Array.isArray(v) || v.length > MAX_FINGERS) return -1;
  let order = -1, fruit = 0;
  for (const c of v) {
    if (!exact(c, ['finger', 'swipe', 'fruit', 'last', 'x', 'y']) || !int(c.fruit, 1, MAX_TICK) || !int(c.last, 0, tick) || tick - (c.last as number) > CHAIN_TICKS) return -1;
    if (!num(c.x, -BAND_HALF, BAND_HALF) || !num(c.y, -1, 1)) return -1;
    const at = hands.fingers.findIndex(f => f.id === c.finger), f = hands.fingers[at];
    if (!f || at <= order || !f.cutting || f.stale || f.resting || f.swipe !== c.swipe) return -1;
    order = at;
    fruit += c.fruit as number;
  }
  return fruit;
}

/**
 * The latest toss as tossed: up to `most` objects (two: a pair, or a fruit and a puffer fish), all its `index` and all one
 * variant, with consecutive ids ending at `nextId`, the first leaving on the toss's own tick and the rest within
 * 0.15 s; any fruit of it already launched and still in the air is that same arc.
 */
function validToss(v: unknown, most: number, index: number, tossTick: number, nextId: number, tick: number, objects: readonly SplashObject[]): v is SplashObject[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > most || !v.every(validArc)) return false;
  const toss = v as SplashObject[];
  if (toss.some(o => o.toss !== index || helperArc(o) !== helperArc(toss[0]))) return false;
  if (toss.some((o, i) => o.id !== nextId - toss.length + i || o.launch < tossTick || o.launch > tossTick + CLUSTER_TICKS || (i > 0 && o.launch < toss[i - 1].launch))) return false;
  if (toss[0].launch !== tossTick) return false;
  for (const o of toss) {
    const flying = objects.find(p => p.id === o.id);
    if (o.launch > tick ? !!flying : flying && !sameArc(o, flying)) return false;
  }
  return true;
}

/** Free Play's place: whole numbers, a stretch its step's library serves, and from the first join on, the one before. */
function validFree(v: unknown): v is FreePlace {
  if (!exact(v, ['stretch', 'seed', 'before', 'next']) || !int(v.stretch, 0, MAX_TICK / STRETCH_TICKS)) return false;
  const stretch = v.stretch as number;
  if (v.seed === -1 ? v.next !== 0 : !librarySeeds(stepOf(stretch)).includes(v.seed as number)) return false;
  if (stretch === 0 ? v.before !== -1 : !librarySeeds(stepOf(stretch - 1)).includes(v.before as number)) return false;
  return int(v.next, 0, stretchTicks(stepOf(stretch)).length - 1);
}

/** The toss `back` tosses before Free Play's next one (1 is the latest), or null before the round's first. */
function freeBack(f: FreePlace, back: number): { stretch: number; seed: number; index: number } | null {
  let stretch = f.stretch, seed = f.seed, index = f.next - back;
  while (index < 0) {
    if (stretch === 0 || f.stretch - stretch >= 1) return null;
    stretch--;
    seed = f.before;
    index += stretchTicks(stepOf(stretch)).length;
  }
  return { stretch, seed, index };
}

export function validSplash(v: unknown): v is SplashState {
  if (!exact(v, ['v', 'level', 'seed', 'helper', 'helped', 'phase', 'hold', 'count', 'tick', 'carry', 'rng', 'free', 'nextToss', 'tossTicks', 'tossed', 'toss', 'nextId', 'objects', 'hands', 'chains', 'score', 'sliced', 'puffed', 'lost', 'missed', 'bonus', 'bigSplashes', 'events'])) return false;
  if (v.v !== 1 || !(v.level === 'endless' || (validLevelId(v.level) && isKnownSplashLevel(v.level)))) return false;
  if (!int(v.seed, 0, 0xffffffff) || !int(v.rng, 0, 0xffffffff) || !bool(v.helper) || !bool(v.helped) || (v.helper && !v.helped)) return false;
  if (v.phase !== 'play' && v.phase !== 'done') return false;
  if (v.hold !== 'none' && v.hold !== 'paused' && v.hold !== 'tap' && v.hold !== 'count') return false;
  if (!int(v.count, 0, COUNT_TICKS) || (v.hold === 'count') !== (v.count > 0)) return false;
  if (!int(v.tick, 0, MAX_TICK) || !num(v.carry, 0, 1 / TICKS_PER_SECOND)) return false;
  const tick = v.tick as number, endless = v.level === 'endless';
  const recipe = endless ? null : knownSplashLevel(v.level as LevelId).recipe, tossTicks = recipe ? recipe.tossTicks : 0;
  if (v.tossTicks !== tossTicks || !int(v.nextId, 0, MAX_TICK) || !int(v.tossed, 0, MAX_TICK)) return false;
  const tossed = v.tossed as number, nextId = v.nextId as number, last = recipe ? roundTosses(tossTicks) : Infinity;
  // Free Play's place in its stretches, the tick its next toss leaves and the tosses before it; a level has none.
  if (endless ? !validFree(v.free) || v.nextToss !== freeNextTick(v.free) || tossed !== freeTossed(v.free.stretch, v.free.next) : v.free !== null) return false;
  // A level's tosses leave at 1.5 s and then every `tossTicks`, none after 60 s.
  if (tossed > last || (v.nextToss === -1) !== (tossed === last)) return false;
  if (recipe && v.nextToss !== -1 && v.nextToss !== FIRST_TOSS_TICKS + tossed * tossTicks) return false;
  if (v.nextToss !== -1 && !(int(v.nextToss, tick + 1, MAX_TICK) && (endless || (v.nextToss as number) <= ROUND_TICKS))) return false;
  // A level's two-fruit tosses, exactly: never more, and never fewer than the tosses left can still bring. Free Play's
  // tosses bring one or two objects each. A level with puffer fish counts them from its plan: each toss so far brought
  // its pair, and each puffer fish came unless Helper left it out.
  const extra = nextId - tossed, pairs = recipe ? recipe.pairs : tossed;
  if (recipe?.puffers) {
    const done = roundPlan(knownSplashLevel(v.level as LevelId), v.seed as number).slice(0, tossed);
    const paired = done.filter(t => t.objects.length === 2 && !t.objects.some(o => o.kind === 'puffer')).length, puffs = done.length - paired - done.filter(t => t.objects.length === 1).length;
    if (!int(extra, paired, paired + puffs) || !int(v.puffed, 0, extra - paired)) return false;
    // Without Helper every puffer fish comes with its toss.
    if (!v.helped && extra !== paired + puffs) return false;
  } else if (!int(extra, 0, pairs) || (recipe && pairs - extra > last - tossed)) return false;
  if (!Array.isArray(v.objects) || v.objects.length > MAX_OBJECTS || !v.objects.every(o => validObject(o, tick))) return false;
  const objects = v.objects as SplashObject[];
  // Fruit in the air in launch order, oldest toss first, from the latest two tosses at most.
  if (objects.some((o, i) => o.id >= nextId || o.toss >= tossed || o.toss < tossed - 2 || (i > 0 && (o.id <= objects[i - 1].id || o.toss < objects[i - 1].toss)))) return false;
  const free = v.free as FreePlace | null, latest = free && tossed > 0 ? freeBack(free, 1) : null;
  const latestTick = latest ? latest.stretch * STRETCH_TICKS + stretchTicks(stepOf(latest.stretch))[latest.index] : FIRST_TOSS_TICKS + (tossed - 1) * tossTicks;
  if (tossed === 0 ? !(Array.isArray(v.toss) && !v.toss.length && !nextId) : !validToss(v.toss, 2, tossed - 1, latestTick, nextId, tick, objects)) return false;
  // Helper's arcs only in a helped round.
  if (!v.helped && [...objects, ...(v.toss as SplashObject[])].some(helperArc)) return false;
  // A level's round tosses exactly its seed's plan, in the variant its toss left in.
  if (!endless && v.rng !== v.seed) return false;
  // The toss before the latest, if any of it is still in the air, is one variant too (the latest's fruit in the air
  // are its own arcs, checked above), and in a level they are that toss's plan as flown.
  const older = objects.filter(o => o.toss === tossed - 2);
  if (older.some(o => helperArc(o) !== helperArc(older[0]))) return false;
  if (!endless && tossed > 0) {
    const plan = roundPlan(knownSplashLevel(v.level as LevelId), v.seed as number), toss = v.toss as SplashObject[];
    if (!samePlan(toss, levelToss(plan, tossed - 1, helperArc(toss[0]), nextId - toss.length))) return false;
    // Each fruit is its plan's in the variant it flies, so a mixed toss is refused by the rule above alone. Its ids end
    // where the latest toss's begin.
    if (older.length) {
      const flownBefore = levelToss(plan, tossed - 2, helperArc(older[0]), 0), first = nextId - toss.length - flownBefore.length;
      if (older.some(o => { const p = flownBefore.find(q => q.id + first === o.id); return !p || !sameArc(o, { ...p, id: o.id }); })) return false;
    }
  }
  // Free Play's latest toss is its stretch's, as flown; so is the one before, any of it still in the air.
  if (free && latest) {
    const toss = v.toss as SplashObject[];
    if (!samePlan(toss, freeToss(latest.stretch, latest.seed, latest.index, helperArc(toss[0]), tossed - 1, nextId - toss.length))) return false;
    if (older.length) {
      const before = freeBack(free, 2);
      if (!before) return false;
      const flownBefore = freeToss(before.stretch, before.seed, before.index, helperArc(older[0]), tossed - 2, 0);
      // Its ids end where the latest toss's begin; Helper's toss has no puffer fish, so its length says where they start.
      const first = nextId - (v.toss as SplashObject[]).length - flownBefore.length;
      if (older.some(o => { const p = flownBefore.find(q => q.id + first === o.id); return !p || !sameArc(o, { ...p, id: o.id }); })) return false;
    }
  }
  const waiting = (v.toss as SplashObject[]).filter(o => o.launch > tick).length;
  if (!validHands(v.hands, tick, v.hold !== 'none')) return false;
  if (!int(v.sliced, 0, MAX_TICK) || !int(v.puffed, 0, MAX_TICK) || !int(v.lost, 0, PUFFER_COST * (v.puffed as number)) || !int(v.missed, 0, MAX_TICK) || !int(v.bonus, 0, MAX_TICK) || !int(v.bigSplashes, 0, MAX_TICK)) return false;
  // Puffer fish come only in Free Play and in a level whose plan has them (World 1 has none).
  if (!endless && !recipe!.puffers && (v.puffed !== 0 || [...objects, ...(v.toss as SplashObject[])].some(o => o.kind === 'puffer'))) return false;
  const open = openChainFruit(v.chains, v.hands as Hands, tick);
  if (open < 0) return false;
  // Every big splash paid at least 2, and its fruit and the open chains' together are no more than the fruit sliced;
  // the score is the fruit plus the bonus, less what puffer fish took, which never took it below 0.
  if ((v.bonus as number) < 2 * (v.bigSplashes as number) || ((v.bonus as number) > 0 && v.bigSplashes === 0) || (v.bonus as number) + open > (v.sliced as number)) return false;
  if ((v.lost as number) > (v.sliced as number) + (v.bonus as number)) return false;
  if (!int(v.score, 0, SCORE_CAP) || v.score !== scoreOf(v as Pick<SplashState, 'sliced' | 'bonus' | 'lost'>)) return false;
  if ((v.sliced as number) + (v.puffed as number) + (v.missed as number) + objects.length + waiting !== nextId) return false;
  if (!Array.isArray(v.events) || v.events.length > MAX_EVENTS || !v.events.every(e => validEvent(e, tick))) return false;
  // A finished level has nothing left in the air, to toss or to close; a frozen or finished round carries no time.
  if (v.phase === 'done' && (v.chains as Chain[]).length) return false;
  if (v.phase === 'done' && !endless && (objects.length || waiting || v.nextToss !== -1)) return false;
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
