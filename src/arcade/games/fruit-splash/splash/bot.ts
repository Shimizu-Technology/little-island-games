/**
 * The planning bot (spec-fruit-splash: "Fairness"; design note §4, "The bot"). It plays the real engine with one
 * finger, like a slow, slightly shaky child:
 *
 * - It sees only a `Sight`: each object in the air as it was 0.35 s ago (its place, speed, size, pull and kind), and
 *   its own Helper switch. It never reads the seed, the tosses or the engine's state. A child knows how a fruit
 *   floats, so it works out where each will be; and it knows where it swiped, so it knows which fruit it cut since.
 * - It plans one stroke at a time: a straight line through one to three fruit, at 0.8 to 3 H/s, touching down 0.04 H
 *   before the first fruit's cut circle and lifting 0.04 H after the last, starting on a 1/15 s grid over the next
 *   second. It keeps the stroke worth the most points, big-splash bonus included, then the one that finishes first,
 *   then the line nearest horizontal; any line within 0.04 H of a puffer fish's cut circle is refused.
 * - It swipes a fruit only once it is near the top of its rise or falling (rising under 0.25 H/s when the finger gets
 *   there), as a child waits for a fruit to hang. Without that, the earliest-finish rule swipes each fruit the moment
 *   it is seen, before a cluster's later fruit are in sight, and the bot's best (and so every target) would leave out
 *   most big splashes.
 * - It decides a stroke on the last 60 Hz frame it can: the touchdown is then within the shaky margin, and it plans
 *   again before that whenever it sees an object it had not seen.
 * - Its finger sends a sample 60 times a second (every 4 ticks), the coarsest a phone sends, and every sample sits on
 *   a 1/1024 H grid, so a stored run replays exactly.
 * - It lifts for at least 0.15 s between strokes, and decides each stroke at least 0.35 s after what it saw.
 *
 * A shaky hand moves each stroke whole 0.05 s early or late, by one of ten fixed patterns per seed (`shakeOf`). The
 * bot plans each stroke from its last *actual* lift: the planned touchdown is at least 0.15 s + 0.05 s after that lift
 * and at least 0.05 s after the decision, so a shaken stroke still keeps the lift and the reaction.
 */
import { objectAt, type SplashObject } from './arc';
import { segmentHits, type Point } from './cut';
import { createSplash, splashReduce, splashStep, type SplashInput, type SplashState } from './engine';
import type { SplashLevel } from './levels';
import { BAND_HALF, CHAIN_TICKS, CUT_MARGIN, REST_DISTANCE, TICKS_PER_SECOND } from './tuning';

/** What the bot reacts to is this old: 0.35 s. */
export const REACTION_TICKS = Math.round(0.35 * TICKS_PER_SECOND);
/** Its finger is lifted at least 0.15 s between strokes. */
export const LIFT_TICKS = Math.round(0.15 * TICKS_PER_SECOND);
/** A shaky hand moves a stroke 0.05 s early or late. */
export const SHAKE_TICKS = Math.round(0.05 * TICKS_PER_SECOND);
/** Fixed shaky patterns per seed. */
export const SHAKY_PATTERNS = 10;
/** Its finger samples 60 times a second. */
export const SAMPLE_TICKS = TICKS_PER_SECOND / 60;
/** The fastest it swipes, and the slowest, in H/s. */
export const MAX_SPEED = 3;
export const MIN_SPEED = 0.8;
/** The speeds it tries: five, evenly from the slowest to the fastest (0.8, 1.35, 1.9, 2.45 and 3 H/s). */
export const SPEEDS: readonly number[] = [MIN_SPEED, 1.35, 1.9, 2.45, MAX_SPEED];
/** Start times: every 1/15 s over the next second. */
export const START_STEP = TICKS_PER_SECOND / 15;
export const STARTS = 15;
/** It touches down this far before the first cut circle and lifts this far after the last, in H. */
export const END_ROOM = 0.04;
/** It refuses a line that passes this close to a puffer fish's cut circle, in H. */
export const PUFFER_MISS = 0.04;
/**
 * It swipes a fruit only from near the top of its rise on: rising no faster than this, in H/s, when the finger gets
 * there. A child waits for a fruit to hang before swiping, and so does the bot; it needs no foresight, only what it
 * sees. Without this rule the earliest-finish tie-break swipes each fruit the moment it is seen, before a cluster's
 * later fruit are in sight, and the bot's best leaves out most big splashes: then no World 1 level's 3rd star would
 * need big splashes, which the spec's approved consequence says it does from W1-3 on.
 */
