/**
 * splash p1.15 (issue #483): Home's skies and weather on Fruit Splash's 3D lagoon (spec-fruit-splash "View", "Controls
 * and access"). The issue's numbers are written out: every fruit's and the puffer fish's outline keeps at least 3:1
 * against the lagoon behind it under every sky and weather.
 *
 * The picture test reads what the lagoon draws behind the launch band through the world's own camera, on every
 * view-seam device: every triangle of the sky, the far islands and reef, the water, Flip (in each of his poses) and every
 * weather piece that faces the camera and shows at least 1 pt of itself inside the band's rect on screen (where a fruit's
 * or puffer fish's outline can ever be), however steeply it is turned and whether or not something nearer hides it. Each
 * is checked at every vertex, in the colour drawn there (these are all unlit, flat-coloured materials, so that colour is
 * exactly what reaches the screen, and between vertices it lies between theirs), against the whole objects' ink.
 *
 * Planted faults (each fails a test here): the night sky with the day's dark ink (outline 1.2 at night); the day's
 * deepest water back at #17698F (2.56 by day); Flip's eye at #22323D (1.1 by day); day rain in the yellow fruit's
 * colour as the day sky lights it (#B28629, under 15 from it); a weather piece 0.09 H across (size); weather drifting sideways with time (x check); fireflies falling like snow (the hover check);
 * WEATHER_NEAR at −0.1 (in front of the halves' plane); Reduce Motion keeping the rain.
 */
import { Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { DEPTH, splashFrame, type SplashFrame } from '../src/arcade/games/fruit-splash/play/frame';
import { FLIP_Z, REST_Y, type Dolphin } from '../src/arcade/games/fruit-splash/play/dolphin';
import { lagoonToScreen, type SplashView } from '../src/arcade/games/fruit-splash/play/view';
import { CAMERA_DISTANCE } from '../src/arcade/games/fruit-splash/three/camera';
import { FLIP_RING_SLOTS, LagoonWorld, PUFF_GROW } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { FLIP_COLOURS, INK, PUFFER_COLOURS, SKINS, weatherGeometry } from '../src/arcade/games/fruit-splash/three/pieces';
import { LAGOON_SKIES, WEATHER_FAR, WEATHER_LOOKS, WEATHER_NEAR, WEATHER_PIECES, weatherPieces, type SkyId } from '../src/arcade/games/fruit-splash/three/sky';
import { createSplash, splashReduce } from '../src/arcade/games/fruit-splash/splash/engine';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { BAND_HALF, PUFFER_SIZE, REACH_TOP, SIZE, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { apart, contrast, lightOn, lit, luminance, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn, LARGEST_R, worldPoints } from './helpers/splash-3d';
import { down, fixed, move, runTo, up, withFruit } from './fixtures/splash';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The issue's number. */
const OUTLINE = 3;
/** A backdrop face counts once it shows at least this much of itself inside the band on screen, in points. */
const VISIBLE_PT = 1;
/** How far, in CIEDE2000, a weather piece's colour stays from every fruit's and the puffer fish's, as the sky lights them. */
const WEATHER_APART = 15;
const ATMOSPHERES: Atmosphere[] = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather })));
const WEATHERS = ['rain', 'snow', 'leaves', 'fireflies'] as const;
const hex = (m: MeshBasicMaterial) => `#${m.color.getHexString().toUpperCase()}`;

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
  walk(world.flip.geometry, world.flip.matrixWorld, 'Flip', vertexColours(world.flip, rgb(hex(world.flip.material))), true);
  const piece = new Matrix4(), placed = new Matrix4(), weatherColour = rgb(hex(world.weatherMat));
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

/** A fruit's or the puffer fish's faces as the camera sees them under the scene's lights, and their mean. */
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

