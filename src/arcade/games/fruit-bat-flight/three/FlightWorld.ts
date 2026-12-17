import {
  AmbientLight,
  Color,
  DirectionalLight,
  Euler,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
  type WebGLRenderer,
} from 'three';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { WorldId } from '../../../types';
import { createMaterials, inflate, type SceneMaterials } from '../../../kit3d/paint';
import { disposeScene } from '../../../kit3d/scene';
import {
  createEmptyCompanionSlot,
  type FlightCompanionFrame,
  type FlightCompanionSlot,
} from './companion';
import {
  createEmptyEffectsSlot,
  type FlightEffectsFrame,
  type FlightEffectsSlot,
} from './effects';
import {
  buildFlightRider,
  DEFAULT_GLIDER_DESIGN,
  poseFlightRider,
  type FlightRiderPoseInput,
  type FlightRiderRig,
  type GliderDesign,
} from './glider';
import { resolveFlightLook, type ResolvedFlightLook } from './look';
import {
  backgroundTreeGeometry,
  canopyMoundGeometry,
  celestialOrbGeometry,
  cloudPuffGeometry,
  FLIGHT_INK_THICKNESS,
  goldenFruitGeometry,
  nightStarGeometry,
  ridgeHillGeometry,
  skyGradientPlane,
  trailFruitGeometry,
  TRUNK_CAP_HEIGHT,
  treeTrunkCap,
  treeTrunkShaft,
  weatherFireflyGeometry,
  weatherLeafGeometry,
  weatherRainGeometry,
  weatherSnowGeometry,
  windStillArrowGeometry,
  windStreakGeometry,
} from './pieces';
import {
  createEmptyRingsSlot,
  type FlightRingsFrame,
  type FlightRingsSlot,
} from './rings';
import {
  applyFlightCamera,
  CAMERA_FAR,
  CAMERA_NEAR,
  CAMERA_Z,
  cameraWorldXForFlight,
  createFlightViewScratch,
  flightNoseAngleDeg,
  flightView,
  visibleFlightXBounds,
  WORLD_H,
  type FlightView,
  type MutableFlightView,
  type VisibleFlightXBounds,
} from './view';

export type FlightTreeData = {
  /** Tree trunk centre along the flight, in playfield heights (H). */
  readonly x: number;
  /** Trunk width in playfield heights (H), typically 0.06 to 0.09. */
  readonly width: number;
  /** Opening midpoint height right now (in H, 0 = leaves, 1 = clouds); drift/breathing already applied. */
  readonly openingY: number;
  /** Opening height right now (in H); breathing already applied. */
  readonly openingHeight: number;
  readonly id?: number;
};

export type FlightFruitKind = 'golden' | 'trail';

export type FlightFruitData = {
  readonly x: number;
  readonly y: number;
  readonly kind: FlightFruitKind;
  readonly taken?: boolean;
  /** True or fade progress in [0, 1] when a broken trail fades away. */
  readonly fading?: boolean | number;
  readonly id?: number;
};

export type FlightWindData = {
  /** +1 pushes up, -1 pushes down. */
  readonly direction: 1 | -1;
  /** 'coming' during the >= 1 s warning before the gust starts; 'blowing' while active. */
  readonly state: 'coming' | 'blowing';
  /** Seconds until the gust starts (when 'coming') or ends (when 'blowing'). */
  readonly secondsRemaining: number;
};

export type FlightIslanderFrame = {
  /** Centre of the 0.06 H x 0.06 H touch oval along the flight (in H). */
  readonly x: number;
  /** Centre of the 0.06 H x 0.06 H touch oval vertically (in H, 0 = leaves, 1 = clouds). */
  readonly y: number;
  /** Seconds since the last lift tap (view derives the nose angle from this and `hovering`). */
  readonly secondsSinceLift: number;
  /** True while hovering (before first tap or after a tree hit). */
  readonly hovering: boolean;
  readonly visible?: boolean;
  readonly protected?: boolean;
};

export type FlightSceneFrame = {
  readonly islander: FlightIslanderFrame;
  readonly trees: readonly FlightTreeData[];
  readonly fruit: readonly FlightFruitData[];
  readonly wind?: FlightWindData | null;
  /** Viewport width in pixels (> 0). */
  readonly width: number;
  /** Viewport height in pixels (> 0). */
  readonly height: number;
  /** Elapsed scene clock in seconds. */
  readonly clock: number;
  readonly reducedMotion: boolean;
  /** Optional Home sky & weather (defaults to the world's configured Atmosphere). */
  readonly atmosphere?: Atmosphere;
};

export type FlightFrameRenderStats = {
  readonly drawCalls: number;
  readonly triangles: number;
};

export type FlightWorldOptions = {
  readonly atmosphere?: Atmosphere;
  readonly gliderDesign?: GliderDesign;
  readonly companion?: (materials: SceneMaterials) => FlightCompanionSlot;
  readonly effects?: (materials: SceneMaterials) => FlightEffectsSlot;
  readonly rings?: (materials: SceneMaterials) => FlightRingsSlot;
};

type InstancedBatch = {
  readonly name: string;
  readonly mesh: InstancedMesh;
  readonly capacity: number;
  count: number;
  overflowWarned: boolean;
};

type OutlinedBatch = {
  readonly lit: InstancedBatch;
  readonly ink: InstancedBatch;
};

