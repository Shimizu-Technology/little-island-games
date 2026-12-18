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
  BufferGeometry,
  type Material,
  type WebGLRenderer,
} from 'three';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { WorldId } from '../../../types';
import { createMaterials, inflate, type SceneMaterials } from '../../../kit3d/paint';
import { disposeScene } from '../../../kit3d/scene';
import { createEmptyCompanionSlot, type FlightCompanionExtra, type FlightCompanionSlot } from './companion';
import { createEmptyEffectsSlot, type FlightEffectsExtra, type FlightEffectsSlot } from './effects';
import type {
  FlightFruitData,
  FlightRiderPlacement,
  FlightSceneFrame,
  FlightSlot,
  FlightSlotContext,
  FlightWindData,
} from './frame';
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
  celestialOrbGeometry,
  FLIGHT_INK_THICKNESS,
  goldenFruitGeometry,
  nightStarGeometry,
  skyGradientPlane,
  trailFruitGeometry,
  TRUNK_VARIANTS,
  weatherFireflyGeometry,
  weatherLeafGeometry,
  weatherRainGeometry,
  weatherSnowGeometry,
  windRibbonGeometry,
  windStillArrowGeometry,
} from './pieces';
import { createEmptyRingsSlot, type FlightRingsExtra, type FlightRingsSlot } from './rings';
import {
  applyFlightCamera,
  CAMERA_FAR,
  CAMERA_NEAR,
  CAMERA_Z,
  cameraWorldXForFlight,
  createFlightViewScratch,
  flightNoseAngleDeg,
  flightView,
  HOVER_SETTLE_SECONDS,
  LIFT_PITCH_RISE_SECONDS,
  visibleFlightXBounds,
  WORLD_H,
  type FlightView,
  type MutableFlightView,
  type VisibleFlightXBounds,
} from './view';

export type FlightFrameRenderStats = {
  readonly drawCalls: number;
  readonly triangles: number;
};

export type FlightWorldOptions = {
  readonly atmosphere?: Atmosphere;
  readonly gliderDesign?: GliderDesign;
  readonly companion?: (materials: SceneMaterials) => FlightCompanionSlot;
  readonly effects?: (materials: SceneMaterials, rider: FlightRiderRig) => FlightEffectsSlot;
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

/** Pool capacities sized from what can be on screen on the widest screen, with headroom. */
export const FLIGHT_POOL_CAPACITIES = {
  /** Up to 24 visible trees, two halves each, all of one trunk variant at worst. */
  trunkHalvesPerVariant: 48,
  crowns: 24,
  goldenFruit: 24,
  /** 24 gaps x 5 trail fruit + headroom. */
  trailFruit: 140,
  cloudsPerVariant: 32,
  floorPerVariant: 32,
  farTreesPerVariant: 32,
  ridgesPerLayer: 16,
  stars: 24,
  windStreaks: 18,
  windStillArrows: 4,
  weatherParticles: 36,
  /** Broken-trail fruit being faded at once. */
  fadingFruit: 64,
} as const;

/** A broken trail fades over this long, then isn't drawn. */
export const TRAIL_FADE_SECONDS = 0.4;

/** Sun and moon: on-screen place and size, above the highest golden fruit and away from the Islander. */
export const ORB_CENTRE_Y_H = 0.905;
export const ORB_CORE_RADIUS_H = 0.045;
export const ORB_SCREEN_X_PORTRAIT = 0.74;
export const ORB_SCREEN_X_LANDSCAPE = 0.78;

/** Wind streaks stay out of this band around the rider (world units behind and ahead of the oval centre): the rider reaches 1.2 behind and 1.0 ahead, a full-size ribbon 0.37 sideways. */
export const WIND_KEEP_OUT_BEHIND = 1.75;
export const WIND_KEEP_OUT_AHEAD = 1.55;
/** Wind streaks sit behind the rider plane (the glider reaches z = +-0.66). */
export const WIND_STREAK_Z = -1.4;

const IS_DEV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== undefined && process.env.NODE_ENV !== 'production');

const _pos = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler(0, 0, 0, 'XYZ');
const _scale = new Vector3(1, 1, 1);
const _mat = new Matrix4();

const SKY_Z = -140;
const ORB_Z = -132;
const STARS_Z = -128;
const RIDGE_FAR_Z = -85;
const RIDGE_NEAR_Z = -58;
const FAR_TREE_FAR_Z = -48;
const FAR_TREE_NEAR_Z = -34;
const CLOUD_FRONT_Z = -3.2;
const CLOUD_BACK_Z = -10.5;
const FLOOR_FRONT_Z = 0.65;
const FLOOR_BACK_Z = -4.2;
const CROWN_Z = -0.9;

/** Deterministic unsigned integer hash for scenery placement without Math.random. */
function hashInt(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function smooth01(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
}

function positiveMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}

function makeBatch(name: string, scene: Scene, geo: BufferGeometry, mat: Material, capacity: number, renderOrder = 0): InstancedBatch {
  const mesh = new InstancedMesh(geo, mat, capacity);
  mesh.name = name;
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  scene.add(mesh);
  return { name, mesh, capacity, count: 0, overflowWarned: false };
}

