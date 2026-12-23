/**
 * Amendment 2 (#461): the child's Islander rides Tavi, on the scene seam, without a screen. Fruit Bat's
 * `RIDE_LOOK` switch is held on for this file (Sunset Forest, Endless and Number Canopy) (it ships on for Sunset Forest and Endless since #464; tests/flight-ride-off.test.ts empties it to pin the glider).
 *
 * Measured from the drawn geometry projected to the screen through the scene's own camera, filled into a
 * grid of quarter-pixel cells (tests/helpers/ride.ts), over whole bot flights: W1-1 from its first hover to
 * the end, an Endless run, and a flight that bumps three trees and lands. Every wardrobe choice and every
 * saddle rides; the rules, the hit oval and the proved data never change.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { Box3, BufferGeometry, Color, Vector3, type Mesh, type Object3D } from 'three';
import {
  accessories, bottoms, builds, defaultLook, hairStyles, hats, outfits, tops, type IslanderLook,
} from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import type { OutfitId } from '../src/arcade/progress';
import { flightLevel, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { canopyLevels, RINGS } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { CanopyRun } from '../src/arcade/games/fruit-bat-flight/play/canopyRun';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { RIDE_LOOK } from '../src/arcade/games/fruit-bat-flight/play/switch';
import { createRingsSlot, RING_OUTER_H, type FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import { FLIGHT_GLIDERS, flightGlider } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import { createFlightEffectsSlot, FlightWorld, goldenFruitGeometry, type FlightSceneFrame } from '../src/arcade/games/fruit-bat-flight/three';
import { hitWobble } from '../src/arcade/games/fruit-bat-flight/three/effects';
import {
  buildRide, DOWNBEAT_SECONDS, landingX, poseRide, RIDE_LANDED_REACH, RIDE_LANDING_ROOM, STROKE_SECONDS, strokeAt,
} from '../src/arcade/games/fruit-bat-flight/three/ride';
import { TAVI_COLOURS } from '../src/arcade/games/fruit-bat-flight/three/taviLook';
import { flightView, ISLANDER_OVAL_H, ISLANDER_OVAL_W, LANDSCAPE_FILL_MIN, RIDER_BOX, WORLD_H } from '../src/arcade/games/fruit-bat-flight/three/view';
import { againstCircle, allMeshes, discCover, fillMeshes, Grid, ownMeshes, toScreen } from './helpers/ride';
import { wantsTap } from './helpers/flight';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal => ({ ...(await importOriginal<object>()), RIDE_LOOK: new Set(['w1', 'endless', 'learn']) }));

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;
const PORTRAIT = { w: 390, h: 844, clear: 0.24 } as const;
const LANDSCAPE = { w: 844, h: 390, clear: 0.16 } as const;
/** A taller top inset: the playfield shrinks to its least landscape fill (LANDSCAPE_FILL_MIN), the smallest the face gets. */
const LANDSCAPE_LEAST = { w: 844, h: 390, clear: 0.18 } as const;
/** The heaviest look: the bulkiest build, outfit and accessory, with big hair and a hat. */
const HEAVIEST: IslanderLook = { ...defaultLook, build: 'boy', outfit: 'comet-gown', hairStyle: 'curls', hat: 'flower-crown', accessory: 'backpack' };
/** The oval: 0.06 H across, a circle of 0.3 world units. */
const OVAL_R = ISLANDER_OVAL_W * 0.5 * WORLD_H;
const SADDLES: readonly OutfitId[] = ['island', 'sunhat', 'explorer', 'starlight'];

/**
 * Every wardrobe choice a child can make, one at a time from the default Islander: outfits, tops, bottoms and
 * builds (they shape the body and hips), accessories (some sit on the body), hats and hair (on the head). A top
 * or bottom is worn only with the mixed outfit, so they ride in it. Then the bulkiest bodies together.
 */
const WARDROBE: readonly { category: string; looks: { label: string; look: IslanderLook }[] }[] = [
  { category: 'outfits', looks: outfits.map(outfit => ({ label: `outfit ${outfit}`, look: { ...defaultLook, outfit } })) },
  {
    category: 'tops, bottoms and builds',
    looks: [
      ...tops.map(top => ({ label: `top ${top}`, look: { ...defaultLook, outfit: 'mix' as const, top } })),
      ...bottoms.map(bottom => ({ label: `bottom ${bottom}`, look: { ...defaultLook, outfit: 'mix' as const, bottom } })),
      ...builds.map(build => ({ label: `build ${build}`, look: { ...defaultLook, build } })),
      { label: 'boy, comet gown and backpack', look: { ...defaultLook, build: 'boy', outfit: 'comet-gown', accessory: 'backpack' } },
      { label: 'boy, hoodie top, skirt and backpack', look: { ...defaultLook, build: 'boy', outfit: 'mix', top: 'hoodie-top', bottom: 'skirt', accessory: 'backpack' } },
    ],
  },
  { category: 'accessories', looks: accessories.map(accessory => ({ label: `accessory ${accessory}`, look: { ...defaultLook, accessory } })) },
  { category: 'hats', looks: hats.map(hat => ({ label: `hat ${hat}`, look: { ...defaultLook, hat } })) },
  { category: 'hair', looks: hairStyles.map(hairStyle => ({ label: `hair ${hairStyle}`, look: { ...defaultLook, hairStyle } })) },
];
/** Hats and hair sit on the head, a soft part: the solid bodies are the default's, so they are sampled less often. */
const HEAD_ONLY = new Set(['hats', 'hair']);
/** The sweeps fly many whole flights. */
const SWEEP_TIMEOUT = process.env.LITTLE_ISLAND_SLOW_HOST === '1' ? 1_800_000 : 600_000;

