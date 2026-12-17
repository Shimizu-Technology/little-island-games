/**
 * Kiko over long runs (p1.09 fix, issue #174): the real engine, Companion and camera, played by a
 * seeded hand that chains hops, goes sideways and back, waits, and is sometimes hit. Every check
 * reads what is drawn (the corners of his real body and claws, as posed this frame), never the
 * rules that put him there.
 *
 * Seeds: every World 1 seed and twelve Endless seeds.
 * Sizes: the camera is orthographic, so a size changes only the scale and what is in view. Each run
 * is projected at one of the six sizes in turn, so every level and the Endless set meet all six.
 */
import { describe, expect, it, vi } from 'vitest';
import { Color, OrthographicCamera, Vector3, type Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { outfitIds, type OutfitId } from '../src/arcade/progress';
import { Companion } from '../src/arcade/games/crab-crossing/play/companion';
import { crossingLevel } from '../src/arcade/games/crab-crossing/crossing/levels';
import { proved } from '../src/arcade/games/crab-crossing/crossing/proved';
import { hopTick, planHop, standTick } from '../src/arcade/games/crab-crossing/crossing/hop';
import { createCrossing, crossingReduce, crossingStep, crossingView, crossingWorld, type CrossingState, type CrossingView } from '../src/arcade/games/crab-crossing/crossing/engine';
import { HOP_TICKS, PACE } from '../src/arcade/games/crab-crossing/crossing/tuning';
import { isSolid, lane, laneRow, restRow, thing, thingX, type World } from '../src/arcade/games/crab-crossing/crossing/world';
import type { ThingKind } from '../src/arcade/games/crab-crossing/crossing/tuning';
import { bambooRaft, islandCanoe, lagoonLog } from '../src/arcade/games/crab-crossing/three/pieces';
import { ROW_SURFACE_Y } from '../src/arcade/games/crab-crossing/three/rows';
import { CrossingWorld } from '../src/arcade/games/crab-crossing/three/CrossingWorld';
import { applyCrossingCamera, cameraPose, createCrossingCamera, stepCrossingCamera, type MutableCrossingCameraState } from '../src/arcade/games/crab-crossing/three/camera';
import { hopEaseOut } from '../src/arcade/games/crab-crossing/three/hop';
import type { Direction } from '../src/arcade/games/grid/rules';

// The runs are worked out once and shared; a busy machine may need longer than the default.
vi.setConfig({ testTimeout: 120_000 });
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

type Fault = 'covers' | 'traffic' | 'solid' | 'field' | 'water' | 'overhang' | 'pops' | 'blinks';
/** Times he left other than on a hit; of those, how many on screen, and how many within half a second of coming back. */
type Leaving = { leaves: number; seen: number; quick: number };
type Report = { faults: Record<Fault, string[]>; frames: number; shown: number; away: number; hops: number; chained: number; side: number; back: number; hits: number; cheers: number; gap: number } & Leaving;
const report = (): Report => ({ faults: { covers: [], traffic: [], solid: [], field: [], water: [], overhang: [], pops: [], blinks: [] }, frames: 0, leaves: 0, seen: 0, quick: 0, shown: 0, away: 0, hops: 0, chained: 0, side: 0, back: 0, hits: 0, cheers: 0, gap: Infinity });

/** The outermost points of a mesh: for many directions, the farthest corner. The drawn part never reaches past them by more than a hair. */
function corners(mesh: Mesh): Vector3[] {
  const pos = mesh.geometry.getAttribute('position'),
    keep = new Set<number>(),
    N = 160;
  for (let k = 0; k < N; k++) {
    const y = 1 - (2 * (k + 0.5)) / N,
      r = Math.sqrt(1 - y * y),
      a = k * 2.399963,
      dx = Math.cos(a) * r,
      dz = Math.sin(a) * r;
    let best = -Infinity,
      at = 0;
    for (let i = 0; i < pos.count; i++) {
      const d = pos.getX(i) * dx + pos.getY(i) * y + pos.getZ(i) * dz;
      if (d > best) {
        best = d;
        at = i;
      }
    }
    keep.add(at);
  }
  return [...keep].map((i) => new Vector3().fromBufferAttribute(pos, i));
}
const shapes = new Map<OutfitId, Vector3[][]>();

/** Half the length of what he can sit on, from the drawn piece: the wood, without the foam round it or a canoe's tapered tips. */
const WOOD: Partial<Record<ThingKind, number>> = Object.fromEntries(
  ([['log3', lagoonLog(3)], ['log4', lagoonLog(4)], ['raft', bambooRaft()], ['canoe', islandCanoe()]] as const).map(([kind, piece]) => {
    const pos = piece.getAttribute('position'),
      tint = piece.getAttribute('color'),
      c = new Color(),
      foam = new Color('#D8FAF2'),
      rail = new Color('#FFF2D6');
    let half = 0;
    for (let i = 0; i < pos.count; i++) {
      c.setRGB(tint.getX(i), tint.getY(i), tint.getZ(i));
      if (Math.abs(c.r - foam.r) + Math.abs(c.g - foam.g) + Math.abs(c.b - foam.b) > 0.02 && (kind !== 'canoe' || Math.abs(c.r - rail.r) + Math.abs(c.g - rail.g) + Math.abs(c.b - rail.b) < 0.02)) half = Math.max(half, Math.abs(pos.getX(i)));
    }
    return [kind, half];
  }),
);

/** Rounding, and no more: touching the line of a square is not being in it. */
const HAIR = 0.002;

/** Watches one Companion through a run and writes down everything he is seen to do wrong. */
class Watch {
  readonly r = report();
  private readonly camera = new OrthographicCamera();
  private readonly cam: MutableCrossingCameraState;
  private readonly pts: Vector3[] = [];
  private readonly parts: Mesh[] = [];
  private readonly local: Vector3[][];
  private readonly ring: Vector3[] = [];
  private readonly rim: Vector3[];
  private was = { visible: false, x: 0, z: 0, scale: 0, row: 0, col: 0, still: 0, since: Infinity };
  private first = true;
  private readonly v = new Vector3();

  constructor(
    readonly kiko: Companion,
    readonly world: World,
    outfit: OutfitId,
    readonly size: readonly [number, number],
    start: CrossingView,
    readonly name: string,
    readonly reduced = false,
  ) {
    for (const g of [kiko.kiko.body, kiko.kiko.clawL, kiko.kiko.clawR]) this.parts.push(g.children.find((c) => (c as Mesh).isMesh) as Mesh);
    if (!shapes.has(outfit)) shapes.set(outfit, this.parts.map(corners));
    this.local = shapes.get(outfit)!;
    for (const part of this.local) for (let i = 0; i < part.length; i++) this.pts.push(new Vector3());
    this.rim = corners(kiko.kiko.ripple);
    for (let i = 0; i < this.rim.length; i++) this.ring.push(new Vector3());
    this.cam = { ...createCrossingCamera({ row: start.row, col: start.column }), sideOffset: 0 };
  }

  private row(r: number) {
    return r < 0 ? restRow('sand') : this.world.row(r);
  }
  private fault(kind: Fault, view: CrossingView, what: string) {
    if (this.r.faults[kind].length < 400) this.r.faults[kind].push(`${this.name} ${this.size.join('x')} t=${view.laneSeconds.toFixed(3)} islander ${view.row},${view.column.toFixed(2)}: ${what}`);
  }

  /** Look at one drawn frame. `hit` says the Islander was just sent back. */
  look(view: CrossingView, dt: number, hit: boolean) {
    const { kiko, v, r } = this,
      root = kiko.kiko.root,
      [w, h] = this.size;
    // The real camera follows the eased Islander, as the scene drives it.
    const e = view.hop ? hopEaseOut(view.hop.progress) : 0,
      row = view.hop ? view.hop.fromRow + (view.hop.toRow - view.hop.fromRow) * e : view.row,
      col = view.hop ? view.hop.fromColumn + (view.hop.toColumn - view.hop.fromColumn) * e : view.column;
    stepCrossingCamera(this.cam, { row, col, idleTime: 0, helper: view.helper, reducedMotion: false, countingLevel: false, width: w, height: h }, dt, this.cam);
    r.frames++;
    const dest = view.hop ? [view.hop.toRow, view.hop.toColumn] : [view.row, view.column],
      jumped = this.first || hit || Math.abs(dest[0] - this.was.row) > 1.01 || Math.abs(dest[1] - this.was.col) > 1.01;
    this.was.row = dest[0];
    this.was.col = dest[1];
    if (!root.visible) {
      r.away++;
      if (this.was.visible && !jumped) {
        r.leaves++;
        if (this.was.since < 0.5) r.quick++;
        applyCrossingCamera(this.camera, cameraPose(this.cam, w, h));
        this.camera.updateMatrixWorld();
        v.set(this.was.x, 0.3, this.was.z).project(this.camera);
        if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1) r.seen++;
        // 6. He tucks away over several frames; from nearly his full size to nothing in one is a blink.
        if (!this.reduced && this.was.scale > 0.35) this.fault('blinks', view, `Kiko vanished in one frame from scale ${this.was.scale.toFixed(2)} at row ${(-this.was.z).toFixed(2)} col ${(this.was.x + 4).toFixed(2)}, hop ${view.hop?.dir} to ${view.hop?.toRow},${view.hop?.toColumn.toFixed(2)} at ${view.hop?.progress.toFixed(2)}`);
      }
      this.was.visible = false;
      this.first = false;
      return;
    }
    r.shown++;
    this.was.since = this.was.visible && !jumped ? this.was.since + dt : jumped ? Infinity : 0;
    root.updateMatrixWorld(true);
    let i = 0,
      x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity,
      y0 = Infinity;
    for (let p = 0; p < this.parts.length; p++)
      for (const q of this.local[p]) {
        const u = this.pts[i++].copy(q).applyMatrix4(this.parts[p].matrixWorld);
        x0 = Math.min(x0, u.x);
        x1 = Math.max(x1, u.x);
        y0 = Math.min(y0, u.y);
        z0 = Math.min(z0, u.z);
        z1 = Math.max(z1, u.z);
      }
    const at = `Kiko at row ${(-root.position.z).toFixed(2)} col ${(root.position.x + 4).toFixed(2)} y ${root.position.y.toFixed(2)}`,
      scale = root.scale.x;
    for (let k = 0; k < this.rim.length; k++) this.ring[k].copy(this.rim[k]).applyMatrix4(kiko.kiko.ripple.matrixWorld);

    // 1. Never over the square being hopped to, or the next one forward.
    if (view.hop) {
      applyCrossingCamera(this.camera, cameraPose(this.cam, w, h));
      this.camera.updateMatrixWorld();
      const gap = Math.min(this.gap(view.hop.toRow, view.hop.toColumn), this.gap(view.hop.toRow + 1, view.hop.toColumn));
      r.gap = Math.min(r.gap, gap);
      if (gap < 0.25) this.fault('covers', view, `${at} ${gap.toFixed(1)} px, hop ${view.hop.dir} to ${view.hop.toRow},${view.hop.toColumn.toFixed(2)}`);
    }

    // 2 and 3. Every row his body reaches: no vehicle, no palm or boulder, all on the field.
    if (x0 < -4.5 - 0.005 || x1 > 4.5 + 0.005) this.fault('field', view, `${at} reaches ${x0.toFixed(2)}..${x1.toFixed(2)}`);
    for (let k = Math.ceil(-z1 - 0.5); k <= Math.floor(-z0 + 0.5); k++) {
      const near = this.row(k),
        lo = -k - 0.5,
        hi = -k + 0.5;
      if (near.lane && near.kind !== 'water' && z1 > lo + 0.05 && z0 < hi - 0.05)
        for (const t of near.lane.things) {
          const x = thingX(near.lane, t, view.laneSeconds) - 4;
          if (x1 > x - t.length / 2 + 0.04 && x0 < x + t.length / 2 - 0.04) this.fault('traffic', view, `${at} scale ${scale.toFixed(2)} in a ${t.kind} on row ${k}`);
        }
      if (near.solid && z1 > lo + HAIR && z0 < hi - HAIR)
        for (let c = 0; c < 9; c++) if (isSolid(near, c) && x1 > c - 4.5 + HAIR && x0 < c - 3.5 - HAIR) this.fault('solid', view, `${at} on ${near.blockers.find((b) => b.col === c)?.kind} ${k},${c}`);
      // 4. No bank, road or log cuts him: nothing of his is under the top of what it stands over.
      if (near.kind !== 'water') {
        const top = near.kind === 'rest' ? 0 : ROW_SURFACE_Y[near.kind as 'road' | 'tram'];
        let low = Infinity;
        for (const u of this.pts) if (u.z > lo + 0.02 && u.z < hi - 0.02) low = Math.min(low, u.y);
        if (low < top - 0.06) this.fault('water', view, `${at} is ${(top - low).toFixed(2)} under the ${near.kind} on row ${k}`);
        const ring = 0.4 * scale * kiko.kiko.ripple.scale.x;
        if (kiko.kiko.ripple.visible && -root.position.z - ring < k + 0.5 - 0.02 && -root.position.z + ring > k - 0.5 + 0.02) this.fault('water', view, `${at} ripple reaches row ${k}`);
      } else
        for (const t of near.lane!.things) {
          const x = thingX(near.lane!, t, view.laneSeconds) - 4;
          if (x1 > x - t.length / 2 + 0.1 && x0 < x + t.length / 2 - 0.1 && z1 > -k - 0.34 && z0 < -k + 0.34 && y0 < -0.04) this.fault('water', view, `${at} cut by a ${t.kind} on row ${k}`);
        }
    }
    // Settled on water he paddles with a ripple in the open, or has all of a log under him.
    const here = this.row(Math.round(-root.position.z)),
      drift = here.kind === 'water' ? here.lane!.dir * here.lane!.speed * (view.helper ? 0.8 : 1) * dt : 0;
    this.was.still = this.was.visible && Math.abs(root.position.x - this.was.x - drift) < 0.004 && Math.abs(root.position.z - this.was.z) < 0.004 ? this.was.still + 1 : 0;
    if (here.kind === 'water' && this.was.still > 2)
      for (const t of here.lane!.things) {
        const x = thingX(here.lane!, t, view.laneSeconds) - 4,
          wood = WOOD[t.kind]!;
        if (!kiko.kiko.ripple.visible && Math.abs(x - root.position.x) < t.length / 2 + 0.2 && (x0 < x - wood - HAIR || x1 > x + wood + HAIR)) this.fault('overhang', view, `${at} reaches ${x0.toFixed(2)}..${x1.toFixed(2)}, past the wood of a ${t.kind} at ${(x - wood).toFixed(2)}..${(x + wood).toFixed(2)}`);
      }
    if (here.kind === 'water' && this.was.still > 12) {
      const under = here.lane!.things.find((t) => Math.abs(thingX(here.lane!, t, view.laneSeconds) - 4 - root.position.x) < t.length / 2 + 0.2);
      if (under) {
        const x = thingX(here.lane!, under, view.laneSeconds) - 4;
        if (kiko.kiko.ripple.visible || z0 < -Math.round(-root.position.z) - 0.53) this.fault('water', view, `${at} reaching ${x0.toFixed(2)}..${x1.toFixed(2)} is half off a ${under.kind} at ${x.toFixed(2)}`);
      } else if (!kiko.kiko.ripple.visible || root.position.y > ROW_SURFACE_Y.lagoon) this.fault('water', view, `${at} stands on open water`);
    }

    // 5. He moves; he does not jump about, and he pops in only from nowhere or after a hit.
    if (this.was.visible && !jumped) {
      const moved = Math.hypot(root.position.x - this.was.x, root.position.z - this.was.z);
      if (moved > 60 * FRAME * 0.75) this.fault('pops', view, `${at} moved ${moved.toFixed(2)} squares in a frame`);
      if (!this.reduced && scale < this.was.scale - 0.35) this.fault('blinks', view, `${at} shrank from ${this.was.scale.toFixed(2)} to ${scale.toFixed(2)} in one frame`);
    }
    this.was.visible = true;
    this.was.x = root.position.x;
    this.was.z = root.position.z;
    this.was.scale = scale;
    this.first = false;
    v.set(0, 0, 0);
  }

  /** Screen pixels between him and a square, 0 or less when he covers some of it. */
  private gap(row: number, col: number): number {
    const [w, h] = this.size,
      y = this.row(row).kind === 'rest' ? 0 : ROW_SURFACE_Y[this.row(row).kind === 'water' ? 'lagoon' : (this.row(row).kind as 'road')],
      v = this.v,
      sq: [number, number][] = [];
    for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      v.set(col + b - 4, y, -(row + a)).project(this.camera);
      sq.push([((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]);
    }
    // His body and claws, and the ripple round him while he paddles.
    const apart = (pts: Vector3[]) => {
      const me: [number, number][] = pts.map((p) => (v.copy(p).project(this.camera), [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]));
      let best = -Infinity;
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2,
          nx = Math.cos(a),
          ny = Math.sin(a);
        let s = Infinity,
          m = -Infinity;
        for (const q of sq) s = Math.min(s, q[0] * nx + q[1] * ny);
        for (const q of me) m = Math.max(m, q[0] * nx + q[1] * ny);
        best = Math.max(best, s - m);
      }
      return best;
    };
    return Math.min(apart(this.pts), this.kiko.kiko.ripple.visible ? apart(this.ring) : Infinity);
  }
}

