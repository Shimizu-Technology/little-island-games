/**
 * order p1.09 (issue #505): Tall Order's 3D beach, built, updated and freed without a screen (spec-tall-order "View",
 * "The tower", "Islander", "Performance", and the scene seam's line in "Testing"). The issue's numbers are written out:
 * drawn and tested places agree within 1% of H, the palm tops start about 1 H up and the clouds about 2 H up, a frame
 * costs at most 120 draw calls and 120,000 triangles, and nothing grows in GPU memory over ten rounds.
 *
 * Everything drawn is measured through the world's own PerspectiveCamera, as tests/flight-world-view.test.ts does.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Color, Matrix4, Mesh, PerspectiveCamera, Raycaster, Vector2, Vector3, type BufferGeometry, type InstancedMesh, type Material, type Object3D } from 'three';
import { defaultLook, type IslanderLook } from '../src/islander/look';
import { islanderStyle } from '../src/arcade/kit3d/islander';
import { cameraBottom, catchLine } from '../src/arcade/games/tall-order/order/camera';
import { MOST_FALLING, SAND_KEPT, type OrderFruit, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { bendStep, catchPiece, createBend, KEPT_PIECES, pieceOffsets } from '../src/arcade/games/tall-order/order/tower';
import { FRUIT_SIZE, HELPER_TRAY_WIDTH, STEP_HEIGHT, TRAY_WIDTH } from '../src/arcade/games/tall-order/order/tuning';
import { COLUMN_UNKNOWN, FRUIT_COLOURS, FRUIT_DEPTH, PALMS } from '../src/arcade/games/tall-order/three/pieces';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { FACE_MIDDLE, ISLANDER_SIDE, MID_SKY } from '../src/arcade/games/tall-order/three/view';
import type { OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { everyLook, framingOf, ORDER_VIEWS, roundAt, toScreen, towerOf, viewNamed } from './helpers/order-3d';
import { heaviestLook } from './helpers/order-heaviest';
import { play } from './helpers/order-driver';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The issue's numbers. */
const ONE_PERCENT = 0.01, PALMS_FROM = 1, CLOUDS_AT = 2, MOST_DRAWS = 120, MOST_TRIANGLES = 120_000, ROUNDS = 10, ABOUT = 0.15;
const R = FRUIT_SIZE / 2;

type Drawn = { minX: number; maxX: number; minY: number; maxY: number };
/** Where a mesh (or instance `i` of one) is drawn, in the engine's H: x from the envelope's middle, y above the tray's line. */
function drawn(world: StandWorld, f: OrderFraming, mesh: Mesh | InstancedMesh, i = -1): Drawn {
  const m = new Matrix4(), v = new Vector3();
  mesh.updateWorldMatrix(true, false);
  if (i >= 0) (mesh as InstancedMesh).getMatrixAt(i, m); else m.identity();
  m.premultiply(mesh.matrixWorld);
  const p = mesh.geometry.getAttribute('position'), out: Drawn = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (let k = 0; k < p.count; k++) {
    const s = toScreen(world, f, v.fromBufferAttribute(p, k).applyMatrix4(m));
    const x = (s.x - f.middle) / f.H, y = (f.line - s.y) / f.H + world.bottom;
    out.minX = Math.min(out.minX, x); out.maxX = Math.max(out.maxX, x); out.minY = Math.min(out.minY, y); out.maxY = Math.max(out.maxY, y);
  }
  return out;
}

/** Every fruit drawn, by kind and instance, with where it is drawn. */
function drawnFruit(world: StandWorld, f: OrderFraming) {
  const out: { kind: FruitKind; d: Drawn; z: number }[] = [];
  const m = new Matrix4(), v = new Vector3();
  for (const kind of FRUIT_KINDS) {
    const mesh = world.fruit[kind].lit;
    for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); v.setFromMatrixPosition(m); out.push({ kind, d: drawn(world, f, mesh, i), z: v.z }); }
  }
  return out;
}

/** A tower of `n` bent by a drag of the tray from 0 to `to` over `ticks`, its top caught `since` ticks ago. */
function bentRound(n: number, to: number, ticks: number, extra: Partial<OrderState> = {}): OrderState {
  let b = createBend(0);
  for (let i = 0; i < Math.min(n, KEPT_PIECES); i++) b = catchPiece(b, 0, 0);
  let x = 0;
  for (let t = 0; t < ticks; t++) { x += to / ticks; b = bendStep(b, x); }
  const s = roundAt(x, towerOf(n));
  return { ...s, bend: { ...b, settle: n ? { at: s.tick - 1000, x } : null }, ...extra };
}
const falling = (n: number, kind: FruitKind, x: number, bottom: number, tick: number): OrderFruit => ({ n, kind, order: 0, x, at: tick, from: bottom, fall: 0.32, tag: 'needed' });

