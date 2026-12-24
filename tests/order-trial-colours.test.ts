/**
 * order p1.15 (issue #511): the tray colour figures re-measured with Tall Order switched on (in this test only), as
 * the build lead asked from #556. Per design (Shell, Berry, Lagoon, Moonlight weave), front and top face, under every
 * Home sky and weather, through the scene's real camera, every visible face at least 1 pt thick, with no angle filter.
 * The measuring is #556's own (tests/order-trays.test.ts), copied here unchanged so the gate's figures can't move
 * with a change there. The bands are the ones #556 reported, written out; a figure outside its band fails and says
 * which design, sky and face moved.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Color, Vector3, type Material, type Mesh, type MeshLambertMaterial } from 'three';
import type { ArcadeId } from '../src/arcade/types';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { FRUIT_COLOURS, fruitGeometry } from '../src/arcade/games/tall-order/three/pieces';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { TRAY_DESIGN_IDS, TRAY_DESIGNS, type TrayDesign } from '../src/arcade/games/tall-order/three/trayLook';
import { apart, contrast, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { framingOf, roundAt, toScreen, towerOf, viewNamed } from './helpers/order-3d';
import type { OrderFraming } from '../src/arcade/games/tall-order/play/framing';

// Tall Order switched on, as its trial will: deleted from the off list. Fruit Splash stays off.
vi.mock('../src/arcade/types', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/types')>();
  const off = ['fruit-splash'];
  const playableArcade = (id: unknown) => actual.arcadeIds.includes(id as ArcadeId) && !off.includes(id as string);
  return { ...actual, arcadeOffIds: off, playableArcade, playableArcadeIds: actual.arcadeIds.filter(playableArcade), keptArcadeId: (id: unknown) => actual.keptArcadeId(id) && !playableArcade(id) };
});
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle', Ellipse: 'ellipse', Rect: 'rect' }));
vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander' }));

const hex = (c: Color) => `#${c.getHexString().toUpperCase()}`;
/** The tray pieces the beach draws now: the lit and ink meshes of the width in play. */
const drawnTray = (world: StandWorld) => world.tray.children.filter(c => c.visible) as Mesh[];

/** The bands #556 reported, across the four designs: outline contrast (x:1) and CIEDE2000 from the nearest fruit. */
const BANDS = {
  sunsetFront: { outline: [3.08, 3.22] as const, apart: 15.9 },
  nightTop: { outline: [8.54, 8.86] as const },
  nightFront: { outline: [12.08, 12.33] as const },
  night: { apart: 28.0 },
  dayFront: { outline: [4.17, 4.3] as const },
};
/** Outline figures to two places and CIEDE2000 to one, as #556 reported them. */
const two = (v: number) => Math.round(v * 100) / 100, one = (v: number) => Math.round(v * 10) / 10;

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


describe('the tray colour figures with Tall Order switched on (carry-forward from #556)', () => {
  it.each(TRAY_DESIGN_IDS)('tray %s: front and top seen, and every figure in #556\'s bands', id => {
    const f = figures(TRAY_DESIGNS[id]), by = (key: string) => {
      expect(f.by[key], `${id} has no ${key} face`).toBeDefined();
      return f.by[key];
    };
    expect([...f.seen].sort()).toEqual(['front', 'top']);
    const report = {
      sunsetFront: `${two(by('sunset front').outline)}:1 / ${one(by('sunset front').apart)}`,
      nightTop: `${two(by('night top').outline)}:1 / ${one(by('night top').apart)}`,
      nightFront: `${two(by('night front').outline)}:1 / ${one(by('night front').apart)}`,
      dayFront: `${two(by('day front').outline)}:1 / ${one(by('day front').apart)}`,
    };
    console.log(`tray ${id} with the game on: ${JSON.stringify(report)}`);
    const within = (v: number, [lo, hi]: readonly [number, number], what: string) => {
      expect(v, `${id} ${what}`).toBeGreaterThanOrEqual(lo);
      expect(v, `${id} ${what}`).toBeLessThanOrEqual(hi);
    };
    within(two(by('sunset front').outline), BANDS.sunsetFront.outline, 'sunset front outline');
    expect(one(by('sunset front').apart), `${id} sunset front CIEDE2000`).toBeGreaterThanOrEqual(BANDS.sunsetFront.apart);
    within(two(by('night top').outline), BANDS.nightTop.outline, 'night top outline');
    within(two(by('night front').outline), BANDS.nightFront.outline, 'night front outline');
    for (const face of ['night top', 'night front']) expect(one(by(face).apart), `${id} ${face} CIEDE2000`).toBeGreaterThanOrEqual(BANDS.night.apart);
    within(two(by('day front').outline), BANDS.dayFront.outline, 'day front outline');
  });
});

describe('the switch as this build ships it', () => {
  it('is untouched by this file\'s mock: the real module matches types.ts\'s source', async () => {
    const real = await vi.importActual<typeof import('../src/arcade/types')>('../src/arcade/types');
    const listed = JSON.parse(/export const arcadeOffIds = (\[[^\]]*\])/.exec(readFileSync('src/arcade/types.ts', 'utf8'))![1]) as string[];
    expect([...real.arcadeOffIds]).toEqual(listed);
    expect(real.playableArcade('tall-order')).toBe(!listed.includes('tall-order'));
    // And this file did switch it on.
    const { playableArcade } = await import('../src/arcade/types');
    expect(playableArcade('tall-order')).toBe(true);
  });
});