type Pilot = 'careful' | 'bumping';
type Flight = { level: FlightLevel | 'endless'; seed: number; pilot: Pilot; seconds: number; label: string };
/** W1-1 to the end; an Endless run; and a flight that never lifts between trees, so it bumps three and lands. */
const FLIGHTS: readonly Flight[] = [
  { level: W11, seed: 3, pilot: 'careful', seconds: 40, label: 'W1-1' },
  { level: 'endless', seed: 5, pilot: 'careful', seconds: 30, label: 'Endless' },
  { level: W11, seed: 3, pilot: 'bumping', seconds: 30, label: 'W1-1 landing' },
];

type Step = { run: FlightRun; i: number; phase: string };
/**
 * Flies `stage` through a bot flight. Both pilots hover half a second before each take-off (the first and
 * after each bump); the careful one then aims a little low in each opening, the bumping one never lifts.
 */
function* fly(stage: FlightStage, f: Flight, size: { w: number; h: number }): Generator<Step> {
  const run = new FlightRun(f.level, f.seed, false, null);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  let hoverFrames = 0;
  for (let i = 0; i < 60 * f.seconds; i++) {
    const phase = run.state.phase;
    if (phase === 'start' || phase === 'hover') {
      if (++hoverFrames > 30) {
        run.tap();
        hoverFrames = 0;
      }
    } else if (phase === 'fly' && f.pilot === 'careful' && wantsTap(run.view())) run.tap();
    run.step(FRAME);
    stage.update(run.view(), FRAME, size.w, size.h, false, undefined, run.moments, run.cheers);
    yield { run, i, phase: run.state.phase };
    if (run.result() && run.state.phase !== 'landing') {
      // Two more frames held on the end, as the board draws it.
      for (let k = 1; k <= 2; k++) {
        stage.update(run.view(), FRAME, size.w, size.h, false, undefined, [], []);
        yield { run, i: i + k, phase: run.state.phase };
      }
      return;
    }
  }
}

function newStage(look: IslanderLook, saddle: OutfitId, size: { clear: number }, world: 'w1' = 'w1') {
  // As Board.tsx builds it: the glider design (now the saddle) from the chosen outfit.
  const stage = new FlightStage({ world, look, gliderDesign: flightGlider(saddle) });
  stage.setClearTop(size.clear);
  return stage;
}

/** The oval's centre on the screen and its radius (px) this frame: the rules' centre, or in the landing, the ride's own. */
function ovalOnScreen(stage: FlightStage, size: { w: number; h: number }, phase: string) {
  const world = stage.world, p = world.riderPlacementNow, rig = world.ride!;
  // Out of hearts nothing can be hit: the ride drifts clear of the trunks, and its oval goes with it.
  const x = phase === 'landing' || phase === 'over' ? rig.root.position.x : p.x * WORLD_H;
  const c = toScreen(world.camera, size.w, size.h, x, p.y * WORLD_H, 0);
  const e = toScreen(world.camera, size.w, size.h, x + OVAL_R, p.y * WORLD_H, 0);
  return { cx: c[0], cy: c[1], r: e[0] - c[0], pxPerH: (e[0] - c[0]) / (ISLANDER_OVAL_H / 2) };
}

/** The head ellipsoid's drawn height (px): the face, chin to crown, without hair or hat (kit3d/islander.ts). */
function faceHeight(stage: FlightStage, size: { w: number; h: number }): number {
  const head = stage.world.ride!.islander.head, e = head.matrixWorld.elements;
  const ext = Math.hypot(e[1] * 0.2, e[5] * 0.204, e[9] * 0.196);
  const c = new Vector3(0, 0.16, 0).applyMatrix4(head.matrixWorld);
  const top = toScreen(stage.world.camera, size.w, size.h, c.x, c.y + ext, c.z);
  const bottom = toScreen(stage.world.camera, size.w, size.h, c.x, c.y - ext, c.z);
  return bottom[1] - top[1];
}

/** The face turned toward the child: the head's front (-z in head space) points at the camera. */
function faceTowardChild(stage: FlightStage): number {
  const head = stage.world.ride!.islander.head;
  return new Vector3(0, 0, -1).transformDirection(head.matrixWorld).z;
}

type Fit = { worst: number; worstAt: string; mean: number; past: number; pastAt: string; frames: number };
const fits: Record<string, Fit> = {};
const box = new Box3();

describe('the ride is on for this file', () => {
  it('reads the switch held on for Sunset Forest, Endless and Number Canopy', () => {
    expect([...RIDE_LOOK]).toEqual(['w1', 'endless', 'learn']);
    // The mode is the world for a level, 'endless' for Endless (it brings its scenery), 'learn' for Number Canopy (its rings).
    const rides = (options: ConstructorParameters<typeof FlightStage>[0]) => {
      const stage = new FlightStage(options), on = stage.world.ride !== null;
      stage.dispose();
      return on;
    };
    expect(rides({ world: 'w2', look: defaultLook })).toBe(false);
    expect(rides({ world: 'w1', look: defaultLook })).toBe(true);
    expect(rides({ world: 'w2', scenery: ['w2', 'w3'], look: defaultLook })).toBe(true);
    expect(rides({ world: 'w2', look: defaultLook, rings: createRingsSlot })).toBe(true);
  });
});