describe('the camera', () => {
  it('moves only straight up and down: never turned, tilted or shaken, on every view', () => {
    const world = new StandWorld(defaultLook);
    for (const v of ORDER_VIEWS) {
      const f = framingOf(v);
      let first: Vector3 | null = null;
      for (const n of [0, 1, 7, 8, 30, 120, 600]) {
        world.update({ state: roundAt(0, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60 });
        const c = world.camera, q = c.quaternion;
        expect([q.x, q.y, q.z, q.w], v.label).toEqual([0, 0, 0, 1]);
        expect((c.rotation.toArray().slice(0, 3) as number[]).map(Math.abs), v.label).toEqual([0, 0, 0]);
        first ??= c.position.clone();
        expect(c.position.x, v.label).toBe(first.x);
        expect(c.position.z, v.label).toBe(first.z);
        // Only its height follows the engine's camera.
        expect(c.position.y - world.bottom, v.label).toBeCloseTo(first.y, 12);
      }
    }
    world.dispose();
  });

  it('through a whole round, frame by frame, only ever rises with the engine\'s eased camera', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    const run = play('w1-3', 11, () => true, { seconds: 40, keep: 1 });
    let last = -Infinity, x0: number | null = null;
    for (const s of run.states) {
      world.update({ state: s, framing: f, reducedMotion: false, dt: 1 / 60 });
      const c = world.camera;
      expect(c.position.y).toBeGreaterThanOrEqual(last - 1e-12);
      expect(world.bottom).toBe(cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks));
      x0 ??= c.position.x;
      expect(c.position.x).toBe(x0);
      expect(c.quaternion.equals(new PerspectiveCamera().quaternion)).toBe(true);
      last = c.position.y;
    }
    expect(world.bottom).toBeGreaterThan(0.3);
    world.dispose();
    // Planted fault: a camera turned by 0.01 rad about x (a tilt) fails the first test's quaternion check.
  });
});

