/**
 * #465 (spec amendment 2): Number Canopy rides Tavi in the raised Sunset Forest, on the scene seam, without a screen.
 * The ride switch is read as it ships, with 'learn' in it (tests/flight-ride-switch.test.ts pins it). Each stage is built as the board builds it
 * (play/canopyStage.ts), and each round is played by the real rules (play/canopyRun.ts) with a scripted child: every
 * ring position chosen, the hover, a move and the wait, a change of mind, stepping with taps away from the rings, a
 * wrong ring and its drift back, and flying through.
 *
 * - The ride shows at step 2 (Tavi carries the Islander, the saddle mapped from the outfit, no second bat, the raised
 *   forest), and with 'learn' out of RIDE_LOOK the stage is exactly the glider's.
 * - The wings never cover more than half of a ring for longer than 0.2 s, measured as tests/flight-ride.test.ts
 *   measures the golden fruit: the wings' drawn triangles projected through the scene's camera into a grid.
 * - The rings stay readable: the number on its face keeps at least today's contrast under the raised light, under every
 *   Home sky, and nothing of the raised forest is drawn in front of a ring or veils it.
 * - The rider stays readable under every Home sky, by light and outline; Reduce Motion follows the spec.
 * - The drawing limits hold at 390x844, 844x390, 1133x744 and 744x1133 with the header's clear band; a 2-minute run
 *   at iPad mini landscape is reported; ten rounds in a row grow nothing.
 * - The math lesson's ride waits by the rings in the raised look, and the rings stay in the picture at every size tested.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Color, Matrix4, Vector3, type BufferGeometry, type DirectionalLight, type InstancedMesh, type Light, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import type { Atmosphere } from '../src/atmosphere/palette';
import { accessories, defaultLook, hairStyles, hats, outfitDefaults, outfitPalettes, outfits, skinTones, type IslanderLook } from '../src/islander/look';
import type { OutfitId } from '../src/arcade/progress';
import { canopyLevels, hoverX, ringX, RINGS, type CanopyLevel, type RingIndex } from '../src/arcade/games/fruit-bat-flight/flight/canopy';
import { CanopyRun } from '../src/arcade/games/fruit-bat-flight/play/canopyRun';
import { createCanopyStage } from '../src/arcade/games/fruit-bat-flight/play/canopyStage';
import { CanopyLessonRound, canopyLesson } from '../src/arcade/games/fruit-bat-flight/play/lesson';
import { LESSON_SUM, lessonSumLayout, RING_REACH_H } from '../src/arcade/games/fruit-bat-flight/play/lessonSum';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { RIDE_LOOK } from '../src/arcade/games/fruit-bat-flight/play/switch';
import { ridesTavi } from '../src/arcade/games/fruit-bat-flight/play/rideLook';
import { FLIGHT_GLIDERS, flightGlider } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import { createRaisedRingsSlot, createRingsSlot, RING_OUTER_H, type FlightRingsExtra } from '../src/arcade/games/fruit-bat-flight/three/rings';
import { buildFlightRider } from '../src/arcade/games/fruit-bat-flight/three';
import type { ResolvedFlightLook } from '../src/arcade/games/fruit-bat-flight/three/look';
import { TAVI_COLOURS } from '../src/arcade/games/fruit-bat-flight/three/taviLook';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { RIDER_BOX, WORLD_H } from '../src/arcade/games/fruit-bat-flight/three/view';
import { lessonBox, WIDE_LESSON } from '../src/arcade/lessonBox';
import { allMeshes, discCover, fillMeshes, Grid, toScreen } from './helpers/ride';

/*
 * Today's side of the "as today" checks below: what the world drew without the raised look, worked out at ae202802
 * (p1.13's merge, build 34) from the old scene while it could still be built, and written in. Each is rounded up in
 * its sixth decimal, so no bar is lower than it was. The scene they measured is gone (p1.13b): never recompute them.
 */
/**
 * Number Canopy's first round today under each time of day (the weather never changes them): the number on its face
 * against the face, and each ring's rim against its face (WCAG contrast).
 */
const TODAY_RINGS = {
  day: { digit: 9.889746, rims: [1.633579, 2.559788, 2.195761] },
  sunset: { digit: 9.138786, rims: [1.563812, 2.344433, 2.262192] },
  night: { digit: 8.650853, rims: [1.705831, 2.74432, 2.057862] },
} as const;
/** The light on a camera-facing surface of the rider today (luminance). */
const TODAY_FRONT = { day: 0.812088, sunset: 0.679034, night: 0.677953 } as const;
/** The rider's colours today: the Islander's against Tavi's brown, and each against the forest behind (WCAG contrast). */
const TODAY_APART = {
  day: { islanderOnTavi: 1.629907, islanderOnForest: 1.452954, taviOnForest: 2.597277 },
  sunset: { islanderOnTavi: 1.61679, islanderOnForest: 1.462452, taviOnForest: 2.326975 },
  night: { islanderOnTavi: 1.747899, islanderOnForest: 1.584466, taviOnForest: 2.132958 },
} as const;
/** The Home weather each kind of sky shows: leaves, snow, rain and fireflies, as many as each batch draws. */
const TODAY_WEATHER: Record<(typeof weatherKinds)[number], readonly number[]> = {
  clear: [0, 0, 0, 0],
  leaves: [20, 0, 0, 0],
  snow: [0, 20, 0, 0],
  rain: [0, 0, 30, 0],
  fireflies: [0, 0, 0, 20],
};
/** Proof, while the old scene can still be built (p1.13b's first commit): a frozen value is the live one, rounded up. */
const asToday = (live: number, frozen: number, what: string) => {
  expect(live, `${what}: frozen at or above today`).toBeLessThanOrEqual(frozen);
  expect(live, `${what}: frozen within 1e-6 of today`).toBeGreaterThan(frozen - 1e-6);
};

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
/** The board's header share at each size (as the flying tests use): the view frames the playfield below it. */
const PORTRAIT = { label: '390x844', w: 390, h: 844, clear: 0.24 } as const;
const LANDSCAPE = { label: '844x390', w: 844, h: 390, clear: 0.16 } as const;
const IPAD_LANDSCAPE = { label: '1133x744 iPad mini landscape', w: 1133, h: 744, clear: 0.11 } as const;
const IPAD_PORTRAIT = { label: '744x1133 iPad mini portrait', w: 744, h: 1133, clear: 0.14 } as const;
type Size = { label: string; w: number; h: number; clear: number };
const SKIES: Atmosphere[] = timesOfDay.flatMap(timeOfDay => weatherKinds.map(weather => ({ timeOfDay, weather }) as Atmosphere));
const SADDLES: readonly OutfitId[] = ['island', 'sunhat', 'explorer', 'starlight'];
/** The Home weather's four batches (three/FlightWorld.ts), as tests/flight-raised-forest.test.ts compares them. */
const WEATHER = ['weatherLeaves', 'weatherSnow', 'weatherRain', 'weatherFireflies'] as const;
/** The sky's colours drawn behind the playfield, unlit (three/look.ts). */
const BACKDROP = ['skyTop', 'skyMid', 'skyHorizon', 'ridgeFar', 'ridgeFarHaze', 'ridgeNear', 'ridgeNearHaze', 'farTree', 'farTreeHaze'] as const;
/**
 * The least WCAG contrast the rider's colours keep, under every Home sky: the Islander's clearest colour against
 * Tavi's brown body, the Islander's and Tavi's clearest colours against each colour behind the playfield. Today's rider
 * keeps them too (least today 1.62, 1.45 and 2.13); the ink outline does the rest.
 */
