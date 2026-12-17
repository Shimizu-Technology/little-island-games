/**
 * Kiko comes along (p1.09, issue #174). Kiko is drawn from the view and the world's own lanes;
 * these tests drive the real engine, scene and camera the way a player does and look at where he
 * is drawn: never over the square the Islander is hopping to or the next one forward, never in a
 * vehicle's path, wearing the round's outfit within budget, cheering at the right rows.
 */
import { describe, expect, it, vi } from 'vitest';
import { Box3, Color, Vector3, type Mesh, type Object3D } from 'three';
import { defaultLook } from '../src/islander/look';
import { outfitIds, outfitNames, outfitStars, type OutfitId } from '../src/arcade/progress';
import { closetTitle } from '../src/arcade/presentation';
import { arcadeGames } from '../src/arcade/registry';
import { CrossingStage } from '../src/arcade/games/crab-crossing/play/scene';
import { CHEER_EVERY, CHEER_SECONDS, Companion, DECK_HALF, kikoClear, kikoSpot } from '../src/arcade/games/crab-crossing/play/companion';
import { buildKiko, kikoFrameStats, KIKO_COLOURS, KIKO_HALF, KIKO_HEIGHT, KIKO_SCALE, outfitParts, poseClaws, posesAt, SHELL } from '../src/arcade/games/crab-crossing/play/kiko';
import { crossingLevel, crossingSeed } from '../src/arcade/games/crab-crossing/crossing/levels';
import { proved } from '../src/arcade/games/crab-crossing/crossing/proved';
import { botPlay, type BotInput } from '../src/arcade/games/crab-crossing/crossing/bot';
import {
  createCrossing,
  crossingReduce,
  crossingStep,
  crossingView,
  crossingWorld,
  type CrossingState,
  type CrossingView,
} from '../src/arcade/games/crab-crossing/crossing/engine';
import { TICKS_PER_SECOND, type ThingKind } from '../src/arcade/games/crab-crossing/crossing/tuning';
import { lane, laneRow, restRow, thing, thingX, type Row, type World } from '../src/arcade/games/crab-crossing/crossing/world';
import { ISLANDER_SCALED_HEIGHT } from '../src/arcade/games/crab-crossing/three/hop';
import { bambooRaft, islandCanoe, lagoonLog } from '../src/arcade/games/crab-crossing/three/pieces';
import { ROW_SURFACE_Y } from '../src/arcade/games/crab-crossing/three/rows';
import { CrossingWorld } from '../src/arcade/games/crab-crossing/three/CrossingWorld';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const SIX_SIZES = [
  [375, 667],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1133, 744],
  [844, 390],
] as const;
const engine = { step: crossingStep, reduce: crossingReduce };

type P = [number, number];
/** Monotone-chain convex hull. */
function hull(points: P[]): P[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P[] = [],
    upper: P[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
/** The widest gap between two convex polygons along any edge normal; 0 or less when they overlap. */
function gap(a: P[], b: P[]): number {
  let best = -Infinity;
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i],
        q = poly[(i + 1) % poly.length],
        nx = q[1] - p[1],
        ny = p[0] - q[0],
        len = Math.hypot(nx, ny) || 1;
      let aMin = Infinity,
        aMax = -Infinity,
        bMin = Infinity,
        bMax = -Infinity;
      for (const v of a) {
        const d = (v[0] * nx + v[1] * ny) / len;
        aMin = Math.min(aMin, d);
        aMax = Math.max(aMax, d);
      }
      for (const v of b) {
        const d = (v[0] * nx + v[1] * ny) / len;
        bMin = Math.min(bMin, d);
        bMax = Math.max(bMax, d);
      }
      best = Math.max(best, bMin - aMax, aMin - bMax);
    }
  return best;
}

const companionOf = (stage: CrossingStage) => (stage as unknown as { companion: Companion }).companion;

/**
 * Kiko's silhouette on screen, in pixels, from the real camera: one convex hull per mesh he draws
 * (body, each claw, the ripple), each at least as big as what it covers. His shadow lies on the
 * ground and covers nothing.
 */