function pushMatrix(batch: InstancedBatch, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): void {
  if (batch.count >= batch.capacity) {
    if (IS_DEV && !batch.overflowWarned) {
      batch.overflowWarned = true;
      console.warn(`[FlightWorld] Pool "${batch.name}" overflowed capacity ${batch.capacity}; increase pool sizing.`);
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

function pushOutlined(batch: OutlinedBatch, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): void {
  pushMatrix(batch.lit, x, y, z, rx, ry, rz, sx, sy, sz);
  pushMatrix(batch.ink, x, y, z, rx, ry, rz, sx, sy, sz);
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/**
 * Fruit Bat Flight's 3D scene on the shared kit: a flat side view (`curved: false`), instanced scenery
 * chosen by the world's look, the child's Islander on a swappable woven leaf glider, every Home sky and
 * weather, and slots for Tavi, effects and Number Canopy rings. No allocation per frame; dispose frees all.
 */
export class FlightWorld {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(15, 390 / 844, CAMERA_NEAR, CAMERA_FAR);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  readonly rider: FlightRiderRig;
  readonly companion: FlightCompanionSlot;
  readonly effects: FlightEffectsSlot;
  readonly rings: FlightRingsSlot;

  worldId: WorldId;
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
  private readonly farTreesA: InstancedBatch;
  private readonly farTreesB: InstancedBatch;
  private readonly cloudsA: InstancedBatch;
  private readonly cloudsB: InstancedBatch;
  private readonly floorA: InstancedBatch;
  private readonly floorB: InstancedBatch;
  private readonly trunks: OutlinedBatch[] = [];
  private readonly crowns: InstancedBatch;
  private readonly goldenFruit: OutlinedBatch;
  private readonly trailFruit: OutlinedBatch;
  private readonly windStreaks: InstancedBatch;
  private readonly windStillArrows: InstancedBatch;
  private readonly weatherLeaves: InstancedBatch;
  private readonly weatherSnow: InstancedBatch;
  private readonly weatherRain: InstancedBatch;
  private readonly weatherFireflies: InstancedBatch;

  /** Geometry owned for the life of the scene (fruit, stars, weather). */
  private readonly fixedGeometries: BufferGeometry[] = [];
  /** Geometry chosen by the world's look (trunks, crowns, leaf floor, wind). */
  private readonly worldGeometries: BufferGeometry[] = [];
  /** Geometry tinted by the Home sky (sky, orb, hills, far trees, clouds). */
  private readonly skyGeometries: BufferGeometry[] = [];
  private readonly allBatches: InstancedBatch[] = [];

  private readonly viewScratch: MutableFlightView = createFlightViewScratch();
  private readonly xBoundsScratch: VisibleFlightXBounds = { minX: 0, maxX: 0 };
  private readonly riderPoseScratch: FlightRiderPoseInput = {
    worldX: 0,
    worldY: 0,
    secondsSinceLift: 0,
    hovering: true,
    fromAngleDeg: 0,
    noseDeg: 0,
    hoverBlend: 1,
    clock: 0,
    reducedMotion: false,
    visible: true,
  };
  private readonly riderPlacement: Mutable<FlightRiderPlacement> = {
    x: 0,
    y: 0.5,
    worldX: 0,
    worldY: 5,
    noseDeg: 0,
    hoverBlend: 1,
    hovering: true,
    visible: true,
    protected: false,
  };
  private readonly companionContext: Mutable<FlightSlotContext<FlightCompanionExtra>>;
  private readonly effectsContext: Mutable<FlightSlotContext<FlightEffectsExtra>>;
  private readonly ringsContext: Mutable<FlightSlotContext<FlightRingsExtra>>;

  // Nose, take-off and hover easing.
  private hasUpdated = false;
  private prevClock = 0;
  private prevSecondsSinceLift = 0;
  private prevHovering = true;
  private liftStartAngleDeg = 0;
  private transitionFromDeg = 0;
  private transitionClock = -1e9;
  private currentNoseAngleDeg = 0;
  private hoverBlend = 1;

  // Broken-trail fades, keyed by the fruit's own x.
  private readonly fadeKeys = new Float64Array(FLIGHT_POOL_CAPACITIES.fadingFruit);
  private readonly fadeStarts = new Float64Array(FLIGHT_POOL_CAPACITIES.fadingFruit);
  private fadeCount = 0;
  private fadeNext = 0;

  // Wind streaks: running offset and eased presence, so nothing ever jumps.
  private windOffset = 0;
  private windPresence = 0;
  private windExtraPresence = 0;
  private windShownDirection: 1 | -1 = 1;

  constructor(worldId: WorldId, islanderLook: IslanderLook, options: FlightWorldOptions = {}) {
    this.worldId = worldId;
    this.atmosphere = options.atmosphere ?? defaultAtmosphere;
    this.look = resolveFlightLook(worldId, this.atmosphere);
    const S = this.look.sky;
    const mats = this.materials;

    this.scene.background = new Color(S.skyHorizon);
    this.scene.fog = new Fog(S.fogColor, 68, 175);
    this.hemiLight = new HemisphereLight(S.hemiSky, S.hemiGround, S.hemiIntensity);
    this.ambientLight = new AmbientLight('#FFFFFF', S.ambientIntensity);
    this.sunLight = new DirectionalLight(S.sunColor, S.sunIntensity);
    // Sun from front-left-above so faces, gliders, trunks and fruit read with depth.
    this.sunLight.position.set(-12, 16, 22);
    this.scene.add(this.hemiLight, this.ambientLight, this.sunLight);

    const track = (b: InstancedBatch) => {
      this.allBatches.push(b);
      return b;
    };
    const outlinedBatch = (name: string, litMat: Material, capacity: number, renderOrder = 0): OutlinedBatch => {
      const lit = track(makeBatch(`${name}.lit`, this.scene, placeholder(), litMat, capacity, renderOrder));
      const ink = track(makeBatch(`${name}.ink`, this.scene, placeholder(), mats.ink, capacity, renderOrder));
      return { lit, ink };
    };
    // Every batch gets its real shape from the world's look right after; this empty one stands in.
    const empty = new BufferGeometry();
    this.fixedGeometries.push(empty);
    const placeholder = () => empty;

    // Sky, sun or moon, stars.
    this.skyMesh = new Mesh(placeholder(), mats.glowFlat);
    this.skyMesh.renderOrder = -20;
    this.skyMesh.frustumCulled = false;
    this.orbMesh = new Mesh(placeholder(), mats.glowFlat);
    this.orbMesh.renderOrder = -19;
    this.orbMesh.frustumCulled = false;
    this.scene.add(this.skyMesh, this.orbMesh);
    const starGeo = nightStarGeometry();
    this.fixedGeometries.push(starGeo);
    this.starBatch = track(makeBatch('stars', this.scene, starGeo, mats.glowFlat, FLIGHT_POOL_CAPACITIES.stars, -18));

    // Distant layers (unlit, painted top to haze) and clouds.
    this.ridgeFar = track(makeBatch('ridgeFar', this.scene, placeholder(), mats.glowFlat, FLIGHT_POOL_CAPACITIES.ridgesPerLayer, -15));
    this.ridgeNear = track(makeBatch('ridgeNear', this.scene, placeholder(), mats.glowFlat, FLIGHT_POOL_CAPACITIES.ridgesPerLayer, -14));
    this.farTreesA = track(makeBatch('farTreesA', this.scene, placeholder(), mats.glowFlat, FLIGHT_POOL_CAPACITIES.farTreesPerVariant, -10));
    this.farTreesB = track(makeBatch('farTreesB', this.scene, placeholder(), mats.glowFlat, FLIGHT_POOL_CAPACITIES.farTreesPerVariant, -10));
    this.cloudsA = track(makeBatch('cloudsA', this.scene, placeholder(), mats.glowFlat, FLIGHT_POOL_CAPACITIES.cloudsPerVariant, -4));
    this.cloudsB = track(makeBatch('cloudsB', this.scene, placeholder(), mats.glowFlat, FLIGHT_POOL_CAPACITIES.cloudsPerVariant, -4));

    // Soft leaf floor, playfield trees and their crowns.
    this.floorA = track(makeBatch('floorA', this.scene, placeholder(), mats.lit, FLIGHT_POOL_CAPACITIES.floorPerVariant, -3));
    this.floorB = track(makeBatch('floorB', this.scene, placeholder(), mats.lit, FLIGHT_POOL_CAPACITIES.floorPerVariant, -3));
    for (let v = 0; v < TRUNK_VARIANTS; v++) {
      this.trunks.push(outlinedBatch(`trunk${v}`, mats.lit, FLIGHT_POOL_CAPACITIES.trunkHalvesPerVariant));
    }
    this.crowns = track(makeBatch('crowns', this.scene, placeholder(), mats.lit, FLIGHT_POOL_CAPACITIES.crowns, -2));

    // Fruit: golden mango and coral star berries (fixed shapes, every world).
    this.goldenFruit = outlinedBatch('goldenFruit', mats.gold, FLIGHT_POOL_CAPACITIES.goldenFruit);
    this.trailFruit = outlinedBatch('trailFruit', mats.lit, FLIGHT_POOL_CAPACITIES.trailFruit);
    this.setFixedOutlined(this.goldenFruit, goldenFruitGeometry(), 0.01);
    this.setFixedOutlined(this.trailFruit, trailFruitGeometry(), 0.02);

    // Wind ribbons and the Reduce Motion still arrow.
    this.windStreaks = track(makeBatch('windStreaks', this.scene, placeholder(), mats.glow, FLIGHT_POOL_CAPACITIES.windStreaks, 5));
    this.windStillArrows = track(makeBatch('windStillArrows', this.scene, placeholder(), mats.glow, FLIGHT_POOL_CAPACITIES.windStillArrows, 6));

    // Home weather.
    const weather = [weatherLeafGeometry(), weatherSnowGeometry(), weatherRainGeometry(), weatherFireflyGeometry()];
    this.fixedGeometries.push(...weather);
    this.weatherLeaves = track(makeBatch('weatherLeaves', this.scene, weather[0], mats.lit, FLIGHT_POOL_CAPACITIES.weatherParticles, 4));
    this.weatherSnow = track(makeBatch('weatherSnow', this.scene, weather[1], mats.glow, FLIGHT_POOL_CAPACITIES.weatherParticles, 4));
    this.weatherRain = track(makeBatch('weatherRain', this.scene, weather[2], mats.glow, FLIGHT_POOL_CAPACITIES.weatherParticles, 4));
    this.weatherFireflies = track(makeBatch('weatherFireflies', this.scene, weather[3], mats.glow, FLIGHT_POOL_CAPACITIES.weatherParticles, 4));

    this.buildWorldGeometry();
    this.buildSkyGeometry();
    this.applyLights();

    this.rider = buildFlightRider(islanderLook, mats, options.gliderDesign ?? DEFAULT_GLIDER_DESIGN);
    this.scene.add(this.rider.root);

    this.companion = (options.companion ?? createEmptyCompanionSlot)(mats);
    this.effects = (options.effects ?? createEmptyEffectsSlot)(mats, this.rider);
    this.rings = (options.rings ?? createEmptyRingsSlot)(mats);
    this.scene.add(this.companion.root, this.effects.root, this.rings.root);

    const context = <E>(): Mutable<FlightSlotContext<E>> => ({
      frame: undefined as unknown as FlightSceneFrame,
      view: this.viewScratch,
      rider: this.riderPlacement,
      step: 0,
      extra: undefined,
    });
    this.companionContext = context<FlightCompanionExtra>();
    this.effectsContext = context<FlightEffectsExtra>();
    this.ringsContext = context<FlightRingsExtra>();
  }

  /** Current view computed on the last update. */
  get currentView(): FlightView {
    return this.viewScratch;
  }

  /** Nose angle (degrees) the glider was drawn at on the last update. */
  get noseAngleDeg(): number {
    return this.currentNoseAngleDeg;
  }

  /** Where the rider was drawn on the last update. */
  get riderPlacementNow(): FlightRiderPlacement {
    return this.riderPlacement;
  }

  /** Swap the glider design without touching the Islander rig (hook for p2.09). */
  setGliderDesign(design: GliderDesign): void {
    this.rider.setGliderDesign(design);
  }

  /** Change world during a flight: scenery shapes and colours come from the new look; the old are freed. */
  setWorld(worldId: WorldId): void {
    if (worldId === this.worldId) return;
    this.worldId = worldId;
    this.look = resolveFlightLook(worldId, this.atmosphere);
    this.buildWorldGeometry();
    this.buildSkyGeometry();
    this.applyLights();
  }

  /** Change Home sky and weather; sky-tinted geometry is rebuilt only when the time of day changes. */
  setAtmosphere(next: Atmosphere): void {
    const timeChanged = next.timeOfDay !== this.atmosphere.timeOfDay;
    this.atmosphere = next;
    this.look = resolveFlightLook(this.worldId, next);
    if (!timeChanged) return;
    this.buildSkyGeometry();
    this.applyLights();
  }

  private setFixedOutlined(batch: OutlinedBatch, geo: BufferGeometry, ink: number): void {
    const inkGeo = inflate(geo, ink);
    this.fixedGeometries.push(geo, inkGeo);
    batch.lit.mesh.geometry = geo;
    batch.ink.mesh.geometry = inkGeo;
  }

  private buildWorldGeometry(): void {
    for (const g of this.worldGeometries) g.dispose();
    this.worldGeometries.length = 0;
    const L = this.look;
    const own = (g: BufferGeometry) => {
      this.worldGeometries.push(g);
      return g;
    };
    const sharedInk = L.scenery.trunkInk ? own(L.scenery.trunkInk()) : null;
    for (let v = 0; v < this.trunks.length; v++) {
      const geo = own(L.scenery.trunk(L, v));
      this.trunks[v].lit.mesh.geometry = geo;
      this.trunks[v].ink.mesh.geometry = sharedInk ?? own(inflate(geo, FLIGHT_INK_THICKNESS));
    }
    this.crowns.mesh.geometry = own(L.scenery.crown ? L.scenery.crown(L) : new BufferGeometry());
    this.floorA.mesh.geometry = own(L.scenery.floor(L, 0));
    this.floorB.mesh.geometry = own(L.scenery.floor(L, 1));
    this.windStreaks.mesh.geometry = own(windRibbonGeometry(L, 0));
    this.windStillArrows.mesh.geometry = own(windStillArrowGeometry(L));
  }

  private buildSkyGeometry(): void {
    for (const g of this.skyGeometries) g.dispose();
    this.skyGeometries.length = 0;
    const S = this.look.sky;
    const sc = this.look.scenery;
    const own = (g: BufferGeometry) => {
      this.skyGeometries.push(g);
      return g;
    };
    this.skyMesh.geometry = own(skyGradientPlane(S));
    this.orbMesh.geometry = own(celestialOrbGeometry(S));
    this.ridgeFar.mesh.geometry = own(sc.farHill(S));
    this.ridgeNear.mesh.geometry = own(sc.nearHill(S));
    this.farTreesA.mesh.geometry = own(sc.farTree(S, 0));
    this.farTreesB.mesh.geometry = own(sc.farTree(S, 1));
    this.cloudsA.mesh.geometry = own(sc.cloud(S, 0));
    this.cloudsB.mesh.geometry = own(sc.cloud(S, 1));
  }

  private applyLights(): void {
    const S = this.look.sky;
    (this.scene.background as Color).set(S.skyHorizon);
    (this.scene.fog as Fog).color.set(S.fogColor);
    this.hemiLight.color.set(S.hemiSky);
    this.hemiLight.groundColor.set(S.hemiGround);
    this.hemiLight.intensity = S.hemiIntensity;
    this.ambientLight.intensity = S.ambientIntensity;
    this.sunLight.color.set(S.sunColor);
    this.sunLight.intensity = S.sunIntensity;
  }

  /** Lay out the forest, the rider, fruit, wind, weather and slots for one frame. `dt` is the step. */
  update(frame: FlightSceneFrame, dt = 1 / 60): void {
    if (frame.atmosphere && (frame.atmosphere.timeOfDay !== this.atmosphere.timeOfDay || frame.atmosphere.weather !== this.atmosphere.weather)) {
      this.setAtmosphere(frame.atmosphere);
    }
    const step = Math.max(0, Math.min(0.1, dt));
    const clock = frame.clock;
    if (this.hasUpdated && clock < this.prevClock) this.resetMotionState();

    const view = flightView(frame.width, frame.height, this.viewScratch, frame.clearTop ?? 0);
    const islanderX = frame.islander.x;
    applyFlightCamera(this.camera, view, islanderX);
    const camX = cameraWorldXForFlight(view, islanderX);

    for (let i = 0; i < this.allBatches.length; i++) this.allBatches[i].count = 0;

    this.placeSky(frame, view, camX);
    this.placeParallaxLayer(this.ridgeFar, camX, view.visibleWorldWidth, RIDGE_FAR_Z, 0.12, 15.5, -2.2, 101);
    this.placeParallaxLayer(this.ridgeNear, camX, view.visibleWorldWidth, RIDGE_NEAR_Z, 0.22, 12.5, -2.6, 211);
    this.placeFarTrees(camX, view.visibleWorldWidth, FAR_TREE_FAR_Z, 0.3, 6.2, 1.05, 307);
    this.placeFarTrees(camX, view.visibleWorldWidth, FAR_TREE_NEAR_Z, 0.48, 5.4, 0.88, 419);
    const cloudDrift = frame.reducedMotion ? 0 : clock * 0.45;
    this.placeClouds(camX, view.visibleWorldWidth, CLOUD_BACK_Z, 0.32, 4.6, WORLD_H + 1.05, cloudDrift * 0.6, 521);
    this.placeClouds(camX, view.visibleWorldWidth, CLOUD_FRONT_Z, 0.78, 3.8, WORLD_H + 0.52, cloudDrift, 613);
    this.placeFloor(camX, view.visibleWorldWidth, FLOOR_BACK_Z, 0.82, 2.5, -0.25, 709);
    this.placeFloor(camX, view.visibleWorldWidth, FLOOR_FRONT_Z, 1, 2.15, 0, 811);

    const bounds = visibleFlightXBounds(view, islanderX, 0.24, this.xBoundsScratch);
    this.placeTrees(frame, bounds);
    this.placeFruit(frame, bounds);

    // Rider: eased nose, eased hover, then the pose.
    this.updateNose(frame, step);
    const rp = this.riderPoseScratch;
    rp.worldX = islanderX * WORLD_H;
    rp.worldY = frame.islander.y * WORLD_H;
    rp.secondsSinceLift = frame.islander.secondsSinceLift;
    rp.hovering = frame.islander.hovering;
    rp.fromAngleDeg = this.liftStartAngleDeg;
    rp.noseDeg = this.currentNoseAngleDeg;
    rp.hoverBlend = this.hoverBlend;
    rp.clock = clock;
    rp.reducedMotion = frame.reducedMotion;
    rp.visible = frame.islander.visible ?? true;
    poseFlightRider(this.rider, rp);

    const placement = this.riderPlacement;
    placement.x = islanderX;
    placement.y = frame.islander.y;
    placement.worldX = this.rider.root.position.x;
    placement.worldY = this.rider.root.position.y;
    placement.noseDeg = this.currentNoseAngleDeg;
    placement.hoverBlend = this.hoverBlend;
    placement.hovering = frame.islander.hovering;
    placement.visible = rp.visible ?? true;
    placement.protected = frame.islander.protected ?? false;

    this.placeWind(frame.wind ?? null, camX, view, placement.worldX, frame.reducedMotion, step);
    if (this.atmosphere.weather !== 'clear') this.placeWeather(this.atmosphere.weather, camX, view.visibleWorldWidth, clock, frame.reducedMotion);

    for (let i = 0; i < this.allBatches.length; i++) {
      const batch = this.allBatches[i];
      batch.mesh.count = batch.count;
      batch.mesh.visible = batch.count > 0;
      batch.mesh.boundingSphere = null;
      batch.mesh.boundingBox = null;
      if (batch.count > 0) batch.mesh.instanceMatrix.needsUpdate = true;
    }

    this.stepSlot(this.companion, this.companionContext, frame, step, frame.companion);
    this.stepSlot(this.effects, this.effectsContext, frame, step, frame.effects);
    this.stepSlot(this.rings, this.ringsContext, frame, step, frame.rings);

    this.prevClock = clock;
    this.hasUpdated = true;
    this.scene.updateMatrixWorld(true);
  }

  private stepSlot<E>(slot: FlightSlot<E>, ctx: Mutable<FlightSlotContext<E>>, frame: FlightSceneFrame, step: number, extra: E | undefined): void {
    ctx.frame = frame;
    ctx.view = this.viewScratch;
    ctx.rider = this.riderPlacement;
    ctx.step = step;
    ctx.extra = extra;
    slot.update(ctx);
  }

  private resetMotionState(): void {
    this.hasUpdated = false;
    this.fadeCount = 0;
    this.fadeNext = 0;
    this.windOffset = 0;
    this.windPresence = 0;
    this.windExtraPresence = 0;
    this.transitionClock = -1e9;
  }

  private updateNose(frame: FlightSceneFrame, step: number): void {
    const { hovering, secondsSinceLift } = frame.islander;
    const clock = frame.clock;
    if (!this.hasUpdated) {
      this.liftStartAngleDeg = 0;
      this.currentNoseAngleDeg = flightNoseAngleDeg(secondsSinceLift, hovering, 0);
      this.hoverBlend = hovering ? 1 : 0;
      this.prevHovering = hovering;
      this.prevSecondsSinceLift = secondsSinceLift;
      return;
    }
    const was = this.currentNoseAngleDeg;
    let target: number;
    if (hovering) {
      if (!this.prevHovering) {
        // Hover starts: settle level over a few frames from wherever the nose was.
        this.transitionFromDeg = was;
        this.transitionClock = clock;
      }
      target = 0;
    } else {
      if (this.prevHovering) {
        this.liftStartAngleDeg = was;
        // Taking off on a fresh tap rises from the current angle along the lift curve; otherwise blend in.
        if (secondsSinceLift >= LIFT_PITCH_RISE_SECONDS) {
          this.transitionFromDeg = was;
          this.transitionClock = clock;
        } else {
          this.transitionClock = -1e9;
        }
      } else if (secondsSinceLift < this.prevSecondsSinceLift) {
        this.liftStartAngleDeg = was;
        this.transitionClock = -1e9;
      }
      target = flightNoseAngleDeg(secondsSinceLift, false, this.liftStartAngleDeg);
    }
    const u = (clock - this.transitionClock) / HOVER_SETTLE_SECONDS;
    this.currentNoseAngleDeg = u < 1 ? this.transitionFromDeg + (target - this.transitionFromDeg) * smooth01(u) : target;

    // Hover bob and pose blend ease in and out (about 0.1 s), so take-off never jumps.
    const goal = hovering ? 1 : 0;
    this.hoverBlend += (goal - this.hoverBlend) * (1 - Math.exp(-step / 0.06));
    if (Math.abs(goal - this.hoverBlend) < 1e-3) this.hoverBlend = goal;
    this.prevHovering = hovering;
    this.prevSecondsSinceLift = secondsSinceLift;
  }

  private placeSky(frame: FlightSceneFrame, view: FlightView, camX: number): void {
    this.skyMesh.position.set(camX, view.cameraY, SKY_Z);
    // Sun or moon: fixed on screen above the highest golden fruit and well ahead of the Islander.
    const k = (CAMERA_Z - ORB_Z) / CAMERA_Z;
    const sx = view.landscape ? ORB_SCREEN_X_LANDSCAPE : ORB_SCREEN_X_PORTRAIT;
    const x0 = camX + (sx - 0.5) * view.visibleWorldWidth;
    const y0 = ORB_CENTRE_Y_H * WORLD_H;
    this.orbMesh.position.set(camX + (x0 - camX) * k, view.cameraY + (y0 - view.cameraY) * k, ORB_Z);
    const r = ORB_CORE_RADIUS_H * WORLD_H * k;
    this.orbMesh.scale.set(r, r, 1);

    if (this.look.sky.stars) {
      const starSpanX = view.visibleWorldWidth * ((CAMERA_Z - STARS_Z) / CAMERA_Z) * 1.05;
      for (let i = 0; i < FLIGHT_POOL_CAPACITIES.stars; i++) {
        const h = hashInt(i * 97 + 13);
        const fx = (h & 0xff) / 255 - 0.5;
        const fy = ((h >>> 8) & 0xff) / 255;
        const twinkle = frame.reducedMotion ? 0.9 : 0.65 + 0.45 * Math.sin(frame.clock * 1.9 + i * 1.7);
        const sz = (i % 3 === 0 ? 1.15 : 0.72) * twinkle;
        pushMatrix(this.starBatch, camX + fx * starSpanX, WORLD_H * 0.35 + fy * WORLD_H * 1.15, STARS_Z, 0, 0, 0, sz, sz, 1);
      }
    }
  }

  private placeTrees(frame: FlightSceneFrame, bounds: VisibleFlightXBounds): void {
    for (let i = 0; i < frame.trees.length; i++) {
      const t = frame.trees[i];
      if (t.x + t.width < bounds.minX || t.x - t.width > bounds.maxX) continue;
      const wx = t.x * WORLD_H;
      const w = t.width * WORLD_H;
      const halfOpen = t.openingHeight * 0.5 * WORLD_H;
      const lowerEdgeY = t.openingY * WORLD_H - halfOpen;
      const upperEdgeY = t.openingY * WORLD_H + halfOpen;
      // Each tree keeps its own look from its x: a trunk shape and a turn about its axis (same width).
      const h = hashInt(Math.round(t.x * 4096));
      const batch = this.trunks[h % this.trunks.length];
      const yawLow = ((h >>> 8) & 0xff) / 255 * Math.PI * 2;
      const yawHigh = ((h >>> 16) & 0xff) / 255 * Math.PI * 2;
      pushOutlined(batch, wx, lowerEdgeY, 0, 0, yawLow, 0, w, 1, w);
      pushOutlined(batch, wx, upperEdgeY, 0, 0, yawHigh, Math.PI, w, 1, w);
      if (this.look.scenery.crown) {
        const s = (t.width / 0.075) * (0.9 + ((h >>> 24) & 0x3f) / 63 * 0.2);
        // Never shorter than built: on a tall phone the canopy has to reach the top of the screen.
        pushMatrix(this.crowns, wx, WORLD_H, CROWN_Z, 0, ((h >>> 30) - 1.5) * 0.16, 0, s, Math.max(1, s), s);
      }
    }
  }

  private fadeStart(key: number, clock: number): number {
    for (let i = 0; i < this.fadeCount; i++) {
      if (this.fadeKeys[i] === key) return this.fadeStarts[i];
    }
    const slot = this.fadeCount < this.fadeKeys.length ? this.fadeCount++ : (this.fadeNext++ % this.fadeKeys.length);
    this.fadeKeys[slot] = key;
    this.fadeStarts[slot] = clock;
    return clock;
  }

  /** Whole again (a new try on the same flight): the next fade starts from the beginning. */
  private forgetFade(key: number): void {
    for (let i = 0; i < this.fadeCount; i++) {
      if (this.fadeKeys[i] !== key) continue;
      this.fadeCount--;
      this.fadeKeys[i] = this.fadeKeys[this.fadeCount];
      this.fadeStarts[i] = this.fadeStarts[this.fadeCount];
      return;
    }
  }

  private placeFruit(frame: FlightSceneFrame, bounds: VisibleFlightXBounds): void {
    const clock = frame.clock;
    for (let i = 0; i < frame.fruit.length; i++) {
      const f: FlightFruitData = frame.fruit[i];
      if (f.taken) continue;
      if (!f.fading) this.forgetFade(f.x);
      if (f.x < bounds.minX || f.x > bounds.maxX) continue;
      let scale = 1;
      let sink = 0;
      if (f.fading) {
        const u = (clock - this.fadeStart(f.x, clock)) / TRAIL_FADE_SECONDS;
        if (u >= 1) continue;
        scale = 1 - smooth01(u);
        sink = u * 0.18;
        if (scale < 0.02) continue;
      }
      // Phase from the fruit's own x, so nothing twitches when the list gets shorter.
      const phase = clock * 3.2 + f.x * 9.7;
      const bob = frame.reducedMotion ? 0 : Math.sin(phase) * 0.08;
      const fx = f.x * WORLD_H;
      const fy = f.y * WORLD_H + bob - sink;
      if (f.kind === 'golden') {
        const rock = frame.reducedMotion ? 0.15 : Math.sin(phase * 0.75) * 0.38;
        pushOutlined(this.goldenFruit, fx, fy, 0, 0, rock, 0, scale, scale, scale);
      } else {
        const spin = frame.reducedMotion ? 0 : Math.sin(phase * 0.9) * 0.25;
        pushOutlined(this.trailFruit, fx, fy, 0, 0, 0, spin, scale, scale, scale);
      }
    }
  }

  private placeParallaxLayer(batch: InstancedBatch, camX: number, visibleWorldWidth: number, z: number, parallax: number, spacing: number, baseY: number, salt: number): void {
    const depthRatio = (CAMERA_Z - z) / CAMERA_Z;
    const halfSpan = visibleWorldWidth * 0.5 * depthRatio + spacing * 1.2;
    const scrollX = camX * parallax;
    const minSlot = Math.floor((scrollX - halfSpan) / spacing);
    const maxSlot = Math.ceil((scrollX + halfSpan) / spacing);
    for (let slot = minSlot; slot <= maxSlot; slot++) {
      const h = hashInt(slot * 73 + salt);
      const sx = 0.85 + ((h & 0x3f) / 63) * 0.45;
      const sy = 0.78 + (((h >>> 6) & 0x3f) / 63) * 0.4;
      pushMatrix(batch, camX + (slot * spacing - scrollX), baseY, z + (slot & 1) * 1.5, 0, 0, 0, sx, sy, 1);
    }
  }

  private placeFarTrees(camX: number, visibleWorldWidth: number, z: number, parallax: number, spacing: number, baseScale: number, salt: number): void {
    const depthRatio = (CAMERA_Z - z) / CAMERA_Z;
    const halfSpan = visibleWorldWidth * 0.5 * depthRatio + spacing;
    const scrollX = camX * parallax;
    const minSlot = Math.floor((scrollX - halfSpan) / spacing);
    const maxSlot = Math.ceil((scrollX + halfSpan) / spacing);
    for (let slot = minSlot; slot <= maxSlot; slot++) {
      const h = hashInt(slot * 131 + salt);
      if (h % 5 === 0) continue;
      const jitter = (((h >>> 3) & 0x1f) / 31 - 0.5) * spacing * 0.42;
      const sc = baseScale * (0.82 + (((h >>> 8) & 0x1f) / 31) * 0.36);
      const batch = (h & 1) === 0 ? this.farTreesA : this.farTreesB;
      // Flat silhouettes face the camera; no turn.
      pushMatrix(batch, camX + (slot * spacing + jitter - scrollX), -1.2, z, 0, 0, 0, sc, sc, sc);
    }
  }

  private placeClouds(camX: number, visibleWorldWidth: number, z: number, parallax: number, spacing: number, baseY: number, driftX: number, salt: number): void {
    const depthRatio = (CAMERA_Z - z) / CAMERA_Z;
    const halfSpan = visibleWorldWidth * 0.5 * depthRatio + spacing;
    const scrollX = camX * parallax + driftX;
    const minSlot = Math.floor((scrollX - halfSpan) / spacing);
    const maxSlot = Math.ceil((scrollX + halfSpan) / spacing);
    for (let slot = minSlot; slot <= maxSlot; slot++) {
      const h = hashInt(slot * 89 + salt);
      const jitterX = (((h >>> 2) & 0x1f) / 31 - 0.5) * spacing * 0.3;
      const jitterY = (((h >>> 7) & 0x1f) / 31) * 0.65;
      const sc = 0.88 + (((h >>> 12) & 0x1f) / 31) * 0.34;
      const batch = (h & 1) === 0 ? this.cloudsA : this.cloudsB;
      pushMatrix(batch, camX + (slot * spacing + jitterX - scrollX), baseY + jitterY, z, 0, 0, 0, sc, sc, sc);
    }
  }

  private placeFloor(camX: number, visibleWorldWidth: number, z: number, parallax: number, spacing: number, baseY: number, salt: number): void {
    const depthRatio = (CAMERA_Z - z) / CAMERA_Z;
    const halfSpan = visibleWorldWidth * 0.5 * depthRatio + spacing;
    const scrollX = camX * parallax;
    const minSlot = Math.floor((scrollX - halfSpan) / spacing);
    const maxSlot = Math.ceil((scrollX + halfSpan) / spacing);
    for (let slot = minSlot; slot <= maxSlot; slot++) {
      const h = hashInt(slot * 61 + salt);
      const sx = 0.96 + (((h >>> 4) & 0x1f) / 31) * 0.16;
      const sy = 0.92 + (((h >>> 9) & 0x1f) / 31) * 0.12;
      const batch = h % 3 === 0 ? this.floorB : this.floorA;
      pushMatrix(batch, camX + (slot * spacing - scrollX), baseY, z, 0, 0, 0, sx, sy, 1);
    }
  }

  private placeWind(wind: FlightWindData | null, camX: number, view: FlightView, riderX: number, reducedMotion: boolean, step: number): void {
    if (reducedMotion) {
      this.windPresence = 0;
      this.windExtraPresence = 0;
      if (!wind) return;
      // Spec: under Reduce Motion, wind streaks become a still arrow, behind the Islander.
      const scale = wind.state === 'blowing' ? 1.1 : 0.92;
      pushMatrix(this.windStillArrows, camX - view.visibleWorldWidth * 0.36, WORLD_H * 0.76, WIND_STREAK_Z, 0, 0, wind.direction > 0 ? 0 : Math.PI, scale, scale, 1);
      return;
    }

    // A new direction waits for the old streaks to fade out, so streaks never flip in place.
    if (wind && wind.direction !== this.windShownDirection && this.windPresence < 0.02) this.windShownDirection = wind.direction;
    const showing = !!wind && wind.direction === this.windShownDirection;
    const blowing = showing && wind!.state === 'blowing';
    const ease = 1 - Math.exp(-step / 0.12);
    this.windPresence += ((showing ? 1 : 0) - this.windPresence) * ease;
    this.windExtraPresence += ((blowing ? 1 : 0) - this.windExtraPresence) * ease;
    if (this.windPresence < 0.005 && !showing) this.windPresence = 0;
    if (this.windPresence === 0) return;

    // Running offset: speed changes never move a streak, they only change how fast it moves.
    const speed = 4.6 + (8.2 - 4.6) * this.windExtraPresence;
    this.windOffset += this.windShownDirection * speed * step;

    const rotZ = this.windShownDirection > 0 ? 0 : Math.PI;
    const spanY = WORLD_H + 1.6;
    const left = camX - view.visibleWorldWidth * 0.48;
    const right = camX + view.visibleWorldWidth * 0.48;
    // Streaks share the screen outside the band around the glider, so they never cover it.
    const behindLen = Math.max(0, riderX - WIND_KEEP_OUT_BEHIND - left);
    const aheadStart = riderX + WIND_KEEP_OUT_AHEAD;
    const aheadLen = Math.max(0, right - aheadStart);
    const total = behindLen + aheadLen;
    if (total <= 0) return;
    const count = FLIGHT_POOL_CAPACITIES.windStreaks;
    const base = 12;
    for (let i = 0; i < count; i++) {
      const presence = i < base ? this.windPresence : this.windPresence * this.windExtraPresence;
      if (presence < 0.02) continue;
      const h = hashInt(i * 59 + 17);
      // Interleave the first 12 and the extra 6 so extra streaks fill gaps rather than bunching.
      const order = i < base ? i * 1.5 : (i - base) * 3 + 0.75;
      const frac = (order + 0.5 + ((h & 0x1f) / 31 - 0.5) * 0.5) / (base * 1.5);
      const along = Math.max(0, Math.min(1, frac)) * total;
      const wx = along < behindLen ? left + along : aheadStart + (along - behindLen);
      const phase = ((h >>> 6) & 0xff) / 255;
      const wy = positiveMod(phase * spanY + this.windOffset, spanY) - 0.8;
      const s = (0.9 + 0.35 * this.windExtraPresence) * presence;
      const flip = (h >>> 14) & 1 ? -1 : 1;
      pushMatrix(this.windStreaks, wx, wy, WIND_STREAK_Z - ((h >>> 15) & 1) * 0.9, 0, 0, rotZ, s * flip, s, 1);
    }
  }

  private placeWeather(weather: Exclude<Atmosphere['weather'], 'clear'>, camX: number, visibleWorldWidth: number, clock: number, reducedMotion: boolean): void {
    // Reduce Motion: drifting leaves, rain and snow are removed, not frozen; fireflies stay still in the forest.
    if (reducedMotion && weather !== 'fireflies') return;
    const count = weather === 'rain' ? 30 : 20;
    const spanX = visibleWorldWidth * 1.1;
    const spanY = WORLD_H + 2.5;
    const left = camX - spanX * 0.5;
    const t = reducedMotion ? 0 : clock;
    for (let i = 0; i < count; i++) {
      const h = hashInt(i * 103 + 29);
      const baseX = ((h & 0xff) / 255) * spanX;
      const baseY = (((h >>> 8) & 0xff) / 255) * spanY;
      const z = (i & 1) === 0 ? 0.9 : -2.2;
      if (weather === 'rain') {
        const y = positiveMod(baseY - t * 11.5, spanY) - 1;
        const x = left + positiveMod(baseX - camX - t * 2.5, spanX);
        pushMatrix(this.weatherRain, x, y, z);
      } else if (weather === 'snow') {
        const y = positiveMod(baseY - t * 2.1, spanY) - 1;
        const x = left + positiveMod(baseX - camX + Math.sin(t * 1.8 + i) * 0.35, spanX);
        pushMatrix(this.weatherSnow, x, y, z);
      } else if (weather === 'leaves') {
        const y = positiveMod(baseY - t * 1.8, spanY) - 1;
        const x = left + positiveMod(baseX - camX - t * 1.9, spanX);
        const rot = t * 2.2 + i;
        pushMatrix(this.weatherLeaves, x, y, z, rot * 0.5, rot, rot * 0.7);
      } else {
        // Fireflies belong to the forest: they scroll with it and, under Reduce Motion, stay still in it.
        const bobX = reducedMotion ? 0 : Math.cos(t * 1.1 + i * 1.4) * 0.4;
        const bobY = reducedMotion ? 0 : Math.sin(t * 1.5 + i * 1.9) * 0.35;
        const pulse = reducedMotion ? 0.9 : 0.65 + 0.45 * Math.sin(t * 2.6 + i * 2.1);
        const x = left + positiveMod(baseX - camX, spanX) + bobX;
        pushMatrix(this.weatherFireflies, x, 0.6 + (baseY % (WORLD_H - 1.2)) + bobY, z, 0, 0, 0, pulse, pulse, 1);
      }
    }
  }

  /** Visible draw calls and triangles across the scene graph (matches WebGL render counts). */
  measureFrameStats(): FlightFrameRenderStats {
    let drawCalls = 0;
    let triangles = 0;
    this.scene.traverseVisible(obj => {
      const m = obj as Mesh;
      if (!m.isMesh) return;
      const inst = obj as InstancedMesh;
      const instances = inst.isInstancedMesh ? inst.count : 1;
      if (instances <= 0) return;
      drawCalls += 1;
      const idx = m.geometry.getIndex();
      const pos = m.geometry.getAttribute('position');
      const verts = idx ? idx.count : pos ? pos.count : 0;
      triangles += Math.floor(verts / 3) * instances;
    });
    return { drawCalls, triangles };
  }

  render(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  /** Free every geometry, instance buffer, the rider, the slots and the scene's materials. */
  dispose(): void {
    this.rider.dispose();
    this.companion.dispose();
    this.effects.dispose();
    this.rings.dispose();
    disposeScene(this.scene, [...this.fixedGeometries, ...this.worldGeometries, ...this.skyGeometries]);
    this.materials.dispose();
    this.fixedGeometries.length = 0;
    this.worldGeometries.length = 0;
    this.skyGeometries.length = 0;
    this.allBatches.length = 0;
  }
}
