/**
 * #462 (spec amendment 2, "The look"): the raised forest for Sunset Forest and Endless, on the scene seam
 * (building, updating and freeing the forest without a screen) and the view seam.
 *
 * With the look on: drawn trunk edges match the counted edges within 1% of H and each leafy fringe reaches at
 * most 0.02 H past its trunk's edge, for every opening a W1 seed and an Endless run serve, flicks included;
 * the canopy and its vines stay above the cloud layer and the ferns below the leaf line, as drawn, at every
 * size; the next tree is on screen 1.5 s ahead; Reduce Motion removes drifting decoration, moving light
 * shafts and the flick; the flick follows distance, never a hit; the drawing limits hold on the widest screen
 * and ten flights grow nothing; every Home sky lights the playfield at least as well as today.
 * With it off (`RIDE_LOOK` as shipped), the scene is exactly today's.
 */
import { describe, expect, it, vi } from 'vitest';
import { Color, Matrix4, Vector3, type BufferGeometry, type InstancedMesh, type Light, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import { accessories, defaultLook, hairStyles, hats, outfits, type IslanderLook } from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { RIDE_LOOK } from '../src/arcade/games/fruit-bat-flight/play/switch';
import { endlessScenery } from '../src/arcade/games/fruit-bat-flight/play/choose';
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
  type FlightFruitData,
  type FlightSceneFrame,
  type FlightTreeData,
} from '../src/arcade/games/fruit-bat-flight/three';
import { FLICK_SECONDS, FRINGE_LIMIT_H, riderSoftReach, type RaisedForest } from '../src/arcade/games/fruit-bat-flight/three/raisedForest';
import { createFlightEffectsSlot } from '../src/arcade/games/fruit-bat-flight/three/effects';
import { wantsTap } from './helpers/flight';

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
  fringeLow: InstancedMesh;
  fringeHigh: InstancedMesh;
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

/**
 * How far each fringe reaches past its own trunk (H), as drawn: sideways past the trunk's counted sides, and
 * up (lower edge) or down (upper edge) into the opening. Fringes are matched to trees by their place.
 */
