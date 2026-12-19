/**
 * BB1.15 (issue #283): the 3D beach's living effects, driven by the real engine (spec-beach-ball: "Serve flow,
 * point breath, Match Point, and match-end celebration", Bibi's tiring, Free Play's twists and "Reduce
 * Motion"). Every effect here starts from an engine cue or reads engine state, and is drawn by the real beach
 * (three/BeachWorld.ts) where the engine has it. Covers the engine's cue listener, the four Free Play twist
 * objects on Sunny Sands within 1.0 u of engine state, the hit, bounce and breath effects with 0 px of shake
 * and 0 ms of hitstop, Bibi's tiring and rest, the 1.60 s celebration with pause and resume, Reduce Motion
 * stripping, and each effect pool fading piece by piece. All names here are made up.
 */
import { describe, expect, it, vi } from 'vitest';
import { InstancedMesh, Matrix4, Mesh, ShaderLib, Vector3, type Object3D } from 'three';
import { defaultLook } from '../src/islander/look';
import { beachPlayReduce, beachPlayStep, createBeachPlay, type BeachEvent, type BeachPlayState } from '../src/arcade/games/beach-ball/play/engine';
import { courtFor, ringX } from '../src/arcade/games/beach-ball/play/court';
import { ballAt } from '../src/arcade/games/beach-ball/play/shape';
import { BREATH_TICKS, GUST_RATE, SERVE_WAIT_TICKS, TICK, TICKS_PER_SECOND } from '../src/arcade/games/beach-ball/play/constants';
import {
  BeachEffects,
  CALM_SECONDS,
  CONFETTI,
  FLARE_SECONDS,
  RIPPLE_FROM,
  RIPPLE_SECONDS,
  RIPPLE_TO,
  SPIN_TRAIL,
  type EffectsFrame,
} from '../src/arcade/games/beach-ball/play/effects';
import { beachScene } from '../src/arcade/games/beach-ball/play/scene';
import { BeachWorld, BEACH_POOLS, FLICK_TILT } from '../src/arcade/games/beach-ball/three/BeachWorld';
import { INSTANCE_OPACITY } from '../src/arcade/games/beach-ball/three/batches';
import { RING_INNER_R, TURTLE_REACH } from '../src/arcade/games/beach-ball/three/pieces';
import { BALL_R, PADDLE_W_HELPER, RING_R, RING_Y } from '../src/arcade/games/beach-ball/three/view';
import type { BeachEffectKind, BeachEffectPiece } from '../src/arcade/games/beach-ball/three/frame';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;

/** A match the test plays frame by frame, as the board does: the step's cues feed the effects, on a scene clock that stops while play is held. */
function driver(start: BeachPlayState, reducedMotion = false) {
  const fx = new BeachEffects(), heard: BeachEvent[] = [];
  let s = start, clock = 0, last: EffectsFrame = fx.frame(s, reducedMotion);
  return {
    get s() { return s; },
    set s(next: BeachPlayState) { s = next; },
    get fx() { return last; },
    get clock() { return clock; },
    heard: [] as BeachEvent[],
    /** One drawn frame, returning its effects. */
    frame(dt = FRAME) {
      heard.length = 0;
      s = beachPlayStep(s, { type: 'tick' }, dt, heard);
      if (dt > 0 && s.hold === 'none') clock += dt;
      fx.step(s, heard, clock);
      this.heard.push(...heard);
      last = fx.frame(s, reducedMotion);
      return last;
    },
    frames(seconds: number, until?: (f: EffectsFrame) => boolean) {
      for (let t = 0; t < seconds - 1e-9; t += FRAME) {
        const f = this.frame();
        if (until && until(f)) return f;
      }
      return last;
    },
    input(input: Parameters<typeof beachPlayReduce>[1]) { s = beachPlayReduce(s, input); },
  };
}
const solo = (level: Parameters<typeof createBeachPlay>[0] = 'w1-1', seed = 7) => createBeachPlay(level, seed, false, 'solo', 'gentle', 0);
const together = (level: Parameters<typeof createBeachPlay>[0] = 'w1-1') => createBeachPlay(level, 7, false, 'together', 'gentle', 0);
/** A Free Play match already at `tier`, with the given balls. */
function freeAt(tier: number, balls: BeachPlayState['balls'], points: [number, number] = [tier * 4, 0]): BeachPlayState {
  const s = solo('endless');
  return { ...s, tier, points, balls };
}
const live = (x: number, y: number, vx: number, vy: number, serve = 260) => ballAt(x, y, vx, vy, 0, serve, 0, null);
const waiting = (x: number, y: number) => ballAt(x, y, 0, 260, SERVE_WAIT_TICKS + 200, 260, 0, null);
const goalBall = (scorer: 0 | 1, x = 180) => ballAt(x, scorer === 0 ? -13.9 : 613.9, 0, scorer === 0 ? -300 : 300, 0, 240, 0, null);
const of = (f: EffectsFrame, kind: BeachEffectKind) => f.pieces.filter(p => p.kind === kind);
const scene = (s: BeachPlayState, fx: EffectsFrame, reducedMotion = false) =>
  beachScene(s, { width: 390, height: 844, insets: { top: 47, bottom: 34 }, clock: 1, reducedMotion, design: 'sunhat', fx });

