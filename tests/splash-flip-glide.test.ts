/**
 * splash p1.26: Flip glides in and out of the water, and his whole body is always in view (play/dolphin.ts
 * `flipPath`, play/flipRings.ts). Drawing only: no rule, score, seed or save changes.
 *
 * Real rounds, played by the planning bot and replayed through the engine tick by tick (240 a second), with the end
 * beat after them: every seed of every World 1 level, and 150 s of Free Play ended with Finish, with Reduce Motion off
 * and on.
 * - **Continuity.** From each tick to the next, his middle moves no more than `STEP` (a top speed of `TOP_SPEED` H/s),
 *   and his pitch, roll and heading turn no more than `TURN` (a top turn of `TOP_TURN` radians a second). His fastest
 *   designed motion is the end beat's cheer leaving the water (3.67 H/s; under Reduce Motion, a leap carrying him
 *   across, 3.37 H/s), and his quickest turns are his pitch as a leap begins from a cheer's dive (13.8 rad/s) and his
 *   heading as he turns round in the waves (11.8 rad/s; none under Reduce Motion). The bounds, 4 H/s and 15 rad/s, sit
 *   just above those. The old exit snap moved him 0.35 H in one tick (84 H/s), and the old entry snap turned him
 *   1.1 rad in one tick (264 rad/s).
 * - **Which way he faces:** every toss's leap faces right; he turns round to swim left, and back before he rears up.
 * - **The right way up,** with his heading: his back never turns away from the viewer past a sliver, so his belly
 *   never faces the camera, facing left or right.
 * - **Under the next launch point:** at every toss's launch tick his middle is where that toss leaves the water (as
 *   kept on screen), facing right, and, unless he is fresh from a cheer, he has reared up nose up, so the leap
 *   begins where the swim ended.
 * - **Reduce Motion:** his rest spot is under the next launch point: each toss's leap carries him there through the
 *   air, and between tosses he lies still in the waves, never moving across.
 * - **Whole on screen.** In every view the view seam covers (phones sideways, iPads both ways, the narrow windows),
 *   every point of his real mesh at every 60th of a second of W1 (every level, and every seed of W1-8) and Free Play
 *   is drawn inside the screen's left and right edges. `FLIP_REACH` holds every point of the mesh.
 * - **Rings where he crosses.** Each time his middle goes down through his resting height at the end of a leap, an
 *   'in' ring begins there, at his own x then; and each 'out' ring stands at his x as he leaves.
 *
 * Planted faults (each fails here): the old pose (resting under the latest toss, leaping from the next: the exit snap;
 * the leap's nose-down end cut to rest: the entry snap); no screen room (W1-8 cuts him on the upright iPad); a drift
 * across the waves between tosses under Reduce Motion, and rearing up in them before each toss; rings at the latest
 * toss's launch point.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DIVE_SECONDS, dolphinAt, FLIP_LENGTH, FLIP_REACH, FLIP_Z, LEAP_SECONDS, REST_Y, type Dolphin, type FlipRoom } from '../src/arcade/games/fruit-splash/play/dolphin';
import { endBeatSeconds } from '../src/arcade/games/fruit-splash/play/endBeat';
import { flipRings, type FlipRing } from '../src/arcade/games/fruit-splash/play/flipRings';
import { CHEER_SECONDS } from '../src/arcade/games/fruit-splash/play/frame';
import { liftOf, playFrom, playRound, SAMPLE_TICKS, stepTo, strokePoint, type Run } from '../src/arcade/games/fruit-splash/splash/bot';
import { createSplash, splashReduce, type SplashInput, type SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel, splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { CAMERA_DISTANCE } from '../src/arcade/games/fruit-splash/three/camera';
import { dolphinGeometry } from '../src/arcade/games/fruit-splash/three/pieces';
import { devices, viewOf } from './helpers/splash-devices';

/** The top speed and top turn allowed, and so the most from one tick to the next. */
const TOP_SPEED = 4, TOP_TURN = 15;
const STEP = TOP_SPEED / TICKS_PER_SECOND, TURN = TOP_TURN / TICKS_PER_SECOND;
const phone = viewOf(devices.find(d => d.label === 'iPhone 15 sideways, one way round, text 1')!), PHONE: FlipRoom = phone.camera;
const FREE_SECONDS = 150;

