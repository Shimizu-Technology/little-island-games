/**
 * splash p1.20 follow-up (issue #622, the home thread's gate review of the 6c trial stills): two Fruit Splash look
 * faults, and every fruit checked as a set without its colour. Looks only: no rule, seed, star, save or word changes.
 *
 * - **The mango reads as a mango.** Seen from the front it is a lopsided egg leaning off true, not a ball: its long axis
 *   at least `MANGO_LONG` times its short one, fuller on one side than the other by at least `MANGO_LOPSIDED`, and its
 *   stalk end off-centre. Every other look stays round. (Its drawn size against the cut circle, at most 0.025 H inside
 *   at its worst single edge and 0.01 H outside: tests/splash-3d-view, as spec-fruit-splash.md line 83 (revision
 *   22d95d1f, approved) rules.)
 * - **Clean markings (splash p1.20 second review).** Every colour edge on a fruit's body runs along the body's grid, so
 *   no papaya or mango shoulder and no mango blush is a sawtooth: each quad of the grid is one colour. The star apple's
 *   calyx lies raised on the skin, every point of it at or above the skin, its tips joined. The lime's nub faces the
 *   camera at every spin a fruit takes in flight, and Reduce Motion's none. Every part's ink outline closes: wherever
 *   two corners meet at one point they share one normal, so the inflated ink has no cracks or dark horns. A raised
 *   patch's ink (lime pits and nub patch, star apple calyx) and a leaf's (the mango's and the lime's) lie flush with the
 *   body's, so on the fruit's edge, a leaf turned edge-on included, they add no dark tick or second stroke outside the
 *   outline.
 * - **Every fruit reads without its colour.** In grey, each look carries a marking (papaya ribs, mango blush, star
 *   apple calyx, lime pits) at least `GREY_MARK`:1 from its own skin over at least `GREY_AREA` of it, and the star
 *   apple's plain skin is darker than every other look's by at least `GREY_DARKEST`:1. The pictures are the proof that
 *   matters: little-island-games-artifacts/v4/splash-p1.20/look/ (390 × 844, in colour and in grey).
 * - **The Islander stands on the sand.** On every view-seam device (phones and iPads) and in every wardrobe choice, the
 *   contact shadow lies at the soles, a hair above the sandbar's flat top and inside it, so the Islander never seems to
 *   float. Under every sky and weather the seat is the same, and the shadow shows on the lit sand.
 *
 * Planted faults (each fails here): the sandbar dropped back below the feet (the 6c fault); a round mango; a shoulder
 * cut through the grid's rings (the old sawtooth); a stalk with flat caps (the old horns); a nub on the lime's side; patches inked a full
 * `INK` out from their own lift (the ticks on the lime's edge); a leaf inked the same way (the mango leaf's second stroke).
 */