/** Every set of outfit colours the Islander can wear: each outfit's own, and each palette chosen over it (kit3d/islander.ts). */
const OUTFIT_COLOURS = [...Object.values(outfitDefaults), ...Object.values(outfitPalettes)];
const RIDER_CONTRAST = { islanderOnTavi: 1.5, islanderOnForest: 1.4, taviOnForest: 2 } as const;
const SLOW = process.env.LITTLE_ISLAND_SLOW_HOST === '1' ? 1_800_000 : 600_000;

type Inside = {
  raised: { active: boolean; root: Object3D; rim: DirectionalLight; shafts: InstancedMesh; canopy: InstancedMesh[]; ferns: InstancedMesh; bushes: InstancedMesh; sparks: InstancedMesh; puffs: InstancedMesh; veils: Mesh; flicksStarted: number } | null;
  sunLight: DirectionalLight;
  hemiLight: Light & { groundColor: Color };
  ambientLight: Light;
  cloudsA: { mesh: InstancedMesh };
  cloudsB: { mesh: InstancedMesh };
  look: ResolvedFlightLook;
} & Record<(typeof WEATHER)[number], { mesh: InstancedMesh }>;
const inside = (stage: FlightStage) => stage.world as unknown as Inside;
/** The colours a painted geometry holds, as hex. */
const hexes = (g: BufferGeometry) => {
  const col = g.getAttribute('color'), seen = new Set<string>(), c = new Color();
  for (let i = 0; i < col.count; i++) seen.add(`#${c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHexString()}`.toUpperCase());
  return seen;
};

/** Number Canopy's stage at step 2, as the board builds it, with its clear band. */
function canopyStage(size: Size, look: IslanderLook = defaultLook, outfit: OutfitId = 'island', atmosphere?: Atmosphere) {
  const stage = createCanopyStage(look, atmosphere, flightGlider(outfit));
  stage.setClearTop(size.clear);
  return stage;
}

/** What the rings slot is handed each frame, as CanopyBoard.tsx hands it. */
type Rings = { -readonly [K in keyof FlightRingsExtra]: FlightRingsExtra[K] };
const ringsOf = (run: CanopyRun, r: Rings) => {
  const v = run.view();
  r.x = v.rings.x;
  r.numbers = v.rings.numbers;
  r.heights = v.rings.heights;
  r.chosen = v.chosen;
  r.result = v.result ? { index: v.result.index, right: v.result.right, clock: v.result.seconds } : null;
  return r;
};

/** What a scripted round went through. */
type Seen = { phases: Set<string>; chosen: Set<RingIndex>; right: Set<RingIndex>; wrong: Set<RingIndex>; steps: number; changes: number; frames: number };
type Played = { run: CanopyRun; rings: Rings; i: number; phase: string };

/**
 * One round of Number Canopy, played the way a child might, frame by frame through the stage. For each question the
 * child lets Tavi hover in front of the rings for 0.6 s first. Then, by the question's number:
 * - every third question (0, 3, ...) picks a wrong ring first, rotating its place, and after the drift back the right one;
 * - question 1, 4, ... steps with taps away from the rings (middle first, then up, wrapping round), 0.35 s apart,
 *   until the right ring is chosen: each step moves Tavi and restarts the wait;
 * - question 2, 5, ... changes its mind: a wrong ring, then 0.5 s into the wait the right one;
 * and the wait then runs out and Tavi flies through.
 */
function* playRound(stage: FlightStage, level: CanopyLevel, seed: number, size: Size, seen: Seen, opts: { reduced?: boolean; sky?: Atmosphere | ((frame: number) => Atmosphere); seconds?: number } = {}): Generator<Played> {
  const run = new CanopyRun(level, seed, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onCue: () => {}, onEnd: () => {} });
  const rings: Rings = { x: 0, numbers: [0, 0, 0], heights: [0, 0, 0], chosen: null, result: null };
  let asked = -1, wrongDone = false, changed = false, hover = 0, since = 0;
  for (let i = 0; i < 60 * (opts.seconds ?? 240); i++) {
    const v = run.view();
    if (v.phase === 'cleared') break;
    if (v.index !== asked) {
      asked = v.index;
      wrongDone = changed = false;
      hover = since = 0;
    }
    const q = v.question, answer = RINGS.find(k => q.choices[k] === q.answer)!;
    const wrongs = RINGS.filter(k => k !== answer);
    const plan = v.index % 3;
    if (v.phase === 'hover' && v.chosen === null) {
      if (++hover > 36) {
        hover = 0;
        if (plan === 0 && !wrongDone) {
          const k = wrongs[Math.floor(v.index / 3) % 2 === 0 ? 0 : 1];
          run.ring(k);
          wrongDone = true;
        } else if (plan === 1) {
          run.step(1);
          seen.steps++;
          since = 0;
        } else if (plan === 2 && !changed) {
          run.ring(wrongs[0]);
          since = 0;
        } else run.ring(answer);
      }
    } else if ((v.phase === 'move' || v.phase === 'wait') && v.chosen !== null) {
      since += FRAME;
      if (plan === 1 && v.chosen !== answer && since >= 0.35) {
        run.step(1);
        seen.steps++;
        since = 0;
      } else if (plan === 2 && !changed && v.chosen !== answer && since >= 0.5) {
        run.ring(answer);
        changed = true;
        seen.changes++;
      }
    }
    run.tick(FRAME);
    const now = run.view();
    seen.phases.add(now.phase);
    if (now.chosen !== null) seen.chosen.add(now.chosen);
    if (now.result) (now.result.right ? seen.right : seen.wrong).add(now.result.index);
    stage.setRings(ringsOf(run, rings));
    stage.update(run.stage(now), FRAME, size.w, size.h, !!opts.reduced, typeof opts.sky === 'function' ? opts.sky(i) : opts.sky, []);
    seen.frames++;
    yield { run, rings, i, phase: now.phase };
  }
}
const newSeen = (): Seen => ({ phases: new Set(), chosen: new Set(), right: new Set(), wrong: new Set(), steps: 0, changes: 0, frames: 0 });

/** The rounds the cover is measured over: together their right answers stand at the top, middle and bottom ring. */
const ROUNDS: readonly { level: CanopyLevel; seed: number }[] = [
  { level: canopyLevels[0], seed: 7 },
  { level: canopyLevels[3], seed: 11 },
  { level: canopyLevels[6], seed: 3 },
];