type Pose = (s: SplashState, clock: number, cheer: number | null, reduced: boolean, afterEnd?: number, room?: FlipRoom) => Dolphin;
type Round = { tag: string; ticks: SplashState[]; end: SplashState };

/** The bot's run of a round replayed tick by tick: every state the engine passes through, before that tick's inputs. */
function replayTicks(start: SplashState, run: Run, until?: number): { ticks: SplashState[]; end: SplashState } {
  const cues = new Map<number, SplashInput[]>(), add = (t: number, i: SplashInput) => { const l = cues.get(t); if (l) l.push(i); else cues.set(t, [i]); };
  run.strokes.forEach((p, n) => {
    const k = p.stroke;
    for (let i = 0; i < k.samples; i++) { const q = strokePoint(k, i); add(k.down + i * SAMPLE_TICKS, i ? { type: 'move', id: n + 1, x: q.x, y: q.y } : { type: 'down', id: n + 1, x: q.x, y: q.y }); }
    add(liftOf(k), { type: 'up', id: n + 1 });
  });
  const ticks: SplashState[] = [];
  let s = start;
  for (let w = start.tick; s.phase === 'play'; w++) {
    s = stepTo(s, w);
    if (s.phase !== 'play') break;
    if (until !== undefined && w >= until) { s = splashReduce(s, { type: 'finish' }); break; }
    ticks.push(s);
    for (const input of cues.get(w) ?? []) s = splashReduce(s, input);
  }
  return { ticks, end: s };
}

const rounds = new Map<string, Round>();
function round(tag: string): Round {
  let r = rounds.get(tag);
  if (r) return r;
  if (tag === 'free') {
    const start = createSplash('endless', 3, false), until = FREE_SECONDS * TICKS_PER_SECOND, run = playFrom(start, { until });
    r = { tag, ...replayTicks(start, run, until) };
    expect(r.end.score, 'the replay matches the bot\'s run').toBe(run.state.score);
  } else {
    const [id, k] = tag.split(' '), level = splashLevel(id as 'w1-1'), seed = level.seeds[Number(k)], run = playRound(level, seed, false);
    r = { tag, ...replayTicks(createSplash(level, seed, false), run) };
    expect(r.end.score, 'the replay matches the bot\'s run').toBe(run.state.score);
  }
  rounds.set(tag, r);
  return r;
}
const W1 = splashLevels.filter(l => l.world === 'w1').flatMap(l => l.seeds.map((_, k) => `${l.id} ${k}`));

/** The newest big splash's age as the frame passes it to Flip (frame.ts). */
function cheerOf(s: SplashState, after = 0): number | null {
  let best: number | null = null;
  for (const e of s.events) if (e.kind === 'bigSplash') { const t = (s.tick - e.tick) / TICKS_PER_SECOND + after; if (t < CHEER_SECONDS && (best === null || t < best)) best = t; }
  return best;
}

/** Flip on every tick of a round and its end beat, as the board draws him: `step` ticks apart. */
function posesOf(r: Round, reduced: boolean, room: FlipRoom | undefined, pose: Pose = dolphinAt, step = 1): { at: string; s: SplashState; d: Dolphin; after?: number }[] {
  const out: { at: string; s: SplashState; d: Dolphin; after?: number }[] = [];
  for (let i = 0; i < r.ticks.length; i += step) { const s = r.ticks[i]; out.push({ at: `tick ${s.tick}`, s, d: pose(s, s.tick / TICKS_PER_SECOND, cheerOf(s), reduced, undefined, room) }); }
  const end = r.end, beat = endBeatSeconds(reduced, end), clock = end.tick / TICKS_PER_SECOND;
  for (let k = 0; k * step <= beat * TICKS_PER_SECOND; k++) {
    const after = (k * step) / TICKS_PER_SECOND;
    out.push({ at: `end beat ${after.toFixed(4)} s`, s: end, after, d: pose(end, clock + after, cheerOf(end, after), reduced, after, room) });
  }
  return out;
}

