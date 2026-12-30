/**
 * order p1.18 (issue #633): Tall Order feels alive. Drawing only: nothing under order/ changes, and every check here is
 * on what the beach draws from the engine's own state, through the scene's real camera.
 *
 * 1. A catch settles: drawn where it was tested on the catch tick, then sinking into its nestled place over the engine's
 *    settle, with a sink of at most 0.01 H and back; Reduce Motion eases it without the sink.
 * 2. A miss lands in the sand: it falls on from where the engine let go of it, never left in mid-air, and lies in the
 *    sand in view; after the climb it falls out of the bottom of the view.
 *    Every fruit has a slot: the pool holds the tower, a hop, the most falling, the sand and as many sinking.
 * 3. The three greens are told apart: each pair at least 15 apart (CIEDE2000) painted and in day light, the lime's L* at
 *    least 50, and the card's colours the tower's.
 * 4. At every phone width (375 to 430) each palm (crown and trunk, with their outlines) and the stand is drawn whole or
 *    not at all in play.
 * 5. The end's words stand clear of the tower at every height and width, 320 × 800 included; on the stand-in board they
 *    take the wider side and keep their size.
 * 6. Falling fruit sway and are upright at the catch line; each tower piece leans with the bend.
 * 7. A ribbon stays under the fruit caught above it.
 * 8. A fruit comes in whole through the top edge: every fruit drawn is wholly inside it, or not drawn.
 *
 * Each block names the fault planted to prove it fails.
 */
