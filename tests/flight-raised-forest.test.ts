/**
 * #462 (spec amendment 2, "The look"): the raised forest for Sunset Forest and Endless, on the scene seam
 * (building, updating and freeing the forest without a screen) and the view seam.
 *
 * With the look on: drawn trunk edges match the counted edges within 1% of H, and each leafy fringe reaches at
 * most 0.02 H into the opening and its skirt at most 0.04 H past the trunk's side, for every opening a W1 seed
 * and an Endless run serve, flicks included;
 * the canopy and its vines stay above the cloud layer and the bushes and ferns below the leaf line, as drawn,
 * at every size; the next tree is on screen 1.5 s ahead; every see-through layer (light shafts, haze, glows,
 * puffs and sparkles) faces the camera and draws; Reduce Motion removes drifting decoration, moving light
 * shafts and the flick; the flick follows the rider's soft parts' distance from the fringe at an opening edge,
 * or the oval passing into its leaves, never a hit, and a clean pass through an opening's middle flicks nothing; the drawing limits hold on the
 * widest screen and ten flights grow nothing; every Home sky lights the playfield nearly as brightly as today
 * with more shading.
 * With it off (`RIDE_LOOK` emptied; the app ships it on since #464), the scene is exactly today's.
 */
import { describe, expect, it, vi } from 'vitest';
import { Color, DoubleSide, Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Light, type Material, type Mesh, type MeshBasicMaterial, type Object3D, type Texture } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { RIDE_LOOK } from '../src/arcade/games/fruit-bat-flight/play/switch';
import { endlessScenery } from '../src/arcade/games/fruit-bat-flight/play/choose';
import { ridesTavi } from '../src/arcade/games/fruit-bat-flight/play/rideLook';
import {
  buildFlightRider,
  flightView,
  FlightWorld,
  MAX_FLIGHT_SPEED_H,
  MIN_LOOKAHEAD_SECONDS,
  ISLANDER_OVAL_W,
  REQUIRED_AHEAD_H,
  resolveFlightLook,
  WORLD_H,
  FLIGHT_LOOKS,
  type FlightFruitData,
  type FlightSceneFrame,
  type FlightTreeData,
  type FlightWorldLook,
} from '../src/arcade/games/fruit-bat-flight/three';
import { FLICK_REACH_H, FLICK_SECONDS, FRINGE_LIMIT_H, OVAL_RESTART_AFTER, ovalInFringe, riderSoftReach, shapeGap, SKIRT_LIMIT_H, softPartNear, softReach, STAND_IN_SOFT_PARTS, type RaisedForest, type SoftBox } from '../src/arcade/games/fruit-bat-flight/three/raisedForest';
import { FRINGE_DEPTH, SKIRT_REACH } from '../src/arcade/games/fruit-bat-flight/three/raisedPieces';
import { createFlightEffectsSlot } from '../src/arcade/games/fruit-bat-flight/three/effects';
import { wantsTap } from './helpers/flight';

/*
 * Today's side of the "as today" checks below: what the world drew without the raised look, worked out at ae202802
 * (p1.13's merge, build 34) from the old scene while it could still be built, and written in. Each is rounded up in
 * its sixth decimal, so no bar is lower than it was. The scene they measured is gone (p1.13b): never recompute them.
 */
