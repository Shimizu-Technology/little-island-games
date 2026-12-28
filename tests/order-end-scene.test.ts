/**
 * order p1.10 (issue #506): the end view on the 3D beach, built, updated and freed without a screen, and measured
 * through the world's own PerspectiveCamera (spec-tall-order "The end", "Rio", "Performance", and the scene seam's line
 * in "Testing"). The issue's numbers are written out: a 600-fruit end view stays within 120 draw calls and 120,000
 * triangles, the dip draws the scene once, and every wardrobe choice keeps the tray and the face in view with a short
 * tower. Rio is drawn only in the end view, on a rock beside the stand, outside the play envelope, and the fruit go to
 * the picnic, not to Rio. The falling-fruit window is off throughout the end view.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Color, Matrix4, Mesh, Quaternion, Raycaster, SRGBColorSpace, Vector2, Vector3, type InstancedMesh, type Material, type MeshBasicMaterial } from 'three';
import { weatherKinds } from '../src/home/atmosphere';
import { defaultLook, type IslanderLook } from '../src/islander/look';
import { MOST_FALLING, SAND_KEPT, type OrderFruit } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { FRUIT_SIZE, STEP_HEIGHT, TRAY_WIDTH, HELPER_TRAY_WIDTH } from '../src/arcade/games/tall-order/order/tuning';
import { KEPT_PIECES } from '../src/arcade/games/tall-order/order/tower';
import { controls, FINISH_TEXT_MAX, overlaps, type Box, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { endSceneAt, endSeconds, endZoom, PICNIC_SECONDS, PICNIC_WALK_SECONDS } from '../src/arcade/games/tall-order/three/endView';
import { COLUMN_WIDTH, FRUIT_COLOURS, PICNIC_AT, RIO_AT, RIO_GREY, RIO_ROCK_TOP, SAND_FAR, SEA_FROM, STAND_AT } from '../src/arcade/games/tall-order/three/pieces';
import { CLOUD_DEPTH, CLOUD_LOW, cloudFloor, END_FADE_SECONDS, END_FULL, FAR_ZOOM, RIO_HOP_HEIGHT, RIO_HOP_SECONDS, StandWorld, type OrderEndFrame } from '../src/arcade/games/tall-order/three/StandWorld';
import { cameraPose, ENVELOPE_WIDTH, MID_SKY } from '../src/arcade/games/tall-order/three/view';
import { endFit } from '../src/arcade/games/tall-order/play/endWords';
import { EYEWEAR, everyLook, faceBox, framingOf, ORDER_VIEWS, roundAt, toScreen, towerOf, viewNamed, widestFaces } from './helpers/order-3d';
import { heaviestLook } from './helpers/order-heaviest';
import { play } from './helpers/order-driver';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The issue's numbers. */
const MOST_DRAWS = 120, MOST_TRIANGLES = 120_000, RANGE = 0.12;
/** The column (the far tower's pieces or the merged column) is never seen wider than this many times its end-frame width. */
const COLUMN_MOST_WIDER = 2;
/** The family's devices as each is held in play, with their pixels a point. */
const FAMILY = [{ label: 'iPhone 15 upright', px: 3 }, { label: 'iPad mini upright', px: 2 }, { label: 'iPad mini sideways', px: 2 }] as const;

/** The board's end camera (play/endWords.ts, endFit): its zoom, and its moves sideways and down (order p1.21). */
type Aim = { readonly zoom: number; readonly shift: number; readonly lower: number };
/**
 * A tower `n` fruit tall's end scene `t` seconds after the round ended, zoomed out to `aim` (a bare zoom, or the board's
 * whole end camera with its moves; the end view's own zoom by default).
 */
const endAt = (n: number, t: number, rm = false, aim: number | Aim = endZoom(n * STEP_HEIGHT)): OrderEndFrame => {
  const a = typeof aim === 'number' ? { zoom: aim, shift: 0, lower: 0 } : aim;
  return endSceneAt(n * STEP_HEIGHT, t, rm, undefined, a.zoom, a.shift, a.lower).scene;
};
/**
 * The board's own end zoom for a tower `n` fruit tall over a tray at `tray`, on this framing (play/endWords.ts, endFit),
 * with the board's words and its text cap (play/Board.tsx: fruitTall, PICNIC_TIME, END_TEXT_MAX = FINISH_TEXT_MAX).
 */
const fitEnd = (f: OrderFraming, n: number, tray: number, left = 0, right = 0, fontScale = 1): Aim =>
  endFit(f, tray, n * STEP_HEIGHT, { tall: `${n} fruit tall!`, picnic: 'Picnic time!' }, fontScale, FINISH_TEXT_MAX, left, right);
/**
 * Where #658's end-view guards stand the tray (order p1.21): the envelope's far left, its middle (order p1.22), the place
 * they were written at, and the far right, so they hold on the camera players see, its sideways and downward moves
 * included. The heaviest sweeps take them in turn, view by view and height by height.
 */
const GUARD_TRAYS = [-0.12, 0, 0.1, 0.12] as const;
const trayFor = (...k: number[]) => GUARD_TRAYS[k.reduce((a, b) => a + b, 0) % GUARD_TRAYS.length];
/** The moment the end view has shown the tower: its end frame, before the walk to the picnic. */
const shownAt = (n: number, rm = false) => endSeconds(n * STEP_HEIGHT, rm);
/** The view seam's frame as the end view's zoom draws it: the same screen, `zoom` H in the playfield. */
const zoomed = (f: OrderFraming, zoom: number): OrderFraming => ({ ...f, H: f.H / zoom });

/** Where every lit mesh of a group is drawn, in screen points, through the world's real camera. */
function screenBox(world: StandWorld, f: OrderFraming, root: { updateWorldMatrix(a: boolean, b: boolean): void; traverse(fn: (o: unknown) => void): void }): Box {
  root.updateWorldMatrix(true, true);
  const out: Box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }, v = new Vector3();
  root.traverse(o => {
    const m = o as Mesh;
    // The lit pieces: Rio's and the rock's own material, or the tray's, tinted for the sky as the scenery is.
    if (!m.isMesh || (m.material !== world.materials.lit && m.material !== world.sceneryLit)) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const s = toScreen(world, f, v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
      out.x0 = Math.min(out.x0, s.x); out.x1 = Math.max(out.x1, s.x); out.y0 = Math.min(out.y0, s.y); out.y1 = Math.max(out.y1, s.y);
    }
  });
  return out;
}
const falling = (n: number, kind: FruitKind, x: number, bottom: number, tick: number): OrderFruit => ({ n, kind, order: 0, x, at: tick, from: bottom, fall: 0.32, tag: 'needed' });
/** A 600-fruit tower whose kinds change every fruit: the merged column's most colour bands. */
const alternating = (n: number): FruitKind[] => Array.from({ length: n }, (_, i) => FRUIT_KINDS[i % FRUIT_KINDS.length]);
/** Relative luminance of a colour, 0 (black) to 1 (white). */
const luminance = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