import { describe, expect, it, vi } from 'vitest';
import { Matrix4, Quaternion, Vector3, type BufferGeometry, type InstancedMesh, type Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { catchLine } from '../src/arcade/games/tall-order/order/camera';
import { MOST_FALLING, SAND_KEPT, type OrderFruit, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';
import { KEPT_PIECES, LEAN_CAP, LINK_CAP, SETTLE_TICKS } from '../src/arcade/games/tall-order/order/tower';
import { FALL_SPEED, FRUIT_SIZE, STEP_HEIGHT, TICKS_PER_SECOND } from '../src/arcade/games/tall-order/order/tuning';
import { orderFraming, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { CARD_FRUIT_COLOURS } from '../src/arcade/games/tall-order/play/cardLook';
import { END_WORDS, TOWER_HALF, endFit, endWordsPlace } from '../src/arcade/games/tall-order/play/endWords';
import { entryScale, fallTurn, MissTracker, pieceTilts, SAND_DEPTH, SETTLE_DROP, SETTLE_SINK, settleLift } from '../src/arcade/games/tall-order/three/alive';
import { endZoom, FAR_ZOOM } from '../src/arcade/games/tall-order/three/endView';
import { crownsGeometry, FRUIT_COLOURS, INK, trunksGeometry } from '../src/arcade/games/tall-order/three/pieces';
import { inkShell } from '../src/arcade/games/tall-order/three/ink';
import { FRUIT_SLOTS, SAND_SHOWN, StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { apart, lightOn, lit, luminance, rgb, type Rgb } from './helpers/crossing-colour';
import { framingOf, ORDER_VIEWS, roundAt, toScreen, towerOf, viewNamed, type OrderView } from './helpers/order-3d';
import { play } from './helpers/order-driver';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const ONE_PERCENT = 0.01, R = FRUIT_SIZE / 2, FRAME_TICKS = TICKS_PER_SECOND / 60;

/** Every fruit instance the beach draws: its kind, its matrix's place and turn, and its drawn box in the engine's H. */
type Shown = { kind: FruitKind; at: Vector3; turn: number; minY: number; maxY: number; minX: number; maxX: number };
function shownFruit(world: StandWorld, f: OrderFraming): Shown[] {
  const out: Shown[] = [], m = new Matrix4(), q = new Quaternion(), s = new Vector3(), v = new Vector3();
  for (const kind of FRUIT_KINDS) {
    const mesh = world.fruit[kind].lit, p = mesh.geometry.getAttribute('position');
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      const at = new Vector3();
      m.decompose(at, q, s);
      let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
      for (let k = 0; k < p.count; k++) {
        const sc = toScreen(world, f, v.fromBufferAttribute(p, k).applyMatrix4(m));
        const x = (sc.x - f.middle) / f.H, y = (f.line - sc.y) / f.H + world.bottom;
        minY = Math.min(minY, y); maxY = Math.max(maxY, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      }
      out.push({ kind, at, turn: 2 * Math.atan2(q.z, q.w), minY, maxY, minX, maxX });
    }
  }
  return out;
}
const falling = (n: number, kind: FruitKind, x: number, bottom: number, tick: number): OrderFruit => ({ n, kind, order: 0, x, at: tick, from: bottom, fall: FALL_SPEED, tag: 'needed' });

describe('1. a catch settles into the stack', () => {
  it('drawn where it was tested on the catch tick, then sinking into place over the settle, never a jump', () => {
    // The curve, frame by frame at 60 fps: from SETTLE_DROP to 0 over the engine's settle, sinking at most
    // SETTLE_SINK (≤ 0.01 H) past its place and back.
    const frames = Array.from({ length: Math.ceil(SETTLE_TICKS / FRAME_TICKS) + 2 }, (_, i) => settleLift(i * FRAME_TICKS, false));
    expect(settleLift(0, false)).toBe(SETTLE_DROP);
    expect(SETTLE_DROP).toBeCloseTo(0.06, 12);
    const steps = frames.slice(1).map((y, i) => frames[i] - y);
    const lowest = Math.min(...frames), lowAt = frames.indexOf(lowest) * FRAME_TICKS / TICKS_PER_SECOND;
    expect(-lowest).toBeLessThanOrEqual(0.01);
    expect(-lowest).toBeCloseTo(SETTLE_SINK, 3);
    expect(lowAt).toBeGreaterThanOrEqual(0.1);
    expect(lowAt).toBeLessThanOrEqual(0.17);
    expect(settleLift(SETTLE_TICKS, false)).toBe(0);
    // Its first frame moves it about as far as the fall did, and no frame moves it more than a third of the old snap.
    expect(steps[0]).toBeLessThan(2 * FALL_SPEED / 60);
    expect(Math.max(...steps)).toBeLessThanOrEqual(SETTLE_DROP / 3);
    console.log('settle, H above its place at each 60 fps frame:', frames.map(y => y.toFixed(4)).join(' '), `| lowest ${lowest.toFixed(4)} at ${lowAt.toFixed(3)} s`);
    // Reduce Motion: the same eased move, never past its place.
    const still = Array.from({ length: SETTLE_TICKS + 1 }, (_, t) => settleLift(t, true));
    expect(still[0]).toBe(SETTLE_DROP);
    for (let t = 1; t < still.length; t++) { expect(still[t]).toBeLessThanOrEqual(still[t - 1]); expect(still[t]).toBeGreaterThanOrEqual(0); }
    expect(Math.max(...still.slice(1).map((y, t) => still[t] - y)) * FRAME_TICKS).toBeLessThanOrEqual(SETTLE_DROP / 3);
    // Planted fault: settleLift returning 0 (the old snap) fails the first line and the drawn check below.
  });

  it('in a real round, on every catch tick the caught fruit is drawn on the line it was tested on, within 1%', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    const run = play('w1-2', 5, () => true, { seconds: 25, keep: 1 });
    let checked = 0;
    // The first 60 fps frame after each catch: the catch counted on one of that frame's four ticks.
    for (let i = 1; i < run.states.length; i++) {
      const s = run.states[i], before = run.states[i - 1];
      if (s.height !== before.height + 1) continue;
      expect(s.tick - s.bend.settle!.at).toBeLessThan(FRAME_TICKS);
      for (const rm of [false, true]) {
        world.update({ state: s, framing: f, reducedMotion: rm, dt: 1 / 60 });
        const inAir = (x: number) => s.fruit.some(fr => Math.abs(fr.x - x) < 1e-6);
        const top = shownFruit(world, f).filter(d => d.at.z === 0 && !inAir(d.at.x)).reduce((a, b) => (b.maxY > a.maxY ? b : a));
        expect(Math.abs(top.minY - catchLine(before.height)), `catch ${s.height}`).toBeLessThanOrEqual(ONE_PERCENT);
      }
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
    world.dispose();
  });
});

describe('2. a miss lands in the sand', () => {
  /** A round played with every third fruit let go, drawn at 60 fps, following each missed fruit from its miss on. */
  function follow(level: 'w1-2' | 'w1-4', seconds: number, rm: boolean) {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('web 390'));
    const run = play(level, 5, fr => fr.n % 2 === 0, { seconds, keep: 1 });
    const tracks: { n: number; kind: FruitKind; x: number; cam: number; ys: number[]; zs: number[]; onScreen: boolean[]; inView: boolean[]; lastY: number }[] = [];
    for (let i = 0; i < run.states.length; i++) {
      const s = run.states[i], before = run.states[i - 1];
      world.update({ state: s, framing: f, reducedMotion: rm, dt: 1 / 60 });
      const shown = shownFruit(world, f);
      if (before && s.missed > before.missed) {
        const gone = s.sand[s.sand.length - 1], was = before.fruit.find(fr => fr.kind === gone.kind && fr.x === gone.x)!;
        tracks.push({ n: s.missed - 1, kind: gone.kind, x: gone.x, cam: world.bottom, ys: [], zs: [], onScreen: [], inView: [], lastY: bottomAt(was.from, was.at, before.tick, was.fall) + R });
      }
      for (const t of tracks) {
        // Followed while it lies among the newest SAND_SHOWN (order p1.27b): then it sinks away (block 2's slot test).
        if (s.missed > t.n + SAND_SHOWN) continue;
        // It drifts from where it fell to its own place in the sand as it falls back (three/sandRest.ts).
        const rest = world.rests.restOf(t.n, world.clock)?.x ?? t.x, xAt = (z: number) => t.x + (rest - t.x) * Math.min(1, z / SAND_DEPTH);
        const d = shown.find(e => e.kind === t.kind && Math.abs(e.at.x - xAt(e.at.z)) < 1e-6 && e.at.z <= 0 && (e.at.z < 0 || e.at.y < t.lastY + 0.05));
        t.ys.push(d ? d.at.y : NaN); t.zs.push(d ? d.at.z : NaN);
        // Any part of it above the screen's bottom edge; and its middle above it.
        const edge = world.bottom - (f.height - f.line) / f.H;
        t.onScreen.push(!!d && d.maxY > edge);
        t.inView.push(!!d && (d.minY + d.maxY) / 2 > edge);
      }
    }
    world.dispose();
    return { tracks, f };
  }

  it('each missed fruit falls on from where it was, faster, into the sand behind the tray, and lies there in view', () => {
    for (const rm of [false, true]) {
      const { tracks } = follow('w1-2', 20, rm);
      // Each miss before the climb that the run follows for a second or more.
      const early = tracks.filter(t => t.cam === 0 && t.ys.length >= 60);
      expect(early.length, rm ? 'Reduce Motion' : '').toBeGreaterThan(1);
      for (const t of early) {
        // Drawn on every frame from its miss on: never left out in mid-air.
        expect(t.ys.every(y => Number.isFinite(y)), `${t.kind} at ${t.x}`).toBe(true);
        // Its first frame carries on from its last falling place, by no more than a frame's fall and a little.
        expect(t.lastY - t.ys[0]).toBeGreaterThanOrEqual(0);
        expect(t.lastY - t.ys[0]).toBeLessThan(0.02);
        // It falls (with at most a 0.015 H bump as it lands), then lies still, in the sand behind the tray.
        let landed = t.zs.findIndex((z, i) => i > 0 && Math.abs(z - SAND_DEPTH) < 1e-6);
        expect(landed, `${t.kind} at ${t.x}: ${t.zs.slice(0, 40).map(z => z.toFixed(3)).join(' ')}`).toBeGreaterThan(0);
        for (let i = 1; i < landed; i++) expect(t.ys[i]).toBeLessThan(t.ys[i - 1]);
        landed += Math.ceil(0.25 * 60);
        const rest = t.ys[t.ys.length - 1];
        for (let i = landed; i < t.ys.length; i++) expect(t.ys[i]).toBeCloseTo(rest, 9);
        expect(Math.max(...t.ys.slice(landed - 15)) - rest).toBeLessThanOrEqual(rm ? 1e-9 : 0.0151);
        expect(t.zs[t.zs.length - 1]).toBe(SAND_DEPTH);
        // Lying in the sand, it is still in view above the screen's bottom edge.
        expect(t.inView[t.inView.length - 1], `${t.kind} at ${t.x} in view`).toBe(true);
        // It takes about a third of a second to land: a drop, not a teleport.
        expect(landed - Math.ceil(0.25 * 60)).toBeGreaterThan(8);
      }
    }
    // Planted faults: drawing a miss straight at its resting place (no fall-on) fails the first-frame carry-on check;
    // leaving the fall-on out (the old blink) fails "drawn on every frame".
  });

  it('after the climb a missed fruit falls out of the bottom of the view, drawn all the way', () => {
    const { tracks } = follow('w1-4', 40, false);
    const late = tracks.filter(t => t.cam > 0.1);
    expect(late.length).toBeGreaterThan(0);
    for (const t of late) {
      const gone = t.onScreen.indexOf(false);
      // It is on screen from its miss until it falls out of the bottom, never leaving mid-air.
      expect(gone).toBeGreaterThan(3);
      expect(t.ys.slice(0, gone).every(Number.isFinite)).toBe(true);
      expect(t.onScreen.slice(0, gone).every(Boolean)).toBe(true);
    }
  });

  it('the drawing stays within its slots: the engine keeps twelve misses, the newest few lie, and the oldest of them sinks away as a new one lands', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('web 390'));
    const base = roundAt(0, towerOf(2)), sand = Array.from({ length: 12 }, (_, i) => ({ kind: FRUIT_KINDS[i % 6], x: -0.12 + i * 0.02 }));
    const s0: OrderState = { ...base, missed: 12, sand, fruit: [falling(90, 'mango', 0.3, catchLine(2) + 0.001, base.tick)] };
    world.update({ state: s0, framing: f, reducedMotion: false, dt: 1 / 60 });
    const count = () => FRUIT_KINDS.reduce((n, k) => n + world.fruit[k].lit.count, 0);
    // The tower's two, the newest SAND_SHOWN of the twelve lying apart (order p1.27b), and the falling one.
    expect(count()).toBe(2 + SAND_SHOWN + 1);
    const s1: OrderState = { ...s0, tick: s0.tick + 4, missed: 13, fruit: [], sand: [...sand.slice(1), { kind: 'mango', x: 0.3 }] };
    world.update({ state: s1, framing: f, reducedMotion: false, dt: 1 / 60 });
    // The new miss falls on, and the oldest of the shown is still drawn, sinking: none blinks out.
    expect(count()).toBe(2 + SAND_SHOWN + 1);
    for (let i = 0; i < 30; i++) world.update({ state: { ...s1, tick: s1.tick + 4 * (i + 1) }, framing: f, reducedMotion: false, dt: 1 / 60 });
    expect(count()).toBe(2 + SAND_SHOWN);
    world.dispose();
  });

  it('no fruit ever lacks a slot: a whole sand of one kind pushed out at once, with the tower, a hop and the most falling', () => {
    // The tracker keeps at most SAND_KEPT sinking, however many the engine lets go of at once.
    const t = new MissTracker(), one = (n: number) => Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: 'mango' as FruitKind, x: -0.2 + i * 0.03 + n * 1e-4 }));
    t.update({ tick: 0, missed: SAND_KEPT, sand: one(0), fruit: [] }, 0);
    for (let n = 1; n <= 4; n++) {
      t.update({ tick: n, missed: SAND_KEPT * (n + 1), sand: one(n), fruit: [] }, 0);
      expect(t.leaving.length).toBeLessThanOrEqual(SAND_KEPT);
    }
    expect(t.leaving.length).toBe(SAND_KEPT);
    expect(FRUIT_SLOTS).toBeGreaterThanOrEqual(KEPT_PIECES + 1 + MOST_FALLING + 2 * SAND_KEPT);
    // On the beach: twelve mango in the sand all pushed out by twelve new mango misses, the falling ones mango too.
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('web 390')), base = roundAt(0, towerOf(2));
    const fall = Array.from({ length: MOST_FALLING }, (_, i) => falling(100 + i, 'mango', -0.2 + i * 0.1, 0.5 + i * 0.05, base.tick));
    const s0: OrderState = { ...base, missed: SAND_KEPT, sand: one(0), fruit: fall };
    world.update({ state: s0, framing: f, reducedMotion: false, dt: 1 / 60 });
    const before = world.fruit.mango.lit.count;
    world.update({ state: { ...s0, tick: s0.tick + 1, missed: SAND_KEPT * 2, sand: one(1) }, framing: f, reducedMotion: false, dt: 1 / 60 });
    // Every one is drawn: the newest SAND_SHOWN of the twelve new lying, the shown old ones sinking, the falling and the tower's.
    expect(world.fruit.mango.lit.count).toBe(before + SAND_SHOWN);
    expect(world.fruit.mango.lit.count).toBeLessThanOrEqual(FRUIT_SLOTS);
    world.dispose();
    // Planted fault: the old FRUIT_SLOTS (no room for the sinking ones or the hop) fails the budget check (140 < 153).
  });
});