function kikoOnScreen(stage: CrossingStage, w: number, h: number): P[][] {
  const cam = stage.world.camera,
    kiko = companionOf(stage).kiko,
    v = new Vector3(),
    out: P[][] = [];
  if (!kiko.root.visible) return out;
  kiko.root.updateMatrixWorld(true);
  kiko.root.traverseVisible((o) => {
    const m = o as Mesh;
    if (!m.isMesh || m === kiko.shadow) return;
    const pos = m.geometry.getAttribute('position'),
      pts: P[] = [];
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).project(cam);
      pts.push([((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]);
    }
    out.push(hull(pts));
  });
  return out;
}
/** A square's ground on screen, in pixels. */
function squareOnScreen(stage: CrossingStage, row: number, col: number, y: number, w: number, h: number): P[] {
  const cam = stage.world.camera,
    v = new Vector3();
  return [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ].map(([dr, dc]) => {
    v.set(col + dc - 4, y, -(row + dr)).project(cam);
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] as P;
  });
}
const surfaceY = (world: World, r: number) => {
  const row = r < 0 ? null : world.row(r);
  return !row || row.kind === 'rest' ? 0 : ROW_SURFACE_Y[row.kind === 'water' || row.kind === 'stones' ? 'lagoon' : row.kind];
};
/** The smallest screen gap between Kiko and the square being hopped to and the next square forward; Infinity with no hop. */
function hopGap(stage: CrossingStage, s: CrossingState, w: number, h: number): number {
  const view = crossingView(s);
  if (!view.hop) return Infinity;
  const world = crossingWorld(s),
    kiko = kikoOnScreen(stage, w, h);
  let worst = Infinity;
  for (const r of [view.hop.toRow, view.hop.toRow + 1]) {
    const square = squareOnScreen(stage, r, view.hop.toColumn, surfaceY(world, r), w, h);
    for (const part of kiko) worst = Math.min(worst, gap(part, square));
  }
  return worst;
}

/** What Kiko's body touches among the cars, buses and trams on his row and the rows beside it, if anything. */
function inTraffic(stage: CrossingStage, s: CrossingState): string | null {
  const kiko = companionOf(stage).kiko;
  if (!kiko.root.visible) return null;
  const box = new Box3().setFromObject(kiko.body),
    world = crossingWorld(s),
    tau = crossingView(s).laneSeconds,
    row = Math.round(-box.getCenter(new Vector3()).z);
  for (let r = row - 1; r <= row + 1; r++) {
    const near = r < 0 ? null : world.row(r);
    if (!near?.lane || near.kind === 'water') continue;
    for (const t of near.lane.things) {
      const x = thingX(near.lane, t, tau) - 4,
        car = new Box3(new Vector3(x - t.length / 2 + 0.04, 0, -r - 0.45), new Vector3(x + t.length / 2 - 0.04, 1, -r + 0.45));
      if (car.intersectsBox(box)) return `${t.kind} on row ${r} at ${x.toFixed(2)}`;
    }
  }
  return null;
}

/** Plays `inputs` through the engine frame by frame, each hop on its own tick, calling `frame` after every drawn frame. */
function playFrames(start: CrossingState, inputs: readonly BotInput[], frame: (s: CrossingState) => void, tail = 30) {
  let s = start,
    i = 0;
  const step = (ticks: number) => {
    if (ticks > 0) s = crossingStep(s, { type: 'tick' }, ticks / TICKS_PER_SECOND);
  };
  const per = TICKS_PER_SECOND * FRAME;
  for (let n = 0; s.phase === 'play' && (i < inputs.length || n < tail); ) {
    const end = s.tick + per;
    while (i < inputs.length && inputs[i][0] < end && s.phase === 'play') {
      step(inputs[i][0] - s.tick);
      s = crossingReduce(s, { type: 'hop', direction: inputs[i][1] });
      i++;
    }
    step(end - s.tick);
    frame(s);
    if (i >= inputs.length) n++;
  }
  return s;
}

describe('the engine and Kiko', () => {
  it('plays the same round, state for state, with him there and without him', () => {
    const seed = proved.endless[0][0],
      start = createCrossing('endless', seed),
      run = botPlay(engine, crossingWorld(start), start, 30);
    const states = (drawn: boolean) => {
      const stage = drawn ? new CrossingStage(start, 'w1', defaultLook, { kind: 'best', row: 7 }, 'explorer') : null,
        out: string[] = [];
      playFrames(start, run.inputs, (s) => {
        stage?.update({ state: s, held: false, idle: 0 }, FRAME, 390, 844, false);
        out.push(JSON.stringify(s));
      });
      stage?.dispose();
      return out;
    };
    const without = states(false);
    expect(without.length).toBeGreaterThan(200);
    expect(states(true)).toEqual(without);
  });
});

