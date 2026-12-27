/**
 * splash p1.19 (issue #487): the colour bars re-measured with Fruit Splash switched on (in this test only), on every
 * visible face, under every Home sky and weather, through the lagoon's real camera, on every view-seam device. The
 * measuring is the one #559 (tests/splash-lagoon-sky) and #562 (tests/splash-baskets) use, copied here unchanged so the
 * gate's figures can't move with a change there:
 * - every fruit's and the puffer fish's ink outline at least 3:1 against every face of the lagoon behind the band (sky,
 *   far islands and reef, water, Flip in each pose, weather), a face counting once 1 pt of it shows inside the band;
 * - every weather colour at least 15 CIEDE2000 from every fruit's and the puffer fish's colour as the same sky lights both;
 * - for each basket design, the outline at least 3:1 against every part of the basket the camera sees (every triangle
 *   facing the camera at least 1 pt thick on screen, no angle filter), and every such part at least 15 CIEDE2000 from
 *   every fruit skin and the puffer fish, as the same sky lights both.
 * The bars are the issue's; the figures #559 and #562 reported are written out as bands, and a figure outside its band
 * fails and names the sky, weather, view and face that moved.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, Vector3, type BufferGeometry, type Mesh, type MeshBasicMaterial, type MeshLambertMaterial } from 'three';
import type { ArcadeId } from '../src/arcade/types';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { FLIP_Z, REST_Y, type Dolphin } from '../src/arcade/games/fruit-splash/play/dolphin';
import type { SplashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { lagoonToScreen, type SplashView } from '../src/arcade/games/fruit-splash/play/view';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { basketGeometry, PUFFER_COLOURS, SKINS } from '../src/arcade/games/fruit-splash/three/pieces';
import { LAGOON_SKIES, WEATHER_LOOKS, weatherPieces, type SkyId } from '../src/arcade/games/fruit-splash/three/sky';
import { BASKET_DESIGN_IDS, BASKET_DESIGNS, type BasketDesign } from '../src/arcade/games/fruit-splash/three/basketLook';
import { BAND_HALF, REACH_TOP } from '../src/arcade/games/fruit-splash/splash/tuning';
import { apart, contrast, lightOn, lit, luminance, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn, toScreen } from './helpers/splash-3d';

// Fruit Splash switched on, as the build now ships it (splash p1.19's switch-on).
vi.mock('../src/arcade/types', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/types')>();
  // Every other game as this build ships it (Tall Order on since its switch-on).
  const off = actual.arcadeOffIds.filter(id => id !== 'fruit-splash') as string[];
  const playableArcade = (id: unknown) => actual.arcadeIds.includes(id as ArcadeId) && !off.includes(id as string);
  return { ...actual, arcadeOffIds: off, playableArcade, playableArcadeIds: actual.arcadeIds.filter(playableArcade), keptArcadeId: (id: unknown) => actual.keptArcadeId(id) && !playableArcade(id) };
});
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle', Ellipse: 'ellipse', Rect: 'rect' }));

/** The issue's bars. */
const ISSUE = { outline: 3, apart: 15 } as const;
/** A backdrop face counts once it shows at least this much of itself inside the band on screen, in points. */
const VISIBLE_PT = 1;
const ATMOSPHERES: Atmosphere[] = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather })));
const WEATHERS = ['rain', 'snow', 'leaves', 'fireflies'] as const;
const hexOf = (m: MeshBasicMaterial) => `#${m.color.getHexString().toUpperCase()}`;
const hex = (c: Color) => `#${c.getHexString().toUpperCase()}`;
/** Outline figures to two places and CIEDE2000 to one, as #559 and #562 reported them. */
const two = (v: number) => Math.round(v * 100) / 100, one = (v: number) => Math.round(v * 10) / 10;

/**
 * #559's least outline contrast behind the band, by sky. Sunset's moved from 3.26 to 3.49 with splash p1.20's lighter
 * sunset tint on Flip (#622, `#FFF0E6` → `#FFFAF5`): his eye and smile (`#5A7E99`) were the weakest face at sunset, and
 * under the lighter tint stand further from the dark ink. Day's moved from 3.48 to 3.46 and sunset's from 3.49 to 3.34
 * with Flip's slate outline (World 2's look review, `FLIP_COLOURS.outline` `#4F7C98`), now his weakest face under both
 * skies, and still over 3:1.
 */
