import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type Object3D } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { LagoonWorld } from '../src/arcade/games/lagoon-run/three/LagoonWorld';
import { CHASE } from '../src/arcade/games/lagoon-run/three/chaser';
import { DIZZY, headTop } from '../src/arcade/games/lagoon-run/three/dizzy';
import { CHASE_SAYS, chaseNews } from '../src/arcade/games/lagoon-run/three/chaseCues';
import { Board3D } from '../src/arcade/games/lagoon-run/three/Board3D';
import { createRun, runFrame, type RunState } from '../src/arcade/games/lagoon-run/track/engine';
import type { Obstacle } from '../src/arcade/games/lagoon-run/track/course';
import { CRASH_SECONDS } from '../src/arcade/games/lagoon-run/track/tuning';
import { runLevel, runLevels } from '../src/arcade/games/scrolling/content';
import { defaultLook, hairStyles, hats, type IslanderLook } from '../src/islander/look';

const app = vi.hoisted(() => ({ said: [] as string[], frame: null as null | GLFrame, os: 'ios' }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native', () => ({
  View: 'View', Text: 'Text', StyleSheet: { create: (s: object) => s, flatten: (s: unknown) => s },
  Platform: { get OS() { return app.os; }, select: (o: Record<string, unknown>) => o.ios },
  AccessibilityInfo: { announceForAccessibility: (words: string) => { app.said.push(words); } },
}));
vi.mock('react-native-gesture-handler', () => {
  const pan: Record<string, unknown> = {};
  for (const k of ['runOnJS', 'minDistance', 'maxPointers', 'onBegin', 'onUpdate', 'enabled']) pan[k] = () => pan;
  return { Gesture: { Pan: () => pan }, GestureDetector: (p: { children: React.ReactNode }) => p.children };
});
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button' }));
vi.mock('../src/islander/active', async () => { const { defaultLook: look } = await import('../src/islander/look'); return { useActiveIslanderLook: () => look }; });
vi.mock('../src/arcade/games/lagoon-run/World', () => ({ Shell: () => null }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { app.frame = p.onFrame; return null; } }));

const DT = 1 / 60, PHONE = .46, WIDE = 2.16, IPAD = 1133 / 744;
type Inside = { update: LagoonWorld['update']; camera: LagoonWorld['camera']; runner: LagoonWorld['runner']; scene: LagoonWorld['scene']; chaser: { root: Object3D; grabbing: boolean }; dizzy: { root: Object3D; stars: InstancedMesh; ink: InstancedMesh }; cam: { shake: number }; render: LagoonWorld['render']; materials: LagoonWorld['materials']; dispose(): void };
const makeWorld = (look: IslanderLook = defaultLook) => new LagoonWorld('w1', 'island', look) as unknown as Inside;
const base = (patch: Partial<RunState> = {}): RunState => ({ ...createRun(runLevel('w1-2'), 4), sections: [], time: 10, speed: 13, ...patch });
/** Draw `seconds` of a chase whose clock runs down as the engine's does. */
function draw(world: Inside, s: RunState, seconds: number, aspect = PHONE, reduced = false) {
  for (let t = 0; t < seconds; t += DT) { s = { ...s, time: s.time + DT, wobble: Math.max(0, s.wobble - DT), distance: s.distance + s.speed * DT }; world.update(s, DT, aspect, reduced); }
  return s;
}
const onScreen = (world: Inside, p: Vector3) => { world.camera.updateMatrixWorld(true); const q = p.clone().project(world.camera); return { x: (q.x + 1) / 2, y: (1 - q.y) / 2 }; };
const starAt = (world: Inside, i: number) => { const m = new Matrix4(); world.dizzy.stars.getMatrixAt(i, m); const p = new Vector3().setFromMatrixPosition(m); return { p: p.add(world.dizzy.root.position), size: new Vector3().setFromMatrixScale(m).x }; };
const lit = (world: Inside) => world.dizzy.root.visible ? Array.from({ length: DIZZY.count }, (_, i) => starAt(world, i)).filter(s => s.size > .01).length : 0;