describe('hit accuracy: drawn and tested places agree within 1% of H, with the bend', () => {
  it('falling fruit, the bent tower and the catch line, on every view, climbed or not, with Reduce Motion and without', () => {
    const world = new StandWorld(defaultLook);
    let worst = 0, at = '';
    const check = (got: number, want: number, tag: string) => {
      const e = Math.abs(got - want);
      if (e > worst) { worst = e; at = tag; }
      expect(e, tag).toBeLessThanOrEqual(ONE_PERCENT);
    };
    for (const v of ORDER_VIEWS) {
      const f = framingOf(v);
      for (const n of [0, 1, 2, 6, 30]) for (const drag of [0, 0.12, -0.24]) for (const rm of [true, false]) {
        const base = bentRound(n, drag, 30), tick = base.tick, cam = cameraBottom(base.camera, base.height, base.tick, base.tune.easeTicks);
        const fruit = [falling(0, 'mango', -0.12, cam + 0.9, tick), falling(1, 'lime', 0.0, cam + 0.5, tick), falling(2, 'banana', 0.12, catchLine(n) + 0.02, tick)];
        const s = { ...base, fruit };
        world.update({ state: s, framing: f, reducedMotion: rm, dt: 1 / 60 });
        const tag = `${v.label}, ${n} fruit, drag ${drag}${rm ? ', Reduce Motion' : ''}`;
        const shown = drawnFruit(world, f);
        // What is on screen: from the screen's bottom edge to its top, in the fruit plane.
        const onScreen = (bottom: number) => bottom >= cam - (f.height - f.line) / f.H && bottom + FRUIT_SIZE <= cam + f.line / f.H;
        // Each falling fruit: its middle sideways and its bottom.
        for (const fr of fruit) {
          const d = shown.find(x => x.kind === fr.kind && Math.abs((x.d.minX + x.d.maxX) / 2 - fr.x) < 0.03 && Math.abs(x.d.minY - bottomAt(fr.from, fr.at, s.tick, fr.fall)) < 0.03)!;
          expect(d, tag).toBeDefined();
          check((d.d.minX + d.d.maxX) / 2, fr.x, `${tag}: ${fr.kind} middle`);
          check(d.d.minY, bottomAt(fr.from, fr.at, s.tick, fr.fall), `${tag}: ${fr.kind} bottom`);
        }
        // Each kept tower fruit at its bent place: the engine's pieceOffsets, from the tray.
        const bent = pieceOffsets(s.bend, s.tick, s.tray.x), straight = s.height - bent.length;
        for (let k = 0; k < bent.length; k++) {
          const i = straight + k, x = s.tray.x + bent[k], bottom = (i + 1) * STEP_HEIGHT - FRUIT_SIZE;
          if (!onScreen(bottom)) continue;
          const d = shown.find(e => Math.abs(e.d.minY - bottom) < 0.02 && Math.abs((e.d.minX + e.d.maxX) / 2 - x) < 0.02);
          expect(d, `${tag}: tower fruit ${i}`).toBeDefined();
          check((d!.d.minX + d!.d.maxX) / 2, x, `${tag}: tower fruit ${i} middle`);
          check(d!.d.minY, bottom, `${tag}: tower fruit ${i} bottom`);
          // The drawn catch line is the engine's: the top fruit's top.
          if (i === s.height - 1) check(d!.d.maxY, catchLine(s.height), `${tag}: catch line`);
        }
        // On the empty tray the catch line is the tray's top, and the tray is drawn where the engine has it.
        if (n === 0) {
          const tray = world.tray.children.find(c => (c as Mesh).visible && (c as Mesh).material === world.sceneryLit) as Mesh;
          const d = drawn(world, f, tray);
          check(d.maxY, catchLine(0), `${tag}: tray's line`);
          check((d.minX + d.maxX) / 2, s.tray.x, `${tag}: tray middle`);
          check(d.maxX - d.minX, TRAY_WIDTH, `${tag}: tray width`);
        }
      }
    }
    console.log('hit accuracy: worst drawn-to-engine gap', worst, 'H at', at);
    world.dispose();
    // Planted fault: drawing the tower straight over the tray (no pieceOffsets) misses a dragged tower by up to 0.05 H.
  });

  it('the settle is drawing only: on the catch tick the fruit is drawn where it was tested, and settled it is nestled within the 1%', () => {
    // order p1.18: the caught fruit sinks from where it was tested into its nestled place (tests/order-alive.test.ts
    // measures the curve). Here only the two ends, through the real camera, with Reduce Motion and without.
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('narrow iPad window'));
    const s0 = roundAt(0, towerOf(3));
    for (const rm of [false, true]) {
      world.update({ state: { ...s0, bend: { ...s0.bend, settle: { at: s0.tick, x: 0 } } }, framing: f, reducedMotion: rm, dt: 1 / 60 });
      const caught = drawnFruit(world, f).reduce((a, b) => (b.d.maxY > a.d.maxY ? b : a));
      expect(Math.abs(caught.d.minY - catchLine(2)), rm ? 'Reduce Motion' : 'settle').toBeLessThanOrEqual(ONE_PERCENT);
      world.update({ state: { ...s0, bend: { ...s0.bend, settle: { at: s0.tick - 41, x: 0 } } }, framing: f, reducedMotion: rm, dt: 1 / 60 });
      const settled = drawnFruit(world, f).reduce((a, b) => (b.d.maxY > a.d.maxY ? b : a));
      expect(Math.abs(settled.d.maxY - catchLine(3)), rm ? 'Reduce Motion' : 'settle').toBeLessThanOrEqual(ONE_PERCENT);
    }
    world.dispose();
    // Planted fault: drawing the caught fruit nestled at once (no lift) puts its bottom 0.06 H under the line it was tested on.
  });

  it('a real round, frame by frame: every drawn fruit is where the engine has it', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPad mini sideways'));
    const run = play('w1-2', 5, (_fr, s) => s.drops % 3 !== 0, { seconds: 30, keep: 1 });
    let checked = 0;
    for (const s of run.states.filter((_, i) => i % 7 === 0)) {
      world.update({ state: s, framing: f, reducedMotion: true, dt: 1 / 60 });
      const shown = drawnFruit(world, f);
      for (const fr of s.fruit) {
        const b = bottomAt(fr.from, fr.at, s.tick, fr.fall), w = world.window;
        // A fruit whose bottom has not yet come in through the window's edge is not drawn (it grows in whole, order p1.18).
        if (w.normal.x * fr.x + w.normal.y * b + w.constant <= 0) continue;
        const d = shown.find(x => x.kind === fr.kind && Math.abs((x.d.minX + x.d.maxX) / 2 - fr.x) <= ONE_PERCENT && Math.abs(x.d.minY - b) <= ONE_PERCENT);
        expect(d, `tick ${s.tick} fruit ${fr.n}`).toBeDefined();
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
    world.dispose();
  });
});