/** Where he jumps or turns too fast between ticks, the worst of each, and whether his belly ever faces the camera. */
function continuity(r: Round, reduced: boolean, pose: Pose = dolphinAt) {
  const ps = posesOf(r, reduced, PHONE, pose), worst = { move: 0, pitch: 0, roll: 0, yaw: 0, moveAt: '', turnAt: '' }, wrong: string[] = [];
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3();
  for (let i = 0; i < ps.length; i++) {
    const d = ps[i].d;
    up.set(0, 1, 0).applyQuaternion(q.setFromEuler(new Euler(d.roll, d.yaw ?? 0, d.pitch, 'YZX')));
    if (up.z < -0.05 && wrong.length < 5) wrong.push(`${r.tag} ${ps[i].at}: belly toward the camera (${up.z.toFixed(3)})`);
    if (!i) continue;
    const a = ps[i - 1].d, move = Math.hypot(d.x - a.x, d.y - a.y), turns = { pitch: Math.abs(d.pitch - a.pitch), roll: Math.abs(d.roll - a.roll), yaw: Math.abs((d.yaw ?? 0) - (a.yaw ?? 0)) };
    if (move > worst.move) Object.assign(worst, { move, moveAt: `${r.tag} ${ps[i].at}` });
    for (const k of ['pitch', 'roll', 'yaw'] as const) if (turns[k] > worst[k]) { worst[k] = turns[k]; worst.turnAt = `${r.tag} ${ps[i].at} (${k})`; }
    if ((move > STEP || Math.max(turns.pitch, turns.roll, turns.yaw) > TURN) && wrong.length < 5) wrong.push(`${r.tag} ${ps[i - 1].at} → ${ps[i].at}: moved ${move.toFixed(4)} H, turned ${JSON.stringify(Object.fromEntries(Object.entries(turns).map(([k, v]) => [k, +v.toFixed(4)])))}`);
  }
  void m;
  return { worst, wrong, poses: ps.length };
}

/** The tosses of a round: each one's launch tick and where it leaves the water (drawn, on the launch plane). */
function launches(r: Round): { tick: number; x: number }[] {
  const out: { tick: number; x: number }[] = [];
  let seen = -1;
  for (const s of r.ticks) if (s.tossed !== seen && s.toss.length) {
    seen = s.tossed;
    const fruit = s.toss.filter(o => o.kind !== 'puffer'), use = fruit.length ? fruit : s.toss;
    out.push({ tick: Math.min(...s.toss.map(o => o.launch)), x: use.reduce((a, o) => a + o.x0, 0) / use.length });
  }
  return out;
}

/** The old pose (before splash p1.26), for the planted faults: resting under the latest toss, leaping from the next, cut to rest. */
const oldPose: Pose = (s, clock, cheer, reduced, afterEnd) => {
  const real = dolphinAt(s, clock, cheer, reduced, afterEnd);
  let x = 0, launch = Infinity;
  for (const o of s.toss) { x += o.x0; launch = Math.min(launch, o.launch); }
  x = s.toss.length ? (x / s.toss.length) * ((CAMERA_DISTANCE - FLIP_Z) / CAMERA_DISTANCE) : 0;
  const t = (s.tick - launch) / TICKS_PER_SECOND;
  if (s.phase === 'play' && cheer === null && !(t >= 0 && t < LEAP_SECONDS)) return { ...real, x, y: REST_Y, pitch: 0, roll: 0, yaw: 0, pose: 'rest' };
  if (s.phase === 'play' && cheer === null) { const u = t / LEAP_SECONDS; return { ...real, x, y: REST_Y + 0.32 * Math.sin(Math.PI * u) ** 0.6, pitch: 1.1 * (1 - 2 * u), roll: 0, yaw: 0, pose: 'flip' }; }
  return { ...real, x };
};