const materials = new CrossingWorld('w1', defaultLook).materials;
const scene = new CrossingWorld('w1', defaultLook).scene;
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * A child's hand, from a seed: bursts of hops chained with no gap between them (queued during the
 * hop), then a wait. Mostly forward, often sideways, sometimes back. It looks before most hops and
 * is sometimes careless, so there are hits too. `reduced` is Reduce Motion.
 */
function playHand(start: CrossingState, size: readonly [number, number], outfit: OutfitId, handSeed: number, seconds: number, name: string, reduced = false): Report {
  const world = crossingWorld(start),
    rand = rng(handSeed),
    kiko = new Companion(scene, outfit, world, materials, { kind: 'best', row: 7 }),
    watch = new Watch(kiko, world, outfit, size, crossingView(start), name, reduced),
    r = watch.r;
  let s = start,
    burst = 0,
    wait = 0.2,
    lives = s.lives.hit,
    clock = 0;
  kiko.update(crossingView(s), 0, 0, reduced);
  watch.look(crossingView(s), 0, false);
  const safe = (dir: Direction) => {
    const at = s.hop ? null : s,
      hop = at && planHop(world, at, dir);
    if (!hop) return false;
    const pace = s.helper ? 4 : PACE;
    let m = null as ReturnType<typeof hopTick> | null;
    for (let t = 1; t <= HOP_TICKS; t++) if ((m = hopTick(world, hop, t, s.travel + t * pace)).hit) return false;
    for (let t = 1; t <= 50; t++) if ((m = standTick(world, m!, s.travel + (HOP_TICKS + t) * pace)).hit) return false;
    return true;
  };
  const pick = (): Direction => {
    const x = rand();
    return x < 0.5 ? 'up' : x < 0.69 ? 'left' : x < 0.88 ? 'right' : 'down';
  };
  let last: Direction = 'up';
  for (let f = 0; f < seconds / FRAME && s.phase === 'play'; f++) {
    if (!s.hop) {
      wait -= FRAME;
      if (wait <= 0) {
        if (burst <= 0) burst = 1 + Math.floor(rand() * 6);
        let dir: Direction = rand() < 0.55 ? last : pick();
        const careless = rand() < 0.02;
        for (let k = 0; k < 5 && !careless && !safe(dir); k++) dir = pick();
        if (careless || safe(dir)) {
          s = crossingReduce(s, { type: 'hop', direction: dir });
          if (s.hop) {
            r.hops++;
            if (dir === 'down') r.back++;
            else if (dir !== 'up') r.side++;
            if (dir === last && burst > 1) r.chained++;
            last = dir;
          }
        }
        if (--burst <= 0) wait = rand() < 0.3 ? 0.6 + rand() * 1.4 : 0.05 + rand() * 0.4;
      }
    }
    s = crossingStep(s, { type: 'tick' }, FRAME);
    clock += FRAME;
    const view = crossingView(s),
      hit = s.lives.hit !== lives || s.cue === 'safe';
    lives = s.lives.hit;
    if (hit) r.hits++;
    kiko.update(view, FRAME, clock, reduced);
    watch.look(view, FRAME, hit);
  }
  r.cheers = kiko.cheers;
  kiko.dispose();
  return r;
}

