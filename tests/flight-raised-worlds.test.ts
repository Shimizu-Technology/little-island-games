/**
 * #465 (spec amendment 2, "The look"), part one: the raised forest in Worlds 2 to 6, on the scene seam (building,
 * updating and freeing the forest without a screen). World 1's own checks are tests/flight-raised-forest.test.ts;
 * these hold every other world to the same rules.
 *
 * Worlds 2 to 6 show the raised look when they are in RIDE_LOOK, and the app ships every mode in it (step 2;
 * tests/flight-ride-switch.test.ts pins it). Each test here that needs the switch still sets it for itself (`stepTwo`,
 * or `stepOne` for the look checkpoint's World 1 and Endless) and puts the shipped set back after.
 *
 * - Each world has its own raised look, in its own palette and idea, under the same light rules as World 1.
 * - Over real bot flights of each world's moving and breathing levels, the drawn trunk edges stay within 1% of H of
 *   the counted ones, and every fringe moves with its opening, at most 0.02 H into it and its skirt at most 0.04 H
 *   past the trunk, at every phase; the canopy stays above the clouds and the undergrowth below the leaf line.
 * - Gusts, wind streaks and the tailwind draw exactly as without the look.
 * - The rider stays readable in every world's light under every Home sky; Reduce Motion follows the spec.
 * - Endless at step 2 travels through every world's scenery, each prepared ahead and swapped in whole.
 * - Every world stays inside the drawing limits at four sizes, a 2-minute Endless run is reported, and ten flights
 *   in a row grow nothing.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { BufferGeometry, Color, Matrix4, Vector3, type InstancedMesh, type Light, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import type { Atmosphere } from '../src/atmosphere/palette';
import { accessories, builds, defaultLook, hairStyles, hats, outfits, skinTones, type IslanderLook } from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { flightLevel, FLYING_WORLDS, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { ENDLESS_SCENERY_TREES, FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { RIDE_LOOK } from '../src/arcade/games/fruit-bat-flight/play/switch';
import { endlessScenery } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { ridesTavi } from '../src/arcade/games/fruit-bat-flight/play/rideLook';
import { FLIGHT_GLIDERS, flightGlider } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import { buildRide } from '../src/arcade/games/fruit-bat-flight/three/ride';
import type { GliderDesign } from '../src/arcade/games/fruit-bat-flight/three/glider';
import { FLIGHT_LOOKS, FlightWorld, resolveFlightLook, WORLD_H, type FlightFruitData, type FlightSceneFrame, type FlightTreeData } from '../src/arcade/games/fruit-bat-flight/three';
import { SUNSET_FOREST_RAISED, type FlightWorldLook, type RaisedForestLook } from '../src/arcade/games/fruit-bat-flight/three/look';
import { FLICK_SECONDS, FRINGE_LIMIT_H, SKIRT_LIMIT_H, type RaisedForest } from '../src/arcade/games/fruit-bat-flight/three/raisedForest';
import { createFlightEffectsSlot } from '../src/arcade/games/fruit-bat-flight/three/effects';
import { TAVI_COLOURS } from '../src/arcade/games/fruit-bat-flight/three/taviLook';
import { toScreen } from './helpers/ride';
import { wantsTap } from './helpers/flight';

/*
 * Today's side of the "as today" checks below: what the world drew without the raised look, worked out at ae202802
 * (p1.13's merge, build 34) from the old scene while it could still be built, and written in. Each is rounded up in
 * its sixth decimal, so no bar is lower than it was. The scene they measured is gone (p1.13b): never recompute them.
 */
