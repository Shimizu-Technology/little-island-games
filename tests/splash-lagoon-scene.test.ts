/**
 * splash p1.14 (issue #482): the 3D lagoon's scene seam, built, updated and freed without a screen.
 *
 * - **Budget:** at the most a round can draw (every whole-object slot in two tosses, every half of every look, every
 *   trail at full length, every spray) with the heaviest Islander, on every view-seam device: at most 120 draw calls and
 *   120,000 triangles, and three warns about nothing.
 * - **Disposal:** every geometry, instance buffer and material, each freed exactly once, listened to from construction
 *   on; a new look frees just the old rig; one world never frees another's; ten rounds in a row grow nothing.
 * - **The Islander:** built from the saved look, holding the basket; at least 0.22 H tall with the face in view, inside
 *   the view's Islander place, beside the band sideways and below the waterline upright, never covering the band, for
 *   every wardrobe choice on every device. The face size (pt and px) and the worst clearance against the band, per view,
 *   are logged.
 * - **Splits:** each half shows its fruit's inside, and glides behind the basket's front into it.
 *
 * Planted faults (each fails a test here): leak a cloned material per update (disposal); dispose a shared fruit geometry
 * twice (exactly once); let the Islander ignore the place's height (0.22 H or the band); put the basket over the face;
 * draw halves in front of the basket.
 */
import { BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Vector3, type Material } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook, type IslanderLook } from '../src/islander/look';
import { splashFrame, TRAIL_SLOTS } from '../src/arcade/games/fruit-splash/play/frame';
import { GLIDE_END, halfAt } from '../src/arcade/games/fruit-splash/play/halves';
import { lagoonToScreen } from '../src/arcade/games/fruit-splash/play/view';
import { FLIP_RING_SLOTS, HALF_SLOTS, JUICE_DROPS, JUICE_SLOTS, LagoonWorld, PUFF_SLOTS, WHOLE_SLOTS } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { FLIP_Z } from '../src/arcade/games/fruit-splash/play/dolphin';
import { WEATHER_PIECES, weatherPieces } from '../src/arcade/games/fruit-splash/three/sky';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { BASKET_HANDLE, FRUIT_LOOKS, halfGeometry, INSIDE_COLOURS } from '../src/arcade/games/fruit-splash/three/pieces';
import { createSplash, splashReduce } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { devices, viewOf } from './helpers/splash-devices';
import { bandClearance, basketBox, EYEWEAR, everyLook, faceBox, frameOn, heaviestLook, islanderBox, LARGEST_R, meshesOf, screenBox, toScreen, whole, within, worldPoints } from './helpers/splash-3d';
import { fixed, runTo } from './fixtures/splash';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The issue's numbers. */
const MOST_DRAWS = 120, MOST_TRIANGLES = 120_000, TALL = 0.22, ROUNDS = 10;
/** Points per pixel on each family device, for the face's size in pixels. */
const scaleOf = (label: string) => (/iPhone 15|cutout/.test(label) ? 3 : /iPad|small phone/.test(label) ? 2 : 1);

/**
 * The most a round's frame can hold: every whole slot in two tosses, every half of every look, every trail, every spray,
 * and (splash p1.15) Flip mid-leap, every puffed puffer fish slot, every juice drop and a full sky of weather, and
 * (splash p1.25) every one of Flip's own rings.
 */
