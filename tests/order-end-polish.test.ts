/**
 * order p1.22: the end view's beach and the fruit left in the air.
 *
 * - **G1, sky under the beach.** The end view draws its own beach, fitted to the end camera's view at every depth
 *   (three/StandWorld.ts, `fitEndBeach`): every ray through the lower screen that meets the ground in front of the sea's
 *   far edge meets the beach, and no part of the beach lies far past the view, where the iOS Simulator's GL dropped
 *   triangles at the screen's bottom-left (build 40). Checked on every frame of the end, with the board's own end camera
 *   (play/endWords.ts, `endFit`: its zoom and its moves sideways and down) at short heights, the tray at the envelope's
 *   left, middle and right, on every view, at text 1 and 1.3, with and without Reduce Motion.
 * - **G2, missed fruit hang in the sky.** A fruit still in the air as the round ends fades away over END_FADE_SECONDS
 *   as the end begins, a miss on its way down to the sand and a fruit not yet judged alike, under Reduce Motion as well.
 *   The end picture never holds a fruit in the air. Drawing only: the round's state is never changed.
 */
import { describe, expect, it, vi } from 'vitest';
import { Matrix4, Raycaster, Vector2, Vector3, type InstancedMesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { catchLine } from '../src/arcade/games/tall-order/order/camera';
import type { OrderFruit, OrderState } from '../src/arcade/games/tall-order/order/engine';
import type { FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { STEP_HEIGHT } from '../src/arcade/games/tall-order/order/tuning';
import { FINISH_TEXT_MAX, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { endFit } from '../src/arcade/games/tall-order/play/endWords';
import { SAND_DEPTH } from '../src/arcade/games/tall-order/three/alive';
import { endSceneAt, endSeconds, PICNIC_SECONDS, PICNIC_WALK } from '../src/arcade/games/tall-order/three/endView';
import { SAND_FAR } from '../src/arcade/games/tall-order/three/pieces';
import { BEACH_EDGE, END_FADE_SECONDS, endFade, StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { framingOf, ORDER_VIEWS, roundAt, towerOf, viewNamed } from './helpers/order-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const SLOW = process.env.LITTLE_ISLAND_SLOW_HOST ? 1_800_000 : 600_000;
/** The tray's end places the brief names: the envelope's left, its middle and its right. */
const TRAYS = [-0.12, 0, 0.12] as const;
/** One frame at 60 frames a second. */
const FRAME = 1 / 60;
/** The board's own end camera for a tower `n` fruit tall over a tray at `tray` (play/Board.tsx: endFit). */
const aimFor = (f: OrderFraming, n: number, tray: number, fontScale: number, left = 0, right = 0) =>
  endFit(f, tray, n * STEP_HEIGHT, { tall: `${n} fruit tall!`, picnic: 'Picnic time!' }, fontScale, FINISH_TEXT_MAX, left, right);
/** Every frame of the end at 60 frames a second, from the round's end to the last of the picnic's beat. */
const endFrames = (n: number, rm: boolean) => {
  const last = endSeconds(n * STEP_HEIGHT, rm) + PICNIC_SECONDS;
  return [...Array.from({ length: Math.floor(last / FRAME) + 1 }, (_, i) => i * FRAME), last];
};

describe('G1: the end view\'s beach covers the screen below the horizon on every frame', () => {
  /** Where the screen is checked, in normalised device terms: its bottom corners and middle, and up its sides. */
  const LOOKS: readonly [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, -0.6], [1, -0.6], [-1, -0.2], [1, -0.2], [-1, 0.2], [1, 0.2]];
  it.each([2, 10, 22, 40, 60, 79])('%s fruit: every view, the tray left, middle and right, text 1 and 1.3, with and without Reduce Motion', n => {
    const world = new StandWorld(defaultLook), cast = new Raycaster(), at = new Vector3(), ndc = new Vector2(), plane = new Vector3();
    let frames = 0, widest = 0, widestAt = '';
    for (const v of ORDER_VIEWS) for (const fontScale of [1, 1.3]) for (const rm of [false, true]) for (const tray of TRAYS) {
      const f = framingOf(v, true, fontScale), aim = aimFor(f, n, tray, fontScale, v.left ?? 0, v.right ?? 0), state = roundAt(tray, towerOf(n));
      for (const t of endFrames(n, rm)) {
        const end = endSceneAt(n * STEP_HEIGHT, t, rm, undefined, aim.zoom, aim.shift, aim.lower).scene;
        world.update({ state, framing: f, reducedMotion: rm, dt: FRAME, end });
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
          const half = slope * (c.position.z - at.z), out = Math.abs(at.x - c.position.x) / half - 1;
          if (out > widest) { widest = out; widestAt = tag; }
          expect(out, `${tag}: the beach reaches ${(out * 100).toFixed(1)}% of the view's half-width past its side`).toBeLessThanOrEqual(BEACH_EDGE + 1e-6);
        }
      }
    }
    console.log(`${n} fruit: ${frames} end frames; the beach reaches at most ${(widest * 100).toFixed(1)}% past the view's side (${widestAt})`);
    world.dispose();
    // Planted fault: 93429ab1's beach (the 40 H plane, scaled by sandGrowth) reaches 4,264% of the view's half-width
    // past its side at 320 × 800 on the end's first frame, and fails the second check there. It meets every look of the
    // first check: in the web's geometry it covered the corners, and the Simulator dropped its triangles.
  }, SLOW);

  it('play keeps the beach as built, and the end view\'s beach is its own each frame', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'), true), state = roundAt(0.12, towerOf(22));
    world.update({ state, framing: f, reducedMotion: false, dt: FRAME });
    const play = world.sand.geometry;
    expect(world.sand.scale.toArray()).toEqual([1, 1, 1]);
    expect(world.sand.frustumCulled).toBe(true);
    const aim = aimFor(f, 22, 0.12, 1);
    world.update({ state, framing: f, reducedMotion: false, dt: FRAME, end: endSceneAt(22 * STEP_HEIGHT, 2, false, undefined, aim.zoom, aim.shift, aim.lower).scene });
    expect(world.sand.geometry).not.toBe(play);
    expect(world.sand.frustumCulled).toBe(false);
    world.update({ state, framing: f, reducedMotion: false, dt: FRAME });
    expect(world.sand.geometry).toBe(play);
    expect(world.sand.scale.toArray()).toEqual([1, 1, 1]);
    world.dispose();
  });
});

describe('G2: no fruit is in the air in the end picture', () => {
  const m = new Matrix4(), p = new Vector3();
  /** Every drawn fruit of a kind: its middle and its scale. */
  const drawn = (world: StandWorld, kind: FruitKind) => {
    const mesh = world.fruit[kind].lit as InstancedMesh, out: { x: number; y: number; z: number; scale: number }[] = [];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      out.push({ x: p.x, y: p.y, z: p.z, scale: new Vector3().setFromMatrixScale(m).x });
    }
    return out;
  };
  const falling = (n: number, kind: FruitKind, x: number, bottom: number, tick: number): OrderFruit => ({ n, kind, order: 0, x, at: tick, from: bottom, fall: 0.32, tag: 'needed' });

  it.each([false, true])('a miss on its way down and a fruit not yet judged fade away as the end begins, at 22, 79 and 600 fruit; Reduce Motion %s', rm => {
    for (const n of [22, 79, 600]) for (const v of ['iPhone 15 upright', 'iPad mini upright', 'iPad mini sideways']) {
      const world = new StandWorld(defaultLook), f = framingOf(viewNamed(v), true), tray = 0.12, base = roundAt(tray, towerOf(n));
      // A miss judged on the round's last tick, from the tower's top, to the left of the tray, and a fruit higher up,
      // not yet judged when the round ends. Their x places are their own, so each is found by it (to float32).
      const missX = -0.2, airX = -0.05, line = catchLine(n), kind: FruitKind = 'mango';
      const missing = falling(900, kind, missX, line + 0.002, base.tick - 1), air = falling(901, kind, airX, line + 0.6, base.tick - 1);
      const before: OrderState = { ...base, fruit: [missing, air], missed: 0, sand: [] };
      const after: OrderState = { ...base, tick: base.tick + 1, fruit: [air], missed: 1, sand: [{ kind, x: missX }] };
      const kept = JSON.stringify(after);
      world.update({ state: before, framing: f, reducedMotion: rm, dt: FRAME });
      world.update({ state: after, framing: f, reducedMotion: rm, dt: FRAME });
      const aim = aimFor(f, n, tray, 1), frames = endFrames(n, rm), shown = endSeconds(n * STEP_HEIGHT, rm);
      const ofX = (x: number) => drawn(world, kind).filter(d => Math.abs(d.x - x) < 1e-6);
      let lastScale = { miss: 1, air: 1 }, lastY = { miss: Infinity, air: Infinity };
      for (const t of frames) {
        const end = endSceneAt(n * STEP_HEIGHT, t, rm, undefined, aim.zoom, aim.shift, aim.lower).scene;
        world.update({ state: after, framing: f, reducedMotion: rm, dt: FRAME, end });
        const tag = `${v}, ${n} fruit, t ${t.toFixed(3)}`;
        for (const [what, x] of [['miss', missX], ['air', airX]] as const) {
          const d = ofX(x);
          if (t >= END_FADE_SECONDS) {
            // Faded away: not drawn at all, in the air or in the sand.
            expect(d, `${tag}: the ${what} fruit`).toHaveLength(0);
            continue;
          }
          // Fading: one fruit, never growing, never moving up, and the miss still on its way down, never lying there.
          expect(d, `${tag}: the ${what} fruit`).toHaveLength(1);
          expect(d[0].scale).toBeCloseTo(endFade(t), 6);
          expect(d[0].scale).toBeLessThanOrEqual(lastScale[what] + 1e-6);
          expect(d[0].y).toBeLessThanOrEqual(lastY[what] + 1e-6);
          lastScale = { ...lastScale, [what]: d[0].scale };
          lastY = { ...lastY, [what]: d[0].y };
          if (what === 'miss') expect(d[0].z).toBeGreaterThan(SAND_DEPTH);
        }
        // The end picture (the end frame, before the walk) and the last frame hold no fruit in the air: each drawn is
        // the tower's (in the fruit plane, over the tray as it walks to the picnic).
        if (Math.abs(t - shown) < FRAME / 2 || t === frames[frames.length - 1]) {
          const trayX = tray + PICNIC_WALK * end.walk;
          for (const d of drawn(world, kind)) expect(d.z === 0 && Math.abs(d.x - trayX) < 0.1, `${tag}: a mango at x ${d.x.toFixed(3)}, y ${d.y.toFixed(3)}, z ${d.z.toFixed(3)} not in the tower`).toBe(true);
        }
      }
      // Missed is missed: the round's state is the engine's, untouched by the drawing.
      expect(JSON.stringify(after)).toBe(kept);
      world.dispose();
    }
    // Planted faults, each failing: the old drawing of the fruit not yet judged (left out from the end's first frame)
    // fails the first frame; the old drawing of the miss (falling on at its own pace through the end view) draws it
    // whole on the end's second frame, where it should be fading.
  }, SLOW);

  it('a miss that landed before the round ended lies on in the sand through the end view', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'), true), n = 22, tray = 0.12, base = roundAt(tray, towerOf(n));
    const kind: FruitKind = 'lime', x = -0.25, line = catchLine(n);
    const before: OrderState = { ...base, fruit: [falling(900, kind, x, line + 0.002, base.tick - 1)], missed: 0, sand: [] };
    const after: OrderState = { ...base, tick: base.tick + 1, fruit: [], missed: 1, sand: [{ kind, x }] };
    world.update({ state: before, framing: f, reducedMotion: false, dt: FRAME });
    // Ten seconds of play after the miss: it has fallen on and lies in the sand.
    for (let i = 0; i < 600; i++) world.update({ state: after, framing: f, reducedMotion: false, dt: FRAME });
    const aim = aimFor(f, n, tray, 1);
    for (const t of endFrames(n, false)) {
      world.update({ state: after, framing: f, reducedMotion: false, dt: FRAME, end: endSceneAt(n * STEP_HEIGHT, t, false, undefined, aim.zoom, aim.shift, aim.lower).scene });
      const d = drawn(world, kind).filter(q => Math.abs(q.x - x) < 1e-6);
      expect(d, `t ${t.toFixed(3)}`).toHaveLength(1);
      expect(d[0].scale).toBe(1);
      expect(d[0].z).toBe(SAND_DEPTH);
    }
    world.dispose();
  });
});