export const TOP_RISE = 0.25;
/** Points sit on a 1/1024 H grid. */
export const GRID = 1024;

/** One object as the bot saw it on `tick`. */
export type SeenObject = { readonly id: number; readonly kind: string; readonly x: number; readonly y: number; readonly vx: number; readonly vy: number; readonly r: number; readonly pull: number };
/** Everything the bot is given: the objects in the air on `tick`, at least 0.35 s ago, and its own Helper switch. */
export type Sight = { readonly tick: number; readonly helper: boolean; readonly objects: readonly SeenObject[] };

/** The engine's state seen as a child sees it: only what is in the air, never the seed, the plan or the score. */
export function sightOf(s: SplashState): Sight {
  return {
    tick: s.tick,
    helper: s.helper,
    objects: s.objects.map(o => {
      const p = objectAt(o, s.tick);
      return { id: o.id, kind: o.kind, x: p.x, y: p.y, vx: o.vx, vy: o.vy - (o.pull * (s.tick - o.launch)) / TICKS_PER_SECOND, r: o.r, pull: o.pull };
    }),
  };
}

/** Where a seen object will be on `tick`, from how it floats. */
export function predict(o: SeenObject, seen: number, tick: number): Point {
  const t = (tick - seen) / TICKS_PER_SECOND;
  return { x: o.x + o.vx * t, y: o.y + o.vy * t - (o.pull * t * t) / 2 };
}

/** How fast a seen object is rising on `tick`, in H/s. */
const riseAt = (o: SeenObject, seen: number, tick: number) => o.vy - (o.pull * (tick - seen)) / TICKS_PER_SECOND;

/** One stroke: its touchdown tick and its samples on the 1/1024 H grid, one every 4 ticks; it lifts on the last. */
export type Stroke = { readonly down: number; readonly from: readonly [number, number]; readonly step: readonly [number, number]; readonly samples: number };
export const strokeTicks = (k: Stroke) => Array.from({ length: k.samples }, (_, i) => k.down + i * SAMPLE_TICKS);
export const strokePoint = (k: Stroke, i: number): Point => ({ x: (k.from[0] + i * k.step[0]) / GRID, y: (k.from[1] + i * k.step[1]) / GRID });
export const liftOf = (k: Stroke) => k.down + (k.samples - 1) * SAMPLE_TICKS;
export const shifted = (k: Stroke, by: number): Stroke => ({ ...k, down: k.down + by });

/** A shaky hand's shift for each stroke of one pattern, in ticks: 0.05 s early or late. */
export function shakeOf(seed: number, pattern: number): () => number {
  let h = ((seed >>> 0) ^ Math.imul(pattern + 1, 0x9e3779b1)) >>> 0;
  return () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let z = h;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) & 1 ? SHAKE_TICKS : -SHAKE_TICKS;
  };
}

type Live = { o: SeenObject; puffer: boolean };

/**
 * What one stroke would cut among `objs` as the engine cuts: a first segment from the touchdown once a sample is
 * 0.02 H away, then each sample's segment against each circle plus 0.02 H where it is then, while it is in the air.
 * Returns its points, big splashes included, or -1 for a line too close to a puffer fish; with `refusePuffers` off it
 * goes on past one, to tell every fruit a stroke already played has cut.
 */