describe('the Islander', () => {
  it('is built from the child\'s saved look, with the front face', () => {
    for (const look of [defaultLook, { ...defaultLook, skinTone: 'cocoa', hairStyle: 'afro-puffs', hat: 'cap' } as IslanderLook]) {
      const world = new StandWorld(look);
      const head = world.islander.head, meshes = head.children.filter(c => (c as Mesh).isMesh) as Mesh[];
      const face = meshes[meshes.length - 1];
      expect(face.material).toBe(world.materials.lit);
      expect(face.geometry.getAttribute('position').count).toBeGreaterThan(500);
      const skin = new Color(islanderStyle(look).skin), c = meshes[0].geometry.getAttribute('color');
      let found = false;
      for (let i = 0; i < c.count && !found; i++) found = Math.abs(c.getX(i) - skin.r) < 1e-6 && Math.abs(c.getY(i) - skin.g) < 1e-6 && Math.abs(c.getZ(i) - skin.b) < 1e-6;
      expect(found, look.skinTone).toBe(true);
      world.dispose();
    }
  });

  it('holds the tray at shoulder height out to one fixed side, and steps to follow it; Reduce Motion glides', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    const at = (o: Object3D, local = new Vector3()) => { o.updateWorldMatrix(true, false); const s = toScreen(world, f, local.applyMatrix4(o.matrixWorld)); return { x: (s.x - f.middle) / f.H, y: (f.line - s.y) / f.H }; };
    for (const tray of [-0.12, 0, 0.12]) {
      world.update({ state: roundAt(tray, towerOf(2)), framing: f, reducedMotion: true, dt: 0 });
      const r = world.islander, shoulder = at(r.armR), hand = at(r.foreR, new Vector3(0, -0.28, 0)), body = at(r.spine);
      // Always on the same side of the tray, the face's middle FACE_MIDDLE out.
      expect(ISLANDER_SIDE * (body.x - tray)).toBeCloseTo(FACE_MIDDLE, 2);
      // The shoulder is at the tray's line, and the hand under the tray, between its middle and the Islander.
      expect(Math.abs(shoulder.y)).toBeLessThan(0.02);
      expect(hand.y).toBeLessThan(0);
      expect(hand.y).toBeGreaterThan(-0.1);
      expect(ISLANDER_SIDE * (hand.x - tray)).toBeGreaterThan(0);
      expect(ISLANDER_SIDE * (hand.x - tray)).toBeLessThan(TRAY_WIDTH / 2);
    }
    for (const rm of [false, true]) {
      let most = 0, x = -0.12;
      for (let i = 0; i < 60; i++) {
        x = Math.min(0.12, x + 0.008);
        world.update({ state: roundAt(x, towerOf(2)), framing: f, reducedMotion: rm, dt: 1 / 60 });
        most = Math.max(most, Math.abs(world.islander.thighL.rotation.x));
      }
      if (rm) expect(most).toBe(0); else expect(most).toBeGreaterThan(0.1);
    }
    world.dispose();
  });

  it('falling fruit always draw in front of the Islander, for every look', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    let front = -Infinity;
    for (const look of everyLook()) {
      world.setLook(look);
      world.update({ state: { ...roundAt(0.12, towerOf(2)), fruit: [falling(0, 'papaya', 0.2, 0.1, 2000)] }, framing: f, reducedMotion: true, dt: 0 });
      front = Math.max(front, new Box3().setFromObject(world.islanderRoot).max.z);
    }
    // Every fruit's back is nearer the camera than any part of any Islander.
    const backs = drawnFruit(world, f).map(d => d.z - FRUIT_DEPTH / 2);
    expect(Math.min(...backs)).toBeGreaterThan(front);
    console.log('Islander front (z, H):', front, 'fruit back:', Math.min(...backs));
    world.dispose();
    // Planted fault: an Islander standing in the fruit plane (FACE_PLANE = 0) fails this.
  });

  it('every wardrobe choice keeps the tray in view at both tray ends, with a short tower at the start', () => {
    const world = new StandWorld(defaultLook);
    for (const look of everyLook().filter((_, i) => i % 4 === 0)) {
      world.setLook(look);
      for (const v of ORDER_VIEWS) {
        const f = framingOf(v);
        for (const tray of [-0.12, 0.12]) for (const helper of [false, true]) {
          world.update({ state: roundAt(tray, towerOf(2), helper), framing: f, reducedMotion: true, dt: 0 });
          const t = world.tray.children.find(c => (c as Mesh).visible && (c as Mesh).material === world.sceneryLit) as Mesh, d = drawn(world, f, t);
          expect(d.maxX - d.minX).toBeCloseTo(helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH, 2);
          expect(f.middle + d.minX * f.H, v.label).toBeGreaterThanOrEqual(f.envelope.x0 - 1);
          expect(f.middle + d.maxX * f.H, v.label).toBeLessThanOrEqual(f.envelope.x1 + 1);
          expect(f.line - d.minY * f.H, v.label).toBeLessThanOrEqual(f.height);
        }
      }
    }
    world.dispose();
  });
});