describe('the ride in Number Canopy at step 2', () => {
  it("reads 'learn' in the ride switch, as it ships", () => {
    expect(RIDE_LOOK.has('learn')).toBe(true);
    expect(ridesTavi({ world: 'learn' })).toBe(true);
  });

  it('carries the Islander on Tavi, in the saddle each outfit maps to, through the raised forest, with no second bat', () => {
    for (const outfit of SADDLES) {
      const stage = canopyStage(PORTRAIT, defaultLook, outfit);
      const rig = stage.world.ride;
      expect(rig, `${outfit}: the ride`).not.toBeNull();
      expect(rig!.kind).toBe('ride');
      expect(stage.world.rider).toBe(rig);
      // The saddle is the outfit's own (three/gliders.ts), woven in its colours, read from the saved outfit with no new save field.
      const d = FLIGHT_GLIDERS[outfit], colours = hexes((rig!.saddle.children[0] as Mesh).geometry);
      for (const c of [d.weaveLight, d.weaveDeep, d.bandA, d.bandB, d.edge]) expect(colours.has(c.toUpperCase()), `${outfit} ${c}`).toBe(true);
      expect(d.saddle, outfit).toMatch(/Weave$/);
      // No Tavi flies alongside: the companion slot is the empty one.
      expect(stage.world.companion.root.name, outfit).toBe('flight-companion-slot');
      expect(stage.world.companion.root.children).toHaveLength(0);
      const seen = newSeen();
      for (const { i } of playRound(stage, canopyLevels[0], 7, PORTRAIT, seen, { seconds: 6 })) if (i === 30) break;
      expect(inside(stage).raised?.active, `${outfit}: the raised forest`).toBe(true);
      expect(inside(stage).raised!.root.visible).toBe(true);
      expect(inside(stage).raised!.rim.intensity).toBeGreaterThan(0);
      stage.dispose();
    }
  });

  it('carries the Islander to the rings and waits there: in front of them, at the chosen height, until the wait runs out', () => {
    const stage = canopyStage(PORTRAIT);
    const seen = newSeen();
    const waits: { x: number; hx: number; rx: number; y: number; ringY: number; drawnX: number; drawnY: number }[] = [];
    for (const { run, phase } of playRound(stage, canopyLevels[0], 7, PORTRAIT, seen)) {
      if (phase !== 'wait') continue;
      const v = run.view(), p = stage.world.riderPlacementNow;
      waits.push({ x: v.x, hx: hoverX(v.index), rx: ringX(v.index), y: v.y, ringY: v.rings.heights[v.chosen!], drawnX: p.worldX, drawnY: p.worldY });
    }
    expect(waits.length).toBeGreaterThan(60);
    for (const w of waits) {
      // Waiting in front of the rings, never inside them: the ride's front stays short of the ring's near edge.
      expect(w.x).toBeCloseTo(w.hx, 9);
      expect(w.drawnX + RIDER_BOX.front, 'the ride stops short of the rings').toBeLessThan((w.rx - RING_OUTER_H) * WORLD_H + 1e-9);
    }
    // Once the move is done, Tavi waits at the chosen ring's height, drawn where the rules hold him.
    const settled = waits.filter(w => Math.abs(w.y - w.ringY) < 1e-9);
    expect(settled.length).toBeGreaterThan(waits.length / 2);
    for (const w of settled) expect(Math.abs(w.drawnY - w.y * WORLD_H)).toBeLessThan(0.35);
    for (const phase of ['drift', 'hover', 'move', 'wait', 'through', 'back', 'cleared']) expect(seen.phases.has(phase), phase).toBe(true);
    stage.dispose();
  }, SLOW);

  it("with 'learn' out of RIDE_LOOK, the stage is exactly the glider's: the glider, Tavi alongside, the glider's light", () => {
    const ride = RIDE_LOOK as Set<string>;
    ride.delete('learn');
    try {
      expect(ridesTavi({ world: 'learn' })).toBe(false);
      const off = canopyStage(PORTRAIT, defaultLook, 'sunhat', SKIES[0]);
      // Today's call, as CanopyBoard.tsx made it before #465.
      const today = new FlightStage({ world: 'w1', look: defaultLook, atmosphere: SKIES[0], rings: createRingsSlot, gliderDesign: flightGlider('sunhat') });
      today.setClearTop(PORTRAIT.clear);
      expect(off.world.ride).toBeNull();
      expect(inside(off).raised).toBeNull();
      expect(off.world.companion.root.name).not.toBe('flight-companion-slot');
      // Today's rings: every face in the shared lit paint, none giving off light of its own.
      for (const k of RINGS) {
        const face = off.world.rings.root.getObjectByName(`flight-ring-${k}`)!.children[0] as Mesh;
        expect(face.material, `ring ${k} face`).toBe(off.world.materials.lit);
      }
      const a = newSeen(), b = newSeen();
      const one = playRound(off, canopyLevels[0], 7, PORTRAIT, a, { sky: SKIES[0] }), two = playRound(today, canopyLevels[0], 7, PORTRAIT, b, { sky: SKIES[0] });
      for (let i = 0; i < 600; i++) {
        const x = one.next(), y = two.next();
        if (x.done || y.done) break;
        if (i % 20) continue;
        expect(off.world.measureFrameStats(), `frame ${i}`).toEqual(today.world.measureFrameStats());
        expect(off.world.riderPlacementNow).toEqual(today.world.riderPlacementNow);
      }
      expect(inside(off).sunLight.color.getHex()).toBe(inside(today).sunLight.color.getHex());
      expect(inside(off).sunLight.intensity).toBe(inside(today).sunLight.intensity);
      off.dispose();
      today.dispose();
    } finally {
      ride.add('learn');
    }
  });
});