/** Where a mesh's (or one instance's) local origin lands in court units: world x and z. */
function courtAt(o: Object3D, i = -1): { x: number; y: number } {
  o.updateWorldMatrix(true, false);
  const m = new Matrix4();
  if (i >= 0) (o as InstancedMesh).getMatrixAt(i, m); else m.identity();
  m.premultiply(o.matrixWorld);
  const v = new Vector3().applyMatrix4(m);
  return { x: v.x, y: v.z };
}
type Internals = {
  ring: Object3D;
  paddles: { group: Object3D; lit: Mesh; ink: Mesh }[];
  balls: { group: Object3D; trail: Mesh }[];
  tiredOutline: Mesh;
  crowns: { mesh: InstancedMesh };
};
const inside = (w: BeachWorld) => w as unknown as Internals;

describe('every cue reaches the effects', () => {
  it('hands each cue of a frame to the listener in order, as many as the engine counted, and changes nothing in the match', () => {
    // A two-ball Free Play court with a wall bounce and a float ring bounce inside one long frame.
    const start = freeAt(2, [live(30, 300, -300, 160), live(180, 180, 0, 300)], [8, 0]);
    const heard: BeachEvent[] = [];
    const listened = beachPlayStep(start, { type: 'tick' }, 0.4, heard);
    expect(listened).toEqual(beachPlayStep(start, { type: 'tick' }, 0.4));
    expect(heard.length).toBe(listened.event - start.event);
    expect(heard.map(e => e.cue)).toEqual(expect.arrayContaining(['wall', 'ring']));
    expect(heard[heard.length - 1].cue).toBe(listened.cue);
    const wall = heard.find(e => e.cue === 'wall')!;
    expect(wall.ball).toBe(0);
    expect(wall.x).toBeCloseTo(14, 6);
    const ring = heard.find(e => e.cue === 'ring')!;
    expect(ring.ball).toBe(1);
    expect(Math.hypot(ring.x - 180, ring.y - RING_Y)).toBeCloseTo(RING_R + BALL_R, 3);
    // A point says who scored and where the ball left along its end line.
    const point: BeachEvent[] = [];
    const scored = solo();
    scored.balls = [goalBall(0, 90)];
    beachPlayStep(scored, { type: 'tick' }, FRAME, point);
    expect(point).toEqual([{ cue: 'point', ball: 0, x: 90, y: 0, seat: 0, flick: false, vx: 0 }]);
  });

  it('puts the outer listener back after a step inside another one, so neither step loses or borrows a cue', () => {
    const start = freeAt(2, [live(30, 300, -300, 160), live(180, 180, 0, 300)], [8, 0]);
    const inner = solo();
    inner.balls = [goalBall(0, 90)];
    const nested: BeachEvent[] = [];
    let steps = 0;
    // This listener runs two more steps while the outer step is still running: one listened and one not.
    class Nesting extends Array<BeachEvent> {
      push(...events: BeachEvent[]): number {
        if (steps === 0) {
          steps++;
          beachPlayStep(inner, { type: 'tick' }, FRAME, nested);
          beachPlayStep(inner, { type: 'tick' }, FRAME);
        }
        return super.push(...events);
      }
    }
    const outer = new Nesting();
    const listened = beachPlayStep(start, { type: 'tick' }, 0.4, outer);
    expect(outer.length).toBe(listened.event - start.event);
    expect(outer.length).toBeGreaterThan(1);
    expect(outer.every(e => e.cue !== 'point')).toBe(true);
    expect(nested.map(e => e.cue)).toEqual(['point']);
  });

  it('tells a still block from an active flick, and Bibi never flicks', () => {
    const block = solo();
    block.balls = [live(180, 495, 0, 400)];
    const a = driver(block);
    a.frames(0.2, () => a.heard.some(e => e.cue === 'paddle'));
    expect(a.heard.find(e => e.cue === 'paddle')).toMatchObject({ seat: 0, flick: false });
    const flick = solo();
    flick.balls = [live(180, 495, 0, 400)];
    flick.paddles[0] = { x: 180, pvx: 400, finger: { id: 1, x: 180 }, glide: false };
    const b = driver(flick);
    b.frames(0.2, () => b.heard.some(e => e.cue === 'paddle'));
    expect(b.heard.find(e => e.cue === 'paddle')).toMatchObject({ seat: 0, flick: true });
    const bibi = solo();
    bibi.balls = [live(180, 110, 0, -300)];
    bibi.paddles[1] = { x: 180, pvx: -500, finger: null, glide: false };
    const c = driver(bibi);
    c.frames(0.2, () => c.heard.some(e => e.cue === 'paddle'));
    expect(c.heard.find(e => e.cue === 'paddle')).toMatchObject({ seat: 1, flick: false });
  });
});