function fullFrame(v: ReturnType<typeof viewOf>, atmosphere: Atmosphere = { timeOfDay: 'night', weather: 'rain' }) {
  const objects = Array.from({ length: WHOLE_SLOTS }, (_, i) => whole(i, i < WHOLE_SLOTS / 2 ? 3 : 4, -0.3 + (0.6 * i) / WHOLE_SLOTS, 0.2 + 0.08 * i, LARGEST_R, i % 4 === 3 ? 'puffer' : 'fruit', i % FRUIT_LOOKS));
  const halves = Array.from({ length: HALF_SLOTS * FRUIT_LOOKS }, (_, i) => ({ x: -0.3 + (i % 8) * 0.08, y: 0.1 + Math.floor(i / 8) * 0.1, r: LARGEST_R, angle: i, side: (i % 2) as 0 | 1, look: i % FRUIT_LOOKS }));
  const trails = Array.from({ length: TRAIL_SLOTS }, (_, f) => ({ finger: f, points: Array.from({ length: 60 }, (_, k) => ({ x: -0.4 + k * 0.013, y: 0.2 + 0.05 * f + 0.1 * Math.sin(k / 5), age: (59 - k) / 240 })) }));
  const splashes = Array.from({ length: WHOLE_SLOTS }, (_, i) => ({ x: -0.35 + 0.1 * i, age: 0.1 }));
  const puffs = Array.from({ length: PUFF_SLOTS }, (_, i) => ({ x: -0.3 + 0.2 * i, y: 0.4, age: 0.3 }));
  const juice = Array.from({ length: Math.ceil(JUICE_SLOTS / JUICE_DROPS) }, (_, i) => ({ id: i, x: -0.3 + 0.1 * i, y: 0.5, look: i % FRUIT_LOOKS, dx: 1, dy: 0, age: 0.1 }));
  const flip = { x: 0.1, y: 0.2, z: FLIP_Z, pitch: 0.3, roll: 1, pose: 'flip' as const };
  const flipRings = Array.from({ length: FLIP_RING_SLOTS }, (_, i) => ({ x: -0.2 + 0.2 * i, age: 0.1, life: 0.5, kind: (i % 2 ? 'in' : 'out') as 'in' | 'out' }));
  return { ...frameOn(v, { objects, halves, trails, splashes }), puffs, juice, flip, flipRings, sky: atmosphere.timeOfDay, weather: atmosphere.weather, weatherPieces: weatherPieces(atmosphere.weather, 1, v.camera, false) };
}

type Disposable = { addEventListener(type: 'dispose', listener: () => void): void };
/** Every GPU resource a world holds right now, in its scene or out of it. */
function resourcesOf(world: LagoonWorld) {
  const out = new Set<BufferGeometry | Material | InstancedMesh>();
  world.scene.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    out.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) out.add(mat);
    if ((o as InstancedMesh).isInstancedMesh) out.add(o as InstancedMesh);
  });
  const own = world.ownedResources();
  for (const g of own.geometries) out.add(g);
  for (const m of own.materials) out.add(m);
  return out;
}
/** Listens to every resource a world makes from now on, as it makes them. */
function watcher(world: LagoonWorld) {
  const freed = new Map<object, number>(), all = new Set<object>();
  const scan = () => { for (const r of resourcesOf(world)) if (!all.has(r)) { all.add(r); (r as unknown as Disposable).addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1)); } };
  scan();
  return { scan, freed, all, live: () => [...all].filter(r => !freed.get(r)), held: () => [...resourcesOf(world)].filter(r => freed.get(r)) };
}
const nameOf = (r: object) => (r as { type?: string }).type ?? 'resource';
/** A round per Home sky and weather, for the ten rounds in a row. */
const ATMOS: Atmosphere[] = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather })));

