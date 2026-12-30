/**
 * Flip, the wild spinner dolphin, as drawn (splash p1.15; spec-fruit-splash "Flip", "Controls and access"; design note
 * §3, `SplashFrame.flip`). Not to be confused with the 180° screen flip (play/flip.ts, useFlip.ts, `SplashRun.flip`).
 *
 * Pure and drawing only: Flip is never an engine object, so no cut can reach him and nothing in the round depends on
 * him. His pose is worked out from what the round already holds (its plan of tosses, the latest toss, the big splashes,
 * the round's end) and the board's clock, so swapping him out changes no round: one touch script on the real board,
 * with Flip drawn and with him removed, gives identical engine results, scores, `onEnd` and `onResult`
 * (tests/splash-flip-swap.test.tsx).
 *
 * - **Out in the waves:** his middle is `FLIP_Z` behind the launch plane, and no point of him ever comes nearer than
 *   `DEPTH.flip`, behind the halves' plane and so behind every whole fruit and puffer fish: with the depth test, he can
 *   never cover one (design note §3). He is never nearer the shore than the fruit.
 * - **One unbroken path** (splash p1.26): every part of his pose (where he is, his pitch, roll and heading) moves
 *   continuously from tick to tick through the whole round, its end beat included (tests/splash-flip-glide.test.ts).
 *   - **To the next toss:** the round's plan says where and when each toss leaves the water (a level's from its seed,
 *     Free Play's from its stretches), so after each dive he swims across the waves to the next launch point, arriving
 *     `SWIM_LEAD` before it leaves. Then he rears up, nose up (`WIND_UP_SECONDS`), and leaves the water on the toss's
 *     own launch tick, as before. Should the next toss come too soon for a swim, he leaps from where he is and the arc
 *     carries him to the launch point (`CARRY_SECONDS`).
 *   - **Which way he faces:** every toss's leap faces right, as ever, so each one reads as the leap checked against
 *     every sky (tests/splash-trial-polish.test.ts; nose down facing left, his flukes stand against the pale sky over
 *     the horizon). To swim left he turns round in the waves after his dive, swims, and turns back to the right before
 *     he rears up (`TURN_SECONDS`); with too little time for both turns, he only half turns, or not at all.
 *   - **Each toss:** as a toss leaves the water he leaps up behind it, nose up to nose down, rocking once along his body.
 *   - **Back in:** each leap ends nose down at his resting height, and he carries on down under the water (`DIVE_SECONDS`)
 *     while his pitch eases back to level, then surfaces to rest: never a one-frame change of pose.
 *   - **A leap from any pose:** a big splash's cheer, or the round's end, can begin while he is in another leap or
 *     under the water; that leap starts from the pose he is in and blends into its own shape over `BLEND_SECONDS`.
 * - **A big splash:** he leaps high and rocks twice, for the `bigSplash` event's first second (frame.ts, CHEER_SECONDS).
 * - **The right way up** (splash p1.21): he never spins belly-up. Each rock turns his back toward the viewer, no more than
 *   `LEAN`, and back, so his eye and smile read the right way up through the whole leap and his belly never faces the
 *   viewer (tests/splash-flip-face.test.ts). Facing left, the same rock is a roll the other way.
 * - **The round's end:** he leaps once to cheer through the end beat (endBeat.ts, splash p1.21), and dives on under the
 *   water before the beat ends, so the card never opens on him half out of the water (splash p1.23). With no end beat
 *   given (a lesson's round) he leaps again and again.
 * - **Between tosses** he rests in the waves, his back, eye and fin above the water, bobbing gently, so even the first
 *   frame of a round or a "Show me" lesson pictures him (splash p1.20). Before the first toss he rests under its
 *   launch point.
 * - **Seen at each toss:** his leap clears the water fast (`rise`), so his back and fin show from the toss's first
 *   moments, readable on a 390 pt screen (tests/splash-trial-polish.test.ts).
 * - **Whole on screen** (splash p1.26): with the view given (`room`, the screen's edges on the launch plane), every
 *   place he goes is kept far enough inside its left and right edges that no point of him, flukes included, at any
 *   pitch, roll or heading, is ever cut by them (`FLIP_REACH`). On a narrow upright screen he leaps a little in from a
 *   toss near the band's edge.
 * - **Reduce Motion:** he stays still in the waves between tosses (no bob, no rock, no swim, no turn, no rearing up:
 *   each leap starts from him lying flat). He still leaps
 *   with each toss and cheers, since they are what he does. His rest spot is under the next launch point: the second
 *   half of each toss's leap carries him across to it through the air (always facing right), and a
 *   quicker, shallower dive (`DIVE_REDUCED_SECONDS`) has him lying still there soon after, so he never moves across
 *   between tosses. At the round's end he settles from whatever he was doing to rest in the waves (`SETTLE_SECONDS`),
 *   never held in a leap or a dive (splash p1.23).
 * - He never looks upset: one smiling face, whatever happens. A sliced puffer fish changes nothing about him.
 */