describe('the solid bodies fit the unchanged hit oval', () => {
  const grid = new Grid(90, 0.25);
  /** One flight: the oval rule, the rider box, and (portrait or landscape) the face, sampled every `every` frames. */
  function measure(look: IslanderLook, saddle: OutfitId, f: Flight, every: number, size: { w: number; h: number; clear: number }, key: string, face?: { least: number; seen: number[] }) {
    const stage = newStage(look, saddle, size);
    const rig = stage.world.ride!;
    const solids = ownMeshes(rig.solids);
    const fit = (fits[key] ??= { worst: 0, worstAt: '', mean: 0, past: 0, pastAt: '', frames: 0 });
    let sum = 0, n = 0, phases = new Set<string>();
    for (const { i, phase } of fly(stage, f, size)) {
      phases.add(phase);
      if (i % every) continue;
      const world = stage.world, p = world.riderPlacementNow;
      // The whole drawing stays inside the rider box around the drawn centre.
      box.setFromObject(rig.root);
      const where = `${key} ${f.label} frame ${i} (${phase})`;
      expect(p.worldX - box.min.x, `${where}: back`).toBeLessThanOrEqual(RIDER_BOX.back);
      expect(box.max.x - p.worldX, `${where}: front`).toBeLessThanOrEqual(RIDER_BOX.front);
      expect(p.worldY - box.min.y, `${where}: below`).toBeLessThanOrEqual(RIDER_BOX.below);
      expect(box.max.y - p.worldY, `${where}: above`).toBeLessThanOrEqual(RIDER_BOX.above);
      if (face) {
        const h = faceHeight(stage, size);
        face.least = Math.min(face.least, h);
        face.seen.push(faceTowardChild(stage));
      }
      if (!rig.root.visible) continue;
      const o = ovalOnScreen(stage, size, phase);
      grid.reset(o.cx, o.cy);
      fillMeshes(grid, solids, world.camera, size.w, size.h);
      const m = againstCircle(grid, o.cx, o.cy, o.r);
      const pastH = m.past / o.pxPerH;
      if (m.outside > fit.worst) [fit.worst, fit.worstAt] = [m.outside, where];
      if (pastH > fit.past) [fit.past, fit.pastAt] = [pastH, where];
      sum += m.outside;
      n++;
    }
    fit.mean = (fit.mean * fit.frames + sum) / (fit.frames + n);
    fit.frames += n;
    stage.dispose();
    return phases;
  }

  it('over W1-1, an Endless run and a landing, with every saddle: at most 10% outside, nothing solid 0.012 H past, the face 20 px and turned to the child', () => {
    const face = { least: Infinity, seen: [] as number[] };
    const seen = new Set<string>();
    for (const saddle of SADDLES) for (const f of FLIGHTS) for (const p of measure(defaultLook, saddle, f, 3, PORTRAIT, `saddle ${saddle}`, face)) seen.add(p);
    // The hover, the flight, the landing and the end all came by.
    for (const phase of ['hover', 'fly', 'landing', 'over', 'cleared']) expect(seen.has(phase), phase).toBe(true);
    for (const saddle of SADDLES) {
      const fit = fits[`saddle ${saddle}`];
      expect(fit.worst, fit.worstAt).toBeLessThanOrEqual(0.1);
      expect(fit.past, fit.pastAt).toBeLessThanOrEqual(0.012);
    }
    expect(face.least).toBeGreaterThanOrEqual(20);
    // Seen from the side with the face toward the child, in every frame.
    expect(Math.min(...face.seen)).toBeGreaterThan(0.3);
    report('face px at 390x844, least', face.least.toFixed(1), Object.fromEntries(SADDLES.map(s => [s, fits[`saddle ${s}`]])));
  }, SWEEP_TIMEOUT);

  it.each(WARDROBE)('for every wardrobe choice over the same three flights: $category', ({ category, looks }) => {
    for (const [n, { label, look }] of looks.entries()) {
      for (const f of FLIGHTS) measure(look, SADDLES[n % 4], f, HEAD_ONLY.has(category) ? 12 : 6, PORTRAIT, label);
      const fit = fits[label];
      expect(fit.worst, `${label}: ${fit.worstAt}`).toBeLessThanOrEqual(0.1);
      expect(fit.past, `${label}: ${fit.pastAt}`).toBeLessThanOrEqual(0.012);
    }
    const mine = Object.entries(fits).filter(([k]) => looks.some(l => l.label === k));
    const worst = mine.sort((a, b) => b[1].worst - a[1].worst)[0];
    const farthest = mine.sort((a, b) => b[1].past - a[1].past)[0];
    report(category, 'worst share outside', worst[0], worst[1].worst.toFixed(4), 'farthest past (H)', farthest[0], farthest[1].past.toFixed(4));
  }, SWEEP_TIMEOUT);

  it('keeps the face at least 12 px tall on a phone in landscape (844x390), down to the least playfield fill, inside the rider box', () => {
    expect(flightView(LANDSCAPE.w, LANDSCAPE.h, undefined, LANDSCAPE.clear).playfieldFillY).toBeGreaterThan(LANDSCAPE_FILL_MIN);
    expect(flightView(LANDSCAPE_LEAST.w, LANDSCAPE_LEAST.h, undefined, LANDSCAPE_LEAST.clear).playfieldFillY).toBe(LANDSCAPE_FILL_MIN);
    for (const size of [LANDSCAPE, LANDSCAPE_LEAST]) {
      const face = { least: Infinity, seen: [] as number[] };
      for (const f of FLIGHTS) measure(defaultLook, 'island', f, 3, size, `landscape clear ${size.clear}`, face);
      report(`face px at 844x390 clear ${size.clear}, least`, face.least.toFixed(2));
      expect(face.least).toBeGreaterThanOrEqual(12);
      expect(Math.min(...face.seen)).toBeGreaterThan(0.3);
    }
  }, SWEEP_TIMEOUT);
});