type Shown = { autoClear: boolean; clearDepth(): void; render(): void };
/** A stand-in renderer; `each` runs once per pass. */
const renderer = (each: () => void, depth = () => {}): Shown => ({ autoClear: true, clearDepth: depth, render: each });
const ACTORS = (world: Inside) => [world.runner.root, world.chaser.root, world.dizzy.root];
/** What each pass drew, and whether the runner, the crab, the stars and the lights were in it. */
function passes(world: Inside) {
  const out: string[] = [];
  world.render(renderer(() => {
    const on = (o: Object3D) => o.layers.test(world.camera.layers); let actors = 0, lights = 0;
    for (const root of ACTORS(world)) root.traverse(o => { if ((o as Mesh).isMesh && (o as Mesh).material !== world.materials.shadow && on(o)) actors++; });
    world.scene.traverse(o => { if ((o as { isLight?: boolean }).isLight && on(o)) lights++; });
    out.push(`${actors ? 'with' : 'without'} actors, ${lights} lights`);
  }, () => out.push('depth')) as never);
  return out;
}
const inFront = (world: Inside) => passes(world).length > 1;

describe('Lagoon Run: the crab you can see', () => {
  it.each([['a phone upright', PHONE], ['a phone on its side', WIDE], ['an iPad', IPAD]] as const)('closes in on %s: in view, beside the runner, and not in front', (_, aspect) => {
    const world = makeWorld();
    draw(world, base(), .5, aspect);
    expect(world.chaser.root.visible).toBe(false);
    draw(world, base({ wobble: 5 }), 1, aspect);
    const crab = world.chaser.root;
    expect(crab.visible).toBe(true);
    // Its body is on screen, behind the runner, and clear of the runner's own column.
    const at = onScreen(world, crab.position.clone().setY(.5)), runner = onScreen(world, new Vector3(0, .8, 0));
    expect(at.y).toBeLessThan(.97);
    expect(at.x).toBeGreaterThan(.02); expect(at.x).toBeLessThan(.98);
    expect(crab.position.z).toBeGreaterThan(.3);
    expect(at.y).toBeGreaterThan(runner.y);
    expect(Math.abs(crab.position.x)).toBeGreaterThan(.9);
    world.dispose();
  });
  it('keeps to the inner side of a side lane', () => {
    for (const [lane, x] of [[0, -3.1], [2, 3.1]]) {
      const world = makeWorld();
      draw(world, base({ wobble: 5, lane, laneFrom: lane, x }), 1);
      expect(Math.abs(world.chaser.root.position.x)).toBeLessThan(3.1);
      world.dispose();
    }
  });
  it('falls back as its time runs out, and is gone soon after', () => {
    const world = makeWorld();
    let s = draw(world, base({ wobble: 5 }), 2);
    const close = world.chaser.root.position.z;
    s = draw(world, s, 2.7);
    expect(world.chaser.root.position.z).toBeGreaterThan(close + .5);
    expect(world.chaser.root.visible).toBe(true);
    draw(world, s, 1.6);
    expect(world.chaser.root.visible).toBe(false);
    world.dispose();
  });
  it('grabs the runner on a catch, then lets go; the runner never blinks away during it', () => {
    const world = makeWorld();
    const s = draw(world, base({ wobble: 5 }), 1);
    const caught = { ...s, caught: 1, bumps: 1, wobble: 0, recover: 2.75, crash: .55 };
    let t = 0, lifted = 0;
    for (let now = caught; world.chaser.grabbing || t === 0; t += DT) { now = draw(world, now, DT / 2); lifted = Math.max(lifted, world.runner.root.position.y); expect(world.runner.root.visible).toBe(true); expect(t).toBeLessThan(2); }
    expect(t).toBeCloseTo(CHASE.grabSeconds, 1);
    expect(lifted).toBeGreaterThan(.15);
    draw(world, { ...caught, recover: 0 }, 1.2);
    expect(world.chaser.root.visible).toBe(false);
    world.dispose();
  });
  it('keeps hold when the catch ended the run', () => {
    const world = makeWorld();
    const s = draw(world, base({ wobble: 5 }), 1);
    draw(world, { ...s, caught: 1, bumps: 1, wobble: 0, status: 'stumbled' }, 2);
    expect(world.chaser.grabbing).toBe(true);
    expect(world.chaser.root.visible).toBe(true);
    world.dispose();
  });
  it('draws the crash and the grab over the crate the runner passes through, and only then', () => {
    const world = makeWorld();
    const s = draw(world, base({ wobble: 5 }), 1);
    expect(passes(world)).toEqual(['with actors, 3 lights']);
    const caught = draw(world, { ...s, caught: 1, bumps: 1, wobble: 0 }, .3);
    expect(passes(world)).toEqual(['without actors, 3 lights', 'depth', 'with actors, 3 lights']);
    draw(world, caught, 1.5);
    expect(passes(world)).toEqual(['with actors, 3 lights']);
    world.dispose();
  });
  it('stays away from Number Lagoon', () => {
    const world = makeWorld(), learn = createRun(runLevels.find(l => l.world === 'learn')!, 2);
    draw(world, learn, 2);
    expect(world.chaser.root.visible).toBe(false);
    expect(world.dizzy.root.visible).toBe(false);
    world.dispose();
  });
});

