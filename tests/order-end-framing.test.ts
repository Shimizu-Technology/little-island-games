/**
 * order p1.21: two end-view faults the a2 re-check found on build 39's native Simulator (spec-tall-order "The end",
 * lines 90 and 120).
 *
 * - N1: the top fruit, with its ribbon, hung about half a fruit above the tower and to one side. The engine stops on the
 *   round's last tick, and the end view drew the top fruit's settle at that tick, so a round that ended just after a
 *   catch froze it mid-settle: still at its landing place and up to SETTLE_DROP high. The settle now carries on by the
 *   end's own clock.
 * - N2: a round that ended with the tray near a side kept the tower there, with the Islander half off the screen. The
 *   end frame now fits the tower, the tray and the Islander head to feet, and moves the camera sideways as it zooms out
 *   (play/endWords.ts `endFit`, three/endView.ts `x`).
 *
 * Both are measured on the world's own camera and its drawn meshes.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Matrix4, Mesh, Quaternion, Vector3, type InstancedMesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { FRUIT_KINDS } from '../src/arcade/games/tall-order/order/levels';
import { LINK_CAP, SETTLE_SECONDS } from '../src/arcade/games/tall-order/order/tower';
import { STEP_HEIGHT, TRAY_RANGE } from '../src/arcade/games/tall-order/order/tuning';
import { FINISH_TEXT_MAX, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { endFit, ISLANDER_FEET, ISLANDER_RIGHT, ISLANDER_TOP } from '../src/arcade/games/tall-order/play/endWords';
import { SETTLE_DROP, SETTLE_SINK } from '../src/arcade/games/tall-order/three/alive';
import { endSceneAt, endSeconds, PICNIC_SECONDS, PICNIC_WALK, PICNIC_WALK_SECONDS } from '../src/arcade/games/tall-order/three/endView';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { everyLook, framingOf, ORDER_VIEWS, roundAt, toScreen, towerOf } from './helpers/order-3d';
import { heaviestLook } from './helpers/order-heaviest';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The room kept between what must be in view and the screen's edges and safe insets, in points. */
const MARGIN = 6;
const SLOW = process.env.LITTLE_ISLAND_SLOW_HOST ? 1_800_000 : 300_000;

/** The drawn tower fruit (the whole ones, in the fruit plane), bottom first: their middles, in H. */
function towerFruit(world: StandWorld): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [], m = new Matrix4(), at = new Vector3(), q = new Quaternion(), s = new Vector3();
  for (const kind of FRUIT_KINDS) {
    const mesh = world.fruit[kind].lit;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      m.decompose(at, q, s);
      if (Math.abs(at.z) < 1e-9) out.push({ x: at.x, y: at.y });
    }
  }
  return out.sort((a, b) => a.y - b.y);
}
/** The ribbons' places, bottom first. */
function ribbons(world: StandWorld): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [], m = new Matrix4(), at = new Vector3(), q = new Quaternion(), s = new Vector3();
  const mesh = world.ribbons.lit;
  for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); m.decompose(at, q, s); out.push({ x: at.x, y: at.y }); }
  return out.sort((a, b) => a.y - b.y);
}

type Box = { x0: number; x1: number; y0: number; y1: number };
const empty = (): Box => ({ x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
const grow = (b: Box, p: { x: number; y: number }) => { b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x); b.y0 = Math.min(b.y0, p.y); b.y1 = Math.max(b.y1, p.y); };
const corners = (box: Box3, m: Matrix4) => [0, 1, 2, 3, 4, 5, 6, 7].map(k => new Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(m));

/** The Islander, every visible vertex, on screen in points. */
function islanderBox(world: StandWorld, f: OrderFraming): Box {
  const b = empty(), v = new Vector3();
  world.islanderRoot.updateWorldMatrix(true, true);
  world.islanderRoot.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh || !m.visible) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) grow(b, toScreen(world, f, v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)));
  });
  return b;
}
/** The picnic (its cloth, basket and fruit, with their outlines), every vertex, on screen in points (order p1.22). */
function picnicBox(world: StandWorld, f: OrderFraming): Box {
  const b = empty(), v = new Vector3();
  world.picnic.updateWorldMatrix(true, true);
  world.picnic.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh || !m.visible) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) grow(b, toScreen(world, f, v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld)));
  });
  return b;
}
/** The whole tower and the tray on screen in points: the whole fruit, the far tower's pieces, the merged column and the tray. */
function towerBox(world: StandWorld, f: OrderFraming): Box {
  const b = empty(), m = new Matrix4();
  const instanced = (mesh: InstancedMesh) => {
    if (!mesh.visible || mesh.count === 0) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      const at = new Vector3().setFromMatrixPosition(m);
      if (mesh !== world.farPieces && Math.abs(at.z) > 1e-9) continue;
      m.premultiply(mesh.matrixWorld);
      for (const c of corners(mesh.geometry.boundingBox!, m)) grow(b, toScreen(world, f, c));
    }
  };
  for (const kind of FRUIT_KINDS) instanced(world.fruit[kind].lit);
  instanced(world.farPieces);
  const whole = (root: { updateWorldMatrix(a: boolean, b: boolean): void; traverse(fn: (o: unknown) => void): void }) => {
    root.updateWorldMatrix(true, true);
    root.traverse(o => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || !mesh.visible) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox!.isEmpty()) return;
      for (const c of corners(mesh.geometry.boundingBox!, mesh.matrixWorld)) grow(b, toScreen(world, f, c));
    });
  };
  if (world.column.visible) whole(world.column);
  whole(world.tray);
  return b;
}

