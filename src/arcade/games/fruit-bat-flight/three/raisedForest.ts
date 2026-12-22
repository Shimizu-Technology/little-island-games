/**
 * The raised forest (spec amendment 2, "The look"; issue #462): Sunset Forest and Endless drawn at Lagoon
 * Run's level, in our own style. It is a layer of the forest (FlightWorld) and is built only when the flight
 * asks for it (`FlightWorldOptions.raised`, from the `RIDE_LOOK` switch): with it off the scene is today's.
 *
 * - Light: a warm key light, a rim light from behind and a fill, per Home sky, from the world's own palette.
 * - Depth: haze veils between the distance layers, and light shafts through the canopy.
 * - Canopy and undergrowth: two rows of canopy clumps with short vines, wholly above the cloud layer as
 *   drawn (the front clouds pass in front of the back row, so the soft sky still reads as clouds), and ferns
 *   in front of the leaf floor, wholly below the leaf line as drawn.
 * - Trunks: fuller (a climbing vine and moss, inside the counted width; pieces in raisedPieces.ts) with a
 *   leafy fringe round each opening that reaches at most 0.02 H past its trunk's edge. A fringe is soft:
 *   the rules never see it. When the rider's soft parts come within 0.02 H of a trunk edge, that edge's
 *   fringe flicks for 0.3 s (driven by distance, never by a hit).
 * - Golden fruit glow and twinkle; richer fruit, hit and landing effects (sparkles and a soft puff).
 * - Reduce Motion: no light shafts, no sway, no flick and no bursts; the glow holds still.
 *
 * Everything is instanced and pooled: nothing is built or allocated per frame, and `dispose` frees all.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  DirectionalLight,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { merge, type SceneMaterials } from '../../../kit3d/paint';
import type { FlightEffectsExtra } from './effects';
import type { FlightRiderPlacement, FlightSceneFrame } from './frame';
import type { FlightWorldLook, RaisedSkyLook, ResolvedFlightLook } from './look';
import {
  canopyClumpGeometry,
  fernGeometry,
  fringeGeometry,
  glowDiscGeometry,
  hazeVeilsGeometry,
  puffRingGeometry,
  shaftGeometry,
  sparkleGeometry,
  trunkVineGeometry,
} from './raisedPieces';
import { CAMERA_Z, RIDER_BOX, WORLD_H, type FlightView, type VisibleFlightXBounds } from './view';

/** A flick lasts this long (s). */
export const FLICK_SECONDS = 0.3;
/** A soft part this close to a trunk edge (H) flicks that edge's fringe. */
export const FLICK_REACH_H = 0.02;
/** The spec's limit on a fringe: how far it may reach past its trunk's edge (H). */
export const FRINGE_LIMIT_H = 0.02;

/** Depths (world units, the playfield at 0) of the raised layers. */
export const CANOPY_BACK_Z = -5;
export const CANOPY_FRONT_Z = -1.6;
export const FERN_Z = 1.6;
/** Margin (world units, as drawn at the playfield's depth) between the canopy's lowest leaf and the cloud line. */
const CANOPY_CLEAR = 0.15;

/** The canopy's two rows: depth, spacing, height above the lowest allowed foot, placement salt, share of slots filled. */
const CANOPY_ROWS = [
  [CANOPY_BACK_Z, 2.3, 0, 11, 1],
  [CANOPY_FRONT_Z, 3.1, 0.85, 29, 0.55],
] as const;

/** Pool sizes: what the widest screen can show, with headroom. */
export const RAISED_POOL = {
  canopyPerVariant: 40,
  ferns: 30,
  /** One fringe per opening edge, up to 24 trees on screen. */
  fringesPerEdge: 32,
  glows: 24,
  sparks: 120,
  puffs: 16,
  shafts: 4,
  /** Trees whose flicks are remembered at once. */
  flickSlots: 32,
  bursts: 24,
} as const;

/** A box around the rider, in world units. */
export type ReachBox = { left: number; right: number; bottom: number; top: number };

/**
 * Where the rider's soft parts (heads and wings) reach this frame, in world units.
 *
 * Stand-in: the ride (#461) will export the reach of its own soft parts each frame. Until it lands this
 * reads the rider's drawn centre and `RIDER_BOX`, the most the drawing reaches. When #461 merges, this
 * one function changes to read its export.
 */