const BACKDROP = { day: 3.46, sunset: 3.34, night: 3.35 } as const;
/**
 * The nearest weather colours to a fruit or the puffer fish, in CIEDE2000. #559 reported day leaves 15.2, day rain 15.2
 * and night fireflies 16.3; day rain measures 32.4 on program/4.0 before this ticket, with the switch off
 * (tests/splash-lagoon-sky), and the same with it on, so the 32.4 is written here and the move is #559's report, not the
 * switch. splash p2.01 redraws the puffer fish (a deep blue back, pale blue spikes, teal fins and a cream face): day rain
 * and night fireflies were nearest the old grey-blue puffer fish, and move out to 35.1 and 18.1; its smoother face with
 * no spike on it (World 2's look review) took day rain to 35.0, and the same face in fewer triangles (48 by 4) brings it
 * back to 35.1, still nearest the puffer fish. Day leaves, nearest a fruit, stays at 15.2.
 */
const WEATHER_NEAREST = { 'day leaves': 15.2, 'day rain': 35.1, 'night fireflies': 18.1 } as const;
/**
 * #562's figures across the four basket designs, by sky and facing: outline contrast band (x:1) and least CIEDE2000
 * from a fruit or the puffer fish. The side faces are #562's "weakest" column. Night top's moved from 18.9 to 18.8
 * with splash p1.20's follow-up (#622): the star apple's larger pale calyx, which marks it in grey, lightens its colour
 * as seen a little toward the starlight basket's lilac top; still far over the bar of 15. Night front's moved from
 * 19.4 to 19.3 with the second review (#622): the calyx raised on the skin and the shine set on the body's grid move
 * the star apple's colour as seen the same small way.
 */
const BASKET_BANDS: Record<string, { outline: readonly [number, number]; apart: number }> = {
  'day front': { outline: [4.38, 4.83], apart: 17.4 },
  'day top': { outline: [9.44, 11.2], apart: 24.4 },
  'sunset front': { outline: [4.03, 4.29], apart: 17.7 },
  'sunset top': { outline: [7.38, 8.18], apart: 22.7 },
  'sunset side': { outline: [3.73, 3.92], apart: 15.9 },
  'night front': { outline: [10.53, 10.84], apart: 19.3 },
  'night top': { outline: [9.52, 9.84], apart: 18.8 },
};

/** Flip in each pose he takes: resting, through a toss's leap, a big splash's cheer, and the round's end. */
const POSES: Dolphin[] = [
  { x: 0, y: REST_Y, z: FLIP_Z, pitch: 0, roll: 0, pose: 'rest' },
  ...[0.15, 0.35, 0.5, 0.65, 0.85].map(u => ({ x: -0.3 + 0.6 * u, y: REST_Y + 0.32 * Math.sin(Math.PI * u), z: FLIP_Z, pitch: 1.1 * (1 - 2 * u), roll: 2 * Math.PI * u, pose: 'flip' as const })),
  ...[0.3, 0.5, 0.7].map(u => ({ x: 0.2, y: REST_Y + 0.5 * Math.sin(Math.PI * u), z: FLIP_Z, pitch: 1.1 * (1 - 2 * u), roll: 4 * Math.PI * u, pose: 'cheer' as const })),
  { x: 0, y: 0.12, z: FLIP_Z, pitch: 1.2, roll: 0, pose: 'end' },
];

