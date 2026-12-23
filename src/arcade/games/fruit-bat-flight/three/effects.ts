import { BufferGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, Quaternion, RingGeometry, Vector3 } from 'three';
import { ball, box, merge, paint, type SceneMaterials } from '../../../kit3d/paint';
import type { FlightFruitKind, FlightRiderPlacement, FlightSlot } from './frame';
import type { FlightRiderRig } from './glider';
import { WORLD_H } from './view';

/** A tree hit (#192: leaf burst, wobble and soft bump at the trunk). */
export type FlightHitEvent = {
  /** Scene clock when it happened; a new clock means a new hit. */
  readonly clock: number;
  /** Where the Islander touched (H). */
  readonly x: number;
  readonly y: number;
  /** Centre of the tree that was hit (H). */
  readonly treeX: number;
};

/** A collected fruit (#192: sparkle; trail fruit rising along a line). */
export type FlightCollectEvent = {
  readonly clock: number;
  readonly x: number;
  readonly y: number;
  readonly kind: FlightFruitKind;
  /** Position in the current trail line, 0 for golden fruit. */
  readonly inLine: number;
};

/** A gentle touch that is not a hit (#192: cloud nudge, leaf brush, soft landing). */
export type FlightSoftTouchEvent = {
  readonly clock: number;
  readonly kind: 'cloud' | 'leaves' | 'landing';
  readonly x: number;
  readonly y: number;
};

/** The effects slot's own field in the scene frame. Protection comes from the rider placement. */
export type FlightEffectsExtra = {
  readonly hit: FlightHitEvent | null;
  /** Everything collected this frame: a golden fruit and a trail fruit can come together. */
  readonly collected: readonly FlightCollectEvent[];
  readonly soft?: FlightSoftTouchEvent | null;
};

/**
 * Slot for flight effects (p2.08): hit bursts, fruit sparkles, soft cloud and leaf touches, and the
 * protection blink (a steady outline under Reduce Motion, from `frame.reducedMotion`).
 *
 * It is given the rider's rig. The world poses the rig afresh every frame before this slot updates, so the
 * slot may then turn the glider mount (a wobble) or hide `root` (a blink) without putting it back.
 */
export type FlightEffectsSlot = FlightSlot<FlightEffectsExtra>;

export function createEmptyEffectsSlot(_materials: SceneMaterials, _rider: FlightRiderRig): FlightEffectsSlot {
  const root = new Group();
  root.name = 'flight-effects-slot';
  return {
    root,
    update() {},
    dispose() {
      root.clear();
    },
  };
}

/** How long each effect lasts (s). A hit's wobble settles well before "Tap to fly" is needed. */
export const HIT_BURST_SECONDS = 0.9;
export const HIT_WOBBLE_SECONDS = 0.7;
export const SOFT_TOUCH_SECONDS = { cloud: 0.7, leaves: 0.5, landing: 0.9 } as const;
/** The protection blink: shown for most of each beat, hidden for a short moment (about 3 a second). */
export const BLINK_PERIOD = 0.32;
export const BLINK_SHOWN = 0.2;

type Kind = 'hit' | 'cloud' | 'leaves' | 'landing';
/** How each touch looks. A hit bursts big, fast and in every direction; the soft touches are few, small and slow. */
const BURSTS: Record<Kind, { count: number; speed: readonly [number, number]; gravity: number; life: number; size: number }> = {
  hit: { count: 14, speed: [1.6, 3.4], gravity: -4.5, life: HIT_BURST_SECONDS, size: 1 },
  cloud: { count: 5, speed: [0.25, 0.6], gravity: 0.35, life: SOFT_TOUCH_SECONDS.cloud, size: 1 },
  leaves: { count: 5, speed: [0.9, 1.6], gravity: -4, life: SOFT_TOUCH_SECONDS.leaves, size: 0.55 },
  landing: { count: 8, speed: [0.5, 1.1], gravity: -2.4, life: SOFT_TOUCH_SECONDS.landing, size: 0.7 },
};
/** Two bursts of each kind can overlap; the oldest gives way. */
const CAPACITY = (kind: Kind) => BURSTS[kind].count * 2;

const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
};