import type { SplashState } from '../splash/engine';
import { roundPlan } from '../splash/tosses';
import { splashLevel } from '../splash/levels';
import { pickStretch, stepOf, stretchOf, stretchTicks } from '../splash/stretches';
import { EVENT_TICKS, STRETCH_TICKS, TICKS_PER_SECOND } from '../splash/tuning';
import { CAMERA_DISTANCE } from '../three/camera';
import type { LevelId } from '../../../types';

/** Flip's middle, in H behind the launch plane, out in the waves. */
export const FLIP_Z = -1.2;
/** His length nose to flukes, in H in the world (about 0.32 H as drawn, from out there). */
export const FLIP_LENGTH = 0.38;
/** His leap with each toss, his cheer and his end-of-round leaps: how long each lasts (s) and how high it rises (H above the water). */
export const LEAP_SECONDS = 1.1, LEAP_HEIGHT = 0.32, CHEER_LEAP_SECONDS = 1, CHEER_HEIGHT = 0.5, END_SECONDS = 1.6;
/** Where he rests between tosses: his middle this high above the water's surface, so his back, eye and fin show. */
export const REST_Y = 0.008;
/** His bob in the waves between tosses: how far his middle rises and falls (H) and how far he tips (radians). */
export const BOB_Y = 0.012, BOB_PITCH = 0.06;
/**
 * The round's end beat (splash p1.23): his one cheering leap lasts `END_LEAP_SECONDS`, then he carries on down, nose
 * first, and is wholly under the water by `END_UNDER_SECONDS`, where he stays until the card. Both are inside the
 * beat (endBeat.ts), so the card's entry starts only once he is under.
 */
export const END_LEAP_SECONDS = 0.85, END_UNDER_SECONDS = 1;
/** His middle once he is under: a whole length below the surface, so no part of him shows, at any pitch. */
export const UNDER_Y = -FLIP_LENGTH;
/** How far nose down he is as a leap comes back into the water (and nose up as it leaves). */
const DIVE_PITCH = -1.1;
/**
 * How far any point of him reaches from his middle, in his own lengths: the farthest point of his mesh, the tips of his
 * flukes (three/pieces.ts `dolphinGeometry`; tests/splash-flip-glide.test.ts holds the mesh to it).
 */
export const FLIP_REACH = 0.78;

