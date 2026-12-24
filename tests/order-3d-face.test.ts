/**
 * order p1.09 (issue #505), design note order p1.01 section 6 and the build lead's conditions: the Islander's front face
 * on the 3D beach, measured through the real camera, for every wardrobe choice, every eyewear item and Helper's tray, at
 * both ends of the tray's range.
 *
 * - **Test 1, the scene seam.** The face's box stays within FACE_REACH (0.14 H) of the tray's centre, its inner edge at
 *   least FACE_CLEARANCE (0.075 H) away, and it clears every fruit whose height meets it: a round fruit of radius r at
 *   height dy from the face's nearest edge reaches sqrt(r² − dy²) + its lean toward the face. That reach, less half a
 *   fruit, is the face's lean value, held to FACE_LEAN_BUDGET (0.02 H) with only the 1e-12 float tolerance.
 *   It runs once for each of the four tray designs (order p1.12): a design never widens the drawn tray, so the face's
 *   figures are the same for each.
 * - **Test 2, the view seam.** On every view, at both tray ends, the face's rect on screen stays inside the play envelope
 *   and the screen, below the top inset and the header's band, and clear of the controls and the card.
 *
 * The face is the rig's front face mesh (kit3d/islander.ts: eyes, brows, nose, smile, cheeks, lashes, freckles), joined
 * for eyewear with only the frames' fronts (head space z <= -0.192 m), never the temples or the goggles' strap.
 */
import { describe, expect, it, vi } from 'vitest';
import { defaultLook, type IslanderLook } from '../src/islander/look';
import { bendStep, catchPiece, createBend, KEPT_PIECES } from '../src/arcade/games/tall-order/order/tower';
import { FRUIT_SIZE, STEP_HEIGHT } from '../src/arcade/games/tall-order/order/tuning';
import { controls, overlaps, type Box } from '../src/arcade/games/tall-order/play/framing';
import { Box3 } from 'three';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { TRAY_DESIGN_IDS } from '../src/arcade/games/tall-order/three/trayLook';
import { FACE_CLEARANCE, FACE_LEAN_BUDGET, FACE_REACH, RIG_SCALE } from '../src/arcade/games/tall-order/three/view';
import { EYEWEAR, everyLook, faceBox, widestFaces, framingOf, ORDER_VIEWS, roundAt, towerOf, viewNamed, type ScreenBox } from './helpers/order-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** The numbers, written out: the face's reach and clearance, the lean budget, the tray's range and Helper's tray. */
const THIRD_LEAN = 0.03, REACH = 0.14, CLEARANCE = 0.075, BUDGET = 0.02, RANGE = 0.12, HALF = FRUIT_SIZE / 2, MOST_RIG = 0.18, FLOAT = 1e-12;
/** The family's devices as each is held in play, with their pixels a point. */
const FAMILY = [{ label: 'iPhone 15 upright', px: 3 }, { label: 'iPad mini upright', px: 2 }, { label: 'iPad mini sideways', px: 2 }] as const;

/** Whether a face lean value is inside the budget: 0.02 H, with only float noise allowed, so 0.0204 H fails. */
const withinBudget = (v: number) => v <= BUDGET + FLOAT;

/**
 * The most each of the tower's lowest fruit lean from the tray (their bent places, the settle left out as #537 settled),
 * for towers of 1 to 12 dragged at 0.5 to 6 H/s each way, fed every tick and as 60 Hz and 120 Hz fingers, to and from
 * both ends of the tray's range. Returns the lean of fruit i and the tray end it was reached at.
 */