/** Pool capacities sized for the densest legal frame on the widest screen with headroom. */
export const FLIGHT_POOL_CAPACITIES = {
  /** Up to 24 visible trees × 2 halves (upper + lower). */
  trunkHalves: 48,
  /** Up to 24 visible trees × 1 golden fruit each. */
  goldenFruit: 24,
  /** Up to 24 gaps × 5 trail fruit each + headroom. */
  trailFruit: 140,
  /** Soft upper clouds per variant (2 variants = 64 total). */
  cloudsPerVariant: 32,
  /** Soft lower leaf-tops canopy clusters per variant (2 variants = 64 total). */
  canopyPerVariant: 32,
  /** Un-inked background trees per variant (2 variants = 64 total). */
  bgTreesPerVariant: 32,
  /** Distant Guam hills per ridge layer (2 layers = 32 total). */
  ridgesPerLayer: 16,
  /** Night sky stars. */
  stars: 24,
  /** Animated wind streaks + Reduce Motion still arrows. */
  windStreaks: 24,
  windStillArrows: 4,
  /** Home weather particles (leaves, snow, rain, fireflies). */
  weatherParticles: 36,
} as const;

const IS_DEV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== undefined && process.env.NODE_ENV !== 'production');

// Module-level scratch transforms: zero per-frame allocations inside update().
const _pos = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler(0, 0, 0, 'XYZ');
const _scale = new Vector3(1, 1, 1);
const _mat = new Matrix4();

const TRUNK_FLOOR_Y = -5.0;
const TRUNK_CEILING_Y = WORLD_H + 5.0;
const SKY_Z = -140;
const ORB_Z = -132;
const STARS_Z = -128;
const RIDGE_FAR_Z = -85;
const RIDGE_NEAR_Z = -58;
const BG_TREE_FAR_Z = -48;
const BG_TREE_NEAR_Z = -34;
const CLOUD_FRONT_Z = -3.2;
const CLOUD_BACK_Z = -10.5;
const CANOPY_FRONT_Z = 0.65;
const CANOPY_BACK_Z = -4.2;