describe('3. the three greens are told apart', () => {
  /** CIE L* of a linear-light colour. */
  const lightness = (c: Rgb) => { const y = luminance(c); return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y; };
  it('starfruit, breadfruit and lime: each pair at least 15 apart (CIEDE2000) in day light, the lime light, the card the same', () => {
    const world = new StandWorld(defaultLook);
    world.update({ state: roundAt(0), framing: framingOf(viewNamed('iPhone 15 upright')), reducedMotion: true, dt: 0 });
    // Day light on a face toward the camera, and the colours as painted (the card's pictures).
    const day = lightOn(world.scene, [0, 0, 1]), looks = { painted: (k: FruitKind) => rgb(FRUIT_COLOURS[k]), day: (k: FruitKind) => lit(FRUIT_COLOURS[k], day) };
    const greens = ['starfruit', 'breadfruit', 'lime'] as const, report: string[] = [];
    for (const [name, look] of Object.entries(looks)) for (let i = 0; i < greens.length; i++) for (let j = i + 1; j < greens.length; j++) {
      const d = apart(look(greens[i]), look(greens[j]));
      report.push(`${name} ${greens[i]}–${greens[j]} ${d.toFixed(1)}`);
      expect(d, `${name}: ${greens[i]} and ${greens[j]}`).toBeGreaterThanOrEqual(15);
    }
    expect(lightness(rgb(FRUIT_COLOURS.lime)), 'the lime\'s L*').toBeGreaterThanOrEqual(50);
    expect(CARD_FRUIT_COLOURS).toEqual(FRUIT_COLOURS);
    console.log('the greens:', report.join('; '), `; lime L* ${lightness(rgb(FRUIT_COLOURS.lime)).toFixed(1)}`);
    world.dispose();
    // Planted faults: the near-black lime (#0D3D15) has L* 22 and fails; the old pale greens (#BBD655, #6FA94C) are
    // closer than 15 and fail.
  });
});