type Seen = { name: string; colours: Rgb[] };
/** The band's rect on screen: wherever a whole fruit's or puffer fish's outline can be drawn. */
const bandRect = (v: SplashView) => {
  const a = lagoonToScreen(v, -BAND_HALF, REACH_TOP), b = lagoonToScreen(v, BAND_HALF, 0);
  return { x0: a.x, x1: b.x, y0: a.y, y1: b.y };
};
/** A screen triangle clipped to a rect (Sutherland–Hodgman): what of it shows inside. */
function clipped(tri: { x: number; y: number }[], r: { x0: number; x1: number; y0: number; y1: number }) {
  let poly = tri;
  const edges: [(p: { x: number; y: number }) => number][] = [[p => p.x - r.x0], [p => r.x1 - p.x], [p => p.y - r.y0], [p => r.y1 - p.y]];
  for (const [inside] of edges) {
    const out: { x: number; y: number }[] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], a = inside(p), b = inside(q);
      if (a >= 0) out.push(p);
      if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
    });
    poly = out;
    if (!poly.length) break;
  }
  return poly;
}

/**
 * Every backdrop triangle the camera shows inside the band: the sky, the islands and reef, the water, Flip and the
 * weather, each with its vertices' drawn colours. Faces turned away are culled, as three draws front faces only; Flip's
 * faces wholly under the water's surface are clipped away, as his material's plane does.
 */
function backdrop(world: LagoonWorld, v: SplashView): Seen[] {
  world.scene.updateMatrixWorld(true);
  const view = new Matrix4().multiplyMatrices(world.camera.projectionMatrix, world.camera.matrixWorldInverse), eye = world.camera.getWorldPosition(new Vector3());
  const rect = bandRect(v), out: Seen[] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), q = new Vector3(), ab = new Vector3(), ac = new Vector3();
  const walk = (geo: BufferGeometry, at: Matrix4, name: string, colourOf: (i: number) => Rgb, sea = false) => {
    const p = geo.getAttribute('position'), index = geo.getIndex(), tris = (index ? index.count : p.count) / 3;
    for (let t = 0; t < tris; t++) {
      const ids = [0, 1, 2].map(k => (index ? index.getX(t * 3 + k) : t * 3 + k));
      const [A, B, C] = [a, b, c].map((w, k) => w.fromBufferAttribute(p, ids[k]).applyMatrix4(at));
      if (sea && Math.max(A.y, B.y, C.y) < 0) continue;
      n.crossVectors(ab.subVectors(B, A), ac.subVectors(C, A));
      if (n.lengthSq() === 0 || n.dot(q.subVectors(eye, A)) <= 0) continue;
      const screen = [A, B, C].map(w => { const s = w.clone().applyMatrix4(view); return { x: ((s.x + 1) / 2) * v.width, y: ((1 - s.y) / 2) * v.height, z: s.z }; });
      if (screen.some(s => s.z < -1 || s.z > 1)) continue;
      const shown = clipped(screen, rect);
      if (shown.length < 3) continue;
      const xs = shown.map(s => s.x), ys = shown.map(s => s.y);
      if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < VISIBLE_PT) continue;
      out.push({ name, colours: ids.map(colourOf) });
    }
  };
  const vertexColours = (m: Mesh, tint: Rgb = [1, 1, 1]) => (i: number) => { const col = m.geometry.getAttribute('color'); return [0, 1, 2].map(k => col.getComponent(i, k) * tint[k]) as unknown as Rgb; };
  for (const [mesh, name] of [[world.sky, 'sky'], [world.horizon, 'islands and reef'], [world.water, 'water']] as const) walk(mesh.geometry, mesh.matrixWorld, name, vertexColours(mesh));
  walk(world.flip.geometry, world.flip.matrixWorld, 'Flip', vertexColours(world.flip, rgb(hexOf(world.flip.material))), true);
  const piece = new Matrix4(), placed = new Matrix4(), weatherColour = rgb(hexOf(world.weatherMat));
  for (let k = 0; k < world.weather.count; k++) {
    world.weather.getMatrixAt(k, piece);
    walk(world.weather.geometry, placed.multiplyMatrices(world.weather.matrixWorld, piece), 'weather', () => weatherColour);
  }
  return out;
}

/** A lagoon frame on a view under one sky and weather, with Flip in one pose. */
function skyFrame(v: SplashView, atmosphere: Atmosphere, flip: Dolphin, clock: number): SplashFrame {
  const base = frameOn(v);
  return { ...base, flip, sky: atmosphere.timeOfDay, weather: atmosphere.weather, weatherPieces: weatherPieces(atmosphere.weather, clock, v.camera, false) };
}

