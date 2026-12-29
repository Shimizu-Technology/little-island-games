/**
 * splash p1.25: Flip's tail reads as a dolphin's flukes, never a round knob. The old flukes were one flattened
 * ellipsoid, so any roll of his showed an oval at the end of his tail (the #568 look check's stills and close-ups).
 * Now they are two swept lobes with a notch between them (three/pieces.ts `FLUKES`).
 *
 * - **The shape.** Two tips, one each side, swept back behind the notch, and nothing of the flukes behind the notch
 *   down his middle.
 * - **As drawn, at every pose.** Through the real camera on a phone sideways (844 × 390), his tail's silhouette above
 *   the water (flukes and their outline, everything of him behind the tail stock's end) is measured across his body's
 *   line (its width) and along it. At every pose he takes, a toss's leap tick by tick, a big splash's cheer, the round's
 *   end and resting, the tail is either seen edge-on, a slim line no wider than `THIN`, or its middle stops short of its
 *   lobes (the notch, at least `NOTCH`): never a wide shape with a round end, as the old flukes were. At the named poses (toss, rising, top, roll, dive, cheer) the
 *   widths and notch depths are printed, and where he rolls most (top, roll) the notch must show.
 * - **The budget.** Flip stays one draw; his triangles are printed with the old flukes' for comparison.
 *
 * Planted fault (fails here): the old ellipsoid flukes back.
 */