describe("the wings and Number Canopy's rings", () => {
  /** Per ring, the longest run (s) in which the wings cover more than half of it, and the most covered, over `frames`. */
  function longestCover(stage: FlightStage, size: Size, frames: Iterable<Played>) {
    const rig = stage.world.ride!, wings = allMeshes([rig.nearShoulder, rig.farShoulder]);
    const grid = new Grid(130, 0.5);
    const reach = new Box3(), corner = new Vector3(), onScreen: [number, number] = [0, 0];
    /** The wings' box as drawn this frame, on the screen (px): a ring wholly outside it is not covered at all. */
    const wingsBox = () => {
      reach.makeEmpty();
      for (const m of wings) reach.expandByObject(m);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let c = 0; c < 8; c++) {
        corner.set(c & 1 ? reach.max.x : reach.min.x, c & 2 ? reach.max.y : reach.min.y, c & 4 ? reach.max.z : reach.min.z);
        toScreen(stage.world.camera, size.w, size.h, corner.x, corner.y, corner.z, onScreen);
        x0 = Math.min(x0, onScreen[0]);
        x1 = Math.max(x1, onScreen[0]);
        y0 = Math.min(y0, onScreen[1]);
        y1 = Math.max(y1, onScreen[1]);
      }
      return { x0, x1, y0, y1 };
    };
    let skipped = 0;
    const runs = [0, 0, 0];
    const at: Record<string, { longest: number; most: number }> = {};
    let longest = 0, most = 0, checked = 0, where = '';
    for (const { rings, phase, run } of frames) {
      const v = run.view();
      const box = rig.root.visible ? wingsBox() : null;
      for (const k of RINGS) {
        const x = rings.x * WORLD_H, y = rings.heights[k] * WORLD_H, r = RING_OUTER_H * WORLD_H;
        const c = toScreen(stage.world.camera, size.w, size.h, x, y, 0);
        const e = toScreen(stage.world.camera, size.w, size.h, x + r, y, 0);
        const rr = e[0] - c[0];
        // The grid is 260 px across, so every ring is measured whole, at every size tested.
        expect(rr).toBeLessThan(grid.half);
        let cover = 0;
        if (box && c[0] + rr > box.x0 && c[0] - rr < box.x1 && c[1] + rr > box.y0 && c[1] - rr < box.y1) {
          grid.reset(c[0], c[1]);
          fillMeshes(grid, wings, stage.world.camera, size.w, size.h);
          cover = discCover(grid, c[0], c[1], rr);
        } else skipped++;
        checked++;
        runs[k] = cover > 0.5 ? runs[k] + FRAME : 0;
        // By moment: the phase, and where Tavi is (the ring chosen, or the middle when none is).
        const key = `${phase}${v.chosen === null ? '' : ` at ${['top', 'middle', 'bottom'][v.chosen]}`}`;
        const slot = (at[key] ??= { longest: 0, most: 0 });
        slot.most = Math.max(slot.most, cover);
        slot.longest = Math.max(slot.longest, runs[k]);
        most = Math.max(most, cover);
        if (runs[k] > longest) [longest, where] = [runs[k], `ring ${k} during ${key}`];
      }
    }
    return { longest, most, checked, where, at, skipped };
  }

  it('never cover more than half of a ring for longer than 0.2 s: every ring position, the hover, the wait, a choice, the fly-through and a wrong ring, portrait and landscape', () => {
    const all = newSeen();
    for (const size of [PORTRAIT, LANDSCAPE]) for (const { level, seed } of ROUNDS) {
      const stage = canopyStage(size, defaultLook, 'island');
      const seen = newSeen();
      const result = longestCover(stage, size, playRound(stage, level, seed, size, seen));
      for (const k of ['phases', 'chosen', 'right', 'wrong'] as const) for (const x of seen[k]) (all[k] as Set<unknown>).add(x);
      all.steps += seen.steps;
      all.changes += seen.changes;
      expect(seen.phases.has('cleared'), `${level.id} seed ${seed} finished`).toBe(true);
      expect(result.checked).toBeGreaterThan(1000);
      expect(result.longest, `${level.id} seed ${seed} at ${size.label}: ${result.where}`).toBeLessThanOrEqual(0.2);
      report('ring cover', level.id, `seed ${seed}`, size.label, 'most covered', result.most.toFixed(3), 'longest over half (s)', result.longest.toFixed(3),
        Object.fromEntries(Object.entries(result.at).map(([k, s]) => [k, `${s.most.toFixed(2)} / ${s.longest.toFixed(2)} s`])));
      stage.dispose();
    }
    // The script reached every moment the cover must hold through.
    for (const phase of ['drift', 'hover', 'move', 'wait', 'through', 'back']) expect(all.phases.has(phase), phase).toBe(true);
    expect([...all.chosen].sort(), 'chosen at the top, middle and bottom').toEqual([0, 1, 2]);
    expect([...all.right].sort(), 'flown through right at the top, middle and bottom').toEqual([0, 1, 2]);
    expect([...all.wrong].sort(), 'a wrong ring at the top, middle and bottom').toEqual([0, 1, 2]);
    expect(all.steps).toBeGreaterThan(5);
    expect(all.changes).toBeGreaterThan(2);
  }, SLOW);

  it('hold at iPad sizes too, and for the heaviest look (the wings are the same in every saddle)', () => {
    for (const size of [IPAD_LANDSCAPE, IPAD_PORTRAIT]) {
      const stage = canopyStage(size);
      const result = longestCover(stage, size, playRound(stage, canopyLevels[0], 7, size, newSeen()));
      expect(result.longest, `${size.label}: ${result.where}`).toBeLessThanOrEqual(0.2);
      report('ring cover', size.label, 'most covered', result.most.toFixed(3), 'longest over half (s)', result.longest.toFixed(3));
      stage.dispose();
    }
    const stage = canopyStage(PORTRAIT, heaviestLook(), 'starlight');
    const result = longestCover(stage, PORTRAIT, playRound(stage, canopyLevels[3], 11, PORTRAIT, newSeen()));
    expect(result.longest, `heaviest look: ${result.where}`).toBeLessThanOrEqual(0.2);
    stage.dispose();
  }, SLOW);
});

