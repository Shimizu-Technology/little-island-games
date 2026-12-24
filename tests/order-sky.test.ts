/**
 * order p1.11 (issue #507): Home's skies and weather on Tall Order's 3D beach, the six fruit told apart, the catch feel
 * in 3D, and Reduce Motion in the scene (spec-tall-order L92, L116, L135, L144, L186, L229). The issue's numbers are
 * written out: every fruit's outline keeps at least 3:1 against the backdrop under every sky and weather, a frame with
 * weather costs at most 120 draw calls and 120,000 triangles, and everything is freed exactly once.
 *
 * A picture test here reads the scene the beach would draw, through its own camera: the sky's colour, the clouds',
 * the lit sand, sea, palms and stand where they show inside the play envelope, and the weather's pieces.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Color, Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type MeshBasicMaterial } from 'three';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { cameraBottom, cameraEase, catchLine, followBottom, followCamera, createCamera } from '../src/arcade/games/tall-order/order/camera';
import { MOST_FALLING, SAND_KEPT, type OrderFruit, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { createFree } from '../src/arcade/games/tall-order/order/free';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { bendStep, catchPiece, createBend } from '../src/arcade/games/tall-order/order/tower';
import { FRUIT_SIZE, STEP_HEIGHT } from '../src/arcade/games/tall-order/order/tuning';
import { endSceneAt, endSeconds, endStart, endView, endZoom, DIP_OUT_SECONDS } from '../src/arcade/games/tall-order/three/endView';
import { bounceHop } from '../src/arcade/games/tall-order/three/feel';
import { FRUIT_COLOURS, FRUIT_DEPTH, fruitGeometry, weatherGeometry } from '../src/arcade/games/tall-order/three/pieces';
import { SKY_LOOKS, WEATHER_FAR, WEATHER_LOOKS, WEATHER_NEAR, WEATHER_PIECES } from '../src/arcade/games/tall-order/three/sky';
import { skyAt, StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { ENVELOPE_WIDTH, FACE_PLANE } from '../src/arcade/games/tall-order/three/view';
import type { OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { apart, contrast, lightOn, lit, rgb, SIGHT_NAMES, type Rgb } from './helpers/crossing-colour';
import { framingOf, ORDER_VIEWS, roundAt, toScreen, towerOf, viewNamed } from './helpers/order-3d';
import { heaviestLook } from './helpers/order-heaviest';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The issue's numbers. */
const ISSUE = { outline: 3, draws: 120, triangles: 120_000 } as const;
const R = FRUIT_SIZE / 2;
const ATMOSPHERES: Atmosphere[] = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather })));
const WEATHERS = ['rain', 'snow', 'leaves', 'fireflies'] as const;
const hex = (c: Color) => `#${c.getHexString().toUpperCase()}`;
const falling = (n: number, kind: FruitKind, x: number, bottom: number, tick: number): OrderFruit => ({ n, kind, order: 0, x, at: tick, from: bottom, fall: 0.32, tag: 'needed' });
/** A round with fruit in the air over a tower of n, the camera where the engine holds it. */
function busy(n: number, tray = 0): OrderState {
  const base = roundAt(tray, towerOf(n));
  const cam = cameraBottom(base.camera, base.height, base.tick, base.tune.easeTicks);
  return { ...base, fruit: Array.from({ length: 4 }, (_, i) => falling(i, FRUIT_KINDS[i], -0.1 + i * 0.07, cam + 0.3 + i * 0.15, base.tick)) };
}
const instances = (mesh: InstancedMesh) => {
  const m = new Matrix4(), out: Vector3[] = [];
  for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); out.push(new Vector3().setFromMatrixPosition(m)); }
  return out;
};
const matrices = (mesh: InstancedMesh) => { const m = new Matrix4(), out: number[][] = []; for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); out.push([...m.elements]); } return out; };
const colourOf = (mat: Material) => rgb(hex((mat as MeshBasicMaterial).color));

/**
 * Everything behind the play envelope the camera shows: the sky, the clouds, the weather, and the lit sand, sea, palms
 * and stand wherever one of their points is drawn inside the envelope's band on screen.
 */
