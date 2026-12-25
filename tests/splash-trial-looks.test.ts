/**
 * splash p1.20 follow-up (issue #622, the home thread's gate review of the 6c trial stills): two Fruit Splash look
 * faults, and every fruit checked as a set without its colour. Looks only: no rule, seed, star, save or word changes.
 *
 * - **The mango reads as a mango.** Seen from the front it is a lopsided egg leaning off true, not a ball: its long axis
 *   at least `MANGO_LONG` times its short one, fuller on one side than the other by at least `MANGO_LOPSIDED`, and its
 *   stalk end off-centre. Every other look stays round. (Its drawn size against the cut circle: tests/splash-3d-view.)
 * - **Every fruit reads without its colour.** In grey, each look carries a marking (papaya ribs, mango blush, star
 *   apple calyx, lime pits) at least `GREY_MARK`:1 from its own skin over at least `GREY_AREA` of it, and the star
 *   apple's plain skin is darker than every other look's by at least `GREY_DARKEST`:1. The pictures are the proof that
 *   matters: little-island-games-artifacts/v4/splash-p1.20/look/ (390 × 844, in colour and in grey).
 * - **The Islander stands on the sand.** On every view-seam device (phones and iPads) and in every wardrobe choice, the
 *   contact shadow lies at the soles, a hair above the sandbar's flat top and inside it, so the Islander never seems to
 *   float. Under every sky and weather the seat is the same, and the shadow shows on the lit sand.
 *
 * Planted faults (each fails here): the sandbar dropped back below the feet (the 6c fault); a round mango.
 */