/** Phone screens from 375 to 430 points wide, upright: the spec's and the web build's, and the other common sizes. */
const PHONES: readonly OrderView[] = [
  ...ORDER_VIEWS.filter(v => v.w >= 375 && v.w <= 430 && v.h > v.w && v.h < 1000),
  { label: '375 × 812', w: 375, h: 812, top: 50, bottom: 34 }, { label: '414 × 736', w: 414, h: 736, top: 20, bottom: 0 },
  { label: '414 × 896', w: 414, h: 896, top: 48, bottom: 34 }, { label: '428 × 926', w: 428, h: 926, top: 47, bottom: 34 },
  { label: 'web 375', w: 375, h: 667, top: 0, bottom: 0 }, { label: 'web 430', w: 430, h: 932, top: 0, bottom: 0 },
];

describe('4. the palms and the stand at the screen\'s edges', () => {
  /** A geometry's drawn span across the screen, in points, through the world's camera. */
  function across(world: StandWorld, f: OrderFraming, g: BufferGeometry, place: Matrix4): [number, number] {
    const p = g.getAttribute('position'), v = new Vector3();
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.count; i++) { const s = toScreen(world, f, v.fromBufferAttribute(p, i).applyMatrix4(place)); lo = Math.min(lo, s.x); hi = Math.max(hi, s.x); }
    return [lo, hi];
  }
  const wholeOrOut = ([lo, hi]: [number, number], width: number) => (lo >= 0 && hi <= width) || hi <= 0 || lo >= width;

  it('at every phone width from 375 to 430, each palm and the stand is drawn whole or not at all, all through the climb', () => {
    const world = new StandWorld(defaultLook), report: string[] = [];
    for (const v of PHONES) for (const freePlay of [false, true]) {
      const f = orderFraming(v.w, v.h, { top: v.top, bottom: v.bottom, left: v.left ?? 0, right: v.right ?? 0 }, 1, freePlay);
      for (const n of [0, 12, 30]) {
        world.update({ state: roundAt(0, towerOf(n)), framing: f, reducedMotion: true, dt: 0 });
        world.scene.updateMatrixWorld(true);
        for (const m of world.stand.children as Mesh[]) {
          const span = across(world, f, m.geometry, m.matrixWorld);
          expect(wholeOrOut(span, f.width), `${v.label}, ${n} fruit: the stand at ${span.map(x => x.toFixed(1))}`).toBe(true);
        }
        // Each palm's crown and trunk, with their outlines.
        world.palmsAt.forEach((p, i) => {
          const crown = crownsGeometry([p]), trunk = trunksGeometry(world.sand.position.y, [p]);
          const parts = { crown, crownInk: inkShell(crown, INK), trunk, trunkInk: inkShell(trunk, INK) };
          for (const [part, g] of Object.entries(parts)) {
            const span = across(world, f, g, world.palms.matrixWorld);
            expect(wholeOrOut(span, f.width), `${v.label}, ${n} fruit: palm ${i} ${part} at ${span.map(x => x.toFixed(1))}`).toBe(true);
          }
          Object.values(parts).forEach(g => g.dispose());
        });
      }
      report.push(`${v.label}: stand x ${world.standX.toFixed(3)}, palms ${world.palmsAt.map(p => p.x.toFixed(2)).join(' ')}`);
    }
    console.log('edge placing:', report.join('; '));
    world.dispose();
    // Planted fault: edgeShift returning 0 leaves the stand's awning 14 pt into the left edge at 390 and fails here.
  });

  it('the end view still brings the stand into the picture beside Rio\'s rock, on every phone', () => {
    const world = new StandWorld(defaultLook);
    for (const v of PHONES) {
      const f = framingOf(v), zoom = endZoom(0);
      world.update({ state: roundAt(0), framing: f, reducedMotion: true, dt: 0, end: { bottomH: 0, zoom, x: 0, dip: 0, far: false, walk: 0, cheer: 0, t: 2 } });
      world.scene.updateMatrixWorld(true);
      const [lo, hi] = across(world, f, (world.stand.children[0] as Mesh).geometry, world.stand.children[0].matrixWorld);
      expect(hi, v.label).toBeGreaterThan(Math.max(0, lo) + 0.15 * (hi - lo));
    }
    world.dispose();
  });
});