describe('Kiko never covers where the Islander is going', () => {
  it.each(SIX_SIZES)('at %ix%i, for every hop direction from every column, from the real camera', (w, h) => {
    let worst = Infinity;
    for (const col of [0, 1, 4, 7, 8])
      for (const dir of ['up', 'down', 'left', 'right'] as const) {
        let s = createCrossing('endless', 7);
        const stage = new CrossingStage(s, 'w1', defaultLook, null, 'starlight');
        const frame = (input?: CrossingState) => {
          if (input) s = input;
          s = crossingStep(s, { type: 'tick' }, FRAME);
          stage.update({ state: s, held: false, idle: 0 }, FRAME, w, h, false);
        };
        for (let c = 4; c !== col; c += Math.sign(col - c)) {
          frame(crossingReduce(s, { type: 'hop', direction: col > c ? 'right' : 'left' }));
          for (let k = 0; k < 20; k++) frame();
        }
        for (let k = 0; k < 40; k++) frame();
        frame(crossingReduce(s, { type: 'hop', direction: dir }));
        for (let k = 0; k < 40; k++) {
          worst = Math.min(worst, hopGap(stage, s, w, h));
          frame();
        }
        stage.dispose();
      }
    expect(worst).toBeGreaterThan(1);
  });

  it.each(SIX_SIZES)('at %ix%i, across roads, trams and lagoon in a real run, and never in traffic', (w, h) => {
    const seed = proved.endless[0][0],
      start = createCrossing('endless', seed),
      run = botPlay(engine, crossingWorld(start), start, 56);
    expect(run.ok, run.reason).toBe(true);
    const stage = new CrossingStage(start, 'w1', defaultLook, null, 'explorer');
    const seen = new Set<string>(),
      crossed = new Set<string>();
    let worst = Infinity,
      hops = 0;
    playFrames(start, run.inputs, (s) => {
      stage.update({ state: s, held: false, idle: 0 }, FRAME, w, h, false);
      const g = hopGap(stage, s, w, h);
      if (g < Infinity) hops++;
      worst = Math.min(worst, g);
      expect(inTraffic(stage, s), `row ${s.row} tick ${s.tick}`).toBeNull();
      const k = companionOf(stage);
      if (k.kiko.root.visible) seen.add(crossingWorld(s).row(Math.max(0, Math.round(k.at.row))).kind);
      crossed.add(crossingWorld(s).row(s.row).kind);
    });
    stage.dispose();
    expect(hops).toBeGreaterThan(40);
    expect(worst).toBeGreaterThan(1);
    // The Islander crossed sand, roads, a tram line and lagoon; Kiko came along on sand, road and water.
    expect([...crossed].sort()).toEqual(['rest', 'road', 'tram', 'water']);
    for (const kind of ['rest', 'road', 'water']) expect(seen.has(kind), kind).toBe(true);
  });
});

/** A small world: rows given by `rows`, plain sand everywhere else. */
function worldOf(rows: Record<number, Row>): World {
  return { key: 'test', finish: Infinity, row: (r) => rows[r] ?? restRow('sand') };
}
const view = (row: number, column: number, extra: Partial<CrossingView> = {}): CrossingView => ({
  row,
  column,
  hop: null,
  facing: 'up',
  furthestRow: row,
  lastRestRow: row,
  backLimitRow: Math.max(0, row - 8),
  counting: false,
  lagoon: null,
  helper: false,
  laneSeconds: 0,
  ...extra,
});
const companion = (world: World = worldOf({}), mark: ConstructorParameters<typeof Companion>[4] = null, outfit: OutfitId = 'island') => {
  const scene = new CrossingWorld('w1', defaultLook);
  return new Companion(scene.scene, outfit, world, scene.materials, mark);
};