const all: Report = report();
const add = (r: Report) => {
  for (const k of Object.keys(all.faults) as Fault[]) all.faults[k].push(...r.faults[k]);
  for (const k of ['frames', 'shown', 'away', 'hops', 'chained', 'side', 'back', 'hits', 'cheers', 'leaves', 'seen', 'quick'] as const) all[k] += r[k];
  all.gap = Math.min(all.gap, r.gap);
};
const played = { done: false };
/** Every World 1 seed and twelve Endless seeds, once; the tests below each read one fault from it. */
function playAll(): Report {
  if (played.done) return all;
  played.done = true;
  let n = 0;
  for (let l = 1; l <= 8; l++) {
    const level = crossingLevel(`w1-${l}` as 'w1-1')!;
    for (const seed of level.seeds) {
      add(playHand(createCrossing(level, seed, n % 9 === 4), SIX_SIZES[n % 6], outfitIds[n % 4], seed ^ 0x51, 22, `w1-${l} seed ${seed}`, n % 11 === 5));
      n++;
    }
  }
  for (const seed of [...proved.endless.slice(0, 10).map((x) => x[0]), 4294814228, 2084817824]) {
    add(playHand(createCrossing('endless', seed), SIX_SIZES[n % 6], outfitIds[n % 4], seed ^ 0x51, 45, `endless seed ${seed}`));
    n++;
  }
  // KIKO_REPORT=1 prints the totals, to compare one version of him with another over the same runs.
  if (process.env.KIKO_REPORT) console.log(JSON.stringify({ ...all, faults: Object.fromEntries(Object.entries(all.faults).map(([k, v]) => [k, v.length])) }), WOOD);
  return all;
}
const few = (faults: string[]) => `${faults.length} frames\n${faults.slice(0, process.env.KIKO_REPORT ? 40 : 6).join('\n')}`;