describe('Lagoon Run: a head-on hit stays in view', () => {
  /** Really run into `what`, drawing every frame, and report each one until `seconds` after the hit. */
  function crash(what: Obstacle, seconds: number, patch: Partial<RunState> = {}, reduced = false) {
    const world = makeWorld(), frames: { t: number; s: RunState; front: boolean; runner: boolean; stars: number }[] = [];
    let s: RunState = { ...createRun(runLevel('w2-2'), 3), learned: 7, sectionStart: 9e7, sections: [{ id: 7, template: 'test', start: 1, length: 900, obstacles: [what], shells: [], pickups: [] }], ...patch }, t = -1;
    for (let f = 0; f < 1200 && t < seconds; f++) {
      s = runFrame(s, [], DT);
      if (t >= 0) t += DT; else if (s.struck >= 0) t = 0;
      world.update(s, DT, PHONE, reduced);
      if (t >= 0) frames.push({ t, s, front: inFront(world), runner: world.runner.root.visible, stars: lit(world) });
    }
    return { world, frames };
  }
  const tram = (length: number): Obstacle => ({ id: 5, kind: 'trolley', lane: 1, at: 40, length, speed: 0, cars: Math.min(8, Math.round(length / 11)), look: 0 });
  it('never blinks the runner off during the stagger, so the stars have a head to circle', () => {
    // Whatever moment of the flicker the crash lands on.
    for (let at = 0; at < 10; at++) {
      const { world, frames } = crash({ ...tram(22), at: 40 + at }, 2.6), stagger = frames.filter(f => f.t < CRASH_SECONDS - DT);
      expect(stagger.every(f => f.runner)).toBe(true);
      expect(stagger.filter(f => f.t > .05).every(f => f.stars > 0)).toBe(true);
      // Normal blinking after it.
      expect(frames.some(f => f.t > CRASH_SECONDS && !f.runner)).toBe(true);
      world.dispose();
    }
  });
  it.each([['a tram', tram(22), {}], ['a tram longer than the blink', tram(88), {}], ['a crate', { ...tram(1.4), kind: 'stack' as const, cars: 0 }, {}], ['a tram, with the Turtle Shield', tram(22), { shield: true }]])('draws the runner, crab and stars over %s until they are out of it', (_, what, patch) => {
    const { world, frames } = crash(what, 9, patch), end = what.at + what.length;
    const within = frames.filter(f => f.s.distance - .3 < end), past = frames.filter(f => f.s.distance > end + 8);
    expect(within.length).toBeGreaterThan(2); expect(past.length).toBeGreaterThan(10);
    expect(within.filter(f => !f.front)).toEqual([]);
    // Just past it, its near end still stands between the camera and the runner's feet.
    expect(frames.filter(f => f.s.distance > end && f.s.distance < end + 4 && !f.front)).toEqual([]);
    expect(past.filter(f => f.t > CRASH_SECONDS + DT && f.front)).toEqual([]);
    world.dispose();
  });
  it('goes back to ordinary drawing once the runner steps out to the side', () => {
    const { world, frames } = crash(tram(88), 1);
    let s = frames.at(-1)!.s;
    s = runFrame(s, [{ type: 'right' }], DT);
    for (let i = 0; i < 12; i++) { world.update(s, DT, PHONE, false); s = runFrame(s, [], DT); }
    expect(s.lane).toBe(2);
    expect(inFront(world)).toBe(false);
    world.dispose();
  });
  it('leaves the contact shadows on the ground', () => {
    const { world } = crash(tram(44), .2), drawn: number[] = [];
    let shadows = 0;
    world.render(renderer(() => { let n = 0; shadows = 0; for (const root of ACTORS(world)) root.traverse(o => { if ((o as Mesh).material === world.materials.shadow) { shadows++; if (o.layers.test(world.camera.layers)) n++; } }); drawn.push(n); }) as never);
    expect(shadows).toBe(2);
    expect(drawn).toEqual([2, 0]);
    world.dispose();
  });
  it('puts the renderer and camera back, even when the second pass throws', () => {
    const { world } = crash(tram(44), .2), layers = world.camera.layers.mask;
    for (const clears of [true, false]) for (const fails of [false, true]) {
      let pass = 0; const during: boolean[] = [];
      const r: Shown = renderer(() => { during.push(r.autoClear); if (++pass === 2 && fails) throw new Error('lost context'); });
      r.autoClear = clears;
      if (fails) expect(() => world.render(r as never)).toThrow('lost context'); else world.render(r as never);
      expect(during).toEqual([clears, false]);
      expect(r.autoClear).toBe(clears);
      expect(world.camera.layers.mask).toBe(layers);
    }
    world.dispose();
  });
});