describe('5. the end\'s words stand clear of the tower', () => {
  it('on the beach: above the whole tower, on at most two lines, clear of the HUD, at every height, screen, text size and tray place', () => {
    // order p1.19: the end frame zooms out to fit the whole tower under the words (play/endWords.ts, `endFit`), and keeps
    // the tower in view across its walk to the picnic. Measured on the drawn tower, in the end frame, before and after the walk.
    const world = new StandWorld(defaultLook);
    let least = Infinity, at = '', least320 = Infinity;
    for (const v of ORDER_VIEWS) for (const fontScale of [1, 1.3, 3.12]) {
      const inset = { top: v.top, bottom: v.bottom, left: v.left ?? 0, right: v.right ?? 0 };
      const f = orderFraming(v.w, v.h, inset, fontScale, true);
      for (const n of [0, 9, 43, 90, 200, 600]) for (const tray of [-0.12, 0, 0.12]) for (const lean of [-1, 1]) {
        const s = roundAt(tray, towerOf(n), false, { ribbons: n ? [n] : [] }), kept = s.bend.lean.length;
        const leans = s.bend.lean.map((_, i) => (i >= kept - 5 ? lean * LINK_CAP : 0));
        const state = { ...s, bend: { ...s.bend, lean: leans } }, hH = n * STEP_HEIGHT;
        const words = { tall: `${n} fruit tall!`, picnic: 'Picnic time!' };
        const fit = endFit(f, tray, hH, words, fontScale, 1.3, inset.left, inset.right);
        const tag = `${v.label}, text ${fontScale}, ${n} fruit, tray ${tray}, lean ${lean}`;
        const ef: OrderFraming = { ...f, H: f.H / fit.zoom };
        // The tower's top in the end frame (the drawn fruit at the top, or the merged column's top for a tall tower), the
        // tray's line raised by the end camera's move down (endFit's `lower`, order p1.21).
        const topOnScreen = f.line - (hH + FRUIT_SIZE / 2 + fit.lower) * ef.H;
        expect(fit.bottom + END_WORDS.clear, tag).toBeLessThanOrEqual(topOnScreen + 1e-6);
        for (const walk of [0, 1]) {
          world.update({ state, framing: f, reducedMotion: true, dt: 0, end: { bottomH: -fit.lower, zoom: fit.zoom, x: fit.shift, dip: 0, far: fit.zoom >= FAR_ZOOM, walk, cheer: 0, t: 2 } });
          const drawn = shownFruit(world, ef).filter(d => d.at.z === 0);
          for (const d of drawn) {
            const x0 = f.middle + d.minX * ef.H, x1 = f.middle + d.maxX * ef.H, y1 = f.line - (d.maxY - world.bottom) * ef.H;
            expect(x0, `${tag}, walk ${walk}: left edge`).toBeGreaterThanOrEqual(inset.left);
            expect(x1, `${tag}, walk ${walk}: right edge`).toBeLessThanOrEqual(v.w - inset.right);
            expect(y1, `${tag}, walk ${walk}: under the words`).toBeGreaterThanOrEqual(fit.bottom);
          }
        }
        // Clear of the header, Back, Pause and the card; inside the screen.
        expect(fit.top, tag).toBeGreaterThanOrEqual(Math.max(f.band.y1, f.back.y1, f.pause.y1, f.card.y1, f.fieldTop));
        expect(fit.x0, tag).toBeGreaterThanOrEqual(inset.left);
        expect(fit.x1, tag).toBeLessThanOrEqual(v.w - inset.right);
        // Each line fits the screen's width whole at its size, so the words take two lines at most.
        for (const [line, size] of [[words.tall, fit.tall], ['Picnic time!', fit.picnic]] as const) expect(line.length * END_WORDS.em * size, `${tag}: ${line}`).toBeLessThanOrEqual(fit.x1 - fit.x0 + 1e-9);
        if (v.w === 320) least320 = Math.min(least320, fit.tall);
        else if (fit.tall < least) { least = fit.tall; at = tag; }
      }
    }
    expect(least).toBeGreaterThanOrEqual(18);
    expect(least320).toBeGreaterThanOrEqual(16);
    console.log('end words: smallest "fruit tall" size', least.toFixed(1), 'pt at', at, '; at 320 × 800', least320.toFixed(1), 'pt');
    world.dispose();
    // Planted fault: the end view's own zoom (endZoom: 1.75 H past 4 H) crops a 90-fruit tower's top: the under-the-words check fails.
  });

  it('on the stand-in board (no walk, zoom 1) they take the wider side and keep their size, down to 320 × 800', () => {
    let least = Infinity, at = '';
    for (const v of [...PHONES, viewNamed('320 × 800 web view')]) for (const fontScale of [1, 1.3, 3.12]) {
      const f = orderFraming(v.w, v.h, { top: v.top, bottom: v.bottom, left: v.left ?? 0, right: v.right ?? 0 }, fontScale, false);
      for (const n of [0, 9, 43]) for (const tray of [-0.12, 0, 0.12]) {
        const line = `${n} fruit tall!`, words = endWordsPlace(f, tray, 1, { tall: line, picnic: 'Picnic time!' }, fontScale, 1.3, v.left ?? 0, v.right ?? 0, 'wider');
        const lo = f.middle + (tray - TOWER_HALF) * f.H, hi = f.middle + (tray + TOWER_HALF) * f.H, tag = `${v.label}, text ${fontScale}, ${n} fruit, tray ${tray}`;
        expect(words.x0, tag).toBeGreaterThanOrEqual(0);
        expect(words.x1, tag).toBeLessThanOrEqual(f.width);
        expect(words.x1 <= lo - 4 || words.x0 >= hi + 4, `${tag}: column ${words.x0.toFixed(1)}–${words.x1.toFixed(1)}, tower ${lo.toFixed(1)}–${hi.toFixed(1)}`).toBe(true);
        for (const [text, size] of [[line, words.tall], ['Picnic time!', words.picnic]] as const) {
          expect(Math.max(...text.split(' ').map(w => w.length)) * END_WORDS.em * size, `${tag}: ${text}`).toBeLessThanOrEqual(words.x1 - words.x0 + 1e-9);
        }
        if (words.tall < least) { least = words.tall; at = tag; }
      }
    }
    expect(least).toBeGreaterThanOrEqual(16);
    console.log('stand-in end words: smallest "fruit tall" size', least.toFixed(1), 'pt at', at);
    // Planted fault: side 'left' (the words always left of the tower) gives 0 pt at 320 × 800 with the tray at -0.12.
  });
});

