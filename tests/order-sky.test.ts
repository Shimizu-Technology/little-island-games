/**
 * order p1.11 (issue #507): Home's skies and weather on Tall Order's 3D beach, the six fruit told apart, the catch feel
 * in 3D, and Reduce Motion in the scene (spec-tall-order L92, L116, L135, L144, L186, L229). The issue's numbers are
 * written out: every fruit's outline keeps at least 3:1 against the backdrop under every sky and weather, a frame with
 * weather costs at most 120 draw calls and 120,000 triangles, and everything is freed exactly once.
 *
 * A picture test here reads the scene the beach would draw, through its own camera: whatever is nearest at each point
 * of a grid over the play envelope (the sky, a cloud, a weather piece, or the sand, sea, palms and stand), each lit
 * surface lit with its own triangle's normal; and the fruit lit straight on and as the camera sees their faces.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Color, Matrix4, SRGBColorSpace, Vector3, type BufferAttribute, type BufferGeometry, type InstancedMesh, type InterleavedBufferAttribute, type Material, type Mesh, type MeshBasicMaterial } from 'three';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { cameraBottom, cameraEase, catchLine, followBottom, followCamera, createCamera } from '../src/arcade/games/tall-order/order/camera';
import { MOST_FALLING, SAND_KEPT, type OrderFruit, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { createFree } from '../src/arcade/games/tall-order/order/free';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { bendStep, catchPiece, createBend } from '../src/arcade/games/tall-order/order/tower';
import { FRUIT_SIZE, STEP_HEIGHT } from '../src/arcade/games/tall-order/order/tuning';
import { endSceneAt, endSeconds, endStart, endView, endZoom, DIP_OUT_SECONDS, FAR_ZOOM, SHORT_BELOW } from '../src/arcade/games/tall-order/three/endView';
import { bounceHop } from '../src/arcade/games/tall-order/three/feel';
import { FRUIT_COLOURS, FRUIT_DEPTH, fruitGeometry, weatherGeometry } from '../src/arcade/games/tall-order/three/pieces';
import { SKY_LOOKS, WEATHER_FAR, WEATHER_LOOKS, WEATHER_NEAR, WEATHER_PIECES } from '../src/arcade/games/tall-order/three/sky';
import { skyAt, StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { FACE_PLANE } from '../src/arcade/games/tall-order/three/view';
import type { OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { apart, contrast, lightOn, lit, rgb, SIGHT_NAMES, type Rgb } from './helpers/crossing-colour';
import { framingOf, ORDER_VIEWS, roundAt, towerOf, viewNamed } from './helpers/order-3d';
import { heaviestLook } from './helpers/order-heaviest';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The issue's numbers. */
const ISSUE = { outline: 3, draws: 120, triangles: 120_000 } as const;
const R = FRUIT_SIZE / 2;
const ATMOSPHERES: Atmosphere[] = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather })));
const WEATHERS = ['rain', 'snow', 'leaves', 'fireflies'] as const;
/** The views the outline is checked on: the phone (and with a side inset), the iPad both ways, and the narrowest and widest web. */
const CONTRAST_VIEWS = ['iPhone 15 upright', 'iPhone 15 upright, 44 pt left inset', 'iPad mini upright', 'iPad mini sideways', '320 × 800 web view', 'web 1280'];
/**
 * How far, in CIEDE2000, a weather piece's colour stays from every fruit's as the same sky lights both. 15 is well past
 * the 10 the fruit keep from one another (and the "clearly different" of about 10 that colour work uses), so a falling
 * piece never reads as one more fruit.
 */
const WEATHER_APART = 15;
/** The worst case for the draw: a 600-fruit tower whose kinds change every fruit, as order-3d-scene's budget test uses. */
const alternating = (n: number): FruitKind[] => Array.from({ length: n }, (_, i) => FRUIT_KINDS[i % FRUIT_KINDS.length]);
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
 * Everything behind the play envelope as the camera draws it, on a grid over the envelope (its width, from the field's
 * top to the tray's line). Each backdrop triangle (the sand and sea, the stand, the palms' crowns and trunks, every
 * cloud, every weather piece) is projected through the scene's own camera, and each grid point keeps the nearest one
 * facing the camera, as the depth test and back-face culling do; the sky where none covers it. A lit surface is lit with
 * that triangle's own normal (the scene's lights, as three's Lambert adds them up), so the shaded side of a frond counts
 * as shaded. The scenery's own ink lines are left out: they are the same ink as the fruit's.
 */