function fringeOverreach(world: FlightWorld, trees: readonly FlightTreeData[]): { side: number; into: number; count: number } {
  const L = layer(world);
  const out = { side: 0, into: 0, count: 0 };
  for (const [mesh, upper] of [[L.fringeLow, false], [L.fringeHigh, true]] as const) {
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, _m);
      const wx = _m.elements[12] / WORLD_H,
        wy = _m.elements[13] / WORLD_H;
      const t = trees.find(tr => Math.abs(tr.x - wx) < 1e-5 && Math.abs((upper ? tr.openingY + tr.openingHeight / 2 : tr.openingY - tr.openingHeight / 2) - wy) < 1e-5);
      expect(t, 'every fringe sits on an opening edge').toBeTruthy();
      const left = projectedPoint(world, t!.x - t!.width / 2, wy).x,
        right = projectedPoint(world, t!.x + t!.width / 2, wy).x,
        edge = projectedPoint(world, t!.x, wy).y;
      out.count++;
      for (let j = 0; j < pos.count; j++) {
        _v.fromBufferAttribute(pos, j).applyMatrix4(_m).project(world.camera);
        const x = ((_v.x + 1) / 2) * world.currentView.visibleWidthH,
          y = ((_v.y + 1) / 2) * world.currentView.visibleHeightH;
        out.side = Math.max(out.side, left - x, x - right);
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

describe('the switch', () => {
  it('ships off', () => {
    expect(RIDE_LOOK).toBe(false);
  });

  it('off, the scene is exactly today\'s: the same meshes, shapes, lights and drawing through a whole flight', () => {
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
      // As the board builds it with the switch as shipped, and as today's board built it (no such option).
      const shipped = new FlightStage({ world: 'w1', scenery: level === 'endless' ? endlessScenery() : undefined, look: defaultLook, raised: RIDE_LOOK });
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
  });
});

describe('the raised forest', () => {
  it('draws trunk edges within 1% of H and every fringe within 0.02 H of its trunk, for every opening a W1 seed and an Endless run serve', () => {
    const worst = { side: 0, edge: 0, fringeSide: 0, fringeInto: 0, fringes: 0, flicked: 0, openings: 0 };
    for (const size of [SIZES[0], SIZES[3], SIZES[5]]) {
      for (const [level, frames] of [[W11, 60 * 40], [W18, 60 * 60], ['endless', 60 * 95]] as const) {
        const stage = new FlightStage({ world: 'w1', look: defaultLook, raised: true, scenery: level === 'endless' ? endlessScenery() : undefined });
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
          worst.fringeInto = Math.max(worst.fringeInto, f.into);
          worst.fringes += f.count;
          const tag = `${size.label} ${level === 'endless' ? 'Endless' : level.id} frame ${frame}`;
          expect(e.side, `${tag} trunk side`).toBeLessThan(0.01);
          expect(e.edge, `${tag} opening edge`).toBeLessThan(0.01);
          expect(f.side, `${tag} fringe past the trunk's side`).toBeLessThanOrEqual(FRINGE_LIMIT_H);
          expect(f.into, `${tag} fringe into the opening`).toBeLessThanOrEqual(FRINGE_LIMIT_H);
        }
        worst.flicked += layer(stage.world).flicksStarted;
        worst.openings += seen.size;
        if (level === 'endless') expect(seen.size, `${size.label} Endless reaches past tree 60`).toBeGreaterThan(60);
        else expect(seen.size, `${size.label} ${level.id} serves its trees`).toBeGreaterThanOrEqual(12);
        stage.dispose();
      }
    }
    expect(worst.flicked, 'the bot\'s near passes flick fringes').toBeGreaterThan(0);
    console.log('raised forest: worst drawn-versus-counted (H) over W1-1, W1-8 and Endless', worst);
  });

  it('keeps the canopy and its vines above the cloud layer and the ferns below the leaf line, as drawn, at every size; nothing else enters the playfield', () => {
    const trees: FlightTreeData[] = Array.from({ length: 30 }, (_, i) => ({ x: -1 + i * 0.3, width: 0.09, openingY: 0.25 + (i % 6) * 0.1, openingHeight: 0.3 }));
    const report: Record<string, { canopyLowest: number; fernHighest: number }> = {};
    for (const size of [...SIZES, { label: 'phone portrait', w: 390, h: 844, clear: 0.24 }, { label: 'widest', w: 1366, h: 600, clear: 0.11 }]) {
      for (const clearTop of [0, size.clear]) {
        const world = new FlightWorld('w1', defaultLook, { raised: true });
        let canopyLowest = Infinity,
          fernHighest = -Infinity,
          canopies = 0,
          ferns = 0;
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
          // Light and haze stay behind the playfield (they are see-through and never cover a tree, fruit or the rider).
          expect(L.veils.position.z + Math.max(...Array.from(L.veils.geometry.getAttribute('position').array).filter((_, k) => k % 3 === 2))).toBeLessThanOrEqual(-7);
          for (let i = 0; i < L.shafts.count; i++) {
            L.shafts.getMatrixAt(i, _m);
            expect(_m.elements[14]).toBeLessThanOrEqual(-12);
          }
        }
        expect(canopies, `${size.label} canopy drawn`).toBeGreaterThan(0);
        expect(ferns, `${size.label} ferns drawn`).toBeGreaterThan(0);
        expect(canopyLowest, `${size.label} clear ${clearTop}: canopy above the cloud layer`).toBeGreaterThan(0);
        expect(fernHighest, `${size.label} clear ${clearTop}: ferns below the leaf line`).toBeLessThan(0);
        report[`${size.label} clear ${clearTop}`] = { canopyLowest, fernHighest };
        world.dispose();
      }
    }
    console.log('canopy lowest above the cloud line, fern highest above the leaf line (H, as drawn)', report);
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

  it('flicks an edge for 0.3 s when the rider\'s soft parts come within 0.02 H of it, by distance and never by a hit', () => {
    const tree: FlightTreeData = { x: 1.2, width: 0.08, openingY: 0.5, openingHeight: 0.38 };
    const low = tree.openingY - tree.openingHeight / 2;
    const reachBelow = riderSoftReach({ x: 0, y: 0, worldX: 0, worldY: 0, noseDeg: 0, hoverBlend: 0, hovering: false, visible: true, protected: false }, { left: 0, right: 0, bottom: 0, top: 0 }).bottom;
    const at = (y: number, clock: number, hit = false, reducedMotion = false) =>
      sceneFrame({
        islander: { x: tree.x, y, secondsSinceLift: 0.3, hovering: false },
        trees: [tree],
        clock,
        reducedMotion,
        effects: { hit: hit ? { clock, x: tree.x, y, treeX: tree.x } : null, collected: [] },
      });
    // Far from both edges: the soft parts stay more than 0.02 H away.
    const centre = tree.openingY + (-reachBelow - 1.62) / (2 * WORLD_H);
    const world = new FlightWorld('w1', defaultLook, { raised: true, effects: createFlightEffectsSlot });
    world.update(at(centre, 1), FRAME);
    expect(layer(world).flicksStarted, 'far: no flick').toBe(0);
    // A hit with the rider far from the edge (the rules' own event) starts nothing.
    world.update(at(centre, 1.1, true), FRAME);
    expect(layer(world).flicksStarted, 'a hit is not a flick').toBe(0);
    // Close enough: the lowest soft part 0.015 H above the lower edge. The rider bobs only while hovering.
    const close = low + (0.015 * WORLD_H - reachBelow) / WORLD_H;
    world.update(at(close, 2), FRAME);
    expect(layer(world).flicksStarted).toBe(1);
    expect(layer(world).flickAge(tree.x, 2.1).low).toBeCloseTo(0.1, 9);
    expect(layer(world).flickAge(tree.x, 2 + FLICK_SECONDS + 0.01).low).toBeNull();
    // Staying close does not flick again; moving away and back does.
    world.update(at(close, 2.4), FRAME);
    expect(layer(world).flicksStarted).toBe(1);
    world.update(at(centre, 2.5), FRAME);
    world.update(at(close, 2.9), FRAME);
    expect(layer(world).flicksStarted).toBe(2);
    world.dispose();
  });

  it('Reduce Motion removes drifting decoration, moving light shafts, the flick and the bursts, and keeps the flying', () => {
    const trees: FlightTreeData[] = Array.from({ length: 8 }, (_, i) => ({ x: 1 + i * 0.4, width: 0.08, openingY: 0.5, openingHeight: 0.3 }));
    const fruit: FlightFruitData[] = trees.map(t => ({ x: t.x, y: t.openingY, kind: 'golden' as const }));
    const snapshot = (world: FlightWorld) => {
      const L = layer(world);
      const out: number[] = [];
      for (const mesh of [...L.canopy, L.ferns, L.fringeLow, L.fringeHigh, L.glows, L.twinkles]) {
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
      world.dispose();
    }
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
    const peaks: Record<string, { drawCalls: number; triangles: number; today: { drawCalls: number; triangles: number } }> = {};
    for (const vp of [
      { label: '390x844 portrait', width: 390, height: 844 },
      { label: '844x390 landscape', width: 844, height: 390 },
      { label: '932x430 widest phone', width: 932, height: 430 },
      { label: '1024x768 iPad', width: 1024, height: 768 },
      { label: '1366x768', width: 1366, height: 768 },
      { label: '2400x1000 wider than any device', width: 2400, height: 1000 },
    ]) {
      const counts = [true, false].map(raised => {
        const world = new FlightWorld('w1', look, { raised, effects: createFlightEffectsSlot, atmosphere: { timeOfDay: 'sunset', weather: 'rain' } });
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
      peaks[vp.label] = { ...counts[0], today: counts[1] };
      expect(counts[0].drawCalls, `${vp.label} draw calls`).toBeLessThanOrEqual(120);
      expect(counts[0].triangles, `${vp.label} triangles`).toBeLessThanOrEqual(120_000);
    }
    console.log('raised forest peak while scrolling the densest forest (heaviest Islander, effects busy), with today\'s for comparison', peaks);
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

  it('lights trees, fruit and the rider at least as well as today under every Home sky, with every weather shown', () => {
    /** Light reaching a surface facing the camera, by colour channel, from the key, the fill and the ambient. */
    const lightOnFront = (world: FlightWorld) => {
      const w = inside(world);
      const key = w.sunLight.position.clone().normalize().z;
      const out = new Color(0, 0, 0);
      out.add(w.sunLight.color.clone().multiplyScalar(w.sunLight.intensity * Math.max(0, key)));
      out.add(w.hemiLight.color.clone().lerp(w.hemiLight.groundColor, 0.5).multiplyScalar(w.hemiLight.intensity));
      out.add(new Color(1, 1, 1).multiplyScalar(w.ambientLight.intensity));
      return 0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b;
    };
    for (const timeOfDay of timesOfDay) {
      for (const weather of weatherKinds) {
        const atmosphere = { timeOfDay, weather };
        const raised = new FlightWorld('w1', defaultLook, { raised: true, atmosphere });
        const today = new FlightWorld('w1', defaultLook, { atmosphere });
        for (const w of [raised, today]) w.update(sceneFrame({ trees: [], atmosphere, clock: 3 }), FRAME);
        expect(lightOnFront(raised), `${timeOfDay} ${weather}`).toBeGreaterThanOrEqual(lightOnFront(today) * 0.99);
        expect(layer(raised).rim.intensity, `${timeOfDay} rim light`).toBeGreaterThan(0);
        // The same weather shows as today.
        const shown = (w: FlightWorld) => ['weatherLeaves', 'weatherSnow', 'weatherRain', 'weatherFireflies'].map(k => (w as unknown as Record<string, Batch>)[k].mesh.count);
        expect(shown(raised)).toEqual(shown(today));
        const sky = resolveFlightLook('w1', atmosphere).raised!.skies[timeOfDay];
        expect(Math.max(...sky.hazeStrength), 'haze stays soft').toBeLessThanOrEqual(0.55);
        raised.dispose();
        today.dispose();
      }
    }
  });

  it('draws worlds without a raised look as today, even with the look on (Worlds 2 to 6 take it on with their own palettes)', () => {
    for (const id of ['w2', 'w3', 'w4', 'w5', 'w6'] as const) {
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
    }
    // Endless keeps Sunset Forest's scenery at the checkpoint, so it flies the raised forest throughout.
    expect(endlessScenery()).toEqual(['w1']);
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