describe('the end view on the 3D beach', () => {
  it('turns the falling-fruit window off throughout, and on again in play; the camera never turns', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPad mini sideways'));
    for (const n of [2, 100, 600]) {
      for (let t = 0; t <= shownAt(n) + PICNIC_SECONDS; t += 0.05) {
        world.update({ state: roundAt(0, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(n, t) });
        expect(world.fruitLit.clippingPlanes ?? [], `${n} at ${t}`).toHaveLength(0);
        expect(world.fruitInk.clippingPlanes ?? [], `${n} at ${t}`).toHaveLength(0);
        expect(world.camera.quaternion.toArray()).toEqual([0, 0, 0, 1]);
      }
      world.update({ state: roundAt(0, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60 });
      expect(world.fruitLit.clippingPlanes).toEqual([world.window]);
    }
    world.dispose();
    // Planted fault: the window left on in the end view (`clip` kept as [this.window]) fails the first check.
  });

  it('every wardrobe choice keeps the tray and the face in view, with a short tower, on every view: in the envelope, on screen and clear of the controls and the card', () => {
    const world = new StandWorld(defaultLook), bare = new StandWorld(defaultLook);
    const figures: string[] = [];
    const check = (look: IslanderLook, n: number, freePlays: readonly boolean[], helpers: readonly boolean[], trays: readonly number[]) => {
      const glasses = (EYEWEAR as readonly string[]).includes(look.accessory);
      world.setLook(look);
      if (glasses) bare.setLook({ ...look, accessory: 'none' } as IslanderLook);
      const end = endAt(n, shownAt(n));
      for (const v of ORDER_VIEWS) for (const freePlay of freePlays) for (const helper of helpers) {
        const f = framingOf(v, freePlay), fz = zoomed(f, end.zoom);
        for (const tray of trays) {
          const state = roundAt(tray, towerOf(n), helper);
          world.update({ state, framing: f, reducedMotion: true, dt: 0, end });
          if (glasses) bare.update({ state, framing: f, reducedMotion: true, dt: 0, end });
          const tag = `${look.accessory}/${look.hat}/${look.hairStyle} ${v.label}${freePlay ? ' Free Play' : ''}, ${n} fruit, tray ${tray}`;
          const b = faceBox(world, glasses ? bare : null, fz, tray, end.bottomH);
          const face: Box = { x0: fz.middle + (tray + b.minX) * fz.H, x1: fz.middle + (tray + b.maxX) * fz.H, y0: fz.line - (b.maxY - end.bottomH) * fz.H, y1: fz.line - (b.minY - end.bottomH) * fz.H };
          const t = world.tray.children.find(c => (c as Mesh).visible && (c as Mesh).material === world.sceneryLit) as Mesh;
          const tb = screenBox(world, f, t);
          for (const [what, r] of [['face', face], ['tray', tb]] as const) {
            expect(r.x0, `${what} ${tag}`).toBeGreaterThanOrEqual(f.envelope.x0 - 1e-6);
            expect(r.x1, `${what} ${tag}`).toBeLessThanOrEqual(f.envelope.x1 + 1e-6);
            expect(r.x0, `${what} ${tag}`).toBeGreaterThanOrEqual(f.insets.left);
            expect(r.x1, `${what} ${tag}`).toBeLessThanOrEqual(f.width - f.insets.right);
            expect(r.y1, `${what} ${tag}`).toBeLessThanOrEqual(f.height - f.insets.bottom);
          }
          expect(face.y0, tag).toBeGreaterThanOrEqual(Math.max(f.insets.top, f.band.y1));
          for (const c of [...controls(f), f.card]) expect(overlaps(face, c), tag).toBe(false);
          // The tray is drawn at its own width (its near rim a little wider, by the view's depth).
          expect((tb.x1 - tb.x0) / fz.H / (helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH), tag).toBeGreaterThan(0.97);
          expect((tb.x1 - tb.x0) / fz.H / (helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH), tag).toBeLessThan(1.04);
          if (look === defaultLook && trays.length === 2 && tray === RANGE && !freePlay && !helper && FAMILY.some(d => d.label === v.label)) {
            const px = FAMILY.find(d => d.label === v.label)!.px, wide = face.x1 - face.x0, tall = face.y1 - face.y0;
            figures.push(`${v.label}, ${n} fruit (zoom ${end.zoom.toFixed(2)}): face ${wide.toFixed(1)} × ${tall.toFixed(1)} pt (${(wide * px).toFixed(0)} × ${(tall * px).toFixed(0)} px) at x ${face.x0.toFixed(0)}–${face.x1.toFixed(0)} in the envelope ${f.envelope.x0.toFixed(0)}–${f.envelope.x1.toFixed(0)}; tray ${(tb.x1 - tb.x0).toFixed(1)} pt wide, its bottom ${(f.height - tb.y1).toFixed(1)} pt above the screen's bottom`);
          }
        }
      }
    };
    // Every wardrobe choice with a 2-fruit tower. The face's box depends only on its own options and the eyewear, so the
    // widest faces also run with Free Play's card and Helper's tray, and at 3.95 H, the most zoomed-out short end.
    // Every look at the tray's end on the Islander's side, where the face reaches out to the envelope's edge.
    for (const look of everyLook()) check(look, 2, [false], [false], [RANGE]);
    for (const look of widestFaces()) for (const n of [2, 79]) check(look, n, [false, true], [false, true], [-RANGE, RANGE]);
    console.log('end view face and tray figures:\n' + figures.join('\n'));
    world.dispose(); bare.dispose();
    // Planted fault: the walk to the picnic applied from the end view's first frame moves the tray and the face out of the envelope: this fails.
  });
});

describe('Rio', () => {
  it('is never drawn in play, frame by frame through a real round, so Rio is never in the play envelope', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    const run = play('w1-1', 3, undefined, { keep: 20 });
    expect(run.states.length).toBeGreaterThan(200);
    for (const s of run.states) {
      world.update({ state: s, framing: f, reducedMotion: false, dt: 1 / 60 });
      expect(world.rio.visible).toBe(false);
      expect(world.picnic.visible).toBe(false);
    }
    world.dispose();
    // Planted fault: Rio shown in play (`rio.visible = true`) fails here.
  });

  it('in the end view stands on a rock beside the stand, slate grey, outside the play envelope and whole on screen, on every view', () => {
    const world = new StandWorld(defaultLook);
    for (const v of ORDER_VIEWS) for (const n of [2, 79, 120, 600]) {
      const f = framingOf(v), end = endAt(n, shownAt(n));
      world.update({ state: roundAt(0.12, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60, end });
      expect(world.rio.visible).toBe(true);
      const rio = screenBox(world, f, world.rioBird), rock = screenBox(world, f, world.rio.children[0] as Mesh), tag = `${v.label}, ${n} fruit`, fz = zoomed(f, end.zoom);
      // Outside the envelope as the end view draws it (0.26 H either side of its middle, at the end view's zoom), on its
      // far side from the Islander, and whole on screen below the top inset.
      expect(rio.x1, tag).toBeLessThan(fz.middle - (ENVELOPE_WIDTH / 2) * fz.H);
      expect(rio.x0, tag).toBeGreaterThanOrEqual(f.insets.left);
      expect(rio.y0, tag).toBeGreaterThanOrEqual(f.insets.top);
      expect(rio.y1, tag).toBeLessThanOrEqual(f.height);
      // The rock is in view under Rio's feet (its foot may meet the screen's bottom edge, as the sand does).
      expect(rock.x1, tag).toBeLessThan(fz.middle - (ENVELOPE_WIDTH / 2) * fz.H);
      expect(rock.x0, tag).toBeGreaterThanOrEqual(f.insets.left);
      expect(rock.y0, tag).toBeLessThan(f.height);
    }
    // Beside the stand, on its near side, standing on the rock.
    expect(Math.abs(RIO_AT[0] - STAND_AT[0])).toBeLessThan(0.3);
    expect(RIO_AT[1]).toBeGreaterThan(STAND_AT[1]);
    const bird = new Box3().setFromObject(world.rioBird), rock = new Box3().setFromObject(world.rio.children[0]);
    expect(bird.min.y).toBeGreaterThanOrEqual(rock.max.y - 0.01);
    // Slate grey: the bird's main colour.
    const grey = new Color(RIO_GREY), hsl = { h: 0, s: 0, l: 0 };
    grey.getHSL(hsl, SRGBColorSpace);
    expect(hsl.s).toBeLessThan(0.25);
    expect(hsl.l).toBeGreaterThan(0.3);
    expect(hsl.l).toBeLessThan(0.5);
    world.dispose();
    // Planted fault: Rio's rock at x −0.3 (drawn inside the envelope's edge) fails `rio.x1 < envelope.x0`.
  });

  it('hops once, frame by frame, as the picnic\'s cheer begins, and never under Reduce Motion', () => {
    const world = new StandWorld(defaultLook), f = framingOf(ORDER_VIEWS[0]), n = 12;
    const heights = (rm: boolean) => {
      const out: { t: number; y: number }[] = [];
      for (let t = 0; t <= shownAt(n, rm) + PICNIC_SECONDS + 0.2; t += 1 / 60) {
        world.update({ state: roundAt(0.12, towerOf(n)), framing: f, reducedMotion: rm, dt: 1 / 60, end: endSceneAt(n * STEP_HEIGHT, t, rm).scene });
        out.push({ t: t - shownAt(n, rm), y: world.rioBird.position.y - RIO_ROCK_TOP });
      }
      return out;
    };
    const moving = heights(false);
    // On the rock until the cheer, back on it after RIO_HOP_SECONDS, and up within RIO_HOP_HEIGHT between.
    expect(moving.filter(x => x.t < 0 || x.t >= RIO_HOP_SECONDS).every(x => x.y === 0)).toBe(true);
    const up = moving.filter(x => x.y > 0);
    expect(Math.max(...up.map(x => x.y))).toBeGreaterThan(RIO_HOP_HEIGHT * 0.95);
    expect(Math.max(...up.map(x => x.y))).toBeLessThanOrEqual(RIO_HOP_HEIGHT + 1e-9);
    // Once: one unbroken run of frames off the rock, rising then falling, with a single top.
    const first = moving.indexOf(up[0]), last = moving.indexOf(up[up.length - 1]);
    expect(last - first + 1).toBe(up.length);
    const tops = up.filter((x, i) => i > 0 && i < up.length - 1 && x.y >= up[i - 1].y && x.y > up[i + 1].y);
    expect(tops).toHaveLength(1);
    expect(heights(true).every(x => x.y === 0)).toBe(true);
    world.dispose();
    // Planted faults: a hop kept under Reduce Motion fails the last check; a bounce (|sin| over twice the beat) fails `tops` length 1.
  });

  it('is never touched, dressed or fed: the fruit go to the picnic, away from Rio, and no fruit falls in the end view once those in the air fade', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPad mini sideways'));
    const n = 40, base = roundAt(0, towerOf(n)), fruit = [falling(0, 'mango', -0.1, 1.2, base.tick)];
    let last = -Infinity;
    const rioMaterials = new Set<Material>();
    world.rio.traverse(o => { const m = o as Mesh; if (m.isMesh) rioMaterials.add(m.material as Material); });
    for (let t = 0; t <= shownAt(n) + PICNIC_SECONDS; t += 0.05) {
      world.update({ state: { ...base, fruit }, framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(n, t) });
      // The tower moves only away from Rio, toward the picnic.
      const m = new Matrix4(), at = new Vector3();
      world.fruit[towerOf(n)[n - 1]].lit.getMatrixAt(0, m);
      at.setFromMatrixPosition(m);
      expect(at.x).toBeGreaterThanOrEqual(last - 1e-12);
      last = at.x;
      // No fruit in the air is drawn once it has faded (order p1.22, END_FADE_SECONDS): exactly what the same frame
      // draws with none in the air. Before that, at most the one in the air more (none here: with no play frame before
      // the end, it had not come into view, and it fades from the size it had then, order p1.22 round 2).
      const drawn = () => FRUIT_KINDS.reduce((sum, k) => sum + world.fruit[k].lit.count, 0), withFruit = drawn();
      world.update({ state: base, framing: f, reducedMotion: false, dt: 0, end: endAt(n, t) });
      if (t < END_FADE_SECONDS) expect(withFruit).toBeLessThanOrEqual(drawn() + fruit.length);
      else expect(withFruit).toBe(drawn());
      expect(withFruit).toBeGreaterThan(0);
    }
    expect(last).toBeGreaterThan(0.4);
    expect(Math.sign(PICNIC_AT[0])).toBe(-Math.sign(RIO_AT[0]));
    // A fruit in the air at the end is left out: the same frame in play draws it.
    world.update({ state: { ...base, fruit }, framing: f, reducedMotion: false, dt: 0 });
    expect(world.fruit.mango.lit.count).toBeGreaterThan(0);
    // Rio wears nothing of the child's: no material of the Islander's or the fruit's.
    expect(rioMaterials.has(world.fruitLit) || rioMaterials.has(world.fruitInk)).toBe(false);
    expect([...rioMaterials].every(m => m === world.materials.lit || m === world.materials.ink)).toBe(true);
    world.dispose();
    // Planted fault: a walk toward Rio (PICNIC_WALK negative) fails the first check.
  });
});