describe('Flip moves without a break', () => {
  for (const reduced of [false, true]) {
    it(`every tick of every W1 seed${reduced ? ', under Reduce Motion' : ''}: no jump, no snap of pose, never belly up`, () => {
      const worst = { move: 0, pitch: 0, roll: 0, yaw: 0, moveAt: '', turnAt: '' }, wrong: string[] = [];
      let poses = 0;
      for (const tag of W1) {
        const got = continuity(round(tag), reduced);
        poses += got.poses;
        wrong.push(...got.wrong);
        if (got.worst.move > worst.move) Object.assign(worst, { move: got.worst.move, moveAt: got.worst.moveAt });
        for (const k of ['pitch', 'roll', 'yaw'] as const) if (got.worst[k] > worst[k]) { worst[k] = got.worst[k]; worst.turnAt = got.worst.turnAt; }
      }
      console.log(`W1${reduced ? ' RM' : ''}: ${poses} poses; fastest ${(worst.move * TICKS_PER_SECOND).toFixed(2)} H/s at ${worst.moveAt}; quickest turns (rad/s) pitch ${(worst.pitch * TICKS_PER_SECOND).toFixed(2)}, roll ${(worst.roll * TICKS_PER_SECOND).toFixed(2)}, heading ${(worst.yaw * TICKS_PER_SECOND).toFixed(2)} (${worst.turnAt})`);
      expect(wrong).toEqual([]);
    }, 600000);

    it(`${FREE_SECONDS} s of Free Play${reduced ? ', under Reduce Motion' : ''}: no jump, no snap of pose, never belly up`, () => {
      const got = continuity(round('free'), reduced), w = got.worst;
      console.log(`Free Play${reduced ? ' RM' : ''}: ${got.poses} poses; fastest ${(w.move * TICKS_PER_SECOND).toFixed(2)} H/s at ${w.moveAt}; quickest turns (rad/s) pitch ${(w.pitch * TICKS_PER_SECOND).toFixed(2)}, roll ${(w.roll * TICKS_PER_SECOND).toFixed(2)}, heading ${(w.yaw * TICKS_PER_SECOND).toFixed(2)} (${w.turnAt})`);
      expect(got.wrong).toEqual([]);
    }, 600000);
  }

  it('at each toss\'s launch tick he is under its launch point, nose up: the leap begins where the swim ended', () => {
    const wrong: string[] = [];
    const k = (CAMERA_DISTANCE - FLIP_Z) / CAMERA_DISTANCE;
    for (const tag of [...W1.filter(t => t.endsWith(' 0')), 'free']) {
      const r = round(tag), byTick = new Map(r.ticks.map(s => [s.tick, s]));
      const ls = launches(r);
      ls.forEach(l => {
        const s = byTick.get(l.tick);
        if (!s) return;
        for (const reduced of [false, true]) {
          const d = dolphinAt(s, l.tick / TICKS_PER_SECOND, cheerOf(s), reduced, undefined, PHONE);
          if (d.pose !== 'flip') continue; // a cheer under way carries on
          // Fresh from a cheer's dive, his leap begins from the pose he is in; otherwise he has reared up, nose up, or
          // under Reduce Motion he is lying flat, still, and the leap blends from there.
          const fresh = s.events.some(e => e.kind === 'bigSplash'), pitch = reduced ? 0 : 1.1;
          // And he faces right for it, as every toss's leap has, whichever way he swam there.
          if (Math.abs(d.x - l.x * k) > 1e-9 || Math.abs(d.yaw ?? 0) > 1e-9 || (!fresh && (Math.abs(d.pitch - pitch) > 1e-6 || Math.abs(d.y - REST_Y) > 1e-6))) wrong.push(`${tag}${reduced ? ' RM' : ''} launch ${l.tick}: x ${d.x.toFixed(4)} for ${(l.x * k).toFixed(4)}, yaw ${(d.yaw ?? 0).toFixed(3)}, pitch ${d.pitch.toFixed(3)}, y ${d.y.toFixed(4)}`);
        }
      });
    }
    expect(wrong).toEqual([]);
  }, 600000);

  it('under Reduce Motion he never moves across between tosses: his leap carries him to his next rest spot, and there he lies still', () => {
    const wrong: string[] = [], shares: Record<string, string> = {};
    let carried = 0;
    for (const tag of [...W1.filter(t => t.endsWith(' 0')), 'free']) {
      const ps = posesOf(round(tag), true, PHONE, dolphinAt, 2), when = (p: (typeof ps)[number]) => p.s.tick / TICKS_PER_SECOND + (p.after ?? 0);
      let leapt = -Infinity, diving = 0;
      for (let i = 1; i < ps.length; i++) {
        const a = ps[i - 1].d, d = ps[i].d;
        if (a.pose !== 'rest') leapt = when(ps[i - 1]);
        // He never turns under Reduce Motion.
        if (Math.abs(d.yaw ?? 0) > 1e-12 && wrong.length < 5) wrong.push(`${tag} ${ps[i].at}: turned`);
        if (a.pose !== 'rest' || d.pose !== 'rest') { if (Math.abs(d.x - a.x) > 1e-12) carried++; continue; }
        // Between tosses, in the waves: still, but for the short dive just after a leap ends (`DIVE_SECONDS` at the
        // most, when the next leap comes before a quicker one would end).
        if (JSON.stringify(a) === JSON.stringify(d)) continue;
        diving++;
        if (when(ps[i]) - leapt > DIVE_SECONDS + 1e-9 && wrong.length < 5) wrong.push(`${tag} ${ps[i].at}: moved between tosses, ${(when(ps[i]) - leapt).toFixed(3)} s after his leap (${Math.abs(d.x - a.x) > 1e-12 ? 'across' : 'in place'})`);
      }
      // Lying flat and still in the waves for a share of every round: all of it but his leaps and their dives.
      const lying = ps.filter(p => p.d.pose === 'rest' && Math.abs(p.d.y - REST_Y) < 1e-12 && Math.abs(p.d.pitch) < 1e-12);
      const leaping = ps.filter(p => p.d.pose !== 'rest').length;
      shares[tag] = `lying ${(lying.length / ps.length).toFixed(3)}, leaping ${(leaping / ps.length).toFixed(3)}, diving ${(diving / ps.length).toFixed(3)}`;
      expect(lying.length / ps.length, tag).toBeGreaterThan(0.1);
    }
    console.log('Reduce Motion, share of each round:', shares);
    console.log(`Reduce Motion: ${carried} samples carried across in a leap, none between tosses`);
    expect(carried).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  }, 600000);

  it('planted fault: under Reduce Motion, rearing up in the waves before each toss (p1.26\'s first build) fails', () => {
    const rear: Pose = (s, clock, cheer, reduced, afterEnd, room) => {
      const d = dolphinAt(s, clock, cheer, reduced, afterEnd, room), next = s.nextToss ?? -1;
      if (d.pose !== 'rest' || next < 0) return d;
      const soon = (next - s.tick) / TICKS_PER_SECOND;
      return soon < 0.4 ? { ...d, pitch: d.pitch + 1.1 * (1 - soon / 0.4) } : d;
    };
    const ps = posesOf(round('w1-1 0'), true, PHONE, rear, 2), when = (p: (typeof ps)[number]) => p.s.tick / TICKS_PER_SECOND + (p.after ?? 0);
    let leapt = -Infinity, moved = 0;
    for (let i = 1; i < ps.length; i++) {
      if (ps[i - 1].d.pose !== 'rest') leapt = when(ps[i - 1]);
      if (ps[i - 1].d.pose === 'rest' && ps[i].d.pose === 'rest' && JSON.stringify(ps[i - 1].d) !== JSON.stringify(ps[i].d) && when(ps[i]) - leapt > DIVE_SECONDS + 1e-9) moved++;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('planted fault: under Reduce Motion, moving across in the waves between tosses fails', () => {
    const wrong: string[] = [];
    const slide: Pose = (s, clock, cheer, reduced, afterEnd, room) => { const d = dolphinAt(s, clock, cheer, reduced, afterEnd, room); return d.pose === 'rest' ? { ...d, x: d.x + 0.01 * Math.sin(s.tick / 100) } : d; };
    const ps = posesOf(round('w1-1 0'), true, PHONE, slide, 2);
    for (let i = 1; i < ps.length; i++) if (ps[i - 1].d.pose === 'rest' && ps[i].d.pose === 'rest' && Math.abs(ps[i].d.x - ps[i - 1].d.x) > 1e-12) wrong.push(ps[i].at);
    expect(wrong.length).toBeGreaterThan(0);
  });

  it('planted fault: the old pose (rest under the latest toss, then the leap\'s snap) fails, at the exit and at the entry', () => {
    const got = continuity(round('w1-1 0'), false, oldPose);
    console.log('the old pose:', got.wrong.slice(0, 3));
    expect(got.wrong.some(w => /moved 0\.[1-9]/.test(w))).toBe(true);
    expect(got.wrong.some(w => /"pitch":1\.\d/.test(w))).toBe(true);
  }, 600000);
});

/** Every point of his mesh, once. */
const points = (() => {
  const p = dolphinGeometry().getAttribute('position'), seen = new Set<string>(), out: Vector3[] = [];
  for (let i = 0; i < p.count; i++) { const v = new Vector3().fromBufferAttribute(p, i), key = [v.x, v.y, v.z].map(n => n.toFixed(5)).join(); if (!seen.has(key)) { seen.add(key); out.push(v); } }
  return out;
})();
/** How far past the screen's left or right edge his mesh is drawn at a pose (lagoon units; at most 0 is whole). */
function past(d: Dolphin, room: FlipRoom): number {
  const m = new Matrix4().compose(new Vector3(d.x, d.y, d.z), new Quaternion().setFromEuler(new Euler(d.roll, d.yaw ?? 0, d.pitch, 'YZX')), new Vector3(FLIP_LENGTH, FLIP_LENGTH, FLIP_LENGTH));
  const e = m.elements, D = CAMERA_DISTANCE;
  let worst = -Infinity;
  for (const v of points) {
    const X = e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12], Y = e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13], Z = e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14];
    if (Y <= 0) continue; // under the water: not drawn
    const x = (X * D) / (D - Z);
    worst = Math.max(worst, room.left - x, x - room.right);
  }
  return worst;
}