/** WCAG relative luminance of a linear colour as drawn (each channel clipped to the screen's range). */
const luminance = (c: Color) => 0.2126 * Math.min(1, c.r) + 0.7152 * Math.min(1, c.g) + 0.0722 * Math.min(1, c.b);
const contrast = (a: Color, b: Color) => {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
/**
 * The light a lit (Lambert) surface facing `normal` takes from the scene's lights, as three.js shades it: the hemisphere
 * light by the normal's tilt, the ambient light, and each directional light (the key, and the raised rim when it is on)
 * by its angle, all over pi. No tone mapping (kit3d/GLStage), and the fog starts beyond the playfield (checked below).
 */
function lightOn(stage: FlightStage, normal: Vector3): Color {
  const w = inside(stage), out = new Color(0, 0, 0);
  out.add(w.ambientLight.color.clone().multiplyScalar(w.ambientLight.intensity));
  out.add(w.hemiLight.groundColor.clone().lerp(w.hemiLight.color, 0.5 * normal.y + 0.5).multiplyScalar(w.hemiLight.intensity));
  for (const light of [w.sunLight, w.raised?.rim]) {
    if (!light || light.intensity <= 0) continue;
    const toLight = light.position.clone().sub(light.target.position).normalize();
    out.add(light.color.clone().multiplyScalar(light.intensity * Math.max(0, toLight.dot(normal))));
  }
  return out.multiplyScalar(1 / Math.PI);
}
/** The painted colour of a mesh (its first vertex: every ring part is painted one colour). */
const painted = (m: Mesh) => {
  const c = (m.geometry as BufferGeometry).getAttribute('color');
  return new Color(c.getX(0), c.getY(0), c.getZ(0));
};
/** A lit mesh's colour as drawn under `light`: its paint times the light, plus whatever light its material gives off. */
const shaded = (m: Mesh, light: Color) => {
  const out = painted(m).multiply(light), mat = m.material as Material & { emissive?: Color; emissiveIntensity?: number };
  expect(mat.type, `${m.name || m.parent?.name}: a lit part`).toBe('MeshLambertMaterial');
  if (mat.emissive) out.add(mat.emissive.clone().multiplyScalar(mat.emissiveIntensity ?? 1));
  return out;
};
const TOWARD_CAMERA = new Vector3(0, 0, 1);

describe('the rings stay readable in the raised light', () => {
  /** The face, the digits and each rim as drawn under this stage's light, for a camera-facing surface. */
  function ringColours(stage: FlightStage) {
    const light = lightOn(stage, TOWARD_CAMERA);
    const groups = [0, 1, 2].map(i => stage.world.rings.root.getObjectByName(`flight-ring-${i}`)!);
    const parts = groups[0].children as Mesh[];
    // Built as three/rings.ts builds them: the face, the rim, the halo, then two digits.
    const [face, , , digit] = parts;
    return { face: shaded(face, light), digit: shaded(digit, light), rims: groups.map(g => shaded(g.children[1] as Mesh, light)), light };
  }

  it('keeps the number on its face at least as clear as today, and clearly readable, under every Home sky and weather', () => {
    const report_: Record<string, { raised: number; today: number }> = {};
    const lower: string[] = [];
    let least = Infinity;
    for (const sky of SKIES) {
      const raised = canopyStage(PORTRAIT, defaultLook, 'island', sky);
      // Today's Number Canopy under the same sky: 'learn' out of RIDE_LOOK while it is built.
      (RIDE_LOOK as Set<string>).delete('learn');
      const today = canopyStage(PORTRAIT, defaultLook, 'island', sky);
      (RIDE_LOOK as Set<string>).add('learn');
      for (const s of [raised, today]) for (const _ of playRound(s, canopyLevels[0], 7, PORTRAIT, newSeen(), { sky, seconds: 3 })) void _;
      expect(inside(raised).raised!.active).toBe(true);
      expect(inside(today).raised).toBeNull();
      const r = ringColours(raised), t = TODAY_RINGS[sky.timeOfDay], was = ringColours(today);
      const cr = contrast(r.face, r.digit), ct = t.digit;
      asToday(contrast(was.face, was.digit), ct, `${sky.timeOfDay} ${sky.weather} digit`);
      was.rims.forEach((rim, i) => asToday(contrast(rim, was.face), t.rims[i], `${sky.timeOfDay} ${sky.weather} ring ${i} rim`));
      report_[`${sky.timeOfDay} ${sky.weather}`] = { raised: +cr.toFixed(2), today: +ct.toFixed(2) };
      least = Math.min(least, cr);
      lower.push(...(cr < ct - 1e-9 ? [`${sky.timeOfDay} ${sky.weather}: ${cr.toFixed(2)} against today's ${ct.toFixed(2)}`] : []));
      // Each ring's rim keeps today's contrast with its face too, so its edge reads as well as today.
      r.rims.forEach((rim, i) => {
        const now = contrast(rim, r.face), was = t.rims[i];
        if (now < was - 1e-9) lower.push(`${sky.timeOfDay} ${sky.weather} ring ${i} rim: ${now.toFixed(2)} against ${was.toFixed(2)}`);
      });
      raised.dispose();
      today.dispose();
    }
    report('ring number on its face, contrast by sky (raised against today)', JSON.stringify(report_));
    // Measured under every sky first, so a failure names each one the raised light makes less clear.
    expect(lower).toEqual([]);
    // WCAG's large-text bar, comfortably: the digits are drawn far larger than text.
    expect(least).toBeGreaterThanOrEqual(4.5);
  });

  it('draws nothing of the raised forest in front of a ring: the haze, shafts and canopy stand behind the rings, the undergrowth below them, and no fog reaches them', () => {
    for (const size of [PORTRAIT, LANDSCAPE, IPAD_LANDSCAPE, IPAD_PORTRAIT]) for (const sky of [SKIES[0], SKIES[SKIES.length - 1]]) {
      const stage = canopyStage(size, defaultLook, 'island', sky);
      const L = inside(stage).raised!;
      const ringBack = -0.12 - 0.13; // the face's depth, less the rim's tube (three/rings.ts)
      const box = new Box3(), corner = new Vector3();
      for (const { rings, i } of playRound(stage, canopyLevels[0], 7, size, newSeen(), { sky, seconds: 30 })) {
        if (i % 15) continue;
        // See-through layers and the canopy rows: wholly behind the rings' back.
        for (const m of [L.veils, L.shafts, ...L.canopy]) {
          if (!m.visible) continue;
          box.setFromObject(m, true);
          expect(box.max.z, `${size.label} ${m.name}`).toBeLessThan(ringBack);
        }
        // The undergrowth stands in front: as drawn, its tops stay below the bottom ring's lowest edge on the screen.
        const bottom = Math.max(...rings.heights.map(h => toScreen(stage.world.camera, size.w, size.h, rings.x * WORLD_H, (h - RING_OUTER_H * 1.5) * WORLD_H, 0)[1]));
        for (const m of [L.ferns, L.bushes]) {
          m.geometry.computeBoundingBox();
          const g = m.geometry.boundingBox!;
          const mat = new Matrix4();
          for (let k = 0; k < m.count; k++) {
            m.getMatrixAt(k, mat);
            mat.premultiply(m.matrixWorld);
            let top = Infinity;
            for (let c = 0; c < 8; c++) {
              corner.set(c & 1 ? g.max.x : g.min.x, c & 2 ? g.max.y : g.min.y, c & 4 ? g.max.z : g.min.z).applyMatrix4(mat);
              top = Math.min(top, toScreen(stage.world.camera, size.w, size.h, corner.x, corner.y, corner.z)[1]);
            }
            expect(top, `${size.label} ${m.name} ${k} below the rings`).toBeGreaterThan(bottom);
          }
        }
      }
      // The camera is nearer the rings than the fog's start, raised or not.
      const fog = stage.world.scene.fog as { near: number };
      expect(stage.world.camera.position.z).toBeLessThan(fog.near);
      stage.dispose();
    }
  }, SLOW);

  it('keeps the chosen, right and wrong cues glowing as today: unlit, so the raised light never dims them', () => {
    const stage = canopyStage(PORTRAIT);
    const seen = newSeen();
    let chosenSeen = false, rightSeen = false, wrongSeen = false;
    for (const { rings, run } of playRound(stage, canopyLevels[0], 7, PORTRAIT, seen)) {
      const v = run.view();
      for (const k of RINGS) {
        const halo = stage.world.rings.root.getObjectByName(`flight-ring-${k}`)!.children[2] as Mesh;
        if (!halo.visible) continue;
        expect((halo.material as Material).type).toBe('MeshBasicMaterial');
        if (rings.result?.index === k) {
          if (rings.result.right) rightSeen = true;
          else wrongSeen = true;
        } else if (v.chosen === k) chosenSeen = true;
      }
    }
    expect([chosenSeen, rightSeen, wrongSeen]).toEqual([true, true, true]);
    stage.dispose();
  }, SLOW);
});

describe('the rider stays readable', () => {
  it('under every Home sky and weather: lit nearly as brightly as today with more shading, a rim light on, and every part outlined in ink', () => {
    const rows: Record<string, { front: number; today: number; rim: number }> = {};
    const shown = new Set<string>();
    for (const sky of SKIES) {
      const raised = canopyStage(PORTRAIT, defaultLook, 'island', sky);
      (RIDE_LOOK as Set<string>).delete('learn');
      const today = canopyStage(PORTRAIT, defaultLook, 'island', sky);
      (RIDE_LOOK as Set<string>).add('learn');
      for (const s of [raised, today]) for (const _ of playRound(s, canopyLevels[0], 7, PORTRAIT, newSeen(), { sky, seconds: 2 })) void _;
      const lum = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      // The rider faces the child three-quarters on: the light on a camera-facing surface, and on one turned from the key.
      const front = lum(lightOn(raised, TOWARD_CAMERA)), todayFront = TODAY_FRONT[sky.timeOfDay];
      asToday(lum(lightOn(today, TOWARD_CAMERA)), todayFront, `${sky.timeOfDay} ${sky.weather} front`);
      const away = inside(raised).sunLight.position.clone().negate().normalize();
      const shade = lum(lightOn(raised, away));
      rows[`${sky.timeOfDay} ${sky.weather}`] = { front: +front.toFixed(3), today: +todayFront.toFixed(3), rim: +inside(raised).raised!.rim.intensity.toFixed(2) };
      expect(front, `${sky.timeOfDay} ${sky.weather}: nearly as bright`).toBeGreaterThanOrEqual(todayFront * 0.85);
      expect(front / shade, `${sky.timeOfDay} ${sky.weather}: shading`).toBeGreaterThan(1.2);
      expect(inside(raised).raised!.rim.intensity, `${sky.timeOfDay} rim`).toBeGreaterThan(0);
      // The same weather shows as today: leaves, snow, rain and fireflies, each batch as many as today's.
      const weather = (s: FlightStage) => WEATHER.map(k => inside(s)[k].mesh.count);
      expect(weather(today), `${sky.timeOfDay} ${sky.weather}: today's weather`).toEqual(TODAY_WEATHER[sky.weather]);
      expect(weather(raised), `${sky.timeOfDay} ${sky.weather}: weather`).toEqual(TODAY_WEATHER[sky.weather]);
      WEATHER.forEach((k, i) => weather(raised)[i] > 0 && shown.add(k));
      // Every lit part of the ride, as Number Canopy draws it, has its ink outline beside it (the face has its own ink features).
      const rig = raised.world.ride!, { lit, ink } = raised.world.materials;
      rig.root.traverse(o => {
        const m = o as Mesh;
        if (!m.isMesh || m.material !== lit || o.parent === rig.islander.head) return;
        expect(m.parent!.children.some(s => (s as Mesh).isMesh && (s as Mesh).material === ink), `${sky.timeOfDay}: ${o.parent!.name}`).toBe(true);
      });
      raised.dispose();
      today.dispose();
    }
    // Each kind of weather was drawn under some sky, so the comparison above is not of empty batches.
    expect([...shown].sort()).toEqual([...WEATHER].sort());
    report('light on the rider by sky (raised, today, rim)', JSON.stringify(rows));
  });

  it("under every Home sky and weather: the Islander's colours stand apart from Tavi's brown, and both from the forest behind, as clearly as today", () => {
    /**
     * WCAG contrast as drawn, for every skin tone with every outfit's colours and every palette a child can pick. Each part is ringed in dark ink as well (checked
     * above); this measures the colours themselves. A rider stands apart by its clearest colour: the Islander by the
     * skin or one of the outfit's colours, Tavi by his wings, body or golden mantle.
     */
    const measure = (stage: FlightStage) => {
      const light = lightOn(stage, TOWARD_CAMERA), lit = (hex: string) => new Color(hex).multiply(light);
      const clearest = (colours: Color[], against: Color) => Math.max(...colours.map(c => contrast(c, against)));
      // Behind the playfield: the sky top to horizon, the far and near hills and the far trees (unlit, drawn as painted),
      // and, where this stage draws the raised forest, the same seen through its haze at its thickest. The world's look
      // holds the raised palette whether or not the layer is on, so the layer decides (as FlightWorld.ts does).
      const { sky, raised, atmosphere } = inside(stage).look;
      const behind = BACKDROP.map(k => new Color(sky[k]));
      const haze = inside(stage).raised?.active && raised ? (raised.skies[atmosphere.timeOfDay] ?? raised.skies.day) : null;
      if (haze) behind.push(...behind.map(c => c.clone().lerp(new Color(haze.haze), Math.max(...haze.hazeStrength))));
      const tavi = [TAVI_COLOURS.wing, TAVI_COLOURS.body, TAVI_COLOURS.mantle].map(lit), brown = lit(TAVI_COLOURS.body);
      let islanderOnTavi = Infinity, islanderOnForest = Infinity;
      for (const skin of Object.values(skinTones)) for (const outfit of OUTFIT_COLOURS) {
        const islander = [skin, outfit.primary, outfit.secondary, outfit.trim].map(lit);
        islanderOnTavi = Math.min(islanderOnTavi, clearest(islander, brown));
        for (const b of behind) islanderOnForest = Math.min(islanderOnForest, clearest(islander, b));
      }
      return { islanderOnTavi, islanderOnForest, taviOnForest: Math.min(...behind.map(b => clearest(tavi, b))) };
    };
    const rows: Record<string, Record<string, string>> = {};
    const short: string[] = [];
    for (const sky of SKIES) {
      const raised = canopyStage(PORTRAIT, defaultLook, 'island', sky);
      (RIDE_LOOK as Set<string>).delete('learn');
      const today = canopyStage(PORTRAIT, defaultLook, 'island', sky);
      (RIDE_LOOK as Set<string>).add('learn');
      for (const s of [raised, today]) for (const _ of playRound(s, canopyLevels[0], 7, PORTRAIT, newSeen(), { sky, seconds: 2 })) void _;
      expect(inside(raised).raised!.active).toBe(true);
      const r = measure(raised), t = TODAY_APART[sky.timeOfDay], name = `${sky.timeOfDay} ${sky.weather}`;
      const was = measure(today);
      for (const k of Object.keys(t) as (keyof typeof t)[]) asToday(was[k], t[k], `${name} ${k}`);
      rows[name] = {};
      for (const k of Object.keys(RIDER_CONTRAST) as (keyof typeof RIDER_CONTRAST)[]) {
        rows[name][k] = `${r[k].toFixed(2)} / ${t[k].toFixed(2)}`;
        // The bar holds for today's rider, so it measures something real; the raised light keeps it, and keeps nearly today's.
        expect(t[k], `${name} ${k}, today`).toBeGreaterThanOrEqual(RIDER_CONTRAST[k]);
        if (r[k] < RIDER_CONTRAST[k]) short.push(`${name} ${k}: ${r[k].toFixed(2)} under ${RIDER_CONTRAST[k]}`);
        if (r[k] < t[k] * 0.9) short.push(`${name} ${k}: ${r[k].toFixed(2)} against today's ${t[k].toFixed(2)}`);
      }
      raised.dispose();
      today.dispose();
    }
    report('rider contrast by sky (raised / today)', JSON.stringify(rows));
    // Measured under every sky first, so a failure names each one.
    expect(short).toEqual([]);
  });
});

describe('Reduce Motion', () => {
  /** The raised decoration's and the clouds' instance matrices, as one list. */
  const decoration = (stage: FlightStage) => {
    const L = inside(stage).raised!, w = inside(stage);
    return [...L.canopy, L.ferns, L.bushes, w.cloudsA.mesh, w.cloudsB.mesh].map(m => Array.from(m.instanceMatrix.array.slice(0, m.count * 16)).map(x => +x.toFixed(6)));
  };

  it('keeps decoration, clouds and the light still while Tavi hovers, with no shafts, bursts, flick, ring grow or pop; and they move again with it off', () => {
    for (const reduced of [true, false]) {
      const stage = canopyStage(PORTRAIT);
      const L = inside(stage).raised!;
      let before: number[][] | null = null, held = 0, moved = false, shafts = 0, bursts = 0;
      const scales: number[] = [];
      for (const { run, phase } of playRound(stage, canopyLevels[0], 7, PORTRAIT, newSeen(), { reduced })) {
        shafts = Math.max(shafts, L.shafts.count);
        bursts = Math.max(bursts, L.sparks.count + L.puffs.count);
        for (const k of RINGS) scales.push(stage.world.rings.root.getObjectByName(`flight-ring-${k}`)!.scale.x);
        // The hover: Tavi and the camera stand still, so anything that moves is moving by itself.
        if (phase === 'hover' && run.view().chosen === null) {
          const now = decoration(stage);
          if (before && held++ > 0 && JSON.stringify(now) !== JSON.stringify(before)) moved = true;
          before = now;
        } else {
          before = null;
          held = 0;
        }
      }
      if (reduced) {
        expect(moved, 'decoration and clouds hold still').toBe(false);
        expect(shafts, 'no light shafts').toBe(0);
        expect(bursts, 'no bursts').toBe(0);
        expect(L.flicksStarted, 'no flick').toBe(0);
        // The rings neither grow in nor swell: each is drawn at its own size throughout.
        expect(Math.min(...scales)).toBe(1);
        expect(Math.max(...scales)).toBe(1);
      } else {
        expect(moved, 'with Reduce Motion off, the canopy sways and the clouds drift').toBe(true);
        expect(Math.max(...scales)).toBeGreaterThan(1);
      }
      stage.dispose();
    }
  }, SLOW);
});

describe('performance', () => {
  it('draws at most 120 calls and 120,000 triangles at 390x844, 844x390, 1133x744 and 744x1133, with the header\'s clear band, the heaviest look and every saddle', () => {
    const peaks: Record<string, { drawCalls: number; triangles: number }> = {};
    const look = heaviestLook();
    for (const size of [PORTRAIT, LANDSCAPE, IPAD_LANDSCAPE, IPAD_PORTRAIT]) for (const outfit of SADDLES) {
      const stage = canopyStage(size, look, outfit, { timeOfDay: 'sunset', weather: 'rain' });
      const peak = { drawCalls: 0, triangles: 0 };
      for (const { i } of playRound(stage, canopyLevels[0], 7, size, newSeen(), { sky: { timeOfDay: 'sunset', weather: 'rain' } })) {
        if (i % 6) continue;
        const st = stage.world.measureFrameStats();
        peak.drawCalls = Math.max(peak.drawCalls, st.drawCalls);
        peak.triangles = Math.max(peak.triangles, st.triangles);
      }
      expect(stage.currentClearTop, `${size.label}: counted with the header's clear band`).toBe(size.clear);
      stage.dispose();
      const key = size.label;
      peaks[key] = { drawCalls: Math.max(peaks[key]?.drawCalls ?? 0, peak.drawCalls), triangles: Math.max(peaks[key]?.triangles ?? 0, peak.triangles) };
      expect(peak.drawCalls, `${size.label} ${outfit} draw calls`).toBeLessThanOrEqual(120);
      expect(peak.triangles, `${size.label} ${outfit} triangles`).toBeLessThanOrEqual(120_000);
    }
    report('Number Canopy peak draw calls and triangles, heaviest look, sunset rain', JSON.stringify(peaks));
  }, SLOW);

  it('reports a 2-minute Number Canopy run at iPad mini landscape (1133x744), round after round', () => {
    const size = IPAD_LANDSCAPE, frames = 60 * 120;
    const calls: number[] = [], tris: number[] = [], ms: number[] = [];
    let rounds = 0, f = 0;
    const stage = canopyStage(size, heaviestLook(), 'starlight', { timeOfDay: 'day', weather: 'clear' });
    while (f < frames) {
      rounds++;
      const round = playRound(stage, canopyLevels[(rounds - 1) % canopyLevels.length], rounds, size, newSeen());
      for (;;) {
        const t0 = performance.now();
        const next = round.next();
        const t1 = performance.now();
        if (next.done) break;
        ms.push(t1 - t0);
        const st = stage.world.measureFrameStats();
        calls.push(st.drawCalls);
        tris.push(st.triangles);
        if (++f >= frames) break;
      }
    }
    stage.dispose();
    const sorted = [...ms].sort((a, b) => a - b), p = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
    expect(f).toBe(frames);
    expect(Math.max(...calls)).toBeLessThanOrEqual(120);
    expect(Math.max(...tris)).toBeLessThanOrEqual(120_000);
    report('2-minute run at 1133x744', JSON.stringify({
      frames: f, rounds, drawCalls: { max: Math.max(...calls), mean: +mean(calls).toFixed(1) }, triangles: { max: Math.max(...tris), mean: Math.round(mean(tris)) },
      // The rules' tick and the scene's update on this host, in JS only (no GPU): the device's frame number counts at the gate.
      hostUpdateMs: { mean: +mean(ms).toFixed(3), p50: +p(0.5).toFixed(3), p99: +p(0.99).toFixed(3), max: +sorted[sorted.length - 1].toFixed(3) },
    }));
  }, SLOW);

  it('grows nothing over ten rounds in a row and leaves nothing behind after each', () => {
    const live = { geometries: new Set<BufferGeometry>(), materials: new Set<Material>(), textures: new Set<Texture>(), instanced: new Set<InstancedMesh>() };
    const track = <T extends { addEventListener: (type: 'dispose', fn: () => void) => void }>(set: Set<T>, item: T) => {
      if (set.has(item)) return;
      set.add(item);
      item.addEventListener('dispose', () => set.delete(item));
    };
    const watch = (root: Object3D) =>
      root.traverse(o => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        track(live.geometries, mesh.geometry);
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
          track(live.materials, mat);
          for (const value of Object.values(mat)) if ((value as Texture | null)?.isTexture) track(live.textures, value as Texture);
        }
        if ((o as InstancedMesh).isInstancedMesh) track(live.instanced, o as InstancedMesh);
      });
    const peaks: number[] = [];
    // Two rounds that differ (Number Canopy's first level, portrait, at sunset in the clear in the Pandanus saddle; its
    // sixth, landscape, at night in the rain in the Night Sky saddle), played in turn on a new stage each time, as the board
    // keys its stage by round, and each changing to a day of falling leaves halfway, as a child changing the sky at Home
    // and coming back would. The same round again must hold no more than it did the first time.
    for (let n = 0; n < 10; n++) {
      const sky: Atmosphere = n % 2 ? { timeOfDay: 'night', weather: 'rain' } : { timeOfDay: 'sunset', weather: 'clear' };
      const size = n % 2 ? LANDSCAPE : PORTRAIT;
      const stage = canopyStage(size, defaultLook, n % 2 ? 'starlight' : 'island', sky);
      let peak = 0;
      for (const { i } of playRound(stage, canopyLevels[n % 2 ? 5 : 0], n % 2 ? 2 : 1, size, newSeen(), { sky: f => (f > 900 ? { timeOfDay: 'day', weather: 'leaves' } : sky), seconds: 30 })) {
        if (i % 30) continue;
        watch(stage.world.scene);
        peak = Math.max(peak, live.geometries.size + live.materials.size + live.textures.size + live.instanced.size);
      }
      stage.dispose();
      expect(live.geometries.size, `geometries left after round ${n + 1}`).toBe(0);
      expect(live.materials.size, `materials left after round ${n + 1}`).toBe(0);
      expect(live.textures.size, `textures left after round ${n + 1}`).toBe(0);
      expect(live.instanced.size, `instanced meshes left after round ${n + 1}`).toBe(0);
      peaks.push(peak);
    }
    // Each round holds exactly what the same round held the first time: nothing grows from round to round.
    peaks.forEach((p, n) => expect(p, `round ${n + 1}`).toBe(peaks[n % 2]));
    report('ten rounds, live GPU objects at peak per round', JSON.stringify(peaks));
  }, SLOW);
});