describe('the 3D lagoon: budget and disposal', () => {
  it('stays within 120 draw calls and 120,000 triangles at the most a round can draw, on every screen, with the heaviest Islander', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new LagoonWorld(defaultLook), look = heaviestLook(world);
    world.setLook(look);
    const peak = { drawCalls: 0, triangles: 0, where: '' }, byWeather: Record<string, number> = {};
    // splash p1.15: every sky and weather, with Flip, every puffed puffer fish and every juice drop.
    for (const d of devices) for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) {
      world.update(fullFrame(viewOf(d), { timeOfDay, weather }));
      const st = world.measureFrameStats(), where = `${d.label}, ${timeOfDay} ${weather}`;
      byWeather[weather] = Math.max(byWeather[weather] ?? 0, st.triangles);
      if (st.triangles > peak.triangles || (st.triangles === peak.triangles && st.drawCalls > peak.drawCalls)) Object.assign(peak, st, { where });
      expect(st.drawCalls, `${where} draw calls`).toBeLessThanOrEqual(120);
      expect(st.triangles, `${where} triangles`).toBeLessThanOrEqual(120_000);
      // Everything the frame asks for is drawn.
      expect(world.whole.every(s => s.lit.visible && s.ink.visible)).toBe(true);
      expect(world.halves.map(h => h.count)).toEqual(Array(FRUIT_LOOKS).fill(HALF_SLOTS));
      expect(world.trails.every(t => t.visible)).toBe(true);
      expect(world.puffs.every(s => s.lit.visible && s.ink.visible)).toBe(true);
      expect(world.juice.count).toBe(JUICE_SLOTS);
      // Every missed fruit's ring and every one of Flip's (splash p1.25), on the one spray mesh.
      expect(world.spray.count).toBe(WHOLE_SLOTS + FLIP_RING_SLOTS);
      expect(world.weather.count).toBe(weather === 'clear' ? 0 : WEATHER_PIECES);
      expect(world.flip.visible).toBe(true);
    }
    console.log('triangles at the most a round draws, by weather (all skies and devices):', byWeather);
    expect(MOST_DRAWS).toBe(120);
    expect(MOST_TRIANGLES).toBe(120_000);
    console.log('heaviest look', look, 'peak at the most a round draws', peak);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    world.dispose();
  });

  it('frees every geometry, instance buffer and material it made, from construction on, each exactly once, and never holds a freed one', () => {
    const world = new LagoonWorld(defaultLook), w = watcher(world);
    const steps: (() => void)[] = [
      () => world.update(fullFrame(viewOf(devices[0]))),
      () => world.update(frameOn(viewOf(devices[6]))),
      () => world.setLook({ ...defaultLook, hairStyle: 'afro-puffs', hat: 'captain-cap' }),
      () => world.update(fullFrame(viewOf(devices[2]))),
      () => world.setLook(defaultLook),
      () => world.update(frameOn(viewOf(devices[10]), { objects: [whole(1, 0, 0, 0.5)] })),
      // splash p1.15: a new weather replaces its piece; a new sky repaints in place.
      () => world.update(fullFrame(viewOf(devices[2]), { timeOfDay: 'sunset', weather: 'snow' })),
      () => world.update(fullFrame(viewOf(devices[2]), { timeOfDay: 'day', weather: 'fireflies' })),
      () => world.update(fullFrame(viewOf(devices[2]), { timeOfDay: 'night', weather: 'clear' })),
      () => world.update(fullFrame(viewOf(devices[2]), { timeOfDay: 'day', weather: 'leaves' })),
    ];
    steps.forEach((step, i) => {
      step();
      w.scan();
      expect(w.held().map(nameOf), `after step ${i}`).toEqual([]);
    });
    world.dispose();
    const rigsReplaced = [...w.all].filter(r => w.freed.get(r) === 1).length;
    expect([...w.all].filter(r => w.freed.get(r) !== 1).map(r => `${nameOf(r)} x${w.freed.get(r) ?? 0}`)).toEqual([]);
    expect(rigsReplaced).toBeGreaterThan(40);
  });

  it('frees only what it replaces: a new look frees just the old rig, and one world never frees another\'s', () => {
    const a = new LagoonWorld(defaultLook), b = new LagoonWorld(defaultLook);
    a.update(fullFrame(viewOf(devices[2])));
    b.update(fullFrame(viewOf(devices[2])));
    const wa = watcher(a), wb = watcher(b);
    const oldRig = new Set<BufferGeometry>();
    a.islander.root.traverse(o => { const m = o as Mesh; if (m.isMesh) oldRig.add(m.geometry); });
    a.setLook({ ...defaultLook, hairStyle: 'afro-puffs', hat: 'captain-cap' });
    expect([...wa.freed.keys()].every(r => oldRig.has(r as BufferGeometry))).toBe(true);
    expect([...oldRig].every(g => wa.freed.has(g))).toBe(true);
    expect(wa.freed.has(a.materials.lit) || wa.freed.has(a.materials.ink) || wa.freed.has(a.wholeLit)).toBe(false);
    a.dispose();
    expect(wb.freed.size).toBe(0);
    b.dispose();
    expect([...wb.all].every(r => wb.freed.get(r) === 1)).toBe(true);
  });

  it('grows nothing over ten rounds in a row: each round\'s world frees all it made, and a round\'s frames make nothing new', () => {
    const left: string[] = [], sizes: number[] = [];
    for (let k = 0; k < ROUNDS; k++) {
      const look: IslanderLook = { ...defaultLook, hairStyle: everyLook()[k * 7 % everyLook().length].hairStyle, hat: k % 2 ? 'captain-cap' : 'none' };
      const world = new LagoonWorld(look), w = watcher(world), v = viewOf(devices[k % devices.length]);
      let s = runTo(createSplash(k % 3 ? splashLevel('w1-4') : 'endless', 11 + k, k % 2 === 0), 0, fixed(1 / 60));
      // The round's first frame takes Home's sky and weather (splash p1.15): a weather's piece is made then, once.
      world.update(splashFrame(s, v, 0, k % 2 === 1, [], ATMOS[k % ATMOS.length]));
      w.scan();
      const made = new Set(w.all);
      // A round's worth of frames, slicing as it goes: every frame reuses what the world built.
      for (let t = 0; t < 40 * TICKS_PER_SECOND && s.phase === 'play'; t += 48) {
        s = runTo(s, s.tick + 48, fixed(1 / 60));
        const o = s.objects[0];
        if (o && t % 96 === 0) { s = splashReduce(s, { type: 'down', id: 1, x: -0.45, y: 0.5 }); s = splashReduce(s, { type: 'move', id: 1, x: 0.45, y: 0.5 }); }
        else s = splashReduce(s, { type: 'up', id: 1 });
        world.update(splashFrame(s, v, t / TICKS_PER_SECOND, k % 2 === 1, [], ATMOS[k % ATMOS.length]));
        w.scan();
      }
      expect([...w.all].filter(r => !made.has(r)).map(nameOf), `round ${k}: made during play`).toEqual([]);
      sizes.push(resourcesOf(world).size);
      world.dispose();
      left.push(...w.live().map(r => `round ${k}: ${nameOf(r)}`));
      expect([...w.all].filter(r => (w.freed.get(r) ?? 0) > 1).map(nameOf)).toEqual([]);
    }
    expect(left).toEqual([]);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(4);
    console.log('GPU resources held per round, ten rounds:', sizes);
  }, 60000);
});