describe('the four Free Play twist objects on Sunny Sands, within 1.0 u of engine state', () => {
  it('draws the woven float ring (R = 30 u) with the napping turtle inside from Tier 1, never on Tier 0', () => {
    for (const tier of [0, 1, 2, 3, 4, 5]) {
      const d = driver(freeAt(tier, [live(60, 200, 0, 300)]));
      const f = d.frame();
      expect(f.ring, `tier ${tier}`).toEqual(tier >= 1 ? { x: ringX(courtFor('endless', 'solo', tier), d.s.tideClock) } : null);
    }
    const d = driver(freeAt(1, [live(180, 180, 0, 300)]));
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    const turtle = w.ring.children[2];
    const before = { rot: turtle.rotation.y, pos: turtle.position.clone() };
    let rippled = false;
    for (let k = 0; k < 40; k++) {
      const f = d.frame();
      world.update(scene(d.s, f));
      expect(w.ring.visible).toBe(true);
      expect(Math.abs(courtAt(w.ring).x - ringX(courtFor('endless', 'solo', 1), d.s.tideClock))).toBeLessThanOrEqual(1);
      expect(courtAt(w.ring).y).toBe(RING_Y);
      // The bounce ripples out from the ring, outside its 30 u, and the turtle naps on undisturbed.
      for (const r of of(f, 'ring-ripple')) {
        rippled = true;
        expect(r.x).toBe(180);
        expect((r.scale ?? 1) * BALL_R).toBeGreaterThanOrEqual(RIPPLE_FROM - 1e-9);
        expect(RIPPLE_FROM).toBeGreaterThan(RING_R);
      }
      expect(turtle.rotation.y).toBe(before.rot);
      expect(turtle.position.equals(before.pos)).toBe(true);
    }
    expect(d.heard.some(e => e.cue === 'ring')).toBe(true);
    expect(rippled).toBe(true);
    expect(TURTLE_REACH).toBeLessThan(RING_INNER_R);
    world.dispose();
  });

  it('ripples a ring bounce outward from 33 u to 44 u over 0.5 s, and shows a calm 0.25 s steady highlight at 33 u under Reduce Motion', () => {
    for (const reducedMotion of [false, true]) {
      const d = driver(freeAt(1, [live(180, 180, 0, 300)]), reducedMotion);
      d.frames(0.6, g => of(g, 'ring-ripple').length > 0);
      expect(d.heard.some(e => e.cue === 'ring')).toBe(true);
      const shown: BeachEffectPiece[] = [];
      for (let t = 0; t < 0.8; t += FRAME) {
        const g = of(d.frame(), 'ring-ripple');
        if (g.length) shown.push(g[0]);
      }
      const radii = shown.map(r => (r.scale ?? 1) * BALL_R);
      if (reducedMotion) {
        expect(new Set(shown.map(r => r.opacity))).toEqual(new Set([0.7]));
        for (const r of radii) expect(r).toBeCloseTo(RIPPLE_FROM, 6);
        // The frames after the first one that showed it: the highlight lasts 0.25 s, never longer.
        expect(shown.length * FRAME).toBeLessThanOrEqual(CALM_SECONDS + 1e-9);
        expect(shown.length * FRAME).toBeGreaterThan(CALM_SECONDS - 2 * FRAME);
      } else {
        for (let k = 1; k < shown.length; k++) {
          expect(radii[k]).toBeGreaterThanOrEqual(radii[k - 1]);
          expect(shown[k].opacity!).toBeLessThanOrEqual(shown[k - 1].opacity!);
        }
        expect(Math.max(...radii)).toBeLessThanOrEqual(RIPPLE_TO + 1e-9);
        expect(shown.length * FRAME).toBeLessThanOrEqual(RIPPLE_SECONDS + 1e-9);
        expect(shown.length * FRAME).toBeGreaterThan(CALM_SECONDS);
      }
    }
  });
  it('starts the moving float ring at x = 180 with tideClock = 0 at Tier 5, then glides it smoothly with the engine', () => {
    // At 19 points on Tier 4, the 20th point leaves no ball live, so Tier 5 applies on that very tick.
    const d = driver(freeAt(4, [goalBall(0, 120), waiting(228, 350)], [19, 0]));
    const world = new BeachWorld(defaultLook, null);
    const w = inside(world);
    let f = d.frame(TICK);
    expect(d.s.tier).toBe(5);
    expect(d.s.tideClock).toBe(0);
    expect(f.ring).toEqual({ x: 180 });
    world.update(scene(d.s, f));
    expect(Math.abs(courtAt(w.ring).x - 180)).toBeLessThanOrEqual(1);
    let x = f.ring!.x;
    for (let k = 0; k < 120; k++) {
      f = d.frame();
      world.update(scene(d.s, f));
      const engine = ringX(courtFor('endless', 'solo', 5), d.s.tideClock);
      expect(f.ring!.x).toBe(engine);
      expect(Math.abs(courtAt(w.ring).x - engine)).toBeLessThanOrEqual(1);
      // Gliding: never more than the tide's top speed (64 u x 0.65 /s) over one frame's ticks.
      expect(Math.abs(f.ring!.x - x)).toBeLessThanOrEqual(64 * 0.65 * 9 * TICK + 1e-6);
      x = f.ring!.x;
    }
    expect(x).toBeGreaterThan(180 + 20);
    world.dispose();
  });

  it('bends the spin trail along the ball\'s exact past centres on edge-spin shots from Tier 3, and draws none before Tier 3 or under Reduce Motion', () => {
    const edge = (tier: number) => {
      const s = freeAt(tier, [live(214, 480, 0, 300), waiting(228, 350)]);
      s.paddles[0] = { x: 180, pvx: 0, finger: null, glide: false };
      return s;
    };
    for (const [tier, reducedMotion] of [[3, false], [2, false], [3, true]] as const) {
      const d = driver(edge(tier), reducedMotion);
      d.frames(0.3, () => d.heard.some(e => e.cue === 'paddle'));
      expect(d.heard.find(e => e.cue === 'paddle')).toMatchObject({ seat: 0, flick: false });
      const centres: { x: number; y: number }[] = [{ x: d.s.balls[0].x, y: d.s.balls[0].y }];
      let drawn = 0, bend = 0;
      for (let k = 0; k < 18; k++) {
        const f = d.frame();
        centres.unshift({ x: d.s.balls[0].x, y: d.s.balls[0].y });
        const trail = f.balls[0].trail;
        if (!trail) continue;
        drawn++;
        expect(Math.abs(d.s.balls[0].spin)).toBeGreaterThanOrEqual(SPIN_TRAIL);
        // Each sample is one of the ball's own past centres, exactly.
        trail.forEach((p, i) => expect(p).toEqual(centres[i + 1]));
        if (trail.length >= 3) {
          const a = Math.atan2(trail[1].y - trail[0].y, trail[1].x - trail[0].x), b = Math.atan2(trail[trail.length - 1].y - trail[trail.length - 2].y, trail[trail.length - 1].x - trail[trail.length - 2].x);
          bend = Math.max(bend, Math.abs(a - b));
        }
      }
      if (tier === 3 && !reducedMotion) {
        expect(drawn).toBeGreaterThan(10);
        expect(bend).toBeGreaterThan(0.004);
      } else expect(drawn, `tier ${tier} rm ${reducedMotion}`).toBe(0);
    }
    // The beach draws the trail from the drawn ball itself, so its head sits on the ball.
    const d = driver(edge(3));
    d.frames(0.3, () => d.heard.some(e => e.cue === 'paddle'));
    d.frames(0.1);
    const world = new BeachWorld(defaultLook, null);
    world.update(scene(d.s, d.frame()));
    const slot = inside(world).balls[0];
    expect(slot.trail.visible).toBe(true);
    const pos = slot.trail.geometry.getAttribute('position');
    const head = { x: (pos.getX(0) + pos.getX(1)) / 2, y: (pos.getZ(0) + pos.getZ(1)) / 2 };
    expect(Math.hypot(head.x - slot.group.position.x, head.y - slot.group.position.z)).toBeLessThanOrEqual(1);
    world.dispose();
  });

  it('blows the reversing-gust streaks the way the engine\'s wind blows, with the palms swaying, from Tier 4, and none under Reduce Motion', () => {
    for (const tier of [3, 4, 5]) {
      const d = driver(freeAt(tier, [live(100, 200, 40, 300), live(250, 400, -40, -300)]));
      const f = d.frame();
      expect(of(f, 'wind-streak').length > 0, `tier ${tier}`).toBe(tier >= 4);
    }
    // Sample the gust going one way, then the other, as it reverses on the play clock.
    for (const phase of [0.3, Math.PI / GUST_RATE + 0.3]) {
      const s = freeAt(4, [live(100, 200, 40, 300), live(250, 400, -40, -300)]);
      s.tick = Math.round(phase * TICKS_PER_SECOND);
      const d = driver(s);
      const a = d.frame(), b = d.frame();
      const wind = Math.sin(d.s.tick * TICK * GUST_RATE);
      expect(b.gust).toBeCloseTo(wind, 9);
      const moves = of(a, 'wind-streak').map((p, k) => of(b, 'wind-streak')[k].x - p.x).filter(dx => Math.abs(dx) < 50);
      expect(moves.length).toBeGreaterThan(5);
      for (const dx of moves) expect(Math.sign(dx)).toBe(Math.sign(wind));
      for (const p of of(b, 'wind-streak')) expect(p.opacity!).toBeLessThanOrEqual(0.8 * Math.abs(wind) + 1e-9);
      // The palm crowns turn further the way the gust blows, and hold still under Reduce Motion.
      const world = new BeachWorld(defaultLook, null);
      const crowns = inside(world).crowns.mesh;
      const crown = (gust: number, reducedMotion: boolean) => {
        world.update({ ...scene(d.s, b, reducedMotion), gust, clock: 0 });
        const m = new Matrix4();
        crowns.getMatrixAt(0, m);
        return [...m.elements];
      };
      expect(crown(b.gust, false)).not.toEqual(crown(0, false));
      expect(crown(b.gust, true)).toEqual(crown(0, true));
      world.dispose();
      const calm = driver(s, true);
      const rm = calm.frame();
      expect(of(rm, 'wind-streak')).toEqual([]);
      expect(rm.gust).toBe(0);
    }
  });
});

