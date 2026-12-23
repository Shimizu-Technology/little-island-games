/**
 * p2.08 (issue #192): how a hit, the soft edges and protection look, without a screen. A tree hit
 * bursts leaves and wobbles the glider, fades what is left of the line the child was on, and then
 * "Tap to fly" shows; the camera, sky and lights never change (no shake, no full-screen flash). The
 * cloud nudge, the leaf brush and the soft landing are each gentle, each their own, and none wobbles.
 * Protection blinks; with Reduce Motion it is a steady outline, and no burst or wobble plays.
 */
import { describe, expect, it, vi } from 'vitest';
import { Color, Vector3, type InstancedMesh, type Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { fly } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { courseFor } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { flightIn } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import {
  BLINK_PERIOD, createFlightEffectsSlot, FlightWorld, HIT_WOBBLE_SECONDS, landingBurstX, WORLD_H,
  type FlightEffectsExtra, type FlightSceneFrame,
} from '../src/arcade/games/fruit-bat-flight/three';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;
type Kind = 'hit' | 'cloud' | 'leaves' | 'landing';
const mesh = (world: FlightWorld, name: string) => world.effects.root.getObjectByName(name) as InstancedMesh | Mesh;
const pool = (world: FlightWorld, kind: Kind) => mesh(world, `flight-effects.${kind}`) as InstancedMesh;

/** A still scene with the real effects slot, fed one frame at a time, as FlightStage feeds it. */
function still(reducedMotion = false) {
  const world = new FlightWorld('w1', defaultLook, { effects: createFlightEffectsSlot });
  let clock = 0;
  const frame = (o: { protected?: boolean; effects?: FlightEffectsExtra; step?: number; y?: number } = {}) => {
    const step = o.step ?? FRAME;
    clock += step;
    const f: FlightSceneFrame = {
      islander: { x: 1, y: o.y ?? 0.5, secondsSinceLift: 0.4, hovering: false, protected: o.protected ?? false },
      trees: [], fruit: [], width: 390, height: 844, clock, reducedMotion, effects: o.effects,
    };
    world.update(f, step);
    return clock;
  };
  return { world, frame, get clock() { return clock; } };
}
/** What one touch looks like over a second: its particles' most at once, how far they go, and the glider's turn. */
function watch(kind: Kind, reducedMotion = false) {
  const s = still(reducedMotion);
  s.frame();
  const at = s.clock + FRAME, x = 1, y = kind === 'cloud' ? 0.95 : kind === 'hit' ? 0.4 : 0.05;
  const extra: FlightEffectsExtra = kind === 'hit'
    ? { hit: { clock: at, x, y, treeX: x + 0.05 }, collected: [] }
    : { hit: null, collected: [], soft: { clock: at, kind, x, y } };
  const out = { most: 0, reach: 0, turn: 0, others: 0, frames: 0 };
  const origin = new Vector3(x * WORLD_H, y * WORLD_H, 0), m = new Vector3(), p = new (pool(s.world, 'hit').instanceMatrix.array.constructor as Float32ArrayConstructor)(16);
  for (let i = 0; i < 60; i++) {
    s.frame({ effects: extra, y });
    const mine = pool(s.world, kind);
    out.most = Math.max(out.most, mine.visible ? mine.count : 0);
    for (let k = 0; k < (mine.visible ? mine.count : 0); k++) {
      mine.instanceMatrix.array.slice(k * 16, k * 16 + 16).forEach((v, j) => { p[j] = v; });
      m.set(p[12], p[13], p[14]);
      out.reach = Math.max(out.reach, Math.hypot(m.x - origin.x, m.y - origin.y));
    }
    for (const other of ['hit', 'cloud', 'leaves', 'landing'] as const) if (other !== kind && pool(s.world, other).visible) out.others++;
    out.turn = Math.max(out.turn, Math.abs(s.world.rider.root.rotation.z));
    out.frames++;
  }
  s.world.dispose();
  return out;
}

describe('a tree hit', () => {
  it('bursts leaves at the touch and wobbles the glider, which settles before "Tap to fly" is needed', () => {
    const hit = watch('hit');
    expect(hit.most).toBeGreaterThanOrEqual(10);
    expect(hit.reach).toBeGreaterThan(1);
    expect(hit.turn).toBeGreaterThan(0.08);
    expect(hit.others).toBe(0);
    // The wobble is over by HIT_WOBBLE_SECONDS: after it, the rider hangs level again.
    const s = still();
    const at = s.frame() + FRAME, extra: FlightEffectsExtra = { hit: { clock: at, x: 1, y: 0.4, treeX: 1.05 }, collected: [] };
    while (s.clock < at + HIT_WOBBLE_SECONDS + 0.05) s.frame({ effects: extra });
    expect(s.world.rider.root.rotation.z).toBe(0);
    expect(pool(s.world, 'hit').visible).toBe(true);
    while (s.clock < at + 1) s.frame({ effects: extra });
    expect(pool(s.world, 'hit').visible).toBe(false);
    s.world.dispose();
  });

  it('in a real flight: the bump starts the burst, the camera never shakes, the sky and lights never flash, and then "Tap to fly" shows', () => {
    const run = new FlightRun(W11, 0, false), stage = new FlightStage({ world: 'w1', look: defaultLook });
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    const world = stage.world, camera = world.camera;
    const sky = () => [world.scene.background instanceof Color ? world.scene.background.getHexString() : '', ...world.scene.children.filter(c => (c as { isLight?: boolean }).isLight).map(l => (l as unknown as { intensity: number }).intensity)].join(',');
    run.tap();
    let bumped = -1, wobbled = 0, burst = 0;
    const light = sky();
    let offset: number | null = null, first: number[] | null = null;
    for (let i = 0; i < 60 * 12 && (bumped < 0 || i < bumped + 90); i++) {
      run.step(FRAME);
      stage.update(run.view(), FRAME, 390, 844, false, undefined, run.moments);
      if (run.moments.some(m => m.cue === 'bump')) bumped = i;
      // The camera follows the Islander along the flight and does nothing else: same height, depth, turn and lens every frame.
      const camX = camera.position.x - run.view().x * WORLD_H;
      offset ??= camX;
      expect(camX).toBeCloseTo(offset, 9);
      const pose = [camera.position.y, camera.position.z, camera.fov, ...camera.quaternion.toArray()];
      first ??= pose;
      expect(pose).toEqual(first);
      expect(sky()).toBe(light);
      // No flash: nothing the effects draw, on any frame, comes near the screen's size (each piece is smaller than the glider).
      world.effects.root.traverse(o => {
        const m = o as InstancedMesh;
        if (!m.isMesh || !m.visible) return;
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        expect(m.geometry.boundingSphere!.radius * Math.max(m.scale.x, m.scale.y), m.name).toBeLessThan(1.5);
      });
      if (bumped >= 0) {
        if (pool(world, 'hit').visible) burst++;
        if (world.rider.root.rotation.z !== 0) wobbled++;
      }
    }
    expect(bumped).toBeGreaterThan(0);
    expect(burst).toBeGreaterThan(20);
    expect(wobbled).toBeGreaterThan(10);
    expect(run.state.phase).toBe('hover');
    expect(run.currentHud.tapToFly).toBe(true);
    stage.dispose();
  });

  it('fades what is left of the fruit line the child was on, and keeps a line finished before the hit', () => {
    // The bot flies the level; at the first trail it has started but not finished, the finger stops and the glider sinks into the next trunk.
    const run = new FlightRun(W11, 1, false), engine = flightIn(courseFor(W11, run.seed), W11);
    const plan = fly(engine, engine.create(run.seed, false));
    const taps = new Set(plan.steps.filter(s => s.input === 'tap').map(s => s.time));
    const stage = new FlightStage({ world: 'w1', look: defaultLook });
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    run.tap();
    let stop = false;
    const DT = 1 / 240;
    for (let i = 0; i < 240 * 40 && run.state.phase !== 'hover'; i++) {
      const open = run.state.trees.find(t => t.trail && t.trail.state === 'open' && t.trail.got > 0);
      if (open) stop = true;
      if (!stop && taps.has(run.state.time) && run.state.phase === 'fly') run.tap();
      run.step(DT);
      stage.update(run.view(), DT, 390, 844, false, undefined, run.moments);
    }
    expect(run.state.phase).toBe('hover');
    const hit = run.state.hit!, before = run.state.trees[hit - 1 - run.state.first];
    expect(before.trail!.state).toBe('faded');
    const fading = run.view().fruit.filter(f => f.kind === 'trail' && f.fading);
    expect(fading.length).toBeGreaterThan(0);
    // Finished lines keep their point.
    expect(run.state.trees.filter(t => t.trail?.state === 'done').length).toBe(run.state.trails);
    // Drawn: the faded fruit shrink away within half a second while the Islander hovers.
    const trail = (stage.world as unknown as { trailFruit: { lit: InstancedMesh } }).trailFruit.lit;
    const drawn = () => (trail.visible ? trail.count : 0);
    const start = drawn();
    // Hover frames bring no new moments: the hit's own moment came once, on its frame.
    for (let t = 0; t < 0.5; t += FRAME) stage.update(run.view(), FRAME, 390, 844, false, undefined, []);
    expect(drawn()).toBe(Math.max(0, start - fading.length));
    stage.dispose();
  });
});

describe('a new flight on the same scene', () => {
  it('plays a hit and a soft touch that land on the same clock as the last flight\'s', () => {
    const world = new FlightWorld('w1', defaultLook, { effects: createFlightEffectsSlot });
    const at = (clock: number, effects?: FlightEffectsExtra) => world.update({
      islander: { x: 1, y: 0.5, secondsSinceLift: 0.4, hovering: false, protected: false },
      trees: [], fruit: [], width: 390, height: 844, clock, reducedMotion: false, effects,
    }, FRAME);
    const touch: FlightEffectsExtra = { hit: { clock: 1, x: 1, y: 0.4, treeX: 1.05 }, collected: [], soft: { clock: 1, kind: 'cloud', x: 1, y: 0.95 } };
    at(1, touch);
    expect(pool(world, 'hit').visible).toBe(true);
    at(2);
    // The next flight starts its clock again and meets a tree and a cloud at the same moment.
    at(0);
    at(1, touch);
    expect(pool(world, 'hit').visible).toBe(true);
    expect(pool(world, 'hit').count).toBeGreaterThan(0);
    expect(pool(world, 'cloud').visible).toBe(true);
    world.dispose();
  });
});

describe('the soft edges', () => {
  it('nudges a cloud, brushes the leaves and lands softly, each gently, each its own, and none wobbles', () => {
    const hit = watch('hit');
    const soft = { cloud: watch('cloud'), leaves: watch('leaves'), landing: watch('landing') };
    for (const [kind, w] of Object.entries(soft)) {
      expect(w.most, kind).toBeGreaterThan(0);
      expect(w.most, kind).toBeLessThan(hit.most);
      expect(w.reach, kind).toBeLessThan(hit.reach * 0.75);
      expect(w.turn, kind).toBe(0);
      expect(w.others, kind).toBe(0);
    }
    // Each draws its own shape and colours.
    const s = still();
    const geometry = (k: Kind) => pool(s.world, k).geometry;
    const colours = (k: Kind) => {
      const c = geometry(k).getAttribute('color');
      return [...new Set(Array.from({ length: c.count }, (_, i) => `${c.getX(i).toFixed(2)},${c.getY(i).toFixed(2)},${c.getZ(i).toFixed(2)}`))].sort().join('|');
    };
    const kinds: Kind[] = ['hit', 'cloud', 'leaves', 'landing'];
    expect(new Set(kinds.map(colours)).size).toBe(4);
    expect(new Set(kinds.map(geometry)).size).toBe(4);
    s.world.dispose();
  });

  it('starts each from the frame its moment came: the cloud, the leaf brush and the landing, in a real flight', () => {
    const seen = new Set<Kind>();
    for (const gap of [0.1, 1.2]) {
      const run = new FlightRun(W11, 2, false), stage = new FlightStage({ world: 'w1', look: defaultLook });
      run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
      for (let i = 0; i < 60 * 30 && !run.result(); i++) {
        if (run.state.phase === 'start' || run.state.phase === 'hover' || i % Math.round(gap * 60) === 0) run.tap();
        run.step(FRAME);
        stage.update(run.view(), FRAME, 390, 844, false, undefined, run.moments);
        const cues = run.moments.map(m => m.cue);
        for (const [cue, kind] of [['cloud', 'cloud'], ['leaves', 'leaves'], ['land', 'landing']] as const) {
          if (!cues.includes(cue)) continue;
          expect(pool(stage.world, kind).visible, cue).toBe(true);
          seen.add(kind);
        }
      }
      stage.dispose();
    }
    expect([...seen].sort()).toEqual(['cloud', 'landing', 'leaves']);
  });
});

describe('protection', () => {
  it('blinks while the world moves, and shows the rider whole while it is frozen', () => {
    const s = still(), outline = mesh(s.world, 'flight-effects.outline');
    const shown: boolean[] = [];
    for (let i = 0; i < Math.round((BLINK_PERIOD * 3) / FRAME); i++) {
      s.frame({ protected: true });
      shown.push(s.world.rider.root.visible);
      expect(outline.visible).toBe(false);
    }
    expect(shown).toContain(false);
    expect(shown.filter(Boolean).length).toBeGreaterThan(shown.length / 2);
    for (let i = 0; i < 20; i++) {
      s.frame({ protected: true, step: 0 });
      expect(s.world.rider.root.visible).toBe(true);
    }
    // Unprotected, the rider always shows.
    for (let i = 0; i < 30; i++) {
      s.frame();
      expect(s.world.rider.root.visible).toBe(true);
    }
    s.world.dispose();
  });

  it('with Reduce Motion is a steady outline around the rider, who never blinks', () => {
    const s = still(true), outline = mesh(s.world, 'flight-effects.outline');
    for (let i = 0; i < Math.round((BLINK_PERIOD * 4) / FRAME); i++) {
      s.frame({ protected: true });
      expect(s.world.rider.root.visible).toBe(true);
      expect(outline.visible).toBe(true);
      // Around the Islander and glider, in front of them.
      expect(Math.abs(outline.position.x - s.world.rider.root.position.x)).toBeLessThan(0.2);
      expect(Math.abs(outline.position.y - s.world.rider.root.position.y)).toBeLessThan(0.5);
      expect(outline.position.z).toBeGreaterThan(s.world.rider.root.position.z);
    }
    s.frame();
    expect(outline.visible).toBe(false);
    s.world.dispose();
  });
});

describe('the landing burst', () => {
  /** Where each landing particle and the raised landing puff start, on the frame a landing ahead of the drawn rider comes. */
  function landAhead(raised: boolean) {
    const world = new FlightWorld('w1', defaultLook, { raised, effects: createFlightEffectsSlot });
    const frame = (clock: number, effects?: FlightEffectsExtra) =>
      world.update({ islander: { x: 1, y: 0.05, secondsSinceLift: 0.4, hovering: false }, trees: [], fruit: [], width: 390, height: 844, clock, reducedMotion: false, effects }, FRAME);
    frame(1);
    // The rules land 0.15 H (1.5 units) ahead of where the rider is drawn.
    frame(1 + FRAME, { hit: null, collected: [], soft: { clock: 1 + FRAME, kind: 'landing', x: 1.15, y: 0.05 } });
    const leaves = pool(world, 'landing');
    const xs = Array.from({ length: leaves.count }, (_, k) => leaves.instanceMatrix.array[k * 16 + 12]);
    const puffs = world.scene.getObjectByName('raised.puffs') as InstancedMesh | undefined;
    const puffXs = puffs?.visible ? Array.from({ length: puffs.count }, (_, k) => puffs.instanceMatrix.array[k * 16 + 12]) : [];
    const drawnX = world.rider.root.position.x;
    world.dispose();
    return { xs, puffXs, drawnX };
  }

  it('starts at the ride\'s drawn landing with the raised look, and at the rules\' landing x with it off, as today', () => {
    const off = landAhead(false), on = landAhead(true);
    expect(off.drawnX).toBeCloseTo(1 * WORLD_H, 6);
    expect(on.drawnX).toBeCloseTo(1 * WORLD_H, 6);
    // Off: today's burst, at the rules' x, ahead of the rider.
    expect(off.xs.length).toBeGreaterThan(0);
    for (const x of off.xs) expect(x).toBeCloseTo(1.15 * WORLD_H, 5);
    expect(off.puffXs).toEqual([]);
    // On: the leaves and the raised puff both start under the rider as drawn.
    expect(on.xs.length).toBe(off.xs.length);
    for (const x of on.xs) expect(x).toBeCloseTo(on.drawnX, 5);
    expect(on.puffXs.length).toBeGreaterThan(0);
    for (const x of on.puffXs) expect(x).toBeCloseTo(on.drawnX, 5);
  });

  it('takes the ride\'s settled landing when the rider placement gives one (up to 1.5 units back), and the rules\' x otherwise', () => {
    const soft = { clock: 2, kind: 'landing' as const, x: 1.15, y: 0.05 };
    expect(landingBurstX(soft, {})).toBeCloseTo(11.5, 9);
    expect(landingBurstX(soft, { landingWorldX: null })).toBeCloseTo(11.5, 9);
    expect(landingBurstX(soft, { landingWorldX: Number.NaN })).toBeCloseTo(11.5, 9);
    expect(landingBurstX(soft, { landingWorldX: 10 })).toBe(10);
    expect(landingBurstX(soft, { landingWorldX: 0 })).toBe(0);
  });
});

describe('Reduce Motion', () => {
  it('plays no leaf burst, no soft-touch puff and no wobble', () => {
    for (const kind of ['hit', 'cloud', 'leaves', 'landing'] as const) {
      const w = watch(kind, true);
      expect([w.most, w.turn, w.others], kind).toEqual([0, 0, 0]);
    }
  });
});

describe('the drawing limits', () => {
  it('adds at most five draw calls and two thousand triangles at its busiest, and frees everything it made', () => {
    const plain = still(), busy = still();
    plain.frame();
    const at = busy.frame() + FRAME;
    let peak = { drawCalls: 0, triangles: 0 };
    for (let i = 0; i < 20; i++) {
      const c = at + i * FRAME;
      plain.frame({ protected: true });
      busy.frame({ protected: true, effects: { hit: { clock: at, x: 1, y: 0.4, treeX: 1.05 }, collected: [], soft: { clock: c - (c % 0.1), kind: (['cloud', 'leaves', 'landing'] as const)[i % 3], x: 1, y: 0.5 } } });
      const a = plain.world.measureFrameStats(), b = busy.world.measureFrameStats();
      if (b.triangles - a.triangles > peak.triangles) peak = { drawCalls: b.drawCalls - a.drawCalls, triangles: b.triangles - a.triangles };
    }
    expect(peak.drawCalls).toBeLessThanOrEqual(5);
    expect(peak.triangles).toBeLessThanOrEqual(2000);
    const disposed: string[] = [];
    busy.world.effects.root.traverse(o => {
      const m = o as Mesh;
      if (m.isMesh) m.geometry.addEventListener('dispose', () => disposed.push(m.name));
    });
    busy.world.dispose();
    plain.world.dispose();
    expect(disposed.sort()).toEqual(['flight-effects.cloud', 'flight-effects.hit', 'flight-effects.landing', 'flight-effects.leaves', 'flight-effects.outline']);
  });
});