/** How long after a leap ends he is still going down under the water and levelling out (s). */
export const DIVE_SECONDS = 0.4;
/** How long a leap begun from another pose takes to take on its own shape (s). */
export const BLEND_SECONDS = 0.25;
/** How long he rears up, nose up, before he leaves the water with a toss (s). */
export const WIND_UP_SECONDS = 0.4;
/** His swim to the next launch point: it starts this long after the leap before ends, and ends this long before the toss leaves (s). */
export const SWIM_DELAY = 0.15, SWIM_LEAD = 0.05;
/** The shortest swim he makes, and the longest (s); with less time than the shortest, the next leap carries him instead. */
export const SWIM_SHORTEST = 0.3, SWIM_LONGEST = 1;
/** When the next toss comes too soon for a swim: the first this-many seconds of its leap carry him across to its launch point. */
export const CARRY_SECONDS = 0.45;
/** How long each of his turns round in the waves takes, to face the way he swims and back to the right (s). */
export const TURN_SECONDS = 0.4;
/** Under Reduce Motion his dive back to rest is quicker and shallower, so he is lying still in the waves soon after (s). */
export const DIVE_REDUCED_SECONDS = 0.2;
/** Under Reduce Motion, at the round's end: how long he takes to settle into rest in the waves from whatever he was doing (s). */
export const SETTLE_SECONDS = 0.3;
/** A leap that begins within this of his resting height begins in the waves: his ring shows where it begins (H). */
export const WAVE = 0.015;

export type DolphinPose = 'rest' | 'flip' | 'cheer' | 'end';
/**
 * Flip as drawn: his middle in the world (H; y up from the water's surface at his depth, which hides what is below it),
 * his pitch (nose up is positive, about the screen's axis), his roll (along his body), his heading (`yaw`, radians
 * about the vertical, 0 facing right and π facing left; none is 0), and what he is doing.
 */
export type Dolphin = { readonly x: number; readonly y: number; readonly z: number; readonly pitch: number; readonly roll: number; readonly yaw?: number; readonly pose: DolphinPose };
/** The screen's left and right edges on the launch plane (lagoon units: `SplashView.camera`), so he is kept whole on screen. */
export type FlipRoom = { readonly left: number; readonly right: number };