import { Box3, Color, CylinderGeometry, Euler, Mesh, Vector3, type BufferGeometry, type MeshBasicMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { LagoonWorld, SHADOW_R } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import {
  BODY_GRID, facets, FLUSH, FRUIT_LOOKS, FRUIT_PARTS, fruitGeometry, INK, LIME_NUB, LIME_NUB_COLOURS, LIME_PIT, MANGO, SHORE_TOP, skinAt, SKINS,
} from '../src/arcade/games/fruit-splash/three/pieces';
import { weatherPieces } from '../src/arcade/games/fruit-splash/three/sky';
import { contrast, faces, laid, lightOn, lit, luminance, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { everyLook, frameOn } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The bars. */
const MANGO_LONG = 1.1, MANGO_LOPSIDED = 0.03, ROUND = 1.03, GREY_MARK = 2, GREY_AREA = 0.03, GREY_DARKEST = 1.5;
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
// Clean markings

/** The body's faces: the first ones of a built fruit, one sphere of the body's grid (two pole fans, the rest in quads). */
const BODY_FACES = BODY_GRID.strips * 2 + (BODY_GRID.rings - 2) * BODY_GRID.strips * 2;
/** A built fruit's points as its body was made: the mango's lean undone. */
const unleaned = (look: number, v: Vector3) => (look === 1 ? v.applyAxisAngle(new Vector3(0, 0, 1), -MANGO.lean) : v);

/** Each quad of a body's grid (its ring, its strip) and the colours its faces take: more than one is a sawtooth. */
function gridColours(look: number, g: BufferGeometry = fruitGeometry(look)) {
  const p = g.getAttribute('position'), c = g.getAttribute('color'), by = new Map<string, Set<string>>(), v = new Vector3();
  for (let f = 0; f < BODY_FACES; f++) {
    let ring = Infinity; const mid = new Vector3();
    for (let k = 0; k < 3; k++) {
      unleaned(look, v.fromBufferAttribute(p, f * 3 + k)).normalize();
      ring = Math.min(ring, Math.round((Math.acos(Math.max(-1, Math.min(1, v.y))) / Math.PI) * BODY_GRID.rings * 1000) / 1000);
      mid.add(v);
    }
    const strip = Math.floor(((Math.atan2(mid.z, mid.x) / (2 * Math.PI)) * BODY_GRID.strips + BODY_GRID.strips) % BODY_GRID.strips);
    const key = `${Math.floor(ring)}:${strip}`, colour = [c.getX(f * 3), c.getY(f * 3), c.getZ(f * 3)].map(x => x.toFixed(3)).join();
    by.set(key, (by.get(key) ?? new Set()).add(colour));
  }
  return { quads: by.size, mixed: [...by].filter(([, s]) => s.size > 1).map(([k]) => k) };
}

/** How far two corners at one point part when inflated into ink: `INK` times the gap between their normals. */
function inkCrack(g: BufferGeometry): number {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = new Map<string, Vector3>(), m = new Vector3();
  let worst = 0;
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map(x => x.toFixed(4)).join();
    m.fromBufferAttribute(n, i);
    const seen = at.get(key);
    if (seen) worst = Math.max(worst, INK * seen.distanceTo(m));
    else at.set(key, m.clone());
  }
  return worst;
}
/** The widest an ink crack may open: a fiftieth of the ink. */
const CRACK = INK / 50;

/** The spins a fruit takes: about 2.2 radians each way in a flight, and Reduce Motion's none. */
const FLIGHT_SPINS = [0, ...Array.from({ length: 91 }, (_, k) => -2.25 + k * 0.05)];
/** How squarely the nub faces the camera at its worst spin (the z of its direction, tumbled as the lagoon tumbles a fruit). */
const nubFacing = (at: Vector3) => Math.min(...FLIGHT_SPINS.map(s => at.clone().applyEuler(new Euler(0.3, s * 0.6, s)).z));
/** The least the nub must face the camera: turned no further than about 80° from it. */
const NUB_FACES = 0.15;

describe('every marking is clean', () => {
  it('keeps every colour edge on a body along its grid, so no shoulder or blush is a sawtooth', () => {
    for (let k = 0; k < FRUIT_LOOKS; k++) {
      const got = gridColours(k);
      expect(got.quads, `fruit ${k}`).toBe(BODY_GRID.rings * BODY_GRID.strips);
      expect(got.mixed, `fruit ${k}`).toEqual([]);
    }
  });

  it('planted fault: a shoulder cut between the rings fails as a sawtooth', () => {
    const g = fruitGeometry(0), p = g.getAttribute('position'), v = new Vector3(), green = new Color('#9DBF3A'), c = g.getAttribute('color');
    for (let f = 0; f < BODY_FACES; f++) {
      v.set(0, 0, 0);
      for (let k = 0; k < 3; k++) v.add(new Vector3().fromBufferAttribute(p, f * 3 + k));
      // The shoulder's green taken lower, cut between the two triangles of each quad from ring 5 to ring 6 (their
      // middles at heights 0.485 and 0.429), as the old shoulders were.
      if (v.y / 3 > 0.457) for (let k = 0; k < 3; k++) c.setXYZ(f * 3 + k, green.r, green.g, green.b);
    }
    expect(gridColours(0, g).mixed.length).toBeGreaterThan(0);
  });

  it('lays the star apple\'s calyx on its skin: every corner, edge and middle at or above the skin', () => {
    const g = fruitGeometry(2), p = g.getAttribute('position'), c = g.getAttribute('color'), calyx = new Color(FRUIT_PARTS.calyx), q = [0, 1, 2].map(() => new Vector3());
    let faces = 0, lowest = Infinity;
    for (let f = BODY_FACES; f * 3 < p.count; f++) {
      if (Math.abs(c.getX(f * 3) - calyx.r) > 1e-3 || Math.abs(c.getY(f * 3) - calyx.g) > 1e-3) continue;
      faces++;
      q.forEach((v, k) => v.fromBufferAttribute(p, f * 3 + k));
      const probes = [...q, ...q.map((v, k) => v.clone().add(q[(k + 1) % 3]).multiplyScalar(0.5)), q[0].clone().add(q[1]).add(q[2]).divideScalar(3)];
      for (const at of probes) lowest = Math.min(lowest, at.length() - skinAt(2, at));
    }
    console.log(`the calyx: ${faces} faces, its lowest point ${lowest.toFixed(4)} above the skin`);
    expect(faces).toBeGreaterThan(100);
    expect(lowest).toBeGreaterThan(0);
  });

  it('turns the lime\'s nub toward the camera at every spin of a flight, and with none', () => {
    const facing = nubFacing(LIME_NUB);
    console.log(`the lime's nub faces the camera at least ${facing.toFixed(3)} (its z) at its worst spin`);
    expect(facing).toBeGreaterThanOrEqual(NUB_FACES);
  });

  it('planted fault: a nub on the lime\'s side or underneath fails the camera check', () => {
    expect(nubFacing(new Vector3(1, 0, 0))).toBeLessThan(NUB_FACES);
    expect(nubFacing(new Vector3(0, -1, 0))).toBeLessThan(NUB_FACES);
  });

  it('closes every part\'s ink outline: corners at one point share one normal, on every look', () => {
    const report: Record<string, string> = {};
    for (let k = 0; k < FRUIT_LOOKS; k++) {
      const g = fruitGeometry(k), crack = inkCrack(g);
      g.dispose();
      report[`fruit ${k}`] = crack.toExponential(2);
      expect(crack, `fruit ${k}`).toBeLessThanOrEqual(CRACK);
    }
    console.log('the widest ink crack on each look (radius 1):', report);
  });

  /** How far a raised patch's ink reaches past the skin plus `INK`, at its worst point, its normals stretched by `stretch`. */
  function patchInkPast(stretch = 1) {
    const patch = [FRUIT_PARTS.calyx, LIME_PIT.dark, LIME_PIT.rim, LIME_NUB_COLOURS.patch].map(h => new Color(h));
    let worst = -Infinity, count = 0;
    for (const look of [2, 3]) {
      const g = fruitGeometry(look), p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color'), q = new Vector3(), m = new Vector3();
      for (let i = BODY_FACES * 3; i < p.count; i++) {
        if (!patch.some(h => Math.abs(c.getX(i) - h.r) + Math.abs(c.getY(i) - h.g) + Math.abs(c.getZ(i) - h.b) < 3e-3)) continue;
        count++;
        q.fromBufferAttribute(p, i).addScaledVector(m.fromBufferAttribute(n, i), INK * stretch);
        worst = Math.max(worst, q.length() - skinAt(look, q) - INK);
      }
      g.dispose();
    }
    return { worst, count };
  }

  it('lays a raised patch\'s ink flush with the body\'s, so the fruit\'s edge has no dark ticks', () => {
    const got = patchInkPast();
    console.log(`raised patches: ${got.count} corners, their ink at most ${got.worst.toFixed(4)} past the skin plus the ink`);
    expect(got.count).toBeGreaterThan(1000);
    expect(got.worst).toBeLessThanOrEqual(0.002);
  });

  it('planted fault: patches inked a full INK out from their own lift stand past the outline', () => {
    expect(patchInkPast(1 / FLUSH).worst).toBeGreaterThan(0.002);
  });

  /** How far a leaf's ink reaches past the skin plus `INK`, at its worst corner (the mango's and the lime's), its normals stretched by `stretch`. */
  function leafInkPast(stretch = 1) {
    const leaf = [FRUIT_PARTS.leaf, FRUIT_PARTS.rib, FRUIT_PARTS.limeLeaf, FRUIT_PARTS.limeRib].map(h => new Color(h));
    let worst = -Infinity, count = 0;
    for (const look of [1, 3]) {
      const g = fruitGeometry(look), p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color'), q = new Vector3(), m = new Vector3();
      for (let i = BODY_FACES * 3; i < p.count; i++) {
        if (!leaf.some(h => Math.abs(c.getX(i) - h.r) + Math.abs(c.getY(i) - h.g) + Math.abs(c.getZ(i) - h.b) < 3e-3)) continue;
        count++;
        q.fromBufferAttribute(p, i).addScaledVector(m.fromBufferAttribute(n, i), INK * stretch);
        worst = Math.max(worst, q.length() - skinAt(look, q) - INK);
      }
      g.dispose();
    }
    return { worst, count };
  }

  it('lays a leaf\'s ink flush with the body\'s, so a leaf turned edge-on draws no second stroke past the outline', () => {
    const got = leafInkPast();
    console.log(`leaves: ${got.count} corners, their ink at most ${got.worst.toFixed(4)} past the skin plus the ink`);
    expect(got.count).toBeGreaterThan(100);
    expect(got.worst).toBeLessThanOrEqual(0.002);
  });

  it('planted fault: a leaf inked a full INK out from its own lift (the mango\'s second stroke) stands past the outline', () => {
    expect(leafInkPast(1 / FLUSH).worst).toBeGreaterThan(0.002);
  });

  it('planted fault: a stalk with flat caps (the old horns) opens a crack in its ink', () => {
    const stalk = facets(new CylinderGeometry(0.05, 0.07, 0.14, 6), () => FRUIT_PARTS.stalk);
    expect(inkCrack(stalk)).toBeGreaterThan(CRACK);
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