describe('hits, bounces and breaths', () => {
  it('swings the Islander\'s arms toward the shot, and dips the paddle softly on a block or tilts it crisply on a flick, its ends staying within 1 u', () => {
    for (const flicking of [false, true]) {
      const s = solo();
      s.helper = true;
      s.balls = [live(200, 495, 0, 400)];
      s.paddles[0] = { x: 180, pvx: flicking ? 400 : 0, finger: flicking ? { id: 1, x: 180 } : null, glide: false };
      const d = driver(s);
      const f = d.frames(0.2, g => g.seats[0].rebound !== null);
      const hit = d.heard.find(e => e.cue === 'paddle')!;
      expect(f.seats[0].swing).toEqual({ t: 0, dir: hit.vx < 0 ? -1 : 1 });
      expect(f.seats[0].rebound).toEqual({ t: 0, flick: flicking, dir: hit.vx < 0 ? -1 : 1 });
      const world = new BeachWorld(defaultLook, null);
      const paddle = inside(world).paddles[0].group;
      let most = 0;
      for (let k = 0; k < 14; k++) {
        const g = d.frame();
        world.update(scene(d.s, g));
        most = Math.max(most, Math.abs(paddle.rotation.y), 1 - paddle.scale.z);
        // The paddle's centre stays exactly on the engine's, and its ends move less than 1 u.
        expect(courtAt(paddle).x).toBeCloseTo(d.s.paddles[0].x, 9);
        expect(Math.abs(Math.sin(paddle.rotation.y)) * PADDLE_W_HELPER / 2).toBeLessThan(1);
        expect((1 - paddle.scale.z) * 10).toBeLessThan(1);
      }
      expect(most).toBeGreaterThan(flicking ? FLICK_TILT * 0.5 : 0.02);
      expect(flicking ? paddle.scale.z : paddle.rotation.y).toBe(flicking ? 1 : 0);
      world.dispose();
      // Under Reduce Motion the dip and tilt are gone; the arm swing stays.
      const calm = driver(s, true);
      const g = calm.frames(0.2, h => h.seats[0].swing !== null);
      expect(g.seats[0].rebound).toBeNull();
    }
  });

  it('draws a crisp ribbon trail behind a fast flick shot, and none behind a still block', () => {
    for (const flicking of [false, true]) {
      const s = solo();
      s.balls = [live(180, 495, 0, 400)];
      s.paddles[0] = { x: 180, pvx: flicking ? 500 : 0, finger: flicking ? { id: 1, x: 180 } : null, glide: false };
      const d = driver(s);
      d.frames(0.2, () => d.heard.some(e => e.cue === 'paddle'));
      const f = d.frames(0.15);
      expect(f.balls[0].trail !== null, `flick ${flicking}`).toBe(flicking);
      if (flicking) expect(f.balls[0].trail!.length).toBeGreaterThanOrEqual(6);
    }
  });

  it('flares warmly along the driftwood rail on a wall bounce with 0 px of shake and 0 ms of hitstop, and shows a calm 0.25 s steady highlight under Reduce Motion', () => {
    const start = solo();
    start.balls = [live(40, 300, -300, 160)];
    for (const reducedMotion of [false, true]) {
      const d = driver(start, reducedMotion);
      const world = new BeachWorld(defaultLook, null);
      world.update(scene(d.s, d.frame(), reducedMotion));
      const camera = { p: world.camera.position.clone(), q: world.camera.quaternion.clone(), zoom: world.camera.zoom };
      const f = d.frames(0.3, g => of(g, 'wall-flare').length > 0);
      const wall = d.heard.find(e => e.cue === 'wall')!;
      const flare = of(f, 'wall-flare')[0];
      expect(flare).toMatchObject({ x: 0, y: wall.y, turn: 0 });
      // No hitstop: the ball moved on through the bounce's own frame, exactly as with nobody watching.
      const unwatched = beachPlayStep(start, { type: 'tick' }, d.clock);
      expect(d.s.balls[0]).toEqual(unwatched.balls[0]);
      expect(d.s.balls[0].x).toBeGreaterThan(14);
      const opacities: number[] = [], sparks: number[] = [];
      for (let t = 0; t < 0.6; t += FRAME) {
        const g = d.frame();
        world.update(scene(d.s, g, reducedMotion));
        // No shake: the camera never moves.
        expect(world.camera.position.equals(camera.p) && world.camera.quaternion.equals(camera.q) && world.camera.zoom === camera.zoom).toBe(true);
        const shown = of(g, 'wall-flare');
        opacities.push(shown.length ? shown[0].opacity! : 0);
        sparks.push(of(g, 'spark').length);
      }
      const lit = opacities.filter(o => o > 0);
      if (reducedMotion) {
        expect(new Set(lit)).toEqual(new Set([0.8]));
        expect(lit.length * FRAME).toBeLessThanOrEqual(CALM_SECONDS);
        expect(Math.max(...sparks)).toBe(0);
        expect(f.pieces.filter(p => p.kind === 'wall-flare').every(p => (p.scale ?? 1) === 1)).toBe(true);
      } else {
        expect(lit.length * FRAME).toBeLessThan(FLARE_SECONDS);
        expect(lit.length * FRAME).toBeGreaterThan(CALM_SECONDS);
        for (let k = 1; k < lit.length; k++) expect(lit[k]).toBeLessThanOrEqual(lit[k - 1]);
        expect(Math.max(...sparks)).toBeGreaterThan(0);
      }
      world.dispose();
    }
  });

  it('plays the surf splash at the scoring edge for 0.00-0.80 s, droplets only with motion on, and the translucent drop-in ring shrinking 3x to 1x for 1.00-1.80 s', () => {
    for (const reducedMotion of [false, true]) {
      const start = solo();
      start.balls = [goalBall(0, 250)];
      const d = driver(start, reducedMotion);
      const seen: { t: number; splash: BeachEffectPiece | undefined; ring: BeachEffectPiece | undefined; drops: number; at: { x: number; y: number } }[] = [];
      for (let k = 0; k < 120; k++) {
        const f = d.frame();
        const b = d.s.balls[0];
        seen.push({ t: (BREATH_TICKS - b.wait) * TICK, splash: of(f, 'surf-splash')[0], ring: of(f, 'drop-ring')[0], drops: of(f, 'spark').length, at: { x: b.x, y: b.y } });
        if (b.wait === 0) break;
      }
      for (const s of seen) {
        expect(!!s.splash, `splash at ${s.t}`).toBe(s.t < 0.8 - 1e-9);
        if (s.splash) expect(s.splash).toMatchObject({ x: 250, y: 0 });
        expect(!!s.ring, `ring at ${s.t}`).toBe(s.t >= 1.0 - 1e-9 && s.t < 1.8);
        if (s.ring) {
          expect(s.ring.scale!).toBeLessThanOrEqual(3);
          expect(s.ring.scale!).toBeGreaterThan(1);
          expect(s.ring.opacity!).toBeLessThan(1);
          expect(s.ring).toMatchObject({ x: s.at.x, y: s.at.y });
        }
        if (reducedMotion) {
          expect(s.drops).toBe(0);
          if (s.splash) expect(s.splash.scale ?? 1).toBe(1);
        }
      }
      const rings = seen.filter(s => s.ring).map(s => s.ring!.scale!);
      expect(rings[0]).toBeGreaterThan(2.8);
      for (let k = 1; k < rings.length; k++) expect(rings[k]).toBeLessThan(rings[k - 1]);
      if (!reducedMotion) expect(Math.max(...seen.map(s => s.drops))).toBeGreaterThan(0);
    }
  });
});

