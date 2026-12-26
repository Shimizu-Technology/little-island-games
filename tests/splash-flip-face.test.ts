/**
 * splash p1.20, the home thread's review of the gate stills (H1): Flip's face, seen through his whole motion. Looks
 * only: no rule, seed, star, save or word changes, and his pose (play/dolphin.ts) is untouched.
 *
 * - **Seated on his skin.** Every corner of his eyes, glints and smiles lies on his body, a hair off its facets
 *   (`FLIP_FACE_LIFT`; the glint is part of the eye's own patch): nothing floats above the beak or beside the jaw.
 * - **Hidden on his far side.** Through the real camera on phones, an iPad and the web, at every pose he takes (each
 *   toss's leap tick by tick, a big splash's double spin, the round's end leaping again and again, resting in the waves,
 *   and Reduce Motion's poses), at three places across the band, every face mark turned away from the camera is behind
 *   his body. With marks seated, nothing of his far side can show past his outline but the lift: 0.08% of his length,
 *   about a fifth of a point at 1280 × 800.
 *
 * Planted faults (each fails here): his old face, eyes as balls set off his skin and a smile ring standing out beside
 * his beak (the 1280 × 800 still where the far eye showed under his jaw).
 */
import { BufferGeometry, Color, Matrix4, Mesh, Raycaster, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { merge } from '../src/arcade/kit3d/paint';
import { dolphinAt, END_SECONDS, type Dolphin } from '../src/arcade/games/fruit-splash/play/dolphin';
import type { SplashState } from '../src/arcade/games/fruit-splash/splash/engine';
import { BAND_HALF, TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { LagoonWorld } from '../src/arcade/games/fruit-splash/three/LagoonWorld';
import { dolphinGeometry, facets, FLIP_COLOURS, FLIP_FACE_LIFT, flipBodyGeometry } from '../src/arcade/games/fruit-splash/three/pieces';
import { devices, viewOf } from './helpers/splash-devices';
import { frameOn } from './helpers/splash-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** How far a face mark turned away from the camera may face away before it must be hidden (cosine). */
const AWAY = 0.05;
const FACE = [FLIP_COLOURS.eye, FLIP_COLOURS.glint].map(h => new Color(h));

/** A geometry's face-mark corners (eye, glint and smile colours), each with its outward normal, its position kept once. */
function marksOf(g: BufferGeometry): { p: Vector3; n: Vector3 }[] {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color'), out = new Map<string, { p: Vector3; n: Vector3 }>();
  for (let i = 0; i < p.count; i++) {
    if (!FACE.some(h => Math.abs(c.getX(i) - h.r) + Math.abs(c.getY(i) - h.g) + Math.abs(c.getZ(i) - h.b) < 3e-3)) continue;
    const q = new Vector3().fromBufferAttribute(p, i), key = [q.x, q.y, q.z].map(v => v.toFixed(5)).join();
    if (!out.has(key)) out.set(key, { p: q, n: new Vector3().fromBufferAttribute(n, i).normalize() });
  }
  return [...out.values()];
}

/** His old face (before this review): eyes as balls and glints set off his skin, and a smile ring standing out beside his beak. */
function oldFace(): BufferGeometry {
  const c = FLIP_COLOURS, parts = [flipBodyGeometry()];
  for (const side of [1, -1]) {
    parts.push(facets(new SphereGeometry(0.022, 8, 6).translate(0.27, 0.02, 0.088 * side), () => c.eye));
    parts.push(facets(new SphereGeometry(0.007, 4, 3).translate(0.277, 0.028, 0.104 * side), () => c.glint));
    parts.push(facets(new TorusGeometry(0.05, 0.006, 3, 8, Math.PI * 0.8).rotateZ(Math.PI * 1.1).translate(0.38, 0.005, 0.07 * side), () => c.eye));
  }
  return merge(parts);
}

/** How far each face mark stands off his body's facets: the largest gap, and how many marks miss his body altogether. */
function seat(g: BufferGeometry) {
  const body = new Mesh(flipBodyGeometry()), ray = new Raycaster(), from = new Vector3(), dir = new Vector3();
  let worst = 0, misses = 0, count = 0;
  for (const m of marksOf(g)) {
    count++;
    ray.set(from.copy(m.p).addScaledVector(m.n, 0.05), dir.copy(m.n).negate());
    const hit = ray.intersectObject(body, false)[0];
    if (!hit) { misses++; continue; }
    worst = Math.max(worst, Math.abs(hit.distance - 0.05));
  }
  body.geometry.dispose();
  return { worst, misses, count };
}

/** A round's state as Flip reads it (play/dolphin.ts reads only its phase, latest toss and tick). */
const state = (phase: 'play' | 'done', x0: number | null, tick: number) => ({ phase, toss: x0 === null ? [] : [{ x0, launch: 0 }], tick }) as unknown as SplashState;
/** Every pose Flip takes, at a place across the band: each toss's leap tick by tick, a big splash, the round's end, resting, and Reduce Motion's poses. */
function everyPose(x0: number): { tag: string; pose: Dolphin }[] {
  const out: { tag: string; pose: Dolphin }[] = [];
  for (let t = 0; t <= 1.1 * TICKS_PER_SECOND; t++) out.push({ tag: `toss leap tick ${t}`, pose: dolphinAt(state('play', x0, t), 0, null, false) });
  for (let c = 0; c < 1; c += 0.01) out.push({ tag: `big splash ${c.toFixed(2)} s`, pose: dolphinAt(state('play', x0, 999), 0, c, false) });
  for (let k = 0; k < END_SECONDS; k += 0.02) out.push({ tag: `round's end ${k.toFixed(2)} s`, pose: dolphinAt(state('done', x0, 0), k, null, false) });
  for (let k = 0; k < 8; k += 0.1) out.push({ tag: `resting ${k.toFixed(1)} s`, pose: dolphinAt(state('play', null, 0), k, null, false) });
  out.push({ tag: 'Reduce Motion resting', pose: dolphinAt(state('play', null, 0), 3, null, true) }, { tag: 'Reduce Motion round\'s end', pose: dolphinAt(state('done', x0, 0), 3, null, true) });
  return out;
}

/** The face marks turned away from the camera yet not behind his body, at the worst pose, through each device and pose; `g` drawn as Flip. */
function farMarksShowing(g: BufferGeometry, every = 1) {
  const body = new Mesh(flipBodyGeometry()), marks = marksOf(g), ray = new Raycaster(), world = new LagoonWorld(defaultLook);
  const toLocal = new Matrix4(), cam = new Vector3(), dir = new Vector3(), worldP = new Vector3();
  const worst = { showing: 0, where: '' };
  let poses = 0;
  for (const d of devices.filter(x => ['narrow web window', 'web, 1280 wide', 'iPad mini sideways, text 1'].includes(x.label))) {
    const v = viewOf(d), base = frameOn(v);
    for (const x0 of [-BAND_HALF * 0.8, 0, BAND_HALF * 0.8]) {
      const poseList = everyPose(x0).filter((_, i) => i % every === 0);
      for (const { tag, pose } of poseList) {
        world.update({ ...base, flip: pose });
        world.flip.updateMatrixWorld(true);
        poses++;
        toLocal.copy(world.flip.matrixWorld).invert();
        world.camera.getWorldPosition(cam).applyMatrix4(toLocal);
        let showing = 0;
        for (const m of marks) {
          if (worldP.copy(m.p).applyMatrix4(world.flip.matrixWorld).y < 0) continue; // under the water: clipped, never drawn
          const to = dir.subVectors(cam, m.p), far = to.length();
          if (m.n.dot(to) / far >= -AWAY) continue; // facing the camera, or edge-on at his outline
          ray.set(cam, dir.copy(m.p).sub(cam).normalize());
          const hit = ray.intersectObject(body, false)[0];
          if (!hit || hit.distance >= far - 1e-5) showing++;
        }
        if (showing > worst.showing) Object.assign(worst, { showing, where: `${d.label}, x ${x0.toFixed(2)}, ${tag}` });
      }
    }
  }
  world.dispose();
  body.geometry.dispose();
  return { ...worst, poses, marks: marks.length };
}

describe('Flip\'s face sits on his skin and hides on his far side', () => {
  it('seats every eye, glint and smile corner on his body, a hair off it', () => {
    const g = dolphinGeometry(), got = seat(g);
    g.dispose();
    console.log(`Flip's face: ${got.count} corners, the farthest ${got.worst.toFixed(4)} off his body (his length 1), ${got.misses} off it altogether`);
    expect(got.count).toBeGreaterThan(200);
    expect(got.misses).toBe(0);
    expect(got.worst).toBeLessThanOrEqual(FLIP_FACE_LIFT + 0.0005);
  });

  it('planted fault: his old face, set off his skin, fails the seat', () => {
    const g = oldFace(), got = seat(g);
    g.dispose();
    expect(got.misses > 0 || got.worst > FLIP_FACE_LIFT + 0.0005).toBe(true);
  });

  it('hides every face mark on his far side behind his body, through his whole leap, cheer, end and rest, on every device', () => {
    const g = dolphinGeometry(), got = farMarksShowing(g);
    g.dispose();
    console.log(`Flip's far side through ${got.poses} poses (${got.marks} face corners): at worst ${got.showing} showing${got.where ? ` (${got.where})` : ''}`);
    expect(got.poses).toBeGreaterThan(1000);
    expect(got.showing, got.where).toBe(0);
  });

  it('planted fault: his old face shows its far eye past his outline during the leap', () => {
    const g = oldFace(), got = farMarksShowing(g, 3);
    g.dispose();
    console.log(`the old face: at worst ${got.showing} far-side corners showing (${got.where})`);
    expect(got.showing).toBeGreaterThan(0);
  });
});