/** Each fruit's and the puffer fish's two looks the p1.15 colour checks compare: lit straight on, and as the camera sees it. */
function looksOf(world: LagoonWorld): { name: string; colour: Rgb }[] {
  const toward = new Vector3(0, 0, 1), out: { name: string; colour: Rgb }[] = [];
  // The world's own looks, built once with it and shared (never rebuilt here, and freed only with the world).
  const own = world.looks();
  const shapes: [string, BufferGeometry, string][] = [...own.fruit.map((g, k) => [`fruit ${k}`, g, SKINS[k]] as [string, BufferGeometry, string]), ['puffer fish', own.puffer, PUFFER_COLOURS.back]];
  for (const [name, made, skin] of shapes) {
    const g = made.index ? made.toNonIndexed() : made, p = g.getAttribute('position'), col = g.getAttribute('color');
    const A = new Vector3(), B = new Vector3(), C = new Vector3(), n = new Vector3();
    let total = 0;
    const sum = [0, 0, 0];
    for (let t = 0; t < p.count; t += 3) {
      A.fromBufferAttribute(p, t); B.fromBufferAttribute(p, t + 1); C.fromBufferAttribute(p, t + 2);
      n.crossVectors(B.clone().sub(A), C.clone().sub(A));
      const area = n.length() / 2;
      if (!area) continue;
      n.normalize();
      const shown = area * n.dot(toward);
      if (shown <= 0) continue;
      const surface = [0, 1, 2].map(k => (col.getComponent(t, k) + col.getComponent(t + 1, k) + col.getComponent(t + 2, k)) / 3) as unknown as Rgb;
      const c = lit(surface, lightOn(world.scene, [n.x, n.y, n.z]));
      for (let k = 0; k < 3; k++) sum[k] += c[k] * shown;
      total += shown;
    }
    out.push({ name: `${name} straight on`, colour: lit(skin, lightOn(world.scene, [0, 0, 1])) }, { name: `${name} as seen`, colour: sum.map(x => x / total) as unknown as Rgb });
    if (g !== made) g.dispose();
  }
  return out;
}

/** Which way a basket face looks: up (the rim's top, the inside, the handle's top), toward the camera, or a side. */
const facing = (n: Vector3) => (n.y > 0.7 ? 'top' : n.z > 0.7 ? 'front' : 'side');
/** The least on-screen thickness of a part that counts, in points. */
const SHOWN_PT = 1;
/**
 * Every part of the drawn basket the camera sees, through the world's real camera: each triangle turned toward the
 * camera whose thickness on screen (twice its projected area over its longest edge) is at least a point, however
 * steeply it is turned, lit with its own normal under the scene's lights, tinted by the basket's own material for the sky,
 * with the material's fill glow added after the light, as three's Lambert material does.
 */
function basketLooks(world: LagoonWorld, v: SplashView): { colour: Rgb; facing: string; at: string }[] {
  world.scene.updateMatrixWorld(true);
  world.camera.updateMatrixWorld(true);
  const [mesh] = world.basket.children as Mesh[], made = mesh.geometry, g = made.index ? made.toNonIndexed() : made;
  const mat = mesh.material as MeshLambertMaterial, eye = world.camera.getWorldPosition(new Vector3()), tint = rgb(hex(mat.color)), glow = rgb(hex(mat.emissive));
  const p = g.getAttribute('position'), c = g.getAttribute('color'), out: { colour: Rgb; facing: string; at: string }[] = [];
  const a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3();
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t).applyMatrix4(mesh.matrixWorld); b.fromBufferAttribute(p, t + 1).applyMatrix4(mesh.matrixWorld); d.fromBufferAttribute(p, t + 2).applyMatrix4(mesh.matrixWorld);
    n.crossVectors(b.clone().sub(a), d.clone().sub(a));
    if (n.length() === 0) continue;
    n.normalize();
    // Three draws front faces only.
    if (n.dot(eye.clone().sub(a)) <= 0) continue;
    const [A, B, D] = [a, b, d].map(w => toScreen(world, v, w));
    const edges = [[A, B], [B, D], [D, A]].map(([u, w]) => Math.hypot(u.x - w.x, u.y - w.y));
    const area = Math.abs((B.x - A.x) * (D.y - A.y) - (D.x - A.x) * (B.y - A.y)) / 2, pt = (2 * area) / Math.max(...edges);
    if (pt < SHOWN_PT) continue;
    const surface: Rgb = [0, 1, 2].map(k => tint[k] * (c.getComponent(t, k) + c.getComponent(t + 1, k) + c.getComponent(t + 2, k)) / 3) as unknown as Rgb;
    // Three's Lambert adds the material's emissive after the light.
    const shown = lit(surface, lightOn(world.scene, [n.x, n.y, n.z])).map((x, k) => Math.min(1, x + glow[k])) as unknown as Rgb;
    out.push({ colour: shown, facing: facing(n), at: `${hex(new Color(c.getComponent(t, 0), c.getComponent(t, 1), c.getComponent(t, 2)))} ${facing(n)} (${pt.toFixed(1)} pt)` });
  }
  if (g !== made) g.dispose();
  return out;
}