describe('Bibi tiring and resting', () => {
  /** Bibi with `returns` returns, and a ball coming straight at her to return. */
  function tiring(returns: number) {
    const s = solo();
    s.bibi = { ...s.bibi, returns };
    s.balls = [live(180, 140, 0, -320)];
    return s;
  }

  it('puffs soft sparks round her paddle from her 6th return, and dims her paddle at court centre after her 8th, until any point is scored', () => {
    const d = driver(tiring(5));
    expect(of(d.frame(), 'spark')).toEqual([]);
    d.frames(0.4, () => d.s.bibi.returns === 6);
    expect(d.s.bibi.returns).toBe(6);
    let f = d.frame();
    const sparks = of(f, 'spark');
    expect(sparks.length).toBe(6);
    for (const p of sparks) expect(Math.abs(p.y - 65)).toBeLessThanOrEqual(20);
    expect(f.seats[1].dim).toBe(false);
    // After her 8th return she rests: her paddle dims and drifts to x = 180.
    d.s = { ...d.s, bibi: { ...d.s.bibi, returns: 8, tracked: null }, balls: [live(300, 300, 0, -300)] };
    f = d.frames(0.5);
    expect(f.seats[1].dim).toBe(true);
    expect(of(f, 'spark').length).toBe(6);
    const world = new BeachWorld(defaultLook, null);
    world.update(scene(d.s, f));
    const bibi = inside(world).paddles[1];
    expect(bibi.lit.material).not.toBe(world.materials.lit);
    expect((bibi.lit.material as { opacity: number }).opacity).toBeLessThan(1);
    expect(Math.abs(courtAt(bibi.group).x - d.s.paddles[1].x)).toBeLessThanOrEqual(1);
    // Her rest ends with the next point, and every sign of it goes.
    d.frames(1.5, () => d.s.bibi.returns === 0);
    f = d.frame();
    expect(f.seats[1].dim).toBe(false);
    expect(of(f, 'spark').filter(p => Math.abs(p.y - 65) <= 20 && p.alt === 22)).toEqual([]);
    world.update(scene(d.s, f));
    expect(bibi.lit.material).toBe(world.materials.lit);
    world.dispose();
  });

  it('shows a steady dimmed outline instead of sparks under Reduce Motion', () => {
    const d = driver(tiring(5), true);
    d.frames(0.4, () => d.s.bibi.returns === 6);
    const a = d.frame(), b = d.frame();
    expect(of(a, 'spark')).toEqual([]);
    expect(a.seats[1].outline && b.seats[1].outline).toBe(true);
    const world = new BeachWorld(defaultLook, null);
    world.update(scene(d.s, a, true));
    const outline = inside(world).tiredOutline;
    expect(outline.visible).toBe(true);
    expect(outline.parent).toBe(inside(world).paddles[1].group);
    world.update(scene(d.s, b, true));
    expect((outline.material as { opacity: number }).opacity).toBeLessThan(1);
    world.dispose();
  });
});