describe('the dip and the drawing budget', () => {
  it('a 600-fruit end view stays within 120 draw calls and 120,000 triangles through its whole path, the dip and the picnic included, on every view', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook(), world = new StandWorld(look), peak = { drawCalls: 0, triangles: 0, at: '' };
    let dipFrames = 0;
    ORDER_VIEWS.forEach((v, vi) => { for (const helper of [false, true]) for (const rm of [false, true]) {
      const f = framingOf(v, true), tray = trayFor(vi, helper ? 1 : 0);
      const base = roundAt(tray, rm ? towerOf(600) : alternating(600), helper, { ribbons: Array.from({ length: 200 }, (_, i) => (i + 1) * 3) });
      const fruit = Array.from({ length: MOST_FALLING }, (_, i) => falling(i, FRUIT_KINDS[i % 6], -0.12 + i * 0.03, 29 + i * 0.1, base.tick));
      const sand = Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: FRUIT_KINDS[i % 6], x: -0.12 + i * 0.02 }));
      // Every 0.1 s, and each frame of the dip (the veil drawn), through the end view and the picnic's beat.
      const times = Array.from({ length: Math.floor((shownAt(600, rm) + PICNIC_SECONDS) * 10) + 1 }, (_, i) => i / 10);
      for (let t = rm ? 0.4 : 1.2; t <= (rm ? 1.0 : 1.8); t += 1 / 60) times.push(t);
      const aim = fitEnd(f, 600, tray, v.left ?? 0, v.right ?? 0);
      for (const t of times) {
        const end = endAt(600, t, rm, aim);
        world.update({ state: { ...base, fruit, sand }, framing: f, reducedMotion: rm, dt: 1 / 60, end });
        const st = world.measureFrameStats();
        if (st.triangles > peak.triangles || st.drawCalls > peak.drawCalls) Object.assign(peak, st, { at: `${v.label} t ${t.toFixed(2)}` });
        expect(st.drawCalls, `${v.label} t ${t}`).toBeLessThanOrEqual(MOST_DRAWS);
        expect(st.triangles, `${v.label} t ${t}`).toBeLessThanOrEqual(MOST_TRIANGLES);
        if (end.dip > 0) {
          // The dip draws the scene once, with one veil over it: one draw more than the same frame undipped.
          dipFrames++;
          expect(world.veil.visible).toBe(true);
          world.update({ state: { ...base, fruit, sand }, framing: f, reducedMotion: rm, dt: 0, end: { ...end, dip: 0 } });
          expect(st.drawCalls - world.measureFrameStats().drawCalls).toBe(1);
        }
      }
    } });
    expect(dipFrames).toBeGreaterThan(0);
    console.log('heaviest look', JSON.stringify(look), 'peak in a 600-fruit end view', peak);
    world.dispose();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    // Planted fault: a true cross-fade (the scene drawn twice while it fades) doubles the draws: the one-draw check fails.
  });

  it('the zoomed-out end view of a 79-fruit tower, every fruit drawn as its own piece, stays within 120 draw calls and 120,000 triangles, a tower of every kind and a mixed one, in every weather, on every view', () => {
    // order p1.17 review: just under 4 H, the tallest tower whose whole end view is drawn fruit by fruit (no merged
    // column), with the heaviest look, the most falling fruit and the fullest sand. Every kind is tried alone in every
    // place (the tower, the air and the sand), so whichever fruit is heaviest is held to the budget, in every weather.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const n = 79, look = heaviestLook(), world = new StandWorld(look), peak = { drawCalls: 0, triangles: 0, at: '' };
    const ribbons = Array.from({ length: 26 }, (_, i) => (i + 1) * 3);
    const towers: [string, readonly FruitKind[]][] = [...FRUIT_KINDS.map(k => [`all ${k}`, [k]] as [string, FruitKind[]]), ['mixed', FRUIT_KINDS]];
    for (const [name, kinds] of towers) for (const weather of weatherKinds) {
      const kind = (i: number) => kinds[i % kinds.length], atmosphere = { timeOfDay: 'day', weather } as const;
      for (const v of ORDER_VIEWS) for (const helper of [false, true]) for (const rm of [false, true]) {
        // The board's whole end camera (order p1.22): its zoom and its moves sideways and down.
        const f = framingOf(v, true), base = roundAt(0.1, Array.from({ length: n }, (_, i) => kind(i)), helper, { ribbons }), aim = fitEnd(f, n, 0.1, v.left ?? 0, v.right ?? 0);
        const fruit = Array.from({ length: MOST_FALLING }, (_, i) => falling(i, kind(i), -0.12 + i * 0.03, 29 + i * 0.1, base.tick));
        const sand = Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: kind(i), x: -0.12 + i * 0.02 }));
        for (let t = 0; t <= shownAt(n, rm) + PICNIC_SECONDS; t += 0.1) {
          world.update({ state: { ...base, fruit, sand }, framing: f, reducedMotion: rm, dt: 1 / 60, end: endAt(n, t, rm, aim), atmosphere });
          const st = world.measureFrameStats();
          if (st.triangles > peak.triangles) Object.assign(peak, st, { at: `${name}, ${weather}, ${v.label}${helper ? ', helper' : ''} t ${t.toFixed(1)}` });
          expect(st.drawCalls, `${name}, ${weather}, ${v.label} t ${t}`).toBeLessThanOrEqual(MOST_DRAWS);
          expect(st.triangles, `${name}, ${weather}, ${v.label} t ${t}`).toBeLessThanOrEqual(MOST_TRIANGLES);
        }
      }
    }
    console.log('peak in a 79-fruit end view', peak);
    world.dispose();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    // Planted faults: the mango's body back on 16 segments, the lime's on 12, or the banana built from a run of capsules
    // per finger, each breaks 120,000 triangles in its own kind's tower.
  });

  it('dips to the mid-sky tint, never white or black, over the cloud sky it fades from: a gentle change in brightness', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'));
    const mat = world.veil.material as MeshBasicMaterial;
    expect(`#${mat.color.getHexString().toUpperCase()}`).toBe(MID_SKY);
    let deepest = 0;
    for (let t = 0; t <= 3; t += 1 / 240) {
      const end = endAt(600, t);
      world.update({ state: roundAt(0, towerOf(600)), framing: f, reducedMotion: false, dt: 1 / 240, end });
      if (end.dip > 0) {
        expect(mat.opacity).toBeCloseTo(end.dip, 12);
        const sky = world.scene.background as Color;
        expect(Math.abs(luminance(mat.color) - luminance(sky))).toBeLessThan(0.05);
        deepest = Math.max(deepest, end.dip);
      } else expect(world.veil.visible).toBe(false);
    }
    expect(deepest).toBe(1);
    expect(luminance(mat.color)).toBeGreaterThan(0.2);
    expect(luminance(mat.color)).toBeLessThan(0.8);
    world.dispose();
  });

  it('frees every geometry, instance buffer and material, each exactly once, after play and a whole end view', () => {
    type Disposable = { addEventListener(t: 'dispose', l: () => void): void; type?: string };
    const freed = new Map<object, number>(), all = new Set<Disposable>();
    const watch = (world: StandWorld) => {
      const add = (r: Disposable) => { if (all.has(r)) return; all.add(r); r.addEventListener('dispose', () => freed.set(r, (freed.get(r) ?? 0) + 1)); };
      world.scene.traverse(o => { const m = o as Mesh; if (!m.isMesh) return; add(m.geometry); add(m.material as Material); if ((o as InstancedMesh).isInstancedMesh) add(o as InstancedMesh); });
      for (const g of world.ownedResources().geometries) add(g);
      for (const mat of world.ownedResources().materials) add(mat);
    };
    const world = new StandWorld(heaviestLook());
    watch(world);
    const f = framingOf(viewNamed('iPhone 15 upright'));
    for (const n of [0, 130, 600]) world.update({ state: roundAt(0, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60 });
    watch(world);
    for (let t = 0; t <= 3 + PICNIC_SECONDS; t += 0.1) { world.update({ state: roundAt(0, towerOf(600)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(600, t) }); watch(world); }
    expect([world.veil.geometry, world.veil.material as Material].every(r => all.has(r as Disposable))).toBe(true);
    world.dispose();
    expect([...all].filter(r => freed.get(r) !== 1).map(r => `${r.type} x${freed.get(r) ?? 0}`)).toEqual([]);
    // Planted fault: a veil geometry built afresh each frame and never freed fails here.
  });
});