describe('where Kiko stands', () => {
  const reach = buildKiko('island', new CrossingWorld('w1', defaultLook).materials).reach.walk;
  const spot = (world: World, row: number, col: number, side: 1 | -1, tau = 0) => kikoSpot(world, reach, { row, col }, side, tau);
  /** Room for him standing at (row, col) for `hold` seconds, with the Islander well out of the way. */
  const room = (world: World, row: number, col: number, hold = 0.45, tau = 0) =>
    kikoClear(world, reach, { fromRow: row, fromCol: col, toRow: row, toCol: col, seconds: 0 }, { row: row + 4, col }, tau, 1, hold);
  const move = (world: World, from: [number, number], to: [number, number], tau = 0) =>
    kikoClear(world, reach, { fromRow: from[0], fromCol: from[1], toRow: to[0], toCol: to[1], seconds: 0.15 }, { row: to[0] + 4, col: to[1] }, tau, 1, 0);

  it('is one row behind and one column to the side, and takes the other side at the field edge', () => {
    const world = worldOf({});
    expect(spot(world, 10, 4, 1)).toEqual({ row: 8.44, col: 5.25, side: 1, place: 0 });
    expect(spot(world, 10, 4, -1)).toEqual({ row: 8.44, col: 3, side: -1, place: 0 });
    expect(spot(world, 10, 8, 1)).toEqual({ row: 8.44, col: 7, side: -1, place: 0 });
    expect(spot(world, 10, 0, -1)).toEqual({ row: 8.44, col: 1.25, side: 1, place: 0 });
    // One column in from the edge there is no whole square beyond for him on the right.
    expect(spot(world, 10, 7, 1)).toEqual({ row: 8.44, col: 6, side: -1, place: 0 });
  });

  it('never touches a palm or boulder: not between two columns, not in the row his body leans back into', () => {
    const palm = (row: number, col: number) => worldOf({ [row]: restRow('grass', [{ col, kind: 'palm' }]) });
    // Half-way between columns 4 and 5 he touches both, and between rows 8 and 9 he touches both.
    for (const col of [4, 5]) for (const row of [8, 9]) expect(room(palm(row, col), 8.5, 4.5), `${row},${col}`).toBe(false);
    for (const col of [3, 6]) expect(room(palm(9, col), 8.5, 4.5)).toBe(true);
    // Whole in one square, only that square counts.
    expect(room(palm(9, 5), 9, 4)).toBe(true);
    for (const row of [8, 9]) expect(spot(palm(row, 5), 10, 4, 1)).toMatchObject({ col: 3, side: -1 });
    // And he never hops across one.
    expect(move(palm(9, 5), [9, 4], [9, 6])).toBe(false);
    expect(move(palm(9, 5), [8, 4], [8, 6])).toBe(true);
  });

  it('stays inside the nine columns', () => {
    const world = worldOf({});
    expect(room(world, 9, 0.03)).toBe(true);
    expect(room(world, 9, 7.97)).toBe(true);
    expect(room(world, 9, -0.18)).toBe(false);
    expect(room(world, 9, 8.18)).toBe(false);
  });

  it('leaves a lane to the cars: on his row, on the row behind him, and through the whole of a hop', () => {
    // A car heading right, its nose one square short of column 5, at 3 squares a second.
    const car = laneRow('road', lane(1, 3, 30, [thing('car', -0.5)]));
    expect(thingX(car.lane!, car.lane!.things[0], 0)).toBe(3.5);
    const world = worldOf({ 9: car });
    expect(room(world, 9, 5)).toBe(false);
    expect(room(world, 8.44, 5)).toBe(false);
    expect(room(world, 8, 5)).toBe(true);
    expect(room(world, 10, 5)).toBe(true);
    // Once it has gone by, the road is his again.
    expect(room(world, 9, 5, 0.45, 3)).toBe(true);
    // A hop over the road, straight or one row up and to the side, is seen to its end.
    expect(move(world, [8, 4], [10, 4])).toBe(false);
    expect(move(world, [8.44, 4], [9.44, 3])).toBe(false);
    expect(move(world, [8, 4], [10, 4], 3)).toBe(true);
    // The car is two squares off now but gets to column 6 before he does.
    expect(move(worldOf({ 9: laneRow('road', lane(1, 9, 30, [thing('car', -0.5)])) }), [9, 7.4], [9, 6.2])).toBe(false);
    // A tram ringing its bell clears the whole row.
    expect(room(worldOf({ 9: laneRow('tram', lane(1, 4, 40, [thing('tram', -14)])) }), 9, 5)).toBe(false);
  });

  it('is tucked away at once when every place is taken, and pops in when there is room again', () => {
    // Cars nose to tail on every row he could stand on, until they have all gone by.
    const jam = laneRow('road', lane(1, 3, 60, Array.from({ length: 8 }, (_, i) => thing('car', 8 - i * 2.2))));
    const world = worldOf(Object.fromEntries([7, 8, 9, 10].map((r) => [r, jam])));
    const kiko = companion(world);
    kiko.update(view(10, 4), FRAME, 0, false);
    expect(kiko.spot).toBeNull();
    expect(kiko.kiko.root.visible).toBe(false);
    for (let t = 0; t < 1; t += FRAME) kiko.update(view(10, 4, { laneSeconds: 12 + t }), FRAME, t, false);
    expect(kiko.spot).not.toBeNull();
    expect(kiko.kiko.root.visible).toBe(true);
  });

  it('paddles in open water with a ripple clear of both banks, and goes with a log when one is under him', () => {
    const water = (at: number) => worldOf({ 8: laneRow('water', lane(1, 1, 30, [thing('log3', at)])), 9: laneRow('water', lane(1, 1, 30, [thing('log3', 12)])) });
    const kiko = companion(water(12));
    kiko.update(view(10, 4), FRAME, 0, false);
    expect(kiko.spot).toMatchObject({ row: 8 });
    expect(kiko.kiko.ripple.visible).toBe(true);
    expect(kiko.kiko.shadow.visible).toBe(false);
    expect(kiko.kiko.root.position.y).toBeLessThan(ROW_SURFACE_Y.lagoon);
    const rider = companion(water(1.5));
    rider.update(view(10, 4), FRAME, 0, false);
    expect(rider.kiko.ripple.visible).toBe(false);
    expect(rider.kiko.root.position.y).toBeGreaterThan(0);
    // The log carries him: a quarter second on, he is a quarter square along.
    const before = rider.at.col;
    for (let t = FRAME; t < 0.25; t += FRAME) rider.update(view(10, 4, { laneSeconds: t }), FRAME, t, false);
    expect(rider.at.col - before).toBeCloseTo(0.25, 1);
    expect(rider.kiko.ripple.visible).toBe(false);
  });

  it('follows a hop after a short delay, and pops in beside the Islander after a hit sends them back', () => {
    const kiko = companion();
    kiko.update(view(10, 4), FRAME, 0, false);
    expect(kiko.at).toEqual({ row: 8.44, col: 5.25 });
    // The Islander hops forward: Kiko waits a moment, then hops after them.
    kiko.update(view(10, 4, { hop: { fromRow: 10, fromColumn: 4, toRow: 11, toColumn: 4, progress: 0.1, dir: 'up' } }), FRAME, FRAME, false);
    expect(kiko.at.row).toBe(8.44);
    for (let t = 0; t < 0.4; t += FRAME) kiko.update(view(11, 4, { hop: t < 0.13 ? { fromRow: 10, fromColumn: 4, toRow: 11, toColumn: 4, progress: 0.1 + t / 0.15, dir: 'up' } : null }), FRAME, t, false);
    expect(kiko.at.row).toBeCloseTo(9.44, 5);
    // A hit puts them back on the last rest strip, several rows down: he pops in beside them at once.
    kiko.update(view(5, 4), FRAME, 1, false);
    expect(kiko.at).toEqual({ row: 3.44, col: 5.25 });
    expect(kiko.kiko.root.scale.x).toBeLessThan(KIKO_SCALE / 2);
    for (let t = 0; t < 0.4; t += FRAME) kiko.update(view(5, 4), FRAME, t, false);
    expect(kiko.kiko.root.scale.x).toBeCloseTo(KIKO_SCALE, 5);
  });

  it('starts with the Islander, with no delay, when he would be in the way', () => {
    const kiko = companion();
    kiko.update(view(10, 4), FRAME, 0, false);
    const { row, col } = kiko.at;
    // Back toward his row: he is off at once.
    kiko.update(view(10, 4, { hop: { fromRow: 10, fromColumn: 4, toRow: 9, toColumn: 4, progress: 0.1, dir: 'down' } }), FRAME, FRAME, false);
    kiko.update(view(10, 4, { hop: { fromRow: 10, fromColumn: 4, toRow: 9, toColumn: 4, progress: 0.2, dir: 'down' } }), FRAME, 2 * FRAME, false);
    expect(Math.hypot(kiko.at.row - row, kiko.at.col - col)).toBeGreaterThan(0.1);
  });

  it('looks where the Islander looks', () => {
    const kiko = companion();
    kiko.update(view(10, 4), FRAME, 0, false);
    expect(kiko.kiko.body.rotation.y).toBeCloseTo(0);
    for (let t = 0; t < 0.5; t += FRAME) kiko.update(view(10, 4, { facing: 'left' }), FRAME, t, false);
    expect(kiko.kiko.body.rotation.y).toBeCloseTo(Math.PI / 2);
    for (let t = 0; t < 0.5; t += FRAME) kiko.update(view(10, 4, { facing: 'down' }), FRAME, t, false);
    expect(Math.abs(kiko.kiko.body.rotation.y)).toBeCloseTo(Math.PI);
  });

  it('stays away from counting levels', () => {
    const kiko = companion();
    kiko.update(view(3, 4, { counting: true }), FRAME, 0, false);
    expect(kiko.kiko.root.visible).toBe(false);
  });

  it('is drawn at full size in the first picture, which is a still one behind "Show me" or a pause', () => {
    for (const reduced of [false, true]) {
      const kiko = companion();
      kiko.update(view(0, 4), 0, 0, reduced);
      expect(kiko.kiko.root.visible).toBe(true);
      expect(kiko.kiko.root.scale.x).toBeCloseTo(KIKO_SCALE, 5);
      kiko.update(view(0, 4), FRAME, FRAME, reduced);
      expect(kiko.kiko.root.scale.x).toBeCloseTo(KIKO_SCALE, 5);
    }
  });

  it('looks for a place to come back to now and then, not every frame', () => {
    // Cars nose to tail on every row he could stand on, for good.
    const jam = laneRow('road', lane(1, 3, 22, Array.from({ length: 10 }, (_, i) => thing('car', i * 2.2 - 10))));
    const world = worldOf(Object.fromEntries([7, 8, 9, 10].map((r) => [r, jam]))),
      row = vi.spyOn(world, 'row'),
      kiko = companion(world);
    let looked = 0;
    for (let n = 0; n < 60; n++) {
      row.mockClear();
      kiko.update(view(10, 4, { laneSeconds: n * FRAME }), FRAME, n * FRAME, false);
      expect(kiko.kiko.root.visible).toBe(false);
      if (row.mock.calls.length) looked++;
    }
    expect(looked).toBeGreaterThan(5);
    expect(looked).toBeLessThan(25);
  });

  it('in a short view, with his first place taken, keeps to the rows that stay on the screen', () => {
    const palms = (r: number) => restRow('grass', [2, 3, 5, 6].map((col) => ({ col, kind: 'palm' as const }))),
      world = worldOf({ 9: palms(9) });
    expect(kikoSpot(world, reach, { row: 10, col: 4 }, 1, 0)).toMatchObject({ row: 8 });
    expect(kikoSpot(world, reach, { row: 10, col: 4, short: true }, 1, 0)).toMatchObject({ row: 10 });
  });

  it('settles anew when the device is turned to a short view', () => {
    const palms = restRow('grass', [{ col: 0, kind: 'palm' }, { col: 2, kind: 'palm' }]),
      kiko = companion(worldOf({ 8: palms })),
      row = () => Math.round(-kiko.kiko.root.position.z),
      stand = (short: boolean) => {
        for (let t = 0; t < 3; t += FRAME) kiko.update(view(10, 1), FRAME, t, false, short);
        return row();
      };
    expect([stand(false), stand(true), stand(false)]).toEqual([8, 9, 8]);
  });

  it('holds still while the round is paused', () => {
    const kiko = companion();
    kiko.update(view(10, 4), FRAME, 0, false);
    const before = kiko.kiko.root.position.toArray();
    for (let i = 0; i < 30; i++) kiko.update(view(11, 4), 0, 1, false);
    expect(kiko.kiko.root.position.toArray()).toEqual(before);
  });
});