import { BufferGeometry, Mesh, Raycaster, SphereGeometry, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { merge } from '../src/arcade/kit3d/paint';
import { defaultLook } from '../src/islander/look';
import { dolphinAt, END_SECONDS, type Dolphin } from '../src/arcade/games/fruit-splash/play/dolphin';
import type { SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { BAND_HALF, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { dolphinGeometry, facets, FLIP_COLOURS, flipOutline, FLUKE_NOTCH, FLUKE_TIP, flukesGeometry, TAIL, tailLine, type TailSet } from '../src/arcade/games/fruit-splash/three/pieces';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/**
 * Edge-on, the tail is a slim line no wider than `THIN` (pt). Wider, its end is never rounded: the middle stops at least
 * `NOTCH` (pt) short of the lobes. Where he rolls most (top, roll), the notch shows at least `NOTCH_ROLLED` deep.
 */
const THIN = 9, NOTCH = 0.15, NOTCH_ROLLED = 3;
/**
 * Where it must read as two lobes (round 2: resting, the pose children see most, and the level cheer leap, as well as
 * top and roll), each lobe reaches at least `LOBE` (pt) out from his tail's line on its own side, past the stock and
 * its outline (about 2.5 pt), and the notch shows at least `NOTCH_ROLLED` deep.
 */
const LOBE = 4;
/** Today's tail before round 2 (257dab30): the flukes flat across a level stock, edge-on from the side. */
const FLAT: TailSet = { roll: 0, lift: 0 };
/** The raster's cell (pt), the band down his middle where the notch is read (pt), and where the tail begins along him. */
const CELL = 0.25, MIDDLE = 0.75, TAIL_FROM = -0.576;
const PHONE = devices.find(d => d.label === 'phone with one 48 pt cutout, left')!;

const state = (phase: 'play' | 'done', x0: number, tick: number) => ({ phase, toss: [{ x0, launch: 0 }], tick }) as unknown as SplashState;
const tossAt = (x0: number, u: number) => dolphinAt(state('play', x0, Math.round(u * 1.1 * TICKS_PER_SECOND)), 0, null, false);
const restAt = (x0: number, clock: number) => dolphinAt(state('play', x0, -9999), clock, null, false);
/**
 * The named poses of the brief and the #568 close-ups, and resting (round 2). `reads`: where the two lobes and the notch
 * must show: every one of them (the review of #690 at 9bdfd550: toss, rising and dive too, not only where he rolls
 * most, resting and the level cheer leap).
 */
const named = (x0: number): { tag: string; pose: Dolphin; reads: boolean }[] => [
  { tag: 'toss', pose: tossAt(x0, 0.16), reads: true },
  { tag: 'rising', pose: tossAt(x0, 0.25), reads: true },
  { tag: 'top', pose: tossAt(x0, 0.5), reads: true },
  { tag: 'roll (the cheer\'s first rock)', pose: dolphinAt(state('play', x0, 999), 0, 0.25, false), reads: true },
  { tag: 'dive', pose: tossAt(x0, 0.85), reads: true },
  { tag: 'cheer', pose: dolphinAt(state('play', x0, 999), 0, 0.5, false), reads: true },
  { tag: 'rest', pose: restAt(x0, 0), reads: true },
];
/** Resting through his bob and rock (2.6 s and 3.1 s), where the lobes must keep showing: every 0.1 s for 8 s. */
const resting = (x0: number) => Array.from({ length: 81 }, (_, k) => ({ tag: `resting ${(k / 10).toFixed(1)} s`, pose: restAt(x0, k / 10) }));
function everyPose(x0: number): { tag: string; pose: Dolphin }[] {
  const out: { tag: string; pose: Dolphin }[] = [];
  for (let t = 0; t <= 1.1 * TICKS_PER_SECOND; t += 2) out.push({ tag: `toss leap tick ${t}`, pose: dolphinAt(state('play', x0, t), 0, null, false) });
  for (let c = 0; c < 1; c += 0.02) out.push({ tag: `cheer ${c.toFixed(2)} s`, pose: dolphinAt(state('play', x0, 999), 0, c, false) });
  for (let k = 0; k < END_SECONDS; k += 0.04) out.push({ tag: `round's end ${k.toFixed(2)} s`, pose: dolphinAt(state('done', x0, 0), k, null, false) });
  for (let k = 0; k < 6; k += 0.2) out.push({ tag: `resting ${k.toFixed(1)} s`, pose: dolphinAt(state('play', x0, -9999), k, null, false) });
  return out;
}

type Tail = { width: number; notch: number; cells: number; up: number; down: number };
/**
 * His tail as drawn: every triangle of him wholly behind the tail stock's end, rasterised on screen where it is above
 * the water, measured in his body line's own frame on screen (`s` back along him from the stock's end, `t` across).
 */
function tailOnScreen(world: LagoonWorld, width: number, height: number, tail: TailSet = TAIL): Tail {
  world.scene.updateMatrixWorld(true);
  const g: BufferGeometry = world.flip.geometry, p = g.getAttribute('position'), m = world.flip.matrixWorld;
  const screen = (v: Vector3) => { const q = v.clone().project(world.camera); return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height }; };
  // His tail's line: the stock's, on past its end.
  const line = tailLine(tail), along = (d: number) => new Vector3(line.root.x - d * Math.cos(line.slope), line.root.y + d * Math.sin(line.slope), 0);
  const A = screen(along(0).applyMatrix4(m)), B = screen(along(0.15).applyMatrix4(m));
  const len = Math.hypot(B.x - A.x, B.y - A.y), ax = (B.x - A.x) / len, ay = (B.y - A.y) / len;
  const cells: { s: number; t: number }[] = [], seen = new Set<string>(), w = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    if (![0, 1, 2].every(k => p.getX(i + k) < TAIL_FROM)) continue;
    w.forEach((v, k) => v.fromBufferAttribute(p, i + k).applyMatrix4(m));
    if (Math.max(w[0].y, w[1].y, w[2].y) <= 0) continue;
    const s = w.map(screen), area = (s[1].x - s[0].x) * (s[2].y - s[0].y) - (s[2].x - s[0].x) * (s[1].y - s[0].y);
    if (Math.abs(area) < 1e-12) continue;
    for (let y = Math.floor(Math.min(s[0].y, s[1].y, s[2].y) / CELL); y <= Math.ceil(Math.max(s[0].y, s[1].y, s[2].y) / CELL); y++) {
      for (let x = Math.floor(Math.min(s[0].x, s[1].x, s[2].x) / CELL); x <= Math.ceil(Math.max(s[0].x, s[1].x, s[2].x) / CELL); x++) {
        const px = (x + 0.5) * CELL, py = (y + 0.5) * CELL, key = `${x},${y}`;
        if (seen.has(key)) continue;
        const b1 = ((s[1].x - px) * (s[2].y - py) - (s[2].x - px) * (s[1].y - py)) / area;
        const b2 = ((s[2].x - px) * (s[0].y - py) - (s[0].x - px) * (s[2].y - py)) / area, b3 = 1 - b1 - b2;
        if (b1 < 0 || b2 < 0 || b3 < 0 || b1 * w[0].y + b2 * w[1].y + b3 * w[2].y <= 0) continue;
        seen.add(key);
        cells.push({ s: (px - A.x) * ax + (py - A.y) * ay, t: -(px - A.x) * ay + (py - A.y) * ax });
      }
    }
  }
  if (!cells.length) return { width: 0, notch: 0, cells: 0, up: 0, down: 0 };
  const across = Math.max(...cells.map(c => Math.abs(c.t))), wide = Math.max(...cells.map(c => c.t)) - Math.min(...cells.map(c => c.t));
  const rear = (keep: (t: number) => boolean) => Math.max(-Infinity, ...cells.filter(c => keep(c.t)).map(c => c.s));
  const middle = rear(t => Math.abs(t) <= MIDDLE), lobes = rear(t => Math.abs(t) >= 0.5 * across);
  const up = Math.max(0, ...cells.map(c => -c.t)), down = Math.max(0, ...cells.map(c => c.t));
  return { width: wide, notch: Number.isFinite(middle) ? lobes - middle : lobes, cells: cells.length, up, down };
}

/** Where a pose that must read as two lobes falls short, or '' where it reads. */
const shortOf = (t: Tail) => (t.cells === 0 ? 'no tail above the water' : t.notch < NOTCH_ROLLED ? `notch ${t.notch.toFixed(1)} pt` : Math.min(t.up, t.down) < LOBE ? `lobes ${t.up.toFixed(1)} / ${t.down.toFixed(1)} pt` : '');

function survey(drawn?: BufferGeometry, tail0: TailSet = TAIL) {
  const world = new LagoonWorld(defaultLook), v = viewOf(PHONE), base = frameOn(v), knobs: string[] = [], names: { tag: string; tail: Tail; reads: boolean }[] = [], restShort: string[] = [];
  if (drawn) world.flip.geometry = drawn;
  let poses = 0, least = Infinity;
  for (const x0 of [-BAND_HALF * 0.8, 0, BAND_HALF * 0.8]) {
    for (const { tag, pose } of everyPose(x0)) {
      world.update({ ...base, flip: pose });
      const tail = tailOnScreen(world, v.width, v.height, tail0);
      poses++;
      if (tail.cells && tail.width > THIN) least = Math.min(least, tail.notch);
      if (tail.cells && tail.width > THIN && tail.notch < NOTCH) knobs.push(`x ${x0.toFixed(2)} ${tag}: ${tail.width.toFixed(1)} pt wide, notch ${tail.notch.toFixed(1)} pt`);
    }
    for (const { tag, pose } of resting(x0)) {
      world.update({ ...base, flip: pose });
      const short = shortOf(tailOnScreen(world, v.width, v.height, tail0));
      if (short) restShort.push(`x ${x0.toFixed(2)} ${tag}: ${short}`);
    }
    if (x0 !== 0) continue;
    for (const { tag, pose, reads } of named(x0)) { world.update({ ...base, flip: pose }); names.push({ tag, tail: tailOnScreen(world, v.width, v.height, tail0), reads }); }
  }
  world.dispose();
  return { poses, knobs, names, least, restShort };
}

/** The old flukes: one flattened ellipsoid, with its outline, in place of the two lobes. */
function oldFlukes(): BufferGeometry {
  const g = dolphinGeometry(FLAT), p = g.getAttribute('position'), keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) if (![0, 1, 2].every(k => p.getX(i + k) < TAIL_FROM)) keep.push(i, i + 1, i + 2);
  const kept = new BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const a = g.getAttribute(name), out = new Float32Array(keep.length * a.itemSize);
    keep.forEach((i, j) => { for (let c = 0; c < a.itemSize; c++) out[j * a.itemSize + c] = a.array[i * a.itemSize + c]; });
    kept.setAttribute(name, new (a.constructor as typeof import('three').BufferAttribute)(out, a.itemSize));
  }
  const knob = facets(new SphereGeometry(1, 10, 4).scale(0.07, 0.014, 0.16).translate(-0.63, 0.005, 0), () => FLIP_COLOURS.back);
  return merge([kept, knob, flipOutline(knob)]);
}