describe("the wings and the way ahead", () => {
  /** Longest run (s) in which the wings cover more than half of the disc `disc()` gives (null: none this frame). */
  function longestCover(stage: FlightStage, size: { w: number; h: number }, frames: Iterable<unknown>, disc: () => { x: number; y: number; r: number }[] | null) {
    const rig = stage.world.ride!, wings = allMeshes([rig.nearShoulder, rig.farShoulder]);
    const grid = new Grid(110, 0.5);
    const runs = new Map<number, number>();
    let longest = 0, most = 0, checked = 0;
    for (const frame of frames) {
      void frame;
      const discs = disc();
      if (!discs) {
        runs.clear();
        continue;
      }
      for (const [k, d] of discs.entries()) {
        const c = toScreen(stage.world.camera, size.w, size.h, d.x, d.y, 0);
        const e = toScreen(stage.world.camera, size.w, size.h, d.x + d.r, d.y, 0);
        grid.reset(c[0], c[1]);
        if (rig.root.visible) fillMeshes(grid, wings, stage.world.camera, size.w, size.h);
        const cover = discCover(grid, c[0], c[1], e[0] - c[0]);
        most = Math.max(most, cover);
        checked++;
        const run = cover > 0.5 ? (runs.get(k) ?? 0) + FRAME : 0;
        runs.set(k, run);
        longest = Math.max(longest, run);
      }
    }
    return { longest, most, checked };
  }

  it('never cover more than half of the next golden fruit for longer than 0.2 s, in portrait and landscape', () => {
    const golden = goldenFruitGeometry();
    golden.computeBoundingSphere();
    const r = golden.boundingSphere!.radius;
    golden.dispose();
    for (const size of [PORTRAIT, LANDSCAPE]) for (const f of FLIGHTS) {
      const stage = newStage(defaultLook, 'island', size);
      const frames = fly(stage, f, size);
      let run: FlightRun | null = null;
      const it = (function* () {
        for (const s of frames) {
          run = s.run;
          yield s;
        }
      })();
      const result = longestCover(stage, size, it, () => {
        const v = run!.view();
        if (!v.next) return null;
        const fruit = v.fruit.find(q => q.kind === 'golden' && !q.taken && !q.fading && q.x === v.next!.x);
        return fruit ? [{ x: fruit.x * WORLD_H, y: fruit.y * WORLD_H, r }] : null;
      });
      expect(result.checked).toBeGreaterThan(100);
      expect(result.longest, `${f.label} ${size.w}x${size.h}`).toBeLessThanOrEqual(0.2);
      report('golden fruit', f.label, `${size.w}x${size.h}`, 'most covered', result.most.toFixed(3), 'longest over half (s)', result.longest.toFixed(3));
      stage.dispose();
    }
  }, SWEEP_TIMEOUT);

  it("never cover more than half of one of Number Canopy's rings for longer than 0.2 s, in portrait and landscape", () => {
    for (const size of [PORTRAIT, LANDSCAPE]) {
      const stage = new FlightStage({ world: 'w1', look: defaultLook, rings: createRingsSlot, gliderDesign: flightGlider('island') });
      stage.setClearTop(size.clear);
      const run = new CanopyRun(canopyLevels[0], 7, false);
      run.configure({ active: true, helper: false, onHud: () => {}, onCue: () => {}, onEnd: () => {} });
      const record = { x: 0, numbers: [0, 0, 0] as [number, number, number], heights: [0, 0, 0] as [number, number, number], chosen: null as FlightRingsExtra['chosen'], result: null as FlightRingsExtra['result'] };
      const frames = (function* () {
        for (let i = 0; i < 60 * 60 && run.view().phase !== 'cleared'; i++) {
          const now = run.view();
          if (now.chosen === null) run.ring(RINGS.find(k => now.question.choices[k] === now.question.answer)!);
          run.tick(FRAME);
          const v = run.view();
          Object.assign(record, { x: v.rings.x, numbers: v.rings.numbers, heights: v.rings.heights, chosen: v.chosen, result: v.result ? { index: v.result.index, right: v.result.right, clock: v.result.seconds } : null });
          stage.setRings(record);
          stage.update(run.stage(v), FRAME, size.w, size.h, false, undefined, []);
          yield i;
        }
      })();
      const result = longestCover(stage, size, frames, () => record.heights.map(h => ({ x: record.x * WORLD_H, y: h * WORLD_H, r: RING_OUTER_H * WORLD_H })));
      expect(result.checked).toBeGreaterThan(100);
      expect(result.longest, `${size.w}x${size.h}`).toBeLessThanOrEqual(0.2);
      report('rings', `${size.w}x${size.h}`, 'most covered', result.most.toFixed(3), 'longest over half (s)', result.longest.toFixed(3));
      stage.dispose();
    }
  });
});

