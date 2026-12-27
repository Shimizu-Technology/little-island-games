/**
 * order p1.12 (issue #508): Tall Order's four woven tray designs, on the 3D beach and in the save. The issue's numbers
 * are written out: four designs, opening at the arcade's usual 0, 12, 30 and 60 stars, two of which World 1's eight
 * levels (24 stars) can earn in Phase 1. They are saved under the arcade's four existing outfit ids, so no save field
 * or version changes, and a save from before this ticket loads with every mark unchanged.
 *
 * In play, the chosen design draws the tray, and only the tray: every design has the same pieces in the same places, so
 * none widens the drawn tray or adds to the drawing budget (the face figures per design are tests/order-3d-face.test.ts's
 * test 1), and the Islander's own look never changes. Each design keeps #553's colour bars under every Home sky: the
 * fruit's ink outline at least 3:1 against every part of the tray the camera sees, and every such part at least 15
 * CIEDE2000 from every fruit's colour as the same sky lights both, so nothing on the tray reads as a fruit.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Color, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type MeshLambertMaterial } from 'three';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { arcadeTransition, emptyArcade, emptyArcadeLearner, emptyGameProgress, openedOutfits, openedWorlds, outfitIds, outfitStars, validArcade, type ArcadeSave } from '../src/arcade/progress';
import { arcadeOffIds } from '../src/arcade/types';
import { encodeSave } from '../src/state/profiles';
import { parseSave } from '../src/state/validation';
import { MOST_FALLING, SAND_KEPT } from '../src/arcade/games/tall-order/order/engine';
import { cameraBottom } from '../src/arcade/games/tall-order/order/camera';
import { FRUIT_KINDS, orderLevels, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { HELPER_TRAY_WIDTH, TRAY_WIDTH } from '../src/arcade/games/tall-order/order/tuning';
import { FRUIT_COLOURS, fruitGeometry, trayGeometry } from '../src/arcade/games/tall-order/three/pieces';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { TRAY_DESIGN_IDS, TRAY_DESIGNS, trayDesignFor, type TrayDesign } from '../src/arcade/games/tall-order/three/trayLook';
import { PICTURE_FRUIT } from '../src/arcade/games/tall-order/play/pictures';
import { apart, contrast, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { framingOf, ORDER_VIEWS, roundAt, toScreen, towerOf, viewNamed } from './helpers/order-3d';
import type { OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { heaviestLook } from './helpers/order-heaviest';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle', Ellipse: 'ellipse', Rect: 'rect' }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander' }));

/** The issue's numbers. */
const ISSUE = { designs: 4, stars: [0, 12, 30, 60], phaseOneStars: 24, earnable: 2, outline: 3, apart: 15, draws: 120, triangles: 120_000 } as const;
const hex = (c: Color) => `#${c.getHexString().toUpperCase()}`;
const triangles = (g: BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
/** The tray pieces the beach draws now: the lit and ink meshes of the width in play. */
const drawnTray = (world: StandWorld) => world.tray.children.filter(c => c.visible) as Mesh[];
const ARRAYS = (g: BufferGeometry) => ({ position: [...g.getAttribute('position').array], index: g.index ? [...g.index.array] : null });

describe('four woven tray designs, under the arcade\'s four outfit ids', () => {
  it('are four, keyed by the four outfit ids, opening at 0, 12, 30 and 60 stars, two of them earnable in World 1', () => {
    expect(TRAY_DESIGN_IDS).toHaveLength(ISSUE.designs);
    expect(TRAY_DESIGN_IDS).toEqual([...outfitIds]);
    expect(outfitIds.map(id => outfitStars[id])).toEqual(ISSUE.stars);
    for (const id of TRAY_DESIGN_IDS) expect(TRAY_DESIGNS[id].id).toBe(id);
    // Every design is its own: its own name and its own colours.
    expect(new Set(TRAY_DESIGN_IDS.map(id => TRAY_DESIGNS[id].name)).size).toBe(ISSUE.designs);
    expect(new Set(TRAY_DESIGN_IDS.map(id => JSON.stringify([TRAY_DESIGNS[id].body, TRAY_DESIGNS[id].rim, TRAY_DESIGNS[id].strands]))).size).toBe(ISSUE.designs);
    // Phase 1 ships World 1's eight levels, three stars each: 24 stars open the first two trays, never the 30 or 60.
    expect(orderLevels).toHaveLength(8);
    const all = Object.fromEntries(orderLevels.map(l => [l.id, 3 as const]));
    expect(orderLevels.length * 3).toBe(ISSUE.phaseOneStars);
    expect(openedOutfits(all)).toEqual(['island', 'sunhat']);
    expect(openedOutfits(all)).toHaveLength(ISSUE.earnable);
    // An unknown choice draws the first tray.
    expect(trayDesignFor(undefined)).toBe(TRAY_DESIGNS.island);
    // The game is switched on, and so is Fruit Splash since its switch-on (splash p1.19): no game stays off.
    expect([...arcadeOffIds]).toEqual([]);
  });

  it('a save from before the Trays closet loads with every mark unchanged, and a choice writes only the outfit id', () => {
    // A save as builds before this ticket wrote it: Tall Order's stars, best and the second outfit chosen, beside another game's.
    const stars = { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 } as const;
    const before: ArcadeSave = {
      ...emptyArcade(), recent: 'beach-ball', scores: [{ game: 'beach-ball', name: 'Family', score: 40 }],
      people: { family: { ...emptyArcadeLearner(), games: {
        'tall-order': { ...emptyGameProgress(), stars, openWorlds: openedWorlds(stars), best: 120, outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'], coached: true },
        'beach-ball': { ...emptyGameProgress(), stars: { 'w1-1': 2 }, best: 40 },
      } } },
    };
    const bytes = JSON.stringify(before);
    const loaded = JSON.parse(bytes) as unknown;
    expect(validArcade(loaded)).toBe(true);
    expect(JSON.stringify(loaded)).toBe(bytes);
    // Its tray is the saved outfit's design.
    expect(trayDesignFor((loaded as ArcadeSave).people.family.games['tall-order']!.outfit).name).toBe(TRAY_DESIGNS.sunhat.name);
    // With the game on, a choice writes only the outfit id: everything else keeps its bytes.
    const chosen = arcadeTransition(before, 'family', { type: 'outfit', game: 'tall-order', outfit: 'island' });
    expect(chosen.people.family.games['tall-order']!.outfit).toBe('island');
    const back = JSON.parse(JSON.stringify(chosen)) as ArcadeSave;
    back.people.family.games['tall-order']!.outfit = 'sunhat';
    expect(JSON.stringify(back)).toBe(bytes);
  });
});

describe('a full save from before the Trays closet', () => {
  /**
   * A real full save as builds before this ticket wrote it (4.0.0 (21)'s test fixture), with Tall Order's stars, best and
   * the second tray chosen added for one learner beside their Beach Ball marks: a literal JSON, loaded as the app loads it.
   */
  const raw = (() => {
    const s = JSON.parse(readFileSync(new URL('./fixtures/beach-saves/test-4.0.0-21.json', import.meta.url), 'utf8'));
    s.arcade.people.comet.games['tall-order'] = {
      stars: { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 }, openWorlds: ['w1', 'w2', 'learn'], best: 120, outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'], coached: true,
    };
    return JSON.stringify(s);
  })();
  const marks = (save: { arcade: { people: Record<string, { games: Record<string, unknown> }> } }) =>
    Object.fromEntries(Object.entries(save.arcade.people).map(([id, p]) => [id, p.games]));

  it('loads through parseSave with every mark unchanged, and encodes back to the same bytes', () => {
    const before = JSON.parse(raw);
    expect(before.arcade.people.comet.games['tall-order'].outfit).toBe('sunhat');
    expect(openedWorlds(before.arcade.people.comet.games['tall-order'].stars)).toEqual(before.arcade.people.comet.games['tall-order'].openWorlds);
    const save = parseSave(raw);
    // Every learner's every game, Tall Order's stars, best and tray included.
    expect(marks(save as never)).toEqual(marks(before));
    expect(save.arcade!.people.comet.games['tall-order']).toEqual({ stars: { 'w1-1': 3, 'w1-2': 3, 'w1-3': 3, 'w1-4': 3 }, openWorlds: ['w1', 'w2', 'learn'], best: 120, outfit: 'sunhat', unlockedOutfits: ['island', 'sunhat'], coached: true });
    // The saved tray is the second design, and saving again writes the same bytes.
    expect(trayDesignFor(save.arcade!.people.comet.games['tall-order']!.outfit).name).toBe(TRAY_DESIGNS.sunhat.name);
    const encoded = encodeSave(save);
    expect(JSON.stringify(JSON.parse(encoded).arcade)).toBe(JSON.stringify(before.arcade));
    expect(encodeSave(parseSave(encoded))).toBe(encoded);
    expect(encoded).toBe(raw);
    // Planted fault: a parseSave that drops Tall Order's best (PF3b) fails the marks check.
  });
});

describe('the chosen tray on the 3D beach', () => {
  it('draws the design\'s own colours on the same tray: same pieces and places at both widths, so no design widens it', () => {
    for (const width of [TRAY_WIDTH, HELPER_TRAY_WIDTH]) {
      const first = trayGeometry(width), shape = ARRAYS(first);
      first.computeBoundingBox();
      for (const id of TRAY_DESIGN_IDS) {
        const g = trayGeometry(width, TRAY_DESIGNS[id]);
        g.computeBoundingBox();
        expect(ARRAYS(g), `${id} at ${width}`).toEqual(shape);
        expect(g.boundingBox!.equals(first.boundingBox!), id).toBe(true);
        // Drawn exactly the tray's width across, never wider.
        expect(g.boundingBox!.max.x - g.boundingBox!.min.x).toBeCloseTo(width, 6);
        expect(triangles(g)).toBe(triangles(first));
        // Its colours are the design's, and only the design's.
        const c = g.getAttribute('color'), seen = new Set<string>();
        for (let i = 0; i < c.count; i++) seen.add(hex(new Color(c.getX(i), c.getY(i), c.getZ(i))));
        const d = TRAY_DESIGNS[id];
        expect([...seen].sort(), id).toEqual([...new Set([d.body, d.rim, ...d.strands])].sort());
        g.dispose();
      }
      first.dispose();
    }
    // Planted fault: a design that widens the rim by 0.01 H fails the box and the width checks.
  });

  it('the beach draws the chosen design in play, and the Islander\'s own look never changes with it', () => {
    const f = framingOf(viewNamed('iPhone 15 upright'));
    const rigOf = (world: StandWorld) => {
      const out: unknown[] = [];
      world.islander.root.traverse(o => { const m = o as Mesh; if (m.isMesh) out.push([m.name, ARRAYS(m.geometry), hex((m.material as MeshLambertMaterial).color)]); });
      return JSON.stringify(out);
    };
    const look = heaviestLook(), plain = new StandWorld(look);
    plain.update({ state: roundAt(0.05, towerOf(3)), framing: f, reducedMotion: true, dt: 0 });
    const rig = rigOf(plain), place = plain.islanderRoot.position.toArray();
    plain.dispose();
    for (const id of TRAY_DESIGN_IDS) for (const helper of [false, true]) {
      const world = new StandWorld(look, id);
      world.update({ state: roundAt(0.05, towerOf(3), helper), framing: f, reducedMotion: true, dt: 0 });
      expect(world.design.id).toBe(id);
      const [lit] = drawnTray(world);
      const want = trayGeometry(helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH, TRAY_DESIGNS[id]);
      expect([...lit.geometry.getAttribute('color').array], `${id}, helper ${helper}`).toEqual([...want.getAttribute('color').array]);
      want.dispose();
      expect(rigOf(world), id).toBe(rig);
      expect(world.islanderRoot.position.toArray(), id).toEqual(place);
      world.dispose();
    }
    // Planted fault: a beach that ignores the chosen design (always the first) fails the colour check for the other three.
  });

  it('the budget stays as strict as #553\'s with the heaviest tray: 120 draw calls and 120,000 triangles with a 600-fruit tower on every view, nothing warns, and everything is freed exactly once', () => {
    // Each design's tray, counted once (both widths) and freed again, the heaviest first.
    const cost = Object.fromEntries(TRAY_DESIGN_IDS.map(id => [id, [TRAY_WIDTH, HELPER_TRAY_WIDTH].reduce((sum, w) => { const g = trayGeometry(w, TRAY_DESIGNS[id]), t = triangles(g); g.dispose(); return sum + t; }, 0)]));
    const heaviest = [...TRAY_DESIGN_IDS].sort((a, b) => cost[b] - cost[a])[0];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook(), peak: Record<string, number> = {};
    const atmospheres = timesOfDay.map(timeOfDay => ({ timeOfDay, weather: 'snow' as const }));
    // #553's disposal check (tests/order-sky.test.ts): listening from construction, nothing freed is still held after an
    // update, and every geometry, instance buffer and material is freed exactly once.
    type Disposable = { addEventListener(t: 'dispose', l: () => void): void; type?: string };
    const freed = new Map<object, number>(), all = new Set<Disposable>();
    const watch = (world: StandWorld) => {
      const add = (r: Disposable) => { if (all.has(r)) return; all.add(r); r.addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1)); };
      world.scene.traverse(o => { const m = o as Mesh; if (!m.isMesh) return; add(m.geometry); add(m.material as Material); if ((o as InstancedMesh).isInstancedMesh) add(o as InstancedMesh); });
      for (const g of world.ownedResources().geometries) add(g as BufferGeometry);
      for (const mat of world.ownedResources().materials) add(mat);
    };
    const stillHeld = (world: StandWorld) => [...world.ownedResources().geometries, ...world.ownedResources().materials].filter(r => freed.has(r)).map(r => r.type);
    for (const id of [heaviest, ...TRAY_DESIGN_IDS.filter(d => d !== heaviest)]) {
      const world = new StandWorld(look, id);
      watch(world);
      for (const v of ORDER_VIEWS) for (const atmosphere of id === heaviest ? atmospheres : atmospheres.slice(0, 1)) for (const helper of [false, true]) {
        const base = roundAt(0.1, Array.from({ length: 600 }, (_, i) => FRUIT_KINDS[i % FRUIT_KINDS.length]), helper, { ribbons: Array.from({ length: 200 }, (_, i) => (i + 1) * 3) });
        const cam = cameraBottom(base.camera, base.height, base.tick, base.tune.easeTicks);
        const fruit = Array.from({ length: MOST_FALLING }, (_, i) => ({ n: i, kind: FRUIT_KINDS[i % 6], order: 0, x: -0.12 + i * 0.03, at: base.tick, from: cam + 0.2 + i * 0.1, fall: 0.32, tag: 'needed' as const }));
        const sand = Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: FRUIT_KINDS[i % 6], x: -0.12 + i * 0.02 }));
        world.update({ state: { ...base, fruit, sand }, framing: framingOf(v, true), reducedMotion: false, dt: 1 / 60, atmosphere });
        const st = world.measureFrameStats();
        expect(stillHeld(world), `${id} ${v.label} ${atmosphere.timeOfDay}`).toEqual([]);
        watch(world);
        peak[id] = Math.max(peak[id] ?? 0, st.triangles);
        expect(st.drawCalls, `${id} ${v.label}`).toBeLessThanOrEqual(ISSUE.draws);
        expect(st.triangles, `${id} ${v.label}`).toBeLessThanOrEqual(ISSUE.triangles);
      }
      world.dispose();
    }
    expect([...all].filter(r => freed.get(r) !== 1).map(r => `${r.type} x${freed.get(r) ?? 0}`)).toEqual([]);
    expect(all.size).toBeGreaterThan(100);
    console.log('peak triangles by tray design (heaviest first):', heaviest, peak, 'resources freed once:', all.size);
    // Every design draws the same tray, so each costs the same.
    expect(new Set(Object.values(peak)).size).toBe(1);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

/** The fruit's two looks #553's colour checks compare: lit straight on, and its average over what the camera sees. */
function fruitLooks(world: StandWorld, kind: FruitKind): { name: string; colour: Rgb }[] {
  const made = fruitGeometry(kind), g = made.index ? made.toNonIndexed() : made;
  const toward = world.camera.getWorldDirection(new Vector3()).negate(), p = g.getAttribute('position'), c = g.getAttribute('color');
  const a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3(), sum = [0, 0, 0];
  let total = 0;
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); d.fromBufferAttribute(p, t + 2);
    n.crossVectors(b.clone().sub(a), d.clone().sub(a));
    const area = n.length() / 2;
    if (area === 0) continue;
    n.normalize();
    const shown = area * n.dot(toward);
    if (shown <= 0) continue;
    const surface: Rgb = [0, 1, 2].map(k => (c.getComponent(t, k) + c.getComponent(t + 1, k) + c.getComponent(t + 2, k)) / 3) as unknown as Rgb;
    const colour = lit(surface, lightOn(world.scene, [n.x, n.y, n.z]));
    for (const k of [0, 1, 2]) sum[k] += colour[k] * shown;
    total += shown;
  }
  g.dispose(); made.dispose();
  return [{ name: `${kind} straight on`, colour: lit(FRUIT_COLOURS[kind], lightOn(world.scene, [0, 0, 1])) }, { name: `${kind} as seen`, colour: sum.map(v => v / total) as unknown as Rgb }];
}