const GRID = { across: 18, down: 30 } as const;
const meanOf = (c: BufferAttribute | InterleavedBufferAttribute, ids: readonly number[]): Rgb => [0, 1, 2].map(k => ids.reduce((sum, i) => sum + c.getComponent(i, k), 0) / ids.length) as unknown as Rgb;
function backdrop(world: StandWorld, f: OrderFraming): { name: string; colour: Rgb }[] {
  world.scene.updateMatrixWorld(true);
  world.camera.updateMatrixWorld(true);
  const view = new Matrix4().multiplyMatrices(world.camera.projectionMatrix, world.camera.matrixWorldInverse), eye = world.camera.getWorldPosition(new Vector3());
  const e = f.envelope, cells = GRID.across * GRID.down, depth = new Float64Array(cells).fill(Infinity), shown: ({ name: string; colour: Rgb } | null)[] = new Array(cells).fill(null);
  const tint = rgb(hex(world.sceneryLit.color)), cloudTint = colourOf(world.cloudGlow), weatherColour = colourOf(world.weatherMat);
  const w = new Vector3(), q = new Vector3(), ab = new Vector3(), ac = new Vector3(), n = new Vector3();
  const draw = (o: Mesh, at: Matrix4, name: string, colour: (ids: readonly number[], normal: Rgb) => Rgb) => {
    const p = o.geometry.getAttribute('position'), index = o.geometry.getIndex(), count = p.count;
    const world3 = new Float64Array(count * 3), grid = new Float64Array(count * 3);
    for (let k = 0; k < count; k++) {
      w.fromBufferAttribute(p, k).applyMatrix4(at);
      world3.set([w.x, w.y, w.z], k * 3);
      q.copy(w).applyMatrix4(view);
      grid.set([(((q.x + 1) / 2) * f.width - e.x0) / (e.x1 - e.x0) * GRID.across, (((1 - q.y) / 2) * f.height - e.y0) / (e.y1 - e.y0) * GRID.down, q.z], k * 3);
    }
    const tris = (index ? index.count : count) / 3;
    for (let t = 0; t < tris; t++) {
      const ids = [0, 1, 2].map(k => (index ? index.getX(t * 3 + k) : t * 3 + k));
      const [a, b, c] = ids.map(i => [grid[i * 3], grid[i * 3 + 1], grid[i * 3 + 2]]);
      if (a[2] > 1 || b[2] > 1 || c[2] > 1 || a[2] < -1 || b[2] < -1 || c[2] < -1) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), i1 = Math.min(GRID.across - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
      const j0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), j1 = Math.min(GRID.down - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
      if (i0 > i1 || j0 > j1) continue;
      // Facing the camera (three draws front faces only).
      const [A, B, C] = ids.map(i => new Vector3(world3[i * 3], world3[i * 3 + 1], world3[i * 3 + 2]));
      n.crossVectors(ab.subVectors(B, A), ac.subVectors(C, A));
      if (n.lengthSq() === 0 || n.dot(q.subVectors(eye, A)) <= 0) continue;
      n.normalize();
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (area === 0) continue;
      let lookOf: { name: string; colour: Rgb } | null = null;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const x = i + 0.5, y = j + 0.5;
        const u = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area, v = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area, r = 1 - u - v;
        if (u < 0 || v < 0 || r < 0) continue;
        const z = u * a[2] + v * b[2] + r * c[2], cell = j * GRID.across + i;
        if (z >= depth[cell]) continue;
        depth[cell] = z;
        shown[cell] = lookOf ??= { name, colour: colour(ids, [n.x, n.y, n.z]) };
      }
    }
  };
  // The far scenery (order p1.27b) adds its haze, as three's Lambert adds emissive light, each channel stopping at full.
  const haze = rgb(hex(world.farLit.emissive));
  const litScenery = (o: Mesh) => (ids: readonly number[], normal: Rgb) => {
    const s = meanOf(o.geometry.getAttribute('color'), ids), c = lit([s[0] * tint[0], s[1] * tint[1], s[2] * tint[2]], lightOn(world.scene, normal));
    return o.material === world.farLit ? c.map((v, k) => Math.min(1, v + haze[k])) as unknown as Rgb : c;
  };
  world.scene.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh || (m.material !== world.sceneryLit && m.material !== world.farLit) || !m.visible) return;
    const name = m === world.sand ? 'sand' : m === world.shore ? 'shore' : m.parent === world.stand ? 'stand' : m === world.palms.children[0] ? 'palm crown' : m.parent === world.palms ? 'palm trunk' : 'scenery';
    draw(m, m.matrixWorld, name, litScenery(m));
  });
  const instance = new Matrix4(), placed = new Matrix4();
  for (let k = 0; k < world.clouds.count; k++) {
    world.clouds.getMatrixAt(k, instance);
    draw(world.clouds, placed.multiplyMatrices(world.clouds.matrixWorld, instance), 'cloud', ids => {
      const s = meanOf(world.clouds.geometry.getAttribute('color'), ids);
      return [s[0] * cloudTint[0], s[1] * cloudTint[1], s[2] * cloudTint[2]];
    });
  }
  for (let k = 0; k < world.weather.count; k++) {
    world.weather.getMatrixAt(k, instance);
    draw(world.weather, placed.multiplyMatrices(world.weather.matrixWorld, instance), 'weather', () => weatherColour);
  }
  const sky = rgb(hex(world.scene.background as Color));
  return shown.map(s => s ?? { name: 'sky', colour: sky });
}