describe('the 1.60 s match-end celebration', () => {
  const winning = (mode: 'solo' | 'together', scorer: 0 | 1) => {
    const s = mode === 'solo' ? solo() : together();
    s.points = scorer === 0 ? [4, 0] : [0, 4];
    s.balls = [goalBall(scorer)];
    return s;
  };

  it('bursts water-star confetti and cheers the winner, with the other Islander clapping kindly in two-player', () => {
    for (const [mode, scorer] of [['solo', 0], ['solo', 1], ['together', 0], ['together', 1]] as const) {
      const d = driver(winning(mode, scorer));
      const f = d.frame();
      expect(d.s.phase).toBe('celebrate');
      expect(f.celebrating).toBe(true);
      expect(of(f, 'confetti').length).toBe(CONFETTI);
      const other = scorer === 0 ? 1 : 0;
      if (mode === 'together' || scorer === 0) expect(f.seats[scorer].celebrate?.kind).toBe('cheer');
      expect(f.seats[other].celebrate?.kind ?? null).toBe(mode === 'together' ? 'clap' : null);
      const g = d.frames(1.0);
      expect(of(g, 'confetti').length).toBe(CONFETTI);
      // It ends with the engine's 1.60 s.
      const h = d.frames(0.7);
      expect(d.s.phase).toBe(mode === 'together' || scorer === 0 ? 'cleared' : 'over');
      expect(of(h, 'confetti')).toEqual([]);
      expect(h.seats[0].celebrate).toBeNull();
    }
  });

  it('freezes while paused and finishes at once on resume; Reduce Motion keeps the cheer and removes the confetti', () => {
    const d = driver(winning('solo', 0));
    d.frames(0.5);
    d.input({ type: 'pause' });
    const held = d.frame(0);
    for (let k = 0; k < 10; k++) expect(d.frame(0)).toEqual(held);
    expect(d.frame(FRAME)).toEqual(held);
    d.input({ type: 'resume' });
    const after = d.frame();
    expect(d.s.phase).toBe('cleared');
    expect(after.celebrating).toBe(false);
    expect(of(after, 'confetti')).toEqual([]);
    const calm = driver(winning('solo', 0), true);
    const f = calm.frame();
    expect(f.seats[0].celebrate?.kind).toBe('cheer');
    expect(of(f, 'confetti')).toEqual([]);
  });
});