type Worst = { outline: number; outlineAt: string; apart: number; apartAt: string };
const none = (): Worst => ({ outline: Infinity, outlineAt: '', apart: Infinity, apartAt: '' });
/** One design's worst figures across every sky and weather and every view, overall and by sky and facing. */
function basketFigures(design: BasketDesign) {
  const world = new LagoonWorld(defaultLook), worst = none(), by: Record<string, Worst> = {}, seen = new Set<string>();
  const [litMesh] = world.basket.children as Mesh[], old = litMesh.geometry;
  litMesh.geometry = basketGeometry(design);
  for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) for (const d of devices) {
    const v = viewOf(d);
    world.update({ ...frameOn(v), sky: timeOfDay, weather });
    const ink = rgb(hexOf(world.wholeInk as MeshBasicMaterial)), fruit = looksOf(world);
    for (const part of basketLooks(world, v)) {
      seen.add(part.facing);
      const where = `${timeOfDay} ${weather}, ${d.label}, ${part.at}`, key = `${timeOfDay} ${part.facing}`, w = (by[key] ??= none());
      const c = contrast(ink, part.colour);
      for (const into of [worst, w]) if (c < into.outline) Object.assign(into, { outline: c, outlineAt: where });
      for (const fr of fruit) {
        const dE = apart(part.colour, fr.colour);
        for (const into of [worst, w]) if (dE < into.apart) Object.assign(into, { apart: dE, apartAt: `${where} against ${fr.name}` });
      }
    }
  }
  litMesh.geometry.dispose();
  litMesh.geometry = old;
  world.dispose();
  return { ...worst, by, seen };
}