/**
 * A fruit as the camera sees it under the scene's lights: each of its faces that looks toward the camera, lit with its
 * own normal, and the share of the fruit's outline it fills on screen.
 */
function fruitSeen(world: StandWorld, kind: FruitKind): { colour: Rgb; area: number }[] {
  const made = fruitGeometry(kind), g = made.index ? made.toNonIndexed() : made;
  const toward = world.camera.getWorldDirection(new Vector3()).negate(), p = g.getAttribute('position'), c = g.getAttribute('color');
  const a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3(), out: { colour: Rgb; area: number }[] = [];
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); d.fromBufferAttribute(p, t + 2);
    n.crossVectors(b.clone().sub(a), d.clone().sub(a));
    const area = n.length() / 2;
    if (area === 0) continue;
    n.normalize();
    const shown = area * n.dot(toward);
    if (shown <= 0) continue;
    const surface = meanOf(c, [t, t + 1, t + 2]);
    out.push({ colour: lit(surface, lightOn(world.scene, [n.x, n.y, n.z])), area: shown });
  }
  g.dispose(); made.dispose();
  return out;
}
/** The fruit's two looks the tests compare: its colour lit straight on, and its average over what the camera sees. */
function fruitLooks(world: StandWorld, kind: FruitKind): { name: string; colour: Rgb }[] {
  const seen = fruitSeen(world, kind), total = seen.reduce((s, x) => s + x.area, 0);
  const mean = [0, 1, 2].map(k => seen.reduce((s, x) => s + x.colour[k] * x.area, 0) / total) as unknown as Rgb;
  return [{ name: `${kind} straight on`, colour: lit(FRUIT_COLOURS[kind], lightOn(world.scene, TOWARD_CAMERA)) }, { name: `${kind} as seen`, colour: mean }];
}
const TOWARD_CAMERA: Rgb = [0, 0, 1];

