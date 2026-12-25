/**
 * order p1.10 (issue #506): the end view on the 3D beach, built, updated and freed without a screen, and measured
 * through the world's own PerspectiveCamera (spec-tall-order "The end", "Rio", "Performance", and the scene seam's line
 * in "Testing"). The issue's numbers are written out: a 600-fruit end view stays within 120 draw calls and 120,000
 * triangles, the dip draws the scene once, and every wardrobe choice keeps the tray and the face in view with a short
 * tower. Rio is drawn only in the end view, on a rock beside the stand, outside the play envelope, and the fruit go to
 * the picnic, not to Rio. The falling-fruit window is off throughout the end view.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Color, Matrix4, Mesh, SRGBColorSpace, Vector3, type InstancedMesh, type Material, type MeshBasicMaterial } from 'three';
import { weatherKinds } from '../src/home/atmosphere';
import { defaultLook, type IslanderLook } from '../src/islander/look';
import { MOST_FALLING, SAND_KEPT, type OrderFruit } from '../src/arcade/games/tall-order/order/engine';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { STEP_HEIGHT, TRAY_WIDTH, HELPER_TRAY_WIDTH } from '../src/arcade/games/tall-order/order/tuning';
import { controls, overlaps, type Box, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { endSceneAt, endSeconds, PICNIC_SECONDS } from '../src/arcade/games/tall-order/three/endView';
import { PICNIC_AT, RIO_AT, RIO_GREY, RIO_ROCK_TOP, STAND_AT } from '../src/arcade/games/tall-order/three/pieces';
import { RIO_HOP_HEIGHT, RIO_HOP_SECONDS, StandWorld, type OrderEndFrame } from '../src/arcade/games/tall-order/three/StandWorld';
import { ENVELOPE_WIDTH, MID_SKY } from '../src/arcade/games/tall-order/three/view';
import { EYEWEAR, everyLook, faceBox, framingOf, ORDER_VIEWS, roundAt, toScreen, towerOf, viewNamed, widestFaces } from './helpers/order-3d';
import { heaviestLook } from './helpers/order-heaviest';
import { play } from './helpers/order-driver';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The issue's numbers. */
const MOST_DRAWS = 120, MOST_TRIANGLES = 120_000, RANGE = 0.12;
/** The family's devices as each is held in play, with their pixels a point. */
const FAMILY = [{ label: 'iPhone 15 upright', px: 3 }, { label: 'iPad mini upright', px: 2 }, { label: 'iPad mini sideways', px: 2 }] as const;

/** A tower `n` fruit tall's end scene `t` seconds after the round ended. */
const endAt = (n: number, t: number, rm = false): OrderEndFrame => endSceneAt(n * STEP_HEIGHT, t, rm).scene;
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

  it('is never touched, dressed or fed: the fruit go to the picnic, away from Rio, and no fruit falls in the end view', () => {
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
      // No fruit in the air is drawn: exactly what the same frame draws with none in the air.
      const drawn = () => FRUIT_KINDS.reduce((sum, k) => sum + world.fruit[k].lit.count, 0), withFruit = drawn();
      world.update({ state: base, framing: f, reducedMotion: false, dt: 0, end: endAt(n, t) });
      expect(withFruit).toBe(drawn());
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
    for (const v of ORDER_VIEWS) for (const helper of [false, true]) for (const rm of [false, true]) {
      const f = framingOf(v, true);
      const base = roundAt(0.1, rm ? towerOf(600) : alternating(600), helper, { ribbons: Array.from({ length: 200 }, (_, i) => (i + 1) * 3) });
      const fruit = Array.from({ length: MOST_FALLING }, (_, i) => falling(i, FRUIT_KINDS[i % 6], -0.12 + i * 0.03, 29 + i * 0.1, base.tick));
      const sand = Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: FRUIT_KINDS[i % 6], x: -0.12 + i * 0.02 }));
      // Every 0.1 s, and each frame of the dip (the veil drawn), through the end view and the picnic's beat.
      const times = Array.from({ length: Math.floor((shownAt(600, rm) + PICNIC_SECONDS) * 10) + 1 }, (_, i) => i / 10);
      for (let t = rm ? 0.4 : 1.2; t <= (rm ? 1.0 : 1.8); t += 1 / 60) times.push(t);
      for (const t of times) {
        const end = endAt(600, t, rm);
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
    }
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
        const f = framingOf(v, true), base = roundAt(0.1, Array.from({ length: n }, (_, i) => kind(i)), helper, { ribbons });
        const fruit = Array.from({ length: MOST_FALLING }, (_, i) => falling(i, kind(i), -0.12 + i * 0.03, 29 + i * 0.1, base.tick));
        const sand = Array.from({ length: SAND_KEPT }, (_, i) => ({ kind: kind(i), x: -0.12 + i * 0.02 }));
        for (let t = 0; t <= shownAt(n, rm) + PICNIC_SECONDS; t += 0.1) {
          world.update({ state: { ...base, fruit, sand }, framing: f, reducedMotion: rm, dt: 1 / 60, end: endAt(n, t, rm), atmosphere });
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