/** Each world's lights today under each time of day (the weather never changes them): a camera-facing face, and key to fill. */
const TODAY_LIGHT = {
  w2: { day: { front: 2.602558, contrast: 2.69238 }, sunset: { front: 2.14169, contrast: 2.612003 }, night: { front: 2.246724, contrast: 2.598983 } },
  w3: { day: { front: 2.579337, contrast: 2.899355 }, sunset: { front: 2.184654, contrast: 2.640695 }, night: { front: 2.06277, contrast: 2.596983 } },
  w4: { day: { front: 2.634891, contrast: 2.797211 }, sunset: { front: 2.18726, contrast: 2.638338 }, night: { front: 2.190067, contrast: 2.613481 } },
  w5: { day: { front: 2.557283, contrast: 2.894211 }, sunset: { front: 2.21507, contrast: 2.577595 }, night: { front: 2.040245, contrast: 2.538338 } },
  w6: { day: { front: 2.501615, contrast: 2.788527 }, sunset: { front: 2.049173, contrast: 2.598785 }, night: { front: 2.094288, contrast: 2.594025 } },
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
/**
 * The wind streaks and tailwind dashes each windy level drew without the raised look, every fifth frame of the bot's
 * flight: a sha256 over each frame's number, batch, count, visibility and instance matrices.
 */
const TODAY_WIND = {
  'w4-1': '7ba91ab2f3d38342a6c8db79e369f1a5a2fe57045cb6168299ee40f0a2d3c5e6',
  'w4-8': 'c12ad0bc6b0dfbb1eaa5e80f32068008dc2e047f6f49d22b76186975dcfab74b',
  'w5-8': 'f2138b73fbd9944d0719b042e3ebb3b6e428e126b82b89ab0b3a2e60ed867497',
  'w6-1': 'bbd04e75c16d751c2242382feb9b9b13673b2ecbba2a0dc21827b03db2952d6c',
  'w6-8': 'cfe290efdd96c6f153d042d92f82ab12765a4537f4f6b71b26881148dcbb39ce',
} as const;
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
/** Worlds 2 to 6: the worlds this ticket raises. */
const RAISED_WORLDS = FLYING_WORLDS.filter(w => w !== 'w1');
/** Every mode by id: step 2 of the off switch puts each in both sets. */
const ALL_MODES = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'] as const;
const SLOW = process.env.LITTLE_ISLAND_SLOW_HOST === '1';
const LONG = SLOW ? 1_800_000 : 600_000;

/** The brief's four sizes, with the header's share of the top the board clears (Board.tsx `clearShare`). */
const SIZES = [
  { label: '390x844 phone portrait', w: 390, h: 844, clear: 0.24 },
  { label: '844x390 phone landscape', w: 844, h: 390, clear: 0.16 },
  { label: '1133x744 iPad mini landscape', w: 1133, h: 744, clear: 0.11 },
  { label: '744x1133 iPad mini portrait', w: 744, h: 1133, clear: 0.14 },
] as const;

/** Step 2, held for one test: every mode in RIDE_LOOK. The shipped set comes back after. */
function stepTwo<T>(fn: () => T): T {
  return withModes(ALL_MODES, fn);
}
/** The look checkpoint: only World 1 and Endless in RIDE_LOOK, until `fn` returns. */
function stepOne<T>(fn: () => T): T {
  return withModes(['w1', 'endless'], fn);
}
function withModes<T>(modes: readonly string[], fn: () => T): T {
  const sets = [RIDE_LOOK] as Set<string>[];
  const before = sets.map(s => [...s]);
  for (const s of sets) {
    s.clear();
    for (const m of modes) s.add(m);
  }
  try {
    return fn();
  } finally {
    sets.forEach((s, i) => {
      s.clear();
      for (const m of before[i]) s.add(m);
    });
  }
}

type Batch = { mesh: InstancedMesh };
type Layer = Pick<RaisedForest, 'flicksStarted' | 'flickAge' | 'rim' | 'root' | 'active'> & {
  canopy: InstancedMesh[];
  ferns: InstancedMesh;
  bushes: InstancedMesh;
  fringeLow: InstancedMesh;
  fringeHigh: InstancedMesh;
  skirtR: InstancedMesh;
  skirtL: InstancedMesh;
  shafts: InstancedMesh;
  glows: InstancedMesh;
  twinkles: InstancedMesh;
  sparks: InstancedMesh;
  puffs: InstancedMesh;
  veils: Mesh;
};
type Inside = {
  raised: Layer | null;
  trunks: { lit: Batch; ink: Batch }[];
  sunLight: Light;
  hemiLight: Light & { groundColor: Color };
  ambientLight: Light;
  windStreaks: Batch;
  tailwindStreaks: Batch;
  pending: { id: string; steps: unknown[]; next: number } | null;
};
const inside = (w: FlightWorld) => w as unknown as Inside;
const layer = (w: FlightWorld) => inside(w).raised!;

/** A level's flight flown by the test pilot (it aims for each opening's middle), from each hover too. */
function* botFlight(level: FlightLevel | 'endless', frames: number, seed = 3, helper = false) {
  const run = new FlightRun(level, seed, helper);
  run.configure({ active: true, helper, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  for (let i = 0; i < frames && !run.result(); i++) {
    const v = run.view();
    if (v.phase === 'start' || v.phase === 'hover' || v.phase === 'ready' || (v.phase === 'fly' && wantsTap(v))) run.tap();
    run.step(FRAME);
    yield run;
  }
}

/**
 * One drawn frame after the run has stepped, as the board draws it (play/frame.ts `drawFlightFrame`): the view, the
 * moments, Tavi's cheers and Dawn Canopy's tailwind.
 */
function draw(stage: FlightStage, run: FlightRun, width: number, height: number, sky?: Atmosphere) {
  stage.update(run.view(), FRAME, width, height, false, sky, run.moments, run.cheers, run.tailwind());
}

/** As the board builds a level's stage (Board.tsx): its world, raised when RIDE_LOOK holds it. */
const levelStage = (level: FlightLevel, look: IslanderLook = defaultLook) =>
  new FlightStage({ world: level.world, look, gliderDesign: flightGlider('island'), raised: RIDE_LOOK.has(level.world) });
/** As the board builds Endless's stage: the switched-on worlds' scenery, raised when RIDE_LOOK holds 'endless'. */
const endlessStage = (look: IslanderLook = defaultLook) => {
  const scenery = endlessScenery();
  return new FlightStage({ world: scenery[0], scenery, look, gliderDesign: flightGlider('island'), raised: RIDE_LOOK.has('endless') });
};

const _v = new Vector3();
const _m = new Matrix4();

/** Every vertex of an instanced mesh's live instances, projected: x and y in H across the screen (y up from the bottom). */
function projectedInstances(mesh: InstancedMesh, world: FlightWorld, each: (i: number, xH: number, yH: number) => void): void {
  const view = world.currentView;
  const pos = mesh.geometry.getAttribute('position');
  if (!pos) return;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, _m);
    for (let j = 0; j < pos.count; j++) {
      _v.fromBufferAttribute(pos, j).applyMatrix4(_m).project(world.camera);
      each(i, ((_v.x + 1) / 2) * view.visibleWidthH, ((_v.y + 1) / 2) * view.visibleHeightH);
    }
  }
}

/** A playfield point (H) projected the same way as `projectedInstances`. */
function projectedPoint(world: FlightWorld, xH: number, yH: number): { x: number; y: number } {
  const view = world.currentView;
  _v.set(xH * WORLD_H, yH * WORLD_H, 0).project(world.camera);
  return { x: ((_v.x + 1) / 2) * view.visibleWidthH, y: ((_v.y + 1) / 2) * view.visibleHeightH };
}

/**
 * How far each fringe reaches past its own trunk (H), as drawn: its collar and its skirt sideways past the trunk's
 * counted sides, and every part up (lower edge) or down (upper edge) into the opening. Each collar must sit on the
 * axis of a tree at this frame's opening edge, each skirt spray on a trunk's side there: a fringe that lagged its
 * moving or breathing opening by even 1e-5 H is matched to no tree and fails.
 */
function fringeOverreach(world: FlightWorld, trees: readonly FlightTreeData[]): { side: number; skirtSide: number; into: number; count: number; skirts: number } {
  const L = layer(world);
  const out = { side: 0, skirtSide: 0, into: 0, count: 0, skirts: 0 };
  const edgeY = (tr: FlightTreeData, upper: boolean) => (upper ? tr.openingY + tr.openingHeight / 2 : tr.openingY - tr.openingHeight / 2);
  for (const [mesh, kind] of [[L.fringeLow, 'low'], [L.fringeHigh, 'high'], [L.skirtR, 'skirt'], [L.skirtL, 'skirt']] as const) {
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, _m);
      const wx = _m.elements[12] / WORLD_H,
        wy = _m.elements[13] / WORLD_H;
      const upper = kind === 'high' || (kind === 'skirt' && _m.elements[5] < 0);
      const onEdge = (tr: FlightTreeData) => Math.abs(edgeY(tr, upper) - wy) < 1e-5;
      const t =
        kind === 'skirt'
          ? trees.find(tr => onEdge(tr) && Math.min(Math.abs(tr.x - tr.width / 2 - wx), Math.abs(tr.x + tr.width / 2 - wx)) < 1e-5)
          : trees.find(tr => onEdge(tr) && Math.abs(tr.x - wx) < 1e-5);
      expect(t, `every ${kind === 'skirt' ? 'skirt' : 'fringe'} sits on this frame's opening edge`).toBeTruthy();
      const left = projectedPoint(world, t!.x - t!.width / 2, wy).x,
        right = projectedPoint(world, t!.x + t!.width / 2, wy).x,
        edge = projectedPoint(world, t!.x, wy).y;
      if (kind === 'skirt') out.skirts++;
      else out.count++;
      for (let j = 0; j < pos.count; j++) {
        _v.fromBufferAttribute(pos, j).applyMatrix4(_m).project(world.camera);
        const x = ((_v.x + 1) / 2) * world.currentView.visibleWidthH,
          y = ((_v.y + 1) / 2) * world.currentView.visibleHeightH;
        if (kind === 'skirt') out.skirtSide = Math.max(out.skirtSide, left - x, x - right);
        else out.side = Math.max(out.side, left - x, x - right);
        out.into = Math.max(out.into, upper ? edge - y : y - edge);
      }
    }
  }
  return out;
}

/** The trunks as drawn against the counted trees: the worst side and opening-edge difference (H). */
function trunkError(world: FlightWorld, trees: readonly FlightTreeData[]): { side: number; edge: number } {
  const worst = { side: 0, edge: 0 };
  for (const t of inside(world).trunks) {
    for (const mesh of [t.lit.mesh, t.ink.mesh]) {
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, _m);
        const upper = _m.elements[5] < 0;
        const wx = _m.elements[12] / WORLD_H,
          wy = _m.elements[13] / WORLD_H;
        const tree = trees.find(tr => Math.abs(tr.x - wx) < 1e-5)!;
        const left = projectedPoint(world, tree.x - tree.width / 2, tree.openingY).x,
          right = projectedPoint(world, tree.x + tree.width / 2, tree.openingY).x,
          edge = projectedPoint(world, tree.x, wy).y;
        let minX = Infinity,
          maxX = -Infinity,
          rim = upper ? Infinity : -Infinity;
        for (let j = 0; j < pos.count; j++) {
          _v.fromBufferAttribute(pos, j).applyMatrix4(_m).project(world.camera);
          const x = ((_v.x + 1) / 2) * world.currentView.visibleWidthH,
            y = ((_v.y + 1) / 2) * world.currentView.visibleHeightH;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          rim = upper ? Math.min(rim, y) : Math.max(rim, y);
        }
        worst.side = Math.max(worst.side, Math.abs(minX - left), Math.abs(maxX - right));
        worst.edge = Math.max(worst.edge, Math.abs(rim - edge));
      }
    }
  }
  return worst;
}

function sceneFrame(over: Partial<FlightSceneFrame> & Pick<FlightSceneFrame, 'trees'>): FlightSceneFrame {
  return { islander: { x: 1, y: 0.5, secondsSinceLift: 0.3, hovering: false }, fruit: [], width: 390, height: 844, clock: 1, reducedMotion: false, ...over };
}