export function strokeValue(k: Stroke, objs: readonly Live[], seen: number, { refusePuffers = true } = {}): { points: number; cut: number[] } {
  const cut: number[] = [];
  const done = new Set<number>();
  const down = strokePoint(k, 0);
  let prev: Point | null = null, chain = 0, last = -Infinity, points = 0;
  const close = () => { if (chain >= 2) points += chain; chain = 0; };
  for (let i = 1; i < k.samples; i++) {
    const here = strokePoint(k, i), tick = k.down + i * SAMPLE_TICKS;
    if (!prev) {
      if (Math.hypot(here.x - down.x, here.y - down.y) < REST_DISTANCE) continue;
      prev = down;
    }
    for (const { o, puffer } of objs) {
      if (done.has(o.id)) continue;
      const at = predict(o, seen, tick);
      if (at.y <= 0) continue;
      if (puffer) {
        if (refusePuffers && segmentHits(prev, here, at, o.r + CUT_MARGIN + PUFFER_MISS) !== null) return { points: -1, cut };
        continue;
      }
      if (segmentHits(prev, here, at, o.r + CUT_MARGIN) === null) continue;
      done.add(o.id);
      cut.push(o.id);
      if (tick - last > CHAIN_TICKS) close();
      chain++;
      last = tick;
      points++;
    }
    prev = here;
  }
  close();
  return { points, cut };
}

/** A straight stroke from `from` along unit `u` at `speed` H/s, touching down on `down`, `length` H long, on the grid. */
export function lineStroke(down: number, from: Point, u: Point, speed: number, length: number): Stroke | null {
  const most = (speed * SAMPLE_TICKS * GRID) / TICKS_PER_SECOND;
  let sx = Math.round(u.x * most), sy = Math.round(u.y * most);
  // Never faster than the speed: shrink a rounded step that came out longer, one grid unit at a time. Each shrink takes
  // one off |sx| + |sy|, so it stops by then even for a speed no step can meet (none or below 0).
  for (let left = Math.abs(sx) + Math.abs(sy); left > 0 && Math.hypot(sx, sy) > most; left--) {
    if (Math.abs(sx) >= Math.abs(sy)) sx -= Math.sign(sx);
    else sy -= Math.sign(sy);
  }
  const len = Math.hypot(sx, sy);
  if (!len) return null;
  const samples = Math.ceil((length * GRID) / len) + 1;
  return { down, from: [Math.round(from.x * GRID), Math.round(from.y * GRID)], step: [sx, sy], samples };
}

const unit = (x: number, y: number): Point => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };

/** The candidate strokes through `group` (in this order) touching down on `down` at `speed`. */
function candidates(group: readonly SeenObject[], seen: number, down: number, speed: number): Stroke[] {
  const lead = group[0].r + CUT_MARGIN + END_ROOM, perTick = speed / TICKS_PER_SECOND;
  const t1 = down + lead / perTick;
  const c1 = predict(group[0], seen, t1);
  if (riseAt(group[0], seen, t1) > TOP_RISE) return [];
  if (group.length === 1) {
    const out: Stroke[] = [];
    for (let a = 0; a < 360; a += 30) {
      const u = { x: Math.cos((a * Math.PI) / 180), y: Math.sin((a * Math.PI) / 180) };
      const k = lineStroke(down, { x: c1.x - u.x * lead, y: c1.y - u.y * lead }, u, speed, 2 * lead);
      if (k) out.push(k);
    }
    return out;
  }
  // A line through the centres where each will be when the finger gets there, refined twice.
  const ts = group.map(() => t1);
  let u: Point = { x: 1, y: 0 }, along = 0;
  for (let pass = 0; pass < 3; pass++) {
    const cs = group.map((o, i) => predict(o, seen, ts[i]));
    const end = cs[cs.length - 1];
    u = unit(end.x - c1.x, end.y - c1.y);
    for (let i = 1; i < group.length; i++) ts[i] = t1 + ((cs[i].x - c1.x) * u.x + (cs[i].y - c1.y) * u.y) / perTick;
    along = (end.x - c1.x) * u.x + (end.y - c1.y) * u.y;
  }
  if (along <= 0 || group.some((o, i) => riseAt(o, seen, ts[i]) > TOP_RISE)) return [];
  const tail = group[group.length - 1].r + CUT_MARGIN + END_ROOM;
  const k = lineStroke(down, { x: c1.x - u.x * lead, y: c1.y - u.y * lead }, u, speed, lead + along + tail);
  return k ? [k] : [];
}

/** Every ordered group of one to three of `fruit`. */
function groups(fruit: readonly SeenObject[]): SeenObject[][] {
  const out: SeenObject[][] = [];
  const grow = (g: SeenObject[]) => {
    if (g.length) out.push(g);
    if (g.length === 3) return;
    for (const f of fruit) if (!g.includes(f)) grow([...g, f]);
  };
  grow([]);
  return out;
}