describe('every Home sky and weather, drawn in 3D', () => {
  it('a picture per sky and weather: the sky\'s tints, its lights and ink, the weather shown, and every fruit\'s outline at least 3:1 against the backdrop', () => {
    const world = new StandWorld(defaultLook), report: Record<string, string> = {}, bySky: Record<string, string> = {}, below: string[] = [];
    const surfaces: Record<string, number> = {};
    for (const atmosphere of ATMOSPHERES) {
      const L = SKY_LOOKS[atmosphere.timeOfDay], where = `${atmosphere.timeOfDay} ${atmosphere.weather}`;
      let least = Infinity, at = '';
      for (const v of CONTRAST_VIEWS.map(viewNamed)) for (const n of [0, 6, 12, 30, 60, 200]) {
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
          const key = `${atmosphere.timeOfDay} ${b.name}`;
          surfaces[key] = Math.min(surfaces[key] ?? Infinity, c);
          if (c < ISSUE.outline) below.push(`${where}: ${b.name}, ${v.label}, ${n} fruit, ${c.toFixed(2)}`);
        }
      }
      report[where] = `${least.toFixed(2)} (${at})`;
      const sky = bySky[atmosphere.timeOfDay];
      if (!sky || least < Number(sky.split(' ')[0])) bySky[atmosphere.timeOfDay] = report[where].replace('(', `(${atmosphere.weather}, `);
    }
    // Each sky looks its own.
    expect(new Set(timesOfDay.map(t => SKY_LOOKS[t].beach)).size).toBe(timesOfDay.length);
    console.log('least outline contrast by sky and weather:', report);
    console.log('least outline contrast by sky:', bySky);
    console.log('least outline contrast by sky and surface:', Object.fromEntries(Object.entries(surfaces).map(([k, c]) => [k, c.toFixed(2)])));
    world.dispose();
    expect(below.slice(0, 12), `${below.length} samples under 3:1`).toEqual([]);
    // Planted faults: the night sky with the day's dark ink fails the outline at night; the two nearest palms where
    // they stood (x -0.42 and 0.46) fail it on their shaded fronds, 1.50 by day and 1.28 at sunset (iPad mini sideways,
    // 30 fruit); a dark sand (#6E6248) fails it on the sand, which every grid point below the horizon now meets.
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
        const own = colourOf(world.weatherMat), looks = FRUIT_KINDS.flatMap(k => fruitLooks(world, k));
        const nearest = looks.map(l => ({ name: l.name, by: apart(own, l.colour) })).sort((x, y) => x.by - y.by)[0];
        report[`${timeOfDay} ${weather}`] = `${nearest.by.toFixed(1)} (${nearest.name})`;
      }
      world.dispose();
    }
    console.log('weather colour, least CIEDE2000 from a fruit:', report);
    for (const [where, r] of Object.entries(report)) expect(Number(r.split(' ')[0]), `${where} against ${r}`).toBeGreaterThanOrEqual(WEATHER_APART);
    // Planted faults: snow flakes 0.06 H across fail the size checks; the night fireflies' old olive (#8A7A32) fails
    // the colour check at 2.4 from the banana lit straight on.
  });
});

/**
 * The starfruit's golden yellow sits between the banana's yellow and the mango's orange (order p1.23). Those two pairs
 * stay clearly apart in colour, at least GOLDEN_APART in CIEDE2000 (about 2 is a just-noticeable difference), though
 * nearer than the 10 every other pair keeps; the star's five points tell the starfruit from both by shape alone.
 */
const GOLDEN_NEIGHBOURS = ['mango/starfruit', 'banana/starfruit'];
const GOLDEN_APART = 6;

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
    const world = new StandWorld(defaultLook), report: Record<string, string> = {}, golden: Record<string, string> = {};
    for (const timeOfDay of timesOfDay) {
      world.update({ state: busy(0), framing: framingOf(viewNamed('iPhone 15 upright')), reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay, weather: 'clear' } });
      // Straight on against straight on, and as seen against as seen.
      const looks = FRUIT_KINDS.map(k => fruitLooks(world, k));
      for (const sight of SIGHT_NAMES) {
        let least = Infinity;
        for (const which of [0, 1]) for (let i = 0; i < looks.length; i++) for (let j = i + 1; j < looks.length; j++) {
          const by = apart(looks[i][which].colour, looks[j][which].colour, sight), pair = `${FRUIT_KINDS[i]}/${FRUIT_KINDS[j]}`;
          // The golden starfruit sits between the banana and the mango (order p1.23): those two pairs have their own floor.
          if (GOLDEN_NEIGHBOURS.includes(pair)) { if (sight === 'normal') golden[`${timeOfDay} ${pair}`] = Math.min(by, Number(golden[`${timeOfDay} ${pair}`] ?? Infinity)).toFixed(1); continue; }
          least = Math.min(least, by);
        }
        report[`${timeOfDay} ${sight}`] = least.toFixed(1);
      }
    }
    console.log('least CIEDE2000 between two fruit:', report);
    console.log('the golden starfruit and its neighbours (CIEDE2000):', golden);
    for (const timeOfDay of timesOfDay) expect(Number(report[`${timeOfDay} normal`]), timeOfDay).toBeGreaterThanOrEqual(10);
    for (const [where, by] of Object.entries(golden)) expect(Number(by), where).toBeGreaterThanOrEqual(GOLDEN_APART);
    world.dispose();
    // Planted fault: the lime and starfruit as they were (#3E8E41, #C9D94A) fail it by day at 8.6 (breadfruit/lime).
    // Planted fault: a starfruit in the banana's own yellow (#F2D33A) fails the golden pairs' floor at 0.0.
  });
});

