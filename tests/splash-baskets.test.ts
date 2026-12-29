/**
 * splash p1.16 (issue #484): Fruit Splash's four woven basket designs, in the 3D lagoon and in the save. The issue's
 * numbers are written out: four designs, opening at the arcade's usual 0, 12, 30 and 60 stars, two of which World 1's
 * eight levels (24 stars) can earn in Phase 1. They are saved under the arcade's four existing outfit ids, so no save
 * field or version changes, and a save from before this ticket loads with every mark and its bytes unchanged.
 *
 * In play, the chosen design draws the basket, and only the basket: every design is the same basket in the same place,
 * so none widens the drawn basket, moves the Islander's hand or face, or adds to the drawing budget, and the Islander's
 * own look never changes. Each design keeps the p1.15 colour bars under every Home sky and weather: every fruit's and
 * the puffer fish's ink outline at least 3:1 against every part of the basket the camera sees, and every such part at
 * least 15 CIEDE2000 from every fruit's and the puffer fish's colour as the same sky lights both, so nothing on the
 * basket reads as a fruit. "Every part the camera sees" is every triangle of the basket facing the real camera whose
 * thickness on screen is at least 1 pt, whichever way it is turned: no angle filter, so the rim's and the inside's top
 * faces count (#556 finding 1).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Color, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type MeshBasicMaterial, type MeshLambertMaterial } from 'three';
import { defaultLook, type IslanderLook } from '../src/islander/look';
import { timesOfDay, weatherKinds, type Atmosphere } from '../src/home/atmosphere';
import { arcadeTransition, emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, outfitIds, outfitStars, validArcade, type ArcadeSave } from '../src/arcade/progress';
import { arcadeOffIds } from '../src/arcade/types';
import { encodeSave } from '../src/state/profiles';
import { parseSave } from '../src/state/validation';
import { splashLevels } from '../src/arcade/games/fruit-splash/splash/levels';
import { FLIP_Z } from '../src/arcade/games/fruit-splash/play/dolphin';
import { TRAIL_SLOTS } from '../src/arcade/games/fruit-splash/play/frame';
import { createSplashWorld } from '../src/arcade/games/fruit-splash/play/choose';
import { HALF_SLOTS, JUICE_DROPS, JUICE_SLOTS, LagoonWorld, PUFF_SLOTS, WHOLE_SLOTS } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { basketGeometry, FRUIT_LOOKS, PUFFER_COLOURS, SKINS } from '../src/arcade/games/fruit-splash/three/pieces';
import { weatherPieces } from '../src/arcade/games/fruit-splash/three/sky';
import { BASKET_DESIGN_IDS, BASKET_DESIGNS, basketDesignFor, type BasketDesign } from '../src/arcade/games/fruit-splash/three/basketLook';
import { apart, contrast, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { basketBox, EYEWEAR, faceBox, frameOn, heaviestLook, LARGEST_R, meshesOf, screenBox, toScreen, whole, within } from './helpers/splash-3d';
import type { SplashView } from '../src/arcade/games/fruit-splash/play/view';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle', Ellipse: 'ellipse', Rect: 'rect' }));

/** The issue's numbers. */
const ISSUE = { designs: 4, stars: [0, 12, 30, 60], phaseOneStars: 24, earnable: 2, outline: 3, apart: 15, draws: 120, triangles: 120_000, tall: 0.22 } as const;
const hex = (c: Color) => `#${c.getHexString().toUpperCase()}`;
const triangles = (g: BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
const ARRAYS = (g: BufferGeometry) => ({ position: [...g.getAttribute('position').array], index: g.index ? [...g.index.array] : null });
const coloursOf = (g: BufferGeometry) => {
  const c = g.getAttribute('color'), seen = new Set<string>();
  for (let i = 0; i < c.count; i++) seen.add(hex(new Color(c.getX(i), c.getY(i), c.getZ(i))));
  return [...seen].sort();
};
const designColours = (d: BasketDesign) => [...new Set([...d.sides, d.inside, d.bottom, ...d.rim, ...d.handle])].sort();
/** Every distinct view the devices give (the four iPhone 15 cases are one picture of the Islander). */
const VIEWS = (() => {
  const seen = new Set<string>();
  return devices.filter(d => {
    const f = frameOn(viewOf(d)), k = JSON.stringify([f.camera, f.islander, f.basket, viewOf(d).width, viewOf(d).height]);
    return !seen.has(k) && !!seen.add(k);
  });
})();

describe('four woven basket designs, under the arcade\'s four outfit ids', () => {
  it('are four, keyed by the four outfit ids, opening at 0, 12, 30 and 60 stars, two of them earnable in World 1', () => {
    expect(BASKET_DESIGN_IDS).toHaveLength(ISSUE.designs);
    expect(BASKET_DESIGN_IDS).toEqual([...outfitIds]);
    expect(outfitIds.map(id => outfitStars[id])).toEqual(ISSUE.stars);
    for (const id of BASKET_DESIGN_IDS) expect(BASKET_DESIGNS[id].id).toBe(id);
    // Every design is its own: its own name and its own colours.
    expect(new Set(BASKET_DESIGN_IDS.map(id => BASKET_DESIGNS[id].name)).size).toBe(ISSUE.designs);
    expect(new Set(BASKET_DESIGN_IDS.map(id => JSON.stringify(designColours(BASKET_DESIGNS[id])))).size).toBe(ISSUE.designs);
    // Phase 1 ships World 1's eight levels, three stars each: 24 stars open the first two baskets, never the 30 or 60.
    expect(splashLevels).toHaveLength(8);
    const all = Object.fromEntries(splashLevels.map(l => [l.id, 3 as const]));
    expect(splashLevels.length * 3).toBe(ISSUE.phaseOneStars);
    expect(openedOutfits(all)).toEqual(['island', 'sunhat']);
    expect(openedOutfits(all)).toHaveLength(ISSUE.earnable);
    // An unknown choice draws the first basket.
    expect(basketDesignFor(undefined)).toBe(BASKET_DESIGNS.island);
    // The game is switched on (splash p1.19), as Tall Order is: no game stays off.
    expect([...arcadeOffIds]).toEqual([]);
  });

  it('a save from before the Baskets closet keeps its bytes, and with the game on a choice writes only the outfit', () => {
    const stars = { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 } as const;
    const before: ArcadeSave = {
      ...emptyArcade(), recent: 'beach-ball', scores: [{ game: 'beach-ball', name: 'Family', score: 40 }],
      people: { family: { ...emptyArcadeLearner(), games: {
        'fruit-splash': { ...emptyGameProgress(), stars, openWorlds: openedWorlds(stars), best: 120, outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'], coached: true },
        'beach-ball': { ...emptyGameProgress(), stars: { 'w1-1': 2 }, best: 40 },
      } } },
    };
    const bytes = JSON.stringify(before);
    expect(validArcade(JSON.parse(bytes))).toBe(true);
    expect(basketDesignFor(before.people.family.games['fruit-splash']!.outfit).name).toBe(BASKET_DESIGNS.sunhat.name);
    // While the game was off the choice was refused and the bytes stayed; switched on, it writes the outfit and nothing else.
    const chosen = arcadeTransition(before, 'family', { type: 'outfit', game: 'fruit-splash', outfit: 'island' });
    const want: ArcadeSave = JSON.parse(bytes);
    want.people.family.games['fruit-splash']!.outfit = 'island';
    expect(JSON.stringify(chosen)).toBe(JSON.stringify(want));
    expect(JSON.stringify(before)).toBe(bytes);
    // A basket not yet open is still refused, byte for byte.
    expect(JSON.stringify(arcadeTransition(before, 'family', { type: 'outfit', game: 'fruit-splash', outfit: 'starlight' }))).toBe(bytes);
  });
});

describe('a full save from before the Baskets closet', () => {
  /**
   * A real full save as builds before this ticket wrote it (4.0.0 (21)'s test fixture), with Fruit Splash's stars, best
   * and the second basket chosen added for one learner beside their Beach Ball marks: a literal JSON, loaded as the app
   * loads it.
   */
  const raw = (() => {
    const s = JSON.parse(readFileSync(new URL('./fixtures/beach-saves/test-4.0.0-21.json', import.meta.url), 'utf8'));
    s.arcade.people.comet.games['fruit-splash'] = {
      stars: { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 }, openWorlds: ['w1', 'w2', 'learn'], best: 120, outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'], coached: true,
    };
    return JSON.stringify(s);
  })();
  const marks = (save: { arcade: { people: Record<string, { games: Record<string, unknown> }> } }) =>
    Object.fromEntries(Object.entries(save.arcade.people).map(([id, p]) => [id, p.games]));

  it('loads through parseSave with every mark unchanged, and encodes back to the same bytes', () => {
    const before = JSON.parse(raw);
    expect(before.arcade.people.comet.games['beach-ball']).toBeDefined();
    expect(openedWorlds(before.arcade.people.comet.games['fruit-splash'].stars)).toEqual(before.arcade.people.comet.games['fruit-splash'].openWorlds);
    const save = parseSave(raw);
    // Every learner's every game, Fruit Splash's stars, best and basket included.
    expect(marks(save as never)).toEqual(marks(before));
    expect(save.arcade!.people.comet.games['fruit-splash']).toEqual({ stars: { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 }, openWorlds: ['w1', 'w2', 'learn'], best: 120, outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'], coached: true });
    expect(basketDesignFor(save.arcade!.people.comet.games['fruit-splash']!.outfit).name).toBe(BASKET_DESIGNS.sunhat.name);
    const encoded = encodeSave(save);
    expect(JSON.stringify(JSON.parse(encoded).arcade)).toBe(JSON.stringify(before.arcade));
    expect(encodeSave(parseSave(encoded))).toBe(encoded);
    expect(encoded).toBe(raw);
    // Planted fault: a parseSave that drops Fruit Splash's best fails the marks check.
  });
});

describe('the chosen basket in the 3D lagoon', () => {
  it('draws the design\'s own colours on the same basket: the same pieces in the same places, so no design widens it', () => {
    const first = basketGeometry(), shape = ARRAYS(first);
    first.computeBoundingBox();
    // The first design is today's basket.
    expect(ARRAYS(basketGeometry(BASKET_DESIGNS.island))).toEqual(shape);
    for (const id of BASKET_DESIGN_IDS) {
      const g = basketGeometry(BASKET_DESIGNS[id]);
      g.computeBoundingBox();
      expect(ARRAYS(g), id).toEqual(shape);
      expect(g.boundingBox!.equals(first.boundingBox!), id).toBe(true);
      expect(triangles(g)).toBe(triangles(first));
      // Its colours are the design's, and only the design's.
      expect(coloursOf(g), id).toEqual(designColours(BASKET_DESIGNS[id]));
      g.dispose();
    }
    console.log('basket bounds (H, every design):', first.boundingBox!.min.toArray(), first.boundingBox!.max.toArray());
    first.dispose();
    // Planted fault: a design that widens the rim by 0.01 H fails the shape and box checks.
  });

  it('the round\'s world holds the chosen design, and the Islander\'s own look and place never change with it', () => {
    const v = viewOf(devices[0]), f = frameOn(v);
    const rigOf = (world: LagoonWorld) => {
      const out: unknown[] = [];
      world.islander.root.traverse(o => { const m = o as Mesh; if (m.isMesh) out.push([m.name, ARRAYS(m.geometry), hex((m.material as MeshLambertMaterial).color), m.matrixWorld.toArray()]); });
      return JSON.stringify(out);
    };
    const plain = new LagoonWorld(defaultLook);
    plain.update(f);
    plain.scene.updateMatrixWorld(true);
    const rig = rigOf(plain), place = plain.islanderRoot.position.toArray();
    plain.dispose();
    for (const id of BASKET_DESIGN_IDS) {
      const world = createSplashWorld(defaultLook, 'lagoon', id) as LagoonWorld;
      world.update(f);
      world.scene.updateMatrixWorld(true);
      expect(world.design.id).toBe(id);
      const [litMesh] = world.basket.children as Mesh[];
      const want = basketGeometry(BASKET_DESIGNS[id]);
      expect([...litMesh.geometry.getAttribute('color').array], id).toEqual([...want.getAttribute('color').array]);
      want.dispose();
      expect(rigOf(world), id).toBe(rig);
      expect(world.islanderRoot.position.toArray(), id).toEqual(place);
      world.dispose();
    }
    // Planted fault: a lagoon that ignores the chosen design (always the first) fails the colour check for the other three.
  });

  it('every design keeps the face inside the Islander rect and the upright Islander at least 0.22 H, with exactly the first design\'s bounds, on every view', () => {
    const looks: IslanderLook[] = [defaultLook, { ...defaultLook, accessory: EYEWEAR[0], brows: 'bold', lashes: 'lashes', cheeks: 'rosy', freckles: 'freckles' }];
    const report: Record<string, string> = {};
    const bounds = (id: BasketDesign['id'], look: IslanderLook) => {
      const world = new LagoonWorld(look, id), bare = new LagoonWorld({ ...look, accessory: 'none' }, id), out: Record<string, unknown> = {};
      const eyewear = (EYEWEAR as readonly string[]).includes(look.accessory);
      for (const d of VIEWS) {
        const v: SplashView = viewOf(d), f = frameOn(v);
        world.update(f);
        if (eyewear) bare.update(f);
        const face = faceBox(world, eyewear ? bare : null, v), basket = basketBox(world, v), body = screenBox(world, v, meshesOf(world.islanderRoot, world.islander.shadow));
        const tag = `${id}, ${d.label}, ${look.accessory}`, tall = (body.maxY - body.minY) / v.H;
        expect(within(face, v.islander, 1e-6), `face: ${tag}`).toBe(true);
        expect(within(basket, v.islander, 1e-6), `basket: ${tag}`).toBe(true);
        expect(tall, tag).toBeGreaterThanOrEqual(ISSUE.tall);
        expect(basket.maxX <= face.minX || basket.minX >= face.maxX || basket.maxY <= face.minY || basket.minY >= face.maxY, `basket over the face: ${tag}`).toBe(true);
        out[d.label] = { face, basket, tall };
        if (look === defaultLook) report[`${id} ${d.label}`] = `face [${((face.minX - v.islander.x) / v.H).toFixed(4)}, ${((face.maxX - v.islander.x) / v.H).toFixed(4)}] × [${((face.minY - v.islander.y) / v.H).toFixed(4)}, ${((face.maxY - v.islander.y) / v.H).toFixed(4)}] H in the rect, ${(face.maxX - face.minX).toFixed(1)}×${(face.maxY - face.minY).toFixed(1)} pt; Islander ${tall.toFixed(4)} H`;
      }
      world.dispose(); bare.dispose();
      return out;
    };
    for (const look of looks) {
      const first = bounds('island', look);
      for (const id of BASKET_DESIGN_IDS.slice(1)) expect(bounds(id, look), `${id}, ${look.accessory}`).toEqual(first);
    }
    console.log('face and Islander per design and view (default look):', report);
  }, 120000);
});

/**
 * The most a round's frame can hold (as tests/splash-lagoon-scene.test.ts's): every whole slot in two tosses, every
 * half of every look, every trail, every spray, Flip mid-leap, every puffed puffer fish, every juice drop and a full sky
 * of weather.
 */
function fullFrame(v: SplashView, atmosphere: Atmosphere) {
  const objects = Array.from({ length: WHOLE_SLOTS }, (_, i) => whole(i, i < WHOLE_SLOTS / 2 ? 3 : 4, -0.3 + (0.6 * i) / WHOLE_SLOTS, 0.2 + 0.08 * i, LARGEST_R, i % 4 === 3 ? 'puffer' : 'fruit', i % FRUIT_LOOKS));
  const halves = Array.from({ length: HALF_SLOTS * FRUIT_LOOKS }, (_, i) => ({ x: -0.3 + (i % 8) * 0.08, y: 0.1 + Math.floor(i / 8) * 0.1, r: LARGEST_R, angle: i, side: (i % 2) as 0 | 1, look: i % FRUIT_LOOKS }));
  const trails = Array.from({ length: TRAIL_SLOTS }, (_, f) => ({ finger: f, points: Array.from({ length: 60 }, (_, k) => ({ x: -0.4 + k * 0.013, y: 0.2 + 0.05 * f + 0.1 * Math.sin(k / 5), age: (59 - k) / 240 })) }));
  const splashes = Array.from({ length: WHOLE_SLOTS }, (_, i) => ({ x: -0.35 + 0.1 * i, age: 0.1 }));
  const puffs = Array.from({ length: PUFF_SLOTS }, (_, i) => ({ x: -0.3 + 0.2 * i, y: 0.4, age: 0.3 }));
  const juice = Array.from({ length: Math.ceil(JUICE_SLOTS / JUICE_DROPS) }, (_, i) => ({ id: i, x: -0.3 + 0.1 * i, y: 0.5, look: i % FRUIT_LOOKS, dx: 1, dy: 0, age: 0.1 }));
  const flip = { x: 0.1, y: 0.2, z: FLIP_Z, pitch: 0.3, roll: 1, pose: 'flip' as const };
  return { ...frameOn(v, { objects, halves, trails, splashes }), puffs, juice, flip, sky: atmosphere.timeOfDay, weather: atmosphere.weather, weatherPieces: weatherPieces(atmosphere.weather, 1, v.camera, false) };
}

describe('the drawing budget with every basket', () => {
  it('the heaviest basket stays within 120 draw calls and 120,000 triangles with Flip and the heaviest weather on every view, nothing warns, and everything is freed exactly once', () => {
    const cost = Object.fromEntries(BASKET_DESIGN_IDS.map(id => { const g = basketGeometry(BASKET_DESIGNS[id]), t = triangles(g); g.dispose(); return [id, t]; }));
    const heaviest = [...BASKET_DESIGN_IDS].sort((a, b) => cost[b] - cost[a])[0];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const probe = new LagoonWorld(defaultLook), look = heaviestLook(probe);
    probe.dispose();
    const peak: Record<string, number> = {}, draws: Record<string, number> = {};
    const atmospheres = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather })));
    // #553's disposal check: listening from construction, nothing freed is still held after an update, and every
    // geometry, instance buffer and material is freed exactly once.
    type Disposable = { addEventListener(t: 'dispose', l: () => void): void; type?: string };
    const freed = new Map<object, number>(), all = new Set<Disposable>();
    const watch = (world: LagoonWorld) => {
      const add = (r: Disposable) => { if (all.has(r)) return; all.add(r); r.addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1)); };
      world.scene.traverse(o => { const m = o as Mesh; if (!m.isMesh) return; add(m.geometry); add(m.material as Material); if ((o as InstancedMesh).isInstancedMesh) add(o as InstancedMesh); });
      for (const g of world.ownedResources().geometries) add(g as BufferGeometry);
      for (const mat of world.ownedResources().materials) add(mat);
    };
    const stillHeld = (world: LagoonWorld) => [...world.ownedResources().geometries, ...world.ownedResources().materials].filter(r => freed.has(r)).map(r => r.type);
    for (const id of [heaviest, ...BASKET_DESIGN_IDS.filter(d => d !== heaviest)]) {
      const world = new LagoonWorld(look, id);
      watch(world);
      for (const d of devices) for (const atmosphere of id === heaviest ? atmospheres : atmospheres.slice(0, 2)) {
        world.update(fullFrame(viewOf(d), atmosphere));
        const st = world.measureFrameStats();
        // Everything the frame asks for is drawn, every juice drop included.
        expect(world.juice.count).toBe(JUICE_SLOTS);
        expect(world.halves.map(h => h.count)).toEqual(Array(FRUIT_LOOKS).fill(HALF_SLOTS));
        expect(stillHeld(world), `${id} ${d.label} ${atmosphere.timeOfDay} ${atmosphere.weather}`).toEqual([]);
        watch(world);
        peak[id] = Math.max(peak[id] ?? 0, st.triangles);
        draws[id] = Math.max(draws[id] ?? 0, st.drawCalls);
        expect(st.drawCalls, `${id} ${d.label}`).toBeLessThanOrEqual(ISSUE.draws);
        expect(st.triangles, `${id} ${d.label}`).toBeLessThanOrEqual(ISSUE.triangles);
      }
      world.dispose();
    }
    expect([...all].filter(r => freed.get(r) !== 1).map(r => `${r.type} x${freed.get(r) ?? 0}`)).toEqual([]);
    expect(all.size).toBeGreaterThan(100);
    console.log('peak triangles and draw calls by basket design (heaviest first):', heaviest, peak, draws, 'resources freed once:', all.size);
    // Every design draws the same basket, so each costs the same.
    expect(new Set(Object.values(cost)).size).toBe(1);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  }, 120000);
});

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
/**
 * One design's worst figures across every sky and weather and every view, overall and by sky and facing. `night` draws
 * the basket under another night tint (the planted fault: an untinted pale basket at night).
 */