describe('Kiko over every World 1 seed and twelve Endless seeds, with chained, sideways and back hops', () => {
  it('meets a real mix of play', () => {
    const r = playAll();
    expect(r.hops).toBeGreaterThan(2500);
    expect(r.chained).toBeGreaterThan(500);
    expect(r.side).toBeGreaterThan(600);
    expect(r.back).toBeGreaterThan(150);
    expect(r.hits).toBeGreaterThan(20);
    expect(r.cheers).toBeGreaterThan(40);
  });
  it('1. never covers the square being hopped to, or the next one forward', () => {
    const f = playAll().faults.covers;
    expect(f.length, few(f)).toBe(0);
  });
  it('2. nothing ever drives through him', () => {
    const f = playAll().faults.traffic;
    expect(f.length, few(f)).toBe(0);
  });
  it('3. is never on a palm, bush or boulder, and never off the field', () => {
    const { solid, field } = playAll().faults;
    expect(solid.length, few(solid)).toBe(0);
    expect(field.length, few(field)).toBe(0);
  });
  it('4. is on the water or on the log, never cut by the bank', () => {
    const f = playAll().faults.water;
    expect(f.length, few(f)).toBe(0);
  });
  it('5. hops and scuttles, never popping about, and is with the Islander nearly all the time', () => {
    const r = playAll();
    expect(r.faults.pops.length, few(r.faults.pops)).toBe(0);
    expect(r.shown / r.frames).toBeGreaterThan(0.97);
  });
  it('6. never vanishes in one frame, and seldom leaves at all', () => {
    const r = playAll();
    expect(r.faults.blinks.length, few(r.faults.blinks)).toBe(0);
    // Before he looked past the Islander's next landing: 296 times, 28 of them within half a second of coming back.
    expect(r.leaves).toBeLessThan(110);
    expect(r.quick).toBeLessThan(5);
  });
  it('7. sits wholly on the wood of a log, raft or canoe', () => {
    const f = playAll().faults.overhang;
    expect(f.length, few(f)).toBe(0);
  });
});