/**
 * The starfruit is golden yellow, never brown (order p1.23): its colour as drawn under each sky, on the facet the
 * light finds most and on the one it finds least, stays in GOLDEN's hue band and over that sky's lightness floor; the
 * card's flat colour too. Hue and lightness are the screen's (sRGB HSL), as a colour picker reads a still. The fruit's
 * outline is its sky's ink, and keeps at least 3:1 against everything behind the play envelope.
 */
const GOLDEN = {
  /** Golden yellow: past orange (about 30°), short of lemon yellow (about 55°). */
  hue: [32, 52],
  /** The least lightness, in %, on the lit facet and on the shaded one: the night sky is dimmer for every fruit. */
  lit: { day: 45, sunset: 45, night: 37 },
  shade: { day: 32, sunset: 32, night: 25 },
  /** The least saturation, in %, on every facet and on the card: a grey-brown at a golden hue is not golden. */
  saturation: 80,
  card: 45,
} as const;
const hslOf = (c: Rgb) => {
  const o = { h: 0, s: 0, l: 0 };
  new Color(...(c.map(v => Math.min(1, Math.max(0, v))) as [number, number, number])).getHSL(o, SRGBColorSpace);
  return { h: o.h * 360, s: o.s * 100, l: o.l * 100 };
};
const shownHex = (c: Rgb) => `#${new Color(...(c.map(v => Math.min(1, Math.max(0, v))) as [number, number, number])).getHexString().toUpperCase()}`;