describe('the Islander with the basket', () => {
  it('stands at least 0.22 H tall with the face and basket in view, in the view\'s place, never covering the band, for every wardrobe choice on every device', () => {
    const world = new LagoonWorld(defaultLook), bare = new LagoonWorld(defaultLook);
    const report: Record<string, { facePt: string; facePx: string; band: number; tallH: number }> = {};
    const faceArea = new Map<string, number>();
    // What the Islander looks like depends only on the frame, so devices with the same frame are swept once (the four
    // iPhone 15 cases are one view) and reported under the first of them.
    const seen = new Set<string>(), views = devices.filter(d => {
      const f = frameOn(viewOf(d)), k = JSON.stringify([f.camera, f.islander, f.basket, viewOf(d).band, viewOf(d).width, viewOf(d).height]);
      return !seen.has(k) && !!seen.add(k);
    });
    expect(views.length).toBeGreaterThanOrEqual(12);
    for (const look of everyLook()) {
      const eyewear = (EYEWEAR as readonly string[]).includes(look.accessory);
      world.setLook(look);
      if (eyewear) bare.setLook({ ...look, accessory: 'none' });
      for (const d of views) {
        const v = viewOf(d), f = frameOn(v);
        world.update(f);
        if (eyewear) bare.update(f);
        const tag = `${d.label}, ${JSON.stringify(look)}`;
        const body = screenBox(world, v, meshesOf(world.islanderRoot, world.islander.shadow)), all = islanderBox(world, v), basket = basketBox(world, v);
        const face = faceBox(world, eyewear ? bare : null, v);
        // At least 0.22 H tall.
        const tall = (body.maxY - body.minY) / v.H;
        expect(tall, tag).toBeGreaterThanOrEqual(TALL);
        // The face, the basket and the Islander inside the view's place (the flat shadow on the sand may spread past its foot).
        for (const [what, b] of [['face', face], ['basket', basket], ['Islander', body]] as const) expect(within(b, v.islander, 1e-6), `${what}: ${tag}`).toBe(true);
        expect(face.minX >= 0 && face.maxX <= v.width && face.minY >= 0 && face.maxY <= v.height, tag).toBe(true);
        // The basket in front of the Islander never covers the face.
        expect(basket.maxX <= face.minX || basket.minX >= face.maxX || basket.maxY <= face.minY || basket.minY >= face.maxY, `basket over the face: ${tag}`).toBe(true);
        // Never covering the band: beside it sideways, below the waterline upright.
        const clear = Math.min(bandClearance(all, v), bandClearance(basket, v));
        expect(clear, tag).toBeGreaterThanOrEqual(0);
        if (v.layout === 'stack') expect(Math.min(all.minY, basket.minY), tag).toBeGreaterThanOrEqual(v.origin.y);
        else expect(Math.min(all.minX, basket.minX), tag).toBeGreaterThanOrEqual(v.band.x + v.band.width);
        // Each figure is the least of its own over every look: the smallest face, the worst clearance, the shortest Islander.
        const r = report[d.label] ??= { facePt: '', facePx: '', band: Infinity, tallH: Infinity }, w = face.maxX - face.minX, h = face.maxY - face.minY, s = scaleOf(d.label);
        const least = faceArea.get(d.label);
        if (least === undefined || w * h < least) { faceArea.set(d.label, w * h); r.facePt = `${w.toFixed(1)}×${h.toFixed(1)}`; r.facePx = `${(w * s).toFixed(0)}×${(h * s).toFixed(0)}`; }
        r.band = Math.min(r.band, clear);
        r.tallH = Math.min(r.tallH, tall);
      }
    }
    console.log('Islander per view: smallest face (pt, px), worst clearance against the band (pt), shortest height (H)', report);
    world.dispose();
    bare.dispose();
  }, 120000);

  it('holds the basket in the hand on the band\'s side, its mouth at the view\'s basket point', () => {
    const world = new LagoonWorld(defaultLook);
    for (const d of devices) {
      const v = viewOf(d), f = frameOn(v);
      world.update(f);
      const mouth = world.basket.getWorldPosition(new Vector3()), at = lagoonToScreen(v, v.basket.x, v.basket.y);
      const p = mouth.clone().project(world.camera), sx = ((p.x + 1) / 2) * v.width, sy = ((1 - p.y) / 2) * v.height;
      expect(Math.hypot(sx - at.x, sy - at.y), d.label).toBeLessThan(1e-6);
      // The hand holding it is the one on the basket's side, within a hand's width of the handle.
      const right = f.basket.x < f.islander.x;
      const hand = (right ? world.islander.foreR : world.islander.foreL).localToWorld(new Vector3(0, -0.28, 0));
      const h = hand.project(world.camera), hx = ((h.x + 1) / 2) * v.width, hy = ((1 - h.y) / 2) * v.height;
      expect(Math.hypot(hx - at.x, hy - (at.y - BASKET_HANDLE * (f.islander.height / 0.3) * v.H)) / v.H, d.label).toBeLessThan(0.02);
    }
    world.dispose();
  });
});