describe('Flip\'s flukes', () => {
  it('are two swept lobes with a notch between them', () => {
    const g = flukesGeometry(), p = g.getAttribute('position');
    let tipR = { x: 0, z: -Infinity }, tipL = { x: 0, z: Infinity }, middleRear = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      if (z > tipR.z) tipR = { x, z };
      if (z < tipL.z) tipL = { x, z };
      if (Math.abs(z) < 1e-6) middleRear = Math.min(middleRear, x);
    }
    console.log(`flukes: tips (${tipR.x.toFixed(3)}, ±${tipR.z.toFixed(3)}), notch at ${middleRear.toFixed(3)}, ${p.count / 3} triangles`);
    // Two tips, one each side, far out and swept back behind the notch.
    expect(tipR.z).toBeGreaterThan(0.15);
    expect(tipL.z).toBeLessThan(-0.15);
    expect(tipR.x).toBeCloseTo(FLUKE_TIP[0], 6);
    expect(middleRear).toBeCloseTo(FLUKE_NOTCH[0], 6);
    expect(middleRear - tipR.x).toBeGreaterThan(0.04);
    expect(middleRear - tipL.x).toBeGreaterThan(0.04);
    // Nothing of them behind the notch down his middle: a ray from behind along it meets them first at the notch.
    const ray = new Raycaster(new Vector3(-1, 0.005 + 0.004, 0), new Vector3(1, 0, 0)), hit = ray.intersectObject(new Mesh(g), false)[0];
    expect(hit?.point.x).toBeCloseTo(FLUKE_NOTCH[0], 3);
    // And they are flat: thin top to bottom, wide side to side.
    g.computeBoundingBox();
    const box = g.boundingBox!;
    expect(box.max.y - box.min.y).toBeLessThan(0.02);
    g.dispose();
  });

  it('read as flukes at every pose on a phone, never a knob, and show their notch where he rolls most', () => {
    const got = survey();
    for (const n of got.names) console.log(`phone 844×390, ${n.tag}: tail ${n.tail.width.toFixed(1)} pt wide across his line, notch ${n.tail.notch.toFixed(1)} pt, lobes ${n.tail.up.toFixed(1)} pt up and ${n.tail.down.toFixed(1)} pt down`);
    console.log(`resting through the bob, 3 places × 81 samples: ${got.restShort.length} short, e.g. ${got.restShort[0] ?? 'none'}`);
    const g = dolphinGeometry(), old = oldFlukes();
    console.log(`Flip: 1 draw, ${g.getAttribute('position').count / 3} triangles (the old flukes: ${old.getAttribute('position').count / 3})`);
    expect(g.getAttribute('position').count / 3).toBeLessThanOrEqual(old.getAttribute('position').count / 3 + 40);
    g.dispose(); old.dispose();
    console.log(`${got.poses} poses: wherever the tail shows wider than ${THIN} pt, its middle stops at least ${got.least.toFixed(2)} pt short of the lobes`);
    expect(got.poses).toBeGreaterThan(400);
    expect(got.knobs).toEqual([]);
    for (const n of got.names) {
      expect(n.tail.cells, n.tag).toBeGreaterThan(0);
      if (n.reads) { expect(n.tail.width, n.tag).toBeGreaterThan(THIN); expect(shortOf(n.tail), n.tag).toBe(''); }
    }
    expect(got.restShort).toEqual([]);
  });

  it('planted fault: today\'s flat tail (257dab30), edge-on from the side, fails resting and in the cheer', () => {
    const got = survey(dolphinGeometry(FLAT), FLAT), short = got.names.filter(n => n.reads && shortOf(n.tail)).map(n => `${n.tag}: ${shortOf(n.tail)}`);
    console.log(`flat tail: ${short.join('; ')}; resting through the bob ${got.restShort.length} short`);
    expect(short.some(s => s.startsWith('rest:'))).toBe(true);
    expect(short.some(s => s.startsWith('cheer:'))).toBe(true);
    expect(got.restShort.length).toBeGreaterThan(0);
  });

  it('planted fault: the old ellipsoid flukes show a knob', () => {
    const got = survey(oldFlukes(), FLAT);
    console.log(`old flukes: ${got.knobs.length} knob poses, e.g. ${got.knobs[0]}`);
    expect(got.knobs.length).toBeGreaterThan(0);
  });
});