/** Which way a tray face looks: its front (toward the camera), its top (up), or a side. */
const facing = (n: Vector3) => (Math.abs(n.y) > 0.9 ? 'top' : Math.abs(n.z) > 0.9 ? 'front' : 'side');
/** The least on-screen thickness of a part that counts, in points: a thinner sliver (a strand's side) never shows. */
const SHOWN_PT = 1;
/**
 * Every part of the drawn tray the camera sees, through the scene's own camera: each triangle turned toward the camera
 * whose thickness on screen (twice its projected area over its longest edge) is at least a point, lit with its own
 * triangle's normal under the scene's lights and tinted by the tray's own material, as three draws it.
 */
function trayLooks(world: StandWorld, f: OrderFraming): { colour: Rgb; facing: string; at: string; pt: number }[] {
  world.scene.updateMatrixWorld(true);
  world.camera.updateMatrixWorld(true);
  const [mesh] = drawnTray(world), made = mesh.geometry, g = made.index ? made.toNonIndexed() : made;
  const eye = world.camera.getWorldPosition(new Vector3()), tint = rgb(hex((mesh.material as MeshLambertMaterial).color));
  const p = g.getAttribute('position'), c = g.getAttribute('color'), out: { colour: Rgb; facing: string; at: string; pt: number }[] = [];
  const a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3();
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t).applyMatrix4(mesh.matrixWorld); b.fromBufferAttribute(p, t + 1).applyMatrix4(mesh.matrixWorld); d.fromBufferAttribute(p, t + 2).applyMatrix4(mesh.matrixWorld);
    n.crossVectors(b.clone().sub(a), d.clone().sub(a));
    if (n.length() === 0) continue;
    n.normalize();
    // Three draws front faces only.
    if (n.dot(eye.clone().sub(a)) <= 0) continue;
    const [A, B, D] = [a, b, d].map(v => toScreen(world, f, v));
    const edges = [[A, B], [B, D], [D, A]].map(([u, v]) => Math.hypot(u.x - v.x, u.y - v.y));
    const area = Math.abs((B.x - A.x) * (D.y - A.y) - (D.x - A.x) * (B.y - A.y)) / 2, pt = (2 * area) / Math.max(...edges);
    if (pt < SHOWN_PT) continue;
    const surface: Rgb = [0, 1, 2].map(k => tint[k] * (c.getComponent(t, k) + c.getComponent(t + 1, k) + c.getComponent(t + 2, k)) / 3) as unknown as Rgb;
    out.push({ colour: lit(surface, lightOn(world.scene, [n.x, n.y, n.z])), facing: facing(n), pt, at: `${hex(new Color(c.getComponent(t, 0), c.getComponent(t, 1), c.getComponent(t, 2)))} ${facing(n)} (${pt.toFixed(1)} pt)` });
  }
  if (g !== made) g.dispose();
  return out;
}