describe("the math lesson's ride", () => {
  /** The lesson's pictures on the screens tests/flight-lesson-sum.test.ts tests, sized as the sheet sizes them, and the board's four sizes. */
  const PICTURES = [[320, 568], [375, 667], [390, 844], [402, 874], [744, 1133], [1133, 744], [667, 375], [667, 450], [844, 390], [874, 402]].map(([width, height]) => {
    const pic = lessonBox({ width, height, insets: { top: 0, bottom: 0 }, fontScale: 1 }, WIDE_LESSON);
    return [pic.width, pic.height] as const;
  });

  /** The lesson's stage as ShowMe.tsx builds it for Number Canopy with the ride (tests/flight-ride-lesson.test.tsx pins the options). */
  const lessonStage = (clearTop: number, outfit: OutfitId) => {
    const stage = new FlightStage({ world: 'w1', look: defaultLook, rings: createRaisedRingsSlot, ride: true, gliderDesign: flightGlider(outfit), raised: true });
    stage.setClearTop(clearTop);
    return stage;
  };

  /** Plays the lesson round on the real stage as ShowMe.tsx draws it (lowered by the framing's drop), yielding each frame. */
  function* playLesson(stage: FlightStage, w: number, h: number, drop: number, reduced: boolean) {
    const round = new CanopyLessonRound(canopyLesson());
    const rings: Rings = { x: 0, numbers: [0, 0, 0], heights: [0, 0, 0], chosen: null, result: null };
    const lowered: [number, number, number] = [0, 0, 0];
    const frames = reduced ? 1 : Math.ceil(canopyLesson().end / 240 / FRAME) + 2;
    if (reduced) round.seek(canopyLesson().still);
    for (let i = 0; i < frames; i++) {
      if (!reduced) round.advance(FRAME);
      const v = round.view();
      for (let k = 0; k < 3; k++) lowered[k] = v.rings.heights[k] - drop;
      Object.assign(rings, { x: v.rings.x, numbers: v.rings.numbers, heights: lowered, chosen: v.chosen, result: v.result ? { index: v.result.index, right: v.result.right, clock: v.result.seconds } : null });
      stage.setRings(rings);
      const drawn = round.run.stage(v);
      drawn.y = v.y - drop;
      stage.update(drawn, reduced ? 0 : FRAME, w, h, reduced);
      yield { v, rings };
    }
  }

  it('keeps every ring and the ride in the picture, below the sum, at every size tested, in the raised look', () => {
    const box = new Box3();
    for (const [w, h] of PICTURES) {
      const framing = lessonSumLayout({ width: w, height: h }, 1);
      const stage = lessonStage(framing.clearTop, 'explorer');
      expect(inside(stage).raised).not.toBeNull();
      let worst = Infinity;
      for (const { rings } of playLesson(stage, w, h, framing.drop, false)) {
        expect(inside(stage).raised!.active).toBe(true);
        for (const k of RINGS) {
          const x = rings.x * WORLD_H, y = rings.heights[k] * WORLD_H, reach = RING_REACH_H * WORLD_H;
          const top = toScreen(stage.world.camera, w, h, x, y + reach, 0), bottom = toScreen(stage.world.camera, w, h, x, y - reach, 0);
          const centre = toScreen(stage.world.camera, w, h, x, y, 0);
          // A ring on its way in may still be off to the right; once its centre is in the picture, all of it is, top to bottom.
          if (centre[0] < 0 || centre[0] > w) continue;
          const left = toScreen(stage.world.camera, w, h, x - reach, y, 0)[0], right = toScreen(stage.world.camera, w, h, x + reach, y, 0)[0];
          expect(bottom[1], `${w}x${h} ring ${k}: above the picture's foot`).toBeLessThanOrEqual(h);
          expect(top[1], `${w}x${h} ring ${k}: below the picture's top`).toBeGreaterThanOrEqual(0);
          // Never under the sum: clear of its box one way or the other (lessonSum.ts lowers the rings only where they pass under it).
          const sum = framing.sum, gap = Math.max(sum.x0 - right, left - sum.x1, top[1] - sum.y1, sum.y0 - bottom[1]);
          expect(gap, `${w}x${h} ring ${k}: clear of the sum`).toBeGreaterThan(0);
          worst = Math.min(worst, h - bottom[1], gap);
        }
        // The ride as drawn stays inside the picture, top to bottom.
        box.setFromObject(stage.world.ride!.root);
        const a = toScreen(stage.world.camera, w, h, box.min.x, box.max.y, 0), b = toScreen(stage.world.camera, w, h, box.max.x, box.min.y, 0);
        expect(a[1], `${w}x${h}: the ride below the top`).toBeGreaterThanOrEqual(0);
        expect(b[1], `${w}x${h}: the ride above the foot`).toBeLessThanOrEqual(h);
      }
      report('lesson', `${w}x${h}`, 'least room round a ring, to the foot or the sum (px)', worst.toFixed(1));
      stage.dispose();
    }
  }, SLOW);

  it("with Reduce Motion, the still shows the ride waiting in front of the rings, at the chosen height, in the raised look", () => {
    for (const [w, h] of PICTURES) {
      // ShowMe.tsx frames the still for the sum at its largest, whatever the text size.
      const framing = lessonSumLayout({ width: w, height: h }, LESSON_SUM.maxScale);
      const stage = lessonStage(framing.clearTop, 'island');
      for (const { v, rings } of playLesson(stage, w, h, framing.drop, true)) {
        expect(v.phase).toBe('wait');
        expect(v.x).toBeCloseTo(hoverX(v.index), 9);
        const p = stage.world.riderPlacementNow;
        expect(p.worldX + RIDER_BOX.front, `${w}x${h}: in front of the rings`).toBeLessThan((rings.x - RING_OUTER_H) * WORLD_H);
        expect(inside(stage).raised!.active).toBe(true);
        expect(inside(stage).raised!.shafts.count).toBe(0);
        // Every ring on screen, top to bottom.
        for (const k of RINGS) {
          const c = toScreen(stage.world.camera, w, h, rings.x * WORLD_H, rings.heights[k] * WORLD_H, 0);
          expect(c[0]).toBeGreaterThan(0);
          expect(c[0]).toBeLessThan(w);
          expect(toScreen(stage.world.camera, w, h, rings.x * WORLD_H, (rings.heights[k] - RING_REACH_H) * WORLD_H, 0)[1]).toBeLessThanOrEqual(h);
        }
      }
      stage.dispose();
    }
  });
});

function riderTriangles(look: IslanderLook): number {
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
}

/** The heaviest Islander a child can choose, one category at a time (as tests/flight-raised-forest.test.ts). */
let heaviest: IslanderLook | null = null;
function heaviestLook(): IslanderLook {
  if (heaviest) return heaviest;
  let look: IslanderLook = { ...defaultLook };
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0];
    let most = -1;
    for (const option of options) {
      const t = riderTriangles({ ...look, [key]: option });
      if (t > most) {
        most = t;
        best = option;
      }
    }
    look = { ...look, [key]: best };
  };
  pick('outfit', outfits);
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('accessory', accessories);
  return (heaviest = look);
}

/** The measured numbers, for the PR (vitest keeps console output quiet in this repo). */
function report(...parts: unknown[]) {
  process.stderr.write(`[canopy ride] ${parts.map(p => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ')}\n`);
}