export function riderSoftReach(rider: FlightRiderPlacement, out: ReachBox): ReachBox {
  out.left = rider.worldX - RIDER_BOX.back;
  out.right = rider.worldX + RIDER_BOX.front;
  out.bottom = rider.worldY - RIDER_BOX.below;
  out.top = rider.worldY + RIDER_BOX.above;
  return out;
}

/** The keys of the world's own raised shapes (FlightWorld builds them, one a step, with the world's scenery). */
export const RAISED_WORLD_PARTS = ['raisedCanopyA', 'raisedCanopyB', 'raisedFern', 'raisedFringeLow', 'raisedFringeHigh'] as const;

/** Builders for a world's raised shapes, one a step; a world without a raised look gets empty shapes. */
export function raisedWorldSteps(L: FlightWorldLook, put: (key: string, g: BufferGeometry) => void): (() => void)[] {
  const R = L.raised;
  if (!R) return [() => RAISED_WORLD_PARTS.forEach(k => put(k, emptyGeometry()))];
  return [
    () => put('raisedCanopyA', canopyClumpGeometry(R, 3)),
    () => put('raisedCanopyB', canopyClumpGeometry(R, 20)),
    () => put('raisedFern', fernGeometry(R, 5)),
    () => put('raisedFringeLow', fringeGeometry(R, 7)),
    () => put('raisedFringeHigh', fringeGeometry(R, 13)),
  ];
}

/** The haze, tinted by the Home sky (one step with the world's sky shapes). */
export function raisedSkySteps(L: ResolvedFlightLook, put: (key: string, g: BufferGeometry) => void): (() => void)[] {
  const R = L.raised;
  return [() => put('raisedHaze', R ? hazeVeilsGeometry(R.skies[L.atmosphere.timeOfDay] ?? R.skies.day) : emptyGeometry())];
}

/** A fuller trunk: the world's own trunk with the raised vine and moss (all inside the counted width). */
export function raisedTrunkSteps(L: FlightWorldLook): ((base: BufferGeometry, variant: number) => BufferGeometry) | null {
  if (!L.raised) return null;
  return (base, variant) => {
    const vine = trunkVineGeometry(L, variant);
    const out = mergePair(base, vine);
    base.dispose();
    vine.dispose();
    return out;
  };
}

/** The raised sky look for the world's current Home sky, or null when the world has none. */
export const raisedSky = (L: ResolvedFlightLook): RaisedSkyLook | null => (L.raised ? (L.raised.skies[L.atmosphere.timeOfDay] ?? L.raised.skies.day) : null);

const emptyGeometry = () => new BufferGeometry();
const mergePair = (a: BufferGeometry, b: BufferGeometry) => (b.getAttribute('position') ? merge([a.clone(), b.clone()]) : a.clone());

const _pos = new Vector3(),
  _quat = new Quaternion(),
  _scale = new Vector3(),
  _euler = new Euler(),
  _mat = new Matrix4();

function put(mesh: InstancedMesh, i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number): void {
  _pos.set(x, y, z);
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  mesh.setMatrixAt(i, _mat);
}

/** Same hash as the forest's own placement, so the raised layers never use Math.random. */
function hash01(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 0x100000000;
}

/** How far a fringe twists about its trunk `age` seconds into a flick (radians): a quick twist that settles. */
export function flickTwist(age: number): number {
  if (!(age >= 0) || age >= FLICK_SECONDS) return 0;
  const u = age / FLICK_SECONDS;
  return 0.4 * Math.sin(u * Math.PI * 3) * (1 - u);
}
/** How much a fringe draws in toward its trunk `age` seconds into a flick (its height scale, 1 at rest, never above). */
export function flickSquash(age: number): number {
  if (!(age >= 0) || age >= FLICK_SECONDS) return 1;
  return 1 - 0.14 * Math.sin((age / FLICK_SECONDS) * Math.PI);
}

type BurstKind = 'hit' | 'golden' | 'trail' | 'land';
const BURST: Record<BurstKind, { life: number; sparks: number; speed: number; ring: number; size: number }> = {
  hit: { life: 0.6, sparks: 8, speed: 1.6, ring: 1.3, size: 1 },
  golden: { life: 0.9, sparks: 12, speed: 2.4, ring: 1.6, size: 1 },
  trail: { life: 0.45, sparks: 4, speed: 1.6, ring: 0, size: 0.6 },
  land: { life: 1.0, sparks: 10, speed: 1.8, ring: 2.2, size: 1 },
};
const KINDS: readonly BurstKind[] = ['hit', 'golden', 'trail', 'land'];