describe('the backdrop climbs from the sand past the palm tops into a cloud sky', () => {
  const visibleIn = (world: StandWorld, o: Object3D) => {
    const b = new Box3().setFromObject(o), cam = world.camera;
    const corners = [b.min, b.max, new Vector3(b.min.x, b.max.y, b.max.z), new Vector3(b.max.x, b.min.y, b.min.z)].map(p => p.clone().project(cam));
    return corners.some(p => p.y >= -1 && p.y <= 1) || (Math.min(...corners.map(p => p.y)) < -1 && Math.max(...corners.map(p => p.y)) > 1);
  };

  it('palm tops from about 1 H, clouds from about 2 H', () => {
    expect(Math.min(...PALMS.map(p => p.top))).toBeGreaterThanOrEqual(PALMS_FROM);
    expect(Math.min(...PALMS.map(p => p.top))).toBeLessThanOrEqual(PALMS_FROM + ABOUT);
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    // The crowns are built for the screen on the first frame (three/edges.ts).
    world.update({ state: roundAt(0), framing: f, reducedMotion: true, dt: 0 });
    const crowns = new Box3().setFromObject(world.palms.children[0]);
    expect(crowns.min.y).toBeGreaterThanOrEqual(PALMS_FROM - ABOUT);
    world.update({ state: roundAt(0, towerOf(40)), framing: f, reducedMotion: true, dt: 0 });
    const m = new Matrix4(), v = new Vector3();
    let lowest = Infinity;
    for (let i = 0; i < world.clouds.count; i++) { world.clouds.getMatrixAt(i, m); lowest = Math.min(lowest, v.setFromMatrixPosition(m).y); }
    expect(lowest).toBeGreaterThanOrEqual(CLOUDS_AT);
    expect(lowest).toBeLessThanOrEqual(CLOUDS_AT + ABOUT * 2);
    world.dispose();
  });

  it('the sand draws to the screen\'s edges at the start, on every view', () => {
    const world = new StandWorld(defaultLook), ray = new Raycaster();
    for (const view of ORDER_VIEWS) {
      const f = framingOf(view);
      world.update({ state: roundAt(0), framing: f, reducedMotion: true, dt: 0 });
      world.sand.updateWorldMatrix(true, false);
      for (const [x, y] of [[0, f.height], [f.width, f.height], [f.width / 2, f.height], [0, f.line], [f.width, f.line], [0, f.line + (f.height - f.line) / 2]]) {
        ray.setFromCamera(new Vector2((x / f.width) * 2 - 1, 1 - (y / f.height) * 2), world.camera);
        expect(ray.intersectObject(world.sand, false).length, `${view.label} at ${x}, ${y}`).toBeGreaterThan(0);
      }
    }
    world.dispose();
  });

  it('above the clouds\' start it stays a cloud sky, however tall the tower', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPad mini sideways'));
    for (const n of [0, 120, 600, 2000, 5000]) {
      world.update({ state: roundAt(0, towerOf(n)), framing: f, reducedMotion: true, dt: 0 });
      const bg = (world.scene.background as Color).getHexString();
      if (world.bottom >= CLOUDS_AT) {
        expect(bg, `${n} fruit`).toBe(new Color(MID_SKY).getHexString());
        expect(world.clouds.count, `${n} fruit`).toBeGreaterThan(3);
        expect(visibleIn(world, world.sand), `${n} fruit`).toBe(false);
        expect(visibleIn(world, world.palms), `${n} fruit`).toBe(false);
        expect(visibleIn(world, world.stand), `${n} fruit`).toBe(false);
      } else {
        expect(visibleIn(world, world.sand)).toBe(true);
        expect(visibleIn(world, world.stand)).toBe(true);
      }
    }
    world.dispose();
  });
});

