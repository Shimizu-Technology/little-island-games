/**
 * p2.09 (issue #193): Tavi the fruit bat in the flight, without a screen. He cheers every 10 trees, at
 * a level's last tree, and in Endless when the score passes the best on the family board for the name
 * on the card (never for a name with no score there). Through real flights at every phone and iPad
 * size he flies behind the Islander, his centre at least one glider length from theirs, never touching
 * them, and never covers the next opening, its golden fruit or a fruit still to collect on screen. He
 * changes nothing in the rules, and the forest with him, the effects and the heaviest Islander stays
 * inside the drawing limits.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { Box3, Vector3, type BufferGeometry, type Mesh, type Object3D } from 'three';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { cheerFor, flightEndlessBest } from '../src/arcade/games/fruit-bat-flight/play/cheers';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { CanopyRun } from '../src/arcade/games/fruit-bat-flight/play/canopyRun';
import { canopyLevels, RINGS } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { createRingsSlot, type FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import {
  buildFlightRider,
  createFlightEffectsSlot,
  FLIGHT_INK_THICKNESS,
  FlightWorld,
  goldenFruitGeometry,
  trailFruitGeometry,
  WORLD_H,
  type FlightFruitData,
  type FlightTreeData,
} from '../src/arcade/games/fruit-bat-flight/three';
import type { FlightCheerReason } from '../src/arcade/games/fruit-bat-flight/three/companion';
import { ISLANDER_OVAL_W } from '../src/arcade/games/fruit-bat-flight/three/view';
import { hitWobble } from '../src/arcade/games/fruit-bat-flight/three/effects';
import { poseFlightRider } from '../src/arcade/games/fruit-bat-flight/three/glider';
import {
  CHEER_SECONDS, createTaviSlot, GLIDER_LENGTH, RIDER_BOX, TAVI_REACH, TAVI_SIZE, taviCentre, taviClear, taviHome, taviKeepOut, taviPlace, taviSide,
  type TaviBox, type TaviPlace,
} from '../src/arcade/games/fruit-bat-flight/three/tavi';
import { wantsTap } from './helpers/flight';
import { restoreRideSwitch } from './helpers/ride-switch';

// The glider era's Tavi, flying alongside: the ride's switch is emptied for this file (tests/helpers/ride-switch.ts;
// it ships on since #464, and tests/flight-ride.test.ts holds the ride itself).
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal =>
  (await import('./helpers/ride-switch')).emptyRideSwitch(await importOriginal()));
afterAll(restoreRideSwitch);

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;
/** The sizes the other flight tests use, with the header's share of the height (tests/flight-play-scene.test.ts). */
const SIZES = [
  { label: 'phone portrait', w: 390, h: 844, clear: 0.24 },
  { label: 'small phone portrait', w: 375, h: 667, clear: 0.24 },
  { label: 'phone landscape', w: 844, h: 390, clear: 0.16 },
  { label: 'wide phone landscape', w: 932, h: 430, clear: 0.16 },
  { label: 'iPad portrait', w: 768, h: 1024, clear: 0.14 },
  { label: 'iPad landscape', w: 1024, h: 768, clear: 0.11 },
] as const;

/** A flight with the careful pilot: aims a little low in each opening and taps from each hover. */
function* flight(level: typeof W11 | 'endless', frames: number, best: number | null = null, seed = 3) {
  const run = new FlightRun(level, seed, false, best);
  const cheers: { reason: FlightCheerReason; passed: number; score: number }[] = [];
  run.configure({
    active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {},
    onCheer: (reason) => cheers.push({ reason, passed: run.view().passed, score: run.view().score }),
  });
  for (let i = 0; i < frames && !run.result(); i++) {
    const v = run.view();
    if (run.state.phase === 'start' || run.state.phase === 'hover' || (run.state.phase === 'fly' && wantsTap(v))) run.tap();
    run.step(FRAME);
    yield { run, cheers };
  }
}
function flyAll(level: typeof W11 | 'endless', seconds: number, best: number | null = null) {
  let last!: { run: FlightRun; cheers: { reason: FlightCheerReason; passed: number; score: number }[] };
  for (const step of flight(level, 60 * seconds, best)) last = step;
  return last;
}