describe('every Home sky and weather, drawn in the 3D lagoon', () => {
  it('a picture per sky and weather: every fruit\'s and the puffer fish\'s outline at least 3:1 against every face of the lagoon behind the band, on every view-seam device', () => {
    const world = new LagoonWorld(defaultLook), report: Record<string, string> = {}, bySky: Record<string, { least: number; at: string }> = {}, below: string[] = [];
    let faces = 0;
    for (const atmosphere of ATMOSPHERES) {
      const where = `${atmosphere.timeOfDay} ${atmosphere.weather}`, L = LAGOON_SKIES[atmosphere.timeOfDay];
      let least = Infinity, at = '';
      for (const d of devices) {
        const v = viewOf(d);
        for (const [i, flip] of POSES.entries()) {
          world.update(skyFrame(v, atmosphere, flip, i * 0.7));
          // The sky's ink is on the whole objects (and the puffed puffer fish), and the weather is shown.
          expect(hex(world.wholeInk), where).toBe(L.ink);
          expect(hex(world.seaInk), where).toBe(L.ink);
          expect(world.weather.count, where).toBe(atmosphere.weather === 'clear' ? 0 : WEATHER_PIECES);
          const ink = rgb(L.ink);
          for (const face of backdrop(world, v)) {
            faces++;
            const side = face.colours.map(c => Math.sign(luminance(c) - luminance(ink)));
            const c = Math.min(...face.colours.map(col => contrast(ink, col)));
            // A face whose vertices lie either side of the ink's own lightness passes through it somewhere: no contrast there.
            const worst = side.every(s => s === side[0]) ? c : 1;
            if (worst < least) { least = worst; at = `${face.name}, ${d.label}, Flip ${flip.pose}`; }
            if (worst < OUTLINE) below.push(`${where}: ${face.name}, ${d.label}, Flip ${flip.pose}: ${worst.toFixed(2)}`);
          }
        }
      }
      report[where] = `${least.toFixed(2)} (${at})`;
      const sky = bySky[atmosphere.timeOfDay];
      if (!sky || least < sky.least) bySky[atmosphere.timeOfDay] = { least, at: `${atmosphere.weather}: ${at}` };
    }
    // Each sky looks its own.
    expect(new Set(timesOfDay.map(t => LAGOON_SKIES[t].sky[0][1])).size).toBe(timesOfDay.length);
    console.log('least outline contrast by sky and weather:', report);
    console.log('least outline contrast by sky (weakest named):', Object.fromEntries(Object.entries(bySky).map(([k, s]) => [k, `${s.least.toFixed(2)} (${s.at})`])));
    console.log('backdrop faces checked:', faces);
    world.dispose();
    expect(OUTLINE).toBe(3);
    expect(faces).toBeGreaterThan(100_000);
    expect(below.slice(0, 12), `${below.length} faces under 3:1`).toEqual([]);
  }, 240_000);

  it('checks Flip\'s every face, his eyes and smile included, and the weather\'s, not only the faces square to the camera', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[4]);
    world.update(skyFrame(v, { timeOfDay: 'day', weather: 'rain' }, POSES[3], 0));
    const seen = backdrop(world, v), eye = rgb(FLIP_COLOURS.eye);
    expect(seen.filter(f => f.name === 'Flip').length).toBeGreaterThan(200);
    expect(seen.filter(f => f.name === 'weather').length).toBeGreaterThan(20);
    // Flip's eye is on screen and measured.
    expect(seen.some(f => f.name === 'Flip' && f.colours.some(c => c.every((x, k) => Math.abs(x - eye[k]) < 1e-6)))).toBe(true);
    world.dispose();
  });

  it('the weather stays behind the play: behind every whole object, half, juice drop and puffed puffer fish, solid and depth-tested', () => {
    const world = new LagoonWorld(defaultLook);
    // The play's deepest point: a puffed puffer fish's rear, its nearest on the halves' plane; a half's dome; the juice.
    const puffR = (PUFFER_SIZE / 2) * PUFF_GROW * (1 + INK), puffZ = (DEPTH.halves - puffR) / (1 - puffR / CAMERA_DISTANCE);
    const puffRear = puffZ - puffR * (CAMERA_DISTANCE - puffZ) / CAMERA_DISTANCE, halfRear = DEPTH.halves - 0.7 * LARGEST_R;
    expect(WEATHER_NEAR).toBeLessThan(Math.min(puffRear, halfRear, -LARGEST_R));
    for (const d of devices) for (const weather of WEATHERS) {
      const v = viewOf(d);
      world.update(skyFrame(v, { timeOfDay: 'day', weather }, POSES[0], 2));
      const m = new Matrix4();
      for (let k = 0; k < world.weather.count; k++) {
        world.weather.getMatrixAt(k, m);
        for (const p of worldPoints(world.weather, k)) {
          expect(p.z, weather).toBeLessThanOrEqual(WEATHER_NEAR + 1e-9);
          expect(p.z, weather).toBeGreaterThanOrEqual(WEATHER_FAR - 1e-9);
        }
        // A piece stops at the water: it is never drawn below the water's surface.
        expect(new Vector3().setFromMatrixPosition(m).y, `${weather} ${d.label}`).toBeGreaterThanOrEqual(0);
      }
    }
    expect(world.weatherMat.depthTest && world.weatherMat.depthWrite && !world.weatherMat.transparent).toBe(true);
    world.dispose();
  });

  it('never drifts sideways while no breeze blows: each piece only falls straight down (fireflies hover slowly up and down in place)', () => {
    const v = viewOf(devices[2]);
    for (const weather of WEATHERS) {
      const seen = Array.from({ length: 120 }, (_, i) => weatherPieces(weather, i / 60, v.camera, false));
      for (let k = 0; k < WEATHER_PIECES; k++) {
        const xs = seen.map(f => f[k].x), zs = seen.map(f => f[k].z);
        expect(Math.max(...xs) - Math.min(...xs), `${weather} piece ${k}`).toBe(0);
        expect(Math.max(...zs) - Math.min(...zs), `${weather} piece ${k}`).toBe(0);
      }
      const fell = seen[0].map((p, k) => p.y - seen[1][k].y);
      // Fireflies (splash p1.20) hover up and down, far slower than snow falls (tests/splash-trial-polish).
      if (weather === 'fireflies') expect(Math.max(...fell.map(Math.abs)) * 60).toBeLessThan(WEATHER_LOOKS.snow.fall / 3);
      else expect(fell.filter(f => f > 0).length).toBeGreaterThan(WEATHER_PIECES * 0.9);
    }
  });

  it('never looks like a fruit or the puffer fish in shape, size or colour', () => {
    const smallest = Math.min(SIZE[0], PUFFER_SIZE), report: Record<string, string> = {};
    for (const weather of WEATHERS) {
      const g = weatherGeometry(weather);
      g.computeBoundingBox();
      const b = g.boundingBox!, w = b.max.x - b.min.x, h = b.max.y - b.min.y, depth = b.max.z - b.min.z;
      // Size: at most 0.4 of the smallest fruit or puffer fish (0.16 H) across, and under a fiftieth of its square in area.
      expect(Math.max(w, h), weather).toBeLessThanOrEqual(smallest / 2.5);
      expect(w * h, weather).toBeLessThan((smallest * smallest) / 50);
      // Shape: flat, where every fruit and puffer fish is round and solid; long and thin, or a tiny speck.
      expect(depth, weather).toBe(0);
      expect(Math.max(w / h, h / w) >= 2.5 || Math.max(w, h) <= smallest * 0.12, weather).toBe(true);
      g.dispose();
    }
    const world = new LagoonWorld(defaultLook);
    for (const timeOfDay of timesOfDay) {
      world.update(skyFrame(viewOf(devices[2]), { timeOfDay, weather: 'clear' }, POSES[0], 0));
      const looks = looksOf(world);
      for (const weather of WEATHERS) {
        const own = rgb(WEATHER_LOOKS[weather].colour[timeOfDay as SkyId]);
        const nearest = looks.map(l => ({ name: l.name, by: apart(own, l.colour) })).sort((x, y) => x.by - y.by)[0];
        report[`${timeOfDay} ${weather}`] = `${nearest.by.toFixed(1)} (${nearest.name})`;
      }
    }
    world.dispose();
    console.log('weather colour, least CIEDE2000 from a fruit or the puffer fish:', report);
    for (const [where, r] of Object.entries(report)) expect(Number(r.split(' ')[0]), `${where} against ${r}`).toBeGreaterThanOrEqual(WEATHER_APART);
  });

  it('Reduce Motion removes the rain, snow and leaves, and the fireflies hold still', () => {
    const v = viewOf(devices[6]);
    for (const weather of ['rain', 'snow', 'leaves'] as const) {
      expect(weatherPieces(weather, 3, v.camera, true), weather).toEqual([]);
      expect(weatherPieces(weather, 3, v.camera, false), weather).toHaveLength(WEATHER_PIECES);
    }
    const still = [0, 1.3, 7.9].map(t => weatherPieces('fireflies', t, v.camera, true));
    expect(still[0]).toHaveLength(WEATHER_PIECES);
    expect(still[1]).toEqual(still[0]);
    expect(still[2]).toEqual(still[0]);
    expect(still[0].every(p => p.scale === 1 && p.turn === 0)).toBe(true);
    // Moving, they glow on and off.
    expect(weatherPieces('fireflies', 1.3, v.camera, false)).not.toEqual(weatherPieces('fireflies', 0, v.camera, false));
    // Through a real frame and the lagoon.
    const world = new LagoonWorld(defaultLook), s = createSplash(splashLevel('w1-1'), splashLevel('w1-1').seeds[0], false);
    world.update(splashFrame(s, v, 4, true, [], { timeOfDay: 'night', weather: 'rain' }));
    expect(world.weather.count).toBe(0);
    world.update(splashFrame(s, v, 4, false, [], { timeOfDay: 'night', weather: 'rain' }));
    expect(world.weather.count).toBe(WEATHER_PIECES);
    world.dispose();
  });

  it('UI-06: every sky and weather, and Reduce Motion through a big splash under a weather other than clear, on a phone sideways both ways, the iPad both ways and the web at 390 and 1280', () => {
    const views = devices.filter(d => /^iPhone 15 sideways, (one|other) way round, text 1$|^iPad mini (upright|sideways), text 1$|^narrow web window$|^web, 1280 wide$/.test(d.label));
    expect(views.map(d => d.width)).toEqual(expect.arrayContaining([852, 744, 1133, 390, 1280]));
    expect(views).toHaveLength(6);
    const world = new LagoonWorld(defaultLook);
    for (const d of views) for (const atmosphere of ATMOSPHERES) {
      const v = viewOf(d);
      let s = runTo(createSplash(splashLevel('w1-3'), splashLevel('w1-3').seeds[0], false), 20 * TICKS_PER_SECOND, fixed(1 / 60));
      s = withFruit(s, [{ x: -0.12, y: 0.5 }, { x: 0.12, y: 0.5 }]);
      s = splashReduce(splashReduce(splashReduce(s, down(1, -0.4, 0.5)), move(1, 0.4, 0.5)), up(1));
      expect(s.events.some(e => e.kind === 'bigSplash'), d.label).toBe(true);
      for (const reduced of [false, true]) {
        const at = runTo(s, s.tick + 24, fixed(1 / 60)), f = splashFrame(at, v, 21, reduced, [], atmosphere);
        world.update(f);
        const tag = `${d.label} ${atmosphere.timeOfDay} ${atmosphere.weather} ${reduced ? 'Reduce Motion' : ''}`;
        // Flip cheers the big splash either way; the halves glide to the basket either way.
        expect(f.flip.pose, tag).toBe('cheer');
        expect(world.halves.reduce((n, h) => n + h.count, 0), tag).toBeGreaterThanOrEqual(4);
        // Reduce Motion: no juice, no splashes, no rain, snow or leaves; fireflies still there, holding still.
        const falls = atmosphere.weather !== 'clear' && WEATHER_LOOKS[atmosphere.weather].removedByReduceMotion;
        expect(world.juice.count, tag).toBe(reduced ? 0 : f.juice.length * 6);
        // Missed fruit's rings, and Flip's own as he leaves the water and goes back in (splash p1.25).
        expect(world.spray.count, tag).toBe(reduced ? 0 : Math.min(f.splashes.length, 8) + Math.min(f.flipRings.length, FLIP_RING_SLOTS));
        if (!reduced) expect(f.flipRings.length, tag).toBeGreaterThan(0);
        expect(world.weather.count, tag).toBe(atmosphere.weather === 'clear' || (reduced && falls) ? 0 : WEATHER_PIECES);
        if (!reduced) expect(f.juice.length, tag).toBeGreaterThan(0);
        const st = world.measureFrameStats();
        expect(st.drawCalls <= 120 && st.triangles <= 120_000, tag).toBe(true);
      }
    }
    world.dispose();
  });

  it('frees a weather\'s piece once when the weather changes, and makes nothing new while it stays', () => {
    const world = new LagoonWorld(defaultLook), v = viewOf(devices[2]);
    const freed = new Map<object, number>();
    let last: InstancedMesh['geometry'] | null = null;
    for (const weather of [...WEATHERS, 'clear', 'rain', 'rain'] as const) {
      world.update(skyFrame(v, { timeOfDay: 'sunset', weather }, POSES[1], 1));
      const g = world.weather.geometry;
      if (g !== last) g.addEventListener('dispose', () => freed.set(g, (freed.get(g) ?? 0) + 1));
      last = g;
    }
    world.dispose();
    expect([...freed.values()].every(n => n === 1)).toBe(true);
    expect(freed.size).toBe(WEATHERS.length + 2);
  });
});