/* Colour science, as tests/flight-worlds-look.test.ts: CIE L*a*b* from sRGB hex, and the plain (CIE76) difference. */
function lab(c: Color): [number, number, number] {
  const { r, g, b } = c.clone().convertLinearToSRGB();
  const lin = (u: number) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE = (a: Color | string, b: Color | string) => {
  const [p, q] = [lab(new Color(a)), lab(new Color(b))];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

/** A raised look's leaf and flower tones: canopy, vine, bushes, ferns, fringes, the trunk's vine and moss. */
const leafTones = (R: RaisedForestLook) => [...R.canopy, R.vine, ...R.bush, ...R.fern, ...R.fringe, ...R.trunkVine, R.trunkMoss];
/** A world's own colours today (p2.07): its crowns, cuffs, leaf floor, moss, fern and floor flowers. */
const ownTones = (L: FlightWorldLook) => [...L.crown, L.cuffLight, L.cuffMid, L.cuffDeep, L.cuffShade, ...L.floor.flat(), L.moss, L.fern, L.floorFlower, L.floorFlowerCore];
/** How close a raised tone must be to one of its world's own colours (CIE76): a shade of it, not another world's. */
const OWN_TONE = 14;

describe('each of Worlds 2 to 6 has its own raised look', () => {
  it('in its own palette: every leaf and flower tone is a shade of the world\'s own colours, never Sunset Forest\'s, and no two worlds share one', () => {
    const report: Record<string, string> = {};
    const seen = new Map<RaisedForestLook, string>([[SUNSET_FOREST_RAISED, 'w1']]);
    for (const w of RAISED_WORLDS) {
      const L = FLIGHT_LOOKS[w]!;
      const R = L.raised;
      expect(R, `${L.name} has a raised look`).toBeTruthy();
      expect(seen.get(R!), `${L.name} shares its raised look with ${seen.get(R!)}`).toBeUndefined();
      seen.set(R!, w);
      const own = ownTones(L);
      const sunset = [...leafTones(SUNSET_FOREST_RAISED), SUNSET_FOREST_RAISED.fringeFlower, SUNSET_FOREST_RAISED.fringeFlowerCore];
      let worst = 0;
      for (const tone of [...leafTones(R!), R!.fringeFlower, R!.fringeFlowerCore]) {
        const d = Math.min(...own.map(o => deltaE(tone, o)));
        worst = Math.max(worst, d);
        expect(d, `${L.name}: ${tone} is a shade of its own colours`).toBeLessThanOrEqual(OWN_TONE);
        // Nearer its own world's colours than any of Sunset Forest's raised tones: never one of World 1's leaves.
        expect(d, `${L.name}: ${tone} is its own, not Sunset Forest's`).toBeLessThan(Math.min(...sunset.map(o => deltaE(tone, o))));
      }
      // Its leaves as a whole sit nearer its own colours than Sunset Forest's raised leaves do.
      const nearOwn = (tones: readonly string[]) => tones.reduce((s, t) => s + Math.min(...own.map(o => deltaE(t, o))), 0) / tones.length;
      expect(nearOwn(leafTones(R!)), `${L.name}: its own leaves, not Sunset Forest's`).toBeLessThan(nearOwn(leafTones(SUNSET_FOREST_RAISED)));
      report[w] = `worst ${worst.toFixed(1)}, mean ${nearOwn(leafTones(R!)).toFixed(1)} (Sunset Forest's leaves ${nearOwn(leafTones(SUNSET_FOREST_RAISED)).toFixed(1)})`;
    }
    console.log('raised leaf tones against each world\'s own colours (CIE76)', report);
  });

  it('keeps its own idea: Dawn Canopy\'s scarlet blooms in its canopy and fringes, Firefly Grove\'s glow in its flowers, each sky\'s haze from its own sky', () => {
    const scarlet = FLIGHT_LOOKS.w6!.cuffMid;
    const R6 = FLIGHT_LOOKS.w6!.raised!;
    expect(Math.min(...R6.fringe.map(t => deltaE(t, scarlet))), 'Dawn Canopy fringes bloom scarlet').toBeLessThan(OWN_TONE);
    expect(deltaE(R6.canopy[2], scarlet), 'Dawn Canopy\'s lit canopy tips bloom scarlet').toBeLessThan(OWN_TONE);
    expect(FLIGHT_LOOKS.w3!.raised!.fringeFlower, 'Firefly Grove\'s flowers glow like its fireflies').toBe(FLIGHT_LOOKS.w3!.floorFlower);
    for (const w of RAISED_WORLDS) {
      const L = FLIGHT_LOOKS[w]!;
      for (const t of timesOfDay) {
        const S = L.skies[t],
          H = L.raised!.skies[t];
        // The haze is the world's own air: close to its own fog and far-land haze, nearer them than Sunset Forest's haze is.
        const own = [S.fogColor, S.ridgeFarHaze, S.ridgeNearHaze, S.skyHorizon, S.skyMid];
        const d = Math.min(...own.map(o => deltaE(H.haze, o)));
        expect(d, `${L.name} ${t}: haze ${H.haze} from its own sky`).toBeLessThanOrEqual(OWN_TONE);
        expect(d, `${L.name} ${t}: not Sunset Forest's haze`).toBeLessThan(Math.min(...own.map(o => deltaE(SUNSET_FOREST_RAISED.skies[t].haze, o))) + 1e-9);
      }
    }
  });

  it('follows World 1\'s light rules under every Home sky: a warm key with a rim, soft haze, no light shafts at night, and golden fruit glowing gold', () => {
    for (const w of RAISED_WORLDS) {
      const R = FLIGHT_LOOKS[w]!.raised!;
      for (const t of timesOfDay) {
        const S = R.skies[t],
          W1 = SUNSET_FOREST_RAISED.skies[t];
        const key = new Color(S.key);
        if (t !== 'night') expect(key.r, `${w} ${t}: a warm key`).toBeGreaterThan(key.b);
        expect(S.rimIntensity, `${w} ${t}: a rim light`).toBeGreaterThan(0);
        expect(Math.max(...S.hazeStrength), `${w} ${t}: haze stays soft`).toBeLessThanOrEqual(0.55);
        expect(S.hazeStrength[0], `${w} ${t}: the haze thickens with distance`).toBeGreaterThan(S.hazeStrength[2]);
        if (t === 'night') expect(S.shaftStrength, `${w} night: no light shafts`).toBe(0);
        else expect(S.shaftStrength, `${w} ${t}: light shafts`).toBeGreaterThan(0);
        expect(S.fruitGlow, `${w} ${t}: the same golden glow as World 1`).toBe(W1.fruitGlow);
        expect(S.fruitGlowStrength).toBe(W1.fruitGlowStrength);
      }
    }
  });

  it('lights trees, fruit and the rider nearly as brightly as the world today under every Home sky, with more shading, and every weather shown', () => {
    const light = (world: FlightWorld) => {
      const w = inside(world);
      const lum = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      const toKey = w.sunLight.position.clone().normalize();
      const key = lum(w.sunLight.color.clone().multiplyScalar(w.sunLight.intensity));
      const fill = lum(w.hemiLight.color.clone().lerp(w.hemiLight.groundColor, 0.5).multiplyScalar(w.hemiLight.intensity)) + w.ambientLight.intensity;
      const front = key * Math.max(0, toKey.z) + fill;
      return { front, contrast: front / fill };
    };
    const report: Record<string, string> = {};
    for (const w of RAISED_WORLDS) {
      for (const timeOfDay of timesOfDay) {
        for (const weather of weatherKinds) {
          const atmosphere = { timeOfDay, weather };
          const raised = new FlightWorld(w, defaultLook, { raised: true, atmosphere });
          const today = new FlightWorld(w, defaultLook, { atmosphere });
          for (const x of [raised, today]) x.update(sceneFrame({ trees: [], atmosphere, clock: 3 }), FRAME);
          const r = light(raised),
            t = TODAY_LIGHT[w][timeOfDay],
            was = light(today);
          asToday(was.front, t.front, `${w} ${timeOfDay} ${weather} front`);
          asToday(was.contrast, t.contrast, `${w} ${timeOfDay} ${weather} contrast`);
          expect(layer(raised).active, `${w}: the raised look is drawn`).toBe(true);
          expect(r.front, `${w} ${timeOfDay} ${weather}: nearly as bright`).toBeGreaterThanOrEqual(t.front * 0.85);
          expect(r.contrast, `${w} ${timeOfDay} ${weather}: more shading`).toBeGreaterThan(t.contrast);
          expect(layer(raised).rim.intensity, `${w} ${timeOfDay} rim light`).toBeGreaterThan(0);
          const shown = (x: FlightWorld) => ['weatherLeaves', 'weatherSnow', 'weatherRain', 'weatherFireflies'].map(k => (x as unknown as Record<string, Batch>)[k].mesh.count);
          expect(shown(today)).toEqual(TODAY_WEATHER[weather]);
          expect(shown(raised)).toEqual(TODAY_WEATHER[weather]);
          if (weather === weatherKinds[0]) report[`${w} ${timeOfDay}`] = `front ${r.front.toFixed(2)} (today ${t.front.toFixed(2)}), contrast ${r.contrast.toFixed(2)} (today ${t.contrast.toFixed(2)})`;
          raised.dispose();
          today.dispose();
        }
      }
    }
    console.log('raised light per world and sky', report);
  });
});

describe('step 2: every world rides Tavi through its own raised forest', () => {
  it('as shipped (step 2), Worlds 2 to 6 ride Tavi through their own raised forest, and Endless passes through all six', () => {
    for (const w of RAISED_WORLDS) {
      expect(RIDE_LOOK.has(w), w).toBe(true);
      expect(ridesTavi({ world: w }), w).toBe(true);
      const stage = levelStage(flightLevel(`${w}-1`)!);
      expect(inside(stage.world).raised, `${w} as shipped`).not.toBeNull();
      stage.dispose();
    }
    expect(endlessScenery(), 'Endless passes through all six worlds as shipped').toEqual(['w1', ...RAISED_WORLDS]);
  });

  it('with only World 1 and Endless riding, Worlds 2 to 6 keep the forest that isn\'t raised, and no ride', () => {
    stepOne(() => {
      for (const w of RAISED_WORLDS) {
        expect(RIDE_LOOK.has(w), w).toBe(false);
        expect(ridesTavi({ world: w }), w).toBe(false);
        const stage = levelStage(flightLevel(`${w}-1`)!);
        expect(inside(stage.world).raised, `${w} at the look checkpoint`).toBeNull();
        stage.dispose();
      }
    });
  });

  it('with the look off, a world\'s raised data changes nothing: drawn with raised off, each world equals itself with its raised look taken away, under every Home sky', () => {
    const looks = FLIGHT_LOOKS as Record<string, FlightWorldLook>;
    const lights = (w: FlightWorld) => {
      const out: string[] = [];
      w.scene.traverse(o => {
        const l = o as Light & { groundColor?: Color };
        if (l.isLight) out.push(`${l.type} ${l.color.getHexString()} ${l.groundColor?.getHexString() ?? ''} ${l.intensity} ${l.position.toArray().join(',')} ${l.visible}`);
      });
      return out;
    };
    const trees: FlightTreeData[] = [{ x: 1.3, width: 0.08, openingY: 0.5, openingHeight: 0.3 }];
    for (const id of RAISED_WORLDS)
      for (const timeOfDay of timesOfDay) {
        const atmosphere = { timeOfDay, weather: 'clear' } as const;
        const shipped = new FlightWorld(id, defaultLook, { atmosphere });
        const real = looks[id];
        looks[id] = { ...real, raised: undefined };
        let bare: FlightWorld;
        try {
          bare = new FlightWorld(id, defaultLook, { atmosphere });
        } finally {
          looks[id] = real;
        }
        for (const w of [shipped, bare]) w.update(sceneFrame({ trees, atmosphere, clock: 2 }), FRAME);
        expect(inside(shipped).raised, `${id} ${timeOfDay}`).toBeNull();
        expect(shipped.measureFrameStats(), `${id} ${timeOfDay}`).toEqual(bare.measureFrameStats());
        expect(lights(shipped), `${id} ${timeOfDay}`).toEqual(lights(bare));
        shipped.dispose();
        bare.dispose();
      }
  });

  it('at step 2, every level of Worlds 2 to 6 builds the raised look in its own world, with the ride', () => {
    stepTwo(() => {
      for (const w of RAISED_WORLDS) {
        expect(ridesTavi({ world: w }), w).toBe(true);
        for (const n of [1, 8]) {
          const stage = levelStage(flightLevel(`${w}-${n}`)!);
          const trees: FlightTreeData[] = [{ x: 1.3, width: 0.08, openingY: 0.5, openingHeight: 0.3 }];
          stage.world.update(sceneFrame({ trees, fruit: [{ x: 1.3, y: 0.5, kind: 'golden' }], clock: 2 }), FRAME);
          const L = layer(stage.world);
          expect(stage.world.ride, `${w}-${n} rides Tavi`).not.toBeNull();
          expect(L.active && L.root.visible, `${w}-${n} draws its raised look`).toBe(true);
          expect(stage.world.look.raised, `${w}-${n} in its own palette`).toBe(FLIGHT_LOOKS[w]!.raised);
          expect(L.fringeLow.count + L.fringeHigh.count, `${w}-${n} fringes`).toBe(2);
          expect(L.glows.count, `${w}-${n} golden fruit glows`).toBe(1);
          expect(L.canopy[0].count + L.canopy[1].count, `${w}-${n} canopy`).toBeGreaterThan(0);
          stage.dispose();
        }
      }
    });
  });
});

/** Each world's moving and breathing levels: its first and its last, where its own idea is strongest. */
const FLOWN = RAISED_WORLDS.flatMap(w => [1, 8].map(n => flightLevel(`${w}-${n}`)!));

describe('fringes on moving and breathing openings, over real bot flights', () => {
  it.each(RAISED_WORLDS)('%s: trunk edges within 1% of H, every fringe moving with its opening, at most 0.02 H into it and its skirt at most 0.04 H past the trunk, at every phase', w => {
    const worst = { side: 0, edge: 0, fringeSide: 0, skirtSide: 0, fringeInto: 0, fringes: 0, flicked: 0, moved: 0, breathed: 0 };
    stepTwo(() => {
      for (const size of [SIZES[0], SIZES[1], SIZES[2]]) {
        for (const level of FLOWN.filter(l => l.world === w)) {
          const stage = levelStage(level);
          stage.setClearTop(size.clear);
          const first = new Map<number, { mid: number; open: number }>();
          const seen = new Set<number>();
          let frame = 0,
            flickFrame = -1e9,
            started = 0;
          for (const run of botFlight(level, 60 * 90)) {
            const v = run.view();
            draw(stage, run, size.w, size.h);
            for (const t of v.trees) {
              seen.add(t.index);
              const f = first.get(t.index);
              if (!f) first.set(t.index, { mid: t.mid, open: t.open });
              else {
                worst.moved = Math.max(worst.moved, Math.abs(t.mid - f.mid));
                worst.breathed = Math.max(worst.breathed, Math.abs(t.open - f.open));
              }
            }
            if (layer(stage.world).flicksStarted !== started) {
              started = layer(stage.world).flicksStarted;
              flickFrame = frame;
            }
            // Every frame while a fringe flicks (its widest moments), else every seventh, so openings are caught at many phases.
            const flicking = frame - flickFrame <= FLICK_SECONDS * 60 + 1;
            if (frame++ % 7 && !flicking) continue;
            const trees = v.trees.map(t => ({ x: t.x, width: t.width, openingY: t.mid, openingHeight: t.open }));
            const e = trunkError(stage.world, trees);
            const f = fringeOverreach(stage.world, trees);
            const tag = `${size.label} ${level.id} frame ${frame}`;
            expect(e.side, `${tag} trunk side`).toBeLessThan(0.01);
            expect(e.edge, `${tag} opening edge`).toBeLessThan(0.01);
            expect(f.side, `${tag} collar past the trunk's side`).toBeLessThanOrEqual(FRINGE_LIMIT_H);
            expect(f.skirtSide, `${tag} skirt past the trunk's side`).toBeLessThanOrEqual(SKIRT_LIMIT_H);
            expect(f.into, `${tag} fringe into the opening`).toBeLessThanOrEqual(FRINGE_LIMIT_H);
            expect(f.skirts, `${tag} a skirt spray each side of each edge`).toBe(f.count * 2);
            worst.side = Math.max(worst.side, e.side);
            worst.edge = Math.max(worst.edge, e.edge);
            worst.fringeSide = Math.max(worst.fringeSide, f.side);
            worst.skirtSide = Math.max(worst.skirtSide, f.skirtSide);
            worst.fringeInto = Math.max(worst.fringeInto, f.into);
            worst.fringes += f.count;
          }
          worst.flicked += layer(stage.world).flicksStarted;
          expect(seen.size, `${size.label} ${level.id} serves its trees`).toBeGreaterThanOrEqual(12);
          stage.dispose();
        }
      }
    });
    // The openings really moved (Firefly Grove on) and breathed (Rainforest Falls on) under the fringes.
    if (w !== 'w2') expect(worst.moved, `${w} openings drift`).toBeGreaterThan(0.015);
    if (w === 'w5' || w === 'w6') expect(worst.breathed, `${w} openings breathe`).toBeGreaterThan(0.005);
    expect(worst.fringes).toBeGreaterThan(100);
    console.log(`${w} raised: worst drawn-versus-counted (H), fringes checked, flicks, and how far openings moved and breathed (H)`, worst);
  }, LONG);

  it('keeps every world\'s canopy and its vines above the cloud layer and its bushes and ferns below the leaf line, as drawn, at every size', () => {
    const trees: FlightTreeData[] = Array.from({ length: 30 }, (_, i) => ({ x: -1 + i * 0.3, width: 0.09, openingY: 0.25 + (i % 6) * 0.1, openingHeight: 0.3 }));
    const report: Record<string, string> = {};
    for (const w of RAISED_WORLDS) {
      for (const size of [...SIZES, { label: 'widest', w: 1366, h: 600, clear: 0.11 }]) {
        const world = new FlightWorld(w, defaultLook, { raised: true });
        let canopyLowest = Infinity,
          undergrowthHighest = -Infinity,
          drawn = 0;
        for (let s = 0; s < 30; s++) {
          world.update(sceneFrame({ islander: { x: 0.5 + s * 0.11, y: 0.5, secondsSinceLift: 0.3, hovering: false }, trees, width: size.w, height: size.h, clearTop: size.clear, clock: 2 + s * 0.37 }), FRAME);
          const L = layer(world);
          const cloud = projectedPoint(world, 0, 1).y,
            leaves = projectedPoint(world, 0, 0).y;
          for (const mesh of L.canopy) {
            drawn += mesh.count;
            projectedInstances(mesh, world, (_i, _x, y) => (canopyLowest = Math.min(canopyLowest, y - cloud)));
          }
          for (const mesh of [L.ferns, L.bushes]) {
            drawn += mesh.count;
            projectedInstances(mesh, world, (_i, _x, y) => (undergrowthHighest = Math.max(undergrowthHighest, y - leaves)));
          }
        }
        expect(drawn, `${w} ${size.label} drawn`).toBeGreaterThan(0);
        expect(canopyLowest, `${w} ${size.label}: canopy above the cloud layer`).toBeGreaterThan(0);
        expect(undergrowthHighest, `${w} ${size.label}: undergrowth below the leaf line`).toBeLessThan(0);
        report[`${w} ${size.label}`] = `canopy +${canopyLowest.toFixed(3)} H, undergrowth ${undergrowthHighest.toFixed(3)} H`;
        world.dispose();
      }
    }
    console.log('canopy lowest above the cloud line and undergrowth highest above the leaf line, as drawn', report);
  });
});

describe('gusts, wind streaks and the tailwind still read clearly', () => {
  it('draw exactly as without the raised look, frame by frame, over real bot flights of every world with wind', () => {
    const report: Record<string, { streakFrames: number; tailwindFrames: number }> = {};
    stepTwo(() => {
      // Trade Wind Ridge brings gusts; Rainforest Falls keeps them; Dawn Canopy adds the tailwind.
      for (const id of ['w4-1', 'w4-8', 'w5-8', 'w6-1', 'w6-8'] as const) {
        const level = flightLevel(id)!;
        const raised = levelStage(level);
        const today = new FlightStage({ world: level.world, look: defaultLook, gliderDesign: flightGlider('island'), raised: false });
        for (const s of [raised, today]) s.setClearTop(SIZES[0].clear);
        const counts = { streakFrames: 0, tailwindFrames: 0 };
        const hashes = { raised: createHash('sha256'), today: createHash('sha256') };
        let frame = 0;
        for (const run of botFlight(level, 60 * 80)) {
          draw(raised, run, SIZES[0].w, SIZES[0].h);
          draw(today, run, SIZES[0].w, SIZES[0].h);
          if (frame++ % 5) continue;
          for (const k of ['windStreaks', 'tailwindStreaks'] as const) {
            const a = inside(raised.world)[k].mesh,
              b = inside(today.world)[k].mesh;
            expect(a.count, `${id} frame ${frame} ${k}`).toBe(b.count);
            expect(Array.from(a.instanceMatrix.array.slice(0, a.count * 16)), `${id} frame ${frame} ${k} placed as today`).toEqual(Array.from(b.instanceMatrix.array.slice(0, b.count * 16)));
            expect(a.visible).toBe(b.visible);
            for (const [h, m] of [[hashes.raised, a], [hashes.today, b]] as const) h.update(`${frame} ${k} ${m.count} ${m.visible}\n`).update(new Uint8Array(m.instanceMatrix.array.buffer, m.instanceMatrix.array.byteOffset, m.count * 16 * 4));
          }
          if (inside(raised.world).windStreaks.mesh.count > 0) counts.streakFrames++;
          if (inside(raised.world).tailwindStreaks.mesh.count > 0) counts.tailwindFrames++;
        }
        expect(counts.streakFrames, `${id}: wind streaks shown`).toBeGreaterThan(0);
        if (level.world === 'w6') expect(counts.tailwindFrames, `${id}: the tailwind shown`).toBeGreaterThan(0);
        report[id] = counts;
        expect(hashes.today.digest('hex'), `${id}: today's wind, frozen`).toBe(TODAY_WIND[id]);
        expect(hashes.raised.digest('hex'), `${id}: wind and tailwind drawn as today`).toBe(TODAY_WIND[id]);
        raised.dispose();
        today.dispose();
      }
    });
    console.log('frames (every fifth) with wind streaks and tailwind dashes drawn, raised and today alike', report);
  }, LONG);
});

/** Linear-light colour of a surface facing the camera under the world's lights (Lambert, three's physically based units). */
function litColour(world: FlightWorld, albedo: string): Color {
  const w = inside(world);
  const toKey = w.sunLight.position.clone().normalize();
  const e = w.sunLight.color.clone().multiplyScalar(w.sunLight.intensity * Math.max(0, toKey.z));
  e.add(w.hemiLight.color.clone().lerp(w.hemiLight.groundColor, 0.5).multiplyScalar(w.hemiLight.intensity));
  e.add(w.ambientLight.color.clone().multiplyScalar(w.ambientLight.intensity));
  return new Color(albedo).multiply(e.multiplyScalar(1 / Math.PI));
}

/**
 * Everything the rider can be seen against in a world and sky: its sky and far land, and with the raised look each of
 * those under all the haze too (the veils' strengths at their foot, together).
 */
function riderBackdrop(world: FlightWorld, raised: boolean): Color[] {
  const S = world.look.sky;
  const plain = [S.skyTop, S.skyMid, S.skyHorizon, S.ridgeFar, S.ridgeFarHaze, S.ridgeNear, S.ridgeNearHaze, S.farTree, S.farTreeHaze, S.fogColor].map(hex => new Color(hex));
  if (!raised) return plain;
  const H = world.look.raised!.skies[world.look.atmosphere.timeOfDay];
  const all = 1 - H.hazeStrength.reduce((p, a) => p * (1 - a), 1);
  return plain.flatMap(c => [c, c.clone().lerp(new Color(H.haze), all)]);
}

/** The rider as drawn: Tavi's browns and golden mantle, and every skin tone a child can choose. */
const RIDER = { 'Tavi wing': TAVI_COLOURS.wing, 'Tavi body': TAVI_COLOURS.body, 'Tavi face': TAVI_COLOURS.face, ...Object.fromEntries(Object.entries(skinTones).map(([k, v]) => [`skin ${k}`, v])) };
const TAVI_BROWNS = [TAVI_COLOURS.wing, TAVI_COLOURS.body];

/** The least contrast of the lit rider against its backdrop, and of each lit skin tone against Tavi's lit browns (CIE76). */
function riderContrast(world: FlightWorld, raised: boolean) {
  const back = riderBackdrop(world, raised);
  let onBackdrop = { value: Infinity, what: '' },
    faceOnTavi = { value: Infinity, what: '' };
  for (const [name, hex] of Object.entries(RIDER)) {
    const lit = litColour(world, hex);
    for (const b of back) {
      const d = deltaE(lit, b);
      if (d < onBackdrop.value) onBackdrop = { value: d, what: `${name} on #${b.getHexString()}` };
    }
    if (!name.startsWith('skin')) continue;
    for (const brown of TAVI_BROWNS) {
      const d = deltaE(lit, litColour(world, brown));
      if (d < faceOnTavi.value) faceOnTavi = { value: d, what: `${name} on ${brown}` };
    }
  }
  return { onBackdrop, faceOnTavi };
}

/** The head ellipsoid's drawn height (px): the face, chin to crown, without hair or hat (as tests/flight-ride.test.ts). */
function faceHeight(stage: FlightStage, size: { w: number; h: number }): number {
  const head = stage.world.ride!.islander.head,
    e = head.matrixWorld.elements;
  const ext = Math.hypot(e[1] * 0.2, e[5] * 0.204, e[9] * 0.196);
  const c = new Vector3(0, 0.16, 0).applyMatrix4(head.matrixWorld);
  const top = toScreen(stage.world.camera, size.w, size.h, c.x, c.y + ext, c.z);
  const bottom = toScreen(stage.world.camera, size.w, size.h, c.x, c.y - ext, c.z);
  return bottom[1] - top[1];
}

describe('the rider stays readable in every world\'s light, under every Home sky', () => {
  it('keeps the lit rider as clear against each world\'s raised backdrop, and the face against Tavi\'s brown, as the accepted Sunset Forest at its hardest', () => {
    const at = (w: (typeof FLYING_WORLDS)[number], timeOfDay: (typeof timesOfDay)[number], raised = true) => {
      const world = new FlightWorld(w, defaultLook, { raised, ride: true, atmosphere: { timeOfDay, weather: 'clear' } });
      world.update(sceneFrame({ trees: [], clock: 2, atmosphere: { timeOfDay, weather: 'clear' } }), FRAME);
      const c = riderContrast(world, raised);
      world.dispose();
      return c;
    };
    // The bar: Sunset Forest's raised look under its hardest Home sky, the look the family accepted on build 32.
    const w1 = timesOfDay.map(t => at('w1', t));
    const bar = { onBackdrop: Math.min(...w1.map(c => c.onBackdrop.value)), faceOnTavi: Math.min(...w1.map(c => c.faceOnTavi.value)) };
    const report: Record<string, string> = {};
    const short: string[] = [];
    for (const w of RAISED_WORLDS)
      for (const t of timesOfDay) {
        const c = at(w, t);
        // Today's value is reported only for comparison: every world meets Sunset Forest's bar on its own. Where a
        // sunset sky sits close to the palest skin (Firefly Grove, Trade Wind Ridge, Dawn Canopy), its deeper amber
        // key does it (worldLooks.ts).
        const today = at(w, t, false).onBackdrop.value;
        report[`${w} ${t}`] = `backdrop ${c.onBackdrop.value.toFixed(1)} (today ${today.toFixed(1)}; ${c.onBackdrop.what}), face on Tavi ${c.faceOnTavi.value.toFixed(2)} (${c.faceOnTavi.what})`;
        if (c.onBackdrop.value < bar.onBackdrop - 1e-9) short.push(`${w} ${t}: ${c.onBackdrop.what} ${c.onBackdrop.value.toFixed(2)}, needs ${bar.onBackdrop.toFixed(2)}`);
        if (c.faceOnTavi.value < bar.faceOnTavi - 1e-9) short.push(`${w} ${t}: ${c.faceOnTavi.what} ${c.faceOnTavi.value.toFixed(3)}`);
      }
    console.log(`rider contrast (CIE76), bars: backdrop ${bar.onBackdrop.toFixed(1)}, face on Tavi ${bar.faceOnTavi.toFixed(3)}`, report);
    expect(short, 'every world and sky at least as clear as Sunset Forest at its hardest').toEqual([]);
  });

  it('keeps the face at least 20 px tall at 390x844 and 12 px at 844x390 in every world, turned to the child', () => {
    const least: Record<string, number> = {};
    stepTwo(() => {
      for (const w of RAISED_WORLDS) {
        for (const [size, bar] of [[SIZES[0], 20], [SIZES[1], 12]] as const) {
          const level = flightLevel(`${w}-1`)!;
          const stage = levelStage(level);
          stage.setClearTop(size.clear);
          let face = Infinity,
            toward = Infinity,
            frame = 0;
          for (const run of botFlight(level, 60 * 25)) {
            draw(stage, run, size.w, size.h);
            if (frame++ % 6 || !stage.world.ride!.root.visible) continue;
            face = Math.min(face, faceHeight(stage, size));
            toward = Math.min(toward, new Vector3(0, 0, -1).transformDirection(stage.world.ride!.islander.head.matrixWorld).z);
          }
          least[`${w} ${size.label}`] = +face.toFixed(1);
          expect(face, `${w} ${size.label}`).toBeGreaterThanOrEqual(bar);
          expect(toward, `${w} ${size.label}: the face toward the child`).toBeGreaterThan(0.3);
          stage.dispose();
        }
      }
    });
    console.log('least face height (px) per world', least);
  }, LONG);

  it('follows Reduce Motion in every world: no leaf flick, no shafts, sway or bursts, a still glow, still cues and the flying kept', () => {
    const trees: FlightTreeData[] = Array.from({ length: 8 }, (_, i) => ({ x: 1 + i * 0.4, width: 0.08, openingY: 0.5, openingHeight: 0.3 }));
    const fruit: FlightFruitData[] = trees.map(t => ({ x: t.x, y: t.openingY, kind: 'golden' as const }));
    const snapshot = (world: FlightWorld) => {
      const L = layer(world);
      const out: number[] = [];
      for (const mesh of [...L.canopy, L.bushes, L.ferns, L.fringeLow, L.fringeHigh, L.skirtR, L.skirtL, L.glows, L.twinkles]) {
        out.push(mesh.count);
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, _m);
          out.push(..._m.elements);
        }
      }
      return out;
    };
    for (const w of RAISED_WORLDS) {
      for (const reducedMotion of [true, false]) {
        const world = new FlightWorld(w, defaultLook, { raised: true, ride: true, effects: createFlightEffectsSlot });
        const shots: number[][] = [];
        const riders: number[] = [];
        for (const [k, clock] of [1, 1.37, 2.9].entries()) {
          // The rider grazes the first tree's lower edge, a golden fruit is taken, a hit lands, a gust blows and the tailwind pulses.
          world.update(
            sceneFrame({
              islander: { x: 1, y: 0.37 + k * 0.01, secondsSinceLift: 0.2, hovering: false },
              trees,
              fruit,
              clock,
              reducedMotion,
              wind: { direction: 1, state: 'blowing', secondsRemaining: 2 },
              tailwind: { share: 0.03, amp: 0.035 },
              effects: { hit: { clock, x: 1, y: 0.4, treeX: 1 }, collected: [{ clock, x: 1.4, y: 0.5, kind: 'golden', inLine: 0 }], soft: { clock, kind: 'landing', x: 1, y: 0 } },
            }),
            FRAME,
          );
          shots.push(snapshot(world));
          riders.push(world.riderPlacementNow.worldY);
          const L = layer(world);
          if (reducedMotion) {
            expect(L.shafts.count, `${w}: no light shafts`).toBe(0);
            expect(L.sparks.count + L.puffs.count, `${w}: no bursts`).toBe(0);
            // Still cues: the forest draws no streaks or dashes; the board's HUD shows the still arrow (play/StillCue.tsx).
            expect(inside(world).windStreaks.mesh.count + inside(world).tailwindStreaks.mesh.count, `${w}: no moving wind`).toBe(0);
          } else {
            expect(L.shafts.count, `${w}: light shafts by day`).toBeGreaterThan(0);
            expect(L.sparks.count, `${w}: bursts`).toBeGreaterThan(0);
          }
        }
        if (reducedMotion) {
          expect(shots[1], `${w}: nothing sways, pulses or flicks`).toEqual(shots[0]);
          expect(shots[2]).toEqual(shots[0]);
          expect(layer(world).flicksStarted, `${w}: no leaf flick`).toBe(0);
        } else {
          expect(shots[1]).not.toEqual(shots[0]);
          expect(layer(world).flicksStarted, `${w}: the leaves flick`).toBeGreaterThan(0);
        }
        expect(riders[2], `${w}: the flying stays`).toBeGreaterThan(riders[0]);
        world.dispose();
      }
    }
  });
});