describe('when Tavi cheers', () => {
  it('cheers every 10 trees, at the last tree first, and past the own best only in Endless with a best', () => {
    const at = (passed: number, score: number) => ({ passed, score });
    expect(cheerFor(at(9, 12), at(10, 13), 12, null)).toBe('ten-trees');
    expect(cheerFor(at(10, 13), at(10, 14), 12, null)).toBeNull();
    expect(cheerFor(at(11, 15), at(12, 16), 12, null)).toBe('last-tree');
    // Twenty trees at the last tree: one cheer, the last tree's.
    expect(cheerFor(at(19, 20), at(20, 21), 20, null)).toBe('last-tree');
    expect(cheerFor(at(3, 7), at(3, 8), null, 7)).toBe('own-best');
    expect(cheerFor(at(3, 8), at(3, 9), null, 7)).toBeNull();
    // A name with no score gets no such cheer, and a level never has one.
    expect(cheerFor(at(3, 0), at(3, 8), null, null)).toBeNull();
    expect(cheerFor(at(3, 7), at(3, 8), 12, 7)).toBeNull();
  });

  it('reads the best for the name on the card from the family board: this game only, and none for a name with none', () => {
    const scores = [
      { game: 'fruit-bat-flight' as const, name: 'Wren', score: 23 },
      { game: 'lagoon-run' as const, name: 'Juniper', score: 99 },
    ];
    expect(flightEndlessBest(scores, 'Wren')).toBe(23);
    expect(flightEndlessBest(scores, '  Wren ')).toBe(23);
    expect(flightEndlessBest(scores, 'Juniper')).toBeNull();
    expect(flightEndlessBest(scores, 'Tester')).toBeNull();
    expect(flightEndlessBest([], 'Tester')).toBeNull();
  });

  it('cheers in a real flight of W1-1 at ten trees and at the last tree, once each', () => {
    const { run, cheers } = flyAll(W11, 120);
    expect(run.result()?.outcome).toBe('cleared');
    expect(W11.target).toBe(12);
    expect(cheers.map(c => [c.reason, c.passed])).toEqual([['ten-trees', 10], ['last-tree', 12]]);
  });

  it('cheers in Endless when the score passes the best for the name, once, and never for a name with no score', () => {
    const best = 5;
    const withBest = flyAll('endless', 45, best).cheers;
    const own = withBest.filter(c => c.reason === 'own-best');
    expect(own).toHaveLength(1);
    expect(own[0].score).toBe(best + 1);
    const none = flyAll('endless', 45, flightEndlessBest([], 'Tester')).cheers;
    expect(none.some(c => c.reason === 'own-best')).toBe(false);
    expect(none.filter(c => c.reason === 'ten-trees').map(c => c.passed)).toEqual(
      withBest.filter(c => c.reason === 'ten-trees').map(c => c.passed),
    );
    expect(none.filter(c => c.reason === 'ten-trees').length).toBeGreaterThanOrEqual(2);
  });

  it('changes nothing in the rules: the same flight ends in the same state with and without him', () => {
    const plain = new FlightRun(W11, 3, false);
    plain.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    const cheered = flyAll(W11, 120).run;
    for (let i = 0; i < 60 * 120 && !plain.result(); i++) {
      const v = plain.view();
      if (plain.state.phase === 'start' || plain.state.phase === 'hover' || (plain.state.phase === 'fly' && wantsTap(v))) plain.tap();
      plain.step(FRAME);
    }
    expect(cheered.state).toEqual(plain.state);
    const endless = flyAll('endless', 20, 3).run.state,
      endlessPlain = flyAll('endless', 20, null).run.state;
    expect(endless).toEqual(endlessPlain);
    expect(Object.keys(endless)).not.toContain('best');
  });
});

/** Screen rectangle (normalised device coordinates) of a box in the world. */
type Rect = { x0: number; x1: number; y0: number; y1: number };
function screenRect(box: Box3, camera: FlightStage['world']['camera'], out: Rect): Rect {
  const p = new Vector3();
  out.x0 = out.y0 = Infinity;
  out.x1 = out.y1 = -Infinity;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    p.set(x, y, z).project(camera);
    out.x0 = Math.min(out.x0, p.x);
    out.x1 = Math.max(out.x1, p.x);
    out.y0 = Math.min(out.y0, p.y);
    out.y1 = Math.max(out.y1, p.y);
  }
  return out;
}
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const boxesMeet = (a: Box3, b: Box3) => a.min.x < b.max.x && a.max.x > b.min.x && a.min.y < b.max.y && a.max.y > b.min.y;