describe('Reduce Motion', () => {
  it('removes exactly the listed decorations, and keeps ball travel, paddle drag, tide drift and the steady drop-in ring', () => {
    const build = () => freeAt(5, [live(120, 300, 300, 200), ballAt(228, 350, 0, 260, SERVE_WAIT_TICKS - 100, 260, 0, null)]);
    const moving = driver(build()), calm = driver(build(), true);
    for (let k = 0; k < 30; k++) {
      const a = moving.frame(), b = calm.frame();
      // Travel, drag, the tide and the ring are the engine's own, the same with or without motion.
      expect(calm.s.balls).toEqual(moving.s.balls);
      expect(calm.s.paddles).toEqual(moving.s.paddles);
      expect(b.ring).toEqual(a.ring);
      expect(of(b, 'drop-ring')).toEqual(of(a, 'drop-ring'));
      for (const kind of ['confetti', 'wind-streak', 'spark'] as const) expect(of(b, kind), kind).toEqual([]);
      expect(b.balls.every(x => x.trail === null && x.spin === undefined)).toBe(true);
      expect(b.gust).toBe(0);
      expect(b.seats.every(x => x.rebound === null)).toBe(true);
    }
  });
});

describe('each effect pool fades piece by piece', () => {
  it('keeps one opacity per piece on every pool, never one shared material value', () => {
    const world = new BeachWorld(defaultLook, null);
    const pools = world.effectPools;
    const kinds = Object.keys(pools) as BeachEffectKind[];
    const effects: BeachEffectPiece[] = kinds.flatMap(kind => [{ kind, x: 100, y: 200, opacity: 0.25 }, { kind, x: 200, y: 300, opacity: 0.9 }]);
    world.update({ seats: [{ x: 180 }, { x: 180 }], balls: [], width: 390, height: 844, clock: 1, reducedMotion: false, effects });
    const materials = new Set(kinds.map(k => pools[k].mesh.material));
    for (const kind of kinds) {
      const pool = pools[kind];
      const attr = pool.mesh.geometry.getAttribute(INSTANCE_OPACITY);
      expect(attr, kind).toBe(pool.opacity);
      expect(attr.getX(0), kind).toBe(0.25);
      expect(attr.getX(1), kind).toBeCloseTo(0.9, 6);
      expect((pool.mesh.material as { opacity: number }).opacity, kind).toBe(1);
    }
    // Pools share two materials between them, so a material value could never fade one piece alone.
    expect(materials.size).toBeLessThanOrEqual(2);
    for (const m of materials) {
      const shader = (m as { type: string }).type === 'MeshLambertMaterial' ? ShaderLib.lambert : ShaderLib.basic;
      const compiled = { vertexShader: shader.vertexShader, fragmentShader: shader.fragmentShader, uniforms: {} };
      (m as unknown as { onBeforeCompile: (s: typeof compiled) => void }).onBeforeCompile(compiled);
      expect(compiled.vertexShader).toContain(`attribute float ${INSTANCE_OPACITY};`);
      expect(compiled.vertexShader).toContain(`vInstanceOpacity = ${INSTANCE_OPACITY};`);
      expect(compiled.fragmentShader).toContain('diffuseColor.a *= vInstanceOpacity;');
    }
    for (const [kind, cap] of [['spark', BEACH_POOLS.spark], ['ring-ripple', BEACH_POOLS.ringRipple]] as const) expect(pools[kind].capacity).toBe(cap);
    world.dispose();
  });
});