describe('the landing', () => {
  it('flutters down out of hearts and settles on the leaves clear of every trunk, on every seed tried', () => {
    const reach = { back: 0, front: 0, below: 0 };
    for (const seed of [0, 3, 7, 11, 19]) for (const level of [W11, 'endless' as const]) {
      const stage = newStage(defaultLook, 'island', PORTRAIT);
      const rig = stage.world.ride!;
      let landed = false, fluttered = false, last: Step | null = null;
      for (const s of fly(stage, { level, seed, pilot: 'bumping', seconds: 40, label: 'landing' }, PORTRAIT)) {
        last = s;
        if (s.phase === 'landing') fluttered = true;
        if (s.phase === 'over') landed = true;
      }
      expect(fluttered && landed, `seed ${seed}`).toBe(true);
      // Settled: the whole drawing clear of every trunk, at the leaves.
      const v = last!.run.view();
      box.setFromObject(rig.root);
      for (const t of v.trees) {
        const half = t.width * 0.5 * WORLD_H, x = t.x * WORLD_H;
        expect(box.max.x <= x - half || box.min.x >= x + half, `seed ${seed} ${level === 'endless' ? 'Endless' : 'W1-1'}: touches the trunk at ${x.toFixed(2)} (${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)})`).toBe(true);
      }
      expect(box.min.y).toBeLessThan(0.5);
      // The ride reaches no further than the landing allows for.
      const at = rig.root.position.x;
      expect(at - box.min.x).toBeLessThanOrEqual(RIDE_LANDED_REACH.back);
      expect(box.max.x - at).toBeLessThanOrEqual(RIDE_LANDED_REACH.front);
      reach.back = Math.max(reach.back, at - box.min.x);
      reach.front = Math.max(reach.front, box.max.x - at);
      reach.below = Math.max(reach.below, rig.root.position.y - box.min.y);
      stage.dispose();
    }
    report('landed reach (u)', reach);
  }, SWEEP_TIMEOUT);

  it('picks the nearest place behind that clears every trunk', () => {
    const t = (x: number, width = 0.08) => ({ x, width, openingY: 0.5, openingHeight: 0.3 });
    expect(landingX(10, [t(3)])).toBe(10);
    const inside = landingX(30, [t(3)]);
    expect(inside).toBeCloseTo(30 - 0.4 - RIDE_LANDING_ROOM - RIDE_LANDED_REACH.front, 6);
    // Too little room between this trunk and the one before it: the nearest place clear of both.
    const trunks = [t(2.85), t(3)];
    const tight = landingX(30, trunks);
    for (const k of trunks) expect(tight + RIDE_LANDED_REACH.front <= k.x * 10 - 0.4 || tight - RIDE_LANDED_REACH.back >= k.x * 10 + 0.4).toBe(true);
  });
});

describe('the cheer', () => {
  it('is an ear and head move: it never moves the rider, the oval or the aim', () => {
    const a = new FlightWorld('w1', defaultLook, { ride: true, effects: createFlightEffectsSlot });
    const b = new FlightWorld('w1', defaultLook, { ride: true, effects: createFlightEffectsSlot });
    const frame = (clock: number, cheer: boolean): FlightSceneFrame => ({
      islander: { x: 1 + clock * 0.2, y: 0.5 + Math.sin(clock) * 0.1, secondsSinceLift: clock % 0.8, hovering: false, protected: false },
      trees: [], fruit: [], width: 390, height: 844, clock, reducedMotion: false,
      companion: { cheer: cheer ? { clock: 2, reason: 'ten-trees' } : null, next: null },
    });
    const moved = { head: 0, ears: 0 };
    const others = (w: FlightWorld) => {
      const out: number[] = [];
      w.ride!.root.traverse(o => {
        if (isUnder(o, w.ride!.taviHead)) return;
        out.push(...o.matrixWorld.elements);
      });
      return out;
    };
    for (let s = 0; s < 120; s++) {
      const clock = 2 + s / 60;
      a.update(frame(clock, true), FRAME);
      b.update(frame(clock, false), FRAME);
      expect(a.riderPlacementNow).toEqual(b.riderPlacementNow);
      expect(others(a)).toEqual(others(b));
      moved.head = Math.max(moved.head, Math.abs(a.ride!.taviHead.rotation.z - b.ride!.taviHead.rotation.z));
      moved.ears = Math.max(moved.ears, Math.abs(a.ride!.taviEars.rotation.z - b.ride!.taviEars.rotation.z));
    }
    expect(moved.head).toBeGreaterThan(0.1);
    expect(moved.head).toBeLessThan(0.3);
    expect(moved.ears).toBeGreaterThan(0.1);
    a.dispose();
    b.dispose();
  });
});

function isUnder(o: Object3D, parent: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (p === parent) return true;
  return false;
}