function backdrop(world: StandWorld, f: OrderFraming): { name: string; colour: Rgb }[] {
  const out: { name: string; colour: Rgb }[] = [{ name: 'sky', colour: rgb(hex(world.scene.background as Color)) }];
  const cloudTint = colourOf(world.cloudGlow), cc = world.clouds.geometry.getAttribute('color');
  if (world.clouds.count) for (let i = 0; i < cc.count; i += 7) out.push({ name: 'cloud', colour: [cc.getX(i) * cloudTint[0], cc.getY(i) * cloudTint[1], cc.getZ(i) * cloudTint[2]] });
  if (world.weather.count) out.push({ name: 'weather', colour: colourOf(world.weatherMat) });
  const light = lightOn(world.scene), tint = rgb(hex(world.sceneryLit.color)), left = f.middle - (ENVELOPE_WIDTH / 2) * f.H, right = f.middle + (ENVELOPE_WIDTH / 2) * f.H;
  const v = new Vector3();
  world.scene.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh || m.material !== world.sceneryLit) return;
    m.updateWorldMatrix(true, false);
    const p = m.geometry.getAttribute('position'), c = m.geometry.getAttribute('color');
    for (let k = 0; k < p.count; k++) {
      const s = toScreen(world, f, v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld));
      if (s.x < left || s.x > right || s.y < 0 || s.y > f.height) continue;
      out.push({ name: `scenery ${m.parent === world.palms ? 'palm' : m.parent === world.stand ? 'stand' : 'sand'}`, colour: lit([c.getX(k) * tint[0], c.getY(k) * tint[1], c.getZ(k) * tint[2]], light) });
    }
  });
  return out;
}

