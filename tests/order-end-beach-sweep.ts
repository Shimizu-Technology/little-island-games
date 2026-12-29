/**
 * order p1.22 G1, the end view's beach (shared by tests/order-end-beach-[a-e].test.ts, split so CI's shards spread them):
 * every ray through the lower screen that meets the ground in front of the sea's far edge meets the beach, no part of the
 * beach lies further past either side of the view than BEACH_EDGE of its width at that depth, and every beach vertex is
 * in front of the camera. Checked with the board's own end camera (play/endWords.ts, `endFit`) on every view, the tray
 * at the envelope's left, middle and right, text 1 and 1.3, with and without Reduce Motion.
 *
 * Planted faults: 93429ab1's beach (the 40 H plane, scaled by sandGrowth) reaches 4,264% of the view's half-width past
 * its side at 320 × 800 on the end's first frame and fails the width check there (it meets every look of the first
 * check: in the web's geometry it covered the corners, and the Simulator dropped its triangles). A beach whose near
 * edge reaches past the camera passes the width check alone (a depth behind the camera gives a negative half-width)
 * and fails the depth check, at every height.
 */
import { expect } from 'vitest';
import { Raycaster, Vector2, Vector3 } from 'three';
import { defaultLook } from '../src/islander/look';
import { STEP_HEIGHT } from '../src/arcade/games/tall-order/order/tuning';
import { FINISH_TEXT_MAX, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { endFit } from '../src/arcade/games/tall-order/play/endWords';
import { endSceneAt, endSeconds, PICNIC_SECONDS } from '../src/arcade/games/tall-order/three/endView';
import { SAND_FAR } from '../src/arcade/games/tall-order/three/pieces';
import { BEACH_EDGE, StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { framingOf, ORDER_VIEWS, roundAt, towerOf } from './helpers/order-3d';

/** The tray's end places the brief names: the envelope's left, its middle and its right. */
const TRAYS = [-0.12, 0, 0.12] as const;
/** The board's own end camera for a tower `n` fruit tall over a tray at `tray` (play/Board.tsx: endFit). */
const aimFor = (f: OrderFraming, n: number, tray: number, fontScale: number, left = 0, right = 0) =>
  endFit(f, tray, n * STEP_HEIGHT, { tall: `${n} fruit tall!`, picnic: 'Picnic time!' }, fontScale, FINISH_TEXT_MAX, left, right);
/**
 * The end's frames for a tower `n` fruit tall, from the round's end to the last of the picnic's beat: `moving` frames a
 * second while the camera moves (the zoom, the moves sideways and down, the dip: endSeconds), and `fps` frames a second
 * after it, through the picnic, where the camera holds still.
 */
export const beachFrames = (n: number, rm: boolean, fps: number, moving = fps) => {
  const moves = endSeconds(n * STEP_HEIGHT, rm), last = moves + PICNIC_SECONDS, out: number[] = [];
  for (let i = 0; i / moving < moves; i++) out.push(i / moving);
  for (let i = Math.ceil(moves * fps); i / fps < last; i++) out.push(i / fps);
  out.push(last);
  return out;
};
  /** Where the screen is checked, in normalised device terms: its bottom corners and middle, and up its sides. */
  const LOOKS: readonly [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, -0.6], [1, -0.6], [-1, -0.2], [1, -0.2], [-1, 0.2], [1, 0.2]];

/** G1 for a tower `n` fruit tall: `moving` frames a second while the end camera moves, `fps` after it. Returns the frames checked. */
export function beachSweep(n: number, fps: number, moving = fps): number {
  let last = 0;
  const dt = (t: number) => { const d = t - last; last = t; return d > 0 ? d : 1 / moving; };
  const world = new StandWorld(defaultLook), cast = new Raycaster(), at = new Vector3(), ndc = new Vector2(), plane = new Vector3();
  let frames = 0, widest = 0, widestAt = '';
  for (const v of ORDER_VIEWS) for (const fontScale of [1, 1.3]) for (const rm of [false, true]) for (const tray of TRAYS) {
    const f = framingOf(v, true, fontScale), aim = aimFor(f, n, tray, fontScale, v.left ?? 0, v.right ?? 0), state = roundAt(tray, towerOf(n));
    for (const t of beachFrames(n, rm, fps, moving)) {
      const end = endSceneAt(n * STEP_HEIGHT, t, rm, undefined, aim.zoom, aim.shift, aim.lower).scene;
      world.update({ state, framing: f, reducedMotion: rm, dt: dt(t), end });
      const c = world.camera, sand = world.sand, g = sand.position.y, far = SAND_FAR * sand.scale.z;
      c.updateMatrixWorld(true);
      sand.updateMatrixWorld(true);
      frames++;
      const tag = `${v.label}, text ${fontScale}${rm ? ', Reduce Motion' : ''}, ${n} fruit, tray ${tray}, t ${t.toFixed(3)}`;
      // Every look down through the lower screen that meets the ground in front of the sea's far edge meets the beach.
      for (const [sx, sy] of LOOKS) {
        cast.setFromCamera(ndc.set(sx, sy), c);
        const r = cast.ray;
        if (r.direction.y >= 0) continue;
        r.at((g - r.origin.y) / r.direction.y, plane);
        if (plane.z < far) continue;
        const hits = cast.intersectObject(sand, false);
        expect(hits.length, `${tag}: the look at (${sx}, ${sy}) meets the ground at (${plane.x.toFixed(2)}, ${plane.z.toFixed(2)}) but not the beach`).toBeGreaterThan(0);
      }
      // The beach is the view's own: no part of it lies further past either side of the view than BEACH_EDGE of
      // the view's width at its depth.
      const p = sand.geometry.getAttribute('position'), slope = Math.tan((c.fov * Math.PI) / 360) * c.aspect;
      for (let i = 0; i < p.count; i++) {
        at.fromBufferAttribute(p, i).applyMatrix4(sand.matrixWorld);
        // Every vertex lies in front of the camera, so the view's half-width at its depth is a real one.
        const ahead = c.position.z - at.z;
        expect(ahead, `${tag}: a beach vertex at depth ${at.z.toFixed(3)} is not in front of the camera at ${c.position.z.toFixed(3)}`).toBeGreaterThan(c.near);
        const half = slope * ahead, out = Math.abs(at.x - c.position.x) / half - 1;
        if (out > widest) { widest = out; widestAt = tag; }
        expect(out, `${tag}: the beach reaches ${(out * 100).toFixed(1)}% of the view's half-width past its side`).toBeLessThanOrEqual(BEACH_EDGE + 1e-6);
      }
    }
  }
  console.log(`${n} fruit: ${frames} end frames; the beach reaches at most ${(widest * 100).toFixed(1)}% past the view's side (${widestAt})`);
  world.dispose();
  return frames;
}