describe('the saddles', () => {
  const hexes = (g: BufferGeometry) => {
    const col = g.getAttribute('color'), seen = new Set<string>(), c = new Color();
    for (let i = 0; i < col.count; i++) seen.add(`#${c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHexString()}`.toUpperCase());
    return seen;
  };

  it('are the four gliders recast in their colours, one per outfit in order, read from the outfit with no new save field', () => {
    expect(Object.keys(FLIGHT_GLIDERS)).toEqual(['island', 'sunhat', 'explorer', 'starlight']);
    expect(SADDLES.map(o => flightGlider(o).saddle)).toEqual(['Pandanus Weave', 'Sunrise Weave', 'Reef Weave', 'Night Sky Weave']);
    for (const outfit of SADDLES) {
      const stage = newStage(defaultLook, outfit, PORTRAIT);
      const rig = stage.world.ride!;
      expect(rig.gliderDesign).toBe(FLIGHT_GLIDERS[outfit]);
      const d = FLIGHT_GLIDERS[outfit];
      const colours = hexes((rig.saddle.children[0] as Mesh).geometry);
      for (const c of [d.weaveLight, d.weaveDeep, d.bandA, d.bandB, d.edge]) expect(colours.has(c.toUpperCase()), `${outfit} ${c}`).toBe(true);
      // Its ribbon is in the band colours.
      const ribbon = hexes(ownMeshes([rig.ribbon[0]])[0].geometry);
      for (const c of [d.bandA, d.bandB]) expect(ribbon.has(c.toUpperCase())).toBe(true);
      stage.dispose();
    }
  });

  it("each has a ribbon and blanket edge that reads in flight on a 390x844 phone; Tavi's own colours never change", () => {
    for (const outfit of SADDLES) {
      const stage = newStage(defaultLook, outfit, PORTRAIT);
      const rig = stage.world.ride!;
      const grid = new Grid(110, 0.5);
      let least = Infinity;
      for (const { i } of fly(stage, FLIGHTS[0], PORTRAIT)) {
        if (i % 10 || !rig.root.visible) continue;
        const p = stage.world.riderPlacementNow;
        const c = toScreen(stage.world.camera, PORTRAIT.w, PORTRAIT.h, p.worldX, p.worldY, 0);
        grid.reset(c[0], c[1]);
        fillMeshes(grid, allMeshes(rig.ribbon).filter(m => m.material === stage.world.materials.lit), stage.world.camera, PORTRAIT.w, PORTRAIT.h);
        least = Math.min(least, grid.cells.reduce((s, v) => s + v, 0) * grid.cell * grid.cell);
      }
      // The ribbon alone covers at least 30 square px in every frame (the saddle and its blanket edge add more).
      expect(least, outfit).toBeGreaterThanOrEqual(30);
      const body = hexes((rig.taviBody.children[0] as Mesh).geometry);
      expect(body.has(TAVI_COLOURS.body.toUpperCase()) && body.has(TAVI_COLOURS.mantle.toUpperCase())).toBe(true);
      stage.dispose();
    }
  });

  it('swaps on the ride without touching Tavi or the Islander, and frees the old saddle', () => {
    const materials = createMaterials({ curved: false });
    const rig = buildRide(defaultLook, materials, flightGlider('island'));
    const old = [...new Set(allMeshes([rig.saddle, rig.ribbon[0]]).map(m => m.geometry))];
    const freed = new Set<BufferGeometry>();
    for (const g of old) g.addEventListener('dispose', () => freed.add(g));
    const body = (rig.taviBody.children[0] as Mesh).geometry, head = (rig.islander.head.children[0] as Mesh).geometry;
    rig.setGliderDesign(flightGlider('starlight'));
    expect(freed.size).toBe(old.length);
    expect((rig.taviBody.children[0] as Mesh).geometry).toBe(body);
    expect((rig.islander.head.children[0] as Mesh).geometry).toBe(head);
    expect(rig.gliderDesign.saddle).toBe('Night Sky Weave');
    rig.dispose();
    materials.dispose();
  });
});