describe('6. life in the motion', () => {
  it('falling fruit sway gently and are upright at the catch line; none under Reduce Motion', () => {
    let most = 0;
    for (let n = 0; n < 20; n++) for (let t = 0; t < 2000; t += 7) most = Math.max(most, Math.abs(fallTurn(n, t, 0.5, false)));
    expect(most).toBeGreaterThan(0.08);
    expect(most).toBeLessThanOrEqual(0.12);
    for (let n = 0; n < 20; n++) for (let t = 0; t < 2000; t += 7) {
      expect(Math.abs(fallTurn(n, t, 0, false))).toBe(0);
      expect(Math.abs(fallTurn(n, t, 0.5, true))).toBe(0);
    }
    // In the scene, high up a fruit is turned; at the line it is upright and drawn where it is tested.
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('web 390')), base = roundAt(0, towerOf(2));
    const turns = new Set<number>();
    for (let t = 0; t < 240; t += 20) {
      world.update({ state: { ...base, tick: base.tick + t, fruit: [falling(3, 'banana', 0.1, 0.8 + t * FALL_SPEED / 240, base.tick)] }, framing: f, reducedMotion: false, dt: 1 / 60 });
      turns.add(Math.round(shownFruit(world, f).find(d => d.kind === 'banana' && Math.abs(d.at.x - 0.1) < 1e-6)!.turn * 1000));
    }
    expect(turns.size).toBeGreaterThan(3);
    world.update({ state: { ...base, fruit: [falling(3, 'banana', 0.1, catchLine(2) + 0.001, base.tick)] }, framing: f, reducedMotion: false, dt: 1 / 60 });
    const low = shownFruit(world, f).find(d => d.kind === 'banana' && Math.abs(d.at.x - 0.1) < 1e-6)!;
    expect(Math.abs(low.turn)).toBeLessThan(1e-3);
    expect(Math.abs(low.minY - (catchLine(2) + 0.001))).toBeLessThanOrEqual(ONE_PERCENT);
    world.dispose();
    // Planted fault: a sway that doesn't fade near the line (smooth(...) left out) fails the upright-at-the-line check.
  });

  it('each tower piece is turned to the slope of the bend through it, from the engine\'s leans', () => {
    const lean = [0.004, 0.01, 0.01, 0.008, -0.002];
    const tilts = pieceTilts(lean);
    expect(tilts[0]).toBeCloseTo(-Math.atan(0.007 / STEP_HEIGHT), 12);
    expect(tilts[4]).toBeCloseTo(-Math.atan(-0.002 / STEP_HEIGHT), 12);
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('web 390')), s = roundAt(0, towerOf(5));
    world.update({ state: { ...s, bend: { ...s.bend, lean } }, framing: f, reducedMotion: true, dt: 0 });
    const tower = shownFruit(world, f).filter(d => d.at.z === 0).sort((a, b) => a.at.y - b.at.y);
    tower.forEach((d, k) => expect(d.turn, `piece ${k}`).toBeCloseTo(tilts[k], 6));
    // A leaning tower turns clockwise (toward its lean), and its greatest turn is the steepest link's.
    expect(Math.max(...tilts.map(Math.abs))).toBeLessThanOrEqual(Math.atan(LINK_CAP / STEP_HEIGHT));
    expect(LEAN_CAP).toBe(0.05);
    world.dispose();
    // Planted fault: drawing every piece upright (turn 0) fails the per-piece check.
  });
});