/** Sunset Forest's lights today under each time of day (the weather never changes them): a camera-facing face, and key to fill. */
const TODAY_LIGHT = {
  day: { front: 2.551249, contrast: 2.736687 },
  sunset: { front: 2.133247, contrast: 2.6409 },
  night: { front: 2.129852, contrast: 2.648569 },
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
const W11 = flightLevel('w1-1')!;
const W18 = flightLevel('w1-8')!;

/** Small phone, large phone and iPad, both ways, with the header's share of the height (tests/flight-play-scene.test.ts). */
const SIZES = [
  { label: 'small phone portrait', w: 375, h: 667, clear: 0.24 },
  { label: 'small phone landscape', w: 667, h: 375, clear: 0.16 },
  { label: 'large phone portrait', w: 430, h: 932, clear: 0.24 },
  { label: 'large phone landscape', w: 932, h: 430, clear: 0.16 },
  { label: 'iPad portrait', w: 768, h: 1024, clear: 0.14 },
  { label: 'iPad landscape', w: 1024, h: 768, clear: 0.11 },
] as const;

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
type Inside = { raised: Layer | null; trunks: { lit: Batch; ink: Batch }[]; sunLight: Light; hemiLight: Light & { groundColor: Color }; ambientLight: Light };
const inside = (w: FlightWorld) => w as unknown as Inside;
const layer = (w: FlightWorld) => inside(w).raised!;

/** A flight flown by the test pilot (it aims for each opening's middle), from each hover too. */
function* botFlight(level: typeof W11 | 'endless', frames: number, seed = 3) {
  const run = new FlightRun(level, seed, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  for (let i = 0; i < frames && !run.result(); i++) {
    const v = run.view();
    if (v.phase === 'start' || v.phase === 'hover' || v.phase === 'ready' || (v.phase === 'fly' && wantsTap(v))) run.tap();
    run.step(FRAME);
    yield run;
  }
}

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

/** Turn the shipped switch on for `modes` until `restore` (it ships with every mode since step 2; 'w1' and 'endless' at #464). */
function switchOn(...modes: string[]): { restore(): void } {
  const set = RIDE_LOOK as Set<string>;
  const before = [...set];
  for (const m of modes) set.add(m);
  return {
    restore() {
      set.clear();
      for (const m of before) set.add(m);
    },
  };
}

/** Empty the shipped switch until `restore`: the switch-off proof. */
function switchOff(): { restore(): void } {
  const set = RIDE_LOOK as Set<string>;
  const before = [...set];
  set.clear();
  return {
    restore() {
      set.clear();
      for (const m of before) set.add(m);
    },
  };
}

/**
 * How far each fringe reaches past its own trunk (H), as drawn: its collar and its skirt sideways past the
 * trunk's counted sides, and every part up (lower edge) or down (upper edge) into the opening. Collars are
 * matched to trees by their place on the trunk's axis, skirt sprays by their root on a trunk's side.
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
      // A skirt turned over (a half turn about z) sits on an upper edge.
      const upper = kind === 'high' || (kind === 'skirt' && _m.elements[5] < 0);
      const onEdge = (tr: FlightTreeData) => Math.abs(edgeY(tr, upper) - wy) < 1e-5;
      const t = kind === 'skirt' ? trees.find(tr => onEdge(tr) && Math.min(Math.abs(tr.x - tr.width / 2 - wx), Math.abs(tr.x + tr.width / 2 - wx)) < 1e-5) : trees.find(tr => onEdge(tr) && Math.abs(tr.x - wx) < 1e-5);
      expect(t, `every ${kind === 'skirt' ? 'skirt' : 'fringe'} sits on an opening edge`).toBeTruthy();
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

/** An opening edge's fringe box in world units: the trunk's width and the skirt's reach either side, from the edge `FRINGE_DEPTH` along the trunk. */
function fringeBox(tree: FlightTreeData, edge: 'low' | 'high'): [number, number, number, number] {
  const y = (edge === 'low' ? tree.openingY - tree.openingHeight / 2 : tree.openingY + tree.openingHeight / 2) * WORLD_H;
  const [y0, y1] = edge === 'low' ? [y - FRINGE_DEPTH, y] : [y, y + FRINGE_DEPTH];
  return [(tree.x - tree.width / 2) * WORLD_H - SKIRT_REACH, (tree.x + tree.width / 2) * WORLD_H + SKIRT_REACH, y0, y1];
}

/** How far the rider's soft parts, as the world placed the rider this frame, are from an edge's fringe box (H). Negative: overlapping. */
function softGapH(world: FlightWorld, tree: FlightTreeData, edge: 'low' | 'high'): number {
  const reach = riderSoftReach(world.riderPlacementNow, softReach());
  let gap = Infinity;
  for (let i = 0; i < reach.count; i++) gap = Math.min(gap, shapeGap(reach.parts[i], ...fringeBox(tree, edge)));
  return gap / WORLD_H;
}

/** The lowest and highest any soft part reaches from the drawn oval centre (world units), as the world placed the rider. */
function softSpan(world: FlightWorld): { below: number; above: number } {
  const r = world.riderPlacementNow;
  const reach = riderSoftReach(r, softReach());
  let below = 0,
    above = 0;
  for (let i = 0; i < reach.count; i++) {
    below = Math.max(below, r.worldY - (reach.parts[i].y - reach.parts[i].r));
    above = Math.max(above, reach.parts[i].y + reach.parts[i].r - r.worldY);
  }
  return { below, above };
}

function sceneFrame(over: Partial<FlightSceneFrame> & Pick<FlightSceneFrame, 'trees'>): FlightSceneFrame {
  return { islander: { x: 1, y: 0.5, secondsSinceLift: 0.3, hovering: false }, fruit: [], width: 390, height: 844, clock: 1, reducedMotion: false, ...over };
}

describe('the switch', () => {
  it('off: no mode shows the ride or the raised look', () => {
    const off = switchOff();
    try {
      for (const mode of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless']) expect(ridesTavi(mode === 'endless' ? 'endless' : { world: mode }), mode).toBe(false);
    } finally {
      off.restore();
    }
  });

  it('off, the scene is exactly today\'s: the same meshes, shapes, lights and drawing through a whole flight', () => {
    const off = switchOff();
    try {
    const describeScene = (stage: FlightStage) => {
      const parts: string[] = [];
      stage.world.scene.traverse((o: Object3D) => {
        const m = o as Mesh;
        const tri = m.isMesh ? (m.geometry.getAttribute('position')?.count ?? 0) : 0;
        const light = o as Light & { groundColor?: Color };
        const lit = light.isLight ? `${light.color.getHexString()}@${light.intensity}${light.groundColor ? `/${light.groundColor.getHexString()}` : ''}:${o.position.toArray().join(',')}` : '';
        parts.push(`${o.type}:${o.name}:${o.visible}:${tri}:${(m as InstancedMesh).count ?? ''}:${lit}`);
      });
      return parts.join('|');
    };
    for (const level of [W11, 'endless' as const]) {
      // As the board builds it with the switch emptied, and as today's board built it (no such option).
      const shipped = new FlightStage({ world: 'w1', scenery: level === 'endless' ? endlessScenery() : undefined, look: defaultLook, raised: RIDE_LOOK.has(level === 'endless' ? 'endless' : level.world) });
      const today = new FlightStage({ world: 'w1', scenery: level === 'endless' ? endlessScenery() : undefined, look: defaultLook });
      const runs = [botFlight(level, 60 * 12), botFlight(level, 60 * 12)];
      let frames = 0;
      for (;;) {
        const a = runs[0].next(),
          b = runs[1].next();
        if (a.done || b.done) break;
        const sky = frames > 300 ? { timeOfDay: 'night' as const, weather: 'rain' as const } : undefined;
        shipped.update(a.value.view(), FRAME, 390, 844, false, sky);
        today.update(b.value.view(), FRAME, 390, 844, false, sky);
        if (frames++ % 30) continue;
        expect(describeScene(shipped)).toBe(describeScene(today));
        expect(shipped.world.measureFrameStats()).toEqual(today.world.measureFrameStats());
      }
      expect(inside(shipped.world).raised).toBeNull();
      expect(frames).toBeGreaterThan(300);
      shipped.dispose();
      today.dispose();
    }
    } finally {
      off.restore();
    }
  });
});

describe('the raised forest', () => {
  it('draws trunk edges within 1% of H, every fringe within 0.02 H into the opening and its skirt within 0.04 H past the trunk\'s side, for every opening a W1 seed and an Endless run serve, with the ride', () => {
    const worst = { side: 0, edge: 0, fringeSide: 0, skirtSide: 0, fringeInto: 0, fringes: 0, skirts: 0, flicked: 0, openings: 0 };
    // The switch on, as at the look checkpoint: the board's stage rides (#468) and the leaf flick reads the ride's own discs.
    const on = switchOn('w1', 'endless');
    try {
      for (const size of [SIZES[0], SIZES[3], SIZES[5]]) {
        for (const [level, frames] of [[W11, 60 * 40], [W18, 60 * 60], ['endless', 60 * 95]] as const) {
          const stage = new FlightStage({ world: 'w1', look: defaultLook, raised: true, scenery: level === 'endless' ? endlessScenery() : undefined });
          expect(stage.world.riderSoftParts, 'the stage rides').not.toBeNull();
          stage.setClearTop(size.clear);
          const seen = new Set<number>();
          let frame = 0,
            flickFrame = -1e9,
            started = 0;
          for (const run of botFlight(level, frames)) {
            const v = run.view();
            stage.update(v, FRAME, size.w, size.h, false);
            for (const t of v.trees) seen.add(t.index);
            // Every frame while a fringe flicks (its widest moments), else every ninth.
            if (layer(stage.world).flicksStarted !== started) {
              started = layer(stage.world).flicksStarted;
              flickFrame = frame;
            }
            const flicking = frame - flickFrame <= FLICK_SECONDS * 60 + 1;
            if (frame++ % 9 && !flicking) continue;
            const lastTrees = v.trees.map(t => ({ x: t.x, width: t.width, openingY: t.mid, openingHeight: t.open }));
            const e = trunkError(stage.world, lastTrees);
            const f = fringeOverreach(stage.world, lastTrees);
            worst.side = Math.max(worst.side, e.side);
            worst.edge = Math.max(worst.edge, e.edge);
            worst.fringeSide = Math.max(worst.fringeSide, f.side);
            worst.skirtSide = Math.max(worst.skirtSide, f.skirtSide);
            worst.fringeInto = Math.max(worst.fringeInto, f.into);
            worst.fringes += f.count;
            worst.skirts += f.skirts;
            const tag = `${size.label} ${level === 'endless' ? 'Endless' : level.id} frame ${frame}`;
            expect(e.side, `${tag} trunk side`).toBeLessThan(0.01);
            expect(e.edge, `${tag} opening edge`).toBeLessThan(0.01);
            expect(f.side, `${tag} collar past the trunk's side`).toBeLessThanOrEqual(FRINGE_LIMIT_H);
            expect(f.skirtSide, `${tag} skirt past the trunk's side`).toBeLessThanOrEqual(SKIRT_LIMIT_H);
            expect(f.into, `${tag} fringe into the opening`).toBeLessThanOrEqual(FRINGE_LIMIT_H);
            expect(f.skirts, `${tag} a skirt spray each side of each edge`).toBe(f.count * 2);
          }
          worst.flicked += layer(stage.world).flicksStarted;
          worst.openings += seen.size;
          if (level === 'endless') expect(seen.size, `${size.label} Endless reaches past tree 60`).toBeGreaterThan(60);
          else expect(seen.size, `${size.label} ${level.id} serves its trees`).toBeGreaterThanOrEqual(12);
          stage.dispose();
        }
      }
    } finally {
      on.restore();
    }
    console.log('raised forest with the ride: worst drawn-versus-counted (H) over W1-1, W1-8 and Endless, and flicks per opening', { ...worst, flicksPerOpening: +(worst.flicked / worst.openings).toFixed(3) });
  });

  it('keeps the canopy and its vines above the cloud layer and the bushes and ferns below the leaf line, as drawn, at every size; nothing else enters the playfield', () => {
    const trees: FlightTreeData[] = Array.from({ length: 30 }, (_, i) => ({ x: -1 + i * 0.3, width: 0.09, openingY: 0.25 + (i % 6) * 0.1, openingHeight: 0.3 }));
    const report: Record<string, { canopyLowest: number; fernHighest: number; bushHighest: number }> = {};
    for (const size of [...SIZES, { label: 'phone portrait', w: 390, h: 844, clear: 0.24 }, { label: 'widest', w: 1366, h: 600, clear: 0.11 }]) {
      for (const clearTop of [0, size.clear]) {
        const world = new FlightWorld('w1', defaultLook, { raised: true });
        let canopyLowest = Infinity,
          fernHighest = -Infinity,
          bushHighest = -Infinity,
          canopies = 0,
          ferns = 0,
          bushes = 0;
        for (let s = 0; s < 40; s++) {
          world.update(sceneFrame({ islander: { x: 0.5 + s * 0.11, y: 0.5, secondsSinceLift: 0.3, hovering: false }, trees, width: size.w, height: size.h, clearTop, clock: 2 + s * 0.37 }), FRAME);
          const L = layer(world);
          // The cloud line (y = 1 H) and the leaf line (y = 0) as drawn at the playfield's depth.
          const cloud = projectedPoint(world, 0, 1).y,
            leaves = projectedPoint(world, 0, 0).y;
          for (const mesh of L.canopy) {
            canopies += mesh.count;
            projectedInstances(mesh, world, (_i, _x, y) => (canopyLowest = Math.min(canopyLowest, y - cloud)));
          }
          ferns += L.ferns.count;
          projectedInstances(L.ferns, world, (_i, _x, y) => (fernHighest = Math.max(fernHighest, y - leaves)));
          bushes += L.bushes.count;
          projectedInstances(L.bushes, world, (_i, _x, y) => (bushHighest = Math.max(bushHighest, y - leaves)));
          // Light and haze stay behind the playfield (they are see-through and never cover a tree, fruit or the rider).
          expect(L.veils.position.z + Math.max(...Array.from(L.veils.geometry.getAttribute('position').array).filter((_, k) => k % 3 === 2))).toBeLessThanOrEqual(-7);
          for (let i = 0; i < L.shafts.count; i++) {
            L.shafts.getMatrixAt(i, _m);
            expect(_m.elements[14]).toBeLessThanOrEqual(-12);
          }
        }
        expect(canopies, `${size.label} canopy drawn`).toBeGreaterThan(0);
        expect(ferns, `${size.label} ferns drawn`).toBeGreaterThan(0);
        expect(bushes, `${size.label} bushes drawn`).toBeGreaterThan(0);
        expect(canopyLowest, `${size.label} clear ${clearTop}: canopy above the cloud layer`).toBeGreaterThan(0);
        expect(fernHighest, `${size.label} clear ${clearTop}: ferns below the leaf line`).toBeLessThan(0);
        expect(bushHighest, `${size.label} clear ${clearTop}: bushes below the leaf line`).toBeLessThan(0);
        report[`${size.label} clear ${clearTop}`] = { canopyLowest, fernHighest, bushHighest };
        world.dispose();
      }
    }
    console.log('canopy lowest above the cloud line, fern and bush highest above the leaf line (H, as drawn)', report);
  });

  it('keeps the next tree on screen at least 1.5 s ahead on a small phone, a large phone and an iPad, both ways', () => {
    for (const size of SIZES) {
      const view = flightView(size.w, size.h, undefined, size.clear);
      expect(view.aheadH, size.label).toBeGreaterThanOrEqual(REQUIRED_AHEAD_H - 1e-9);
      // A widest tree whose near side meets the oval's front in 1.5 s at top speed is drawn on screen now, raised look on.
      const x = 2 + ISLANDER_OVAL_W / 2 + MAX_FLIGHT_SPEED_H * MIN_LOOKAHEAD_SECONDS + 0.045;
      const world = new FlightWorld('w1', defaultLook, { raised: true });
      world.update(sceneFrame({ islander: { x: 2, y: 0.5, secondsSinceLift: 0.3, hovering: false }, trees: [{ x, width: 0.09, openingY: 0.5, openingHeight: 0.3 }], width: size.w, height: size.h, clearTop: size.clear }), FRAME);
      expect(world.currentView.aheadH).toBeCloseTo(view.aheadH, 12);
      let nearSide = Infinity;
      for (const t of inside(world).trunks) projectedInstances(t.lit.mesh, world, (_i, xH) => (nearSide = Math.min(nearSide, xH)));
      expect(nearSide, `${size.label}: the next tree shows`).toBeLessThan(world.currentView.visibleWidthH);
      expect(layer(world).fringeLow.count, `${size.label}: its fringes are drawn`).toBe(1);
      world.dispose();
    }
  });

  it('flicks an edge for 0.3 s when a soft part of the rider comes within 0.02 H of the trunk at it, by distance and never by a hit', () => {
    const tree: FlightTreeData = { x: 1.2, width: 0.08, openingY: 0.5, openingHeight: 0.38 };
    const low = tree.openingY - tree.openingHeight / 2;
    const at = (y: number, clock: number, hit = false) =>
      sceneFrame({
        islander: { x: tree.x, y, secondsSinceLift: 0.3, hovering: false },
        trees: [tree],
        clock,
        effects: { hit: hit ? { clock, x: tree.x, y, treeX: tree.x } : null, collected: [] },
      });
    const world = new FlightWorld('w1', defaultLook, { raised: true, effects: createFlightEffectsSlot });
    // In the opening's middle: every soft part stays more than 0.02 H from the trunk at both edges.
    world.update(at(tree.openingY, 1), FRAME);
    expect(softGapH(world, tree, 'low')).toBeGreaterThan(FLICK_REACH_H);
    expect(softGapH(world, tree, 'high')).toBeGreaterThan(FLICK_REACH_H);
    expect(layer(world).flicksStarted, 'the middle: no flick').toBe(0);
    // A hit with the rider far from the edges (the rules' own event) starts nothing.
    world.update(at(tree.openingY, 1.1, true), FRAME);
    expect(layer(world).flicksStarted, 'a hit is not a flick').toBe(0);
    // Close enough: the lowest soft part 0.015 H above the lower edge (the rider bobs only while hovering).
    const { below } = softSpan(world);
    const close = low + (0.015 * WORLD_H + below) / WORLD_H;
    world.update(at(close, 2), FRAME);
    expect(softGapH(world, tree, 'low')).toBeLessThanOrEqual(FLICK_REACH_H);
    expect(layer(world).flicksStarted).toBe(1);
    expect(layer(world).flickAge(tree.x, 2.1).low).toBeCloseTo(0.1, 9);
    expect(layer(world).flickAge(tree.x, 2 + FLICK_SECONDS + 0.01).low).toBeNull();
    // 0.025 H away: no flick.
    const far = low + (0.025 * WORLD_H + below) / WORLD_H;
    world.update(at(far, 2.2), FRAME);
    expect(softGapH(world, tree, 'low')).toBeGreaterThan(FLICK_REACH_H);
    // Staying close does not flick again; moving away and back does.
    world.update(at(close, 2.4), FRAME);
    world.update(at(close, 2.45), FRAME);
    expect(layer(world).flicksStarted).toBe(2);
    world.update(at(tree.openingY, 2.5), FRAME);
    world.update(at(close, 2.9), FRAME);
    expect(layer(world).flicksStarted).toBe(3);
    world.dispose();
  });

  it('flicks nothing on a clean pass through the middle of any opening, nose up or down, and nothing for a protected rider far below or above an edge', () => {
    // Every opening height the W1 levels and an Endless run serve, at the widest trunk.
    const heights = new Set<number>();
    for (const level of [...Array.from({ length: 8 }, (_, i) => flightLevel(`w1-${i + 1}`)!), 'endless' as const]) {
      for (const run of botFlight(level, 60 * 60)) for (const t of run.view().trees) heights.add(+t.open.toFixed(4));
    }
    expect(heights.size).toBeGreaterThan(1);
    const smallest = Math.min(...heights);
    for (const open of heights) {
      const tree: FlightTreeData = { x: 2, width: 0.09, openingY: 0.5, openingHeight: open };
      for (const lift of [0.05, 0.3, 1.5]) {
        const world = new FlightWorld('w1', defaultLook, { raised: true });
        for (let k = 0; k <= 40; k++) {
          const x = tree.x - 0.3 + (k / 40) * 0.6;
          world.update(sceneFrame({ islander: { x, y: tree.openingY, secondsSinceLift: lift, hovering: false }, trees: [tree], clock: 1 + k / 60 }), FRAME);
        }
        expect(layer(world).flicksStarted, `opening ${open} H, ${lift} s after a lift`).toBe(0);
        world.dispose();
      }
    }
    // A protected rider passes through the trunk well below the lower edge and well above the upper edge.
    const tree: FlightTreeData = { x: 2, width: 0.09, openingY: 0.5, openingHeight: smallest };
    for (const y of [tree.openingY - smallest / 2 - 0.22, tree.openingY + smallest / 2 + 0.22]) {
      const world = new FlightWorld('w1', defaultLook, { raised: true });
      for (let k = 0; k <= 40; k++) {
        const x = tree.x - 0.3 + (k / 40) * 0.6;
        world.update(sceneFrame({ islander: { x, y, secondsSinceLift: 0.3, hovering: false, protected: true }, trees: [tree], clock: 1 + k / 60 }), FRAME);
        expect(Math.min(softGapH(world, tree, 'low'), softGapH(world, tree, 'high'))).toBeGreaterThan(FLICK_REACH_H);
      }
      expect(layer(world).flicksStarted, `protected rider at ${y.toFixed(3)} H`).toBe(0);
      world.dispose();
    }
    console.log('opening heights served (H)', [...heights].sort());
  });

  it('flicks by the ride\'s own posed soft parts, discs or one box, when it hands them over (the seam #461 and #468 fill)', () => {
    const rider = { x: 0, y: 0, worldX: 3, worldY: 4, noseDeg: 90, hoverBlend: 0, hovering: false, visible: true, protected: false };
    const out = softReach();
    // The stand-in: its parts posed about the drawn oval centre by the nose angle, none past 1.25 u from it.
    riderSoftReach(rider, out);
    expect(out.count).toBe(STAND_IN_SOFT_PARTS.length);
    for (let i = 0; i < out.count; i++) {
      const p = STAND_IN_SOFT_PARTS[i];
      expect(out.parts[i].x).toBeCloseTo(3 - p.y, 9);
      expect(out.parts[i].y).toBeCloseTo(4 + p.x, 9);
      expect(Math.hypot(p.x, p.y) + p.r).toBeLessThanOrEqual(1.25 + 1e-9);
    }
    // The oval is the rider's own drawn centre, 0.06 H across.
    expect(out.oval).toEqual({ x: 3, y: 4, r: 0.3 });
    // The ride's own discs: taken as given.
    riderSoftReach(rider, out, [{ x: 1, y: 2, r: 0.1 }]);
    expect(out.count).toBe(1);
    expect(out.parts[0]).toEqual({ x: 1, y: 2, r: 0.1, hw: 0, hh: 0 });
    expect(softPartNear(out, 1.2, 2, 0, 5, 0.15)).toBe(true);
    expect(softPartNear(out, 1.3, 2, 0, 5, 0.15)).toBe(false);
    // The ride's one box round heads and wings: taken as given, as a box.
    riderSoftReach(rider, out, { left: 0, right: 1, bottom: 1.5, top: 2.5 });
    expect(out.count).toBe(1);
    expect(out.parts[0]).toEqual({ x: 0.5, y: 2, r: 0, hw: 0.5, hh: 0.5 });
    expect(softPartNear(out, 1.15, 2, -1, 1.4, 0.2)).toBe(true);
    expect(softPartNear(out, 1.25, 2, -1, 1.4, 0.2)).toBe(false);
    // The oval counts only when it passes into the box itself, and on its own (soft parts are not the oval).
    expect(ovalInFringe(out, 3.29, 5, 0, 1)).toBe(false);
    expect(ovalInFringe(out, 2, 2.75, 3.9, 4.1)).toBe(true);
    expect(ovalInFringe(out, 2, 2.69, 3.9, 4.1)).toBe(false);
    expect(softPartNear(out, 2, 2.75, 3.9, 4.1, 0)).toBe(false);
  });

  it('flicks when the rider\'s oval passes into a skirt\'s leaves, even with no soft part near', () => {
    const tree: FlightTreeData = { x: 2, width: 0.07, openingY: 0.5, openingHeight: 0.32 };
    const low = tree.openingY - tree.openingHeight / 2;
    const world = new FlightWorld('w1', defaultLook, { raised: true });
    // The ride hands no soft parts: only the oval can reach the fringe.
    (world as unknown as { raisedInput: { softParts: readonly never[] } }).raisedInput.softParts = [];
    const fly = (xH: number, yH: number, clock: number) => world.update(sceneFrame({ islander: { x: xH, y: yH, secondsSinceLift: 0.3, hovering: false, protected: true }, trees: [tree], clock }), FRAME);
    // Beside the trunk, level with the skirt, short of its leaves: nothing.
    const besideX = tree.x - tree.width / 2 - (SKIRT_REACH + 0.32) / WORLD_H;
    fly(besideX, low - 0.02, 1);
    expect(layer(world).flicksStarted, 'short of the leaves').toBe(0);
    // Into the skirt's leaves beside the trunk (not touching the trunk): the edge flicks.
    const intoX = tree.x - tree.width / 2 - 0.32 / WORLD_H;
    fly(intoX, low - 0.02, 1.1);
    expect(layer(world).flicksStarted, 'the oval in the skirt').toBe(1);
    expect(layer(world).flickAge(tree.x, 1.15).low).not.toBeNull();
    // The oval really is among drawn skirt leaves: some leaf point of the left-hand spray lies inside it.
    const r = world.riderPlacementNow;
    const L = layer(world);
    let inside = false;
    const pos = L.skirtL.geometry.getAttribute('position');
    for (let i = 0; i < L.skirtL.count && !inside; i++) {
      L.skirtL.getMatrixAt(i, _m);
      for (let j = 0; j < pos.count && !inside; j++) {
        _v.fromBufferAttribute(pos, j).applyMatrix4(_m);
        inside = Math.hypot(_v.x - r.worldX, _v.y - r.worldY) <= (ISLANDER_OVAL_W * WORLD_H) / 2;
      }
    }
    expect(inside, 'the oval overlaps skirt leaves').toBe(true);
    world.dispose();
  });

  it('flicks when the oval passes through skirt leaves even after a soft part flicked the edge earlier on the same pass, with the stand-in discs and with a box', () => {
    const tree: FlightTreeData = { x: 2, width: 0.08, openingY: 0.5, openingHeight: 0.34 };
    const low = tree.openingY - tree.openingHeight / 2;
    const leftSide = tree.x - tree.width / 2,
      rightSide = tree.x + tree.width / 2;
    const ovalR = (ISLANDER_OVAL_W * WORLD_H) / 2;
    /** Fly a path at `speed` (H/s) and report when a soft part first flicked the lower edge and the flick on each frame the oval overlaps drawn leaves of `skirt`. */
    const pass = (soft: 'stand-in' | 'box', skirt: 'skirtL' | 'skirtR', from: number, to: number, speed: number, yAt: (x: number) => number) => {
      const world = new FlightWorld('w1', defaultLook, { raised: true });
      const input = (world as unknown as { raisedInput: { softParts?: SoftBox | null } }).raisedInput;
      let firstFlick: number | null = null;
      const overlaps: { clock: number; age: number | null }[] = [];
      for (let n = 0, x = from; x <= to; n++, x = from + speed * n * FRAME) {
        const clock = 1 + n * FRAME,
          y = yAt(x);
        // #468's one box round heads and wings, measured about the oval centre: 0.70 u back, 1.23 u ahead, 0.83 u below, 1.19 u above.
        if (soft === 'box') input.softParts = { left: x * WORLD_H - 0.7, right: x * WORLD_H + 1.23, bottom: y * WORLD_H - 0.83, top: y * WORLD_H + 1.19 };
        world.update(sceneFrame({ islander: { x, y, secondsSinceLift: 0.3, hovering: false, protected: true }, trees: [tree], clock }), FRAME);
        const L = layer(world);
        if (firstFlick === null && L.flicksStarted > 0) firstFlick = clock;
        const r = world.riderPlacementNow,
          mesh = L[skirt],
          pos = mesh.geometry.getAttribute('position');
        let inside = false;
        for (let i = 0; i < mesh.count && !inside; i++) {
          mesh.getMatrixAt(i, _m);
          for (let j = 0; j < pos.count && !inside; j++) {
            _v.fromBufferAttribute(pos, j).applyMatrix4(_m);
            inside = Math.hypot(_v.x - r.worldX, _v.y - r.worldY) <= ovalR;
          }
        }
        if (inside) overlaps.push({ clock, age: L.flickAge(tree.x, clock).low });
      }
      world.dispose();
      return { firstFlick, overlaps };
    };
    const cases = {
      // Toward the trunk, level with the skirt: the forward wing tip (or the box's leading edge) reaches the fringe first.
      'stand-in approach into the left skirt': pass('stand-in', 'skirtL', leftSide - 0.3, leftSide - 0.02, 0.22, () => low - 0.02),
      'box approach into the left skirt': pass('box', 'skirtL', leftSide - 0.3, leftSide - 0.02, 0.25, () => low - 0.02),
      // Over the lower edge (the low wing tip keeps the edge latched), then a dip into the right skirt just past the trunk.
      'stand-in exit dip into the right skirt': pass('stand-in', 'skirtR', tree.x - 0.12, rightSide + 0.05, 0.25, x => {
        const u = Math.min(1, Math.max(0, (x - rightSide) / 0.02));
        return low + 0.05 - u * 0.07;
      }),
    };
    for (const [label, { firstFlick, overlaps }] of Object.entries(cases)) {
      expect(overlaps.length, `${label}: the oval passes through drawn leaves`).toBeGreaterThanOrEqual(8);
      // The case that hid it: a soft part flicked the edge first, and that flick ends (or has ended) while the body is
      // among the leaves; with one latch for both, the body got nothing more.
      expect(firstFlick, `${label}: a soft part flicked first`).not.toBeNull();
      expect(overlaps[0].clock - firstFlick!, `${label}: that flick was well under way before the oval came`).toBeGreaterThan(OVAL_RESTART_AFTER + FRAME);
      expect(overlaps[0].clock - firstFlick! + 8 * FRAME, `${label}: and it would end within the body's first 8 frames there`).toBeGreaterThan(FLICK_SECONDS);
      // The body among the leaves gets its own flick, from its first frame there.
      for (const o of overlaps.slice(0, 8)) expect(o.age, `${label} at ${o.clock.toFixed(3)} s`).not.toBeNull();
      expect(overlaps[0].age!, `${label}: started as the oval came`).toBeLessThan(OVAL_RESTART_AFTER + FRAME);
    }
  });

  it('with the ride, flicks an edge on the same frame a wing disc of the ride first comes within 0.02 H of its fringe', () => {
    const tree: FlightTreeData = { x: 2, width: 0.08, openingY: 0.5, openingHeight: 0.34 };
    const low = tree.openingY - tree.openingHeight / 2;
    const wx = tree.x * WORLD_H,
      w = tree.width * WORLD_H,
      lowY = low * WORLD_H;
    const x0 = wx - w / 2 - SKIRT_REACH,
      x1 = wx + w / 2 + SKIRT_REACH;
    const near = FLICK_REACH_H * WORLD_H;
    const gap = (d: { x: number; y: number; r: number }) => shapeGap({ ...d, hw: 0, hh: 0 }, x0, x1, lowY - FRINGE_DEPTH, lowY);
    const world = new FlightWorld('w1', defaultLook, { raised: true, ride: true, effects: createFlightEffectsSlot });
    // The ride's discs: Tavi's head, the rider's head, then each wing's arm and hand.
    let before: { x: number; y: number; r: number }[] = [];
    let found = false;
    // Sink slowly through the opening straight over the trunk until the lower edge flicks.
    for (let n = 0; n < 600 && !found; n++) {
      const clock = 1 + n * FRAME;
      world.update(sceneFrame({ islander: { x: tree.x, y: tree.openingY - n * 0.0015, secondsSinceLift: 0.3, hovering: false, protected: true }, trees: [tree], clock }), FRAME);
      const discs = world.riderSoftParts!.map(d => ({ ...d }));
      expect(discs.length).toBe(6);
      if (layer(world).flicksStarted > 0) {
        found = true;
        // It flicks this very frame, from this frame's discs: one of them is within reach now, none was a frame ago.
        expect(layer(world).flickAge(tree.x, clock).low).toBe(0);
        const reached = discs.map(gap);
        const first = reached.indexOf(Math.min(...reached));
        expect(reached[first], 'a disc within 0.02 H of the fringe').toBeLessThanOrEqual(near);
        expect(first, 'the disc that reached it is a wing\'s (arm or hand)').toBeGreaterThanOrEqual(2);
        for (const g of before.map(gap)) expect(g, 'no disc was within reach the frame before').toBeGreaterThan(near);
        // Not the body: the hit oval is still clear of the fringe.
        expect(ovalInFringe(riderSoftReach(world.riderPlacementNow, softReach(), []), x0, x1, lowY - FRINGE_DEPTH, lowY)).toBe(false);
      }
      before = discs;
    }
    expect(found, 'the edge flicked').toBe(true);
    world.dispose();
  });

  it('Reduce Motion removes drifting decoration, moving light shafts, the flick and the bursts, and keeps the flying', () => {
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
    for (const reducedMotion of [true, false]) {
      const world = new FlightWorld('w1', defaultLook, { raised: true, effects: createFlightEffectsSlot });
      const shots: number[][] = [];
      const riders: number[] = [];
      for (const [k, clock] of [1, 1.37, 2.9].entries()) {
        // The rider grazes the first tree's lower edge, a golden fruit is taken and a hit lands each time.
        world.update(
          sceneFrame({
            islander: { x: 1, y: 0.37 + k * 0.01, secondsSinceLift: 0.2, hovering: false },
            trees,
            fruit,
            clock,
            reducedMotion,
            effects: { hit: { clock, x: 1, y: 0.4, treeX: 1 }, collected: [{ clock, x: 1.4, y: 0.5, kind: 'golden', inLine: 0 }], soft: { clock, kind: 'landing', x: 1, y: 0 } },
          }),
          FRAME,
        );
        shots.push(snapshot(world));
        riders.push(world.riderPlacementNow.worldY);
        const L = layer(world);
        if (reducedMotion) {
          expect(L.shafts.count, 'no light shafts').toBe(0);
          expect(L.sparks.count + L.puffs.count, 'no bursts').toBe(0);
        } else {
          expect(L.shafts.count, 'light shafts by day').toBeGreaterThan(0);
          expect(L.sparks.count, 'bursts').toBeGreaterThan(0);
        }
      }
      if (reducedMotion) {
        // Nothing sways, drifts, pulses or flicks: the same drawing at every moment.
        expect(shots[1]).toEqual(shots[0]);
        expect(shots[2]).toEqual(shots[0]);
        expect(layer(world).flicksStarted).toBe(0);
      } else {
        expect(shots[1]).not.toEqual(shots[0]);
        expect(layer(world).flicksStarted).toBeGreaterThan(0);
      }
      // The flying stays: the rider is drawn where the rules put it.
      expect(riders[2]).toBeGreaterThan(riders[0]);
      if (reducedMotion) {
        // Turned off again with the same hit and landing still the latest: neither plays late.
        world.update(sceneFrame({ trees, clock: 3, effects: { hit: { clock: 2.9, x: 1, y: 0.4, treeX: 1 }, collected: [], soft: { clock: 2.9, kind: 'landing', x: 1, y: 0 } } }), FRAME);
        expect(layer(world).sparks.count + layer(world).puffs.count, 'no late burst').toBe(0);
      }
      world.dispose();
    }
  });

  it('draws every see-through layer (light shafts, haze, glows, puffs and sparkles) facing the camera and on screen', () => {
    const trees: FlightTreeData[] = Array.from({ length: 8 }, (_, i) => ({ x: 1 + i * 0.4, width: 0.08, openingY: 0.5, openingHeight: 0.3 }));
    const fruit: FlightFruitData[] = trees.map(t => ({ x: t.x + 0.2, y: t.openingY, kind: 'golden' as const }));
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    for (const timeOfDay of ['day', 'sunset'] as const) {
      for (const size of [SIZES[0], SIZES[3]]) {
        const world = new FlightWorld('w1', defaultLook, { raised: true, effects: createFlightEffectsSlot, atmosphere: { timeOfDay, weather: 'clear' } });
        world.update(
          sceneFrame({
            islander: { x: 1.2, y: 0.5, secondsSinceLift: 0.3, hovering: false },
            trees,
            fruit,
            width: size.w,
            height: size.h,
            clock: 2,
            effects: { hit: { clock: 1.9, x: 1.2, y: 0.5, treeX: 1.2 }, collected: [{ clock: 1.95, x: 1.2, y: 0.5, kind: 'golden', inLine: 0 }], soft: { clock: 1.9, kind: 'landing', x: 1.2, y: 0 } },
          }),
          FRAME,
        );
        const L = layer(world);
        for (const [name, mesh] of [['shafts', L.shafts], ['haze', L.veils], ['glows', L.glows], ['puffs', L.puffs], ['sparks', L.sparks], ['twinkles', L.twinkles]] as const) {
          const mat = mesh.material as MeshBasicMaterial;
          expect(mesh.visible, `${timeOfDay} ${size.label}: ${name} shown`).toBe(true);
          const pos = mesh.geometry.getAttribute('position');
          const alpha = mesh.geometry.getAttribute('color');
          const instances = (mesh as InstancedMesh).isInstancedMesh ? (mesh as InstancedMesh).count : 1;
          let front = 0,
            back = 0,
            seen = 0;
          for (let i = 0; i < instances; i++) {
            if ((mesh as InstancedMesh).isInstancedMesh) (mesh as InstancedMesh).getMatrixAt(i, _m);
            else _m.identity();
            _m.premultiply(mesh.matrixWorld);
            for (let t = 0; t < pos.count; t += 3) {
              a.fromBufferAttribute(pos, t).applyMatrix4(_m).project(world.camera);
              b.fromBufferAttribute(pos, t + 1).applyMatrix4(_m).project(world.camera);
              c.fromBufferAttribute(pos, t + 2).applyMatrix4(_m).project(world.camera);
              const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
              if (Math.abs(area) < 1e-12) continue;
              if (area > 0) front++;
              else back++;
              const lit = !alpha || alpha.itemSize < 4 || Math.max(alpha.getW(t), alpha.getW(t + 1), alpha.getW(t + 2)) > 0;
              // On screen: the triangle's box overlaps the screen, in front of the camera.
              const onScreen = Math.max(a.x, b.x, c.x) >= -1 && Math.min(a.x, b.x, c.x) <= 1 && Math.max(a.y, b.y, c.y) >= -1 && Math.min(a.y, b.y, c.y) <= 1 && Math.max(a.z, b.z, c.z) <= 1;
              if (area > 0 && lit && onScreen) seen++;
            }
          }
          // The materials draw front faces only (or both sides), so a back-facing triangle draws nothing.
          if (mat.side !== DoubleSide) expect(back, `${timeOfDay} ${size.label}: ${name} faces away`).toBe(0);
          expect(front, `${timeOfDay} ${size.label}: ${name} has triangles facing the camera`).toBeGreaterThan(0);
          expect(seen, `${timeOfDay} ${size.label}: ${name} draws something on screen`).toBeGreaterThan(0);
          expect(mat.opacity, `${timeOfDay} ${size.label}: ${name} is not clear`).toBeGreaterThan(0);
        }
        world.dispose();
      }
    }
  });

  it('keeps every fringe within 0.02 H into the opening and its skirt within 0.04 H past the trunk\'s side at the corners of the screen, at the flick\'s widest moments and at rest', () => {
    let worst = { side: 0, skirtSide: 0, into: 0 };
    for (const size of [...SIZES, { label: 'phone portrait', w: 390, h: 844, clear: 0.24 }, { label: 'wider than any device', w: 2400, h: 1000, clear: 0.16 }]) {
      const view = flightView(size.w, size.h, undefined, size.clear);
      for (const openingY of [0.21, 0.79]) {
        for (const edge of [0.02, 0.98]) {
          // Two of the flick's widest moments into the opening, and at rest after it, where the skirt spreads widest.
          for (const age of [FLICK_SECONDS / 6, FLICK_SECONDS / 2, FLICK_SECONDS * 2]) {
            const world = new FlightWorld('w1', defaultLook, { raised: true });
            const tree: FlightTreeData = { x: 3, width: 0.09, openingY, openingHeight: 0.28 };
            // Start the flick with the rider at the lower edge, then fly on so the tree stands at the screen's edge.
            const low = openingY - tree.openingHeight / 2;
            world.update(sceneFrame({ islander: { x: tree.x, y: openingY, secondsSinceLift: 0.3, hovering: false }, trees: [tree], width: size.w, height: size.h, clearTop: size.clear, clock: 1 }), FRAME);
            const { below, above } = softSpan(world);
            world.update(sceneFrame({ islander: { x: tree.x, y: low + (below + 0.05) / WORLD_H, secondsSinceLift: 0.3, hovering: false }, trees: [tree], width: size.w, height: size.h, clearTop: size.clear, clock: 2 }), FRAME);
            world.update(sceneFrame({ islander: { x: tree.x, y: openingY + tree.openingHeight / 2 - (above + 0.05) / WORLD_H, secondsSinceLift: 0.3, hovering: false }, trees: [tree], width: size.w, height: size.h, clearTop: size.clear, clock: 2.0001 }), FRAME);
            const flicks = layer(world).flicksStarted;
            expect(flicks, `${size.label}: both edges flick`).toBe(2);
            // The islander's x that puts the tree's centre at this share of the screen's width.
            const islanderX = tree.x - (edge - view.islanderScreenX) * view.visibleWidthH;
            // Well away from both edges, so nothing starts a new flick (at rest the edge must be still).
            world.update(sceneFrame({ islander: { x: islanderX, y: openingY < 0.5 ? 0.75 : 0.25, secondsSinceLift: 0.3, hovering: false }, trees: [tree], width: size.w, height: size.h, clearTop: size.clear, clock: 2 + age }), FRAME);
            const L = layer(world);
            const resting = age >= FLICK_SECONDS;
            if (resting) expect(L.flickAge(tree.x, 2 + age).low, `${size.label}: at rest`).toBeNull();
            else expect(L.flickAge(tree.x, 2 + age).low, `${size.label}: still flicking`).not.toBeNull();
            expect(L.flicksStarted).toBe(flicks);
            const centre = projectedPoint(world, tree.x, openingY).x / world.currentView.visibleWidthH;
            expect(Math.abs(centre - edge), `${size.label}: the tree stands at ${edge} of the width`).toBeLessThan(0.05);
            const f = fringeOverreach(world, [tree]);
            expect(f.count).toBe(2);
            expect(f.skirts).toBe(4);
            expect(f.side, `${size.label} ${openingY} ${edge} ${age}`).toBeLessThanOrEqual(FRINGE_LIMIT_H);
            expect(f.skirtSide, `${size.label} ${openingY} ${edge} ${age} skirt`).toBeLessThanOrEqual(SKIRT_LIMIT_H);
            expect(f.into, `${size.label} ${openingY} ${edge} ${age}`).toBeLessThanOrEqual(FRINGE_LIMIT_H);
            worst = { side: Math.max(worst.side, f.side), skirtSide: Math.max(worst.skirtSide, f.skirtSide), into: Math.max(worst.into, f.into) };
            world.dispose();
          }
        }
      }
    }
    console.log('fringe overreach at the screen corners, at the flick\'s widest and at rest (H)', worst);
  });

  it('draws at most 120 calls and 120,000 triangles on the widest screen, with the heaviest Islander, and reports both ways', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const look = heaviestLook();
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
    type Peak = { drawCalls: number; triangles: number };
    const peaks: Record<string, Peak & { today: Peak; withRide: Peak }> = {};
    // Each with the header's share of the top the board clears (Board.tsx `clearShare`, as SIZES above): the view
    // widens to keep the playfield below it, so leaving it out under-counts landscape by about 1,500 triangles.
    for (const vp of [
      { label: '390x844 portrait', width: 390, height: 844, clear: 0.24 },
      { label: '844x390 landscape', width: 844, height: 390, clear: 0.16 },
      { label: '932x430 widest phone', width: 932, height: 430, clear: 0.16 },
      { label: '744x1133 iPad mini portrait', width: 744, height: 1133, clear: 0.14 },
      { label: '1133x744 iPad mini landscape', width: 1133, height: 744, clear: 0.11 },
      { label: '1024x768 iPad', width: 1024, height: 768, clear: 0.11 },
      { label: '1366x768', width: 1366, height: 768, clear: 0.11 },
      { label: '2400x1000 wider than any device', width: 2400, height: 1000, clear: 0.11 },
    ]) {
      // The raised forest with today's glider, today's scene, and the switch on: the forest and the ride (#468).
      const counts = [{ raised: true }, { raised: false }, { raised: true, ride: true }].map(on => {
        const world = new FlightWorld('w1', look, { ...on, effects: createFlightEffectsSlot, atmosphere: { timeOfDay: 'sunset', weather: 'rain' } });
        let peak = { drawCalls: 0, triangles: 0 };
        for (let s = 0; s <= 48; s++) {
          const clock = 4 + s / 60;
          world.update(
            {
              islander: { x: 0.6 + s * 0.024, y: 0.5, secondsSinceLift: 0.3, hovering: false },
              trees,
              fruit,
              wind: { direction: 1, state: 'blowing', secondsRemaining: 2 },
              width: vp.width,
              height: vp.height,
              clearTop: vp.clear,
              clock,
              reducedMotion: false,
              effects: { hit: { clock: 4, x: 0.7, y: 0.5, treeX: 0.7 }, collected: s % 4 ? [] : [{ clock, x: 0.7, y: 0.5, kind: 'golden', inLine: 0 }], soft: { clock: 4.1, kind: 'landing', x: 0.7, y: 0 } },
            },
            1 / 60,
          );
          const st = world.measureFrameStats();
          if (st.triangles > peak.triangles) peak = { drawCalls: Math.max(st.drawCalls, peak.drawCalls), triangles: st.triangles };
          else peak.drawCalls = Math.max(st.drawCalls, peak.drawCalls);
        }
        world.dispose();
        return peak;
      });
      peaks[vp.label] = { ...counts[0], today: counts[1], withRide: counts[2] };
      expect(counts[0].drawCalls, `${vp.label} draw calls`).toBeLessThanOrEqual(120);
      expect(counts[0].triangles, `${vp.label} triangles`).toBeLessThanOrEqual(120_000);
      // The ride (#461, about 11,000) still has to fit under 120,000: on every phone the raised forest alone stays at or under 90,000.
      if (vp.width <= 932) expect(counts[0].triangles, `${vp.label} triangles, room for the ride`).toBeLessThanOrEqual(90_000);
      // And with the ride itself, the whole scene stays inside the budget everywhere.
      expect(counts[2].drawCalls, `${vp.label} draw calls with the ride`).toBeLessThanOrEqual(120);
      expect(counts[2].triangles, `${vp.label} triangles with the ride`).toBeLessThanOrEqual(120_000);
    }
    console.log('raised forest peak while scrolling the densest forest (heaviest Islander, effects busy), with today\'s and with the ride', peaks);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('grows nothing over ten flights in a row and leaves nothing behind after each', () => {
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
      const sky = n % 2 ? { timeOfDay: 'night' as const, weather: 'rain' as const } : { timeOfDay: 'sunset' as const, weather: 'clear' as const };
      const stage = new FlightStage({ world: 'w1', look: defaultLook, raised: true, scenery: n % 3 === 2 ? endlessScenery() : undefined });
      let peak = 0,
        frame = 0;
      for (const run of botFlight(n % 3 === 2 ? 'endless' : W11, 60 * 20)) {
        stage.update(run.view(), FRAME, n % 2 ? 932 : 390, n % 2 ? 430 : 844, false, frame > 400 ? { timeOfDay: 'day', weather: 'leaves' } : sky);
        if (frame++ % 30 === 0) {
          watch(stage.world.scene);
          peak = Math.max(peak, live.geometries.size + live.materials.size + live.textures.size + live.instanced.size);
        }
      }
      stage.dispose();
      expect(live.geometries.size, `geometries left after flight ${n + 1}`).toBe(0);
      expect(live.materials.size, `materials left after flight ${n + 1}`).toBe(0);
      expect(live.textures.size, `textures left after flight ${n + 1}`).toBe(0);
      expect(live.instanced.size, `instanced meshes left after flight ${n + 1}`).toBe(0);
      peaks.push(peak);
    }
    expect(Math.max(...peaks)).toBe(Math.max(peaks[0], peaks[1]));
  });

  it('lights trees, fruit and the rider nearly as brightly as today under every Home sky, with more shading, and every weather shown', () => {
    /** Light reaching a surface facing the camera, and a surface facing away from the key, by luminance. */
    const light = (world: FlightWorld) => {
      const w = inside(world);
      const lum = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      const toKey = w.sunLight.position.clone().normalize();
      const key = lum(w.sunLight.color.clone().multiplyScalar(w.sunLight.intensity));
      const fill = lum(w.hemiLight.color.clone().lerp(w.hemiLight.groundColor, 0.5).multiplyScalar(w.hemiLight.intensity)) + w.ambientLight.intensity;
      // A face toward the camera takes the key's share; a face turned from the sun has only the fill.
      const front = key * Math.max(0, toKey.z) + fill;
      return { front, contrast: front / fill };
    };
    const report: Record<string, { front: number; today: number; contrast: number; todayContrast: number }> = {};
    for (const timeOfDay of timesOfDay) {
      for (const weather of weatherKinds) {
        const atmosphere = { timeOfDay, weather };
        const raised = new FlightWorld('w1', defaultLook, { raised: true, atmosphere });
        const today = new FlightWorld('w1', defaultLook, { atmosphere });
        for (const w of [raised, today]) w.update(sceneFrame({ trees: [], atmosphere, clock: 3 }), FRAME);
        const r = light(raised),
          t = TODAY_LIGHT[timeOfDay],
          was = light(today);
        asToday(was.front, t.front, `${timeOfDay} ${weather} front`);
        asToday(was.contrast, t.contrast, `${timeOfDay} ${weather} contrast`);
        report[`${timeOfDay} ${weather}`] = { front: +r.front.toFixed(3), today: +t.front.toFixed(3), contrast: +r.contrast.toFixed(3), todayContrast: +t.contrast.toFixed(3) };
        expect(r.front, `${timeOfDay} ${weather}: nearly as bright`).toBeGreaterThanOrEqual(t.front * 0.85);
        expect(r.contrast, `${timeOfDay} ${weather}: more shading`).toBeGreaterThan(t.contrast);
        expect(layer(raised).rim.intensity, `${timeOfDay} rim light`).toBeGreaterThan(0);
        // The same weather shows as today.
        const shown = (w: FlightWorld) => ['weatherLeaves', 'weatherSnow', 'weatherRain', 'weatherFireflies'].map(k => (w as unknown as Record<string, Batch>)[k].mesh.count);
        expect(shown(today)).toEqual(TODAY_WEATHER[weather]);
        expect(shown(raised)).toEqual(TODAY_WEATHER[weather]);
        const sky = resolveFlightLook('w1', atmosphere).raised!.skies[timeOfDay];
        expect(Math.max(...sky.hazeStrength), 'haze stays soft').toBeLessThanOrEqual(0.55);
        raised.dispose();
        today.dispose();
      }
    }
    console.log('light on a face toward the camera, and key-to-fill contrast, raised and today', Object.fromEntries(timesOfDay.map(d => [d, report[`${d} ${weatherKinds[0]}`]])));
  });

  it('draws a world without a raised look as today, even with the look on (Worlds 2 to 6 have their own since #465: tests/flight-raised-worlds.test.ts)', () => {
    // Each of Worlds 2 to 6 in turn with its raised look taken away for this test: the forest falls back to today's drawing.
    const looks = FLIGHT_LOOKS as Record<string, FlightWorldLook>;
    for (const id of ['w2', 'w3', 'w4', 'w5', 'w6'] as const) {
      const real = looks[id];
      looks[id] = { ...real, raised: undefined };
      try {
        const raised = new FlightWorld(id, defaultLook, { raised: true });
        const today = new FlightWorld(id, defaultLook);
        const trees: FlightTreeData[] = [{ x: 1.3, width: 0.08, openingY: 0.5, openingHeight: 0.3 }];
        for (const w of [raised, today]) w.update(sceneFrame({ trees, clock: 2 }), FRAME);
        expect(layer(raised).root.visible).toBe(false);
        expect(raised.measureFrameStats()).toEqual(today.measureFrameStats());
        expect(inside(raised).sunLight.color.getHex()).toBe(inside(today).sunLight.color.getHex());
        expect(inside(raised).sunLight.position.toArray()).toEqual(inside(today).sunLight.position.toArray());
        raised.dispose();
        today.dispose();
      } finally {
        looks[id] = real;
      }
    }
    // As shipped at step 2, Endless passes through all six worlds, and each has its own raised look, so it flies a
    // raised forest throughout.
    expect(endlessScenery()).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    for (const id of endlessScenery()) expect(looks[id].raised, id).toBeDefined();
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

/** The heaviest Islander a child can choose, one category at a time (as tests/flight-world-scene.test.ts). */
function heaviestLook(): IslanderLook {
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
  return look;
}