/** A drawn fruit's reach from its centre (world units): its own size, ink and bob. */
function fruitReach(g: BufferGeometry) {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const r = Math.max(-b.min.x, b.max.x, -b.min.y, b.max.y) + FLIGHT_INK_THICKNESS + 0.08;
  g.dispose();
  return r;
}

/** The woven leaf's length along the flight, from the rig itself (not a constant). */
function gliderLength(): number {
  const materials = createMaterials({ curved: false });
  const rig = buildFlightRider(defaultLook, materials);
  rig.root.updateMatrixWorld(true);
  const length = new Box3().setFromObject(rig.gliderMount).getSize(new Vector3()).x;
  rig.dispose();
  materials.dispose();
  return length;
}

describe('where Tavi flies', () => {
  it('flies behind the Islander, at least a glider length away, never touching them and never covering the next opening, its golden fruit or a trail, at every size', () => {
    const glider = gliderLength();
    expect(glider).toBeGreaterThan(1.8);
    expect(GLIDER_LENGTH).toBeCloseTo(glider, 1);
    const reach = { golden: fruitReach(goldenFruitGeometry()), trail: fruitReach(trailFruitGeometry()) };
    const tb = new Box3(), rb = new Box3(), kb = new Box3(), tr: Rect = { x0: 0, x1: 0, y0: 0, y1: 0 }, kr: Rect = { ...tr };
    const report: Record<string, string> = {};
    for (const size of SIZES) {
      for (const level of [W11, 'endless' as const]) {
        for (const reduced of [false, true]) {
          const stage = new FlightStage({ world: 'w1', look: defaultLook });
          stage.setClearTop(size.clear);
          let frames = 0, shown = 0, gone = 0, above = 0, nearest = Infinity, widest = 0, checked = 0;
          for (const { run } of flight(level, 60 * (level === 'endless' ? 75 : 40), level === 'endless' ? 4 : null)) {
            const v = run.view();
            stage.update(v, FRAME, size.w, size.h, reduced, undefined, run.moments, run.cheers);
            const world = stage.world, tavi = world.companion.root, rider = world.riderPlacementNow, camera = world.camera;
            tavi.updateMatrixWorld(true);
            world.rider.root.updateMatrixWorld(true);
            tb.setFromObject(tavi);
            rb.setFromObject(world.rider.root);
            const where = `${size.label} ${level === 'endless' ? 'Endless' : 'W1-1'}${reduced ? ' (Reduce Motion)' : ''} frame ${frames}`;
            frames++;
            // Never covers, as drawn on the screen.
            screenRect(tb, camera, tr);
            for (const f of v.fruit) {
              if (f.taken || f.fading || f.x < v.x - v.body.rx) continue;
              const r = reach[f.kind];
              kb.min.set(f.x * WORLD_H - r, f.y * WORLD_H - r, 0);
              kb.max.set(f.x * WORLD_H + r, f.y * WORLD_H + r, 0);
              expect(overlaps(tr, screenRect(kb, camera, kr)), `${where}: covers a ${f.kind} fruit`).toBe(false);
              checked++;
            }
            if (v.next) {
              const half = (v.next.width / 2) * WORLD_H;
              kb.min.set(v.next.x * WORLD_H - half, (v.next.mid - v.next.open / 2) * WORLD_H, 0);
              kb.max.set(v.next.x * WORLD_H + half, (v.next.mid + v.next.open / 2) * WORLD_H, 0);
              expect(overlaps(tr, screenRect(kb, camera, kr)), `${where}: covers the next opening`).toBe(false);
              checked++;
            }
            // Behind, a glider length away (centre to centre), and never touching.
            expect(tavi.position.x, `${where}: behind`).toBeLessThan(rider.worldX);
            const apart = Math.hypot(tavi.position.x - rider.worldX, tavi.position.y - rider.worldY);
            nearest = Math.min(nearest, apart);
            expect(apart, `${where}: a glider length away`).toBeGreaterThanOrEqual(glider);
            expect(boxesMeet(tb, rb), `${where}: touches the Islander`).toBe(false);
            // His own reach and the rider's box stay what the slot assumes.
            widest = Math.max(widest, tb.max.x - tavi.position.x, tavi.position.x - tb.min.x, tb.max.y - tavi.position.y, tavi.position.y - tb.min.y);
            expect(rb.min.x - rider.worldX).toBeGreaterThanOrEqual(-RIDER_BOX.back);
            expect(rb.max.x - rider.worldX).toBeLessThanOrEqual(RIDER_BOX.front);
            expect(rb.min.y - rider.worldY).toBeGreaterThanOrEqual(-RIDER_BOX.below);
            expect(rb.max.y - rider.worldY).toBeLessThanOrEqual(RIDER_BOX.above);
            // Always under the header and above the playfield's bottom; inside the left edge and above the Islander most of the time.
            const view = stage.world.currentView;
            expect(tr.y1, `${where}: pokes into the header`).toBeLessThanOrEqual(1 - 2 * view.playfieldTopScreenY + 1e-9);
            expect(tr.y0, `${where}: pokes below the playfield`).toBeGreaterThanOrEqual(1 - 2 * view.playfieldBottomScreenY - 1e-9);
            if (tr.x0 >= -1) shown++;
            if (tr.x1 < -1) gone++;
            if (tavi.position.y > rider.worldY) above++;
          }
          stage.dispose();
          expect(widest, `${size.label}: Tavi's reach`).toBeLessThanOrEqual(TAVI_REACH);
          expect(shown / frames, `${size.label}: on the screen`).toBeGreaterThanOrEqual(0.97);
          expect(above / frames, `${size.label}: above`).toBeGreaterThanOrEqual(0.75);
          expect(checked).toBeGreaterThan(frames);
          report[`${size.label} ${level === 'endless' ? 'Endless' : 'W1-1'}${reduced ? ' RM' : ''}`] =
            `nearest ${nearest.toFixed(2)}, on screen ${((100 * shown) / frames).toFixed(1)}%, wholly past the left edge ${((100 * gone) / frames).toFixed(1)}%, above ${((100 * above) / frames).toFixed(0)}%`;
        }
      }
    }
    console.log('glider length', glider.toFixed(2), 'reach', reach, report);
  });

  it("keeps clear of Number Canopy's answer rings, and of the Islander, through a real round at every size", () => {
    const glider = gliderLength();
    const tb = new Box3(), rb = new Box3(), kb = new Box3(), tr: Rect = { x0: 0, x1: 0, y0: 0, y1: 0 }, kr: Rect = { ...tr };
    let rings = 0;
    for (const size of SIZES) {
      // As CanopyBoard.tsx builds and feeds it: the same stage, with the rings slot.
      const stage = new FlightStage({ world: 'w1', look: defaultLook, rings: createRingsSlot });
      stage.setClearTop(size.clear);
      for (const level of [canopyLevels[0], canopyLevels[7]]) {
        const run = new CanopyRun(level, 7, false);
        run.configure({ active: true, helper: false, onHud: () => {}, onCue: () => {}, onEnd: () => {} });
        const record = { x: 0, numbers: [0, 0, 0] as [number, number, number], heights: [0, 0, 0] as [number, number, number], chosen: null as FlightRingsExtra['chosen'], result: null as FlightRingsExtra['result'] };
        // This test flies both levels on one stage, so the second begins where the first left him: half a second to come back.
        let wallAt = 0;
        for (let i = 0; i < 60 * 90 && run.view().phase !== 'cleared'; i++) {
          // A child who mostly picks the right ring, and now and then a wrong one (it pops).
          const now = run.view();
          if (now.chosen === null) {
            const right = RINGS.find(k => now.question.choices[k] === now.question.answer)!;
            run.ring(i % 7 === 0 ? RINGS[(right + 1) % 3] : right);
          }
          run.tick(FRAME);
          const v = run.view();
          Object.assign(record, { x: v.rings.x, numbers: v.rings.numbers, heights: v.rings.heights, chosen: v.chosen, result: v.result ? { index: v.result.index, right: v.result.right, clock: v.result.seconds } : null });
          stage.setRings(record);
          stage.update(run.stage(v), FRAME, size.w, size.h, false, undefined, []);
          const world = stage.world, tavi = world.companion.root, rider = world.riderPlacementNow, camera = world.camera;
          world.scene.updateMatrixWorld(true);
          tb.setFromObject(tavi);
          rb.setFromObject(world.rider.root);
          screenRect(tb, camera, tr);
          const where = `${size.label} ${level.id} frame ${i}`;
          // Never up into the header or the HUD, even where no clear place keeps him inside the left edge, nor below the playfield.
          const view = world.currentView;
          expect(tr.y1, `${where}: pokes into the header`).toBeLessThanOrEqual(1 - 2 * view.playfieldTopScreenY + 1e-9);
          expect(tr.y0, `${where}: pokes below the playfield`).toBeGreaterThanOrEqual(1 - 2 * view.playfieldBottomScreenY - 1e-9);
          for (const ring of world.rings.root.children) {
            if (!ring.visible) continue;
            kb.setFromObject(ring);
            // A ring the Islander has flown past is done with (its glow fades behind them), as fruit is.
            if (kb.isEmpty() || kb.max.x < rider.worldX - (ISLANDER_OVAL_W / 2) * WORLD_H) continue;
            expect(overlaps(tr, screenRect(kb, camera, kr)), `${where}: covers a ring`).toBe(false);
            rings++;
          }
          // Behind, except while the ring wall goes past an Islander with too little screen behind them (#195): then ahead of it,
          // and for the half second it takes to come back round over their head once they are through.
          const wall = record.x * WORLD_H - rider.worldX;
          if (wall < 2.5 && wall > -3.5) wallAt = i;
          if (tavi.position.x >= rider.worldX) expect(i - wallAt, `${where}: ahead with no ring wall passing`).toBeLessThanOrEqual(30);
          expect(Math.hypot(tavi.position.x - rider.worldX, tavi.position.y - rider.worldY), `${where}: a glider length away`).toBeGreaterThanOrEqual(glider);
          expect(boxesMeet(tb, rb), `${where}: touches the Islander`).toBe(false);
        }
        expect(run.view().phase, `${size.label} ${level.id}`).toBe('cleared');
      }
      stage.dispose();
    }
    expect(rings).toBeGreaterThan(1000);
  });

  it("always finds a clear place inside the playfield while the Islander flies through Number Canopy's rings, however little shows behind them", () => {
    const keepOut: TaviBox[] = [], place: TaviPlace = { deg: 0, r: 0 }, home: TaviPlace = { deg: 0, r: 0 }, at = { x: 0, y: 0 };
    let checked = 0;
    for (const behind of [1.4, 1.65, 4]) for (let riderY = 1; riderY <= 9; riderY += 0.25) for (let ahead = -0.18; ahead <= 0.5; ahead += 0.02) {
      const x = 2, side = taviSide(riderY, 'above', behind);
      const rings: FlightRingsExtra = { x: x + ahead, numbers: [1, 2, 3], heights: [0.2, 0.5, 0.8], chosen: null, result: null };
      taviHome(behind, side, home);
      taviKeepOut(null, [], x, x * WORLD_H, riderY, keepOut, rings);
      expect(taviPlace(x * WORLD_H, riderY, home, home, keepOut, x * WORLD_H - behind, place)).toBe(place);
      taviCentre(x * WORLD_H, riderY, place.deg, at, place.r);
      const where = `behind ${behind}, rider ${riderY}, rings ${ahead.toFixed(2)} ahead`;
      expect(taviClear(at.x, at.y, keepOut), `${where}: clear`).toBe(true);
      expect(at.y + TAVI_REACH, `${where}: under the header`).toBeLessThanOrEqual(WORLD_H);
      expect(at.y - TAVI_REACH, `${where}: above the bottom`).toBeGreaterThanOrEqual(0);
      checked++;
    }
    expect(checked).toBeGreaterThan(3000);
  });

  it('keeps every look a child can choose inside the box he stays clear of, at every nose angle and at the peak of a hit wobble', () => {
    // Past the steepest lift and dive, and a turn a little over the most a hit gives either way (three/effects.ts).
    const wobble = 0.22;
    let peak = 0;
    for (let age = 0; age < 2; age += 1 / 240) peak = Math.max(peak, Math.abs(hitWobble(age)));
    expect(peak).toBeGreaterThan(0.15);
    expect(peak).toBeLessThanOrEqual(wobble);
    const looks: IslanderLook[] = [
      defaultLook,
      heaviestLook(),
      ...outfits.map(outfit => ({ ...defaultLook, outfit })),
      ...hairStyles.map(hairStyle => ({ ...defaultLook, hairStyle })),
      ...hats.map(hat => ({ ...defaultLook, hat })),
      ...accessories.map(accessory => ({ ...defaultLook, accessory })),
    ];
    const materials = createMaterials({ curved: false }), box = new Box3();
    const most = { back: 0, front: 0, below: 0, above: 0 };
    for (const look of looks) {
      const rig = buildFlightRider(look, materials);
      for (const noseDeg of [-30, -15, 0, 10, 20]) for (const turn of [-wobble, 0, wobble]) for (const secondsSinceLift of [0.125, 1]) for (const clock of [0.3, 0.9]) {
        poseFlightRider(rig, { worldX: 0, worldY: 0, secondsSinceLift, hovering: false, noseDeg, clock, reducedMotion: false });
        rig.root.rotation.z += turn;
        rig.gliderMount.rotation.x += turn * 0.6;
        rig.root.updateMatrixWorld(true);
        box.setFromObject(rig.root);
        most.back = Math.max(most.back, -box.min.x);
        most.front = Math.max(most.front, box.max.x);
        most.below = Math.max(most.below, -box.min.y);
        most.above = Math.max(most.above, box.max.y);
        rig.gliderMount.rotation.x -= turn * 0.6;
      }
      rig.dispose();
    }
    materials.dispose();
    console.log('the rider box, measured', most);
    for (const side of ['back', 'front', 'below', 'above'] as const) expect(most[side], side).toBeLessThanOrEqual(RIDER_BOX[side]);
  });

  it('forgets the last flight\'s cheer when the clock goes back: no cheer carries over, and a new one at the same moment still plays', () => {
    const world = new FlightWorld('w1', defaultLook, { companion: createTaviSlot });
    const size = (clock: number, cheer: number | null) => {
      world.update({
        islander: { x: 1, y: 0.5, secondsSinceLift: 1, hovering: false, protected: false },
        trees: [], fruit: [], width: 844, height: 390, clock, reducedMotion: false,
        companion: { cheer: cheer === null ? null : { clock: cheer, reason: 'ten-trees' }, next: null },
      }, 1 / 60);
      return world.companion.root.scale.x;
    };
    const middle = CHEER_SECONDS / 2;
    expect(size(4, 4)).toBeCloseTo(TAVI_SIZE, 5);
    expect(size(4 + middle, 4)).toBeGreaterThan(TAVI_SIZE * 1.07);
    // A new flight on the same scene, with no cheer yet: none from the last flight plays when its moment comes round again.
    expect(size(0.1, null)).toBe(TAVI_SIZE);
    expect(size(4 + middle, null)).toBe(TAVI_SIZE);
    // And a cheer at the very clock the last flight's had is a new cheer.
    expect(size(0.1, null)).toBe(TAVI_SIZE);
    size(4, 4);
    expect(size(4 + middle, 4)).toBeGreaterThan(TAVI_SIZE * 1.07);
    world.dispose();
  });

  it('wears no hat: his model is his body and two wings, and nothing in it is named for a hat', () => {
    const materials = createMaterials({ curved: false });
    const slot = createTaviSlot(materials);
    const names: string[] = [];
    let meshes = 0;
    slot.root.traverse((o: Object3D) => {
      names.push(o.name);
      if ((o as Mesh).isMesh) meshes++;
    });
    expect(names.join(' ')).not.toMatch(/hat/i);
    expect(meshes).toBe(6);
    expect(TAVI_SIZE).toBeLessThan(1);
    slot.dispose();
    materials.dispose();
  });
});