describe('7. a ribbon stays under the fruit caught above it', () => {
  it('its band\'s top is under the next fruit\'s lowest point, for every pair of kinds, straight and bent', () => {
    // Measured along the tower: in the frame of the fruit the ribbon is tied round, turned with it, so a leaning
    // tower is measured as it leans. The band's front half only: its back is hidden behind the fruit it is tied round.
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('web 390'));
    let least = Infinity;
    const placed = (mesh: InstancedMesh, i: number) => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return m; };
    for (const below of FRUIT_KINDS) for (const above of FRUIT_KINDS) for (const bent of [false, true]) {
      const s = roundAt(0, ['mango', below, above]), lean = bent ? [0.01, 0.01, 0.01] : [0, 0, 0];
      world.update({ state: { ...s, ribbons: [2], bend: { ...s.bend, lean } }, framing: f, reducedMotion: true, dt: 0 });
      const pieces = FRUIT_KINDS.flatMap(kind => Array.from({ length: world.fruit[kind].lit.count }, (_, i) => ({ kind, m: placed(world.fruit[kind].lit, i) })))
        .map(e => ({ ...e, at: new Vector3().setFromMatrixPosition(e.m) })).sort((x, y) => x.at.y - y.at.y);
      const tied = pieces[1], next = pieces[2];
      expect([tied.kind, next.kind]).toEqual([below, above]);
      // Into the tied fruit's own frame: about its middle, turned back by its turn.
      const back = new Matrix4().extractRotation(tied.m).invert(), frame = (v: Vector3) => v.sub(tied.at).applyMatrix4(back);
      const ribbon = world.ribbons.lit as InstancedMesh, rp = ribbon.geometry.getAttribute('position'), rm = placed(ribbon, 0), v = new Vector3();
      let top = -Infinity, low = Infinity;
      for (let k = 0; k < rp.count; k++) if (rp.getZ(k) >= 0) top = Math.max(top, frame(v.fromBufferAttribute(rp, k).applyMatrix4(rm)).y);
      const fp = world.fruit[above].lit.geometry.getAttribute('position');
      for (let k = 0; k < fp.count; k++) low = Math.min(low, frame(v.fromBufferAttribute(fp, k).applyMatrix4(next.m)).y);
      least = Math.min(least, low - top);
      expect(top, `${below} under ${above}${bent ? ', bent' : ''}`).toBeLessThanOrEqual(low);
    }
    console.log('ribbon to the next fruit\'s lowest point, least gap along the tower (H):', least.toFixed(4));
    world.dispose();
    // Planted fault: the ribbon at its old height (the order's catch line, 2 × STEP_HEIGHT) cuts 0.05 H into the fruit above.
  });
});