/** Makes a geometry and frees it, and gives its id: the ids between two probes count the geometries built in between. */
function probe(): number {
  const g = new BufferGeometry();
  g.dispose();
  return g.id;
}

describe('Endless at step 2', () => {
  it('travels through every world\'s scenery, each with its raised look prepared ahead and swapped in whole, without a hitch', () => {
    const changes: { tree: number; from: string; to: string; prepared: boolean; built: number }[] = [];
    stepTwo(() => {
      expect(endlessScenery(), 'every world at step 2').toEqual([...FLYING_WORLDS]);
      const stage = endlessStage();
      expect(inside(stage.world).raised, 'Endless asks for the raised forest').not.toBeNull();
      stage.setClearTop(SIZES[2].clear);
      let wasPrepared: string | null = null;
      let last: string = stage.world.worldId;
      // With Helper on (wider openings and five hearts) the test pilot flies far enough to reach the sixth world.
      for (const run of botFlight('endless', 60 * 400, 7, true)) {
        const before = probe();
        draw(stage, run, SIZES[2].w, SIZES[2].h);
        const built = probe() - before - 1;
        const now = stage.world.worldId;
        if (now !== last) {
          expect(built, `${last} to ${now}: the change frame builds nothing`).toBe(0);
          const L = layer(stage.world);
          // On the change frame the new world's raised look is already drawn, in its own palette.
          expect(L.active && L.root.visible, `${now}: raised on the change frame`).toBe(true);
          expect(stage.world.look.raised, `${now}: its own raised look`).toBe(FLIGHT_LOOKS[now]!.raised);
          expect(L.fringeLow.count + L.fringeHigh.count, `${now}: fringes on the change frame`).toBeGreaterThan(0);
          changes.push({ tree: run.view().next?.index ?? -1, from: last, to: now, prepared: wasPrepared === now, built });
          last = now;
        }
        wasPrepared = stage.world.preparedWorld;
      }
      stage.dispose();
    });
    console.log('Endless scenery changes at step 2', changes);
    // Every world in turn, then round to Sunset Forest again.
    expect(changes.slice(0, 6).map(c => c.to)).toEqual(['w2', 'w3', 'w4', 'w5', 'w6', 'w1']);
    for (const c of changes) {
      expect(c.prepared, `${c.from} to ${c.to}: prepared ahead, so the change frame only swaps`).toBe(true);
      expect(c.tree % ENDLESS_SCENERY_TREES, `${c.to} at a scenery boundary`).toBe(0);
    }
  }, LONG);

  it('prepares each world\'s raised look a piece a frame: its steps include the raised shapes and haze, and a ready world swaps in building nothing', () => {
    for (const w of RAISED_WORLDS) {
      const world = new FlightWorld('w1', defaultLook, { raised: true });
      const plain = new FlightWorld('w1', defaultLook);
      world.prepareWorld(w);
      plain.prepareWorld(w);
      // Eight raised world shapes and the sky's haze, on top of today's steps.
      expect(inside(world).pending!.steps.length - inside(plain).pending!.steps.length, w).toBe(9);
      for (let f = 0; f < 60 && world.preparedWorld !== w; f++) world.update(sceneFrame({ trees: [], clock: 1 + f / 60 }), FRAME);
      expect(world.preparedWorld, w).toBe(w);
      // A ready world swaps in building nothing: no geometry is made between these two probes but the second probe.
      const a = probe();
      world.setWorld(w);
      expect(probe() - a, `${w}: the swap built nothing`).toBe(1);
      expect(inside(world).pending, w).toBeNull();
      expect(layer(world).active && layer(world).root.visible, w).toBe(true);
      expect(world.look.raised, w).toBe(FLIGHT_LOOKS[w]!.raised);
      world.dispose();
      plain.dispose();
    }
  });

  it('reports peak and mean draw calls and triangles over a real 2-minute Endless run at step 2 at iPad mini landscape, inside the limits', () => {
    const stats = { frames: 0, peakCalls: 0, peakTriangles: 0, sumCalls: 0, sumTriangles: 0, rounds: 0, worlds: new Set<string>() };
    const { look } = heaviestRide();
    stepTwo(() => {
      // Two minutes of flying, across restarts as the family plays it: each new round its own stage, under a new sky.
      for (let round = 0; stats.frames < 60 * 120; round++) {
        const stage = endlessStage(look);
        stage.setClearTop(SIZES[2].clear);
        stats.rounds++;
        for (const run of botFlight('endless', 60 * 120 - stats.frames, 11 + round)) {
          draw(stage, run, SIZES[2].w, SIZES[2].h, { timeOfDay: timesOfDay[round % 3], weather: 'leaves' });
          const s = stage.world.measureFrameStats();
          stats.worlds.add(stage.world.worldId);
          stats.frames++;
          stats.peakCalls = Math.max(stats.peakCalls, s.drawCalls);
          stats.peakTriangles = Math.max(stats.peakTriangles, s.triangles);
          stats.sumCalls += s.drawCalls;
          stats.sumTriangles += s.triangles;
        }
        stage.dispose();
      }
    });
    const mean = { drawCalls: +(stats.sumCalls / stats.frames).toFixed(1), triangles: Math.round(stats.sumTriangles / stats.frames) };
    console.log('2-minute Endless at step 2, 1133x744 iPad mini landscape, heaviest Islander, floating leaves', { frames: stats.frames, rounds: stats.rounds, peak: { drawCalls: stats.peakCalls, triangles: stats.peakTriangles }, mean, worlds: [...stats.worlds] });
    expect(stats.frames).toBe(60 * 120);
    expect(stats.peakCalls).toBeLessThanOrEqual(120);
    expect(stats.peakTriangles).toBeLessThanOrEqual(120_000);
  }, LONG);
});