describe('N1: every fruit in the end view sits nestled on the one below', () => {
  // Every height to 40 fruit, then the paths' edges and tall towers; the tray at both edges; the catch landing to
  // either side; the tower's top leaning either way; with and without Reduce Motion.
  const HEIGHTS = [...Array.from({ length: 40 }, (_, i) => i + 1), 45, 60, 79, 80, 81, 100, 119, 120, 121, 160, 161, 170, 300, 600];
  it.each([false, true])('a round that ends on the tick of a catch, Reduce Motion %s', rm => {
    const world = new StandWorld(defaultLook), f = framingOf(ORDER_VIEWS[4]);
    let worst = { gap: 0, side: 0, at: '' };
    for (const n of HEIGHTS) for (const tray of [-TRAY_RANGE, TRAY_RANGE]) for (const land of [-0.05, 0.05]) for (const lean of [-1, 1]) {
      const s = roundAt(tray, towerOf(n), false, { ribbons: [n] }), kept = s.bend.lean.length;
      const leans = s.bend.lean.map((_, i) => (i >= kept - 6 && i < kept - 1 ? lean * LINK_CAP : 0));
      // The last fruit was caught on the round's last tick, landing `land` aside of the fruit below.
      const x = Math.max(-TRAY_RANGE, Math.min(TRAY_RANGE, tray + land));
      const state = { ...s, bend: { ...s.bend, lean: leans, settle: { at: s.tick, x } } }, hH = n * STEP_HEIGHT;
      const shown = endSeconds(hH, rm), last = shown + PICNIC_SECONDS;
      // The board's own end frame (play/endWords.ts, endFit), so the end shows the whole tower.
      const fit = endFit(f, tray, hH, { tall: `${n} fruit tall!`, picnic: 'Picnic time!' }, 1, FINISH_TEXT_MAX);
      // The settled end: where every fruit and ribbon rests (from the tray), once the walk has ended.
      const rest = (t: number) => {
        const scene = endSceneAt(hH, t, rm, undefined, fit.zoom, fit.shift, fit.lower).scene;
        world.update({ state, framing: f, reducedMotion: rm, dt: 1 / 30, end: scene });
        const shift = PICNIC_WALK * scene.walk;
        return { fruit: towerFruit(world).map(p => ({ x: p.x - shift, y: p.y })), ribbon: ribbons(world).map(p => ({ x: p.x - shift, y: p.y })) };
      };
      const settled = rest(last);
      for (let t = 0; t <= last; t += 1 / 30) {
        const tag = `${n} fruit, tray ${tray}, landing ${land}, lean ${lean}, t ${t.toFixed(3)}`;
        const { fruit, ribbon } = rest(t);
        for (let i = 1; i < fruit.length; i++) {
          const gap = fruit[i].y - fruit[i - 1].y - STEP_HEIGHT, side = Math.abs(fruit[i].x - fruit[i - 1].x);
          if (Math.abs(gap) > Math.abs(worst.gap)) worst = { ...worst, gap, at: tag };
          if (side > worst.side) worst = { ...worst, side };
          if (t >= SETTLE_SECONDS) {
            // Nestled: on the one below within the settle's bounce, and aside of it by no more than one link's lean.
            expect(Math.abs(gap), `${tag}: fruit ${i} floats`).toBeLessThanOrEqual(SETTLE_SINK + 1e-6);
            expect(side, `${tag}: fruit ${i} aside`).toBeLessThanOrEqual(LINK_CAP + 1e-6);
          } else {
            // Through the catch's own settle, never higher than where it was caught.
            expect(gap, `${tag}: fruit ${i} above its catch`).toBeLessThanOrEqual(SETTLE_DROP + 1e-6);
          }
        }
        if (t >= SETTLE_SECONDS) {
          // The top fruit and its ribbon rest where they rest at the end, the walk aside.
          // (Each is in view when anything drawn stands within half a step under where it rests: a float only lifts it.)
          const top = fruit[fruit.length - 1], restTop = settled.fruit[settled.fruit.length - 1];
          if (top && restTop && top.y > restTop.y - STEP_HEIGHT / 2) {
            expect(Math.abs(top.y - restTop.y), `${tag}: top fruit height`).toBeLessThanOrEqual(SETTLE_SINK + 1e-6);
            expect(Math.abs(top.x - restTop.x), `${tag}: top fruit side`).toBeLessThanOrEqual(1e-6);
          }
          const r = ribbon[ribbon.length - 1], sr = settled.ribbon[settled.ribbon.length - 1];
          if (r && sr && r.y > sr.y - STEP_HEIGHT / 2) {
            expect(Math.abs(r.y - sr.y), `${tag}: top ribbon height`).toBeLessThanOrEqual(SETTLE_SINK + 1e-6);
            expect(Math.abs(r.x - sr.x), `${tag}: top ribbon side`).toBeLessThanOrEqual(1e-6);
          }
        }
      }
    }
    console.log(`nestle, Reduce Motion ${rm}: largest gap ${worst.gap.toFixed(4)} H, largest step aside ${worst.side.toFixed(4)} H (${worst.at})`);
    world.dispose();
    // Planted fault: the end view drawing the settle at the engine's last tick (s.tick, as on b2a446c6) leaves the top
    // fruit SETTLE_DROP high and at its landing place for the whole end: it fails at 2 fruit, t 0.2 s, 0.06 H above.
  }, SLOW);
});