describe("Kiko's body", () => {
  const materials = new CrossingWorld('w1', defaultLook).materials;
  it.each(outfitIds)('%s takes exactly the room KIKO_HALF says, whichever way he turns, rolls, waves or cheers', (outfit) => {
    const kiko = buildKiko(outfit, materials),
      v = new Vector3();
    let wide = 0;
    for (const [up, swing, roll] of posesAt([0, 0.15, 0.3, 0.45, 0.6, 0.8, 1])) {
      poseClaws(kiko, up, swing);
      kiko.body.rotation.set(0, 0, roll);
      kiko.body.updateMatrixWorld(true);
      kiko.body.traverse((o) => {
        const pos = (o as Mesh).isMesh ? (o as Mesh).geometry.getAttribute('position') : null;
        for (let i = 0; pos && i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          wide = Math.max(wide, Math.hypot(v.x, v.z) * KIKO_SCALE);
        }
      });
    }
    expect(wide).toBeLessThanOrEqual(KIKO_HALF);
    expect(wide).toBeGreaterThan(KIKO_HALF - 0.01);
    kiko.dispose();
  });

  it('keeps both arms joined to the shell, from resting to raised', () => {
    const kiko = buildKiko('island', materials),
      v = new Vector3();
    for (const [up, swing] of posesAt([0, 0.2, 0.4, 0.6, 0.8, 1])) {
      poseClaws(kiko, up, swing);
      for (const claw of [kiko.clawL, kiko.clawR]) {
        claw.updateMatrix();
        const pos = (claw.children[0] as Mesh).geometry.getAttribute('position');
        // How deep inside the shell the arm begins: 1 is its surface, 0 its middle.
        let deep = Infinity;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(claw.matrix);
          deep = Math.min(deep, Math.hypot((v.x - SHELL.x) / SHELL.wide, (v.y - SHELL.y) / SHELL.high, (v.z - SHELL.z) / SHELL.deep));
        }
        expect(deep, `claws ${up} up, swung ${swing}`).toBeLessThan(0.95);
      }
    }
    kiko.dispose();
  });

  it('knows how long each log, raft and canoe is as drawn', () => {
    const half = (g: ReturnType<typeof lagoonLog>, only?: string) => {
      const pos = g.getAttribute('position'),
        tint = g.getAttribute('color'),
        c = new Color();
      let x = 0;
      for (let i = 0; i < pos.count; i++) {
        const hex = `#${c.setRGB(tint.getX(i), tint.getY(i), tint.getZ(i)).getHexString()}`;
        if (only ? hex === only : hex !== '#d8faf2') x = Math.max(x, Math.abs(pos.getX(i)));
      }
      return x;
    };
    // Not the foam at the waterline, and not a canoe's tapered tips: its cream rail ends where the flat hull does.
    const drawn: Partial<Record<ThingKind, number>> = { log3: half(lagoonLog(3)), log4: half(lagoonLog(4)), raft: half(bambooRaft()), canoe: half(islandCanoe(), '#fff2d6') };
    for (const kind of ['log3', 'log4', 'raft', 'canoe'] as const) {
      expect(DECK_HALF[kind]!, kind).toBeLessThan(drawn[kind]! + 1e-6);
      expect(DECK_HALF[kind]!, kind).toBeGreaterThan(drawn[kind]! - 0.02);
    }
  });
});