describe('Flip is whole on screen', () => {
  it('his reach holds every point of his mesh', () => {
    expect(Math.max(...points.map(v => v.length()))).toBeLessThanOrEqual(FLIP_REACH);
  });

  it('in every view the view seam covers, through every W1 level, every W1-8 seed and Free Play: no point of him past an edge', () => {
    const tags = [...new Set([...W1.filter(t => t.endsWith(' 0')), ...W1.filter(t => t.startsWith('w1-8')), 'free'])], report: Record<string, string> = {}, wrong: string[] = [];
    for (const dv of devices) {
      const room = viewOf(dv).camera;
      let worst = -Infinity, at = '', n = 0;
      for (const tag of tags) for (const reduced of [false, true]) {
        if (reduced && !tag.startsWith('w1-8')) continue;
        for (const p of posesOf(round(tag), reduced, room, dolphinAt, 4)) {
          n++;
          const out = past(p.d, room);
          if (out > worst) { worst = out; at = `${tag}${reduced ? ' RM' : ''} ${p.at}`; }
          if (out > 0 && wrong.length < 5) wrong.push(`${dv.label}, ${tag}${reduced ? ' RM' : ''} ${p.at}: ${(out * viewOf(dv).H).toFixed(1)} pt past the edge`);
        }
      }
      report[dv.label] = `${n} poses; nearest an edge ${(-worst * viewOf(dv).H).toFixed(1)} pt in (${at})`;
    }
    console.log('Flip against the screen edges:', report);
    expect(wrong).toEqual([]);
  }, 600000);

  it('planted fault: with no room given, W1-8 on the upright iPad cuts him at an edge', () => {
    const up = devices.find(d => d.label === 'iPad mini upright, text 1')!, room = viewOf(up).camera;
    let worst = -Infinity;
    for (let k = 0; k < 8; k++) for (const p of posesOf(round(`w1-8 ${k}`), false, undefined, dolphinAt, 8)) worst = Math.max(worst, past(p.d, room));
    console.log(`no room: ${(worst * viewOf(up).H).toFixed(1)} pt past the edge`);
    expect(worst).toBeGreaterThan(0);
  }, 600000);
});