describe('every Home sky and weather, drawn in 3D', () => {
  it('a picture per sky and weather: the sky\'s tints, its lights and ink, the weather shown, and every fruit\'s outline at least 3:1 against the backdrop', () => {
    const world = new StandWorld(defaultLook), report: Record<string, string> = {};
    for (const atmosphere of ATMOSPHERES) {
      const L = SKY_LOOKS[atmosphere.timeOfDay], where = `${atmosphere.timeOfDay} ${atmosphere.weather}`;
      let least = Infinity, at = '';
      for (const v of [viewNamed('iPhone 15 upright'), viewNamed('iPad mini sideways'), viewNamed('web 1280')]) for (const n of [0, 12, 30, 60, 200]) {
        const f = framingOf(v, true);
        world.update({ state: busy(n), framing: f, reducedMotion: false, dt: 1 / 60, atmosphere });
        expect(world.skyId).toBe(atmosphere.timeOfDay);
        expect(hex(world.scene.background as Color), where).toBe(hex(skyAt(world.bottom, L, new Color())));
        expect(hex(world.fruitInk.color), where).toBe(L.ink);
        expect(hex((world.veil.material as MeshBasicMaterial).color), where).toBe(L.mid);
        expect(world.weather.count, where).toBe(atmosphere.weather === 'clear' ? 0 : WEATHER_PIECES);
        const ink = colourOf(world.fruitInk);
        for (const b of backdrop(world, f)) {
          const c = contrast(ink, b.colour);
          if (c < least) { least = c; at = `${b.name} on ${v.label} at ${n}`; }
          expect(c, `${where}: the outline on ${b.name}, ${v.label}, ${n} fruit`).toBeGreaterThanOrEqual(ISSUE.outline);
        }
      }
      report[where] = `${least.toFixed(2)} (${at})`;
    }
    // Each sky looks its own.
    expect(new Set(timesOfDay.map(t => SKY_LOOKS[t].beach)).size).toBe(timesOfDay.length);
    console.log('least outline contrast by sky and weather:', report);
    world.dispose();
    // Planted faults: the night sky with the day's dark ink fails the outline at night; the palm greens as they
    // were (#3F9A48/#2F8740) fail it at sunset on the iPhone upright (2.17), where a crown reaches into the envelope.
  });

  it('the weather stays behind the fruit, the tower and the Islander, drawn solid and depth-tested, so it never covers them', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    for (const weather of WEATHERS) {
      world.update({ state: busy(30), framing: f, reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay: 'day', weather } });
      const pieces = instances(world.weather);
      expect(pieces).toHaveLength(WEATHER_PIECES);
      const fruitBack = Math.min(...FRUIT_KINDS.flatMap(k => instances(world.fruit[k].lit).map(p => p.z))) - FRUIT_DEPTH / 2;
      const islander = new Box3().setFromObject(world.islanderRoot);
      for (const p of pieces) {
        expect(p.z, weather).toBeLessThanOrEqual(WEATHER_NEAR);
        expect(p.z, weather).toBeGreaterThanOrEqual(WEATHER_FAR);
        expect(p.z, weather).toBeLessThan(fruitBack);
        expect(p.z, weather).toBeLessThan(islander.min.z);
        expect(p.z, weather).toBeLessThan(FACE_PLANE);
      }
      expect(world.weatherMat.depthTest && world.weatherMat.depthWrite && !world.weatherMat.transparent).toBe(true);
    }
    world.dispose();
    // Planted fault: WEATHER_NEAR at 0.3 (in front of the fruit plane) fails the depth checks.
  });

  it('never drifts sideways while no breeze blows: each piece only falls straight down (fireflies only glow)', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPad mini upright'));
    for (const weather of WEATHERS) for (const timeOfDay of timesOfDay) {
      const state = busy(40), seen: Vector3[][] = [];
      for (let i = 0; i < 120; i++) { world.update({ state, framing: f, reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay, weather } }); seen.push(instances(world.weather)); }
      for (let k = 0; k < WEATHER_PIECES; k++) {
        const xs = seen.map(frame => frame[k].x), zs = seen.map(frame => frame[k].z);
        expect(Math.max(...xs) - Math.min(...xs), `${weather} piece ${k}`).toBe(0);
        expect(Math.max(...zs) - Math.min(...zs), `${weather} piece ${k}`).toBe(0);
      }
      // Falling, it goes down (coming round again at the top of the view); fireflies hang where they are.
      const fell = seen[0].map((p, k) => p.y - seen[1][k].y);
      if (weather === 'fireflies') expect(fell.every(d => d === 0)).toBe(true);
      else expect(fell.filter(d => d > 0).length).toBeGreaterThan(WEATHER_PIECES * 0.9);
    }
    world.dispose();
    // Planted fault: a sideways drift with time (x += 0.05 t) fails the x check.
  });

  it('never looks like a fruit in shape, size or colour', () => {
    const fruitArea = FRUIT_SIZE * FRUIT_SIZE * 0.75;
    const report: Record<string, string> = {};
    for (const weather of WEATHERS) {
      const g = weatherGeometry(weather);
      g.computeBoundingBox();
      const b = g.boundingBox!, w = b.max.x - b.min.x, h = b.max.y - b.min.y, d = b.max.z - b.min.z;
      // Size: a quarter of a fruit across at most, and far less in area.
      expect(Math.max(w, h), weather).toBeLessThanOrEqual(FRUIT_SIZE / 2);
      expect(w * h, weather).toBeLessThan(fruitArea / 20);
      // Shape: flat, where every fruit is solid; and either long and thin or a tiny speck, never a fruit's round.
      expect(d, weather).toBe(0);
      expect(Math.max(w / h, h / w) >= 2.5 || Math.max(w, h) <= FRUIT_SIZE * 0.15, weather).toBe(true);
      g.dispose();
      // Colour: far from every fruit's, as each sky lights it.
      const world = new StandWorld(defaultLook);
      for (const timeOfDay of timesOfDay) {
        world.update({ state: busy(0), framing: framingOf(viewNamed('iPhone 15 upright')), reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay, weather } });
        const light = lightOn(world.scene), own = colourOf(world.weatherMat);
        const nearest = Math.min(...FRUIT_KINDS.map(k => apart(own, lit(FRUIT_COLOURS[k], light))));
        report[`${timeOfDay} ${weather}`] = nearest.toFixed(1);
        expect(nearest, `${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(15);
      }
      world.dispose();
    }
    console.log('weather colour, least CIEDE2000 from a fruit:', report);
    // Planted fault: snow flakes 0.06 H across fail the size checks.
  });
});

describe('the six fruit, told apart without colour vision under every sky', () => {
  /** A fruit's outline as the camera sees it: its triangles filled on a grid over its box. */
  function silhouette(kind: FruitKind, n = 48): boolean[] {
    const g = fruitGeometry(kind), p = g.getAttribute('position'), idx = g.getIndex(), cells = new Array<boolean>(n * n).fill(false);
    const at = (i: number) => [(p.getX(i) / FRUIT_SIZE + 0.5) * n, (p.getY(i) / FRUIT_SIZE + 0.5) * n] as const;
    const tris = idx ? idx.count / 3 : p.count / 3;
    for (let t = 0; t < tris; t++) {
      const [a, b, c] = [0, 1, 2].map(k => at(idx ? idx.getX(t * 3 + k) : t * 3 + k));
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(n - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
      const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(n - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      const side = (p0: readonly number[], p1: readonly number[], x: number, y: number) => (p1[0] - p0[0]) * (y - p0[1]) - (p1[1] - p0[1]) * (x - p0[0]);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
        const cx = x + 0.5, cy = y + 0.5, s1 = side(a, b, cx, cy), s2 = side(b, c, cx, cy), s3 = side(c, a, cx, cy);
        if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) cells[y * n + x] = true;
      }
    }
    g.dispose();
    return cells;
  }
  const overlap = (a: boolean[], b: boolean[]) => { let both = 0, either = 0; a.forEach((v, i) => { if (v && b[i]) both++; if (v || b[i]) either++; }); return both / either; };

  it('every two kinds differ in shape: their outlines overlap by less than 85%', () => {
    const shapes = Object.fromEntries(FRUIT_KINDS.map(k => [k, silhouette(k)])) as Record<FruitKind, boolean[]>, report: string[] = [];
    let most = 0;
    for (let i = 0; i < FRUIT_KINDS.length; i++) for (let j = i + 1; j < FRUIT_KINDS.length; j++) {
      const a = FRUIT_KINDS[i], b = FRUIT_KINDS[j], o = overlap(shapes[a], shapes[b]);
      most = Math.max(most, o);
      report.push(`${a}/${b} ${o.toFixed(2)}`);
    }
    console.log('fruit outline overlap, most', most.toFixed(2), report.join('; '));
    for (const r of report) expect(Number(r.split(' ')[1]), r).toBeLessThan(0.85);
    // Planted fault: drawing papaya as a plain round ball (no neck, no stem) fails papaya/lime at 0.89.
  });

  it('and in colour under every sky, for normal sight; for colour-blind sight the shapes above still tell them apart', () => {
    const world = new StandWorld(defaultLook), report: Record<string, string> = {};
    for (const timeOfDay of timesOfDay) {
      world.update({ state: busy(0), framing: framingOf(viewNamed('iPhone 15 upright')), reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay, weather: 'clear' } });
      const light = lightOn(world.scene), shown = FRUIT_KINDS.map(k => lit(FRUIT_COLOURS[k], light));
      for (const sight of SIGHT_NAMES) {
        let least = Infinity;
        for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) least = Math.min(least, apart(shown[i], shown[j], sight));
        report[`${timeOfDay} ${sight}`] = least.toFixed(1);
      }
    }
    console.log('least CIEDE2000 between two fruit:', report);
    for (const timeOfDay of timesOfDay) expect(Number(report[`${timeOfDay} normal`]), timeOfDay).toBeGreaterThanOrEqual(10);
    world.dispose();
  });
});

describe('the catch feel in 3D', () => {
  it('an unneeded fruit hops off the tower top through the fruit\'s own clipped materials, and the top wobbles', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'), true);
    const base = roundAt(0, towerOf(6)), plan = createFree(3).free;
    const bounce = { at: base.tick - 30, x: 0.04, kind: 'lime' as const, on: 6, cost: 2 };
    const s: OrderState = { ...base, level: 'endless', free: { ...plan, bounced: 1, bounce } };
    world.update({ state: s, framing: f, reducedMotion: false, dt: 1 / 60 });
    const hop = bounceHop(bounce, s.tick)!, limes = instances(world.fruit.lime.lit);
    expect(limes.some(p => Math.abs(p.x - hop.x) < 1e-6 && Math.abs(p.y - hop.y) < 1e-6)).toBe(true);
    expect(world.fruit.lime.lit.material).toBe(world.fruitLit);
    expect(world.fruit.lime.ink.material).toBe(world.fruitInk);
    expect(world.fruitLit.clippingPlanes).toEqual([world.window]);
    // The top fruit is drawn off its bent place by the wobble, the rest exactly where the engine has them.
    world.update({ state: { ...s, free: { ...s.free!, bounce: { ...bounce, at: s.tick - 10 } } }, framing: f, reducedMotion: false, dt: 1 / 60 });
    const topY = 6 * 0.05 - R, top = FRUIT_KINDS.flatMap(k => instances(world.fruit[k].lit)).find(p => Math.abs(p.y - topY) < 1e-6)!;
    expect(Math.abs(top.x)).toBeGreaterThan(0.001);
    world.update({ state: { ...s, free: { ...s.free!, bounce: { ...bounce, at: s.tick - 2000 } } }, framing: f, reducedMotion: false, dt: 1 / 60 });
    expect(FRUIT_KINDS.flatMap(k => instances(world.fruit[k].lit)).length).toBe(6);
    world.dispose();
    // Planted fault: leaving the clip window off the fruit's materials fails the clipping check.
  });
});

describe('Reduce Motion in the scene', () => {
  it('keeps the falling fruit, the tray and the tower\'s bend exactly as the engine computes them', () => {
    const world = new StandWorld(defaultLook);
    let b = createBend(0);
    for (let i = 0; i < 20; i++) b = catchPiece(b, 0, 0);
    for (let t = 0; t < 30; t++) b = bendStep(b, t * 0.003);
    for (const v of ORDER_VIEWS) {
      const f = framingOf(v), s = { ...busy(20, 0.09), bend: { ...b, settle: { at: 0, x: 0.09 } } };
      const draw = (rm: boolean) => {
        world.update({ state: s, framing: f, reducedMotion: rm, dt: 1 / 60, atmosphere: { timeOfDay: 'night', weather: 'rain' } });
        return { fruit: FRUIT_KINDS.map(k => matrices(world.fruit[k].lit)), tray: world.tray.position.toArray(), bottom: world.bottom, camera: world.camera.position.toArray() };
      };
      expect(draw(true), v.label).toEqual(draw(false));
    }
    world.dispose();
  });

  it('removes Home\'s rain, snow and leaves, and fireflies hold still', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    for (const timeOfDay of timesOfDay) {
      for (const weather of ['rain', 'snow', 'leaves'] as const) {
        world.update({ state: busy(10), framing: f, reducedMotion: true, dt: 1 / 60, atmosphere: { timeOfDay, weather } });
        expect(world.weather.count, `${timeOfDay} ${weather}`).toBe(0);
        expect(WEATHER_LOOKS[weather].removedByReduceMotion).toBe(true);
      }
      const frames: number[][][] = [];
      for (let i = 0; i < 30; i++) { world.update({ state: busy(10), framing: f, reducedMotion: true, dt: 1 / 60, atmosphere: { timeOfDay, weather: 'fireflies' } }); frames.push(matrices(world.weather)); }
      expect(frames[0]).toHaveLength(WEATHER_PIECES);
      for (const frame of frames) expect(frame).toEqual(frames[0]);
    }
    world.dispose();
    // Planted fault: drawing rain under Reduce Motion fails the count; fireflies still flickering fail the last check.
  });

  it('the camera eases with no overshoot: it never passes where it is going, nor turns back, with Reduce Motion or without', () => {
    for (let u = 0; u <= 1; u += 1 / 480) {
      expect(cameraEase(u)).toBeLessThanOrEqual(1);
      expect(cameraEase(u + 1 / 480)).toBeGreaterThanOrEqual(cameraEase(u));
    }
    let c = createCamera(), was = 0;
    for (let tick = 0, caught = 7; tick < 4000; tick++) {
      if (tick % 37 === 0) { c = followCamera(c, caught, caught + 1, tick); caught++; }
      const at = cameraBottom(c, caught, tick);
      expect(at).toBeLessThanOrEqual(followBottom(caught) + 1e-12);
      expect(at).toBeGreaterThanOrEqual(was - 1e-12);
      was = at;
    }
    // The scene's camera is the engine's in both: the test above (same `bottom` and camera with and without).
    expect(catchLine(8)).toBeGreaterThan(0.35);
  });

  it('the end is a fade between the start and end frames, never a glide or pan, and no walk to the picnic', () => {
    for (const h of [1, 3.95, 5, 7.99, 12, 30]) {
      const start = Math.min(endStart(h), endStart(h)), samples = Math.round(2 * 240);
      let prev = endView(h, 0, true);
      expect(prev.bottomH).toBe(start);
      let fadeOut = 0;
      for (let k = 1; k <= samples; k++) {
        const e = endView(h, k / 240, true);
        expect([start, 0], `${h} H`).toContain(e.bottomH);
        expect([1, endZoom(h)], `${h} H`).toContain(e.zoom);
        // The cut from the start frame to the end frame happens only with the picture wholly faded.
        if (e.bottomH !== prev.bottomH || e.zoom !== prev.zoom) { expect(prev.dip, `${h} H`).toBeGreaterThan(0.99); expect(e.dip, `${h} H`).toBeGreaterThan(0.99); }
        if (e.dip > prev.dip) fadeOut += 1 / 240;
        prev = e;
      }
      expect(prev).toEqual({ bottomH: 0, zoom: endZoom(h), dip: 0 });
      expect(fadeOut).toBeGreaterThanOrEqual(DIP_OUT_SECONDS - 1 / 240);
      expect(DIP_OUT_SECONDS).toBeGreaterThanOrEqual(0.3);
      for (let t = 0; t < 6; t += 0.1) expect(endSceneAt(h, t, true).scene.walk).toBe(0);
    }
  });

  it('through a tall Free Play tower and its end, under weather, on the phone upright, the iPad both ways and the web at 390 and 1280', () => {
    const world = new StandWorld(defaultLook), n = 160, h = n * STEP_HEIGHT;
    const s: OrderState = { ...roundAt(0, towerOf(n)), level: 'endless', free: createFree(3).free };
    const shown = endSeconds(h, true);
    for (const label of ['iPhone 15 upright', 'iPad mini upright', 'iPad mini sideways', 'web 390', 'web 1280']) {
      const f = framingOf(viewNamed(label), true);
      for (const atmosphere of [{ timeOfDay: 'night', weather: 'snow' }, { timeOfDay: 'sunset', weather: 'fireflies' }, { timeOfDay: 'day', weather: 'rain' }] as Atmosphere[]) {
        const tag = `${label} ${atmosphere.timeOfDay} ${atmosphere.weather}`, still = atmosphere.weather === 'fireflies';
        const cameras = new Set<string>(), held = new Map<string, number[][]>();
        const draw = (end?: ReturnType<typeof endSceneAt>['scene']) => {
          world.update({ state: s, framing: f, reducedMotion: true, dt: 1 / 30, atmosphere, end });
          expect(world.weather.count, tag).toBe(still ? WEATHER_PIECES : 0);
          // Fireflies hang still in each frame the end shows; at the cut, wholly faded, they come round into the new view.
          const camera = world.camera.position.toArray().map(v => v.toFixed(6)).join();
          cameras.add(camera);
          if (still) { const now = matrices(world.weather); if (!held.has(camera)) held.set(camera, now); expect(now, tag).toEqual(held.get(camera)); }
        };
        for (let i = 0; i < 10; i++) draw();
        for (let t = 0; t <= shown + 1; t += 1 / 30) {
          const end = endSceneAt(h, t, true).scene;
          expect(end.walk, tag).toBe(0);
          draw(end);
        }
        // The round and the end show two frames, the start and the whole tower, with a fade between: never a glide or a pan.
        expect(cameras.size, tag).toBeLessThanOrEqual(2);
      }
    }
    world.dispose();
    // Planted fault: the end under Reduce Motion taking the gliding path (endView without `reduceMotion`) fails the camera count.
  });
});

describe('the drawing budget and GPU memory, with weather on', () => {
  it('stays within 120 draw calls and 120,000 triangles with a 600-fruit tower under every sky and weather, on every view, and nothing warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new StandWorld(heaviestLook()), peak = { drawCalls: 0, triangles: 0, at: '' };
    for (const v of ORDER_VIEWS) for (const atmosphere of ATMOSPHERES) {
      const f = framingOf(v, true), base = roundAt(0.1, towerOf(600), false, { ribbons: Array.from({ length: 200 }, (_, i) => (i + 1) * 3) });
      const cam = cameraBottom(base.camera, base.height, base.tick, base.tune.easeTicks);
      const fruit = Array.from({ length: MOST_FALLING }, (_, i) => falling(i, FRUIT_KINDS[i % 6], -0.12 + i * 0.03, cam + 0.2 + i * 0.1, base.tick));
      const sand = Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: FRUIT_KINDS[i % 6], x: -0.12 + i * 0.02 }));
      world.update({ state: { ...base, fruit, sand }, framing: f, reducedMotion: false, dt: 1 / 60, atmosphere });
      const st = world.measureFrameStats();
      if (st.drawCalls > peak.drawCalls || st.triangles > peak.triangles) Object.assign(peak, st, { at: `${v.label} ${atmosphere.timeOfDay} ${atmosphere.weather}` });
      expect(st.drawCalls, v.label).toBeLessThanOrEqual(ISSUE.draws);
      expect(st.triangles, v.label).toBeLessThanOrEqual(ISSUE.triangles);
    }
    // The weather is one draw, however many pieces.
    const f = framingOf(viewNamed('iPhone 15 upright'));
    world.update({ state: busy(30), framing: f, reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay: 'day', weather: 'clear' } });
    const clear = world.measureFrameStats().drawCalls;
    world.update({ state: busy(30), framing: f, reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay: 'day', weather: 'snow' } });
    expect(world.measureFrameStats().drawCalls).toBe(clear + 1);
    console.log('peak with weather and a 600-fruit tower', peak);
    world.dispose();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees every geometry, instance buffer and material, each exactly once, through every sky and weather, and never holds a freed one', () => {
    type Disposable = { addEventListener(t: 'dispose', l: () => void): void; type?: string };
    const freed = new Map<object, number>(), all = new Set<Disposable>();
    const watch = (world: StandWorld) => {
      const add = (r: Disposable) => { if (all.has(r)) return; all.add(r); r.addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1)); };
      world.scene.traverse(o => { const m = o as Mesh; if (!m.isMesh) return; add(m.geometry); add(m.material as Material); if ((o as InstancedMesh).isInstancedMesh) add(o as InstancedMesh); });
      for (const g of world.ownedResources().geometries) add(g as BufferGeometry);
      for (const mat of world.ownedResources().materials) add(mat);
    };
    const stillHeld = (world: StandWorld) => [...world.ownedResources().geometries, ...world.ownedResources().materials].filter(r => freed.has(r)).map(r => r.type);
    const world = new StandWorld(heaviestLook());
    watch(world);
    const order = [...ATMOSPHERES, { timeOfDay: 'night', weather: 'clear' }, { timeOfDay: 'day', weather: 'rain' }] as Atmosphere[];
    for (const [i, atmosphere] of order.entries()) {
      world.update({ state: busy([0, 30, 130, 300][i % 4]), framing: framingOf(ORDER_VIEWS[i % ORDER_VIEWS.length]), reducedMotion: i % 3 === 0, dt: 1 / 60, atmosphere });
      expect(stillHeld(world), `after ${atmosphere.timeOfDay} ${atmosphere.weather}`).toEqual([]);
      watch(world);
    }
    world.dispose();
    expect([...all].filter(r => freed.get(r) !== 1).map(r => `${r.type} x${freed.get(r) ?? 0}`)).toEqual([]);
    // Every weather's piece was made and freed: at least one geometry a change of weather.
    expect(all.size).toBeGreaterThan(50);
    // Planted fault: skipping the old piece's dispose on a change of weather leaves it never freed.
  });
});