describe('a very tall tower', () => {
  it('draws the top 120 fruit as pieces, and below them one merged column in their colours with ribbon bands', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    const kinds = towerOf(600), ribbons = Array.from({ length: 200 }, (_, i) => (i + 1) * 3);
    world.update({ state: roundAt(0.05, kinds, false, { ribbons }), framing: f, reducedMotion: true, dt: 0 });
    // The pieces drawn are kept ones (the top 120), and every kept piece on screen is drawn.
    const tower = drawnFruit(world, f), kept0 = (600 - KEPT_PIECES) * STEP_HEIGHT - R;
    expect(tower.length).toBeGreaterThan(5);
    expect(Math.min(...tower.map(t => (t.d.minY + t.d.maxY) / 2))).toBeGreaterThanOrEqual(kept0 + STEP_HEIGHT - ONE_PERCENT);
    expect(tower.length).toBeLessThanOrEqual(KEPT_PIECES);
    expect(world.column.visible).toBe(true);
    expect(world.column.position.x).toBe(0.05);
    const g = world.column.geometry as BufferGeometry, c = g.getAttribute('color'), seen = new Set<string>();
    for (let i = 0; i < c.count; i++) seen.add(new Color(c.getX(i), c.getY(i), c.getZ(i)).getHexString());
    for (const k of new Set(kinds.slice(0, 600 - KEPT_PIECES))) expect(seen.has(new Color(FRUIT_COLOURS[k]).getHexString()), k).toBe(true);
    expect(seen.has(new Color('#3C8D3A').getHexString())).toBe(true);
    g.computeBoundingBox();
    // The column's top is its top fruit's; its ribbon bands sit under each order's last fruit's middle (order p1.18).
    expect(g.boundingBox!.max.y).toBeCloseTo((600 - KEPT_PIECES) * STEP_HEIGHT, 4);
    // Kept ribbons are tied round their own fruit.
    expect(world.ribbons.lit.count).toBeGreaterThan(0);
    expect(world.ribbons.lit.count).toBeLessThanOrEqual(ribbons.filter(r => r > 600 - KEPT_PIECES && r <= 600).length);
    // Past the 2,000 fruit whose kinds are kept, only the count: drawn in the column's plain colour.
    world.update({ state: roundAt(0, towerOf(2500).slice(-2000).concat([]), false, { height: 2500 }), framing: f, reducedMotion: true, dt: 0 });
    const c2 = world.column.geometry.getAttribute('color'), seen2 = new Set<string>();
    for (let i = 0; i < c2.count; i++) seen2.add(new Color(c2.getX(i), c2.getY(i), c2.getZ(i)).getHexString());
    expect(seen2.has(new Color(COLUMN_UNKNOWN).getHexString())).toBe(true);
    world.dispose();
  });
});

describe('the tray\'s shadow once the camera climbs', () => {
  it('shows only once the camera climbs, at the tray, at the tray\'s width, its lowest point at least the bottom safe inset plus 0.06 H above the screen\'s bottom edge, on every view', () => {
    const world = new StandWorld(defaultLook), worst = { gap: Infinity, at: '' };
    for (const v of ORDER_VIEWS) for (const freePlay of [false, true]) for (const helper of [false, true]) for (const tray of [-0.12, 0, 0.12]) {
      const f = framingOf(v, freePlay), tag = `${v.label}${freePlay ? ' Free Play' : ''}${helper ? ', Helper' : ''}, tray ${tray}`;
      world.update({ state: roundAt(tray, towerOf(3), helper), framing: f, reducedMotion: true, dt: 0 });
      expect(world.bottom, tag).toBe(0);
      expect(world.shadow.visible, tag).toBe(false);
      for (const n of [24, 60, 400]) {
        world.update({ state: roundAt(tray, towerOf(n), helper), framing: f, reducedMotion: true, dt: 0 });
        expect(world.bottom, tag).toBeGreaterThan(0);
        expect(world.shadow.visible, tag).toBe(true);
        const d = drawn(world, f, world.shadow);
        // Its width and middle are the tray's, through the real camera.
        expect((d.minX + d.maxX) / 2, tag).toBeCloseTo(tray, 6);
        expect(d.maxX - d.minX, tag).toBeCloseTo(helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH, 6);
        // Its lowest point on screen, in points above the bottom safe inset (spec-tall-order "View", the climbed camera).
        world.shadow.updateWorldMatrix(true, false);
        const p = world.shadow.geometry.getAttribute('position'), v3 = new Vector3();
        let lowest = -Infinity;
        for (let k = 0; k < p.count; k++) lowest = Math.max(lowest, toScreen(world, f, v3.fromBufferAttribute(p, k).applyMatrix4(world.shadow.matrixWorld)).y);
        const gap = (f.height - f.insets.bottom - lowest) / f.H;
        expect(gap, tag).toBeGreaterThan(0.06 + 0.001);
        if (gap < worst.gap) Object.assign(worst, { gap, at: tag });
      }
    }
    // It lies under the tower's fruit and the Islander, never drawn over them (order p1.17; tests/order-3d-ink.test.ts).
    expect((world.shadow.material as Material).depthTest).toBe(true);
    console.log('tray shadow: least gap above the bottom safe inset (H)', worst);
    world.dispose();
    // Planted fault: the shadow drawn 0.04 H in front of the fruit plane falls 6.37 pt below the line on a narrow iPad window.
  });
});

/** A 600-fruit tower whose kinds change every fruit: the merged column's most colour bands. */
const alternating = (n: number): FruitKind[] => Array.from({ length: n }, (_, i) => FRUIT_KINDS[i % FRUIT_KINDS.length]);