export type Plan = { stroke: Stroke; points: number; finish: number; level: number };
const better = (a: Plan, b: Plan | null) => !b || a.points > b.points || (a.points === b.points && (a.finish < b.finish || (a.finish === b.finish && a.level < b.level)));

/** The best stroke touching down on or after `earliest`, over the next second, from what `sight` shows; null if none cuts. */
export function planStroke(sight: Sight, earliest: number, skip: ReadonlySet<number>): Plan | null {
  const live: Live[] = sight.objects.filter(o => !skip.has(o.id)).map(o => ({ o, puffer: o.kind === 'puffer' }));
  const fruit = live.filter(l => !l.puffer).map(l => l.o);
  if (!fruit.length) return null;
  let best: Plan | null = null;
  const gs = groups(fruit);
  for (let k = 0; k < STARTS; k++) {
    const down = earliest + k * START_STEP;
    for (const g of gs) for (const speed of SPEEDS) for (const stroke of candidates(g, sight.tick, down, speed)) {
      const { points } = strokeValue(stroke, live, sight.tick);
      if (points <= 0) continue;
      const plan = { stroke, points, finish: liftOf(stroke), level: Math.abs(stroke.step[1]) / Math.hypot(stroke.step[0], stroke.step[1]) };
      if (better(plan, best)) best = plan;
    }
  }
  return best;
}

export type PlayOptions = {
  /** A shaky hand's pattern (0–9); none for a clean run. */
  shaky?: number;
  /** Helper switched to `on` on `tick`. */
  switchAt?: { tick: number; on: boolean };
  /** Sees every state the run reaches, on the 60 Hz grid. */
  watch?: (s: SplashState) => void;
  /** Free Play: Finish goes in on this tick (on the 60 Hz grid), closing every chain; a Free Play run needs one. */
  until?: number;
  /**
   * Free Play's proofs: the seeds of the stretches it plays, from the start's stretch on, in place of its seeded
   * picks, so a stretch is played after each stretch that can come before it. Each is set before its first toss.
   */
  stretches?: readonly number[];
};

/** A Free Play state with its stretch due next set to the given one, when it has not been drawn yet. */
function forced(s: SplashState, base: number, stretches: readonly number[] | undefined): SplashState {
  const f = s.free, seed = f ? stretches?.[f.stretch - base] : undefined;
  return f && f.seed < 0 && seed !== undefined ? { ...s, free: { ...f, seed } } : s;
}
/** A played stroke, with the tick it was decided on and the tick of the sight it was planned from. */
export type Played = { stroke: Stroke; decided: number; sight: number };
export type Run = { state: SplashState; strokes: Played[]; switchAt?: { tick: number; on: boolean } };

/** The finger id of the bot's `n`th stroke. */
const fingerOf = (n: number) => n + 1;

type Cues = Map<number, SplashInput[]>;
const addCue = (cues: Cues, tick: number, input: SplashInput) => { const l = cues.get(tick); if (l) l.push(input); else cues.set(tick, [input]); };
/** One stroke's inputs: its touchdown, a sample every 4 ticks, and its lift on the last. */
function pushStroke(cues: Cues, k: Stroke, id: number) {
  for (let i = 0; i < k.samples; i++) {
    const p = strokePoint(k, i);
    addCue(cues, k.down + i * SAMPLE_TICKS, i ? { type: 'move', id, x: p.x, y: p.y } : { type: 'down', id, x: p.x, y: p.y });
  }
  addCue(cues, liftOf(k), { type: 'up', id });
}

/** The inputs a run feeds the engine on each tick: Helper's switch first, then the finger's sample, and on a lift, its lift. */
function cuesOf(strokes: readonly Stroke[], switchAt?: { tick: number; on: boolean }): Cues {
  const cues: Cues = new Map();
  if (switchAt) addCue(cues, switchAt.tick, { type: 'helper', on: switchAt.on });
  strokes.forEach((k, n) => pushStroke(cues, k, fingerOf(n)));
  return cues;
}