/** How much nearer a thing at Flip's depth must stand to be drawn at a lagoon x: world x = drawn x × this. */
const AT_FLIP = (CAMERA_DISTANCE - FLIP_Z) / CAMERA_DISTANCE;
const TAU = Math.PI * 2;
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const smooth = (u: number) => { const k = clamp01(u); return k * k * (3 - 2 * k); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * How high a leap is at `u` (0 to 1), as a share of its height: up to the top at the middle and back, rising faster
 * than a plain arch at the start and falling faster at the end, so he is out of the water almost as the toss leaves,
 * yet never faster than a real leap can go (its steepest, at each end, is 2π heights a leap).
 */
export const rise = (u: number) => { const s = Math.sin(Math.PI * clamp01(u)); return 1 - (1 - s) * (1 - s); };
const riseSlope = (u: number) => { const k = clamp01(u), s = Math.sin(Math.PI * k); return 2 * (1 - s) * Math.PI * Math.cos(Math.PI * k); };

/** How far each rock turns his back toward the viewer, in radians (about 30°): his face still reads, the right way up. */
export const LEAN = 0.52;

/**
 * The farthest his middle may stand from the screen's middle on each side, in world x at his depth: far enough in that
 * a point `FLIP_REACH` lengths from it, at his depth or nearer, is drawn inside the edge.
 */
function roomFor(room: FlipRoom | undefined): { lo: number; hi: number } {
  if (!room) return { lo: -Infinity, hi: Infinity };
  const R = FLIP_REACH * FLIP_LENGTH, k = (CAMERA_DISTANCE - FLIP_Z - R) / CAMERA_DISTANCE;
  const lo = room.left * k + R, hi = room.right * k - R;
  return lo <= hi ? { lo, hi } : { lo: (lo + hi) / 2, hi: (lo + hi) / 2 };
}

/** A toss as Flip sees it: where it leaves the water (world x at his depth, kept on screen) and when (board seconds). */
type Point = { readonly x: number; readonly at: number; readonly index: number };
type Planned = { readonly kind: string; readonly x0: number; readonly launch: number };

/** Where a toss leaves the water: the middle of its fruit (a puffer fish only when it brings no fruit), drawn on the launch plane. */
function middleOf(objects: readonly Planned[]): number {
  const fruit = objects.filter(o => o.kind !== 'puffer'), use = fruit.length ? fruit : objects;
  let x = 0;
  for (const o of use) x += o.x0;
  return use.length ? x / use.length : 0;
}

/** Toss `index` of the round as planned (its objects, launch ticks on the round's clock), or null where the state can't say. */
function plannedToss(s: SplashState, index: number): readonly Planned[] | null {
  if (index < 0 || !Number.isInteger(index)) return null;
  if (s.level === 'endless') {
    const f = s.free;
    if (!f) return null;
    let stretch = f.stretch, seed = f.seed, at = f.next + (index - s.tossed);
    if (at >= 0) {
      // The next toss, or an earlier one of this stretch; a stretch not drawn yet is drawn as the engine will draw it.
      if (index > s.tossed) return null;
      if (seed < 0) seed = pickStretch(s.rng, stepOf(stretch)).seed;
    } else {
      // Back through the stretch before, whose seed the round keeps: as the engine's own `freeBack`.
      while (at < 0) {
        if (stretch === 0 || f.stretch - stretch >= 1) return null;
        stretch--;
        seed = f.before;
        at += stretchTicks(stepOf(stretch)).length;
      }
    }
    if (seed < 0) return null;
    const toss = stretchOf(stepOf(stretch), seed).tosses[at];
    if (!toss) return null;
    const shift = stretch * STRETCH_TICKS;
    return toss.objects.map(o => ({ kind: o.kind, x0: o.x0, launch: o.launch + shift }));
  }
  if (typeof s.level !== 'string' || typeof s.seed !== 'number') return null;
  const plan = roundPlan(splashLevel(s.level as LevelId), s.seed)[index];
  return plan ? plan.objects : null;
}

/**
 * The tosses around now: the latest few and the next, each where and when it leaves the water. The latest toss comes
 * from the round itself when the state carries no plan (a test's bare state).
 */
function tossPoints(s: SplashState, keep: (x: number) => number): Point[] {
  const out: Point[] = [], tossed = Math.max(typeof s.tossed === 'number' ? s.tossed : 0, s.toss.length ? 1 : 0);
  const has = (s.nextToss ?? -1) >= 0;
  for (let i = Math.max(0, tossed - 3); i <= (has ? tossed : tossed - 1); i++) {
    // The latest toss as it flies (the plan's own, Helper's puffer fish aside); the plan for the rest, and for the latest when it brought nothing.
    let objects: readonly Planned[] | null = i === tossed - 1 && s.toss.length ? s.toss.map(o => ({ kind: (o as { kind?: string }).kind ?? 'fruit', x0: o.x0, launch: o.launch })) : null;
    objects ??= plannedToss(s, i);
    if (!objects || !objects.length) continue;
    let at = Infinity;
    for (const o of objects) at = Math.min(at, o.launch);
    out.push({ x: keep(middleOf(objects) * AT_FLIP), at: at / TICKS_PER_SECOND, index: i });
  }
  return out;
}

/**
 * His move from one launch point to the next: when it runs, which way he faces for it (+1 right, −1 left), when he
 * turns round to face it (`turn`) and when he turns back to the right for the next leap (`back`).
 */
type Move = { readonly from: number; readonly to: number; readonly a: number; readonly b: number; readonly face: 1 | -1; readonly turn: number; readonly back: number; readonly carry: boolean };

function movesOf(points: readonly Point[], reduced: boolean): Move[] {
  const out: Move[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i], q = points[i + 1], d = q.x - p.x;
    // He faces the way he swims; for a move too small to read, toward the lagoon's middle, where there is more room.
    const face: 1 | -1 = Math.abs(d) >= 0.03 ? (d > 0 ? 1 : -1) : q.x <= 0 ? 1 : -1;
    const ended = p.at + LEAP_SECONDS;
    // Under Reduce Motion his rest spot is under the next launch point: the second half of each toss's leap carries him
    // there through the air, facing right, so he never moves or turns between tosses.
    if (reduced) { out.push({ from: p.x, to: q.x, a: p.at + LEAP_SECONDS / 2, b: ended, face: 1, turn: ended, back: ended, carry: false }); continue; }
    const a = ended + SWIM_DELAY, b = q.at - SWIM_LEAD;
    const carry = b - a < SWIM_SHORTEST;
    // A carry is the next toss's own leap, so he faces right for it.
    if (carry) out.push({ from: p.x, to: q.x, a: q.at, b: q.at + CARRY_SECONDS, face: 1, turn: ended, back: ended, carry });
    // He is round to the right again before he rears up for the toss.
    else out.push({ from: p.x, to: q.x, a: Math.max(a, b - SWIM_LONGEST), b, face, turn: ended, back: q.at - WIND_UP_SECONDS - TURN_SECONDS, carry });
  }
  return out;
}