describe('the starfruit is golden yellow under every sky (order p1.23)', () => {
  it('its lit and shaded facets stay golden yellow over each sky\'s lightness floor, and its outline keeps 3:1', () => {
    const world = new StandWorld(defaultLook), report: Record<string, string> = {};
    for (const timeOfDay of timesOfDay) {
      world.update({ state: busy(0), framing: framingOf(viewNamed('iPhone 15 upright')), reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay, weather: 'clear' } });
      // The facets the camera sees, each lit with its own normal; slivers under 2% of the fruit's face left out.
      const seen = fruitSeen(world, 'starfruit'), total = seen.reduce((sum, f) => sum + f.area, 0);
      const facets = seen.filter(f => f.area >= 0.02 * total).map(f => ({ ...hslOf(f.colour), hex: shownHex(f.colour), colour: f.colour })).sort((a, b) => a.l - b.l);
      const shade = facets[0], lit = facets[facets.length - 1], ink = colourOf(world.fruitInk);
      // Every facet the camera sees, its ten front facets at least, is golden: in the hue band and saturated.
      expect(facets.length, `${timeOfDay} facets seen`).toBeGreaterThanOrEqual(10);
      for (const facet of facets) {
        expect(facet.s, `${timeOfDay} facet ${facet.hex} saturation`).toBeGreaterThanOrEqual(GOLDEN.saturation);
        expect(facet.h, `${timeOfDay} facet ${facet.hex} hue`).toBeGreaterThanOrEqual(GOLDEN.hue[0]);
        expect(facet.h, `${timeOfDay} facet ${facet.hex} hue`).toBeLessThanOrEqual(GOLDEN.hue[1]);
      }
      const hues = facets.map(f => f.h), sats = facets.map(f => f.s);
      // The outline against the backdrop, under every weather of this sky, on every checked view, low and high.
      let outline = Infinity;
      for (const weather of weatherKinds) for (const v of CONTRAST_VIEWS.map(viewNamed)) for (const n of [0, 30]) {
        const f = framingOf(v, true);
        world.update({ state: busy(n), framing: f, reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay, weather } });
        for (const b of backdrop(world, f)) outline = Math.min(outline, contrast(ink, b.colour));
      }
      report[timeOfDay] = `${facets.length} facets, hue ${Math.min(...hues).toFixed(1)}–${Math.max(...hues).toFixed(1)}°, saturation ${Math.min(...sats).toFixed(0)}–${Math.max(...sats).toFixed(0)}%; lit ${lit.hex} (hue ${lit.h.toFixed(0)}°, L ${lit.l.toFixed(0)}%), shade ${shade.hex} (hue ${shade.h.toFixed(0)}°, L ${shade.l.toFixed(0)}%), outline ${outline.toFixed(2)}:1 against the backdrop, ${contrast(ink, lit.colour).toFixed(2)}:1 and ${contrast(ink, shade.colour).toFixed(2)}:1 against the lit and shaded fill`;
      for (const [name, facet] of [['lit', lit], ['shade', shade]] as const) {
        expect(facet.h, `${timeOfDay} ${name} hue`).toBeGreaterThanOrEqual(GOLDEN.hue[0]);
        expect(facet.h, `${timeOfDay} ${name} hue`).toBeLessThanOrEqual(GOLDEN.hue[1]);
        expect(facet.l, `${timeOfDay} ${name} lightness`).toBeGreaterThanOrEqual(GOLDEN[name][timeOfDay]);
      }
      expect(outline, `${timeOfDay} outline`).toBeGreaterThanOrEqual(ISSUE.outline);
    }
    const card = hslOf(rgb(FRUIT_COLOURS.starfruit));
    console.log('the starfruit by sky:', report, `card ${FRUIT_COLOURS.starfruit} (hue ${card.h.toFixed(0)}°, L ${card.l.toFixed(0)}%)`);
    expect(card.h).toBeGreaterThanOrEqual(GOLDEN.hue[0]);
    expect(card.h).toBeLessThanOrEqual(GOLDEN.hue[1]);
    expect(card.l).toBeGreaterThanOrEqual(GOLDEN.card);
    expect(card.s).toBeGreaterThanOrEqual(GOLDEN.saturation);
    world.dispose();
    // Planted faults: the old base colour (#C29A0E) fails the lit floor by day (38%); the star without its lean toward
    // the sun (STAR_LEAN 0) fails the shaded floor by day (27%); a desaturated base at a golden hue (#C8A870)
    // fails the saturation floor on its first facet.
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
      // Every fruit at the same place, and the tower's pieces turned the same way (the bend's lean, order p1.18). Only
      // the falling fruit's gentle sway is left out under Reduce Motion: it turns them, never moves them.
      const towerTurns = () => FRUIT_KINDS.flatMap(k => matrices(world.fruit[k].lit)).map(e => e.slice(0, 2));
      const draw = (rm: boolean) => {
        world.update({ state: s, framing: f, reducedMotion: rm, dt: 1 / 60, atmosphere: { timeOfDay: 'night', weather: 'rain' } });
        return { fruit: FRUIT_KINDS.map(k => instances(world.fruit[k].lit).map(p => p.toArray())), tray: world.tray.position.toArray(), bottom: world.bottom, camera: world.camera.position.toArray() };
      };
      expect(draw(true), v.label).toEqual(draw(false));
      world.update({ state: { ...s, fruit: [] }, framing: f, reducedMotion: true, dt: 1 / 60 });
      const still = towerTurns();
      world.update({ state: { ...s, fruit: [] }, framing: f, reducedMotion: false, dt: 1 / 60 });
      expect(towerTurns(), v.label).toEqual(still);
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
      const start = endStart(h), samples = Math.round(2 * 240);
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
      expect(prev).toEqual({ bottomH: 0, zoom: endZoom(h), x: 0, dip: 0, far: endZoom(h) >= FAR_ZOOM && h >= SHORT_BELOW });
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
      const f = framingOf(v, true), base = roundAt(0.1, alternating(600), false, { ribbons: Array.from({ length: 200 }, (_, i) => (i + 1) * 3) });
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