describe('each tray design keeps #553\'s colour bars under every Home sky', () => {
  const VIEWS = ['iPhone 15 upright', 'iPad mini upright', 'iPad mini sideways', '320 × 800 web view', 'web 1280'];
  type Worst = { outline: number; outlineAt: string; apart: number; apartAt: string };
  const none = (): Worst => ({ outline: Infinity, outlineAt: '', apart: Infinity, apartAt: '' });
  /**
   * One design's worst figures across every sky and weather, view, tray end and tray width, overall and by sky and
   * facing. `untinted` draws the tray with the scene's plain lit material, as before this fix, for the planted fault.
   */
  function figures(design: TrayDesign, untinted = false) {
    const world = new StandWorld(defaultLook, design), worst = none(), by: Record<string, Worst> = {}, seen = new Set<string>();
    if (untinted) for (const piece of world.tray.children as Mesh[]) if (piece.material === world.sceneryLit) piece.material = world.materials.lit;
    for (const timeOfDay of timesOfDay) for (const weather of weatherKinds) for (const label of VIEWS) for (const helper of [false, true]) for (const tray of [-0.12, 0, 0.12]) {
      const f = framingOf(viewNamed(label));
      world.update({ state: roundAt(tray, towerOf(2), helper), framing: f, reducedMotion: true, dt: 0, atmosphere: { timeOfDay, weather } });
      const ink = rgb(hex((world.fruitInk as Material & { color: Color }).color)), fruit = FRUIT_KINDS.flatMap(k => fruitLooks(world, k));
      for (const part of trayLooks(world, f)) {
        seen.add(part.facing);
        const where = `${timeOfDay} ${weather}, ${label}, tray ${tray}, ${part.at}`, key = `${timeOfDay} ${part.facing}`, w = (by[key] ??= none());
        const c = contrast(ink, part.colour);
        for (const into of [worst, w]) if (c < into.outline) Object.assign(into, { outline: c, outlineAt: where });
        for (const fr of fruit) {
          const d = apart(part.colour, fr.colour);
          for (const into of [worst, w]) if (d < into.apart) Object.assign(into, { apart: d, apartAt: `${where} against ${fr.name}` });
        }
      }
    }
    world.dispose();
    return { ...worst, by, seen };
  }

  it.each(TRAY_DESIGN_IDS)('tray %s: the fruit\'s outline at least 3:1 against every part the camera sees, its top included, and every part at least 15 CIEDE2000 from every fruit', id => {
    const worst = figures(TRAY_DESIGNS[id]);
    // The top face is a large part of the tray on screen, never left out.
    expect([...worst.seen].sort()).toEqual(['front', 'top']);
    console.log(`tray ${id}: least outline contrast ${worst.outline.toFixed(2)} (${worst.outlineAt}); least CIEDE2000 from a fruit ${worst.apart.toFixed(1)} (${worst.apartAt})`);
    console.log(`tray ${id} by sky and facing: ` + Object.entries(worst.by).map(([k, w]) => `${k} ${w.outline.toFixed(2)}:1 / ${w.apart.toFixed(1)}`).join('; '));
    expect(worst.outline, worst.outlineAt).toBeGreaterThanOrEqual(ISSUE.outline);
    expect(worst.apart, worst.apartAt).toBeGreaterThanOrEqual(ISSUE.apart);
  });

  it('planted faults: a navy tray loses the outline at day, a mango-orange strand reads as a fruit, and an untinted pale rim loses the outline on its top at night', () => {
    const navy = figures({ ...TRAY_DESIGNS.starlight, body: '#22264A', rim: '#2A2F5C', strands: ['#22264A'] });
    expect(navy.outline).toBeLessThan(ISSUE.outline);
    const mango = figures({ ...TRAY_DESIGNS.island, strands: [FRUIT_COLOURS.mango] });
    expect(mango.apart).toBeLessThan(ISSUE.apart);
    const untinted = figures(TRAY_DESIGNS.island, true);
    expect(untinted.by['night top'].outline).toBeLessThan(ISSUE.outline);
    expect(untinted.outlineAt).toMatch(/^night .* top /);
  });

  it('the still pictures\' short tower uses the 3D fruit\'s own colours', () => {
    expect(PICTURE_FRUIT).toEqual([FRUIT_COLOURS.mango, FRUIT_COLOURS.banana, FRUIT_COLOURS.papaya]);
  });
});