import { Box3, Mesh, Vector3, type MeshBasicMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { LagoonWorld, SHADOW_R } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { FRUIT_LOOKS, fruitGeometry, MANGO, SHORE_TOP, SKINS } from '../src/arcade/games/fruit-splash/three/pieces';
import { weatherPieces } from '../src/arcade/games/fruit-splash/three/sky';
import { contrast, faces, laid, lightOn, lit, luminance, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { everyLook, frameOn } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The bars. */
const MANGO_LONG = 1.15, MANGO_LOPSIDED = 0.04, ROUND = 1.03, GREY_MARK = 2, GREY_AREA = 0.03, GREY_DARKEST = 1.5;
/** How close the shadow lies to the soles and the sand's top, as a fraction of the Islander's height. */
const SEAT = 0.01;
/** The least contrast of the shadow laid on the lit sand, so it shows. */
const SHADOW_SHOWS = 1.25;
const MANGO_LOOK = 1;

// ---------------------------------------------------------------------------------------------------------------------
// The mango's shape

/** A look's outline seen from the front (its points on x, y): its long and short half-axes and how lopsided it is. */
function outline(look: number) {
  const g = fruitGeometry(look), p = g.getAttribute('position'), pts: [number, number][] = [];
  for (let i = 0; i < p.count; i++) pts.push([p.getX(i), p.getY(i)]);
  g.dispose();
  // Its long axis: the direction its points reach farthest across, tried every degree.
  let best = { long: 0, short: Infinity, angle: 0 };
  for (let deg = 0; deg < 180; deg++) {
    const a = (deg * Math.PI) / 180, u = [Math.cos(a), Math.sin(a)], w = [-u[1], u[0]];
    const along = pts.map(([x, y]) => x * u[0] + y * u[1]), across = pts.map(([x, y]) => x * w[0] + y * w[1]);
    const long = (Math.max(...along) - Math.min(...along)) / 2, short = (Math.max(...across) - Math.min(...across)) / 2;
    if (long / short > best.long / best.short) best = { long, short, angle: a };
  }
  const w = [-Math.sin(best.angle), Math.cos(best.angle)], across = pts.map(([x, y]) => x * w[0] + y * w[1]);
  return { ...best, lopsided: Math.abs(Math.max(...across) + Math.min(...across)) / 2 };
}

describe('the mango reads as a mango', () => {
  it('is a lopsided egg leaning off true, its stalk end off-centre, and every other look stays round', () => {
    const report: Record<string, string> = {};
    for (let k = 0; k < FRUIT_LOOKS; k++) {
      const o = outline(k);
      report[`fruit ${k}`] = `${(o.long / o.short).toFixed(3)} long to short, ${o.lopsided.toFixed(3)} lopsided, long axis ${((o.angle * 180) / Math.PI).toFixed(0)}°`;
      if (k === MANGO_LOOK) {
        expect(o.long / o.short).toBeGreaterThanOrEqual(MANGO_LONG);
        expect(o.lopsided).toBeGreaterThanOrEqual(MANGO_LOPSIDED);
        // Leaning: its stalk end (+y as built) is turned off the vertical, so its stalk sits to one side.
        expect(Math.abs(MANGO.lean)).toBeGreaterThan(0.2);
      } else expect(o.long / o.short, `fruit ${k}`).toBeLessThanOrEqual(ROUND);
    }
    console.log('each fruit look\'s outline, seen from the front:', report);
  });

  it('planted fault: a round mango fails the shape bar', () => {
    const o = outline(0); // the papaya: a ball
    expect(o.long / o.short).toBeLessThan(MANGO_LONG);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The set in grey

/** A look's colours by the share of its surface each covers. */
function coverage(look: number): { colour: Rgb; share: number }[] {
  const g = fruitGeometry(look), all = faces(g), total = all.reduce((s, f) => s + f.area, 0), by = new Map<string, { colour: Rgb; share: number }>();
  g.dispose();
  for (const f of all) {
    const key = f.color.map(v => v.toFixed(3)).join(), seen = by.get(key);
    if (seen) seen.share += f.area / total;
    else by.set(key, { colour: f.color, share: f.area / total });
  }
  return [...by.values()].sort((a, b) => b.share - a.share);
}

describe('every fruit reads without its colour', () => {
  it('gives each look a grey marking on its own skin, and the star apple the darkest skin', () => {
    const report: Record<string, string> = {};
    for (let k = 0; k < FRUIT_LOOKS; k++) {
      const skin = rgb(SKINS[k]), marks = coverage(k).filter(c => c.share >= GREY_AREA && contrast(c.colour, skin) >= GREY_MARK);
      report[`fruit ${k}`] = marks.map(m => `${(m.share * 100).toFixed(1)}% at ${contrast(m.colour, skin).toFixed(2)}:1`).join(', ');
      expect(marks.length, `fruit ${k}`).toBeGreaterThan(0);
    }
    // The star apple (look 2) is the dark one, plain beside the others' markings.
    const dark = luminance(rgb(SKINS[2]));
    for (let k = 0; k < FRUIT_LOOKS; k++) if (k !== 2) expect((luminance(rgb(SKINS[k])) + 0.05) / (dark + 0.05), `fruit ${k}`).toBeGreaterThanOrEqual(GREY_DARKEST);
    console.log('each look\'s marking in grey (share of its surface, contrast with its skin):', report);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The Islander on the sand

/** Every view-seam device with its own frame, once. */
const views = (() => {
  const seen = new Set<string>();
  return devices.filter(d => { const f = frameOn(viewOf(d)), k = JSON.stringify([f.camera, f.islander, f.basket]); return !seen.has(k) && !!seen.add(k); });
})();

/** Where the Islander, its shadow and the sandbar are, in the world, and anything wrong with the seat. */
function seat(world: LagoonWorld): { faults: string[]; tall: number; gap: number; soles: number; shadowY: number; shoreY: number } {
  const rig = world.islander, shadow = rig.shadow, shore = world.shore, body = new Box3(), part = new Box3();
  world.islanderRoot.updateMatrixWorld(true);
  shore.updateMatrixWorld(true);
  rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh && m !== shadow && m.visible) body.union(part.setFromObject(m, true)); });
  const at = new Vector3().setFromMatrixPosition(shadow.matrixWorld), scale = new Vector3().setFromMatrixScale(shadow.matrixWorld);
  const tall = body.max.y - body.min.y, r = SHADOW_R * scale.x, top = shore.position.y, faults: string[] = [];
  const gap = at.y - top, soles = Math.abs(at.y - body.min.y);
  if (gap <= 0) faults.push(`shadow under the sand by ${(-gap).toFixed(4)}`);
  if (gap > SEAT * tall) faults.push(`shadow ${(gap / tall).toFixed(3)} of the Islander's height above the sand`);
  if (soles > SEAT * tall) faults.push(`shadow ${(soles / tall).toFixed(3)} of the Islander's height from the soles`);
  // The flat top reaches past the shadow every way.
  const half = { x: (SHORE_TOP / 2) * shore.scale.x, z: (SHORE_TOP / 2) * shore.scale.z };
  if (Math.abs(at.x - shore.position.x) + r > half.x || Math.abs(at.z - shore.position.z) + r > half.z) faults.push('shadow past the sand\'s top');
  return { faults, tall, gap: gap / tall, soles: soles / tall, shadowY: at.y, shoreY: top };
}

describe('the Islander stands on the sand', () => {
  it('lies the shadow at the soles, on the sandbar\'s flat top, for every wardrobe choice on every device', () => {
    const world = new LagoonWorld(defaultLook), worst = { gap: 0, soles: 0, where: '' };
    expect(views.length).toBeGreaterThanOrEqual(12);
    expect(views.some(d => /iPad/.test(d.label)) && views.some(d => /phone/.test(d.label))).toBe(true);
    for (const look of everyLook()) {
      world.setLook(look);
      for (const d of views) {
        world.update(frameOn(viewOf(d)));
        const s = seat(world), tag = `${d.label}, ${JSON.stringify(look)}`;
        expect(s.faults, tag).toEqual([]);
        if (s.gap > worst.gap) Object.assign(worst, { gap: s.gap, where: tag });
        worst.soles = Math.max(worst.soles, s.soles);
      }
    }
    console.log('the shadow\'s seat, worst over every look and device (fractions of the Islander\'s height):', worst);
    world.dispose();
  });

  it('keeps the same seat under every sky and weather, and the shadow shows on the lit sand', () => {
    const world = new LagoonWorld(defaultLook), report: Record<string, string> = {};
    const shade = rgb(`#${(world.islander.shadow.material as MeshBasicMaterial).color.getHexString()}`), alpha = (world.islander.shadow.material as MeshBasicMaterial).opacity;
    for (const d of [devices.find(x => x.label === 'narrow web window')!, devices.find(x => x.label === 'iPad mini sideways, text 1')!]) {
      const v = viewOf(d), base = frameOn(v);
      world.update(base);
      const day = seat(world);
      for (const sky of timesOfDay) for (const weather of weatherKinds) {
        world.update({ ...base, sky, weather, weatherPieces: weatherPieces(weather, 1, v.camera, false) });
        const s = seat(world), tag = `${d.label}, ${sky}, ${weather}`;
        expect(s.faults, tag).toEqual([]);
        expect(s.shadowY, tag).toBeCloseTo(day.shadowY, 9);
        expect(s.shoreY, tag).toBeCloseTo(day.shoreY, 9);
        // The sand's flat top as the sky's lamps light it, and the shadow laid over it.
        const sand = lit('#F1DDB0', lightOn(world.scene)), under = laid(shade, sand, alpha), c = contrast(sand, under);
        report[`${sky}, ${weather}`] = `${c.toFixed(2)}:1`;
        expect(c, tag).toBeGreaterThanOrEqual(SHADOW_SHOWS);
      }
    }
    console.log('the shadow on the lit sand, per sky and weather:', report);
    world.dispose();
  });

  it('planted fault: the sandbar dropped back below the feet (the 6c look) fails the seat', () => {
    const world = new LagoonWorld(defaultLook);
    world.update(frameOn(viewOf(devices.find(x => x.label === 'web, 1280 wide')!)));
    const s = seat(world);
    expect(s.faults).toEqual([]);
    world.shore.position.y -= 0.05 * s.tall;
    expect(seat(world).faults.length).toBeGreaterThan(0);
    world.dispose();
  });
});