describe('the drawing budget and GPU memory', () => {
  it('stays within 120 draw calls and 120,000 triangles with a 600-fruit tower, on every view, with fruit of a kind and the ribbons each drawn together', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook(), world = new StandWorld(look), peak = { drawCalls: 0, triangles: 0, at: '' };
    for (const v of ORDER_VIEWS) for (const helper of [false, true]) for (const rm of [false, true]) {
      const f = framingOf(v, true);
      const base = roundAt(0.1, rm ? towerOf(600) : alternating(600), helper, { ribbons: Array.from({ length: 200 }, (_, i) => (i + 1) * 3) });
      const cam = cameraBottom(base.camera, base.height, base.tick, base.tune.easeTicks);
      const fruit = Array.from({ length: MOST_FALLING }, (_, i) => falling(i, FRUIT_KINDS[i % 6], -0.12 + i * 0.03, cam + 0.2 + i * 0.1, base.tick));
      const sand = Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: FRUIT_KINDS[i % 6], x: -0.12 + i * 0.02 }));
      world.update({ state: { ...base, fruit, sand }, framing: f, reducedMotion: rm, dt: 1 / 60 });
      const st = world.measureFrameStats();
      if (st.triangles > peak.triangles) Object.assign(peak, st, { at: v.label });
      expect(st.drawCalls, v.label).toBeLessThanOrEqual(MOST_DRAWS);
      expect(st.triangles, v.label).toBeLessThanOrEqual(MOST_TRIANGLES);
    }
    // Fruit of a kind are one instanced pair, and so are the ribbons: a 600-fruit tower has exactly the meshes a 10-fruit
    // one has, and its fruit, ribbons, column and the far tower's pieces (one instanced mesh, order p1.19 rework) cost
    // at most 6 × 2 + 2 + 1 + 1 draws however many fruit there are.
    const f = framingOf(viewNamed('iPhone 15 upright'));
    const meshes = () => { let n = 0; world.scene.traverse(o => { if ((o as Mesh).isMesh) n++; }); return n; };
    const fruitDraws = () => { let n = 0; world.scene.traverseVisible(o => { const m = o as InstancedMesh; if (m.isMesh && (m.material === world.fruitLit || m.material === world.fruitInk) && (!m.isInstancedMesh || m.count > 0)) n++; }); return n; };
    world.update({ state: roundAt(0, towerOf(10), false, { ribbons: [3, 6] }), framing: f, reducedMotion: true, dt: 0 });
    const small = meshes();
    world.update({ state: roundAt(0, towerOf(600), false, { ribbons: Array.from({ length: 200 }, (_, i) => (i + 1) * 3) }), framing: f, reducedMotion: true, dt: 0 });
    expect(meshes()).toBe(small);
    expect(fruitDraws()).toBeLessThanOrEqual(FRUIT_KINDS.length * 2 + 2 + 1 + 1);
    let fruitMeshes = 0;
    world.scene.traverse(o => { const m = o as Mesh; if (m.isMesh && (m.material === world.fruitLit || m.material === world.fruitInk)) { fruitMeshes++; expect((o as InstancedMesh).isInstancedMesh || o === world.column).toBe(true); } });
    expect(fruitMeshes).toBe(FRUIT_KINDS.length * 2 + 2 + 1 + 1);
    console.log('heaviest look', JSON.stringify(look), 'peak with a 600-fruit tower', peak);
    world.dispose();
    // three warns of a bad geometry, material or shader rather than failing: nothing here may warn.
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees every geometry, instance buffer and material it ever made, each exactly once, and never holds a freed one', () => {
    type Disposable = { addEventListener(t: 'dispose', l: () => void): void; type?: string };
    const freed = new Map<object, number>(), all = new Set<Disposable>();
    const watch = (world: StandWorld) => {
      const add = (r: Disposable) => { if (all.has(r)) return; all.add(r); r.addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1)); };
      world.scene.traverse(o => { const m = o as Mesh; if (!m.isMesh) return; add(m.geometry); add(m.material as Material); if ((o as InstancedMesh).isInstancedMesh) add(o as InstancedMesh); });
      for (const g of world.ownedResources().geometries) add(g);
      for (const mat of world.ownedResources().materials) add(mat);
    };
    const stillHeld = (world: StandWorld) => [...world.ownedResources().geometries, ...world.ownedResources().materials].filter(r => freed.has(r)).map(r => r.type);
    // Listening from the moment the world is built, so a geometry freed by the first update is counted too.
    const world = new StandWorld(heaviestLook());
    watch(world);
    // A growing tower replaces the column, and new screens replace the trunks; each is freed once, as it is replaced.
    for (const [i, n] of [0, 0, 130, 131, 300, 300, 900].entries()) {
      world.update({ state: roundAt(0, towerOf(n), i % 2 === 1, { ribbons: [3, 9, 200] }), framing: framingOf(ORDER_VIEWS[i % ORDER_VIEWS.length]), reducedMotion: false, dt: 1 / 60 });
      expect(stillHeld(world), `after update ${i + 1}`).toEqual([]);
      watch(world);
    }
    world.dispose();
    expect([...all].filter(r => freed.get(r) !== 1).map(r => `${r.type} x${freed.get(r) ?? 0}`)).toEqual([]);
    expect(all.size).toBeGreaterThan(40);
    // Planted fault: the column's first geometry kept in fixedGeometries is freed by placeColumn and again by dispose().
  });

  it('frees only what it replaces: a new look frees just the old rig, and one world never frees another\'s', () => {
    const f = framingOf(viewNamed('iPhone 15 upright'));
    const a = new StandWorld(defaultLook), b = new StandWorld(defaultLook);
    a.update({ state: roundAt(0, towerOf(200)), framing: f, reducedMotion: false, dt: 1 / 60 });
    b.update({ state: roundAt(0.1, towerOf(40)), framing: f, reducedMotion: false, dt: 1 / 60 });
    const watch = (world: StandWorld) => {
      const all = new Set<{ addEventListener(t: 'dispose', l: () => void): void }>(), freed = new Set<object>();
      world.scene.traverse(o => { const m = o as Mesh; if (m.isMesh) { all.add(m.geometry); all.add(m.material as Material); } });
      for (const r of [...world.ownedResources().geometries, ...world.ownedResources().materials]) all.add(r);
      for (const r of all) r.addEventListener('dispose', () => freed.add(r));
      return { all, freed };
    };
    const wa = watch(a), wb = watch(b);
    const oldRig = new Set<BufferGeometry>();
    a.islander.root.traverse(o => { const m = o as Mesh; if (m.isMesh) oldRig.add(m.geometry); });
    a.setLook({ ...defaultLook, hairStyle: 'afro-puffs', hat: 'captain-cap', accessory: 'safety-goggles' });
    // Only the old rig's own geometry is freed: no material, no fruit, tray or backdrop, and nothing of the other world.
    expect([...wa.freed].every(r => oldRig.has(r as BufferGeometry))).toBe(true);
    expect([...oldRig].every(g => wa.freed.has(g))).toBe(true);
    expect(wa.freed.has(a.materials.lit) || wa.freed.has(a.materials.ink) || wa.freed.has(a.fruitLit)).toBe(false);
    a.update({ state: roundAt(-0.1, towerOf(260)), framing: f, reducedMotion: false, dt: 1 / 60 });
    a.dispose();
    expect(wb.freed.size).toBe(0);
    b.update({ state: roundAt(0, towerOf(41)), framing: f, reducedMotion: false, dt: 1 / 60 });
    b.dispose();
    expect([...wb.all].every(r => wb.freed.has(r))).toBe(true);
  });

  it('grows nothing in GPU memory over ten rounds: each round\'s beach is freed whole, and a long round frees what it replaces', () => {
    const live = new Set<object>();
    const track = (world: StandWorld) => {
      const add = (r: { addEventListener(t: 'dispose', l: () => void): void }) => { if (live.has(r)) return; live.add(r); r.addEventListener('dispose', () => live.delete(r)); };
      world.scene.traverse(o => { const m = o as Mesh; if (!m.isMesh) return; add(m.geometry); add(m.material as Material); });
      for (const g of world.ownedResources().geometries) add(g);
      for (const m of world.ownedResources().materials) add(m);
    };
    const looks = everyLook();
    for (let round = 0; round < ROUNDS; round++) {
      // The board builds one beach a round and frees it as the round ends (play/Beach.tsx).
      const world = new StandWorld(looks[(round * 37) % looks.length]);
      for (const n of [0, 20, 130, 300]) {
        world.update({ state: roundAt(0, towerOf(n + round), round % 2 === 0, { ribbons: [2, 50, 140] }), framing: framingOf(ORDER_VIEWS[round % ORDER_VIEWS.length]), reducedMotion: round % 3 === 0, dt: 1 / 60 });
        track(world);
      }
      world.dispose();
      expect(live.size, `round ${round + 1}`).toBe(0);
    }
    // Within one long round, a growing tower and new screens replace the column and the trunks, and free the old ones.
    const world = new StandWorld(defaultLook), sizes: number[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      world.update({ state: roundAt(0, towerOf(121 + round * 40)), framing: framingOf(ORDER_VIEWS[round % ORDER_VIEWS.length]), reducedMotion: false, dt: 1 / 60 });
      track(world);
      const held = new Set<object>([...world.ownedResources().geometries]);
      world.scene.traverse(o => { const m = o as Mesh; if (m.isMesh) held.add(m.geometry); });
      for (const r of live) if (!(r as Material).isMaterial) expect(held.has(r)).toBe(true);
      sizes.push(held.size);
    }
    expect(Math.max(...sizes) - Math.min(...sizes)).toBe(0);
    world.dispose();
    expect(live.size).toBe(0);
    // Planted fault: a fruit material cloned each update and never freed (a leak across rounds) fails `live.size` here.
  });
});