describe('Kiko cheers', () => {
  const drive = (mark: { kind: 'best' | 'finish'; row: number } | null, rows: number[]) => {
    const kiko = companion(worldOf({}), mark),
      starts: number[] = [];
    let furthest = 0;
    for (const r of rows) {
      const before = kiko.cheers;
      furthest = Math.max(furthest, r);
      kiko.update(view(r, 4, { furthestRow: furthest }), FRAME, r, false);
      if (kiko.cheers > before) starts.push(r);
    }
    return starts;
  };
  const upTo = (n: number) => Array.from({ length: n + 1 }, (_, i) => i);

  it('every 25 new rows, and never for rows already reached', () => {
    expect(drive(null, upTo(80))).toEqual([CHEER_EVERY, 50, 75]);
    expect(drive(null, [20, 25, 24, 25, 26])).toEqual([25]);
  });

  it("at the level's distance", () => {
    expect(drive({ kind: 'finish', row: 40 }, upTo(40))).toEqual([25, 40]);
  });

  it('when the child passes their own best', () => {
    expect(drive({ kind: 'best', row: 12 }, upTo(30))).toEqual([13, 25]);
  });

  it('with claws up, a spin and a bounce; Reduce Motion keeps the claws up with no spin and no bounce', () => {
    for (const reduced of [false, true]) {
      const kiko = companion();
      for (let t = 0; t < 0.3; t += FRAME) kiko.update(view(24, 4), FRAME, t, reduced);
      // How high the claw mitts sit above Kiko's feet, in his own (unscaled) units.
      const mitts = () => {
        kiko.kiko.root.updateMatrixWorld(true);
        const root = kiko.kiko.root.position.y,
          scale = kiko.kiko.root.scale.y;
        return Math.min(
          ...[kiko.kiko.clawL, kiko.kiko.clawR].map(
            (c) => (c.localToWorld(new Vector3(0, 0.12, -0.14)).y - root) / scale,
          ),
        );
      };
      const restY = kiko.kiko.root.position.y,
        restMitts = mitts();
      let spun = 0,
        rose = 0,
        clawUp = 0;
      for (let t = 0; t < CHEER_SECONDS; t += FRAME) {
        kiko.update(view(24, 4, { furthestRow: 25 }), FRAME, 1 + t, reduced);
        spun = Math.max(spun, Math.abs(kiko.kiko.body.rotation.y));
        clawUp = Math.max(clawUp, mitts() - restMitts);
        rose = Math.max(rose, kiko.kiko.root.position.y - restY);
      }
      expect(kiko.cheers).toBe(1);
      // Both claws lift well clear of the shell, not just tilt.
      expect(clawUp).toBeGreaterThan(0.15);
      if (reduced) {
        expect(spun).toBeCloseTo(0);
        expect(rose).toBeLessThan(1e-9);
      } else {
        expect(spun).toBeGreaterThan(Math.PI);
        expect(rose).toBeGreaterThan(0.04);
      }
    }
  });

  it('in a real endless run, passing the best and row 25', () => {
    const start = createCrossing('endless', proved.endless[0][0]),
      run = botPlay(engine, crossingWorld(start), start, 28);
    expect(run.ok, run.reason).toBe(true);
    const stage = new CrossingStage(start, 'w1', defaultLook, { kind: 'best', row: 10 }, 'island');
    playFrames(start, run.inputs, (s) => stage.update({ state: s, held: false, idle: 0 }, FRAME, 390, 844, false));
    expect(companionOf(stage).cheers).toBe(2);
    stage.dispose();
  });

  it("in a real level, at row 25 and at the level's distance", () => {
    const level = crossingLevel('w1-1')!,
      start = createCrossing(level, crossingSeed(level, 0)),
      run = botPlay(engine, crossingWorld(start), start, level.distance);
    expect(run.ok, run.reason).toBe(true);
    const stage = new CrossingStage(start, 'w1', defaultLook, { kind: 'finish', row: level.distance }, 'island');
    let finished = false;
    playFrames(start, run.inputs, (s) => {
      stage.update({ state: s, held: false, idle: 0 }, FRAME, 390, 844, false);
      finished ||= s.furthest >= level.distance;
    });
    expect(finished).toBe(true);
    const milestones = new Set([...Array.from({ length: Math.floor(level.distance / CHEER_EVERY) }, (_, i) => (i + 1) * CHEER_EVERY), level.distance]);
    expect(companionOf(stage).cheers).toBe(milestones.size);
    stage.dispose();
  });
});