describe('the ride in motion', () => {
  it('beats down once, hard, on each tap (0.2 to 0.3 s), then spreads its wings in the glide', () => {
    expect(STROKE_SECONDS).toBeGreaterThanOrEqual(0.2);
    expect(STROKE_SECONDS).toBeLessThanOrEqual(0.3);
    let prev = strokeAt(0, 0.2).wing;
    for (let t = FRAME; t <= DOWNBEAT_SECONDS; t += FRAME / 4) {
      const w = strokeAt(t, 0.2).wing;
      expect(w).toBeLessThanOrEqual(prev + 1e-9);
      prev = w;
    }
    expect(strokeAt(DOWNBEAT_SECONDS, 0.2).wing).toBeLessThan(-0.5);
    expect(strokeAt(STROKE_SECONDS, 0.2).wing).toBeGreaterThan(0.5);
    expect(strokeAt(0.8, 0.2).wing).toBeGreaterThan(0);
    expect(strokeAt(0.8, 0.2).fold).toBe(0);
  });

  it('pitches with the nose, leans into a lift, ripples its wing tips and trails its ribbon in the glide, and wobbles on a hit', () => {
    const materials = createMaterials({ curved: false });
    const rig = buildRide(defaultLook, materials, flightGlider('island'));
    // Each pose a whole second on (the lean settles), so each reads its own moment.
    const pose = (since: number, nose: number, clock: number, hit: number | null = null) => {
      poseRide(rig, { worldX: 0, worldY: 5, secondsSinceLift: since, hovering: false, noseDeg: nose, hoverBlend: 0, clock, reducedMotion: false },
        { trees: [], islander: { x: 0, y: 0.5, secondsSinceLift: since, hovering: false }, effects: hit === null ? undefined : { hit: { clock: hit, x: 0, y: 0.5, treeX: 0.1 }, collected: [], soft: null } }, 1);
    };
    pose(0.05, 20, 1);
    expect(rig.bodyPivot.rotation.z).toBeGreaterThan(0.2);
    const liftLean = -rig.islander.spine.rotation.x;
    pose(1.2, -30, 2);
    expect(rig.bodyPivot.rotation.z).toBeLessThan(-0.3);
    const glideLean = -rig.islander.spine.rotation.x;
    pose(1.0, -20, 1.5);
    expect(liftLean).toBeGreaterThan(0.6);
    expect(glideLean).toBeLessThan(liftLean);
    // The tips ripple in the glide; the ribbon waves.
    const tips: number[] = [], ribbon: number[] = [];
    for (let k = 0; k < 20; k++) {
      pose(1.2, -30, 3 + k / 60);
      tips.push(rig.nearWrist.rotation.x);
      ribbon.push(rig.ribbon[2].rotation.z);
    }
    expect(Math.max(...tips) - Math.min(...tips)).toBeGreaterThan(0.05);
    expect(Math.max(...ribbon) - Math.min(...ribbon)).toBeGreaterThan(0.05);
    // A hit: a startled flap on the ride (the effects slot adds its rock, hitWobble, to root and mount).
    pose(0.6, 0, 5);
    const calm = rig.farShoulder.rotation.x;
    pose(0.6, 0, 5.05, 5);
    expect(Math.abs(rig.farShoulder.rotation.x - calm)).toBeGreaterThan(0.1);
    expect(Math.abs(hitWobble(0.05))).toBeGreaterThan(0.01);
    rig.dispose();
    materials.dispose();
  });

  it('holds still on a pause frame (step 0): mid-lean after a tap, and settling on the leaves', () => {
    const materials = createMaterials({ curved: false });
    const rig = buildRide(defaultLook, materials, flightGlider('island'));
    const at = (since: number, clock: number, y: number, landing: boolean, step: number) =>
      poseRide(rig, { worldX: 3, worldY: y, secondsSinceLift: since, hovering: false, noseDeg: landing ? 0 : -10, hoverBlend: 0, clock, reducedMotion: false },
        { trees: [], islander: { x: 0.3, y: y / WORLD_H, secondsSinceLift: since, hovering: false, landing } }, step);
    const snapshot = () => {
      rig.root.updateMatrixWorld(true);
      const m: number[] = [];
      rig.root.traverse(o => m.push(...o.matrixWorld.elements));
      return { m, state: { ...rig.state } };
    };
    const paused = (since: number, clock: number, y: number, landing: boolean) => {
      const before = snapshot();
      for (let k = 0; k < 10; k++) at(since, clock, y, landing, 0);
      expect(snapshot()).toEqual(before);
    };
    // A glide, then a tap: two frames in, the lean is still easing toward the lift.
    for (let k = 0; k < 60; k++) at(1 + k * FRAME, 1 + k * FRAME, 5, false, FRAME);
    at(0, 2, 5, false, FRAME);
    at(FRAME, 2 + FRAME, 5, false, FRAME);
    const lean = rig.state.lean;
    at(2 * FRAME, 2 + 2 * FRAME, 5, false, FRAME);
    expect(rig.state.lean).not.toBeCloseTo(lean, 3);
    paused(2 * FRAME, 2 + 2 * FRAME, 5, false);
    // Out of hearts: the flutter down, then the leaves; a pause a fifth of a second into the settle holds it.
    let clock = 3;
    for (let y = 3; y > 0.3; y -= 0.05, clock += FRAME) at(1, clock, y, true, FRAME);
    for (const end = clock + 0.2; clock < end; clock += FRAME) at(1, clock, 0.3, true, FRAME);
    paused(1, clock - FRAME, 0.3, true);
    rig.dispose();
    materials.dispose();
  });

  it('keeps every part outlined in ink, so the rider reads by light and outline', () => {
    const materials = createMaterials({ curved: false });
    const rig = buildRide(defaultLook, materials, flightGlider('starlight'));
    rig.root.traverse(o => {
      const m = o as Mesh;
      if (!m.isMesh || m.material !== materials.lit || o.parent === rig.islander.head) return;
      expect(m.parent!.children.some(s => (s as Mesh).isMesh && (s as Mesh).material === materials.ink), o.parent!.name).toBe(true);
    });
    rig.dispose();
    materials.dispose();
  });
});

