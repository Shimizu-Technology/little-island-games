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
  MeshBasicMaterial,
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
  FlightTailwindData,
  FlightWindData,
} from './frame';
import { tailwindStep, tailwindStrength } from './frame';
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
  STILL_ARROW_BODY,
  tailwindChevronGeometry,
  tailwindDashGeometry,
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
import { RIDER_BOX } from './tavi';
import {
  applyFlightCamera,
  CAMERA_FAR,
  CAMERA_NEAR,
  CAMERA_Z,
  cameraWorldXForFlight,
  FLOOR_FRONT_Z,
  leafBandPt,
  STILL_CUE_Z,
  STILL_ARROW_PT,
  STILL_CHEVRON_PT,
  stillCuesFit,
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
  /** Forward breeze dashes that show Dawn Canopy's tailwind pulse. */
  tailwindStreaks: 10,
  /** The tailwind's still chevron under Reduce Motion. */
  tailwindStill: 1,
  /** A world's own far-off decoration (fireflies, glints, seed fluff, spray, petals). */
  decor: 40,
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
/** Tailwind dashes run in two bands, near the leaves and near the clouds (H), behind the trees. */
export const TAILWIND_BANDS: readonly (readonly [number, number])[] = [
  [0.05, 0.17],
  [0.83, 0.95],
];
export const TAILWIND_Z = -2.2;
/** Tailwind dash length (x scale) and speed (world units a second) at a strength. */
export const tailwindLength = (u: number) => 0.55 + 1.05 * u;
export const tailwindSpeed = (u: number) => 1.2 + 5.2 * u;
/**
 * The tailwind's own quiet tint for a sky: the sky's middle, half way to its lit cloud. Never a gust's
 * bright streak colour; drawn see-through (TAILWIND_OPACITY), so it reads as a soft breeze, not a warning.
 */
export const tailwindTint = (sky: { readonly skyMid: string; readonly cloudLit: string }) =>
  `#${new Color(sky.skyMid).lerp(new Color(sky.cloudLit), 0.5).getHexString()}`;
export const TAILWIND_OPACITY = 0.55;
/** The still chevron under Reduce Motion is a sign, so it is drawn more solid than the moving dashes, with a soft outline of its own. */
export const TAILWIND_STILL_OPACITY = 0.9;
/** The still chevron's outline: its own tint, deepened (never a gust's ink). */
export const tailwindEdge = (sky: { readonly skyMid: string; readonly cloudLit: string }) =>
  `#${new Color(tailwindTint(sky)).multiplyScalar(0.42).getHexString()}`;

/**
 * Under Reduce Motion the gust's still arrow and the tailwind's still chevron share one spot that never moves
 * on the screen. Where the leaves below the playfield hold them (view.ts: stillCuesFit, every portrait
 * screen), they sit half way down that band, at their sizes in points (STILL_ARROW_PT, STILL_CHEVRON_PT),
 * drawn in front of the leaves and just ahead of the Islander and glider's whole box: no tree, opening or
 * fruit is ever drawn there, nothing of the Islander or glider reaches past the box, and Tavi always flies
 * at or behind the Islander (tavi.ts). Elsewhere the forest draws neither, and the board shows them in
 * Fruit Bat's own HUD (play/StillCue.tsx). They stand at STILL_CUE_Z (view.ts); STILL_CUE_CLEARANCE is the room
 * kept between them and the front of the Islander's box (world units), STILL_CUE_GAP_PT between the two (points).
 */
export const STILL_CUE_CLEARANCE = 0.25;
export const STILL_CUE_GAP_PT = 6;

const IS_DEV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== undefined && process.env.NODE_ENV !== 'production');

const _pos = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler(0, 0, 0, 'XYZ');
const _scale = new Vector3(1, 1, 1);
const _mat = new Matrix4();

/** A geometry's width and height (its bounding box, worked out once). */
function sizeOf(g: BufferGeometry): { x: number; y: number } {
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!;
  return { x: b.max.x - b.min.x, y: b.max.y - b.min.y };
}

const SKY_Z = -140;
const ORB_Z = -132;
const STARS_Z = -128;
const RIDGE_FAR_Z = -85;
const RIDGE_NEAR_Z = -58;
const FAR_TREE_FAR_Z = -48;
const FAR_TREE_NEAR_Z = -34;
const CLOUD_FRONT_Z = -3.2;
const CLOUD_BACK_Z = -10.5;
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