/** Where he is across the lagoon at board second `t` (world x at his depth). */
function xAt(points: readonly Point[], moves: readonly Move[], t: number): number {
  if (!points.length) return 0;
  let x = points[0].x;
  for (const m of moves) {
    if (t < m.a) break;
    x = t < m.b ? lerp(m.from, m.to, smooth((t - m.a) / (m.b - m.a))) : m.to;
  }
  return x;
}

/**
 * His heading at board second `t`: right (0) for every leap; for a swim to the left he turns round to face it (−π) and
 * back. Facing left is −π: he turns right to left by decreasing his heading and back by increasing it, so his back
 * swings toward the viewer, never away. With the turn back due before the turn round is done, he only half turns
 * (the two eases multiply, so his heading never jumps), and with it due first, he doesn't turn at all.
 */
function yawAt(moves: readonly Move[], t: number): number {
  let m: Move | undefined;
  for (const n of moves) { if (t < n.turn) break; m = n; }
  if (!m || m.face > 0) return 0;
  return -Math.PI * smooth((t - m.turn) / TURN_SECONDS) * (1 - smooth((t - m.back) / TURN_SECONDS));
}

/** One leap: when it begins (board seconds), how long it lasts, how high it rises, how often he rocks, and what it is. */
type Leap = { readonly at: number; readonly long: number; readonly high: number; readonly rocks: number; readonly pose: Exclude<DolphinPose, 'rest'> };
type Vert = { y: number; pitch: number; lean: number };

const shape = (l: Leap, u: number): Vert => ({
  y: REST_Y + l.high * rise(u), pitch: -DIVE_PITCH * (1 - 2 * clamp01(u)), lean: LEAN * Math.sin(Math.PI * l.rocks * clamp01(u)) ** 2,
});
/** The leap's own shape's speed at its end (per second): down, nose turning down, no rock. */
const endSpeed = (l: Leap): Vert => ({ y: (l.high * riseSlope(1)) / l.long, pitch: (2 * DIVE_PITCH) / l.long, lean: 0 });

/**
 * Flip's whole path through the round as it stands: where he is, and his pitch, rock and heading, at any board second
 * up to now. `dolphinAt` draws it at now; flipRings.ts finds where he leaves and re-enters the water on it.
 */
