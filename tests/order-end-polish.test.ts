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
/** Every frame of the end at `fps` frames a second (60 by default), from the round's end to the last of the picnic's beat. */
const endFrames = (n: number, rm: boolean, fps = 60) => {
  const last = endSeconds(n * STEP_HEIGHT, rm) + PICNIC_SECONDS;
  return [...Array.from({ length: Math.floor(last * fps) + 1 }, (_, i) => i / fps), last];
};

describe('G1: the end view\'s beach covers the screen below the horizon on every frame', () => {
  /** Where the screen is checked, in normalised device terms: its bottom corners and middle, and up its sides. */
  const LOOKS: readonly [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, -0.6], [1, -0.6], [-1, -0.2], [1, -0.2], [-1, 0.2], [1, 0.2]];
  // The short towers on every frame at 60 a second; the tall ones (order p1.22 round 2) at 15 a second, the zoom and
  // the dip included.
  it.each([[2, 60], [10, 60], [22, 60], [40, 60], [60, 60], [79, 60], [90, 15], [120, 15], [600, 15]] as const)('%s fruit at %s frames a second: every view, the tray left, middle and right, text 1 and 1.3, with and without Reduce Motion', (n, fps) => {
    const world = new StandWorld(defaultLook), cast = new Raycaster(), at = new Vector3(), ndc = new Vector2(), plane = new Vector3();
    let frames = 0, widest = 0, widestAt = '';
    for (const v of ORDER_VIEWS) for (const fontScale of [1, 1.3]) for (const rm of [false, true]) for (const tray of TRAYS) {
      const f = framingOf(v, true, fontScale), aim = aimFor(f, n, tray, fontScale, v.left ?? 0, v.right ?? 0), state = roundAt(tray, towerOf(n));
      for (const t of endFrames(n, rm, fps)) {
        const end = endSceneAt(n * STEP_HEIGHT, t, rm, undefined, aim.zoom, aim.shift, aim.lower).scene;
        world.update({ state, framing: f, reducedMotion: rm, dt: 1 / fps, end });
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
    // Planted fault: 93429ab1's beach (the 40 H plane, scaled by sandGrowth) reaches 4,264% of the view's half-width
    // past its side at 320 × 800 on the end's first frame, and fails the second check there. It meets every look of the
    // first check: in the web's geometry it covered the corners, and the Simulator dropped its triangles.
    // Planted fault (order p1.22 round 2): a beach whose near edge reaches past the camera passes the width check alone
    // (a depth behind the camera gives a negative half-width) and fails the depth check, at every height here.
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
      // How much of each the last play frame drew: the miss whole, the fruit not yet judged as far as it had come in.
      const from = { miss: ofX(missX)[0]?.scale ?? 0, air: ofX(airX)[0]?.scale ?? 0 };
      expect(from.miss).toBe(1);
      let lastScale = { ...from }, lastY = { miss: Infinity, air: Infinity };
      for (const t of frames) {
        const end = endSceneAt(n * STEP_HEIGHT, t, rm, undefined, aim.zoom, aim.shift, aim.lower).scene;
        world.update({ state: after, framing: f, reducedMotion: rm, dt: FRAME, end });
        const tag = `${v}, ${n} fruit, t ${t.toFixed(3)}`;
        for (const [what, x] of [['miss', missX], ['air', airX]] as const) {
          const d = ofX(x);
          if (t >= END_FADE_SECONDS || from[what] === 0) {
            // Faded away (or never in view): not drawn at all, in the air or in the sand.
            expect(d, `${tag}: the ${what} fruit`).toHaveLength(0);
            continue;
          }
          // Fading from its last play size: one fruit, never growing, never moving up, and the miss still on its way
          // down, never lying there.
          expect(d, `${tag}: the ${what} fruit`).toHaveLength(1);
          expect(d[0].scale).toBeCloseTo(from[what] * endFade(t), 6);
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

  /** The miss used below: a mango let go of just above a tower `n` fruit tall, left of the tray at 0.12. */
  const missRound = (n: number) => {
    const tray = 0.12, base = roundAt(tray, towerOf(n)), kind: FruitKind = 'mango', x = -0.2;
    const before: OrderState = { ...base, fruit: [falling(900, kind, x, catchLine(n) + 0.002, base.tick - 1)], missed: 0, sand: [] };
    const after: OrderState = { ...base, tick: base.tick + 1, fruit: [], missed: 1, sand: [{ kind, x }] };
    return { tray, kind, x, before, after };
  };

  it.each([false, true])('a miss one and two frames before landing as the round ends shrinks out over 0.3 s and is never drawn again in the end view, at 22 and 600 fruit; Reduce Motion %s', rm => {
    // order p1.22 round 2: the misses fading are taken once as the end begins, not judged again each frame against the
    // end's moving sand, where a faded one came back onto the sand whole.
    const f = framingOf(viewNamed('iPhone 15 upright'), true);
    for (const n of [22, 600]) {
      const { tray, kind, x, before, after } = missRound(n);
      // How many play frames after the miss's first it takes to land (its fall-on and its bump over).
      const probe = new StandWorld(defaultLook);
      probe.update({ state: before, framing: f, reducedMotion: rm, dt: FRAME });
      probe.update({ state: after, framing: f, reducedMotion: rm, dt: FRAME });
      let land = 0;
      while (probe.misses.flightOf(0) && land < 2000) { probe.update({ state: after, framing: f, reducedMotion: rm, dt: FRAME }); land++; }
      probe.dispose();
      expect(land).toBeGreaterThan(2);
      for (const early of [1, 2]) {
        const world = new StandWorld(defaultLook);
        world.update({ state: before, framing: f, reducedMotion: rm, dt: FRAME });
        world.update({ state: after, framing: f, reducedMotion: rm, dt: FRAME });
        for (let i = 0; i < land - early; i++) world.update({ state: after, framing: f, reducedMotion: rm, dt: FRAME });
        // Still falling on as the round ends: `early` frames from landing.
        expect(world.misses.flightOf(0), `${n} fruit, ${early} frames early`).toBeDefined();
        const aim = aimFor(f, n, tray, 1);
        let faded = false;
        for (const t of endFrames(n, rm)) {
          world.update({ state: after, framing: f, reducedMotion: rm, dt: FRAME, end: endSceneAt(n * STEP_HEIGHT, t, rm, undefined, aim.zoom, aim.shift, aim.lower).scene });
          const d = drawn(world, kind).filter(q => Math.abs(q.x - x) < 1e-6), tag = `${n} fruit, ${early} frames before landing, t ${t.toFixed(3)}`;
          if (t < END_FADE_SECONDS) {
            expect(d, tag).toHaveLength(1);
            expect(d[0].scale, tag).toBeCloseTo(endFade(t), 6);
          } else {
            // Gone from 0.3 s on, through the last frame: never back on the sand, at any size.
            expect(d, tag).toHaveLength(0);
            faded = true;
          }
        }
        expect(faded).toBe(true);
        world.dispose();
      }
    }
    // Planted fault: the per-frame check (a miss fades only while missAt, run again each frame against the end's sand
    // at the end's start, says it had not landed) brings the faded miss back onto the sand whole later in the end.
  }, SLOW);

  it.each([false, true])('a fruit not yet judged fades from the size the last play frame drew it: one out of view stays out, one half in view never grows; Reduce Motion %s', rm => {
    // order p1.22 round 2: each fruit's entry scale is taken as the end begins.
    const f = framingOf(viewNamed('iPhone 15 upright'), true), n = 22, tray = 0.12, base = roundAt(tray, towerOf(n)), line = catchLine(n);
    const aim = aimFor(f, n, tray, 1);
    // Where each lime starts: one high above the window (not drawn in play) and one coming through its top edge.
    const sizeAt = (from: number) => {
      const w = new StandWorld(defaultLook);
      w.update({ state: { ...base, fruit: [falling(950, 'lime', -0.1, from, base.tick)] }, framing: f, reducedMotion: rm, dt: FRAME });
      const d = drawn(w, 'lime').filter(q => Math.abs(q.x + 0.1) < 1e-6);
      w.dispose();
      return d[0]?.scale ?? 0;
    };
    let half = 0, halfAt = 0;
    for (let from = line; from < line + 4 && !(half > 0.2 && half < 0.8); from += 0.005) { halfAt = from; half = sizeAt(from); }
    expect(half, 'a lime half in view').toBeGreaterThan(0.2);
    expect(half).toBeLessThan(0.8);
    const hiddenAt = halfAt + 1;
    expect(sizeAt(hiddenAt), 'a lime out of view').toBe(0);
    for (const [what, from, size] of [['out of view', hiddenAt, 0], ['half in view', halfAt, half]] as const) {
      const world = new StandWorld(defaultLook), state: OrderState = { ...base, fruit: [falling(950, 'lime', -0.1, from, base.tick)] };
      world.update({ state, framing: f, reducedMotion: rm, dt: FRAME });
      for (const t of endFrames(n, rm)) {
        world.update({ state, framing: f, reducedMotion: rm, dt: FRAME, end: endSceneAt(n * STEP_HEIGHT, t, rm, undefined, aim.zoom, aim.shift, aim.lower).scene });
        const d = drawn(world, 'lime').filter(q => Math.abs(q.x + 0.1) < 1e-6), tag = `${what}, t ${t.toFixed(3)}`;
        if (size === 0 || t >= END_FADE_SECONDS) { expect(d, tag).toHaveLength(0); continue; }
        expect(d, tag).toHaveLength(1);
        expect(d[0].scale, tag).toBeCloseTo(size * endFade(t), 6);
        expect(d[0].scale, tag).toBeLessThanOrEqual(size + 1e-6);
      }
      world.dispose();
    }
    // Planted fault: drawing each whole as the end begins (scale 1, the first round's `ended ? 1`) shows the lime out of
    // view at full size on the end's first frame, and grows the half one.
  }, SLOW);

  describe('the end\'s hold on the fruit in the air (order p1.22 round 3: endLatch)', () => {
    const n = 22, tray = 0.12, base = roundAt(tray, towerOf(n)), line = catchLine(n);
    const upright = framingOf(viewNamed('iPad mini upright'), true), sideways = framingOf(viewNamed('iPad mini sideways'), true);
    const at = (world: StandWorld, kind: FruitKind, x: number) => drawn(world, kind).filter(q => Math.abs(q.x - x) < 1e-6);
    /** The size one play frame of a fresh world draws fruit `x` at, in `state`. */
    const sizeIn = (state: OrderState, kind: FruitKind, x: number, rm: boolean) => {
      const w = new StandWorld(defaultLook);
      w.update({ state, framing: upright, reducedMotion: rm, dt: FRAME });
      const d = at(w, kind, x);
      w.dispose();
      return d[0]?.scale ?? 0;
    };
    /**
     * A round at `tick` as it ends: a mango missed left of the tray (x `missX`, kept miss number `missed`) and two limes
     * not yet judged, one coming through the window's top edge (about half drawn) and one far above it (not drawn).
     */
    const roundWith = (tick: number, missed: number, sand: OrderState['sand'], missX: number, half: number, hidden: number, rm: boolean) => {
      const lime = (k: number, x: number, from: number) => falling(k, 'lime', x, from, tick);
      let halfAt = line, size = 0;
      for (let from = line; from < line + 4 && !(size > 0.2 && size < 0.8); from += 0.005) {
        halfAt = from;
        size = sizeIn({ ...base, tick: tick + 1, fruit: [lime(half, -0.1, from)], missed, sand }, 'lime', -0.1, rm);
      }
      const air = [lime(half, -0.1, halfAt), lime(hidden, 0.02, halfAt + 1)];
      const before: OrderState = { ...base, tick, fruit: [falling(900 + missed, 'mango', missX, line + 0.002, tick - 1), ...air], missed, sand };
      const after: OrderState = { ...base, tick: tick + 1, fruit: air, missed: missed + 1, sand: [...sand, { kind: 'mango', x: missX }] };
      // How many play frames the miss takes to land, on a world of its own.
      const probe = new StandWorld(defaultLook);
      probe.update({ state: before, framing: upright, reducedMotion: rm, dt: FRAME });
      probe.update({ state: after, framing: upright, reducedMotion: rm, dt: FRAME });
      let land = 0;
      while (probe.misses.flightOf(missed) && land < 2000) { probe.update({ state: after, framing: upright, reducedMotion: rm, dt: FRAME }); land++; }
      probe.dispose();
      expect(size, 'a lime half in view').toBeGreaterThan(0.2);
      expect(size).toBeLessThan(0.8);
      expect(land).toBeGreaterThan(3);
      return { before, after, land, size };
    };
    /** Plays `r` on `world` until its miss is `early` frames from landing, the window's top edge on the limes. */
    const playUntil = (world: StandWorld, r: ReturnType<typeof roundWith>, early: number, rm: boolean) => {
      world.update({ state: r.before, framing: upright, reducedMotion: rm, dt: FRAME });
      world.update({ state: r.after, framing: upright, reducedMotion: rm, dt: FRAME });
      for (let i = 0; i < r.land - early; i++) world.update({ state: r.after, framing: upright, reducedMotion: rm, dt: FRAME });
    };
    const endOn = (f: OrderFraming, t: number, rm: boolean) => {
      const aim = aimFor(f, n, tray, 1);
      return endSceneAt(n * STEP_HEIGHT, t, rm, undefined, aim.zoom, aim.shift, aim.lower).scene;
    };
    /** What an end frame at `t` must draw: the miss fading then gone, the half lime from its size, the hidden one never. */
    const expectEnd = (world: StandWorld, r: ReturnType<typeof roundWith>, missX: number, t: number, tag: string) => {
      const miss = at(world, 'mango', missX), half = at(world, 'lime', -0.1);
      expect(at(world, 'lime', 0.02), `${tag}: the lime out of view`).toHaveLength(0);
      if (t >= END_FADE_SECONDS) {
        expect(miss, `${tag}: the faded miss`).toHaveLength(0);
        expect(half, `${tag}: the faded lime`).toHaveLength(0);
        return;
      }
      expect(miss, `${tag}: the miss`).toHaveLength(1);
      expect(miss[0].scale, `${tag}: the miss`).toBeCloseTo(endFade(t), 6);
      expect(half, `${tag}: the half lime`).toHaveLength(1);
      expect(half[0].scale, `${tag}: the half lime`).toBeCloseTo(r.size * endFade(t), 6);
    };

    it.each([false, true])('holds through Pause and a change of view mid-fade: the faded miss stays gone and the limes keep the size they had; Reduce Motion %s', rm => {
      const world = new StandWorld(defaultLook), r = roundWith(base.tick, 0, [], -0.2, 950, 951, rm);
      playUntil(world, r, 2, rm);
      expect(at(world, 'lime', -0.1)[0]?.scale).toBeCloseTo(r.size, 6);
      let f = upright, t = 0, frames = 0;
      const step = (dt: number, tag: string) => {
        world.update({ state: r.after, framing: f, reducedMotion: rm, dt, end: endOn(f, t, rm) });
        expectEnd(world, r, -0.2, t, `${tag}, t ${t.toFixed(3)}`);
        frames++;
      };
      const last = endSeconds(n * STEP_HEIGHT, rm) + PICNIC_SECONDS;
      for (; t < 0.15; t += FRAME) step(FRAME, 'upright');
      // Paused mid-fade: no time passes and the end holds its moment, for half a second of frames.
      for (let i = 0; i < 30; i++) step(0, 'paused mid-fade');
      // Resumed, then turned sideways mid-fade: the end aims again for the new view.
      for (let i = 0; i < 3; i++, t += FRAME) step(FRAME, 'resumed');
      f = sideways;
      for (; t < 0.25; t += FRAME) step(FRAME, 'sideways mid-fade');
      // Paused and turned back upright once faded, then on to the end's last frame.
      for (; t < 0.5; t += FRAME) step(FRAME, 'sideways');
      for (let i = 0; i < 30; i++) step(0, 'paused once faded');
      f = upright;
      for (; t <= last; t += FRAME) step(FRAME, 'upright again');
      expect(frames).toBeGreaterThan(100);
      world.dispose();
      // Planted fault: taking the end's hold again on a change of view, with the limes' sizes from the view then (the
      // end view's window) fails here: the half lime is drawn at another size from the turn on.
    }, SLOW);

    it.each([['play resumes', 1], ['a new round starts', -1]] as const)('is let go of when %s: a fruit in play is drawn at its own size, and the next end holds afresh; Reduce Motion both', (_, dir) => {
      for (const rm of [false, true]) {
        const world = new StandWorld(defaultLook), r1 = roundWith(base.tick, 0, [], -0.2, 950, 951, rm);
        playUntil(world, r1, 1, rm);
        for (const t of endFrames(n, rm, 15)) {
          world.update({ state: r1.after, framing: upright, reducedMotion: rm, dt: 1 / 15, end: endOn(upright, t, rm) });
          expectEnd(world, r1, -0.2, t, `first end, t ${t.toFixed(3)}`);
        }
        // Back in play: after the round (its clock on, the first miss kept in the sand) or in a new round (its clock
        // started again, no misses yet), with new fruit and a new miss coming.
        const tick2 = dir > 0 ? r1.after.tick + 600 : base.tick - 600, missed2 = dir > 0 ? 1 : 0;
        const sand2: OrderState['sand'] = dir > 0 ? r1.after.sand : [];
        const r2 = roundWith(tick2, missed2, sand2, -0.26, 960, 961, rm);
        world.update({ state: r2.before, framing: upright, reducedMotion: rm, dt: FRAME });
        const fresh = sizeIn(r2.before, 'lime', -0.1, rm), shown = at(world, 'lime', -0.1);
        expect(fresh).toBeGreaterThan(0);
        expect(shown, `${rm ? 'Reduce Motion: ' : ''}the new lime in play`).toHaveLength(1);
        expect(shown[0].scale).toBeCloseTo(fresh, 6);
        world.update({ state: r2.after, framing: upright, reducedMotion: rm, dt: FRAME });
        for (let i = 0; i < r2.land - 1; i++) world.update({ state: r2.after, framing: upright, reducedMotion: rm, dt: FRAME });
        expect(world.misses.flightOf(missed2), 'the new miss is falling as the second end begins').toBeDefined();
        for (const t of endFrames(n, rm, 15)) {
          world.update({ state: r2.after, framing: upright, reducedMotion: rm, dt: 1 / 15, end: endOn(upright, t, rm) });
          expectEnd(world, r2, -0.26, t, `second end, t ${t.toFixed(3)}`);
          // The first round's miss landed long ago: after the round it lies whole in the sand, never faded.
          if (dir > 0) expect(at(world, 'mango', -0.2).map(q => q.scale), `second end, t ${t.toFixed(3)}: the first miss`).toEqual([1]);
        }
        world.dispose();
      }
      // Planted fault: keeping the end's hold when play resumes (no `if (!end) this.endLatch = null`) fails here in
      // play: the new lime is not drawn, the stale hold having no size for it.
    }, SLOW);
  });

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