/**
 * Steps `s` on to engine tick `tick` exactly. A round that takes no time (held) comes back as itself, and that stops it;
 * otherwise each step plays at least a tick or a tick of the count. So at most `tick − s.tick` + the count + 1 steps,
 * whatever the floats do.
 */
export function stepTo(s: SplashState, tick: number): SplashState {
  for (let most = Math.max(0, tick - s.tick) + s.count + 1; most > 0 && s.phase === 'play' && s.tick < tick; most--) {
    const next = splashStep(s, { type: 'tick' }, (tick - s.tick) / TICKS_PER_SECOND - s.carry);
    if (next === s) break;
    s = next;
  }
  return s;
}

/** Plays a round of `level` from `seed` with the bot. */
export function playRound(level: SplashLevel, seed: number, helper: boolean, opts: PlayOptions = {}): Run {
  return playFrom(createSplash(level, seed, helper), opts);
}

/** The bot plays on from `start`, a round's state on the 60 Hz grid: to the round's end, or in Free Play to `until`. */
export function playFrom(start: SplashState, opts: PlayOptions = {}): Run {
  if (start.level === 'endless' && opts.until === undefined) throw new Error('A Free Play run needs a tick to finish on');
  const shake = opts.shaky === undefined ? () => 0 : shakeOf(start.seed, opts.shaky), margin = opts.shaky === undefined ? 0 : SHAKE_TICKS;
  const base = start.free?.stretch ?? 0;
  let s = forced(start, base, opts.stretches);
  const sights = new Map<number, Sight>(), strokes: Played[] = [];
  const cues = cuesOf([], opts.switchAt);
  let plan: (Plan & { sight: number; seen: string }) | null = null, lift = -Infinity, busyUntil = -Infinity;
  for (let w = start.tick; s.phase === 'play'; w += SAMPLE_TICKS) {
    s = forced(stepTo(s, w), base, opts.stretches);
    if (s.phase !== 'play') break;
    if (opts.until !== undefined && w >= opts.until) {
      s = splashReduce(s, { type: 'finish' });
      break;
    }
    opts.watch?.(s);
    sights.set(w, sightOf(s));
    sights.delete(w - REACTION_TICKS - SAMPLE_TICKS);
    for (const input of cues.get(w) ?? []) s = splashReduce(s, input);
    cues.delete(w);
    if (w < busyUntil) continue;
    const sight = sights.get(w - REACTION_TICKS);
    if (!sight) continue;
    // Fruit its own strokes since then have cut: a child knows where it swiped.
    const skip = new Set<number>();
    // A stroke lifting on the sight's own tick counts: that sight was taken before the tick's inputs.
    const live = sight.objects.map(o => ({ o, puffer: o.kind === 'puffer' }));
    for (const p of strokes) if (liftOf(p.stroke) >= sight.tick) for (const id of strokeValue(p.stroke, live, sight.tick, { refusePuffers: false }).cut) skip.add(id);
    const seen = sight.objects.filter(o => !skip.has(o.id)).map(o => o.id).join();
    const earliest = Math.ceil(Math.max(w + margin, lift + LIFT_TICKS + margin) / SAMPLE_TICKS) * SAMPLE_TICKS;
    // Plan again whenever it sees something new, or its plan has gone stale.
    if (!plan || plan.seen !== seen || plan.stroke.down < earliest) {
      const p = planStroke(sight, earliest, skip);
      plan = p && { ...p, sight: sight.tick, seen };
    }
    // Decide now when the stroke can wait no longer: its touchdown is within the shaky margin of the next decision.
    if (plan && plan.stroke.down - margin < w + SAMPLE_TICKS) {
      const stroke = shifted(plan.stroke, shake());
      strokes.push({ stroke, decided: w, sight: plan.sight });
      pushStroke(cues, stroke, fingerOf(strokes.length - 1));
      lift = liftOf(stroke);
      busyUntil = lift + SAMPLE_TICKS;
      // A stroke shaken early may touch down on this very tick.
      if (stroke.down === w) for (const input of cues.get(w) ?? []) s = splashReduce(s, input);
      cues.delete(w);
      plan = null;
    }
  }
  return { state: s, strokes, switchAt: opts.switchAt };
}