/** A small world: rows given by `rows`, plain sand everywhere else. */
const worldOf = (rows: Record<number, ReturnType<typeof laneRow>>): World => ({ key: 'test', finish: Infinity, row: (r) => rows[r] ?? restRow('sand') });

const view = (row: number, column: number, hop: CrossingView['hop'], t: number, furthestRow = 0): CrossingView => ({
  row, column, hop, facing: hop?.dir ?? 'up', furthestRow, lastRestRow: 0, backLimitRow: 0, counting: false, lagoon: null, helper: false, laneSeconds: t,
});

describe('Kiko beside made-up lanes', () => {
  it('keeps his claws off the next square while he cheers, whichever way and whenever the Islander hops', () => {
    const faults: string[] = [];
    // On a lagoon two rows deep: the squares to each side sit lowest there, so raised claws reach them first.
    const log = laneRow('water', lane(1, 0.001, 30, [thing('log4', 0), thing('log4', 4), thing('log4', -4)])),
      world = worldOf({ 25: log, 26: log });
    let raised = 0;
    for (const column of [2, 4, 6])
      for (const dir of ['up', 'down', 'left', 'right'] as const)
        for (let wait = 0; wait <= 60; wait += 4) {
          const kiko = new Companion(scene, 'sunhat', world, materials),
            watch = new Watch(kiko, world, 'sunhat', [390, 844], view(25, column, null, 0, 24), `cheer, hop ${dir} after ${wait} frames`);
          let n = 0;
          const frame = (v: CrossingView) => {
            kiko.update(v, FRAME, n++ * FRAME, false);
            watch.look(v, FRAME, false);
            if (kiko.kiko.clawL.position.y > 0.3) raised++;
          };
          for (let k = 0; k < 30; k++) frame(view(25, column, null, 0, 24));
          for (let k = 0; k <= wait; k++) frame(view(25, column, null, 0, 25));
          const to = [25 + (dir === 'up' ? 1 : dir === 'down' ? -1 : 0), column + (dir === 'right' ? 1 : dir === 'left' ? -1 : 0)];
          for (let k = 0; k < 9; k++) frame(view(25, column, { fromRow: 25, fromColumn: column, toRow: to[0], toColumn: to[1], progress: k / 9, dir }, 0, 25));
          expect(kiko.cheers).toBe(1);
          for (const f of Object.values(watch.r.faults)) faults.push(...f);
          kiko.dispose();
        }
    expect(raised).toBeGreaterThan(1000);
    expect(faults.length, few(faults)).toBe(0);
  });

  it('brings his claws down when the Islander, on a road, hops back toward him while he cheers', () => {
    const faults: string[] = [];
    // Palms and parked cars leave Kiko a place close below the row behind the Islander: his body is clear of the hop back, his raised claws are not.
    // (The explorer's snorkel is as tall as raised claws, so he keeps a row farther back.)
    const wear = ['island', 'sunhat', 'starlight'] as const;
    const palms = [3, 6, 7].map((col) => ({ col, kind: 'palm' as const })),
      world = worldOf({
        22: restRow('sand', palms.slice(1)),
        23: restRow('sand', palms),
        24: laneRow('water', lane(1, 0.001, 30, [thing('log4', 0.5), thing('log4', -4)])),
        25: laneRow('road', lane(1, 0.001, 30, [thing('car', -3), thing('car', 3)])),
      });
    let raised = 0;
    for (const outfit of wear)
      for (let wait = 8; wait <= 44; wait += 2) {
        const kiko = new Companion(scene, outfit, world, materials),
          watch = new Watch(kiko, world, outfit, [390, 844], view(24, 3, null, 0, 24), `${outfit}, hop back after ${wait} frames of cheering`);
        let n = 0,
          at: [number, number] = [24, 3];
        const frame = (v: CrossingView) => {
          kiko.update(v, FRAME, n++ * FRAME, false);
          watch.look(v, FRAME, false);
        };
        const hop = (to: [number, number], dir: Direction, best: number) => {
          for (let k = 0; k < 9; k++) frame(view(at[0], at[1], { fromRow: at[0], fromColumn: at[1], toRow: to[0], toColumn: to[1], progress: k / 9, dir }, 0, best));
          at = to;
        };
        const rest = (frames: number, best: number) => {
          for (let k = 0; k < frames; k++) frame(view(at[0], at[1], null, 0, best));
        };
        rest(30, 24);
        hop([25, 3], 'up', 24);
        rest(40, 24);
        hop([25, 4], 'right', 24);
        rest(40, 24);
        expect(kiko.at.row, outfit).toBe(22.5);
        expect(kiko.at.col).toBeCloseTo(4.9, 5);
        rest(wait, 25);
        if (kiko.kiko.clawL.position.y > 0.3) raised++;
        hop([24, 4], 'down', 25);
        expect(kiko.cheers).toBe(1);
        for (const f of Object.values(watch.r.faults)) faults.push(...f);
        kiko.dispose();
      }
    expect(raised).toBe(19 * wear.length);
    expect(faults.length, few(faults)).toBe(0);
  });

  it('crosses one road on row 9 without being driven through, wherever its cars are when the Islander hops', () => {
    const faults: string[] = [];
    let moved = 0;
    for (const dir of [1, -1] as const)
      for (const speed of [1.4, 2.3, 3.6])
        for (let at = 0; at < 8; at += 0.8) {
          const world = worldOf({ 9: laneRow('road', lane(dir, speed, 8, [thing('car', at)])) }),
            kiko = new Companion(scene, 'island', world, materials);
          // Up over the road, along the far side both ways, and back: diagonal one-row hops and scuttles in its row.
          const path: [number, number][] = [[9, 4], [10, 4], [11, 4], [11, 5], [11, 6], [11, 5], [10, 5], [10, 4], [10, 3], [9, 3], [8, 3]];
          let t = 0,
            from: [number, number] = [8, 4];
          const watch = new Watch(kiko, world, 'island', [390, 844], view(8, 4, null, 0), `car at ${at.toFixed(1)} dir ${dir} speed ${speed}`);
          const frame = (v: CrossingView) => {
            kiko.update(v, FRAME, t, false);
            watch.look(v, FRAME, false);
            t += FRAME;
          };
          for (let k = 0; k < 20; k++) frame(view(8, 4, null, t));
          for (const to of path) {
            const way: Direction = to[0] > from[0] ? 'up' : to[0] < from[0] ? 'down' : to[1] > from[1] ? 'right' : 'left';
            for (let k = 0; k < 9; k++) frame(view(from[0], from[1], { fromRow: from[0], fromColumn: from[1], toRow: to[0], toColumn: to[1], progress: k / 9, dir: way }, t));
            from = to;
            for (let k = 0; k < 14; k++) frame(view(to[0], to[1], null, t));
          }
          moved += watch.r.shown;
          for (const f of Object.values(watch.r.faults)) faults.push(...f);
          kiko.dispose();
        }
    expect(moved).toBeGreaterThan(10000);
    expect(faults.length, few(faults)).toBe(0);
  });
});