/** A world's scenery being built ahead of a change: the builders and what they have made so far. */
type Pending = {
  readonly id: WorldId;
  readonly world: Map<string, BufferGeometry>;
  readonly sky: Map<string, BufferGeometry>;
  readonly steps: readonly (() => void)[];
  next: number;
};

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
  private readonly tailwindStreaks: InstancedBatch;
  private readonly tailwindStill: InstancedBatch;
  /** The tailwind's own see-through material: nothing a gust draws uses it. */
  private readonly tailwindMaterial = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: TAILWIND_OPACITY, depthWrite: false, fog: false });
  private readonly tailwindStillMaterial = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: TAILWIND_STILL_OPACITY, depthWrite: false, fog: false });
  private readonly decor: InstancedBatch;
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
  /** The next world's scenery, built a piece a frame ahead of a change (Endless), so the change itself builds nothing. */
  private pending: Pending | null = null;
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
  // Tailwind lines: running offset, eased presence, and the pulse drawn on the last update.
  private tailwindOffset = 0;
  private tailwindPresence = 0;
  private tailwindDrawn: number | null = null;
  // The still cues' spot under Reduce Motion.
  /**
   * Reduce Motion's still cues this frame: whether they are in the leaves (else in the HUD), the spot (the
   * gust arrow's centre), the chevron's centre, and the scales that give their sizes in points.
   */
  private readonly stillCue = { inLeaves: false, x: 0, y: 0, chevronX: 0, arrow: { coming: 1, blowing: 1 }, chevron: [1, 1, 1] };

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
    // The tailwind's own dashes and still chevron: its own shapes and see-through material, quieter than any gust.
    this.tailwindStreaks = track(makeBatch('tailwindStreaks', this.scene, placeholder(), this.tailwindMaterial, FLIGHT_POOL_CAPACITIES.tailwindStreaks, 3));
    this.tailwindStill = track(makeBatch('tailwindStill', this.scene, placeholder(), this.tailwindStillMaterial, FLIGHT_POOL_CAPACITIES.tailwindStill, 7));
    // The world's own decoration, far behind the playfield.
    this.decor = track(makeBatch('decor', this.scene, placeholder(), mats.glowFlat, FLIGHT_POOL_CAPACITIES.decor, -6));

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

  /**
   * Change world during a flight: scenery shapes and colours come from the new look; the old are freed.
   * A world prepared ahead (`prepareWorld`) is swapped in whole, building nothing on this frame.
   */
  setWorld(worldId: WorldId): void {
    if (worldId === this.worldId) return;
    const ready = this.pending;
    if (ready && ready.id === worldId && ready.next === ready.steps.length) {
      this.pending = null;
      this.worldId = worldId;
      this.look = resolveFlightLook(worldId, this.atmosphere);
      this.swapIn(ready);
      return;
    }
    this.discardPending();
    this.worldId = worldId;
    this.look = resolveFlightLook(worldId, this.atmosphere);
    this.buildWorldGeometry();
    this.buildSkyGeometry();
    this.applyLights();
  }

  /**
   * Start building a world's scenery ahead of a change, one piece each update, so the frame that changes
   * world only swaps what is ready. Nothing shows until `setWorld`.
   */
  prepareWorld(worldId: WorldId): void {
    if (worldId === this.worldId || this.pending?.id === worldId) return;
    this.discardPending();
    const look = resolveFlightLook(worldId, this.atmosphere);
    const world = new Map<string, BufferGeometry>();
    const sky = new Map<string, BufferGeometry>();
    const steps = [...this.worldSteps(look, (k, g) => world.set(k, g)), ...this.skySteps(look, (k, g) => sky.set(k, g))];
    this.pending = { id: worldId, world, sky, steps, next: 0 };
  }

  /** The world prepared ahead and ready to swap in, or null. */
  get preparedWorld(): WorldId | null {
    const p = this.pending;
    return p && p.next === p.steps.length ? p.id : null;
  }

  /** Change Home sky and weather; sky-tinted geometry is rebuilt only when the time of day changes. */
  setAtmosphere(next: Atmosphere): void {
    const timeChanged = next.timeOfDay !== this.atmosphere.timeOfDay;
    this.atmosphere = next;
    this.look = resolveFlightLook(this.worldId, next);
    if (!timeChanged) return;
    // A world being prepared was tinted for the old sky: start it again.
    const preparing = this.pending?.id;
    this.discardPending();
    if (preparing) this.prepareWorld(preparing);
    this.buildSkyGeometry();
    this.applyLights();
  }

  private discardPending(): void {
    const p = this.pending;
    if (!p) return;
    for (const g of p.world.values()) g.dispose();
    for (const g of p.sky.values()) g.dispose();
    this.pending = null;
  }

  /** One piece of the world being prepared. */
  private advancePending(): void {
    const p = this.pending;
    if (p && p.next < p.steps.length) p.steps[p.next++]();
  }

  private swapIn(p: Pending): void {
    for (const g of this.worldGeometries) g.dispose();
    for (const g of this.skyGeometries) g.dispose();
    this.worldGeometries.length = 0;
    this.skyGeometries.length = 0;
    this.applyWorldParts(p.world);
    this.applySkyParts(p.sky);
    this.worldGeometries.push(...p.world.values());
    this.skyGeometries.push(...p.sky.values());
    this.applyLights();
  }

  private setFixedOutlined(batch: OutlinedBatch, geo: BufferGeometry, ink: number): void {
    const inkGeo = inflate(geo, ink);
    this.fixedGeometries.push(geo, inkGeo);
    batch.lit.mesh.geometry = geo;
    batch.ink.mesh.geometry = inkGeo;
  }

  /** The world's own shapes, one builder a step: trunks and their outline, crown, floor, wind and decoration. */
  private worldSteps(L: ResolvedFlightLook, put: (key: string, g: BufferGeometry) => void): (() => void)[] {
    const sc = L.scenery;
    const steps: (() => void)[] = [];
    if (sc.trunkInk) steps.push(() => put('ink', sc.trunkInk!()));
    for (let v = 0; v < this.trunks.length; v++) {
      steps.push(() => {
        const geo = sc.trunk(L, v);
        put(`trunk${v}`, geo);
        if (!sc.trunkInk) put(`ink${v}`, inflate(geo, FLIGHT_INK_THICKNESS));
      });
    }
    steps.push(() => put('crown', sc.crown ? sc.crown(L) : new BufferGeometry()));
    steps.push(() => put('floorA', sc.floor(L, 0)));
    steps.push(() => put('floorB', sc.floor(L, 1)));
    steps.push(() => put('wind', windRibbonGeometry()));
    steps.push(() => put('arrow', windStillArrowGeometry()));
    steps.push(() => put('decor', sc.decor ? sc.decor.geometry() : new BufferGeometry()));
    return steps;
  }

  /** Shapes tinted by the Home sky, one builder a step. */
  private skySteps(L: ResolvedFlightLook, put: (key: string, g: BufferGeometry) => void): (() => void)[] {
    const S = L.sky;
    const sc = L.scenery;
    return [
      () => put('sky', skyGradientPlane(S)),
      () => put('orb', celestialOrbGeometry(S)),
      () => put('ridgeFar', sc.farHill(S)),
      () => put('ridgeNear', sc.nearHill(S)),
      () => put('farA', sc.farTree(S, 0)),
      () => put('farB', sc.farTree(S, 1)),
      () => put('cloudA', sc.cloud(S, 0)),
      () => put('cloudB', sc.cloud(S, 1)),
      () => {
        put('tailwind', tailwindDashGeometry(tailwindTint(S)));
        put('tailwindCue', tailwindChevronGeometry(tailwindTint(S), tailwindEdge(S)));
      },
    ];
  }

  private applyWorldParts(parts: ReadonlyMap<string, BufferGeometry>): void {
    const get = (k: string) => parts.get(k)!;
    for (let v = 0; v < this.trunks.length; v++) {
      this.trunks[v].lit.mesh.geometry = get(`trunk${v}`);
      this.trunks[v].ink.mesh.geometry = parts.get('ink') ?? get(`ink${v}`);
    }
    this.crowns.mesh.geometry = get('crown');
    this.floorA.mesh.geometry = get('floorA');
    this.floorB.mesh.geometry = get('floorB');
    this.windStreaks.mesh.geometry = get('wind');
    this.windStillArrows.mesh.geometry = get('arrow');
    this.decor.mesh.geometry = get('decor');
  }

  private applySkyParts(parts: ReadonlyMap<string, BufferGeometry>): void {
    const get = (k: string) => parts.get(k)!;
    this.skyMesh.geometry = get('sky');
    this.orbMesh.geometry = get('orb');
    this.ridgeFar.mesh.geometry = get('ridgeFar');
    this.ridgeNear.mesh.geometry = get('ridgeNear');
    this.farTreesA.mesh.geometry = get('farA');
    this.farTreesB.mesh.geometry = get('farB');
    this.cloudsA.mesh.geometry = get('cloudA');
    this.cloudsB.mesh.geometry = get('cloudB');
    this.tailwindStreaks.mesh.geometry = get('tailwind');
    this.tailwindStill.mesh.geometry = get('tailwindCue');
  }

  private buildWorldGeometry(): void {
    for (const g of this.worldGeometries) g.dispose();
    this.worldGeometries.length = 0;
    const parts = new Map<string, BufferGeometry>();
    for (const step of this.worldSteps(this.look, (k, g) => parts.set(k, g))) step();
    this.applyWorldParts(parts);
    this.worldGeometries.push(...parts.values());
  }

  private buildSkyGeometry(): void {
    for (const g of this.skyGeometries) g.dispose();
    this.skyGeometries.length = 0;
    const parts = new Map<string, BufferGeometry>();
    for (const step of this.skySteps(this.look, (k, g) => parts.set(k, g))) step();
    this.applySkyParts(parts);
    this.skyGeometries.push(...parts.values());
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

    // Under Reduce Motion the spot is settled every frame, cue or none, so the board knows ahead whether the cues stand in the leaves or in its HUD.
    if (frame.reducedMotion) this.placeStillCueSpot(placement.worldX, view, frame.height);
    this.placeWind(frame.wind ?? null, camX, view, placement.worldX, frame.reducedMotion, step);
    this.placeTailwind(frame.tailwind ?? null, camX, view, frame.reducedMotion, step);
    this.placeDecor(camX, view, clock, frame.reducedMotion);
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
    // A world being prepared ahead gets one more piece built, after this frame's own work.
    this.advancePending();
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
    this.tailwindOffset = 0;
    this.tailwindPresence = 0;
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
      // Spec: under Reduce Motion, wind streaks become a still arrow, at the still cues' spot below the playfield
      // (or in the board's HUD where the leaves can't hold it).
      const at = this.stillCue;
      if (!at.inLeaves) return;
      const scale = at.arrow[wind.state];
      pushMatrix(this.windStillArrows, at.x, at.y, STILL_CUE_Z, 0, 0, wind.direction > 0 ? 0 : Math.PI, scale, scale, 1);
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

  /** The pulse of the tailwind drawn on the last update (its share of the speed), or null for none. */
  get tailwindShown(): number | null {
    return this.tailwindDrawn;
  }

  /** Where the still cues go this frame (see STILL_CUE_Z): `inLeaves` false when the board's HUD shows them. */
  get stillCueSpot(): { readonly inLeaves: boolean; readonly x: number; readonly y: number } {
    return this.stillCue;
  }

  /**
   * The still cues' spot: in the leaves the screen shows below the playfield, half way down, when they fit
   * there (view.ts: stillCuesFit); a fixed distance ahead of the Islander, so the camera keeps them in one place
   * on the screen. Their scales give their sizes in points at their depth.
   */
  private placeStillCueSpot(riderX: number, view: FlightView, height: number): void {
    const cue = this.stillCue;
    cue.inLeaves = stillCuesFit(view, height);
    if (!cue.inLeaves) return;
    // World units a point at the cues' depth, and the band's middle.
    const span = (view.visibleWorldHeight * (CAMERA_Z - STILL_CUE_Z)) / CAMERA_Z;
    const unit = span / height;
    const band = leafBandPt(view, height);
    cue.y = view.cameraY + (0.5 - (band.top + band.bottom) / 2 / height) * span;
    const arrow = sizeOf(this.windStillArrows.mesh.geometry);
    const chevron = sizeOf(this.tailwindStill.mesh.geometry);
    // The arrow is sized by its body, tail to tip; its outline reaches a little past it.
    cue.arrow.coming = (STILL_ARROW_PT.coming * unit) / STILL_ARROW_BODY;
    cue.arrow.blowing = (STILL_ARROW_PT.blowing * unit) / STILL_ARROW_BODY;
    for (let k = 0; k < 3; k++) cue.chevron[k] = (STILL_CHEVRON_PT[k] * unit) / Math.max(chevron.x, chevron.y);
    // Placed by their biggest sizes, so neither moves when it changes size.
    const arrowHalf = (arrow.x / 2) * cue.arrow.blowing;
    cue.x = riderX + RIDER_BOX.front + STILL_CUE_CLEARANCE + arrowHalf;
    cue.chevronX = cue.x + arrowHalf + STILL_CUE_GAP_PT * unit + (chevron.x / 2) * cue.chevron[2];
  }

  /**
   * Dawn Canopy's tailwind pulse: soft see-through breeze dashes near the leaves and the clouds, behind the
   * trees, longer and faster as the pulse speeds the glider up and shorter and slower as it eases. Its own
   * shape, tint and material: never a gust's bright curled streak. Under Reduce Motion they become one still
   * chevron beside the gust's still arrow, in one of three sizes.
   */
  private placeTailwind(tailwind: FlightTailwindData | null, camX: number, view: FlightView, reducedMotion: boolean, step: number): void {
    this.tailwindDrawn = tailwind ? tailwind.share : null;
    if (!tailwind) {
      this.tailwindPresence = 0;
      return;
    }
    const u = tailwindStrength(tailwind);
    if (reducedMotion) {
      this.tailwindPresence = 0;
      if (!this.stillCue.inLeaves) return;
      const sc = this.stillCue.chevron[tailwindStep(tailwind)];
      pushMatrix(this.tailwindStill, this.stillCue.chevronX, this.stillCue.y, STILL_CUE_Z, 0, 0, 0, sc, sc, 1);
      return;
    }
    this.tailwindPresence += (1 - this.tailwindPresence) * (1 - Math.exp(-step / 0.2));
    this.tailwindOffset += tailwindSpeed(u) * step;
    const span = view.visibleWorldWidth * 1.05;
    const left = camX - span / 2;
    const count = FLIGHT_POOL_CAPACITIES.tailwindStreaks;
    const len = tailwindLength(u) * this.tailwindPresence;
    for (let i = 0; i < count; i++) {
      const h = hashInt(i * 37 + 401);
      const [lo, hi] = TAILWIND_BANDS[i & 1];
      const y = (lo + ((h & 0xff) / 255) * (hi - lo)) * WORLD_H;
      const x = left + positiveMod(((h >>> 8) & 0xff) / 255 * span + this.tailwindOffset, span);
      pushMatrix(this.tailwindStreaks, x, y, TAILWIND_Z - ((h >>> 16) & 1) * 0.6, 0, 0, 0, len, 1, 1);
    }
  }

  /**
   * The world's own decoration, far behind the playfield. A twinkle stays in its place in the world and
   * keeps still under Reduce Motion; drifting and falling decoration moves on the scene clock and is
   * removed under Reduce Motion.
   */
  private placeDecor(camX: number, view: FlightView, clock: number, reducedMotion: boolean): void {
    const d = this.look.scenery.decor;
    if (!d || (reducedMotion && d.motion !== 'twinkle')) return;
    const depth = (CAMERA_Z - d.z) / CAMERA_Z;
    const span = view.visibleWorldWidth * depth * 1.1;
    const spacing = span / d.count;
    const lo = d.band[0] * WORLD_H;
    const height = (d.band[1] - d.band[0]) * WORLD_H;
    // Drifting decoration blows back past the glider; falling decoration falls straight down.
    const shift = d.motion === 'drift' ? -clock * 0.9 : 0;
    const first = Math.floor((camX - span / 2 - shift) / spacing);
    const last = Math.ceil((camX + span / 2 - shift) / spacing);
    for (let slot = first; slot <= last; slot++) {
      const h = hashInt(slot * 67 + 7);
      const x = slot * spacing + shift + (((h >>> 4) & 0x3f) / 63 - 0.5) * spacing * 0.8;
      const frac = ((h >>> 12) & 0xff) / 255;
      if (d.motion === 'twinkle') {
        const sc = reducedMotion ? 0.9 : 0.55 + 0.5 * Math.abs(Math.sin(clock * 1.7 + (h & 0xff)));
        pushMatrix(this.decor, x, lo + frac * height, d.z, 0, 0, 0, sc, sc, 1);
      } else if (d.motion === 'drift') {
        const y = lo + positiveMod(frac * height - clock * 0.35 + Math.sin(clock * 1.3 + slot) * 0.25, height);
        pushMatrix(this.decor, x, y, d.z, 0, 0, clock * 1.6 + slot, 1, 1, 1);
      } else {
        const y = lo + height - positiveMod(frac * height + clock * 3.4, height);
        pushMatrix(this.decor, x, y, d.z);
      }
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
    this.discardPending();
    this.rider.dispose();
    this.companion.dispose();
    this.effects.dispose();
    this.rings.dispose();
    disposeScene(this.scene, [...this.fixedGeometries, ...this.worldGeometries, ...this.skyGeometries]);
    this.materials.dispose();
    this.tailwindMaterial.dispose();
    this.tailwindStillMaterial.dispose();
    this.fixedGeometries.length = 0;
    this.worldGeometries.length = 0;
    this.skyGeometries.length = 0;
    this.allBatches.length = 0;
  }
}