describe('Kiko wears the outfits', () => {
  const colours = (root: Object3D) => {
    const out = new Set<string>(),
      c = new Color();
    root.traverse((o) => {
      const col = (o as Mesh).isMesh ? (o as Mesh).geometry.getAttribute('color') : null;
      if (!col) return;
      for (let i = 0; i < col.count; i += 3) out.add(c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).getHexString());
    });
    return out;
  };
  const wear: Record<OutfitId, string[]> = { island: [], sunhat: ['ffd977', 'e5ae44', '2e6e73'], explorer: ['8fe4da', '2e6e73', 'ffb52e'], starlight: ['ffce45', '936cc4'] };

  it("keeps today's names and star counts, and the closet is still Dress Kiko", () => {
    expect(outfitIds).toEqual(['island', 'sunhat', 'explorer', 'starlight']);
    expect(outfitNames).toEqual({ island: 'Island friend', sunhat: 'Sun hat', explorer: 'Ocean explorer', starlight: 'Starlight' });
    expect(outfitStars).toEqual({ island: 0, sunhat: 12, explorer: 30, starlight: 60 });
    expect(closetTitle(arcadeGames.find((g) => g.id === 'crab-crossing')!)).toBe('Dress Kiko');
  });

  it.each(outfitIds)('%s shows on Kiko in 3D within 6,000 triangles and 6 draw calls, on land and on water', (outfit) => {
    const kiko = buildKiko(outfit, new CrossingWorld('w1', defaultLook).materials),
      seen = colours(kiko.root);
    for (const hex of wear[outfit]) expect(seen.has(hex), `${outfit} ${hex}`).toBe(true);
    for (const other of outfitIds)
      if (other !== outfit) for (const hex of wear[other]) if (!wear[outfit].includes(hex)) expect(seen.has(hex), `${outfit} wears ${other}`).toBe(false);
    expect(seen.has(new Color(KIKO_COLOURS.shell).getHexString())).toBe(true);
    expect(outfitParts(outfit).length > 0).toBe(outfit !== 'island');
    for (const water of [false, true]) {
      kiko.shadow.visible = !water;
      kiko.ripple.visible = water;
      const stats = kikoFrameStats(kiko.root);
      expect(stats.drawCalls).toBeLessThanOrEqual(6);
      expect(stats.triangles).toBeLessThanOrEqual(6000);
    }
    kiko.dispose();
  });

  it('is about half the Islander’s height, so he never hides them', () => {
    expect(KIKO_HEIGHT / ISLANDER_SCALED_HEIGHT).toBeGreaterThan(0.35);
    expect(KIKO_HEIGHT / ISLANDER_SCALED_HEIGHT).toBeLessThan(0.55);
    for (const outfit of outfitIds) {
      const kiko = buildKiko(outfit, new CrossingWorld('w1', defaultLook).materials);
      kiko.root.scale.setScalar(KIKO_SCALE);
      expect(new Box3().setFromObject(kiko.body).getSize(new Vector3()).y).toBeLessThan(ISLANDER_SCALED_HEIGHT * 0.55);
    }
  });

  it('never changes the Islander, whatever Kiko wears', () => {
    const islander = (outfit: OutfitId) => {
      const s = createCrossing('endless', 7),
        stage = new CrossingStage(s, 'w1', defaultLook, null, outfit);
      stage.update({ state: s, held: false, idle: 0 }, FRAME, 390, 844, false);
      const sig = [...colours(stage.world.islander.root)].sort().join();
      stage.dispose();
      return sig;
    };
    const plain = islander('island');
    for (const o of outfitIds) expect(islander(o)).toBe(plain);
  });

  it('frees his own geometry with the round and leaves the scene’s materials', () => {
    const s = createCrossing('endless', 7),
      stage = new CrossingStage(s, 'w1', defaultLook, null, 'starlight');
    stage.update({ state: s, held: false, idle: 0 }, FRAME, 390, 844, false);
    const kiko = companionOf(stage).kiko,
      spies: ReturnType<typeof vi.spyOn>[] = [];
    kiko.root.traverse((o) => {
      if ((o as Mesh).isMesh) spies.push(vi.spyOn((o as Mesh).geometry, 'dispose'));
    });
    const lit = vi.spyOn(stage.world.materials.lit, 'dispose');
    companionOf(stage).dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalled();
    expect(lit).not.toHaveBeenCalled();
    expect(kiko.root.parent).toBeNull();
    stage.dispose();
  });
});