describe('N2: the end frame has the whole tower, the tray and the Islander head to feet in view, and the picnic', () => {
  // The tray's end place swept across the envelope at 2, 22 (the build-39 round), 90, 170 and 600 fruit, on every view,
  // at text 1 and 1.3, with and without Reduce Motion: the end view's final frame, and after the walk to the picnic.
  // G3 (order p1.22): the picnic's cloth and basket are whole in view too, with the Islander's margin.
  const TRAYS = Array.from({ length: 7 }, (_, i) => -TRAY_RANGE + (i * 2 * TRAY_RANGE) / 6);
  it.each([[1, false], [1.3, false], [1, true], [1.3, true]] as const)('text %s, Reduce Motion %s', (fontScale, rm) => {
    const world = new StandWorld(heaviestLook());
    let tightest = { room: Infinity, at: '' }, moved = 0, lowered = 0;
    for (const v of ORDER_VIEWS) {
      const inset = { top: v.top, bottom: v.bottom, left: v.left ?? 0, right: v.right ?? 0 };
      const f = framingOf(v, true, fontScale);
      for (const n of [2, 22, 90, 170, 600]) TRAYS.forEach((tray, k) => {
        const helper = k % 2 === 1, hH = n * STEP_HEIGHT;
        const fit = endFit(f, tray, hH, { tall: `${n} fruit tall!`, picnic: 'Picnic time!' }, fontScale, FINISH_TEXT_MAX, inset.left, inset.right);
        moved = Math.max(moved, Math.abs(fit.shift)); lowered = Math.max(lowered, fit.lower);
        const state = roundAt(tray, towerOf(n), helper, { ribbons: [n] }), shown = endSeconds(hH, rm);
        for (const t of [shown, shown + PICNIC_WALK_SECONDS + 0.05]) {
          const tag = `${v.label}, text ${fontScale}, ${n} fruit, tray ${tray.toFixed(2)}${helper ? ' (Helper)' : ''}, t ${t.toFixed(2)}`;
          world.update({ state, framing: f, reducedMotion: rm, dt: 1 / 60, end: endSceneAt(hH, t, rm, undefined, fit.zoom, fit.shift, fit.lower).scene });
          const me = islanderBox(world, f), tower = towerBox(world, f), picnic = picnicBox(world, f);
          const left = inset.left + MARGIN, right = v.w - inset.right - MARGIN, bottom = v.h - inset.bottom - MARGIN;
          for (const [what, b] of [['Islander', me], ['tower and tray', tower], ['picnic', picnic]] as const) {
            expect(b.x0, `${tag}: ${what} left edge`).toBeGreaterThanOrEqual(left);
            expect(b.x1, `${tag}: ${what} right edge`).toBeLessThanOrEqual(right);
            expect(b.y1, `${tag}: ${what} bottom edge`).toBeLessThanOrEqual(bottom);
            const room = Math.min(b.x0 - left, right - b.x1, bottom - b.y1);
            if (room < tightest.room) tightest = { room, at: `${tag}, ${what}` };
          }
          // Head to feet: the Islander's head is below the end's words, the tower's top under them too.
          expect(me.y0, `${tag}: Islander's head`).toBeGreaterThanOrEqual(fit.bottom);
          expect(tower.y0, `${tag}: tower's top`).toBeGreaterThanOrEqual(fit.bottom);
        }
      });
    }
    console.log(`framing, text ${fontScale}, Reduce Motion ${rm}: tightest ${tightest.room.toFixed(1)} pt (${tightest.at}); largest sideways move ${moved.toFixed(3)} H, largest move down ${lowered.toFixed(3)} H`);
    world.dispose();
    // Planted faults, each failing: the old framing (b2a446c6's endFit: the zoom fitted about the envelope's middle, the
    // tray's line where play holds it) leaves the Islander's feet 42 pt past the bottom margin at 320 x 800; this
    // framing with no sideways move leaves the Islander 19 pt past the right margin after the walk, the tray at the left;
    // 93429ab1's endFit (no picnic in the framing) leaves the picnic's cloth past the right margin on the phones.
  }, SLOW);

  it('the Islander constants hold every look, as drawn in the end frame', () => {
    // endFit plans with ISLANDER_RIGHT, ISLANDER_TOP and ISLANDER_FEET: every look's rig is inside them.
    const f = framingOf(ORDER_VIEWS[4]);
    let most = { right: 0, top: 0, feet: 0 };
    for (const look of everyLook()) {
      const world = new StandWorld(look);
      for (const tray of [-TRAY_RANGE, 0, TRAY_RANGE]) for (const n of [1, 30]) {
        const hH = n * STEP_HEIGHT, scene = endSceneAt(hH, endSeconds(hH), false).scene;
        world.update({ state: roundAt(tray, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60, end: scene });
        const perH = f.H / scene.zoom, b = islanderBox(world, f), from = f.middle + (tray - scene.x) * perH;
        most = { right: Math.max(most.right, (b.x1 - from) / perH), top: Math.max(most.top, (f.line - b.y0) / perH), feet: Math.max(most.feet, (b.y1 - f.line) / perH) };
      }
      world.dispose();
    }
    console.log('Islander as drawn (H):', most);
    expect(most.right).toBeLessThan(ISLANDER_RIGHT);
    expect(most.top).toBeLessThan(ISLANDER_TOP);
    expect(most.feet).toBeLessThan(ISLANDER_FEET);
  }, SLOW);

  it('moves the camera only as far as it must, and not at all from play\'s frame; the moves follow the zoom, only ever down', () => {
    const words = { tall: '22 fruit tall!', picnic: 'Picnic time!' }, at = (v: number, tray: number) => endFit(framingOf(ORDER_VIEWS[v]), tray, 22 * STEP_HEIGHT, words, 1, FINISH_TEXT_MAX);
    // Where the screen is wide enough, a centred tray needs no move: the end frame is the one #658 drew.
    for (const label of ['iPad mini sideways', 'web 1280']) expect(at(ORDER_VIEWS.findIndex(v => v.label === label), 0).shift, label).toBe(0);
    // On a phone the walk to the picnic takes the Islander past the right edge from any tray place, and the picnic's
    // right edge (it lies where it lies, whatever the tray) past it too (order p1.22): the camera moves right, never less
    // for a tray further right.
    expect(at(4, -TRAY_RANGE).shift).toBeLessThanOrEqual(at(4, 0).shift);
    expect(at(4, 0).shift).toBeLessThanOrEqual(at(4, TRAY_RANGE).shift);
    const fit = at(4, TRAY_RANGE);
    expect(fit.shift).toBeGreaterThan(0);
    for (const rm of [false, true]) for (const n of [22, 90, 170]) {
      const hH = n * STEP_HEIGHT;
      let prev = Infinity;
      for (let t = 0; t <= endSeconds(hH, rm); t += 1 / 60) {
        const e = endSceneAt(hH, t, rm, undefined, fit.zoom, fit.shift, fit.lower).scene, plain = endSceneAt(hH, t, rm, undefined, fit.zoom).scene;
        const u = (e.zoom - 1) / (fit.zoom - 1);
        expect(e.x).toBeCloseTo(fit.shift * u, 9);
        expect(e.bottomH).toBeCloseTo(plain.bottomH - fit.lower * u, 9);
        if (e.zoom === 1) { expect(e.x).toBe(0); expect(e.bottomH).toBe(plain.bottomH); }
        expect(e.bottomH, `${n} fruit at ${t}`).toBeLessThanOrEqual(prev + 1e-12);
        prev = e.bottomH;
      }
      const last = endSceneAt(hH, endSeconds(hH, rm), rm, undefined, fit.zoom, fit.shift, fit.lower).scene;
      expect(last.x).toBeCloseTo(fit.shift, 9);
      expect(last.bottomH).toBeCloseTo(-fit.lower, 9);
    }
  });
});