/** The ride rig's triangles (Tavi, his saddle and the Islander on it), as FlightWorld builds it with `ride`. */
function rideTriangles(look: IslanderLook, glider: GliderDesign): number {
  const materials = createMaterials({ curved: false });
  const rig = buildRide(look, materials, glider);
  let t = 0;
  rig.root.traverse(o => {
    const m = o as Mesh;
    if (m.isMesh && m.visible) t += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
  });
  rig.dispose();
  materials.dispose();
  return t;
}

/** The heaviest ride a child can choose, one category at a time: build, outfit, hair, hat, accessory, then saddle. */
function heaviestRide(): { look: IslanderLook; glider: GliderDesign } {
  let look: IslanderLook = { ...defaultLook };
  let glider = flightGlider('island');
  const pick = <K extends keyof IslanderLook>(key: K, options: readonly IslanderLook[K][]) => {
    let best = options[0];
    let most = -1;
    for (const option of options) {
      const t = rideTriangles({ ...look, [key]: option }, glider);
      if (t > most) {
        most = t;
        best = option;
      }
    }
    look = { ...look, [key]: best };
  };
  pick('build', builds);
  pick('outfit', outfits);
  pick('hairStyle', hairStyles);
  pick('hat', hats);
  pick('accessory', accessories);
  let most = -1;
  for (const design of Object.values(FLIGHT_GLIDERS)) {
    const t = rideTriangles(look, design);
    if (t > most) {
      most = t;
      glider = design;
    }
  }
  return { look, glider };
}