function measuredLeans(fruits = 6): { lean: number[]; end: number[] } {
  const lean = Array.from({ length: fruits }, () => 0), end = Array.from({ length: fruits }, () => 0);
  for (let n = 1; n <= 12; n++) for (const speed of [0.5, 1, 2, 3, 6, -1, -3, -6]) for (const every of [1, 2, 4]) {
    let b = createBend(0), x = 0;
    for (let i = 0; i < n; i++) b = catchPiece(b, 0, 0);
    for (let t = 0; t < 360; t++) {
      if (t % every === 0) x = Math.max(-RANGE, Math.min(RANGE, x + ((t < 180 ? speed : -speed) * every) / 240));
      b = bendStep(b, x);
      let at = 0;
      for (let i = 0; i < Math.min(fruits, b.lean.length); i++) {
        at += b.lean[i];
        if (Math.abs(at) > lean[i]) { lean[i] = Math.abs(at); end[i] = x; }
      }
    }
  }
  return { lean, end };
}

/** Fruit i's middle above the tray's line: every fruit nestles one step above the one below. */
const fruitMiddle = (i: number) => (i + 1) * STEP_HEIGHT - HALF;

/** The face's lean value against the fruit beside it: the most any fruit meeting its height reaches, less half a fruit. */
function faceValue(box: ScreenBox, lean: readonly number[]) {
  let value = -Infinity, fruit = -1;
  for (let i = 0; i < lean.length; i++) {
    const y = fruitMiddle(i), dy = y < box.minY ? box.minY - y : y > box.maxY ? y - box.maxY : 0;
    if (dy >= HALF) continue;
    const v = Math.sqrt(HALF * HALF - dy * dy) + lean[i] - HALF;
    if (v > value) { value = v; fruit = i; }
  }
  return { value, fruit };
}