export function flipPath(s: SplashState, clock: number, cheer: number | null, reduced: boolean, afterEnd?: number, room?: FlipRoom) {
  const done = s.phase === 'done', end = s.tick / TICKS_PER_SECOND;
  const now = done ? end + Math.max(0, afterEnd ?? 0) : end;
  const { lo, hi } = roomFor(room), keep = (x: number) => Math.min(hi, Math.max(lo, x));
  const points = tossPoints(s, keep);
  const moves = movesOf(points, reduced);
  const leaps: Leap[] = [];
  // The next toss's leap is listed before it begins, so a dive before it knows it is coming; none begins after the round's end.
  for (const p of points) if (p.at > now - 3 && (!done || p.at <= end + 1e-9)) leaps.push({ at: p.at, long: LEAP_SECONDS, high: LEAP_HEIGHT, rocks: 1, pose: 'flip' });
  const cheers = new Set<number>();
  for (const e of s.events ?? []) if (e.kind === 'bigSplash') cheers.add(e.tick / TICKS_PER_SECOND);
  if (cheer !== null && cheer >= 0) { const at = now - cheer; if (![...cheers].some(c => Math.abs(c - at) < 1e-6)) cheers.add(at); }
  for (const at of cheers) if (at <= now + 1e-9) leaps.push({ at, long: CHEER_LEAP_SECONDS, high: CHEER_HEIGHT, rocks: 2, pose: 'cheer' });
  const ending = done && !reduced && afterEnd !== undefined;
  if (ending) leaps.push({ at: end, long: END_LEAP_SECONDS, high: CHEER_HEIGHT, rocks: 1, pose: 'end' });
  leaps.sort((a, b) => a.at - b.at || (a.pose === 'end' ? 1 : b.pose === 'end' ? -1 : 0));
  const launches = points.map(p => p.at);
  // When each leap's dive ends. The round keeps a big splash's event for `EVENT_TICKS` only, so a leap that follows a
  // cheer by more than that less `BLEND_SECONDS` can't start from the cheer's pose (it would change as the event goes):
  // the cheer's dive is cut short to end just as that leap begins, from rest (at least 0.25 s of dive).
  const forget = EVENT_TICKS / TICKS_PER_SECOND - BLEND_SECONDS;
  // (A cheer's dive is never longer than DIVE_SECONDS, so it has ended before its event goes.)
  // Under Reduce Motion his dive is quicker, unless the next leap comes before a whole dive would end: then, as with
  // it off, that leap begins from the dive, so he never swings from nose down to nose up in a blink.
  const diveEnds = leaps.map((l, i) => {
    const next = leaps[i + 1], ends = l.at + l.long, soon = next !== undefined && next.at < ends + DIVE_SECONDS;
    const full = ends + (reduced && !soon ? DIVE_REDUCED_SECONDS : DIVE_SECONDS);
    return next && l.pose === 'cheer' && next.pose !== 'end' && next.at - l.at > forget - 1e-9 && next.at < full ? next.at : full;
  });

  /** Where he is across the lagoon: through the round, then still where the round left him. */
  const x = (t: number) => xAt(points, moves, done ? Math.min(t, end) : t);
  // He turns round once he is back in the water: after the toss's leap, or after a cheer he was in as that leap ended
  // (nose down late in a cheer, it may start then). He is round to the right again before he rears up for the next
  // toss, so a nose-up pitch never meets a half turn.
  const turns = moves.map(m => {
    let turn = m.turn;
    for (const l of leaps) if (l.pose === 'cheer' && l.at <= turn + 1e-9 && turn < l.at + l.long) turn = l.at + l.long;
    return { ...m, turn };
  });
  const yaw = (t: number) => yawAt(turns, done ? Math.min(t, end) : t);
  /**
   * At rest in the waves at `t`: bobbing and rearing up before a toss, or under Reduce Motion lying still, flat, his
   * leap starting from there (it blends from his pose, `BLEND_SECONDS`).
   */
  const calm = (t: number): Vert => {
    const c = clock - (now - t);
    let y = REST_Y, pitch = 0;
    if (!reduced) { y += BOB_Y * Math.sin((TAU * c) / 2.6); pitch += BOB_PITCH * Math.sin((TAU * c) / 3.1); }
    const next = reduced ? undefined : launches.find(at => at > t - 1e-12 && at - t <= WIND_UP_SECONDS);
    if (next !== undefined) { const k = smooth((t - (next - WIND_UP_SECONDS)) / WIND_UP_SECONDS); y = lerp(y, REST_Y, k); pitch = lerp(pitch, -DIVE_PITCH, k); }
    return { y, pitch, lean: 0 };
  };
  const starts = new Map<number, Vert>();
  /** His pitch, height and rock at `t`, from the first `upto` leaps only (sorted by when they begin). */
  const vert = (t: number, upto = leaps.length): { v: Vert; pose: DolphinPose } => {
    let i = -1;
    for (let k = 0; k < upto; k++) if (leaps[k].at <= t + 1e-12) i = k;
    if (i < 0) return { v: calm(t), pose: 'rest' };
    const l = leaps[i], tau = t - l.at;
    if (tau < l.long) {
      let from = starts.get(i);
      if (!from) { const v0 = vert(l.at, i).v, s0 = shape(l, 0); from = { y: v0.y - s0.y, pitch: v0.pitch - s0.pitch, lean: v0.lean - s0.lean }; starts.set(i, from); }
      const own = shape(l, tau / l.long), k = 1 - smooth(tau / BLEND_SECONDS);
      return { v: { y: own.y + from.y * k, pitch: own.pitch + from.pitch * k, lean: own.lean + from.lean * k }, pose: l.pose };
    }
    const after = tau - l.long;
    if (l.pose === 'end') {
      // Back in the water nose down: on down along his dive until he is wholly under, then still there.
      const k = clamp01(after / (END_UNDER_SECONDS - END_LEAP_SECONDS));
      return { v: { y: REST_Y + (UNDER_Y - REST_Y) * k, pitch: DIVE_PITCH, lean: 0 }, pose: 'end' };
    }
    const c = calm(t);
    const dive = diveEnds[i] - (l.at + l.long);
    if (after >= dive) return { v: c, pose: 'rest' };
    // Down under the water and levelling out: from the leap's end, at its speed, easing into rest (a Hermite blend).
    const te = l.at + l.long, last = shape(l, 1), ce = calm(te), h = 1e-3, cn = calm(te + h), sp = endSpeed(l);
    const u = after / dive, h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = (u ** 3 - 2 * u ** 2 + u) * dive;
    const dev = (k: keyof Vert) => (last[k] - ce[k]) * h00 + (sp[k] - (cn[k] - ce[k]) / h) * h10;
    return { v: { y: c.y + dev('y'), pitch: c.pitch + dev('pitch'), lean: c.lean + dev('lean') }, pose: 'rest' };
  };

  /** His whole pose at board second `t`. */
  const at = (t: number): Dolphin => {
    let { v, pose } = vert(t);
    if (done && reduced) {
      // Under Reduce Motion the round's end has no leap: from where the round left him he settles to rest in the waves.
      const left = vert(end).v, k = 1 - smooth((t - end) / SETTLE_SECONDS);
      v = { y: REST_Y + (left.y - REST_Y) * k, pitch: left.pitch * k, lean: left.lean * k };
      pose = 'rest';
    }
    // Turned toward the viewer mid-turn, a nose-up tip would show his throat: it flattens out as he faces the viewer.
    const heading = yaw(t), side = Math.cos(heading) ** 2;
    return { x: x(t), y: v.y, z: FLIP_Z, pitch: (v.pitch > 0 ? v.pitch * side : v.pitch) + 0, roll: v.lean * Math.cos(heading) + 0, yaw: heading + 0, pose };
  };
  return { now, end, done, leaps, points, moves, at, x, vert: (t: number, upto?: number) => vert(t, upto).v };
}

/**
 * Flip on this tick. `clock` is the board's own seconds of play (it runs while the round plays and at its end, and
 * stops while held); `cheer` is the age in seconds of the newest big splash still cheered, or null; `afterEnd` is the
 * seconds of the round's end beat drawn so far, when the round has one; `room` is the screen's edges, to keep him whole
 * on it.
 */
export function dolphinAt(s: SplashState, clock: number, cheer: number | null, reduced: boolean, afterEnd?: number, room?: FlipRoom): Dolphin {
  const path = flipPath(s, clock, cheer, reduced, afterEnd, room);
  if (path.done && !reduced && afterEnd === undefined) {
    // A finished round with no end beat (a lesson's): he leaps again and again where the round left him.
    const { x, yaw } = path.at(path.end), l: Leap = { at: 0, long: END_SECONDS, high: CHEER_HEIGHT, rocks: 1, pose: 'end' }, v = shape(l, (clock % END_SECONDS) / END_SECONDS);
    return { x, y: v.y, z: FLIP_Z, pitch: v.pitch, roll: v.lean * Math.cos(yaw ?? 0), yaw, pose: 'end' };
  }
  return path.at(path.now);
}