function figures(design: BasketDesign, night?: string) {
  const world = new LagoonWorld(defaultLook), worst = none(), by: Record<string, Worst> = {}, seen = new Set<string>();
  // The world's own basket, painted in the design under test (the same geometry; colours only).
  const [litMesh] = world.basket.children as Mesh[], old = litMesh.geometry;
  litMesh.geometry = basketGeometry(design);
  // Night first: its top face is where #556's tray failed.
  const skies = [...timesOfDay].sort((x, y) => Number(y === 'night') - Number(x === 'night'));
  expect(skies[0]).toBe('night');
  expect([...skies].sort()).toEqual([...timesOfDay].sort());
  for (const timeOfDay of skies) for (const weather of weatherKinds) {
    for (const d of VIEWS) {
      const v = viewOf(d);
      world.update({ ...frameOn(v), sky: timeOfDay, weather });
      if (night && timeOfDay === 'night') world.basketLit.color.set(night);
      const ink = rgb(hex((world.wholeInk as MeshBasicMaterial).color)), fruit = looksOf(world);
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
  }
  litMesh.geometry.dispose();
  litMesh.geometry = old;
  world.dispose();
  return { ...worst, by, seen };
}

describe('each basket design keeps the p1.15 colour bars under every Home sky and weather', () => {
  it.each(BASKET_DESIGN_IDS)('basket %s: every fruit\'s and the puffer fish\'s outline at least 3:1 against every part the camera sees, its top included, and every part at least 15 CIEDE2000 from every fruit', id => {
    const worst = figures(BASKET_DESIGNS[id]);
    expect([...worst.seen].sort()).toEqual(expect.arrayContaining(['front', 'top']));
    console.log(`basket ${id}: least outline contrast ${worst.outline.toFixed(2)} (${worst.outlineAt}); least CIEDE2000 from a fruit ${worst.apart.toFixed(1)} (${worst.apartAt})`);
    console.log(`basket ${id} by sky and facing: ` + Object.entries(worst.by).map(([k, w]) => `${k} ${w.outline.toFixed(2)}:1 / ${w.apart.toFixed(1)}`).join('; '));
    expect(worst.outline, worst.outlineAt).toBeGreaterThanOrEqual(ISSUE.outline);
    expect(worst.apart, worst.apartAt).toBeGreaterThanOrEqual(ISSUE.apart);
  }, 60000);

  it('planted faults: a rim within 15 CIEDE2000 of a fruit, a navy weave that loses the outline by day, and an untinted pale basket that loses the outline on its top at night', () => {
    const rim = figures({ ...BASKET_DESIGNS.island, rim: [SKINS[1], SKINS[1]] });
    expect(rim.apart).toBeLessThan(ISSUE.apart);
    expect(rim.apartAt).toMatch(/against fruit 1/);
    const navy = figures({ ...BASKET_DESIGNS.starlight, sides: ['#22264A', '#2A2F5C'] });
    expect(navy.outline).toBeLessThan(ISSUE.outline);
    const untinted = figures(BASKET_DESIGNS.island, '#FFFFFF');
    expect(untinted.by['night top'].outline).toBeLessThan(ISSUE.outline);
    console.log(`planted: rim ${rim.apart.toFixed(1)} (${rim.apartAt}); navy ${navy.outline.toFixed(2)} (${navy.outlineAt}); untinted night top ${untinted.by['night top'].outline.toFixed(2)} (${untinted.by['night top'].outlineAt})`);
  }, 60000);
});