function instanced(name: string, geometry: BufferGeometry, material: Material, capacity: number, renderOrder: number): InstancedMesh {
  const m = new InstancedMesh(geometry, material, capacity);
  m.name = name;
  m.count = 0;
  m.visible = false;
  m.frustumCulled = false;
  m.renderOrder = renderOrder;
  return m;
}

/** What the world hands the raised layer each frame. */
export type RaisedFrameInput = {
  readonly frame: FlightSceneFrame;
  readonly view: FlightView;
  readonly camX: number;
  readonly bounds: VisibleFlightXBounds;
  readonly rider: FlightRiderPlacement;
};

/**
 * The raised layer. FlightWorld owns it: it hands it the world's raised shapes (`applyWorld`, `applySky`),
 * its lights (`applyLights`) and each frame (`update`). A world without a raised look hides it all.
 */
export class RaisedForest {
  readonly root = new Group();
  readonly rim: DirectionalLight;
  /** Whether the current world has a raised look. */
  active = false;

  private readonly veils: Mesh;
  private readonly shafts: InstancedMesh;
  private readonly canopy: InstancedMesh[];
  private readonly ferns: InstancedMesh;
  private readonly fringeLow: InstancedMesh;
  private readonly fringeHigh: InstancedMesh;
  private readonly glows: InstancedMesh;
  private readonly twinkles: InstancedMesh;
  private readonly sparks: InstancedMesh;
  private readonly puffs: InstancedMesh;
  private readonly all: InstancedMesh[];
  /** Shapes and materials the layer owns for its whole life (the world's own shapes are the world's). */
  private readonly own: BufferGeometry[] = [];
  private readonly mats: MeshBasicMaterial[] = [];
  private readonly shaftMat: MeshBasicMaterial;
  private readonly glowMat: MeshBasicMaterial;
  private readonly puffMat: MeshBasicMaterial;
  private shaftStrength = 0;
  private glowStrength = 0;

  // Flicks, one slot per tree on screen: its x (H), and when each edge's flick began and whether it is still near.
  private readonly flickX = new Float64Array(RAISED_POOL.flickSlots).fill(Number.NaN);
  private readonly flickLow = new Float64Array(RAISED_POOL.flickSlots).fill(-1e9);
  private readonly flickHigh = new Float64Array(RAISED_POOL.flickSlots).fill(-1e9);
  private readonly nearLow = new Uint8Array(RAISED_POOL.flickSlots);
  private readonly nearHigh = new Uint8Array(RAISED_POOL.flickSlots);
  private readonly seenAt = new Float64Array(RAISED_POOL.flickSlots).fill(-1e9);
  private readonly reach: ReachBox = { left: 0, right: 0, bottom: 0, top: 0 };
  /** Flicks started since the layer was built (for tests and the PR's evidence). */
  flicksStarted = 0;

  // Bursts: a ring of what started where and when.
  private readonly burstKind = new Uint8Array(RAISED_POOL.bursts);
  private readonly burstT0 = new Float64Array(RAISED_POOL.bursts).fill(-1e9);
  private readonly burstX = new Float64Array(RAISED_POOL.bursts);
  private readonly burstY = new Float64Array(RAISED_POOL.bursts);
  private burstNext = 0;
  private lastHit = Number.NaN;
  private lastSoft = Number.NaN;
  private lastClock = Number.NEGATIVE_INFINITY;