/** Deterministic unsigned integer hash for scenery placement without Math.random. */
function hashInt(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function makeBatch(
  name: string,
  scene: Scene,
  geo: BufferGeometry,
  mat: Material,
  capacity: number,
  renderOrder = 0,
): InstancedBatch {
  const mesh = new InstancedMesh(geo, mat, capacity);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  scene.add(mesh);
  return { name, mesh, capacity, count: 0, overflowWarned: false };
}

function pushMatrix(
  batch: InstancedBatch,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  if (batch.count >= batch.capacity) {
    if (IS_DEV && !batch.overflowWarned) {
      batch.overflowWarned = true;
      console.warn(
        `[FlightWorld] Pool "${batch.name}" overflowed capacity ${batch.capacity}; increase pool sizing.`,
      );
    }
    return;
  }
  _pos.set(x, y, z);
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  batch.mesh.setMatrixAt(batch.count++, _mat);
}

function pushOutlined(
  batch: OutlinedBatch,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  pushMatrix(batch.lit, x, y, z, rx, ry, rz, sx, sy, sz);
  pushMatrix(batch.ink, x, y, z, rx, ry, rz, sx, sy, sz);
}

function makeOutlinedBatch(
  name: string,
  scene: Scene,
  geo: BufferGeometry,
  litMat: Material,
  inkMat: Material,
  capacity: number,
  owned: BufferGeometry[],
  inkThickness = FLIGHT_INK_THICKNESS,
): OutlinedBatch {
  const inkGeo = inflate(geo, inkThickness);
  owned.push(geo, inkGeo);
  return {
    lit: makeBatch(`${name}.lit`, scene, geo, litMat, capacity),
    ink: makeBatch(`${name}.ink`, scene, inkGeo, inkMat, capacity),
  };
}

/**
 * Pure 3D scene manager for Fruit Bat Flight built on `src/arcade/kit3d/`.
 * Flat telephoto side-view world (`curved: false`), instanced Guam Sunset Forest scenery,
 * child's own Islander on a swappable woven leaf glider, full Home sky & weather support,
 * reserved extension slots (Tavi, effects, Number Canopy rings), strict draw-call & triangle
 * budgets, zero per-frame allocations, and complete GPU disposal.
 */
export class FlightWorld {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(15, 390 / 844, CAMERA_NEAR, CAMERA_FAR);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  readonly worldId: WorldId;
  readonly rider: FlightRiderRig;
  readonly companion: FlightCompanionSlot;
  readonly effects: FlightEffectsSlot;
  readonly rings: FlightRingsSlot;

  look: ResolvedFlightLook;
  private atmosphere: Atmosphere;

  private readonly hemiLight: HemisphereLight;
  private readonly ambientLight: AmbientLight;
  private readonly sunLight: DirectionalLight;

  private readonly skyMesh: Mesh;
  private readonly orbMesh: Mesh;
  private readonly starBatch: InstancedBatch;
  private readonly ridgeFar: InstancedBatch;
  private readonly ridgeNear: InstancedBatch;
  private readonly bgTreesA: InstancedBatch;
  private readonly bgTreesB: InstancedBatch;
  private readonly cloudsA: InstancedBatch;
  private readonly cloudsB: InstancedBatch;
  private readonly canopyA: InstancedBatch;
  private readonly canopyB: InstancedBatch;

  private readonly trunkShafts: OutlinedBatch;
  private readonly trunkCaps: OutlinedBatch;
  private readonly goldenFruit: OutlinedBatch;
  private readonly trailFruit: OutlinedBatch;

  private readonly windStreaks: InstancedBatch;
  private readonly windStillArrows: InstancedBatch;

  private readonly weatherLeaves: InstancedBatch;
  private readonly weatherSnow: InstancedBatch;
  private readonly weatherRain: InstancedBatch;
  private readonly weatherFireflies: InstancedBatch;

  private readonly ownedGeometries: BufferGeometry[] = [];
  private readonly skyGeometries: BufferGeometry[] = [];
  private readonly allBatches: InstancedBatch[] = [];

  // Reusable per-frame scratch records (zero allocations during update()).
  private readonly viewScratch: MutableFlightView = createFlightViewScratch();
  private readonly xBoundsScratch: VisibleFlightXBounds = { minX: 0, maxX: 0 };
  private readonly riderPoseScratch: FlightRiderPoseInput = {
    worldX: 0,
    worldY: 0,
    secondsSinceLift: 0,
    hovering: true,
    fromAngleDeg: 0,
    clock: 0,
    reducedMotion: false,
    visible: true,
  };
  private readonly companionFrameScratch = {
    islanderX: 0,
    islanderY: 0.5,
    clock: 0,
    reducedMotion: false,
  };
  private readonly effectsFrameScratch = {
    islanderX: 0,
    islanderY: 0.5,
    clock: 0,
    reducedMotion: false,
    protected: false,
  };
  private readonly ringsFrameScratch = {
    islanderX: 0,
    clock: 0,
    reducedMotion: false,
  };

  private hasUpdated = false;
  private prevSecondsSinceLift = 0;
  private liftStartAngleDeg = 0;
  private currentNoseAngleDeg = 0;

  constructor(
    worldId: WorldId,
    islanderLook: IslanderLook,
    options: FlightWorldOptions = {},
  ) {
    this.worldId = worldId;
    this.atmosphere = options.atmosphere ?? defaultAtmosphere;
    this.look = resolveFlightLook(worldId, this.atmosphere);

    const L = this.look;
    const S = L.sky;
    const mats = this.materials;

    this.scene.background = new Color(S.skyHorizon);
    this.scene.fog = new Fog(S.fogColor, 68, 175);

    // Sunlit island lights adapted to the active Home sky.
    this.hemiLight = new HemisphereLight(S.hemiSky, S.hemiGround, S.hemiIntensity);
    this.ambientLight = new AmbientLight('#FFFFFF', S.ambientIntensity);
    this.sunLight = new DirectionalLight(S.sunColor, S.sunIntensity);
    // Warm sun from front-left-above so faces, gliders, trunks and fruit read with crisp 3D depth.
    this.sunLight.position.set(-12, 16, 22);
    this.scene.add(this.hemiLight, this.ambientLight, this.sunLight);

    const track = (b: InstancedBatch) => {
      this.allBatches.push(b);
      return b;
    };
    const trackOutlined = (b: OutlinedBatch) => {
      this.allBatches.push(b.lit, b.ink);
      return b;
    };

    // Sky backdrop plane and sun/moon orb (unlit, unfogged).
    const skyGeo = skyGradientPlane(S);
    const orbGeo = celestialOrbGeometry(S);
    this.skyGeometries.push(skyGeo, orbGeo);
    this.skyMesh = new Mesh(skyGeo, mats.glowFlat);
    this.skyMesh.renderOrder = -20;
    this.skyMesh.frustumCulled = false;
    this.orbMesh = new Mesh(orbGeo, mats.glowFlat);
    this.orbMesh.renderOrder = -19;
    this.orbMesh.frustumCulled = false;
    this.scene.add(this.skyMesh, this.orbMesh);

    const starGeo = nightStarGeometry();
    this.ownedGeometries.push(starGeo);
    this.starBatch = track(makeBatch('stars', this.scene, starGeo, mats.glowFlat, FLIGHT_POOL_CAPACITIES.stars, -18));

    // Distant ridges and midground forest trees (un-inked; rebuilt on Home sky change).
    const ridgeFarGeo = ridgeHillGeometry(S.ridgeFar, 22, 8.5);
    const ridgeNearGeo = ridgeHillGeometry(S.ridgeNear, 18, 6.4);
    const bgTreeAGeo = backgroundTreeGeometry(S, 0);
    const bgTreeBGeo = backgroundTreeGeometry(S, 1);
    const cloudAGeo = cloudPuffGeometry(S, 0);
    const cloudBGeo = cloudPuffGeometry(S, 1);
    this.skyGeometries.push(ridgeFarGeo, ridgeNearGeo, bgTreeAGeo, bgTreeBGeo, cloudAGeo, cloudBGeo);

    this.ridgeFar = track(makeBatch('ridgeFar', this.scene, ridgeFarGeo, mats.litFlat, FLIGHT_POOL_CAPACITIES.ridgesPerLayer, -15));
    this.ridgeNear = track(makeBatch('ridgeNear', this.scene, ridgeNearGeo, mats.litFlat, FLIGHT_POOL_CAPACITIES.ridgesPerLayer, -14));
    this.bgTreesA = track(makeBatch('bgTreesA', this.scene, bgTreeAGeo, mats.lit, FLIGHT_POOL_CAPACITIES.bgTreesPerVariant, -10));
    this.bgTreesB = track(makeBatch('bgTreesB', this.scene, bgTreeBGeo, mats.lit, FLIGHT_POOL_CAPACITIES.bgTreesPerVariant, -10));
    this.cloudsA = track(makeBatch('cloudsA', this.scene, cloudAGeo, mats.lit, FLIGHT_POOL_CAPACITIES.cloudsPerVariant, -4));
    this.cloudsB = track(makeBatch('cloudsB', this.scene, cloudBGeo, mats.lit, FLIGHT_POOL_CAPACITIES.cloudsPerVariant, -4));

    // Lower soft leaf-tops canopy (un-inked soft safe floor below y = 0).
    const canopyAGeo = canopyMoundGeometry(L, 0);
    const canopyBGeo = canopyMoundGeometry(L, 1);
    this.ownedGeometries.push(canopyAGeo, canopyBGeo);
    this.canopyA = track(makeBatch('canopyA', this.scene, canopyAGeo, mats.lit, FLIGHT_POOL_CAPACITIES.canopyPerVariant, -3));
    this.canopyB = track(makeBatch('canopyB', this.scene, canopyBGeo, mats.lit, FLIGHT_POOL_CAPACITIES.canopyPerVariant, -3));

    // Outlined foreground playfield trunks + crisp opening caps.
    this.trunkShafts = trackOutlined(
      makeOutlinedBatch('trunkShafts', this.scene, treeTrunkShaft(L), mats.lit, mats.ink, FLIGHT_POOL_CAPACITIES.trunkHalves, this.ownedGeometries),
    );
    this.trunkCaps = trackOutlined(
      makeOutlinedBatch('trunkCaps', this.scene, treeTrunkCap(L), mats.lit, mats.ink, FLIGHT_POOL_CAPACITIES.trunkHalves, this.ownedGeometries),
    );

    // Outlined golden fruit (plump mango, materials.gold) & trail fruit (5-point ruby star, materials.lit).
    this.goldenFruit = trackOutlined(
      makeOutlinedBatch('goldenFruit', this.scene, goldenFruitGeometry(), mats.gold, mats.ink, FLIGHT_POOL_CAPACITIES.goldenFruit, this.ownedGeometries, 0.01),
    );
    this.trailFruit = trackOutlined(
      makeOutlinedBatch('trailFruit', this.scene, trailFruitGeometry(), mats.lit, mats.ink, FLIGHT_POOL_CAPACITIES.trailFruit, this.ownedGeometries, 0.008),
    );

    // Wind streaks & Reduce Motion still directional arrows.
    const windStreakGeo = windStreakGeometry(L);
    const windStillGeo = windStillArrowGeometry(L);
    this.ownedGeometries.push(windStreakGeo, windStillGeo);
    this.windStreaks = track(makeBatch('windStreaks', this.scene, windStreakGeo, mats.glow, FLIGHT_POOL_CAPACITIES.windStreaks, 5));
    this.windStillArrows = track(makeBatch('windStillArrows', this.scene, windStillGeo, mats.glow, FLIGHT_POOL_CAPACITIES.windStillArrows, 6));

    // Home weather particle pools (all 5 weather kinds supported: clear, leaves, snow, rain, fireflies).
    const leafGeo = weatherLeafGeometry();
    const snowGeo = weatherSnowGeometry();
    const rainGeo = weatherRainGeometry();
    const fireflyGeo = weatherFireflyGeometry();
    this.ownedGeometries.push(leafGeo, snowGeo, rainGeo, fireflyGeo);
    this.weatherLeaves = track(makeBatch('weatherLeaves', this.scene, leafGeo, mats.lit, FLIGHT_POOL_CAPACITIES.weatherParticles, 4));
    this.weatherSnow = track(makeBatch('weatherSnow', this.scene, snowGeo, mats.glow, FLIGHT_POOL_CAPACITIES.weatherParticles, 4));
    this.weatherRain = track(makeBatch('weatherRain', this.scene, rainGeo, mats.glow, FLIGHT_POOL_CAPACITIES.weatherParticles, 4));
    this.weatherFireflies = track(makeBatch('weatherFireflies', this.scene, fireflyGeo, mats.glow, FLIGHT_POOL_CAPACITIES.weatherParticles, 4));

    // Hero: the child's own Islander hanging under a woven pandanus leaf glider.
    this.rider = buildFlightRider(islanderLook, mats, options.gliderDesign ?? DEFAULT_GLIDER_DESIGN);
    this.scene.add(this.rider.root);

    // Reserved extension slots for p2.08 (effects), p2.09 (Tavi), and p2.10 (Number Canopy rings).
    this.companion = (options.companion ?? createEmptyCompanionSlot)(mats);
    this.effects = (options.effects ?? createEmptyEffectsSlot)(mats);
    this.rings = (options.rings ?? createEmptyRingsSlot)(mats);
    this.scene.add(this.companion.root, this.effects.root, this.rings.root);
  }

  /** Current pure view computed on the last update. */
  get currentView(): FlightView {
    return this.viewScratch;
  }

  /** Current nose angle in degrees computed on the last update. */
  get noseAngleDeg(): number {
    return this.currentNoseAngleDeg;
  }

  /** Swap the glider design without touching the Islander rig (hook for p2.09). */
  setGliderDesign(design: GliderDesign): void {
    this.rider.setGliderDesign(design);
  }

  /** Update Home sky & weather cleanly; only rebuilds sky-tinted geometries when `timeOfDay` changes. */
  setAtmosphere(next: Atmosphere): void {
    const timeChanged = next.timeOfDay !== this.atmosphere.timeOfDay;
    this.atmosphere = next;
    if (!timeChanged) {
      this.look = resolveFlightLook(this.worldId, next);
      return;
    }

    this.look = resolveFlightLook(this.worldId, next);
    const S = this.look.sky;

    if (this.scene.background instanceof Color) {
      this.scene.background.set(S.skyHorizon);
    } else {
      this.scene.background = new Color(S.skyHorizon);
    }
    if (this.scene.fog instanceof Fog) {
      this.scene.fog.color.set(S.fogColor);
    }

    this.hemiLight.color.set(S.hemiSky);
    this.hemiLight.groundColor.set(S.hemiGround);
    this.hemiLight.intensity = S.hemiIntensity;
    this.ambientLight.intensity = S.ambientIntensity;
    this.sunLight.color.set(S.sunColor);
    this.sunLight.intensity = S.sunIntensity;

    // Dispose previous sky-tinted geometries and replace cleanly.
    for (let i = 0; i < this.skyGeometries.length; i++) {
      this.skyGeometries[i].dispose();
    }
    this.skyGeometries.length = 0;

    const skyGeo = skyGradientPlane(S);
    const orbGeo = celestialOrbGeometry(S);
    const ridgeFarGeo = ridgeHillGeometry(S.ridgeFar, 22, 8.5);
    const ridgeNearGeo = ridgeHillGeometry(S.ridgeNear, 18, 6.4);
    const bgTreeAGeo = backgroundTreeGeometry(S, 0);
    const bgTreeBGeo = backgroundTreeGeometry(S, 1);
    const cloudAGeo = cloudPuffGeometry(S, 0);
    const cloudBGeo = cloudPuffGeometry(S, 1);

    this.skyGeometries.push(skyGeo, orbGeo, ridgeFarGeo, ridgeNearGeo, bgTreeAGeo, bgTreeBGeo, cloudAGeo, cloudBGeo);
    this.skyMesh.geometry = skyGeo;
    this.orbMesh.geometry = orbGeo;
    this.ridgeFar.mesh.geometry = ridgeFarGeo;
    this.ridgeNear.mesh.geometry = ridgeNearGeo;
    this.bgTreesA.mesh.geometry = bgTreeAGeo;
    this.bgTreesB.mesh.geometry = bgTreeBGeo;
    this.cloudsA.mesh.geometry = cloudAGeo;
    this.cloudsB.mesh.geometry = cloudBGeo;
  }

  /** Lay out the entire 3D forest, glider + Islander, fruit, wind, weather and extension slots for one frame. */
  update(frame: FlightSceneFrame, dt = 1 / 60): void {
    if (frame.atmosphere) {
      if (
        frame.atmosphere.timeOfDay !== this.atmosphere.timeOfDay ||
        frame.atmosphere.weather !== this.atmosphere.weather
      ) {
        this.setAtmosphere(frame.atmosphere);
      }
    }

    const view = flightView(frame.width, frame.height, this.viewScratch);
    const islanderFlightX = frame.islander.x;
    const islanderFlightY = frame.islander.y;
    applyFlightCamera(this.camera, view, islanderFlightX);

    const camX = cameraWorldXForFlight(view, islanderFlightX);

    for (let i = 0; i < this.allBatches.length; i++) {
      this.allBatches[i].count = 0;
    }

    // 1. Sky backdrop, sun/moon orb, and night stars.
    this.skyMesh.position.set(camX, view.cameraY, SKY_Z);
    const orbOffsetX = view.visibleWorldWidth * 0.55;
    const orbY = this.atmosphere.timeOfDay === 'sunset' ? WORLD_H * 0.72 : WORLD_H * 1.24;
    this.orbMesh.position.set(camX + orbOffsetX, orbY, ORB_Z);

    if (this.look.sky.stars) {
      const starSpanX = view.visibleWorldWidth * ((CAMERA_Z - STARS_Z) / CAMERA_Z) * 1.05;
      const starBaseY = WORLD_H * 0.35;
      const starSpanY = WORLD_H * 1.15;
      for (let i = 0; i < FLIGHT_POOL_CAPACITIES.stars; i++) {
        const h = hashInt(i * 97 + 13);
        const fx = ((h & 0xff) / 255) - 0.5;
        const fy = ((h >>> 8) & 0xff) / 255;
        const twinkle = frame.reducedMotion ? 0.9 : 0.65 + 0.45 * Math.sin(frame.clock * 1.9 + i * 1.7);
        const sz = (i % 3 === 0 ? 1.15 : 0.72) * twinkle;
        pushMatrix(this.starBatch, camX + fx * starSpanX, starBaseY + fy * starSpanY, STARS_Z, 0, 0, 0, sz, sz, 1);
      }
    }

    // 2. Distant parallax Guam ridges (far and near).
    this.placeParallaxLayer(
      this.ridgeFar,
      camX,
      view.visibleWorldWidth,
      RIDGE_FAR_Z,
      0.12,
      15.5,
      -2.2,
      101,
    );
    this.placeParallaxLayer(
      this.ridgeNear,
      camX,
      view.visibleWorldWidth,
      RIDGE_NEAR_Z,
      0.22,
      12.5,
      -2.6,
      211,
    );

    // 3. Un-inked midground forest silhouette trees (pushed deeper & gentler so foreground trunks pop).
    this.placeBackgroundTrees(camX, view.visibleWorldWidth, BG_TREE_FAR_Z, 0.3, 6.2, 1.05, 307);
    this.placeBackgroundTrees(camX, view.visibleWorldWidth, BG_TREE_NEAR_Z, 0.48, 5.4, 0.88, 419);

    // 4. Soft upper cloud layer (y >= 1, world y >= WORLD_H) — freezes idle drift under Reduce Motion.
    const cloudDrift = frame.reducedMotion ? 0 : frame.clock * 0.45;
    this.placeClouds(camX, view.visibleWorldWidth, CLOUD_BACK_Z, 0.32, 4.6, WORLD_H + 1.05, cloudDrift * 0.6, 521);
    this.placeClouds(camX, view.visibleWorldWidth, CLOUD_FRONT_Z, 0.78, 3.8, WORLD_H + 0.52, cloudDrift, 613);

    // 5. Soft lower leaf-tops canopy (y <= 0, world y <= 0).
    this.placeCanopy(camX, view.visibleWorldWidth, CANOPY_BACK_Z, 0.82, 2.5, -0.25, 709);
    this.placeCanopy(camX, view.visibleWorldWidth, CANOPY_FRONT_Z, 1.0, 2.15, 0.0, 811);

    // 6. Foreground playfield trees (exact opening & trunk width from shared contract; never calculates drift/breathing).
    const bounds = visibleFlightXBounds(view, islanderFlightX, 0.24, this.xBoundsScratch);
    const minVisibleX = bounds.minX;
    const maxVisibleX = bounds.maxX;

    for (let i = 0; i < frame.trees.length; i++) {
      const t = frame.trees[i];
      if (t.x + t.width < minVisibleX || t.x - t.width > maxVisibleX) continue;
      const wx = t.x * WORLD_H;
      const w = Math.max(0.05, t.width * WORLD_H);
      const openMidY = t.openingY * WORLD_H;
      const halfOpen = Math.max(0.1, t.openingHeight * 0.5 * WORLD_H);
      const lowerEdgeY = openMidY - halfOpen;
      const upperEdgeY = openMidY + halfOpen;

      // Lower trunk cap sits flush at y = lowerEdgeY; shaft fills downward to TRUNK_FLOOR_Y.
      pushOutlined(this.trunkCaps, wx, lowerEdgeY, 0, 0, 0, 0, w, 1, w);
      const lowerShaftTop = lowerEdgeY - TRUNK_CAP_HEIGHT;
      const lowerShaftH = Math.max(0.05, lowerShaftTop - TRUNK_FLOOR_Y);
      pushOutlined(this.trunkShafts, wx, TRUNK_FLOOR_Y, 0, 0, 0, 0, w, lowerShaftH, w);

      // Upper trunk cap flipped 180° around Z so its crisp rim sits flush at y = upperEdgeY; shaft fills to TRUNK_CEILING_Y.
      pushOutlined(this.trunkCaps, wx, upperEdgeY, 0, 0, 0, Math.PI, w, 1, w);
      const upperShaftBot = upperEdgeY + TRUNK_CAP_HEIGHT;
      const upperShaftH = Math.max(0.05, TRUNK_CEILING_Y - upperShaftBot);
      pushOutlined(this.trunkShafts, wx, upperShaftBot, 0, 0, 0, 0, w, upperShaftH, w);
    }

    // 7. Golden fruit (mango) and trail fruit (5-point ruby star).
    for (let i = 0; i < frame.fruit.length; i++) {
      const f = frame.fruit[i];
      if (f.taken) continue;
      if (f.x < minVisibleX || f.x > maxVisibleX) continue;
      let fadeScale = 1;
      if (f.fading === true) {
        fadeScale = 0.52;
      } else if (typeof f.fading === 'number') {
        const clamped = Math.max(0, Math.min(1, f.fading));
        if (clamped >= 1) continue;
        fadeScale = 1 - clamped * 0.72;
      }

      const fx = f.x * WORLD_H;
      const phase = frame.clock * 3.2 + (f.id ?? i) * 0.85;
      const bob = frame.reducedMotion ? 0 : Math.sin(phase) * 0.08;
      const fy = f.y * WORLD_H + bob;

      if (f.kind === 'golden') {
        const rockY = frame.reducedMotion ? 0.15 : Math.sin(phase * 0.75) * 0.38;
        pushOutlined(this.goldenFruit, fx, fy, 0, 0, rockY, 0, fadeScale, fadeScale, fadeScale);
      } else {
        const spinZ = frame.reducedMotion ? 0 : Math.sin(phase * 0.9) * 0.25;
        pushOutlined(this.trailFruit, fx, fy, 0, 0, 0, spinZ, fadeScale, fadeScale, fadeScale);
      }
    }

    // 8. Wind streaks (or still directional arrow under Reduce Motion).
    if (frame.wind) {
      this.placeWind(frame.wind, camX, view.visibleWorldWidth, frame.clock, frame.reducedMotion);
    }

    // 9. Home weather particles.
    if (this.atmosphere.weather !== 'clear') {
      this.placeWeather(this.atmosphere.weather, camX, view.visibleWorldWidth, frame.clock, frame.reducedMotion);
    }

    // Flush every instanced batch so empty pools cost 0 draw calls.
    for (let i = 0; i < this.allBatches.length; i++) {
      const batch = this.allBatches[i];
      batch.mesh.count = batch.count;
      batch.mesh.visible = batch.count > 0;
      batch.mesh.boundingSphere = null;
      batch.mesh.boundingBox = null;
      if (batch.count > 0) batch.mesh.instanceMatrix.needsUpdate = true;
    }

    // 10. Pose the Islander on the woven leaf glider.
    if (frame.islander.hovering) {
      this.liftStartAngleDeg = 0;
    } else if (this.hasUpdated && frame.islander.secondsSinceLift < this.prevSecondsSinceLift) {
      // A fresh lift tap arrived: smoothly rotate up from the current dive/glide angle within 0.1 s.
      this.liftStartAngleDeg = this.currentNoseAngleDeg;
    }
    this.prevSecondsSinceLift = frame.islander.secondsSinceLift;
    this.hasUpdated = true;
    this.currentNoseAngleDeg = flightNoseAngleDeg(
      frame.islander.secondsSinceLift,
      frame.islander.hovering,
      this.liftStartAngleDeg,
    );

    const rp = this.riderPoseScratch;
    rp.worldX = islanderFlightX * WORLD_H;
    rp.worldY = islanderFlightY * WORLD_H;
    rp.secondsSinceLift = frame.islander.secondsSinceLift;
    rp.hovering = frame.islander.hovering;
    rp.fromAngleDeg = this.liftStartAngleDeg;
    rp.clock = frame.clock;
    rp.reducedMotion = frame.reducedMotion;
    rp.visible = frame.islander.visible;
    poseFlightRider(this.rider, rp);

    // 11. Step reserved extension slots (Tavi, effects, Number Canopy rings).
    const cf = this.companionFrameScratch as { -readonly [K in keyof FlightCompanionFrame]: FlightCompanionFrame[K] };
    cf.islanderX = islanderFlightX;
    cf.islanderY = islanderFlightY;
    cf.clock = frame.clock;
    cf.reducedMotion = frame.reducedMotion;
    this.companion.update(cf, view, dt);

    const ef = this.effectsFrameScratch as { -readonly [K in keyof FlightEffectsFrame]: FlightEffectsFrame[K] };
    ef.islanderX = islanderFlightX;
    ef.islanderY = islanderFlightY;
    ef.clock = frame.clock;
    ef.reducedMotion = frame.reducedMotion;
    ef.protected = frame.islander.protected;
    this.effects.update(ef, view, dt);

    const rf = this.ringsFrameScratch as { -readonly [K in keyof FlightRingsFrame]: FlightRingsFrame[K] };
    rf.islanderX = islanderFlightX;
    rf.clock = frame.clock;
    rf.reducedMotion = frame.reducedMotion;
    this.rings.update(rf, view, dt);

    this.scene.updateMatrixWorld(true);
  }

  private placeParallaxLayer(
    batch: InstancedBatch,
    camX: number,
    visibleWorldWidth: number,
    z: number,
    parallax: number,
    spacing: number,
    baseY: number,
    salt: number,
  ): void {
    const depthRatio = (CAMERA_Z - z) / CAMERA_Z;
    const halfSpan = visibleWorldWidth * 0.5 * depthRatio + spacing;
    const scrollX = camX * parallax;
    const minSlot = Math.floor((scrollX - halfSpan) / spacing);
    const maxSlot = Math.ceil((scrollX + halfSpan) / spacing);
    for (let slot = minSlot; slot <= maxSlot; slot++) {
      const h = hashInt(slot * 73 + salt);
      const sx = 0.85 + ((h & 0x3f) / 63) * 0.45;
      const sy = 0.78 + (((h >>> 6) & 0x3f) / 63) * 0.55;
      const wx = camX + (slot * spacing - scrollX);
      pushMatrix(batch, wx, baseY, z, 0, 0, 0, sx, sy, 1);
    }
  }

  private placeBackgroundTrees(
    camX: number,
    visibleWorldWidth: number,
    z: number,
    parallax: number,
    spacing: number,
    baseScale: number,
    salt: number,
  ): void {
    const depthRatio = (CAMERA_Z - z) / CAMERA_Z;
    const halfSpan = visibleWorldWidth * 0.5 * depthRatio + spacing;
    const scrollX = camX * parallax;
    const minSlot = Math.floor((scrollX - halfSpan) / spacing);
    const maxSlot = Math.ceil((scrollX + halfSpan) / spacing);
    for (let slot = minSlot; slot <= maxSlot; slot++) {
      const h = hashInt(slot * 131 + salt);
      if (h % 5 === 0) continue; // Natural forest breathing room between silhouettes.
      const jitter = (((h >>> 3) & 0x1f) / 31 - 0.5) * spacing * 0.42;
      const wx = camX + (slot * spacing + jitter - scrollX);
      const sc = baseScale * (0.82 + (((h >>> 8) & 0x1f) / 31) * 0.36);
      const ry = (((h >>> 13) & 0x7) / 8) * Math.PI * 2;
      const batch = (h & 1) === 0 ? this.bgTreesA : this.bgTreesB;
      pushMatrix(batch, wx, -1.2, z, 0, ry, 0, sc, sc, sc);
    }
  }

  private placeClouds(
    camX: number,
    visibleWorldWidth: number,
    z: number,
    parallax: number,
    spacing: number,
    baseY: number,
    driftX: number,
    salt: number,
  ): void {
    const depthRatio = (CAMERA_Z - z) / CAMERA_Z;
    const halfSpan = visibleWorldWidth * 0.5 * depthRatio + spacing;
    const scrollX = camX * parallax + driftX;
    const minSlot = Math.floor((scrollX - halfSpan) / spacing);
    const maxSlot = Math.ceil((scrollX + halfSpan) / spacing);
    for (let slot = minSlot; slot <= maxSlot; slot++) {
      const h = hashInt(slot * 89 + salt);
      const jitterX = (((h >>> 2) & 0x1f) / 31 - 0.5) * spacing * 0.3;
      const jitterY = (((h >>> 7) & 0x1f) / 31) * 0.65;
      const wx = camX + (slot * spacing + jitterX - scrollX);
      const sc = 0.88 + (((h >>> 12) & 0x1f) / 31) * 0.34;
      const batch = (h & 1) === 0 ? this.cloudsA : this.cloudsB;
      pushMatrix(batch, wx, baseY + jitterY, z, 0, 0, 0, sc, sc, sc);
    }
  }

  private placeCanopy(
    camX: number,
    visibleWorldWidth: number,
    z: number,
    parallax: number,
    spacing: number,
    baseY: number,
    salt: number,
  ): void {
    const depthRatio = (CAMERA_Z - z) / CAMERA_Z;
    const halfSpan = visibleWorldWidth * 0.5 * depthRatio + spacing;
    const scrollX = camX * parallax;
    const minSlot = Math.floor((scrollX - halfSpan) / spacing);
    const maxSlot = Math.ceil((scrollX + halfSpan) / spacing);
    for (let slot = minSlot; slot <= maxSlot; slot++) {
      const h = hashInt(slot * 61 + salt);
      const wx = camX + (slot * spacing - scrollX);
      const sx = 0.96 + (((h >>> 4) & 0x1f) / 31) * 0.16;
      const sy = 0.92 + (((h >>> 9) & 0x1f) / 31) * 0.12;
      const batch = h % 3 === 0 ? this.canopyB : this.canopyA;
      pushMatrix(batch, wx, baseY, z, 0, 0, 0, sx, sy, 1);
    }
  }

  private placeWind(
    wind: FlightWindData,
    camX: number,
    visibleWorldWidth: number,
    clock: number,
    reducedMotion: boolean,
  ): void {
    const dir = wind.direction;
    const rotZ = dir > 0 ? 0 : Math.PI;
    if (reducedMotion) {
      // Spec: under Reduce Motion, wind streaks become a clear, still directional arrow cue.
      const arrowX = camX - visibleWorldWidth * 0.36;
      const scale = wind.state === 'blowing' ? 1.1 : 0.92;
      pushMatrix(this.windStillArrows, arrowX, WORLD_H * 0.76, 0.85, 0, 0, rotZ, scale, scale, 1);
      return;
    }

    const blowing = wind.state === 'blowing';
    // At least 12 clear streaks during the >= 1 s warning; 18 full streaks while blowing.
    const count = blowing ? 18 : 12;
    const speed = blowing ? 8.2 : 4.6;
    const spanY = WORLD_H + 1.6;
    const halfW = visibleWorldWidth * 0.46;

    for (let i = 0; i < count; i++) {
      const h = hashInt(i * 59 + 17);
      const fracX = (i + 0.5) / count - 0.5;
      const jitterX = (((h & 0x1f) / 31) - 0.5) * 0.45;
      const wx = camX + fracX * halfW * 2 + jitterX;
      const phase = ((h >>> 6) & 0xff) / 255;
      const rawY = (phase * spanY + dir * clock * speed) % spanY;
      const wy = (rawY < 0 ? rawY + spanY : rawY) - 0.8;
      const wz = (i & 1) === 0 ? 0.65 : -1.3;
      const sy = blowing ? 1.25 : 0.9;
      const sx = blowing ? 1.1 : 0.9;
      pushMatrix(this.windStreaks, wx, wy, wz, 0, 0, rotZ, sx, sy, 1);
    }
  }

  private placeWeather(
    weather: Exclude<Atmosphere['weather'], 'clear'>,
    camX: number,
    visibleWorldWidth: number,
    clock: number,
    reducedMotion: boolean,
  ): void {
    const count = weather === 'rain' ? 30 : 20;
    const spanX = visibleWorldWidth * 1.05;
    const spanY = WORLD_H + 2.5;
    const t = reducedMotion ? 0 : clock;

    for (let i = 0; i < count; i++) {
      const h = hashInt(i * 103 + 29);
      const baseX = ((h & 0xff) / 255) - 0.5;
      const baseY = (((h >>> 8) & 0xff) / 255) * spanY;
      const z = (i & 1) === 0 ? 0.9 : -2.2;

      if (weather === 'rain') {
        const yOff = ((baseY - t * 11.5) % spanY + spanY) % spanY - 1.0;
        const xOff = (((baseX * spanX - t * 2.5) % spanX) + spanX * 1.5) % spanX - spanX * 0.5;
        pushMatrix(this.weatherRain, camX + xOff, yOff, z, 0, 0, 0, 1, 1, 1);
      } else if (weather === 'snow') {
        const yOff = ((baseY - t * 2.1) % spanY + spanY) % spanY - 1.0;
        const sway = reducedMotion ? 0 : Math.sin(t * 1.8 + i) * 0.35;
        pushMatrix(this.weatherSnow, camX + baseX * spanX + sway, yOff, z, 0, 0, 0, 1, 1, 1);
      } else if (weather === 'leaves') {
        const yOff = ((baseY - t * 1.8) % spanY + spanY) % spanY - 1.0;
        const xOff = (((baseX * spanX - t * 1.9) % spanX) + spanX * 1.5) % spanX - spanX * 0.5;
        const rot = reducedMotion ? 0.4 : t * 2.2 + i;
        pushMatrix(this.weatherLeaves, camX + xOff, yOff, z, rot * 0.5, rot, rot * 0.7, 1, 1, 1);
      } else {
        // fireflies
        const bobX = reducedMotion ? 0 : Math.cos(t * 1.1 + i * 1.4) * 0.4;
        const bobY = reducedMotion ? 0 : Math.sin(t * 1.5 + i * 1.9) * 0.35;
        const pulse = reducedMotion ? 0.9 : 0.65 + 0.45 * Math.sin(t * 2.6 + i * 2.1);
        pushMatrix(
          this.weatherFireflies,
          camX + baseX * spanX + bobX,
          0.6 + (baseY % (WORLD_H - 1.2)) + bobY,
          z,
          0,
          0,
          0,
          pulse,
          pulse,
          1,
        );
      }
    }
  }

  /** Count visible draw calls and rendered triangles across the scene graph (matches WebGL render counts). */
  measureFrameStats(): FlightFrameRenderStats {
    let drawCalls = 0;
    let triangles = 0;
    const visit = (obj: { visible: boolean; children: { visible: boolean; children: unknown[] }[] }) => {
      if (!obj.visible) return;
      const m = obj as unknown as Mesh;
      if (m.isMesh) {
        const inst = obj as unknown as InstancedMesh;
        const instances = inst.isInstancedMesh ? inst.count : 1;
        if (instances > 0) {
          drawCalls += 1;
          const idx = m.geometry.getIndex();
          const pos = m.geometry.getAttribute('position');
          const verts = idx ? idx.count : pos ? pos.count : 0;
          triangles += Math.floor(verts / 3) * instances;
        }
      }
      for (let i = 0; i < obj.children.length; i++) {
        visit(obj.children[i] as typeof obj);
      }
    };
    visit(this.scene as unknown as { visible: boolean; children: { visible: boolean; children: unknown[] }[] });
    return { drawCalls, triangles };
  }

  render(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  /** Free every geometry, instanced mesh buffer, rider rig, extension slot, and scene material created here. */
  dispose(): void {
    this.rider.dispose();
    this.companion.dispose();
    this.effects.dispose();
    this.rings.dispose();
    disposeScene(this.scene, [...this.ownedGeometries, ...this.skyGeometries]);
    this.materials.dispose();
    this.ownedGeometries.length = 0;
    this.skyGeometries.length = 0;
    this.allBatches.length = 0;
  }
}