describe('8. a fruit comes in whole through the top edge', () => {
  it('through whole rounds and mid-ease, every fruit drawn is whole inside the window or not drawn at all', () => {
    const world = new StandWorld(defaultLook), v = new Vector3(), m = new Matrix4();
    let cut = 0, drawn = 0, entering = 0, worst = '';
    for (const view of [viewNamed('iPhone 15 upright'), viewNamed('iPad mini sideways')]) {
      const f = framingOf(view), run = play('w1-3', 11, () => true, { seconds: 40, keep: 1 });
      for (const s of run.states) {
        world.update({ state: s, framing: f, reducedMotion: false, dt: 1 / 60 });
        const w = world.window, inside = (p: Vector3) => w.distanceToPoint(p) >= -1e-9;
        for (const kind of FRUIT_KINDS) {
          const mesh = world.fruit[kind].ink, at = mesh.geometry.getAttribute('position');
          for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, m);
            let kept = 0;
            for (let k = 0; k < at.count; k++) if (inside(v.fromBufferAttribute(at, k).applyMatrix4(m))) kept++;
            if (kept === 0) continue;
            drawn++;
            if (kept < at.count) { cut++; worst ||= `${view.label}, tick ${s.tick}, ${kind}: ${at.count - kept} of ${at.count} points past the edge`; }
          }
        }
        // A fruit whose bottom has just come in is already drawn (small), so it is seen as soon as before.
        for (const fr of s.fruit) {
          const b = bottomAt(fr.from, fr.at, s.tick, fr.fall), d = w.normal.x * fr.x + w.normal.y * b + w.constant;
          if (d > 0.005 && d < 0.05) entering++;
        }
      }
    }
    expect(cut, worst).toBe(0);
    expect(drawn).toBeGreaterThan(1000);
    expect(entering).toBeGreaterThan(20);
    expect(entryScale(0.005, -0.3, 0.07)).toBeGreaterThan(0);
    expect(entryScale(0, -0.3, 0.07)).toBe(0);
    world.dispose();
    // Planted fault: every falling fruit drawn whole size (entryScale always 1) leaves fruit cut by the edge and fails.
  });
});