describe('order p1.19 rework: the zoomed-out end view (the board\'s own zoom)', () => {
  const HEIGHTS = [90, 120, 600] as const;
  /** The geometry guards' heights: the short towers too (order p1.22), where the end camera moves down the most. */
  const GUARD_HEIGHTS = [2, 22, 40, ...HEIGHTS] as const;
  /** The drawn beach's far corners (the sea's far edge, left and right) and its far depth, where it is widest on screen. */
  const beachFar = (world: StandWorld) => {
    const sand = world.sand, p = sand.geometry.getAttribute('position'), v = new Vector3();
    sand.updateMatrixWorld(true);
    let far = Infinity, left = Infinity, right = -Infinity;
    for (let i = 0; i < p.count; i++) far = Math.min(far, v.fromBufferAttribute(p, i).applyMatrix4(sand.matrixWorld).z);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(sand.matrixWorld);
      if (Math.abs(v.z - far) < 1e-6) { left = Math.min(left, v.x); right = Math.max(right, v.x); }
    }
    return { far, left, right };
  };
  /**
   * The board's end camera for this view, height and tray place (its zoom and its moves), and the end scene's times:
   * every 0.2 s, and the end view's last frame.
   */
  const setup = (v: (typeof ORDER_VIEWS)[number], n: number, rm = false, tray = 0.1) => {
    const f = framingOf(v, true), aim = fitEnd(f, n, tray, v.left ?? 0, v.right ?? 0), shown = shownAt(n, rm);
    const times = [...Array.from({ length: Math.floor((shown + PICNIC_SECONDS) * 5) + 1 }, (_, i) => i / 5), shown, shown + PICNIC_WALK_SECONDS];
    return { f, aim, zoom: aim.zoom, times };
  };

  it('never widens the field of view past play\'s own: the camera steps back instead, at every height up to 600 fruit, on every view', () => {
    const world = new StandWorld(defaultLook), report: string[] = [];
    for (const v of ORDER_VIEWS) for (const n of GUARD_HEIGHTS) for (const rm of [false, true]) for (const tray of GUARD_TRAYS) {
      const { f, aim, zoom, times } = setup(v, n, rm, tray), play = cameraPose(f, 0).fov;
      let widest = 0, furthest = 0;
      for (const t of times) {
        world.update({ state: roundAt(tray, towerOf(n)), framing: f, reducedMotion: rm, dt: 1 / 60, end: endAt(n, t, rm, aim) });
        widest = Math.max(widest, world.camera.fov);
        furthest = Math.max(furthest, world.camera.position.z);
        expect(world.camera.fov, `${v.label}, ${n} fruit, t ${t}`).toBeLessThanOrEqual(play + 1e-9);
        expect(world.camera.fov).toBeLessThanOrEqual(75);
      }
      if (n === 600 && !rm && tray === 0.1) report.push(`${v.label}: zoom ${zoom.toFixed(1)}, fov ${widest.toFixed(1)}°, camera ${furthest.toFixed(0)} H back`);
    }
    console.log('600-fruit end view:', report.join('; '));
    world.dispose();
    // Planted fault: the end zoom made by widening the view (cameraPose with H ÷ zoom) asks for 165° at 600 fruit on
    // the iPad mini held sideways, and fails the first check at every height that zooms out.
  });

  it('the sand and sea reach past both of the screen\'s sides and under its bottom edge, from 2 to 600 fruit, on every view', () => {
    const world = new StandWorld(defaultLook), cast = new Raycaster(), ndc = new Vector2();
    for (const v of ORDER_VIEWS) for (const n of GUARD_HEIGHTS) for (const tray of GUARD_TRAYS) {
      const { f, aim } = setup(v, n, false, tray);
      // The end view's last frame, before and after the walk to the picnic.
      for (const t of [shownAt(n), shownAt(n) + PICNIC_WALK_SECONDS]) {
        world.update({ state: roundAt(tray, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(n, t, false, aim) });
        world.camera.updateMatrixWorld(true);
        const sand = world.sand, g = sand.position.y, tag = `${v.label}, ${n} fruit, tray ${tray}, t ${t.toFixed(2)}`;
        sand.updateMatrixWorld(true);
        // Each bottom corner of the screen, and the middle of its bottom edge, looks down onto the drawn beach, not past it.
        for (const sx of [-1, 0, 1]) {
          cast.setFromCamera(ndc.set(sx, -1), world.camera);
          expect(cast.ray.direction.y, tag).toBeLessThan(0);
          expect(cast.intersectObject(sand, false).length, `${tag}: corner ${sx}`).toBeGreaterThan(0);
        }
        // The sea's far edge, the beach's widest place on screen, runs past both sides.
        const edge = beachFar(world), left = toScreen(world, f, new Vector3(edge.left, g, edge.far)), right = toScreen(world, f, new Vector3(edge.right, g, edge.far));
        expect(edge.far, tag).toBeCloseTo(SAND_FAR * sand.scale.z, 6);
        expect(left.x, `${tag}: left side`).toBeLessThan(0);
        expect(right.x, `${tag}: right side`).toBeGreaterThan(f.width);
      }
    }
    // Play keeps the beach as built, and so do the end view's own short frames: no growth.
    const f = framingOf(viewNamed('iPhone 15 upright'), true);
    world.update({ state: roundAt(0.1, towerOf(2)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(2, shownAt(2)) });
    expect(world.sand.scale.z).toBe(1);
    world.update({ state: roundAt(0.1, towerOf(2)), framing: f, reducedMotion: false, dt: 1 / 60 });
    expect(world.sand.scale.toArray()).toEqual([1, 1, 1]);
    world.dispose();
    // Planted fault: the beach kept as built (no sandGrowth) stops short of the screen's bottom corners at 90 fruit, and
    // its sea short of both sides at 600 (tests/order-end-polish.test.ts holds the beach to the view on every frame).
  });

  it('draws every cloud above the sea\'s far edge, never over the sea or the sand, from 2 to 600 fruit, on every view', () => {
    const world = new StandWorld(defaultLook), m = new Matrix4(), at = new Vector3(), q = new Quaternion(), s = new Vector3();
    let seen = 0;
    for (const v of ORDER_VIEWS) for (const n of GUARD_HEIGHTS) for (const tray of GUARD_TRAYS) {
      const { f, aim, times } = setup(v, n, false, tray);
      for (const t of times) {
        world.update({ state: roundAt(tray, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(n, t, false, aim) });
        world.camera.updateMatrixWorld(true);
        const g = world.sand.position.y, far = SAND_FAR * world.sand.scale.z, edge = toScreen(world, f, new Vector3(0, g, far)).y;
        for (let i = 0; i < world.clouds.count; i++) {
          world.clouds.getMatrixAt(i, m);
          m.decompose(at, q, s);
          const low = toScreen(world, f, new Vector3(at.x, at.y - CLOUD_LOW * s.y, at.z)).y;
          // Only clouds the camera sees count: one wholly above or below the screen is drawn nowhere.
          if (low < 0 || toScreen(world, f, at).y > f.height) continue;
          seen++;
          expect(low, `${v.label}, ${n} fruit, tray ${tray}, t ${t.toFixed(2)}: cloud ${i}`).toBeLessThan(edge);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
    world.dispose();
    // Planted fault: clouds from CLOUDS_FROM up as in play (no cloudFloor) are drawn over the sand and sea at 600 fruit
    // on every view.
  });

  it('draws every end-view piece between the camera\'s near and far planes: sand, sea, foam, column and clouds, from 2 to 600 fruit, on every view', () => {
    const world = new StandWorld(defaultLook), m = new Matrix4(), at = new Vector3(), ray = new Vector3(), from = new Vector3();
    const depth = (p: Vector3) => p.clone().project(world.camera).z;
    for (const v of ORDER_VIEWS) for (const fs of [1, 1.3]) for (const n of GUARD_HEIGHTS) for (const tray of GUARD_TRAYS) {
      const f = framingOf(v, true, fs), aim = fitEnd(f, n, tray, v.left ?? 0, v.right ?? 0, fs);
      for (const t of [0, shownAt(n) / 2, shownAt(n), shownAt(n) + PICNIC_WALK_SECONDS]) {
        world.update({ state: roundAt(tray, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(n, t, false, aim) });
        world.camera.updateMatrixWorld(true);
        const g = world.sand.position.y, k = world.sand.scale.z, tag = `${v.label}, text ${fs}, ${n} fruit, tray ${tray}, t ${t.toFixed(2)}`;
        const edge = beachFar(world), pieces: [string, Vector3][] = [
          ['sea, far left', new Vector3(edge.left, g, edge.far)],
          ['sea, far right', new Vector3(edge.right, g, edge.far)],
          ['sea, far middle', new Vector3(world.camera.position.x, g, SAND_FAR * k)],
          ['foam', new Vector3(world.camera.position.x, g, SEA_FROM * k)],
          ['column, foot', new Vector3(tray, 0, 0)],
          ['column, top', new Vector3(tray, n * STEP_HEIGHT, 0)],
        ];
        // Where the screen's bottom corners and middle look down onto the sand (high up, they may look past the sea).
        for (const sx of [-1, 0, 1]) {
          from.copy(world.camera.position);
          ray.set(sx, -1, 0.5).unproject(world.camera).sub(from).normalize();
          const hit = from.clone().addScaledVector(ray, (g - from.y) / ray.y);
          if (ray.y < 0 && hit.z >= SAND_FAR * k) pieces.push([`sand under corner ${sx}`, hit]);
        }
        for (let i = 0; i < world.clouds.count; i++) { world.clouds.getMatrixAt(i, m); pieces.push([`cloud ${i}`, at.setFromMatrixPosition(m).clone()]); }
        for (const [name, p] of pieces) {
          const z = depth(p);
          expect(z, `${tag}: ${name}`).toBeGreaterThanOrEqual(-1);
          expect(z, `${tag}: ${name}`).toBeLessThanOrEqual(1);
        }
      }
    }
    world.dispose();
    // Planted fault: the far plane held at 40 H past play's camera (56f74ae4) cuts off the sea's far edge at 600 fruit
    // on seven views and the foam on five, among them the iPhone 15 upright and the iPad mini sideways.
  });

  it('starts the clouds where the largest cloud, at its nearest and its furthest, is drawn above the sea\'s far edge, on every view', () => {
    const world = new StandWorld(defaultLook);
    let checked = 0;
    for (const v of ORDER_VIEWS) for (const fs of [1, 1.3]) for (const n of GUARD_HEIGHTS) for (const tray of GUARD_TRAYS) {
      const f = framingOf(v, true, fs), aim = fitEnd(f, n, tray, v.left ?? 0, v.right ?? 0, fs);
      for (const t of [shownAt(n) / 2, shownAt(n), shownAt(n) + PICNIC_WALK_SECONDS]) {
        world.update({ state: roundAt(tray, towerOf(n)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(n, t, false, aim) });
        world.camera.updateMatrixWorld(true);
        const c = world.camera, pose = { x: c.position.x, y: c.position.y, z: c.position.z, fov: c.fov, aspect: c.aspect };
        const g = world.sand.position.y, far = SAND_FAR * world.sand.scale.z, floor = cloudFloor(pose, g, far);
        if (floor <= 2) continue;
        const edge = toScreen(world, f, new Vector3(pose.x, g, far)).y;
        for (const z of [CLOUD_DEPTH, CLOUD_DEPTH - 0.3]) {
          checked++;
          const low = toScreen(world, f, new Vector3(pose.x, floor - CLOUD_LOW * 1.4, z)).y;
          expect(low, `${v.label}, text ${fs}, ${n} fruit, tray ${tray}, t ${t.toFixed(2)}, cloud at depth ${z}`).toBeLessThanOrEqual(edge + 1e-6);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    world.dispose();
    // Planted fault: the floor worked out at the furthest cloud depth (56f74ae4) lets the nearest, largest cloud hang
    // 0.4 to 1 pt below the sea's far edge at 600 fruit.
  });

  /**
   * Plays the whole end of a mango tower (Helper's tray, ribbons every three, 12 misses, rain, the heaviest look) at
   * every height in `heights` on every view, from the round's last frame in play, `fps` frames a second, and checks each
   * frame: within the triangle and draw budgets; no kept fruit on screen in two frames in a row drawn whole in one and
   * as a column piece in the other, unless both frames are wholly veiled by the dip (95% or more); and the column (the
   * far tower's pieces or the merged column) never seen wider than COLUMN_MOST_WIDER times its end-frame width once
   * the veil is under 90%.
   */
  /** The heights the sweeps take at every guard tray: either side of the far frame's start and of the tall path's. */
  const EVERY_TRAY_AT: readonly number[] = [60, 70, 160, 161];
  const sweepEnds = (fs: number, rm: boolean, heights: readonly number[], fps: number) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const world = new StandWorld(heaviestLook()), m = new Matrix4(), at = new Vector3(), q = new Quaternion(), sc = new Vector3();
    const atmosphere = { timeOfDay: 'day', weather: 'rain' } as const, peak = { triangles: 0, at: '' };
    let swapsSeen = 0, farSeen = 0, widest = { times: 0, at: '' };
    // Every guard tray at the heights where the paths change (order p1.22); elsewhere they take turns.
    heights.forEach((n, ni) => ORDER_VIEWS.forEach((v, vi) => (EVERY_TRAY_AT.includes(n) ? GUARD_TRAYS : [trayFor(ni, vi)]).forEach(tray => {
      const f = framingOf(v, true, fs), aim = fitEnd(f, n, tray, v.left ?? 0, v.right ?? 0, fs), zoom = aim.zoom;
      const end = shownAt(n, rm) + PICNIC_WALK_SECONDS;
      const base = roundAt(tray, Array.from({ length: n }, () => 'mango' as FruitKind), true, { ribbons: Array.from({ length: Math.floor(n / 3) }, (_, i) => (i + 1) * 3) });
      const state = { ...base, sand: Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: 'mango' as FruitKind, x: -0.12 + i * 0.02 })) };
      // How each kept fruit on screen is drawn, whole ('w') or as a column piece ('p'), by its place i in the tower.
      // Whole or piece, fruit i counts as on screen by the same point: its step's middle, (i + ½) steps up.
      const onScreen = (x: number, i: number) => { const p = toScreen(world, f, new Vector3(x, (i + 0.5) * STEP_HEIGHT, 0)); return p.x >= 0 && p.x <= f.width && p.y >= 0 && p.y <= f.height; };
      const drawn = () => {
        const out = new Map<number, 'w' | 'p'>(), whole = world.fruit.mango.lit, far = world.farPieces;
        for (let k = 0; k < whole.count; k++) {
          whole.getMatrixAt(k, m); m.decompose(at, q, sc);
          const i = Math.round((at.y + FRUIT_SIZE / 2) / STEP_HEIGHT - 1);
          if (at.z === 0 && onScreen(at.x, i)) out.set(i, 'w');
        }
        for (let k = 0; k < far.count; k++) {
          far.getMatrixAt(k, m); m.decompose(at, q, sc);
          const i = Math.round(at.y / STEP_HEIGHT);
          if (Math.abs(sc.y - 1) < 1e-6 && onScreen(at.x, i)) out.set(i, 'p');
        }
        return out;
      };
      world.update({ state, framing: f, reducedMotion: rm, dt: 1 / 60, atmosphere });
      let prev = drawn(), prevDip = 0;
      for (let frame = 0; frame / fps <= end + 1e-9; frame++) {
        const t = frame / fps, e = endAt(n, t, rm, aim);
        world.update({ state, framing: f, reducedMotion: rm, dt: 1 / fps, end: e, atmosphere });
        const st = world.measureFrameStats(), tag = `${n} fruit, ${v.label}, tray ${tray}${rm ? ', Reduce Motion' : ''}, t ${t.toFixed(3)}`;
        if (st.triangles > peak.triangles) Object.assign(peak, { triangles: st.triangles, at: tag });
        expect(st.triangles, tag).toBeLessThanOrEqual(MOST_TRIANGLES);
        expect(st.drawCalls, tag).toBeLessThanOrEqual(MOST_DRAWS);
        if (world.farPieces.count > 0) farSeen++;
        const now = drawn();
        // Only between two wholly veiled frames may the camera jump and the far tower swap.
        if (Math.min(prevDip, e.dip) < 0.95) {
          let swaps = 0;
          for (const [i, how] of now) if (prev.has(i) && prev.get(i) !== how) swaps++;
          swapsSeen = Math.max(swapsSeen, swaps);
          expect(swaps, `${tag}: fruit swapped on screen`).toBe(0);
        }
        // The column, as the far tower's pieces or the merged column, is only ever seen slim: never a wide pole up close.
        if (e.dip < 0.9) {
          const top = Math.max(0, n - KEPT_PIECES) * STEP_HEIGHT, a = toScreen(world, f, new Vector3(tray, 0, 0)).y, b = toScreen(world, f, new Vector3(tray, top, 0)).y;
          const merged = top > 0 && b < f.height && a > 0, pieces = [...now.values()].includes('p');
          if (merged || pieces) {
            // Its width on screen is COLUMN_WIDTH × f.H ÷ zoom (it stands in the fruit plane): against the end frame's.
            const times = zoom / e.zoom;
            if (times > widest.times) widest = { times, at: `${tag}, ${((COLUMN_WIDTH * f.H) / e.zoom).toFixed(1)} pt` };
          }
        }
        prev = now; prevDip = e.dip;
      }
    })));
    world.dispose();
    warn.mockRestore();
    expect(widest.times, `the column up close: ${widest.at}`).toBeLessThanOrEqual(COLUMN_MOST_WIDER + 1e-9);
    return { peak, swapsSeen, farSeen, widest };
  };
  /** Every height from 60 to 600 fruit in steps of 10, and either side of the tall path's start (161 fruit). */
  const EVERY_HEIGHT = [...Array.from({ length: 55 }, (_, i) => 60 + i * 10), 161, 162].sort((a, b) => a - b);

  it.each([[1, false], [1.3, false], [1, true], [1.3, true]] as const)('holds 120,000 triangles at every height from 60 to 600 fruit (text %s, Reduce Motion %s), on every view, never swaps a fruit on screen for a column piece, and never shows the column up close', (fs, rm) => {
    const seen = sweepEnds(fs, rm, EVERY_HEIGHT, 15);
    if (!rm) expect(seen.farSeen).toBeGreaterThan(0);
    console.log(`every height 60-600, text ${fs}${rm ? ', Reduce Motion' : ''}:`, seen);
    // Planted faults, each failing this: the tall path's jump landing at zoom 1 (8e595896) shows the column up to 46
    // times its end width as the veil lifts; the straight pan's zoom keeping pace with the pan shows it 3.3 times; the
    // swap at zoom FAR_ZOOM mid-pan (56f74ae4) swaps up to 71 fruit on screen at 161-235 fruit, and at 160-170 fruit with
    // text 1.3 the frame just short of FAR_ZOOM passes 120,000 triangles; 8e595896's swap held off until t 1.59 s (veil
    // 0.74 at t 1.60) swaps 26 fruit on screen at 161 fruit, 320 x 800, t 1.600; on this head the swap held until the
    // veil is under 95% passes 120,000 triangles first (138,106 at 161 fruit).
  });

  it('never swaps a fruit on screen for a column piece at 60 frames a second, either side of the tall path\'s start and through it', () => {
    for (const rm of [false, true]) {
      const seen = sweepEnds(1, rm, [160, 161, 162, 170, 200, 235], 60);
      expect(seen.swapsSeen).toBe(0);
    }
    // Planted fault: 8e595896's swap held off until t 1.59 s swaps 26 fruit on screen at 161 fruit, t 1.600, here as in
    // the 15-frame sweep; on this head a swap held past the veil fails at t 1.583 on 138,106 triangles.
  });

  it('stays within 120 draw calls and 120,000 triangles at 90, 120 and 600 fruit, a tower of every kind and a mixed one, on every view, through the whole end', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook(), world = new StandWorld(look), peak = { drawCalls: 0, triangles: 0, at: '' };
    const towers: [string, readonly FruitKind[]][] = [...FRUIT_KINDS.map(k => [`all ${k}`, [k]] as [string, FruitKind[]]), ['mixed', FRUIT_KINDS]];
    const atmosphere = { timeOfDay: 'day', weather: 'rain' } as const;
    let farFrames = 0;
    for (const n of HEIGHTS) towers.forEach(([name, kinds], ki) => ORDER_VIEWS.forEach((v, vi) => { for (const rm of [false, true]) {
      const tray = trayFor(ki, vi), kind = (i: number) => kinds[i % kinds.length], { f, aim, times } = setup(v, n, rm, tray);
      const base = roundAt(tray, Array.from({ length: n }, (_, i) => kind(i)), false, { ribbons: Array.from({ length: Math.floor(n / 3) }, (_, i) => (i + 1) * 3) });
      const fruit = Array.from({ length: MOST_FALLING }, (_, i) => falling(i, kind(i), -0.12 + i * 0.03, 29 + i * 0.1, base.tick));
      const sand = Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: kind(i), x: -0.12 + i * 0.02 }));
      for (const t of times) {
        const end = endAt(n, t, rm, aim);
        world.update({ state: { ...base, fruit, sand }, framing: f, reducedMotion: rm, dt: 1 / 60, end, atmosphere });
        const st = world.measureFrameStats(), tag = `${n} fruit, ${name}, ${v.label}, tray ${tray}${rm ? ', Reduce Motion' : ''} t ${t.toFixed(2)}`;
        if (st.triangles > peak.triangles) Object.assign(peak, st, { at: tag });
        expect(st.drawCalls, tag).toBeLessThanOrEqual(MOST_DRAWS);
        expect(st.triangles, tag).toBeLessThanOrEqual(MOST_TRIANGLES);
        // Zoomed far out, only the top END_FULL kept fruit are whole; the rest are the column's pieces.
        if (end.zoom >= FAR_ZOOM && world.farPieces.count > 0) farFrames++;
        const whole = FRUIT_KINDS.reduce((sum, k) => sum + world.fruit[k].lit.count, 0);
        if (end.zoom >= FAR_ZOOM) expect(whole - SAND_KEPT, tag).toBeLessThanOrEqual(END_FULL);
      }
    } }));
    expect(farFrames).toBeGreaterThan(0);
    console.log('peak in a zoomed-out end view (board zoom)', peak);
    world.dispose();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    // Planted fault: every kept fruit drawn whole (END_FULL 120) breaks 120,000 triangles at 120 and 600 fruit.
  });

  it('the far tower\'s pieces stand where its fruit stand, in their colours, and none is drawn in play or close up', () => {
    const world = new StandWorld(defaultLook), f = framingOf(viewNamed('iPhone 15 upright'), true), n = 120;
    const aim = fitEnd(f, n, 0.1);
    expect(aim.zoom).toBeGreaterThan(FAR_ZOOM);
    world.update({ state: roundAt(0.1, alternating(n)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(n, shownAt(n), false, aim) });
    const far = world.farPieces;
    expect(far.count).toBe(n - END_FULL);
    const m = new Matrix4(), at = new Vector3(), c = new Color();
    for (let i = 0; i < far.count; i++) {
      far.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      // Fruit i's piece: from its bottom, a fruit tall, at the tray's place (this tower stands straight).
      expect(at.y).toBeCloseTo(i * STEP_HEIGHT, 6);
      expect(at.x).toBeCloseTo(0.1, 6);
      far.getColorAt(i, c);
      expect(c.getHexString()).toBe(new Color(FRUIT_COLOURS[alternating(n)[i]]).getHexString());
    }
    // In play, and at the end view's own zoom for a short tower, every fruit is whole.
    world.update({ state: roundAt(0.1, alternating(n)), framing: f, reducedMotion: false, dt: 1 / 60 });
    expect(far.count).toBe(0);
    world.update({ state: roundAt(0.1, alternating(40)), framing: f, reducedMotion: false, dt: 1 / 60, end: endAt(40, shownAt(40)) });
    expect(far.count).toBe(0);
    world.dispose();
  });
});