describe('Lagoon Run: the dizzy stars', () => {
  it('show from the hit while the crab is close, one fewer each second', () => {
    const world = makeWorld();
    let s = draw(world, base(), .2);
    expect(lit(world)).toBe(0);
    s = draw(world, { ...s, wobble: 5 }, .4);
    const seen = [lit(world)];
    for (let i = 0; i < 4; i++) { s = draw(world, s, 1); seen.push(lit(world)); }
    expect(seen).toEqual([5, 4, 3, 2, 1]);
    draw(world, s, 1);
    expect(lit(world)).toBe(0);
    world.dispose();
  });
  it('ring the top of the head, whatever the hair or hat, and stay in view', () => {
    const looks: IslanderLook[] = [...hats.map(hat => ({ ...defaultLook, hat })), ...hairStyles.map(hairStyle => ({ ...defaultLook, hairStyle }))];
    for (const look of looks) {
      const world = makeWorld(look);
      draw(world, base({ wobble: 5 }), .6);
      world.scene.updateMatrixWorld(true);
      const top = new Vector3(0, headTop(world.runner.head), 0).applyMatrix4(world.runner.head.matrixWorld).y;
      expect(top).toBeGreaterThan(1.6);
      for (let i = 0; i < DIZZY.count; i++) {
        const { p } = starAt(world, i);
        expect(p.y).toBeGreaterThan(top); expect(p.y).toBeLessThan(top + .35);
        expect(onScreen(world, p).y).toBeLessThan(.75);
      }
      world.dispose();
    }
  });
  it('never show through the kite', () => {
    const world = makeWorld();
    let s = draw(world, base({ wobble: 5 }), .5);
    s = draw(world, { ...s, kite: 7, y: 2 }, .2);
    expect(lit(world)).toBe(0);
    // Not even when the Kite is picked up in the crab's grip: it lets go.
    draw(world, { ...s, caught: 1, bumps: 1, kite: 7 }, .1);
    expect(world.chaser.grabbing).toBe(false);
    expect(lit(world)).toBe(0);
    world.dispose();
  });
  it('pass any one spot fewer than three times a second', () => { expect(DIZZY.count / DIZZY.turnSeconds).toBeLessThan(3); });
  it('are lilac, not the gold of an earned star', () => {
    const world = makeWorld(), c = (world.dizzy.stars.geometry as BufferGeometry).getAttribute('color');
    for (let i = 0; i < c.count; i++) expect(c.getZ(i)).toBeGreaterThan(c.getY(i));
    world.dispose();
  });
  it('circle in ordinary motion, and sit still with Reduce Motion, with no shake', () => {
    for (const reduced of [false, true]) {
      const world = makeWorld();
      let s = draw(world, base({ wobble: 5 }), .5, PHONE, reduced);
      const before = starAt(world, 0).p;
      s = draw(world, s, .3, PHONE, reduced);
      const moved = starAt(world, 0).p.distanceTo(before);
      if (reduced) expect(moved).toBe(0); else expect(moved).toBeGreaterThan(.2);
      draw(world, { ...s, caught: 1, bumps: 1, wobble: 0 }, .05, PHONE, reduced);
      if (reduced) { expect(world.cam.shake).toBe(0); expect(world.runner.root.rotation.z).toBeCloseTo(0, 9); } else expect(world.cam.shake).toBeGreaterThan(0);
      world.dispose();
    }
  });
});