/** The heaviest Islander a child can choose, one category at a time (as tests/flight-world-scene.test.ts). */
function heaviestLook(): IslanderLook {
  const count = (look: IslanderLook) => {
    const materials = createMaterials({ curved: false });
    const rig = buildFlightRider(look, materials);
    let t = 0;
    rig.root.traverse(o => {
      const m = o as Mesh;
      if (m.isMesh && m.visible) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
    });
    rig.dispose();
    materials.dispose();
    return t;
  };
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0], most = -1;
    for (const option of options) {
      const t = count({ ...look, [key]: option });
      if (t > most) [most, best] = [t, option];
    }
    look = { ...look, [key]: best };
  };
  pick('outfit', outfits);
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('accessory', accessories);
  return look;
}

/** Closest legal spacing, widest trunks, full five-fruit trails everywhere. */
function denseForest(): { trees: FlightTreeData[]; fruit: FlightFruitData[] } {
  const spacing = 0.2875;
  const trees: FlightTreeData[] = [];
  const fruit: FlightFruitData[] = [];
  for (let i = 0; i < 48; i++) {
    const x = -2 + i * spacing;
    const y = 0.25 + ((i * 3) % 6) * 0.1;
    trees.push({ x, width: 0.09, openingY: y, openingHeight: 0.28, id: i });
    fruit.push({ x, y, kind: 'golden' });
    for (let k = 1; k <= 5; k++) fruit.push({ x: x + (spacing * k) / 6, y: y + Math.sin(k) * 0.03, kind: 'trail' });
  }
  return { trees, fruit };
}