describe('where the soft parts reach, for the leaf flick (#462)', () => {
  it('is up to 8 discs in world units, each covering its part as drawn this frame, hit wobble and cheers included', () => {
    const stage = newStage(defaultLook, 'island', PORTRAIT);
    const discs = stage.world.riderSoftParts!;
    expect(discs).not.toBeNull();
    const rig = stage.world.ride!;
    const parts = new Set(rig.softs.map(s => s.part));
    // Every vertex of a part's own meshes (ink included), not those of a soft part under it (the arm's hand).
    const own = (part: Object3D): Mesh[] => {
      const out: Mesh[] = [];
      const walk = (o: Object3D) => {
        if (o !== part && parts.has(o)) return;
        if ((o as Mesh).isMesh) out.push(o as Mesh);
        o.children.forEach(walk);
      };
      walk(part);
      return out;
    };
    const v = new Vector3();
    let frames = 0, worst = 0, widest = 0;
    for (const { i } of fly(stage, FLIGHTS[2], PORTRAIT)) {
      if (i % 7) continue;
      frames++;
      expect(stage.world.riderSoftParts).toBe(discs);
      expect(discs.length).toBeGreaterThanOrEqual(6);
      expect(discs.length).toBeLessThanOrEqual(8);
      rig.softs.forEach((s, k) => {
        const d = discs[k];
        widest = Math.max(widest, d.r);
        for (const m of own(s.part)) {
          const pos = m.geometry.getAttribute('position');
          for (let n = 0; n < pos.count; n++) {
            v.fromBufferAttribute(pos, n).applyMatrix4(m.matrixWorld);
            const past = Math.hypot(v.x - d.x, v.y - d.y) - d.r;
            worst = Math.max(worst, past);
          }
        }
      });
      // Both heads come first; the first disc is Tavi's, ahead of the oval's centre.
      expect(discs[0].x).toBeGreaterThan(stage.world.riderPlacementNow.worldX);
    }
    report(`soft discs: ${frames} frames, farthest vertex past its disc ${worst.toFixed(5)} u, largest r ${widest.toFixed(3)} u`);
    expect(frames).toBeGreaterThan(50);
    expect(worst).toBeLessThanOrEqual(1e-6);
    // Discs, not one box: each stays a part's size.
    expect(widest).toBeLessThan(0.7);
    stage.dispose();
  });
});

describe('building and freeing the ride', () => {
  it('frees every geometry it built, its Islander and the world around it, leaving nothing behind', () => {
    const world = new FlightWorld('w1', defaultLook, { ride: true, effects: createFlightEffectsSlot, gliderDesign: flightGlider('explorer') });
    for (let s = 0; s < 30; s++)
      world.update({ islander: { x: 1 + s * 0.004, y: 0.5, secondsSinceLift: s / 60, hovering: false }, trees: [], fruit: [], width: 390, height: 844, clock: s / 60, reducedMotion: false }, FRAME);
    world.setGliderDesign(flightGlider('sunhat'));
    const geos = new Set<BufferGeometry>();
    world.scene.traverse(o => {
      if ((o as Mesh).isMesh) geos.add((o as Mesh).geometry);
    });
    const left = new Set(geos);
    for (const g of geos) g.addEventListener('dispose', () => left.delete(g));
    const rideGeos = allMeshes([world.ride!.root]).length;
    expect(rideGeos).toBeGreaterThan(30);
    world.dispose();
    expect(left.size).toBe(0);
  });

  it("draws within the limits: a few calls more than today's glider with Tavi alongside, and with the heaviest look in a full forest, under 120 calls and 120,000 triangles at 390x844 and 1366x768", () => {
    const on = RIDE_LOOK as Set<string>;
    /** Most draw calls and triangles over the first 12 s of W1-1, every 10th frame, at one size. */
    const most = (ride: boolean, look: IslanderLook, size: { w: number; h: number; clear: number }) => {
      // Off, the stage builds today's glider with Tavi flying alongside, as it ships.
      if (!ride) on.delete('w1');
      try {
        const stage = newStage(look, 'starlight', size);
        expect(stage.world.ride !== null).toBe(ride);
        const top = { drawCalls: 0, triangles: 0, trees: 0 };
        for (const { i, run } of fly(stage, { ...FLIGHTS[0], seconds: 12 }, size)) {
          if (i % 10) continue;
          const stats = stage.world.measureFrameStats();
          top.drawCalls = Math.max(top.drawCalls, stats.drawCalls);
          top.triangles = Math.max(top.triangles, stats.triangles);
          top.trees = Math.max(top.trees, run.view().trees.length);
        }
        stage.dispose();
        return top;
      } finally {
        on.add('w1');
      }
    };
    for (const size of [PORTRAIT, { w: 1366, h: 768, clear: 0.1 }]) {
      const glider = most(false, defaultLook, size), ride = most(true, defaultLook, size), heaviest = most(true, HEAVIEST, size);
      report(`draw calls and triangles at ${size.w}x${size.h}: glider and Tavi`, glider, 'ride', ride, 'ride, heaviest look', heaviest);
      expect(glider.trees).toBeGreaterThan(2);
      expect(ride.drawCalls - glider.drawCalls).toBeLessThanOrEqual(20);
      expect(ride.triangles - glider.triangles).toBeLessThanOrEqual(15_000);
      expect(heaviest.drawCalls).toBeLessThanOrEqual(120);
      expect(heaviest.triangles).toBeLessThanOrEqual(120_000);
    }
  }, SWEEP_TIMEOUT);
});

afterAll(() => {
  report('oval fit', JSON.stringify(Object.fromEntries(Object.entries(fits).map(([k, f]) => [k, { worst: +f.worst.toFixed(4), mean: +f.mean.toFixed(4), pastH: +f.past.toFixed(4) }]))));
});

/** The measured numbers, for the PR (vitest keeps console output quiet in this repo). */
function report(...parts: unknown[]) {
  process.stderr.write(`[ride] ${parts.map(p => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ')}\n`);
}