describe('Lagoon Run: drawing the chase', () => {
  it('holds still while paused', () => {
    const world = makeWorld(), s = draw(world, base({ wobble: 5 }), 1), pose = () => JSON.stringify([world.chaser.root.position, world.chaser.root.rotation, starAt(world, 2), world.camera.position]);
    const before = pose();
    for (let i = 0; i < 20; i++) world.update(s, 0, PHONE, false);
    expect(pose()).toBe(before);
    world.dispose();
  });
  it('takes 11 draws while the crab is close, and none when it is away', () => {
    const world = makeWorld();
    const draws = (o: Object3D) => { let n = 0; o.traverseVisible(c => { if ((c as Mesh).isMesh) n++; }); return o.visible ? n : 0; };
    draw(world, base(), .2);
    expect(draws(world.chaser.root) + draws(world.dizzy.root)).toBe(0);
    draw(world, base({ wobble: 5 }), 1);
    expect(draws(world.chaser.root) + draws(world.dizzy.root)).toBe(11);
    world.dispose();
  });
  it('builds nothing new during a chase, and frees everything, stars included', () => {
    const world = makeWorld(), parts = () => { const set = new Set<Object3D | BufferGeometry>(); for (const root of [world.chaser.root, world.dizzy.root]) root.traverse(o => { set.add(o); const m = o as Mesh; if (m.isMesh) set.add(m.geometry); }); return [...set]; };
    draw(world, base(), .1);
    const before = parts();
    const s = draw(world, base({ wobble: 5 }), 2);
    draw(world, { ...s, caught: 1, bumps: 1, wobble: 0 }, 2);
    expect(parts().map(o => o.uuid)).toEqual(before.map(o => o.uuid));
    const built = new Set<BufferGeometry>();
    world.scene.traverse(o => { const m = o as Mesh; if (m.isMesh) built.add(m.geometry); });
    const freed = new Set<unknown>();
    for (const g of built) g.addEventListener('dispose', () => freed.add(g));
    // Each instanced mesh also holds a buffer of its own: the lilac stars and their ink outline.
    const { stars, ink } = world.dizzy;
    for (const m of [stars, ink]) m.addEventListener('dispose', () => freed.add(m));
    world.dispose();
    expect(freed.has(stars)).toBe(true); expect(freed.has(ink)).toBe(true);
    expect(freed.size).toBe(built.size + 2);
  });
});