describe('the Islander\'s front face on the 3D beach', () => {
  const leans = measuredLeans();

  it('keeps the limits written out, and the budget check refuses 0.0204 H', () => {
    expect([FACE_REACH, FACE_CLEARANCE, FACE_LEAN_BUDGET]).toEqual([REACH, CLEARANCE, BUDGET]);
    expect(RIG_SCALE).toBeLessThanOrEqual(MOST_RIG);
    expect(withinBudget(BUDGET)).toBe(true);
    // Planted fault: a face test that let 0.0204 H pass (a 1e-3 tolerance, say) would let a fruit touch the face.
    expect(withinBudget(0.0204)).toBe(false);
    expect(withinBudget(BUDGET + 1e-10)).toBe(false);
    // The tower keeps these lowest fruit as bending pieces, never in the merged column.
    expect(KEPT_PIECES).toBeGreaterThan(leans.lean.length);
  });

  it.each(TRAY_DESIGN_IDS)('test 1, tray %s: for every look and eyewear, at both tray ends and with Helper\'s tray, the face stays within reach and clears the fruit beside it', design => {
    const world = new StandWorld(defaultLook, design), bare = new StandWorld(defaultLook, design), plain = new StandWorld(defaultLook);
    // The design draws the very tray the first one draws: the same box at both widths.
    for (const helper of [false, true]) {
      for (const w of [world, plain]) w.update({ state: roundAt(0, towerOf(2), helper), framing: framingOf(viewNamed('iPhone 15 upright')), reducedMotion: true, dt: 0 });
      const drawn = (w: StandWorld) => w.tray.children.filter(c => c.visible).reduce((box, c) => box.expandByObject(c), new Box3());
      expect(drawn(world).equals(drawn(plain)), `${design}, helper ${helper}`).toBe(true);
    }
    plain.dispose();
    const worst = { value: -Infinity, fruit: -1, view: '', tray: 0, look: '' };
    const edge = { inner: Infinity, outer: -Infinity, top: -Infinity, bottom: Infinity, innerAt: '', outerAt: '' };
    const report: Record<string, { tray: number; helper: boolean; H: number[]; pt: number[] }[]> = {};
    // Every wardrobe and eyewear item's box, over the family's views, both tray ends and Helper's tray (in H).
    const items: Record<string, number[]> = {};
    // Fruit #3 (#541 review): the real face box against the third fruit at its full 0.03 H lean, the closest it comes.
    const third = { clearance: Infinity, pt: Infinity, reach: 0, dy: 0, box: [] as number[], at: '', meets: false, leastPt: Infinity, leastPtAt: '' };
    for (const look of everyLook()) {
      const glasses = (EYEWEAR as readonly string[]).includes(look.accessory);
      world.setLook(look);
      if (glasses) bare.setLook({ ...look, accessory: 'none' } as IslanderLook);
      for (const { label } of FAMILY) {
        const f = framingOf(viewNamed(label));
        // Helper's wider tray, on every family view.
        for (const tray of [-RANGE, RANGE]) for (const helper of [false, true]) {
          const state = roundAt(tray, towerOf(2), helper);
          world.update({ state, framing: f, reducedMotion: true, dt: 0 });
          if (glasses) bare.update({ state, framing: f, reducedMotion: true, dt: 0 });
          const b = faceBox(world, glasses ? bare : null, f, tray), tag = `${label}, tray ${tray}, ${JSON.stringify(look)}`;
          // The face is on the tray's fixed side, between the clearance and the reach.
          expect(b.minX, tag).toBeGreaterThanOrEqual(CLEARANCE);
          expect(b.maxX, tag).toBeLessThanOrEqual(REACH);
          // It sits beside the first fruit or two, under the third fruit's widest point (the #541 review's 0.06 H).
          expect(b.minY, tag).toBeGreaterThan(0);
          expect(b.maxY, tag).toBeLessThanOrEqual(0.06);
          const v = faceValue(b, leans.lean);
          expect(withinBudget(v.value), `${tag}: lean value ${v.value} from fruit ${v.fruit}`).toBe(true);
          // Its inner edge clears every fruit that meets its height, at that fruit's measured lean.
          expect(b.minX + FLOAT, tag).toBeGreaterThanOrEqual(HALF + v.value);
          if (v.value > worst.value) Object.assign(worst, { value: v.value, fruit: v.fruit, view: label, tray, look: JSON.stringify(look) });
          if (b.minX < edge.inner) Object.assign(edge, { inner: b.minX, innerAt: `${label}, tray ${tray}` });
          if (b.maxX > edge.outer) Object.assign(edge, { outer: b.maxX, outerAt: `${label}, tray ${tray}` });
          edge.top = Math.max(edge.top, b.maxY); edge.bottom = Math.min(edge.bottom, b.minY);
          {
            const y = fruitMiddle(2), dy = y < b.minY ? b.minY - y : y > b.maxY ? y - b.maxY : 0;
            const meets = dy < HALF, reach = meets ? Math.sqrt(HALF * HALF - dy * dy) + THIRD_LEAN : -Infinity;
            const clearance = b.minX - reach;
            expect(clearance, `${tag}: fruit #3 reaches ${reach} H`).toBeGreaterThan(0);
            if (clearance * f.H < third.leastPt) Object.assign(third, { leastPt: clearance * f.H, leastPtAt: `${label}, tray ${tray}` });
            if (clearance < third.clearance) Object.assign(third, { clearance, pt: clearance * f.H, reach, dy, meets, box: [b.minX, b.maxX, b.minY, b.maxY], at: `${label}, tray ${tray}, ${JSON.stringify(look)}` });
          }
          const item = (Object.keys(look) as (keyof IslanderLook)[]).filter(k => look[k] !== defaultLook[k]).map(k => `${k}=${String(look[k])}`).join(', ') || 'default';
          const u = items[item] ??= [Infinity, -Infinity, Infinity, -Infinity];
          items[item] = [Math.min(u[0], b.minX), Math.max(u[1], b.maxX), Math.min(u[2], b.minY), Math.max(u[3], b.maxY)];
          if (look === defaultLook || look.accessory === 'safety-goggles' && look.cheeks === 'rosy' && look.lashes === 'lashes' && look.brows === 'bold' && look.freckles === 'freckles') {
            const H = [b.minX, b.maxX, b.minY, b.maxY];
            (report[`${label}${look === defaultLook ? '' : ', widest face (goggles, rosy, lashes, bold, freckles)'}`] ??= []).push({ tray, helper, H, pt: H.map(h => h * f.H) });
          }
        }
      }
    }
    world.dispose(); bare.dispose();
    console.log(`tray ${design}: face lean value, worst (unrounded):`, worst, 'margin to 0.02 H:', BUDGET - worst.value);
    console.log(`tray ${design}: face edges (H): inner`, edge.inner, edge.innerAt, 'outer', edge.outer, edge.outerAt, 'lowest', edge.bottom, 'highest', edge.top);
    console.log('measured lean of the lowest fruit (H):', leans.lean, 'at tray', leans.end);
    console.log('face boxes [minX, maxX, minY, maxY] from the tray\'s centre and line:', JSON.stringify(report, null, 1));
    console.log('each item\'s face box [minX, maxX, minY, maxY] in H, over the family views, tray ends and Helper\'s tray:\n' + Object.entries(items).map(([k, v]) => `${k}: [${v.join(', ')}]`).join('\n'));
    console.log(`tray ${design}: fruit #3 at 0.03 H lean, closest case (unrounded):`, third);
    // Fruit #3 meets the face's height (its span starts at 0.04 H) and, at its whole 0.03 H lean, still leaves the face clear.
    expect(leans.lean[2]).toBeLessThanOrEqual(THIRD_LEAN + FLOAT);
    expect(third.meets).toBe(true);
    expect(third.clearance).toBeGreaterThan(0.005);
    // The margins, pinned: the worst value is the second fruit's whole 0.02 H lean (LINK_CAP twice), level with the
    // face's middle, so the lean budget is used exactly and its margin is 0. The face itself keeps clear of both edges.
    expect(worst.fruit).toBe(1);
    expect(BUDGET - worst.value).toBeGreaterThanOrEqual(0);
    expect(BUDGET - worst.value).toBeLessThan(1e-12);
    expect(edge.inner - CLEARANCE).toBeGreaterThan(0.0025);
    expect(REACH - edge.outer).toBeGreaterThan(0.004);
  });

  it('stepping: while the tray sweeps end to end, the body\'s bob and the swinging legs keep the face within reach, under 0.06 H, inside the budget and clear of fruit #3', () => {
    const world = new StandWorld(defaultLook), bare = new StandWorld(defaultLook);
    const most = { top: -Infinity, bob: 0, third: Infinity, value: -Infinity, at: '' };
    for (const look of widestFaces()) {
      const glasses = (EYEWEAR as readonly string[]).includes(look.accessory);
      world.setLook(look);
      if (glasses) bare.setLook({ ...look, accessory: 'none' } as IslanderLook);
      for (const { label } of FAMILY) for (const helper of [false, true]) {
        const f = framingOf(viewNamed(label));
        // Four sweeps at 1 H/s, fast enough that the legs swing fully (play/StandWorld: full stride from 0.6 H/s).
        let tray = -RANGE, dir = 1;
        for (let t = 0; t < 120; t++) {
          tray = Math.max(-RANGE, Math.min(RANGE, tray + dir / 60));
          if (Math.abs(tray) >= RANGE) dir = -Math.sign(tray);
          const state = roundAt(tray, towerOf(2), helper);
          world.update({ state, framing: f, reducedMotion: false, dt: 1 / 60 });
          if (glasses) bare.update({ state, framing: f, reducedMotion: false, dt: 1 / 60 });
          if (t % 2) continue;
          const b = faceBox(world, glasses ? bare : null, f, tray), tag = `${label}${helper ? ', Helper' : ''}, frame ${t}, ${JSON.stringify(look)}`;
          expect(b.minX, tag).toBeGreaterThanOrEqual(CLEARANCE);
          expect(b.maxX, tag).toBeLessThanOrEqual(REACH);
          expect(b.maxY, tag).toBeLessThanOrEqual(0.06);
          const v = faceValue(b, leans.lean);
          expect(withinBudget(v.value), `${tag}: lean value ${v.value}`).toBe(true);
          const y = fruitMiddle(2), dy = y > b.maxY ? y - b.maxY : 0, clear = b.minX - (Math.sqrt(HALF * HALF - dy * dy) + THIRD_LEAN);
          expect(clear, tag).toBeGreaterThan(0.005);
          most.bob = Math.max(most.bob, world.islander.body.position.y);
          if (b.maxY > most.top) Object.assign(most, { top: b.maxY, at: tag });
          most.third = Math.min(most.third, clear); most.value = Math.max(most.value, v.value);
        }
      }
    }
    world.dispose(); bare.dispose();
    console.log('stepping (unrounded): highest face', most.top, 'at', most.at, '; fruit #3 least clearance', most.third, '; worst lean value', most.value, '; most bob (rig m)', most.bob);
    // The bob really ran: the face rose above its standing height.
    expect(most.bob).toBeGreaterThan(0.01);
    expect(most.top).toBeGreaterThan(0.0575);
  });

  it('the face is at least 20 px across on the family\'s devices, as each is held in play', () => {
    const world = new StandWorld(defaultLook);
    for (const { label, px } of FAMILY) {
      const f = framingOf(viewNamed(label));
      world.update({ state: roundAt(0, towerOf(2)), framing: f, reducedMotion: true, dt: 0 });
      const b = faceBox(world, null, f, 0), wide = (b.maxX - b.minX) * f.H, tall = (b.maxY - b.minY) * f.H;
      console.log(`${label}: face ${wide.toFixed(1)} × ${tall.toFixed(1)} pt, ${(wide * px).toFixed(0)} × ${(tall * px).toFixed(0)} px`);
      expect(wide * px, label).toBeGreaterThanOrEqual(20);
      expect(tall * px, label).toBeGreaterThanOrEqual(20);
    }
    world.dispose();
  });

  it('test 2: on every view, at both tray ends, the face stays in the envelope and on screen, clear of the header, the controls and the card', () => {
    const world = new StandWorld(defaultLook), bare = new StandWorld(defaultLook);
    // The face's box depends only on its own options and the eyewear (test 1 covers every look); here, the widest faces.
    const looks = widestFaces();
    for (const look of looks) {
      const glasses = (EYEWEAR as readonly string[]).includes(look.accessory);
      world.setLook(look);
      if (glasses) bare.setLook({ ...look, accessory: 'none' } as IslanderLook);
      for (const v of ORDER_VIEWS) for (const freePlay of [false, true]) {
        const f = framingOf(v, freePlay);
        for (const tray of [-RANGE, RANGE]) {
          const state = roundAt(tray, towerOf(2));
          world.update({ state, framing: f, reducedMotion: true, dt: 0 });
          if (glasses) bare.update({ state, framing: f, reducedMotion: true, dt: 0 });
          const b = faceBox(world, glasses ? bare : null, f, tray), tag = `${v.label}${freePlay ? ' Free Play' : ''}, tray ${tray}`;
          const rect: Box = { x0: f.middle + (tray + b.minX) * f.H, x1: f.middle + (tray + b.maxX) * f.H, y0: f.line - b.maxY * f.H, y1: f.line - b.minY * f.H };
          expect(rect.x0, tag).toBeGreaterThanOrEqual(f.envelope.x0 - 1e-9);
          expect(rect.x1, tag).toBeLessThanOrEqual(f.envelope.x1 + 1e-9);
          expect(rect.x0, tag).toBeGreaterThanOrEqual(f.insets.left);
          expect(rect.x1, tag).toBeLessThanOrEqual(f.width - f.insets.right);
          expect(rect.y0, tag).toBeGreaterThanOrEqual(Math.max(f.insets.top, f.band.y1));
          expect(rect.y1, tag).toBeLessThanOrEqual(f.height - f.insets.bottom);
          for (const c of [...controls(f), f.card]) expect(overlaps(rect, c), tag).toBe(false);
        }
      }
    }
    world.dispose(); bare.dispose();
  });
});
