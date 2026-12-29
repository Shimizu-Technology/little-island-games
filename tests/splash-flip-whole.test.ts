/**
 * splash p1.20, World 2's look review (review-pr598-3, SHOULD-FIX "Flip is pale…"): Flip reads as one whole dolphin.
 * Looks only: no rule, seed, star, save or word changes, and his pose (play/dolphin.ts) is untouched.
 *
 * - **One piece.** What shows of him above the water, through the real camera on a 390 pt phone and the 1280 web
 *   window, is one connected shape at every pose he takes (each toss's leap tick by tick, a big splash's double spin,
 *   the round's end, resting and bobbing in the waves, and Reduce Motion's poses), at three places across the band:
 *   never a fin and a tail stock floating apart.
 * - **An edge in every sky.** Against every colour of the sky, the far islands and the water farther out than he is,
 *   under every sky, his edge keeps at least `EDGE` contrast: his slate outline (`FLIP_OUTLINE`,
 *   `FLIP_COLOURS.outline`), or where that lies close to the backdrop (the night), each of his own body colours.
 *
 * Planted faults (each fails here): only his fin and flukes drawn, the two pale shards of the World 2 still; his outline
 * drawn in his belly's colour (the pale belly lost against the pale day sky).
 */
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { dolphinAt, END_SECONDS, FLIP_Z, type Dolphin } from '../src/arcade/games/fruit-splash/play/dolphin';
import type { SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { BAND_HALF, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { dolphinGeometry, FLIP_COLOURS, FLIP_OUTLINE } from '../src/arcade/games/fruit-splash/three/pieces';
import { LAGOON_SKIES } from '../src/arcade/games/fruit-splash/three/sky';
import { timesOfDay } from '../src/home/atmosphere';
import { contrast, rgb, type Rgb } from './helpers/crossing-colour';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The least contrast his edge keeps against anything behind him. */
const EDGE = 1.8;
/** The grid his shape is sampled on, in points, and the least piece counted: a sampled sliver at a thin tip is no piece. */
const CELL = 0.5, PIECE_PT2 = 1;

const state = (phase: 'play' | 'done', x0: number | null, tick: number) => ({ phase, toss: x0 === null ? [] : [{ x0, launch: 0 }], tick }) as unknown as SplashState;
/** Every pose Flip takes at a place across the band. */
function everyPose(x0: number): { tag: string; pose: Dolphin }[] {
  const out: { tag: string; pose: Dolphin }[] = [];
  for (let t = 0; t <= 1.1 * TICKS_PER_SECOND; t++) out.push({ tag: `toss leap tick ${t}`, pose: dolphinAt(state('play', x0, t), 0, null, false) });
  for (let c = 0; c < 1; c += 0.02) out.push({ tag: `big splash ${c.toFixed(2)} s`, pose: dolphinAt(state('play', x0, 999), 0, c, false) });
  for (let k = 0; k < END_SECONDS; k += 0.04) out.push({ tag: `round's end ${k.toFixed(2)} s`, pose: dolphinAt(state('done', x0, 0), k, null, false) });
  for (let k = 0; k < 8; k += 0.1) out.push({ tag: `resting ${k.toFixed(1)} s`, pose: dolphinAt(state('play', null, 0), k, null, false) });
  out.push({ tag: 'Reduce Motion resting', pose: dolphinAt(state('play', null, 0), 3, null, true) }, { tag: 'Reduce Motion round\'s end', pose: dolphinAt(state('done', x0, 0), 3, null, true) });
  return out;
}

/**
 * How many separate pieces of him show above the water: every triangle of his mesh sampled on a `CELL` grid on screen,
 * a sample kept where the point of the triangle under it is above the water's surface (his material clips the rest),
 * then the kept cells joined to their neighbours, corners included; a piece under `PIECE_PT2` is a sampled sliver.
 */
function piecesShowing(world: LagoonWorld, width: number, height: number): number {
  world.scene.updateMatrixWorld(true);
  const g: BufferGeometry = world.flip.geometry, p = g.getAttribute('position'), m = world.flip.matrixWorld, cells = new Set<number>();
  const W = Math.ceil(width / CELL), w = [new Vector3(), new Vector3(), new Vector3()];
  for (let t = 0; t < p.count; t += 3) {
    w.forEach((v, k) => v.fromBufferAttribute(p, t + k).applyMatrix4(m));
    if (Math.max(w[0].y, w[1].y, w[2].y) <= 0) continue;
    const s = w.map(v => { const q = v.clone().project(world.camera); return { x: ((q.x + 1) / 2) * width / CELL, y: ((1 - q.y) / 2) * height / CELL }; });
    const area = (s[1].x - s[0].x) * (s[2].y - s[0].y) - (s[2].x - s[0].x) * (s[1].y - s[0].y);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.floor(Math.min(s[0].y, s[1].y, s[2].y)); y <= Math.ceil(Math.max(s[0].y, s[1].y, s[2].y)); y++) {
      for (let x = Math.floor(Math.min(s[0].x, s[1].x, s[2].x)); x <= Math.ceil(Math.max(s[0].x, s[1].x, s[2].x)); x++) {
        const px = x + 0.5, py = y + 0.5;
        const b1 = ((s[1].x - px) * (s[2].y - py) - (s[2].x - px) * (s[1].y - py)) / area;
        const b2 = ((s[2].x - px) * (s[0].y - py) - (s[0].x - px) * (s[2].y - py)) / area, b3 = 1 - b1 - b2;
        if (b1 < 0 || b2 < 0 || b3 < 0) continue;
        if (b1 * w[0].y + b2 * w[1].y + b3 * w[2].y <= 0) continue;
        cells.add(y * W + x);
      }
    }
  }
  let pieces = 0;
  const seen = new Set<number>();
  for (const c of cells) {
    if (seen.has(c)) continue;
    const stack = [c];
    let size = 0;
    seen.add(c);
    while (stack.length) {
      const k = stack.pop()!;
      size++;
      for (const dy of [-W, 0, W]) for (const dx of [-1, 0, 1]) { const n = k + dy + dx; if (cells.has(n) && !seen.has(n)) { seen.add(n); stack.push(n); } }
    }
    if (size * CELL * CELL >= PIECE_PT2) pieces++;
  }
  return pieces;
}

/** The most pieces of him showing at any pose, on the 390 phone and the 1280 web window, at three places across the band. */
function mostPieces(drawn?: BufferGeometry) {
  const world = new LagoonWorld(defaultLook), worst = { pieces: 0, where: '' };
  if (drawn) world.flip.geometry = drawn;
  let poses = 0;
  for (const d of devices.filter(x => ['narrow web window', 'web, 1280 wide'].includes(x.label))) {
    const v = viewOf(d), base = frameOn(v);
    for (const x0 of [-BAND_HALF * 0.8, 0, BAND_HALF * 0.8]) for (const { tag, pose } of everyPose(x0)) {
      world.update({ ...base, flip: pose });
      const n = piecesShowing(world, v.width, v.height);
      poses++;
      if (n > worst.pieces) Object.assign(worst, { pieces: n, where: `${d.label}, x ${x0.toFixed(2)}, ${tag}` });
    }
  }
  world.dispose();
  return { ...worst, poses };
}

/** His edge's least contrast against everything behind him under each sky: the better of his outline and his body's colours. */
function edgeFigures(outline: string = FLIP_COLOURS.outline) {
  const tint = (c: string, by: string): Rgb => { const a = rgb(c), b = rgb(by); return [a[0] * b[0], a[1] * b[1], a[2] * b[2]]; };
  const out: Record<string, { least: number; at: string }> = {};
  for (const sky of timesOfDay) {
    // The water behind him is farther out than he is: the steps reaching past his depth.
    const L = LAGOON_SKIES[sky], behind = [...L.sky.map(([, c]) => c), ...L.water.filter(([upTo]) => upTo > -FLIP_Z).map(([, c]) => c), ...L.isle, L.reef];
    const edge = tint(outline, L.flip), body = [FLIP_COLOURS.back, FLIP_COLOURS.flank, FLIP_COLOURS.belly].map(c => tint(c, L.flip));
    out[sky] = { least: Infinity, at: '' };
    for (const c of behind) {
      const b = rgb(c), e = Math.max(contrast(edge, b), Math.min(...body.map(x => contrast(x, b))));
      if (e < out[sky].least) out[sky] = { least: e, at: c };
    }
  }
  return out;
}

describe('Flip reads as one whole dolphin', () => {
  it('shows as one connected shape above the water at every pose he takes, on a phone and the web', () => {
    const worst = mostPieces();
    console.log('Flip, most pieces showing:', worst);
    expect(worst.poses).toBeGreaterThan(1000);
    expect(worst.pieces, worst.where).toBe(1);
  });

  it('keeps an edge against the sky, water and islands under every sky', () => {
    const figures = edgeFigures();
    console.log('Flip\'s edge, least contrast by sky:', figures);
    for (const [sky, f] of Object.entries(figures)) expect(f.least, `${sky} against ${f.at}`).toBeGreaterThanOrEqual(EDGE);
    expect(FLIP_OUTLINE).toBeGreaterThan(0);
    // The outline is part of his one mesh.
    const g = dolphinGeometry(), col = g.getAttribute('color'), o = rgb(FLIP_COLOURS.outline);
    let rim = 0;
    for (let i = 0; i < col.count; i++) if (Math.abs(col.getX(i) - o[0]) + Math.abs(col.getY(i) - o[1]) + Math.abs(col.getZ(i) - o[2]) < 1e-4) rim++;
    expect(rim).toBeGreaterThan(300);
    g.dispose();
  });

  it('fails when only his fin and his flukes are drawn, two pale shards (planted fault, checked here)', () => {
    const g = dolphinGeometry().toNonIndexed(), p = g.getAttribute('position'), keep: number[] = [];
    for (let t = 0; t < p.count; t += 3) {
      const ok = [0, 1, 2].every(k => p.getY(t + k) > 0.125 || p.getX(t + k) < -0.55);
      if (ok) for (let k = 0; k < 3; k++) keep.push(p.getX(t + k), p.getY(t + k), p.getZ(t + k));
    }
    const shards = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(keep, 3));
    expect(mostPieces(shards).pieces).toBeGreaterThan(1);
  });

  it('fails when his outline is drawn in his belly\'s colour (planted fault, checked here)', () => {
    expect(edgeFigures(FLIP_COLOURS.belly).day.least).toBeLessThan(EDGE);
  });
});