describe('Lagoon Run: what the chase sounds like and says', () => {
  const tones: string[] = [];
  beforeEach(() => { app.said = []; app.os = 'ios'; tones.length = 0; vi.useFakeTimers(); });
  /** A real board on a course with one long tram to the right; the test swerves into it with the board's own action. */
  async function play(hearts = 3, more: Obstacle[] = []) {
    const seen: { run: RunState | null } = { run: null };
    const spy = vi.spyOn(LagoonWorld.prototype, 'update').mockImplementation(s => { seen.run = s; });
    vi.spyOn(LagoonWorld.prototype, 'render').mockImplementation(() => {});
    let root!: ReturnType<typeof TestRenderer.create>;
    const board = <Board3D level={runLevel('w2-2')} seed={3} active helper={false} outfit="island" onResult={() => {}} onTone={((key: string) => { tones.push(key); }) as never}/>;
    await act(async () => { root = TestRenderer.create(board); });
    await act(async () => { vi.advanceTimersByTime(300); });
    const frames = (n: number) => act(async () => { for (let i = 0; i < n; i++) app.frame!({} as never, 390, 844, DT); });
    await frames(1);
    const s = seen.run!;
    Object.assign(s, { learned: 7, sectionStart: 9e7, lives: { ...s.lives, hearts }, sections: [{ id: 7, template: 'test', start: 1, length: 900, obstacles: [{ id: 1, kind: 'trolley', lane: 2, at: 5, length: 600, speed: 0, cars: 8, look: 0 }, ...more], shells: Array.from({ length: 300 }, (_, i) => ({ id: 448 + i, lane: 1, at: 4 + i, y: .5, sky: false })), pickups: [] }] });
    await frames(60);
    tones.length = 0;
    const swerve = () => act(async () => { root.root.findAll(n => n.props.testID === 'run-touch')[0].props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }); });
    const done = async () => { await act(async () => { root.unmount(); }); spy.mockRestore(); vi.restoreAllMocks(); vi.useRealTimers(); };
    return { frames, swerve, seen, done };
  }
  const chase = () => tones.filter(t => ['lagoon-snap', 'lagoon-thump', 'run-near'].includes(t));

  it('a bump, the crab arriving, then gone: heard and said once each, through a steady run of shells', async () => {
    const b = await play();
    await b.swerve(); await b.frames(12);
    expect(chase()).toEqual(['lagoon-snap']);
    expect(app.said).toEqual([]);
    await b.frames(30);
    expect(chase()).toEqual(['lagoon-snap', 'run-near']);
    expect(app.said).toEqual([CHASE_SAYS.arrive]);
    await b.frames(300);
    expect(app.said).toEqual([CHASE_SAYS.arrive, CHASE_SAYS.away]);
    expect(chase()).toHaveLength(2);
    await b.done();
  });
  it('a hit is heard even when a shell is picked up in the same frame', async () => {
    const s = base(), shell = { cue: 'shell' as const, event: 9 };
    expect(chaseNews(s, { ...s, ...shell, stumbles: 1, wobble: 5 })).toBe('bump');
    expect(chaseNews(s, { ...s, ...shell, bumps: 1, wobble: 5 })).toBe('crash');
    expect(chaseNews(s, { ...s, ...shell, bumps: 1, caught: 1 })).toBe('caught');
    expect(chaseNews(s, { ...s, ...shell })).toBe(null);
  });
  it('a catch is heard and said, with no "dropped back" after it', async () => {
    const b = await play();
    await b.swerve(); await b.frames(40); await b.swerve(); await b.frames(400);
    expect(b.seen.run).toMatchObject({ caught: 1, status: 'playing' });
    expect(chase()).toEqual(['lagoon-snap', 'run-near', 'lagoon-thump', 'lagoon-snap']);
    expect(app.said).toEqual([CHASE_SAYS.arrive, CHASE_SAYS.caught]);
    await b.done();
  });
  it('a head-on crash: the thump, then the crab arriving, then gone', async () => {
    const b = await play(3, [{ id: 2, kind: 'stack', lane: 1, at: 30, length: 1.4, speed: 0, cars: 0, look: 0 }]);
    for (let i = 0; i < 120 && !b.seen.run!.bumps; i++) await b.frames(1);
    expect(b.seen.run).toMatchObject({ bumps: 1, stumbles: 0, caught: 0, status: 'playing', lives: { hearts: 2 } });
    expect(chase()).toEqual(['lagoon-thump']);
    expect(app.said).toEqual([]);
    await b.frames(30);
    expect(chase()).toEqual(['lagoon-thump', 'run-near']);
    expect(app.said).toEqual([CHASE_SAYS.arrive]);
    await b.frames(300);
    expect(b.seen.run).toMatchObject({ bumps: 1, caught: 0, status: 'playing' });
    expect(app.said).toEqual([CHASE_SAYS.arrive, CHASE_SAYS.away]);
    expect(chase()).toHaveLength(2);
    await b.done();
  });
  it('a Kite picked up before the crab arrives: the crab is never said to be close', async () => {
    const b = await play();
    await b.swerve(); await b.frames(8);
    const s = b.seen.run!;
    expect(s.stumbles).toBe(1);
    s.sections[0].pickups.push({ id: 900, lane: 1, at: s.distance + 1.5, power: 'kite' });
    await b.frames(8);
    expect(b.seen.run!.kite).toBeGreaterThan(0);
    await b.frames(400);
    expect(app.said).toEqual([]);
    expect(chase()).toEqual(['lagoon-snap']);
    await b.done();
  });
  it('a Kite picked up after it arrives: the crab drops back, once', async () => {
    const b = await play();
    await b.swerve(); await b.frames(45);
    const s = b.seen.run!;
    s.sections[0].pickups.push({ id: 900, lane: 1, at: s.distance + 1.5, power: 'kite' });
    await b.frames(400);
    expect(app.said).toEqual([CHASE_SAYS.arrive, CHASE_SAYS.away]);
    await b.done();
  });
  it('a catch on the last heart is heard and said too', async () => {
    const b = await play(1);
    await b.swerve(); await b.frames(40); await b.swerve(); await b.frames(30);
    expect(b.seen.run).toMatchObject({ caught: 1, status: 'stumbled' });
    expect(app.said.at(-1)).toBe(CHASE_SAYS.caught);
    await b.done();
  });
});