/** Plays stored strokes back through the engine to the round's end. */
export function replay(level: SplashLevel, seed: number, helper: boolean, strokes: readonly Stroke[], switchAt?: { tick: number; on: boolean }, watch?: (s: SplashState) => void): SplashState {
  return replayFrom(createSplash(level, seed, helper), strokes, { switchAt, watch });
}

/** Plays stored strokes back through the engine from `start`: to the round's end, or in Free Play to `until`. */
export function replayFrom(start: SplashState, strokes: readonly Stroke[], opts: Pick<PlayOptions, 'switchAt' | 'watch' | 'until' | 'stretches'> = {}): SplashState {
  if (start.level === 'endless' && opts.until === undefined) throw new Error('A Free Play replay needs a tick to finish on');
  const cues = cuesOf(strokes, opts.switchAt), watch = opts.watch, base = start.free?.stretch ?? 0;
  let s = forced(start, base, opts.stretches);
  for (let w = start.tick; s.phase === 'play'; w += SAMPLE_TICKS) {
    s = forced(stepTo(s, w), base, opts.stretches);
    if (s.phase !== 'play') break;
    if (opts.until !== undefined && w >= opts.until) {
      s = splashReduce(s, { type: 'finish' });
      break;
    }
    watch?.(s);
    for (const input of cues.get(w) ?? []) s = splashReduce(s, input);
  }
  return s;
}

/** Stored strokes as compact text: each stroke's ticks since the last lift, its first point, its step and its samples. */
export function encodeStrokes(strokes: readonly Stroke[]): string {
  let at = 0;
  return strokes.map(k => {
    const text = [k.down - at, k.from[0], k.from[1], k.step[0], k.step[1], k.samples].join(',');
    at = liftOf(k);
    return text;
  }).join(';');
}
export function decodeStrokes(text: string): Stroke[] {
  let at = 0;
  return text ? text.split(';').map(part => {
    const [d, fx, fy, sx, sy, n] = part.split(',').map(Number);
    const k: Stroke = { down: at + d, from: [fx, fy], step: [sx, sy], samples: n };
    at = liftOf(k);
    return k;
  }) : [];
}

/** Whether every object of a run stayed inside the band: its body at launch and where it comes down. */
export function bandHolds(objects: readonly SplashObject[]): boolean {
  return objects.every(o => [o.launch, o.land].every(t => Math.abs(objectAt(o, t).x) + o.r <= BAND_HALF + 1e-9));
}

/**
 * Why a run's strokes break the bot's limits; empty when they keep them. Each stroke samples every 4 ticks (60 Hz),
 * moves no faster than 3 H/s between samples, touches down no sooner than it was decided, and was planned from a
 * sight at least 0.35 s older than that decision; between strokes the finger is lifted at least 0.15 s.
 */
export function playedProblems(strokes: readonly Played[]): string[] {
  const out = strokeProblems(strokes.map(p => p.stroke));
  strokes.forEach((p, n) => {
    if (p.stroke.down < p.decided) out.push(`stroke ${n} touches down before it was decided`);
    if (p.decided - p.sight < REACTION_TICKS) out.push(`stroke ${n} was decided under 0.35 s after what it saw`);
  });
  return out;
}

/** The limits a stroke list alone shows, stored runs included: 60 Hz samples, at least two, no faster than 3 H/s, and a 0.15 s lift between. */
export function strokeProblems(strokes: readonly Stroke[]): string[] {
  const out: string[] = [], most = (MAX_SPEED * SAMPLE_TICKS) / TICKS_PER_SECOND;
  strokes.forEach((k, n) => {
    if (k.down % SAMPLE_TICKS) out.push(`stroke ${n} touches down off the 60 Hz grid`);
    if (!Number.isInteger(k.samples) || k.samples < 2) out.push(`stroke ${n} has ${k.samples} sample`);
    for (let i = 1; i < k.samples; i++) {
      const a = strokePoint(k, i - 1), b = strokePoint(k, i);
      if (Math.hypot(b.x - a.x, b.y - a.y) > most) { out.push(`stroke ${n} moves faster than 3 H/s`); break; }
    }
    if (n > 0 && k.down - liftOf(strokes[n - 1]) < LIFT_TICKS) out.push(`stroke ${n} touches down under 0.15 s after the lift before`);
  });
  return out;
}