describe('the drawing limits with Tavi on screen', () => {
  it('stays at most 120 draw calls and 120,000 triangles with Tavi cheering, the busiest effects, the densest forest and the heaviest Islander, at every size', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
    const { trees, fruit } = denseForest();
    const peaks: Record<string, { drawCalls: number; triangles: number }> = {};
    for (const vp of [...SIZES, { label: '1366x768', w: 1366, h: 768 }]) {
      const world = new FlightWorld('w1', look, { atmosphere: { timeOfDay: 'night', weather: 'rain' }, companion: createTaviSlot, effects: createFlightEffectsSlot });
      const without = new FlightWorld('w1', look, { atmosphere: { timeOfDay: 'night', weather: 'rain' }, effects: createFlightEffectsSlot });
      let peak = { drawCalls: 0, triangles: 0 }, added = { drawCalls: 0, triangles: 0 };
      for (let s = 0; s <= 48; s++) {
        const clock = 4 + s / 60, x = 0.6 + s * 0.024, y = 0.5;
        const frame = {
          islander: { x, y, secondsSinceLift: 0.3, hovering: false, protected: true },
          trees, fruit,
          wind: { direction: 1 as const, state: 'blowing' as const, secondsRemaining: 2 },
          width: vp.w, height: vp.h, clock, reducedMotion: false,
          effects: { hit: { clock: 4, x, y, treeX: x + 0.05 }, collected: [], soft: { clock: clock - (clock % 0.1), kind: (['cloud', 'leaves', 'landing'] as const)[s % 3], x, y } },
          companion: { cheer: { clock: 4, reason: 'ten-trees' as const }, next: { x: x + 0.2, width: 0.09, openingY: 0.5, openingHeight: 0.28 } },
        };
        world.update(frame, 0.5);
        without.update(frame, 0.5);
        const st = world.measureFrameStats(), bare = without.measureFrameStats();
        if (st.triangles > peak.triangles) peak = st;
        if (st.triangles - bare.triangles > added.triangles) added = { drawCalls: st.drawCalls - bare.drawCalls, triangles: st.triangles - bare.triangles };
      }
      peaks[vp.label] = peak;
      expect(peak.drawCalls, `${vp.label} draw calls`).toBeLessThanOrEqual(120);
      expect(peak.triangles, `${vp.label} triangles`).toBeLessThanOrEqual(120_000);
      // Tavi himself: six draw calls, a few thousand triangles.
      expect(added.drawCalls, `${vp.label} Tavi's draw calls`).toBeLessThanOrEqual(6);
      expect(added.triangles, `${vp.label} Tavi's triangles`).toBeLessThanOrEqual(6000);
      world.dispose();
      without.dispose();
    }
    console.log('heaviest look with Tavi', look, peaks);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('frees everything Tavi made', () => {
    const materials = createMaterials({ curved: false });
    const slot = createTaviSlot(materials);
    const geometries = new Set<BufferGeometry>();
    slot.root.traverse(o => {
      if ((o as Mesh).isMesh) geometries.add((o as Mesh).geometry);
    });
    const freed = new Set<BufferGeometry>();
    for (const g of geometries) g.addEventListener('dispose', () => freed.add(g));
    slot.dispose();
    expect(freed.size).toBe(geometries.size);
    expect(slot.root.children).toHaveLength(0);
    materials.dispose();
  });
});