/** One kind's particles: an instanced mesh and where each started. */
class Pool {
  readonly mesh: InstancedMesh;
  private readonly start: Float64Array;
  private readonly data: Float32Array;
  private next = 0;
  private bursts = 0;
  constructor(readonly kind: Kind, geometry: BufferGeometry, material: SceneMaterials['lit']) {
    const n = CAPACITY(kind);
    this.mesh = new InstancedMesh(geometry, material, n);
    this.mesh.name = `flight-effects.${kind}`;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.start = new Float64Array(n).fill(-1e9);
    // Per particle: origin x, y, velocity x, y, spin, size.
    this.data = new Float32Array(n * 6);
  }
  /** A burst at (x, y) world units, at `clock`. `away` is +1 or -1 for a spray that leans one way, 0 for all round. */
  burst(clock: number, x: number, y: number, away: number) {
    const b = BURSTS[this.kind], seed = ++this.bursts * 131;
    for (let i = 0; i < b.count; i++) {
      const k = this.next;
      this.next = (this.next + 1) % this.start.length;
      const u = hash(seed + i * 7), v = hash(seed + i * 7 + 1), w = hash(seed + i * 7 + 2);
      let angle: number;
      if (this.kind === 'hit') angle = ((i + u * 0.8) / b.count) * Math.PI * 2;
      else if (this.kind === 'cloud') angle = Math.PI * (0.15 + 0.7 * ((i + u) / b.count));
      else if (this.kind === 'leaves') angle = Math.PI * (0.55 + 0.3 * u);
      else angle = i % 2 ? Math.PI * (0.08 + 0.2 * u) : Math.PI * (0.72 + 0.2 * u);
      const speed = b.speed[0] + (b.speed[1] - b.speed[0]) * v;
      this.start[k] = clock;
      const d = this.data;
      d[k * 6] = x + (this.kind === 'cloud' ? (u - 0.5) * 0.6 : 0);
      d[k * 6 + 1] = y;
      d[k * 6 + 2] = Math.cos(angle) * speed + away * 0.8;
      d[k * 6 + 3] = Math.sin(angle) * speed;
      d[k * 6 + 4] = (w - 0.5) * (this.kind === 'cloud' ? 0.4 : 9);
      d[k * 6 + 5] = b.size * (0.75 + 0.5 * w);
    }
  }
  /** Lay out every live particle at `clock`; frozen clocks hold them still. */
  place(clock: number) {
    const b = BURSTS[this.kind], d = this.data;
    let count = 0;
    for (let k = 0; k < this.start.length; k++) {
      const age = clock - this.start[k];
      if (age < 0 || age >= b.life) continue;
      const u = age / b.life;
      // Clouds puff out, swell a little, then melt; leaves shrink away as they fall.
      const grow = this.kind === 'cloud' ? Math.sin(Math.PI * (0.15 + 0.85 * u)) * (1 + 0.5 * u) : 1 - u * u;
      const s = d[k * 6 + 5] * grow;
      if (s <= 0.01) continue;
      _pos.set(d[k * 6] + d[k * 6 + 2] * age, d[k * 6 + 1] + d[k * 6 + 3] * age + 0.5 * b.gravity * age * age, 0.6);
      _euler.set(0.6 * d[k * 6 + 4] * age, 0, d[k * 6 + 4] * age);
      _quat.setFromEuler(_euler);
      _scale.set(s, s, s);
      _mat.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(count++, _mat);
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    if (count > 0) this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** Nothing live: a new flight, or Reduce Motion turned on. */
  clear() {
    this.start.fill(-1e9);
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
}
const _pos = new Vector3(), _scale = new Vector3(), _quat = new Quaternion(), _euler = new Euler(), _mat = new Matrix4();

/**
 * Where a landing burst starts, x in world units: the ride's drawn landing when the rider placement gives one
 * (the raised look), else the rules' landing x (today's look).
 */
export function landingBurstX(soft: FlightSoftTouchEvent, rider: Pick<FlightRiderPlacement, 'landingWorldX'>): number {
  const drawn = rider.landingWorldX;
  return drawn != null && Number.isFinite(drawn) ? drawn : soft.x * WORLD_H;
}

/** The wobble a hit gives the glider at `age` seconds: a quick rock that settles (radians). */
export function hitWobble(age: number): number {
  if (!(age >= 0) || age >= HIT_WOBBLE_SECONDS) return 0;
  return 0.26 * Math.exp(-age * 4.2) * Math.sin(age * Math.PI * 2 * 3.1) * (1 - age / HIT_WOBBLE_SECONDS);
}
/** Whether the rider shows at `clock` while protected and moving: a blink. */
export const blinkShown = (clock: number) => ((clock % BLINK_PERIOD) + BLINK_PERIOD) % BLINK_PERIOD < BLINK_SHOWN;

/**
 * The flight's effects (p2.08, issue #192). A tree hit bursts leaves at the touch and wobbles the
 * glider. A cloud nudge puffs a few small white clouds, a leaf brush flicks a few small leaves up behind,
 * and a soft landing spreads a low ring of leaves: each gentle, and none wobbles. Protection blinks the
 * rider; with Reduce Motion it shows a steady outline instead, and no burst or wobble plays (spec:
 * Controls and access). The camera, the sky and the lights are never touched: no shake and no flash.
 */
export function createFlightEffectsSlot(materials: SceneMaterials, rider: FlightRiderRig): FlightEffectsSlot {
  const root = new Group();
  root.name = 'flight-effects-slot';
  const geometries: BufferGeometry[] = [
    merge([box(0.3, 0.05, 0.16, [0, 0, 0], '#5DB852'), box(0.32, 0.02, 0.025, [0, 0.03, 0], '#2F7A3A')]),
    ball(0.34, [0, 0, 0], '#FFFFFF', 7, [1.3, 0.85, 0.8]),
    merge([box(0.24, 0.04, 0.12, [0, 0, 0], '#9FDB74'), box(0.25, 0.015, 0.02, [0, 0.025, 0], '#E4D27B')]),
    merge([box(0.26, 0.035, 0.14, [0, 0, 0], '#C9B25A'), box(0.27, 0.015, 0.02, [0, 0.02, 0], '#7FA348')]),
  ];
  const pools: Record<Kind, Pool> = {
    hit: new Pool('hit', geometries[0], materials.lit),
    cloud: new Pool('cloud', geometries[1], materials.lit),
    leaves: new Pool('leaves', geometries[2], materials.lit),
    landing: new Pool('landing', geometries[3], materials.lit),
  };
  for (const pool of Object.values(pools)) root.add(pool.mesh);
  // The steady outline: a soft cream ring around the Islander and glider, drawn over nothing but itself.
  const ringGeometry = paint(new RingGeometry(0.92, 1.02, 40), '#FFF4C2');
  geometries.push(ringGeometry);
  const outline = new Mesh(ringGeometry, materials.glow);
  outline.name = 'flight-effects.outline';
  outline.visible = false;
  outline.renderOrder = 7;
  root.add(outline);

  let lastHit = Number.NaN;
  let lastSoft = Number.NaN;
  let hitClock = -1e9;
  let lastClock = Number.NEGATIVE_INFINITY;
  return {
    root,
    update({ frame, rider: placement, step, extra }) {
      const clock = frame.clock, reduced = frame.reducedMotion;
      // A new flight on the same scene starts its clock again: nothing carries over.
      if (clock < lastClock) {
        for (const pool of Object.values(pools)) pool.clear();
        hitClock = -1e9;
        lastHit = Number.NaN;
        lastSoft = Number.NaN;
      }
      lastClock = clock;
      const hit = extra?.hit ?? null, soft = extra?.soft ?? null;
      if (hit && hit.clock !== lastHit) {
        lastHit = hit.clock;
        if (!reduced) {
          hitClock = hit.clock;
          pools.hit.burst(hit.clock, hit.x * WORLD_H, hit.y * WORLD_H, 0);
        }
      }
      if (soft && soft.clock !== lastSoft) {
        lastSoft = soft.clock;
        if (!reduced) {
          const y = soft.kind === 'cloud' ? soft.y * WORLD_H + 0.55 : soft.kind === 'leaves' ? soft.y * WORLD_H - 0.35 : soft.y * WORLD_H - 0.3;
          const x = soft.kind === 'landing' ? landingBurstX(soft, placement) : soft.x * WORLD_H;
          pools[soft.kind].burst(soft.clock, x, y, soft.kind === 'leaves' ? -1 : 0);
        }
      }
      if (reduced) {
        for (const pool of Object.values(pools)) pool.clear();
        hitClock = -1e9;
      } else for (const pool of Object.values(pools)) pool.place(clock);

      // The glider wobbles after a hit (the world posed the rig afresh this frame).
      const wobble = reduced ? 0 : hitWobble(clock - hitClock);
      if (wobble !== 0) {
        rider.root.rotation.z += wobble;
        rider.gliderMount.rotation.x += wobble * 0.6;
      }

      // Protection: a blink while the world moves; a steady outline with Reduce Motion. Frozen, the rider shows.
      const guarded = placement.protected && placement.visible;
      outline.visible = guarded && reduced;
      if (outline.visible) {
        outline.position.set(placement.worldX + 0.05, placement.worldY + 0.32, 0.9);
        outline.scale.set(1.2, 1, 1);
      }
      if (guarded && !reduced && step > 0 && !blinkShown(clock)) rider.root.visible = false;
    },
    dispose() {
      root.clear();
      for (const pool of Object.values(pools)) pool.mesh.dispose();
      for (const g of geometries) g.dispose();
      geometries.length = 0;
    },
  };
}