describe('Flip\'s rings stand where he crosses the water', () => {
  /** Each tick where his middle goes down through his resting height at a leap's end, or up at its start: a ring of that kind begins there, at his x. */
  function rings(tag: string, ring = flipRings) {
    const r = round(tag), wrong: string[] = [];
    let ins = 0, outs = 0;
    const ps = posesOf(r, false, PHONE);
    for (let i = 1; i < ps.length; i++) {
      const a = ps[i - 1], b = ps[i];
      const kind: FlipRing['kind'] | null = a.d.y > REST_Y + 1e-9 && b.d.y <= REST_Y + 1e-9 && a.d.pose !== 'rest' ? 'in' : a.d.y <= REST_Y + 1e-9 && b.d.y > REST_Y + 0.004 && b.d.pose !== 'rest' ? 'out' : null;
      // Back down to the surface just as the next leap begins, he bounces straight out again: one ring, the leap's out.
      const either = kind === 'in' && b.d.pose !== 'rest';
      if (!kind) continue;
      if (kind === 'in') ins++; else outs++;
      // Each ring begun within a tick of the crossing, once, as the frames around it draw it (its birth, board seconds).
      const born = new Map<string, FlipRing>();
      for (const p of [a, b, ps[i + 1]].filter(Boolean)) {
        const T = p.s.tick / TICKS_PER_SECOND + (p.after ?? 0);
        for (const g of ring(p.s, p.s.tick / TICKS_PER_SECOND, false, p.after, undefined, PHONE)) if ((g.kind === kind || either) && g.age <= 2 / TICKS_PER_SECOND) born.set((T - g.age).toFixed(5), g);
      }
      const fresh = [...born.values()];
      if (fresh.length !== 1 || Math.abs(fresh[0].x - b.d.x) > 1e-6) wrong.push(`${tag} ${b.at}: ${fresh.length} fresh '${kind}' rings${fresh[0] ? ` at x ${fresh[0].x.toFixed(4)}, he is at ${b.d.x.toFixed(4)}` : ''}`);
    }
    return { ins, outs, wrong };
  }

  for (const tag of ['w1-4 0', 'w1-8 0', 'free']) {
    it(`${tag}: each ring begins at the tick and the place he crosses`, () => {
      const got = rings(tag);
      console.log(`${tag}: ${got.outs} times out, ${got.ins} back in; wrong: ${got.wrong.length}`);
      expect(got.ins).toBeGreaterThan(20);
      expect(got.outs).toBeGreaterThan(20);
      expect(got.wrong).toEqual([]);
    }, 600000);
  }

  it('planted fault: rings at the latest toss\'s launch point fail where he swam on', () => {
    const k = (CAMERA_DISTANCE - FLIP_Z) / CAMERA_DISTANCE;
    const atToss: typeof flipRings = (s, ...rest) => flipRings(s, ...rest).map(g => ({ ...g, x: s.toss.length ? (s.toss.reduce((a, o) => a + o.x0, 0) / s.toss.length) * k + 0.01 : g.x }));
    expect(rings('w1-4 0', atToss).wrong.length).toBeGreaterThan(0);
  }, 600000);
});