  constructor(materials: SceneMaterials) {
    this.root.name = 'raised-forest';
    this.rim = new DirectionalLight('#FFD38A', 0);
    // From behind and to the right, above: edges catch it against the haze.
    this.rim.position.set(14, 9, -20);
    this.root.add(this.rim);

    const empty = this.keep(emptyGeometry());
    const see = (opts: ConstructorParameters<typeof MeshBasicMaterial>[0]) => {
      const m = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, ...opts });
      this.mats.push(m);
      return m;
    };
    const veilMat = see({});
    this.shaftMat = see({ blending: AdditiveBlending });
    this.glowMat = see({ blending: AdditiveBlending });
    this.puffMat = see({});

    this.veils = new Mesh(empty, veilMat);
    this.veils.name = 'raised.haze';
    this.veils.renderOrder = -8;
    this.veils.frustumCulled = false;
    this.shafts = instanced('raised.shafts', this.keep(shaftGeometry()), this.shaftMat, RAISED_POOL.shafts, -5);
    this.canopy = [
      instanced('raised.canopyA', empty, materials.lit, RAISED_POOL.canopyPerVariant, -2),
      instanced('raised.canopyB', empty, materials.lit, RAISED_POOL.canopyPerVariant, -2),
    ];
    this.ferns = instanced('raised.ferns', empty, materials.lit, RAISED_POOL.ferns, 6);
    this.fringeLow = instanced('raised.fringeLow', empty, materials.lit, RAISED_POOL.fringesPerEdge, 0);
    this.fringeHigh = instanced('raised.fringeHigh', empty, materials.lit, RAISED_POOL.fringesPerEdge, 0);
    this.glows = instanced('raised.fruitGlow', this.keep(glowDiscGeometry()), this.glowMat, RAISED_POOL.glows, -1);
    this.twinkles = instanced('raised.twinkles', this.keep(sparkleGeometry('#FFF6C8')), materials.glow, RAISED_POOL.glows, 8);
    this.sparks = instanced('raised.sparks', this.keep(sparkleGeometry('#FFFFFF')), materials.glow, RAISED_POOL.sparks, 9);
    this.puffs = instanced('raised.puffs', this.keep(puffRingGeometry()), this.puffMat, RAISED_POOL.puffs, 9);
    this.all = [this.shafts, ...this.canopy, this.ferns, this.fringeLow, this.fringeHigh, this.glows, this.twinkles, this.sparks, this.puffs];
    this.root.add(this.veils, ...this.all);
    this.root.visible = false;
  }

  private keep<G extends BufferGeometry>(g: G): G {
    this.own.push(g);
    return g;
  }

  /** The world's raised shapes (built by `raisedWorldSteps`): the world owns and frees them. */
  applyWorld(parts: ReadonlyMap<string, BufferGeometry>, look: FlightWorldLook): void {
    const get = (k: string) => parts.get(k)!;
    this.canopy[0].geometry = get('raisedCanopyA');
    this.canopy[1].geometry = get('raisedCanopyB');
    this.ferns.geometry = get('raisedFern');
    this.fringeLow.geometry = get('raisedFringeLow');
    this.fringeHigh.geometry = get('raisedFringeHigh');
    this.active = !!look.raised;
    this.root.visible = this.active;
  }

  /** The haze for the Home sky (built by `raisedSkySteps`): the world owns and frees it. */
  applySky(parts: ReadonlyMap<string, BufferGeometry>): void {
    this.veils.geometry = parts.get('raisedHaze')!;
  }

  /** The key, fill and rim for the sky, or the rim off when the world has no raised look. */
  applyLights(sky: RaisedSkyLook | null): void {
    if (!sky) {
      this.rim.intensity = 0;
      return;
    }
    this.rim.color.set(sky.rim);
    this.rim.intensity = sky.rimIntensity;
    this.shaftMat.color.set(sky.shaft);
    this.shaftStrength = sky.shaftStrength;
    this.glowMat.color.set(sky.fruitGlow);
    this.glowStrength = sky.fruitGlowStrength;
  }

  update({ frame, view, camX, bounds, rider }: RaisedFrameInput): void {
    for (const m of this.all) m.count = 0;
    if (this.active) {
      const clock = frame.clock;
      const reduced = frame.reducedMotion;
      // A new flight on the same scene starts its clock again: nothing carries over.
      if (clock < this.lastClock) this.forget();
      this.lastClock = clock;
      this.veils.position.set(camX, 0, 0);
      this.placeShafts(view, camX, clock, reduced);
      this.placeCanopy(view, camX, clock, reduced);
      this.placeFerns(view, camX, clock, reduced);
      this.placeFringes(frame, bounds, rider, clock, reduced);
      this.placeGlows(frame, bounds, clock, reduced);
      this.placeBursts(frame.effects, clock, reduced);
    }
    for (const m of this.all) {
      m.visible = m.count > 0;
      if (m.count > 0) m.instanceMatrix.needsUpdate = true;
    }
  }

  private forget(): void {
    this.flickX.fill(Number.NaN);
    this.flickLow.fill(-1e9);
    this.flickHigh.fill(-1e9);
    this.nearLow.fill(0);
    this.nearHigh.fill(0);
    this.seenAt.fill(-1e9);
    this.burstT0.fill(-1e9);
    this.lastHit = Number.NaN;
    this.lastSoft = Number.NaN;
  }

  /** Slow shafts from the top left, behind the playfield. Under Reduce Motion there are none. */
  private placeShafts(view: FlightView, camX: number, clock: number, reduced: boolean): void {
    if (reduced || this.shaftStrength <= 0) return;
    this.shaftMat.opacity = this.shaftStrength * (0.85 + 0.15 * Math.sin(clock * 0.5));
    const span = view.visibleWorldWidth * 1.3 + 8;
    for (let i = 0; i < RAISED_POOL.shafts; i++) {
      const x = camX - span / 2 + positiveMod(i * (span / RAISED_POOL.shafts) + camX * 0.15 + clock * 0.12, span);
      put(this.shafts, this.shafts.count++, x, WORLD_H * 0.55, -12 - i * 2, 0, 0, -0.42 + Math.sin(clock * 0.3 + i) * 0.03, 2.2 + hash01(i + 7) * 2, 22, 1);
    }
  }

  /**
   * Two rows of canopy clumps, each foot above the cloud line as drawn: the back row sits behind the front
   * clouds, the front row higher still. A gentle sway, none under Reduce Motion.
   */
  private placeCanopy(view: FlightView, camX: number, clock: number, reduced: boolean): void {
    const counts = this.canopy;
    for (const [z, spacing, lift, salt, keep] of CANOPY_ROWS) {
      const depth = (CAMERA_Z - z) / CAMERA_Z;
      // The lowest a foot may sit at this depth so that, as drawn, it is still above the cloud line.
      const foot = view.cameraY + (WORLD_H + CANOPY_CLEAR - view.cameraY) * depth;
      const half = view.visibleWorldWidth * 0.5 * depth + 3;
      const first = Math.floor((camX - half) / spacing),
        last = Math.ceil((camX + half) / spacing);
      for (let slot = first; slot <= last; slot++) {
        const h = hash01(slot * 73 + salt);
        if (h > keep) continue;
        const mesh = counts[Math.floor(hash01(slot * 31 + salt) * 2) % 2];
        if (mesh.count >= RAISED_POOL.canopyPerVariant) continue;
        const sway = reduced ? 0 : Math.sin(clock * 0.8 + slot) * 0.03;
        put(mesh, mesh.count++, slot * spacing + (h - 0.5) * 0.6, foot + lift + hash01(slot + 5) * 0.4, z - hash01(slot + 9) * 0.6, 0, 0, sway, 0.95 + hash01(slot + 3) * 0.3, 0.95 + hash01(slot + 3) * 0.3, 1);
      }
    }
  }

  /** Ferns in front of the leaf floor, each top below the leaf line as drawn. A small sway, none under Reduce Motion. */
  private placeFerns(view: FlightView, camX: number, clock: number, reduced: boolean): void {
    const depth = (CAMERA_Z - FERN_Z) / CAMERA_Z;
    const top = view.cameraY + (0 - view.cameraY) * depth;
    const half = view.visibleWorldWidth * 0.5 * depth + 2;
    const spacing = 2.4;
    for (let slot = Math.floor((camX - half) / spacing); slot <= Math.ceil((camX + half) / spacing); slot++) {
      const h = hash01(slot * 97 + 601);
      if (h < 0.35 || this.ferns.count >= RAISED_POOL.ferns) continue;
      const sway = reduced ? 0 : Math.sin(clock * 1.1 + slot) * 0.04;
      const s = 0.85 + h * 0.35;
      // Each top hangs a little lower than the leaf line so a sway never lifts it over.
      put(this.ferns, this.ferns.count++, slot * spacing + h, top - 0.12 - hash01(slot + 3) * 0.25, FERN_Z + hash01(slot) * 0.4, 0, 0, sway, s, s, 1);
    }
  }

  /** A flick slot for the tree at `x` (H): its own if it has one, else a free or the stalest. */
  private slotFor(x: number, clock: number): number {
    let free = -1,
      stale = 0;
    for (let i = 0; i < this.flickX.length; i++) {
      if (this.flickX[i] === x) return i;
      if (free < 0 && Number.isNaN(this.flickX[i])) free = i;
      if (this.seenAt[i] < this.seenAt[stale]) stale = i;
    }
    const k = free >= 0 ? free : stale;
    this.flickX[k] = x;
    this.flickLow[k] = this.flickHigh[k] = -1e9;
    this.nearLow[k] = this.nearHigh[k] = 0;
    this.seenAt[k] = clock;
    return k;
  }

  /**
   * One fringe at each opening edge, placed and sized with its trunk half. An edge flicks when the rider's soft
   * parts come within 0.02 H of it, and again only after they have moved away and come back.
   */
  private placeFringes(frame: FlightSceneFrame, bounds: VisibleFlightXBounds, rider: FlightRiderPlacement, clock: number, reduced: boolean): void {
    const reach = riderSoftReach(rider, this.reach);
    const near = FLICK_REACH_H * WORLD_H;
    for (let i = 0; i < frame.trees.length; i++) {
      const t = frame.trees[i];
      if (t.x + t.width < bounds.minX || t.x - t.width > bounds.maxX) continue;
      const wx = t.x * WORLD_H,
        w = t.width * WORLD_H;
      const half = t.openingHeight * 0.5 * WORLD_H;
      const lowY = t.openingY * WORLD_H - half,
        highY = t.openingY * WORLD_H + half;
      const k = this.slotFor(t.x, clock);
      this.seenAt[k] = clock;
      if (!reduced && rider.visible) {
        const across = reach.right >= wx - w / 2 - near && reach.left <= wx + w / 2 + near;
        const low = across && reach.bottom <= lowY + near;
        const high = across && reach.top >= highY - near;
        if (low && !this.nearLow[k] && clock - this.flickLow[k] >= FLICK_SECONDS) {
          this.flickLow[k] = clock;
          this.flicksStarted++;
        }
        if (high && !this.nearHigh[k] && clock - this.flickHigh[k] >= FLICK_SECONDS) {
          this.flickHigh[k] = clock;
          this.flicksStarted++;
        }
        this.nearLow[k] = low ? 1 : 0;
        this.nearHigh[k] = high ? 1 : 0;
      }
      const h = hash01(Math.round(t.x * 4096));
      const breeze = reduced ? 0 : Math.sin(clock * 1.3 + wx) * 0.05;
      const lo = reduced ? -1 : clock - this.flickLow[k],
        hi = reduced ? -1 : clock - this.flickHigh[k];
      if (this.fringeLow.count < RAISED_POOL.fringesPerEdge) put(this.fringeLow, this.fringeLow.count++, wx, lowY, 0, 0, h * Math.PI * 2 + breeze + flickTwist(lo), 0, w, flickSquash(lo), w);
      if (this.fringeHigh.count < RAISED_POOL.fringesPerEdge) put(this.fringeHigh, this.fringeHigh.count++, wx, highY, 0, 0, h * 7.1 + breeze + flickTwist(hi), Math.PI, w, flickSquash(hi), w);
    }
  }

  /** The flick on each edge of the tree at `x` (H) right now: seconds since it began, or null for none. */
  flickAge(x: number, clock: number): { low: number | null; high: number | null } {
    for (let i = 0; i < this.flickX.length; i++) {
      if (this.flickX[i] !== x) continue;
      const lo = clock - this.flickLow[i],
        hi = clock - this.flickHigh[i];
      return { low: lo >= 0 && lo < FLICK_SECONDS ? lo : null, high: hi >= 0 && hi < FLICK_SECONDS ? hi : null };
    }
    return { low: null, high: null };
  }

  /** A soft glow and a twinkle behind each golden fruit still to take. Under Reduce Motion both hold still. */
  private placeGlows(frame: FlightSceneFrame, bounds: VisibleFlightXBounds, clock: number, reduced: boolean): void {
    this.glowMat.opacity = this.glowStrength;
    for (let i = 0; i < frame.fruit.length; i++) {
      const f = frame.fruit[i];
      if (f.kind !== 'golden' || f.taken || f.fading || f.x < bounds.minX || f.x > bounds.maxX) continue;
      if (this.glows.count >= RAISED_POOL.glows) break;
      const x = f.x * WORLD_H,
        y = f.y * WORLD_H;
      // The fruit itself bobs (FlightWorld.placeFruit); its glow keeps to the fruit's own place.
      const pulse = reduced ? 1 : 1 + Math.sin(clock * 3 + x) * 0.08;
      put(this.glows, this.glows.count++, x, y, -0.35, 0, 0, 0, 0.75 * pulse, 0.75 * pulse, 1);
      const tw = reduced ? 0.6 : Math.max(0, Math.sin(clock * 2.3 + x * 1.7));
      put(this.twinkles, this.twinkles.count++, x + 0.2, y + 0.24, 0.6, 0, 0, reduced ? 0 : clock * 0.8, 0.2 + tw * 0.6, 0.2 + tw * 0.6, 1);
    }
  }

  private startBurst(kind: BurstKind, t0: number, x: number, y: number): void {
    const k = this.burstNext;
    this.burstNext = (k + 1) % RAISED_POOL.bursts;
    this.burstKind[k] = KINDS.indexOf(kind);
    this.burstT0[k] = t0;
    this.burstX[k] = x;
    this.burstY[k] = y;
  }

  /** Sparkles and a soft puff for each fruit taken, hit and landing. None under Reduce Motion. */
  private placeBursts(fx: FlightEffectsExtra | undefined, clock: number, reduced: boolean): void {
    if (reduced) {
      this.burstT0.fill(-1e9);
      return;
    }
    if (fx) {
      if (fx.hit && fx.hit.clock !== this.lastHit) {
        this.lastHit = fx.hit.clock;
        this.startBurst('hit', fx.hit.clock, fx.hit.x * WORLD_H, fx.hit.y * WORLD_H);
      }
      for (let i = 0; i < fx.collected.length; i++) {
        const c = fx.collected[i];
        this.startBurst(c.kind === 'golden' ? 'golden' : 'trail', c.clock, c.x * WORLD_H, c.y * WORLD_H);
      }
      if (fx.soft && fx.soft.clock !== this.lastSoft) {
        this.lastSoft = fx.soft.clock;
        if (fx.soft.kind === 'landing') this.startBurst('land', fx.soft.clock, fx.soft.x * WORLD_H, fx.soft.y * WORLD_H - 0.3);
      }
    }
    for (let b = 0; b < RAISED_POOL.bursts; b++) {
      const kind = KINDS[this.burstKind[b]];
      const spec = BURST[kind];
      const age = clock - this.burstT0[b];
      if (age < 0 || age >= spec.life) continue;
      const u = age / spec.life;
      const bx = this.burstX[b],
        by = this.burstY[b];
      if (spec.ring > 0 && this.puffs.count < RAISED_POOL.puffs) {
        const r = spec.ring * (0.3 + 0.9 * Math.sqrt(u)) * (1 - u * 0.2) * 0.5;
        put(this.puffs, this.puffs.count++, bx, by, 0.8, 0, 0, 0, r, kind === 'land' ? r * 0.35 : r, 1);
      }
      for (let k = 0; k < spec.sparks && this.sparks.count < RAISED_POOL.sparks; k++) {
        const a = (k / spec.sparks) * Math.PI * 2 + hash01(b * 31 + k) * 0.5;
        const sp = spec.speed * (0.6 + hash01(b * 17 + k * 5) * 0.6);
        const up = kind === 'land' ? Math.abs(Math.sin(a)) * 0.6 + 0.2 : Math.sin(a);
        const x = bx + Math.cos(a) * sp * age;
        const y = by + up * sp * age - (kind === 'land' ? 1.5 * age * age : 0);
        const size = spec.size * (1 - u) * (0.8 + 0.4 * Math.sin(age * 20 + k));
        if (size <= 0.01) continue;
        put(this.sparks, this.sparks.count++, x, y, 0.9, 0, 0, age * 4 + k, size, size, 1);
      }
    }
    this.puffMat.opacity = 0.75;
  }

  /** Frees the layer's own shapes and materials (the world frees the shapes it handed in). */
  dispose(): void {
    for (const m of this.all) m.dispose();
    for (const g of this.own) g.dispose();
    for (const m of this.mats) m.dispose();
    this.own.length = 0;
    this.mats.length = 0;
    this.root.clear();
  }
}

function positiveMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}