describe('the colour bars with Fruit Splash switched on, on every visible face, under every Home sky and weather', () => {
  it('every fruit\'s and the puffer fish\'s outline at least 3:1 against every face of the lagoon behind the band, on every view-seam device, each sky\'s least as #559 reported it', () => {
    const world = new LagoonWorld(defaultLook), bySky: Record<string, { least: number; at: string }> = {}, below: string[] = [];
    let faces = 0;
    for (const atmosphere of ATMOSPHERES) {
      const where = `${atmosphere.timeOfDay} ${atmosphere.weather}`, ink = rgb(LAGOON_SKIES[atmosphere.timeOfDay].ink);
      for (const d of devices) {
        const v = viewOf(d);
        for (const [i, flip] of POSES.entries()) {
          world.update(skyFrame(v, atmosphere, flip, i * 0.7));
          expect(hexOf(world.wholeInk), where).toBe(LAGOON_SKIES[atmosphere.timeOfDay].ink);
          for (const face of backdrop(world, v)) {
            faces++;
            const side = face.colours.map(c => Math.sign(luminance(c) - luminance(ink)));
            const c = Math.min(...face.colours.map(col => contrast(ink, col)));
            const worst = side.every(s => s === side[0]) ? c : 1;
            const sky = (bySky[atmosphere.timeOfDay] ??= { least: Infinity, at: '' });
            if (worst < sky.least) Object.assign(sky, { least: worst, at: `${atmosphere.weather}: ${face.name}, ${d.label}, Flip ${flip.pose}` });
            if (worst < ISSUE.outline) below.push(`${where}: ${face.name}, ${d.label}, Flip ${flip.pose}: ${worst.toFixed(2)}`);
          }
        }
      }
    }
    world.dispose();
    console.log('with the game on, least outline contrast behind the band by sky:', Object.fromEntries(Object.entries(bySky).map(([k, s]) => [k, `${s.least.toFixed(2)} (${s.at})`])), 'faces checked:', faces);
    expect(faces).toBeGreaterThan(100_000);
    expect(below.slice(0, 12), `${below.length} faces under 3:1`).toEqual([]);
    for (const [sky, least] of Object.entries(BACKDROP)) expect(two(bySky[sky].least), `${sky}: ${bySky[sky].at}`).toBe(least);
  }, 240_000);

  it('every weather colour at least 15 CIEDE2000 from every fruit\'s and the puffer fish\'s, the nearest three as #559 reported them', () => {
    const world = new LagoonWorld(defaultLook), report: Record<string, number> = {};
    for (const timeOfDay of timesOfDay) {
      world.update(skyFrame(viewOf(devices[2]), { timeOfDay, weather: 'clear' }, POSES[0], 0));
      const looks = looksOf(world);
      for (const weather of WEATHERS) report[`${timeOfDay} ${weather}`] = Math.min(...looks.map(l => apart(rgb(WEATHER_LOOKS[weather].colour[timeOfDay as SkyId]), l.colour)));
    }
    world.dispose();
    console.log('with the game on, weather colour, least CIEDE2000 from a fruit or the puffer fish:', Object.fromEntries(Object.entries(report).map(([k, v]) => [k, one(v)])));
    for (const [where, d] of Object.entries(report)) expect(d, where).toBeGreaterThanOrEqual(ISSUE.apart);
    for (const [where, d] of Object.entries(WEATHER_NEAREST)) expect(one(report[where]), where).toBe(d);
    // Day leaves are the nearest of all.
    expect(Math.min(...Object.values(report))).toBe(report['day leaves']);
  });

  it.each(BASKET_DESIGN_IDS)('basket %s: the outline at least 3:1 against every part the camera sees and every part at least 15 CIEDE2000 from every fruit skin and the puffer fish, every figure in #562\'s bands', id => {
    const f = basketFigures(BASKET_DESIGNS[id]);
    expect([...f.seen].sort()).toEqual(['front', 'side', 'top']);
    console.log(`basket ${id} with the game on: ` + Object.entries(f.by).map(([k, w]) => `${k} ${two(w.outline)}:1 / ${one(w.apart)}`).join('; '));
    expect(f.outline, f.outlineAt).toBeGreaterThanOrEqual(ISSUE.outline);
    expect(f.apart, f.apartAt).toBeGreaterThanOrEqual(ISSUE.apart);
    for (const [key, band] of Object.entries(BASKET_BANDS)) {
      const w = f.by[key];
      expect(w, `${id} has no ${key} face`).toBeDefined();
      expect(two(w.outline), `${id} ${key} outline: ${w.outlineAt}`).toBeGreaterThanOrEqual(band.outline[0]);
      expect(two(w.outline), `${id} ${key} outline: ${w.outlineAt}`).toBeLessThanOrEqual(band.outline[1]);
      expect(one(w.apart), `${id} ${key} CIEDE2000: ${w.apartAt}`).toBeGreaterThanOrEqual(band.apart);
    }
  }, 60_000);
});

describe('the switch as this build ships it', () => {
  it('is untouched by this file\'s mock: the real module matches types.ts\'s source', async () => {
    const real = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
    const listed = JSON.parse(/export const arcadeOffIds = (\[[^\]]*\])/.exec(readFileSync('src/arcade/types.ts', 'utf8'))![1]) as string[];
    expect([...real.arcadeOffIds]).toEqual(listed);
    expect(real.playableArcade('fruit-splash')).toBe(!listed.includes('fruit-splash'));
    // And this file did switch it on.
    const { playableArcade } = await import('../src/arcade/types');
    expect(playableArcade('fruit-splash')).toBe(true);
  });
});