describe('splits', () => {
  it('shows each fruit\'s inside on a half: a flat face toward the camera in its inside colours', () => {
    for (let look = 0; look < FRUIT_LOOKS; look++) {
      const g = halfGeometry(look), p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
      const flesh = new Color(INSIDE_COLOURS[look]), seen = new Set<string>();
      let face = 0;
      for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i)) < 1e-9 && n.getZ(i) > 0.99) { face++; seen.add(new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString()); }
      expect(face).toBeGreaterThan(100);
      expect(seen.has(flesh.getHexString()), `look ${look}`).toBe(true);
    }
  });

  it('glides every half behind the basket\'s front into it, within 1.2 s of the split, on every device', () => {
    const world = new LagoonWorld(defaultLook);
    for (const d of devices) {
      const v = viewOf(d);
      const split = { kind: 'split' as const, tick: 0, id: 0, look: 2, x: 0.2, y: 0.6, r: 0.12, dx: 1, dy: 0.2, finger: 1, swipe: 0 };
      const near = halfAt(split, v.basket, GLIDE_END - 1e-3);
      world.update(frameOn(v, { halves: [...near] }));
      const basketFront = Math.min(...meshesOf(world.basket).flatMap(m => worldPoints(m)).map(q => q.z));
      const at = lagoonToScreen(v, v.basket.x, v.basket.y);
      for (let i = 0; i < 2; i++) {
        const mesh = world.halves[2], pts = worldPoints(mesh, i);
        // Behind the whole basket, so its front rim covers the half as it drops in.
        expect(Math.max(...pts.map(q => q.z)), d.label).toBeLessThan(basketFront);
        // The half's own point (the centre of its cut face) is at the basket point.
        const m = new Matrix4(); mesh.getMatrixAt(i, m);
        const c = toScreen(world, v, new Vector3().setFromMatrixPosition(m));
        expect(Math.hypot(c.x - at.x, c.y - at.y) / v.H, d.label).toBeLessThan(0.01);
      }
      expect(halfAt(split, v.basket, GLIDE_END)).toEqual([]);
    }
    expect(GLIDE_END).toBeLessThanOrEqual(1.2);
    world.dispose();
  });
});