describe('every raised world inside the drawing limits', () => {
  it('draws at most 120 calls and 120,000 triangles in the densest forest with the heaviest ride, wind, tailwind and busy effects, under every Home sky and weather, at every size, counted with the header\'s clear top', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { look, glider } = heaviestRide();
    const spacing = 0.2875;
    const trees: FlightTreeData[] = [];
    const fruit: FlightFruitData[] = [];
    for (let i = 0; i < 48; i++) {
      const x = -2 + i * spacing,
        y = 0.25 + ((i * 3) % 6) * 0.1;
      trees.push({ x, width: 0.09, openingY: y, openingHeight: 0.28, id: i });
      fruit.push({ x, y, kind: 'golden' });
      for (let k = 1; k <= 5; k++) fruit.push({ x: x + (spacing * k) / 6, y: y + Math.sin(k) * 0.03, kind: 'trail' });
    }
    // World 1's sizes (tests/flight-raised-forest.test.ts), this suite's four among them, each with the header's clear top.
    const sizes = [
      ...SIZES,
      { label: '932x430 widest phone', w: 932, h: 430, clear: 0.16 },
      { label: '1024x768 iPad', w: 1024, h: 768, clear: 0.11 },
      { label: '1366x768', w: 1366, h: 768, clear: 0.11 },
      { label: '2400x1000 wider than any device', w: 2400, h: 1000, clear: 0.11 },
    ];
    const peaks: Record<string, string> = {};
    for (const w of FLYING_WORLDS) {
      let worst = { drawCalls: 0, triangles: 0, where: '' };
      for (const timeOfDay of timesOfDay)
        for (const weather of weatherKinds)
          for (const vp of sizes) {
            const world = new FlightWorld(w, look, { raised: true, ride: true, gliderDesign: glider, effects: createFlightEffectsSlot, atmosphere: { timeOfDay, weather } });
            let peak = { drawCalls: 0, triangles: 0 };
            for (let s = 0; s <= 48; s++) {
              const clock = 4 + s / 60;
              world.update(
                {
                  islander: { x: 0.6 + s * 0.024, y: 0.5, secondsSinceLift: 0.3, hovering: false },
                  trees,
                  fruit,
                  wind: { direction: 1, state: 'blowing', secondsRemaining: 2 },
                  tailwind: { share: 0.035, amp: 0.035 },
                  width: vp.w,
                  height: vp.h,
                  clearTop: vp.clear,
                  clock,
                  reducedMotion: false,
                  effects: { hit: { clock: 4, x: 0.7, y: 0.5, treeX: 0.7 }, collected: s % 4 ? [] : [{ clock, x: 0.7, y: 0.5, kind: 'golden', inLine: 0 }], soft: { clock: 4.1, kind: 'landing', x: 0.7, y: 0 } },
                },
                FRAME,
              );
              const st = world.measureFrameStats();
              peak = { drawCalls: Math.max(peak.drawCalls, st.drawCalls), triangles: Math.max(peak.triangles, st.triangles) };
            }
            const where = `${w} ${timeOfDay}/${weather} ${vp.label}`;
            expect(peak.drawCalls, `${where} draw calls`).toBeLessThanOrEqual(120);
            expect(peak.triangles, `${where} triangles`).toBeLessThanOrEqual(120_000);
            worst = { drawCalls: Math.max(worst.drawCalls, peak.drawCalls), triangles: Math.max(worst.triangles, peak.triangles), where: peak.triangles >= worst.triangles ? where : worst.where };
            world.dispose();
          }
      peaks[w] = `${worst.drawCalls} calls / ${worst.triangles} triangles (most at ${worst.where})`;
    }
    console.log('raised forest with the heaviest ride: peak draw calls and triangles per world over every Home sky, weather and size', peaks);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  }, LONG);

  it('grows nothing over ten flights in a row in each world, and leaves nothing behind after each', () => {
    const report: Record<string, number[]> = {};
    stepTwo(() => {
      for (const w of RAISED_WORLDS) {
        const live = { geometries: new Set<BufferGeometry>(), materials: new Set<Material>(), textures: new Set<Texture>(), instanced: new Set<InstancedMesh>() };
        const track = <T extends { addEventListener(type: 'dispose', fn: () => void): void }>(set: Set<T>, item: T) => {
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
        for (let n = 0; n < 10; n++) {
          const level = flightLevel(`${w}-${(n % 8) + 1}`)!;
          const sky = n % 2 ? { timeOfDay: 'night' as const, weather: 'rain' as const } : { timeOfDay: 'sunset' as const, weather: 'clear' as const };
          const stage = levelStage(level);
          let peak = 0,
            frame = 0;
          for (const run of botFlight(level, 60 * 12)) {
            draw(stage, run, n % 2 ? 844 : 390, n % 2 ? 390 : 844, frame > 300 ? { timeOfDay: 'day', weather: 'leaves' } : sky);
            if (frame++ % 30 === 0) {
              watch(stage.world.scene);
              peak = Math.max(peak, live.geometries.size + live.materials.size + live.textures.size + live.instanced.size);
            }
          }
          expect(layer(stage.world).active, `${w} flight ${n + 1} raised`).toBe(true);
          stage.dispose();
          expect(live.geometries.size, `${w}: geometries left after flight ${n + 1}`).toBe(0);
          expect(live.materials.size, `${w}: materials left after flight ${n + 1}`).toBe(0);
          expect(live.textures.size, `${w}: textures left after flight ${n + 1}`).toBe(0);
          expect(live.instanced.size, `${w}: instanced meshes left after flight ${n + 1}`).toBe(0);
          peaks.push(peak);
        }
        expect(Math.max(...peaks), `${w}: no growth`).toBe(Math.max(peaks[0], peaks[1]));
        report[w] = peaks;
      }
    });
    console.log('live geometries, materials, textures and instanced meshes at their peak in each of ten flights', report);
  }, LONG);

  it('frees everything it built changing through all six raised worlds, prepared ahead or not, then leaving', () => {
    const live = { geometries: new Set<BufferGeometry>(), materials: new Set<Material>() };
    const watch = (root: Object3D) =>
      root.traverse(o => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        if (!live.geometries.has(m.geometry)) {
          const g = m.geometry;
          live.geometries.add(g);
          g.addEventListener('dispose', () => live.geometries.delete(g));
        }
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          if (live.materials.has(mat)) continue;
          live.materials.add(mat);
          mat.addEventListener('dispose', () => live.materials.delete(mat));
        }
      });
    const sizes: number[] = [];
    for (let round = 0; round < 3; round++) {
      const world = new FlightWorld('w1', defaultLook, { raised: true, ride: true, atmosphere: { timeOfDay: 'day', weather: 'clear' } });
      watch(world.scene);
      for (const [k, w] of [...RAISED_WORLDS, 'w1' as const].entries()) {
        if (k % 2 === 0) {
          world.prepareWorld(w);
          for (let f = 0; f < 60; f++) world.update(sceneFrame({ trees: [], clock: 1 + f / 60 }), FRAME);
          expect(world.preparedWorld).toBe(w);
        }
        world.setWorld(w);
        world.update(sceneFrame({ trees: [{ x: 1.3, width: 0.08, openingY: 0.5, openingHeight: 0.3 }], clock: 2 }), FRAME);
        expect(layer(world).active, w).toBe(true);
        watch(world.scene);
        if (k === RAISED_WORLDS.length - 1) world.setAtmosphere({ timeOfDay: 'night', weather: 'rain' });
      }
      sizes.push(live.geometries.size);
      world.prepareWorld('w4');
      world.update(sceneFrame({ trees: [], clock: 3 }), FRAME);
      world.dispose();
      expect(live.geometries.size, `geometries left after round ${round + 1}`).toBe(0);
      expect(live.materials.size, `materials left after round ${round + 1}`).toBe(0);
    }
    expect(new Set(sizes).size, `the same live shapes each round: ${sizes}`).toBe(1);
  });
});

it('resolves every raised world\'s look with its own sky', () => {
  for (const w of RAISED_WORLDS) for (const t of timesOfDay) expect(resolveFlightLook(w, { timeOfDay: t, weather: 'clear' }).raised).toBe(FLIGHT_LOOKS[w]!.raised);
});
