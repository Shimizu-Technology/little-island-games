import {
  AmbientLight,
  Color,
  DirectionalLight,
  Euler,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  OrthographicCamera,
  Quaternion,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
  type Mesh,
  type WebGLRenderer,
} from 'three';
import type { IslanderLook } from '../../../../islander/look';
import type { WorldId } from '../../../types';
import { buildIslander, type IslanderRig } from '../../../kit3d/islander';
import {
  contactShadowDisc,
  contactShadowRect,
  createMaterials,
  inflate,
  type SceneMaterials,
} from '../../../kit3d/paint';
import { disposeScene } from '../../../kit3d/scene';
import {
  applyCrossingCamera,
  CAMERA_COS_EL,
  CAMERA_COS_YAW,
  CAMERA_SIN_EL,
  CAMERA_SIN_YAW,
  cameraPose,
  createCameraPoseScratch,
  createCrossingCamera,
  gridToWorld,
  PLAYFIELD_COLUMNS,
  REST_SCREEN_Y,
  stepCrossingCamera,
  visibleRowBounds,
  type CrossingCameraInput,
  type CrossingCameraState,
  type MutableCrossingCameraPose,
  type MutableCrossingCameraState,
  type VisibleRowBounds,
} from './camera';
import {
  createHopSampleScratch,
  poseCrossingIslander,
  sampleHop,
  type CrossingIslanderPose,
  type HopDirection,
  type HopSampleInput,
  type MutableHopSample,
} from './hop';
import { crossingLook, type CrossingWorldLook } from './look';
import {
  bambooRaft,
  borderBoulder,
  borderHibiscus,
  borderPalm,
  CAR_PALETTES,
  coconutPalm,
  collectibleShell,
  crossingLight,
  hafaAdaiBus,
  hibiscusBush,
  islandBoulder,
  islandCanoe,
  islandCar,
  islandTram,
  lagoonLog,
  latteStone,
  seaTurtle,
  tramCar,
  tramKerbLights,
} from './pieces';
import {
  lagoonRowStrip,
  restRowStrip,
  roadRowStrip,
  ROW_SURFACE_Y,
  tramRowStrip,
  type CrossingRowKind,
} from './rows';

export type CrossingObstacleKind = 'palm' | 'hibiscus' | 'boulder';

export type CrossingMoverKind =
  | 'car'
  | 'bus'
  | 'tram'
  | 'tramCar'
  | 'log3'
  | 'log4'
  | 'raft'
  | 'canoe';

export type CrossingObstacleData = {
  /** Column index inside the 9-column playfield (0..8). */
  readonly col: number;
  readonly kind: CrossingObstacleKind;
};

export type CrossingShellData = {
  /** Column index inside the 9-column playfield (0..8). */
  readonly col: number;
  readonly id?: number;
};

export type CrossingMoverData = {
  readonly kind: CrossingMoverKind;
  /** Column of the mover's centre as a decimal (shared contract). */
  readonly col: number;
  /** +1 moves toward higher columns (+x), -1 toward lower columns (-x). */
  readonly direction: 1 | -1;
  /** Optional colour variant index (used by island cars). */
  readonly variant?: number;
};

export type TramWarningState = 'off' | 'warn' | 'passing';

export type CrossingRowData = {
  readonly row: number;
  readonly kind: CrossingRowKind;
  readonly obstacles?: readonly CrossingObstacleData[];
  readonly shells?: readonly CrossingShellData[];
  readonly movers?: readonly CrossingMoverData[];
  readonly tramWarning?: TramWarningState;
  /** Override whether a road row paints lane dashes on its near (+z) seam. */
  readonly dashedNear?: boolean;
};

export type CrossingIslanderFrame = {
  readonly fromRow: number;
  readonly fromCol: number;
  readonly toRow: number;
  readonly toCol: number;
  /** Linear hop progress in [0, 1] owned by the engine. */
  readonly progress: number;
  readonly direction: HopDirection;
  readonly crouch?: number;
  readonly visible?: boolean;
  /** Optional explicit ground/ride support height override. */
  readonly supportY?: number;
  /** Reactions (hits, landings): world units added to the hopped position. */
  readonly offset?: { readonly x: number; readonly y: number; readonly z: number };
  /** Reactions: radians added to the facing. */
  readonly turn?: number;
  /** Reactions: multiplies the rig's scale on each axis (a squash is y below 1). */
  readonly scale?: { readonly x: number; readonly y: number; readonly z: number };
  /** Reactions: last say over the posed rig (a tumble, flung arms, an outline). */
  readonly pose?: (rig: IslanderRig) => void;
};

export type CrossingSceneFrame = {
  readonly rows: readonly CrossingRowData[];
  readonly islander: CrossingIslanderFrame;
  readonly camera: CrossingCameraInput;
  /** Elapsed scene clock in seconds for subtle shell bobbing, crossing lights and ripples. */
  readonly clock: number;
  readonly reducedMotion: boolean;
};

export type FrameRenderStats = {
  readonly drawCalls: number;
  readonly triangles: number;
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

const _pos = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler();
const _scale = new Vector3(1, 1, 1);
const _mat = new Matrix4();

const INK_THICKNESS = 0.014;

/** Maximum rows the cull window can hold at any supported aspect ratio (with spare headroom). */
export const MAX_CULL_ROWS = 26;

/** Crossing post columns outside the 9-column playfield (|x| = 4.9 > 4.5, clear of crossbuck). */
const POST_COLS: readonly number[] = [-0.9, 8.9];
/** Near-side Z offset for crossing posts so plinth (r=0.17) clears tram canopy overhang (+0.42). */
const POST_Z_OFFSET = 0.62;
/** Kerb light Z offsets along both sides of a tram row (outside rails ±0.25 and sleepers ±0.39). */
const KERB_Z_OFFSETS: readonly number[] = [-0.45, 0.45];
const REST_BORDER_COLS: readonly number[] = [-3, -2, -1, 9, 10, 11];
const LAGOON_SIDES: readonly (-1 | 1)[] = [-1, 1];
const CULL_PAD = 0.04;
const SIN_YAW_SIN_EL = CAMERA_SIN_YAW * CAMERA_SIN_EL;
const COS_YAW_SIN_EL = CAMERA_COS_YAW * CAMERA_SIN_EL;

type PieceCullBounds = {
  readonly halfX: number;
  readonly halfZ: number;
  readonly minY: number;
  readonly maxY: number;
};

/** Real 3D reach (including ink outline and contact shadow) for exact 2D frustum culling. */
const MOVER_CULL_BOUNDS: Record<CrossingMoverKind, PieceCullBounds> = {
  car: { halfX: 0.98, halfZ: 0.5, minY: -0.02, maxY: 0.84 },
  bus: { halfX: 1.5, halfZ: 0.54, minY: -0.02, maxY: 1.25 },
  tram: { halfX: 4.52, halfZ: 0.54, minY: -0.02, maxY: 1.28 },
  tramCar: { halfX: 1.52, halfZ: 0.54, minY: -0.02, maxY: 1.28 },
  log3: { halfX: 1.48, halfZ: 0.42, minY: -0.18, maxY: 0.28 },
  log4: { halfX: 1.98, halfZ: 0.42, minY: -0.18, maxY: 0.28 },
  raft: { halfX: 0.98, halfZ: 0.46, minY: -0.06, maxY: 0.25 },
  canoe: { halfX: 1.48, halfZ: 0.46, minY: -0.08, maxY: 0.32 },
};

const OBSTACLE_CULL_BOUNDS: Record<CrossingObstacleKind, PieceCullBounds> = {
  palm: { halfX: 0.68, halfZ: 0.68, minY: -0.03, maxY: 1.72 },
  hibiscus: { halfX: 0.62, halfZ: 0.62, minY: -0.06, maxY: 0.7 },
  boulder: { halfX: 0.62, halfZ: 0.62, minY: -0.07, maxY: 0.63 },
};

const SHELL_CULL_BOUNDS: PieceCullBounds = { halfX: 0.36, halfZ: 0.36, minY: -0.02, maxY: 0.6 };
const POST_CULL_BOUNDS: PieceCullBounds = { halfX: 0.36, halfZ: 0.28, minY: -0.02, maxY: 1.56 };
const KERB_CULL_BOUNDS: PieceCullBounds = { halfX: 0.15, halfZ: 0.08, minY: -0.01, maxY: 0.08 };
const BORDER_PALM_CULL_BOUNDS: PieceCullBounds = { halfX: 0.66, halfZ: 0.66, minY: -0.03, maxY: 1.66 };
const BORDER_HIBISCUS_CULL_BOUNDS: PieceCullBounds = { halfX: 0.6, halfZ: 0.6, minY: -0.06, maxY: 0.62 };
const BORDER_BOULDER_CULL_BOUNDS: PieceCullBounds = { halfX: 0.6, halfZ: 0.6, minY: -0.07, maxY: 0.61 };
const LATTE_CULL_BOUNDS: PieceCullBounds = { halfX: 0.52, halfZ: 0.52, minY: -0.02, maxY: 1.28 };
const TURTLE_CULL_BOUNDS: PieceCullBounds = { halfX: 0.62, halfZ: 0.62, minY: -0.08, maxY: 0.32 };

const IS_DEV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== undefined && process.env.NODE_ENV !== 'production');

/** Deterministic unsigned integer hash for reproducible border scenery without Math.random. */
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

function pushMatrix(batch: InstancedBatch, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1): void {
  if (batch.count >= batch.capacity) {
    if (IS_DEV && !batch.overflowWarned) {
      batch.overflowWarned = true;
      console.warn(
        `[CrossingWorld] Pool "${batch.name}" overflowed capacity ${batch.capacity}; increase pool sizing.`,
      );
    }
    return;
  }
  _pos.set(x, y, z);
  _euler.set(0, ry, 0);
  _quat.setFromEuler(_euler);
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  batch.mesh.setMatrixAt(batch.count++, _mat);
}

function pushOutlined(batch: OutlinedBatch, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1): void {
  pushMatrix(batch.lit, x, y, z, ry, sx, sy, sz);
  pushMatrix(batch.ink, x, y, z, ry, sx, sy, sz);
}

function makeOutlinedBatch(
  name: string,
  scene: Scene,
  geo: BufferGeometry,
  materials: SceneMaterials,
  capacity: number,
  owned: BufferGeometry[],
  inkThickness = INK_THICKNESS,
): OutlinedBatch {
  const inkGeo = inflate(geo, inkThickness);
  owned.push(geo, inkGeo);
  return {
    lit: makeBatch(`${name}.lit`, scene, geo, materials.lit, capacity),
    ink: makeBatch(`${name}.ink`, scene, inkGeo, materials.ink, capacity),
  };
}

function isBoxVisible(
  wx: number,
  wy: number,
  wz: number,
  bounds: PieceCullBounds,
  camX: number,
  camZ: number,
  sideOffset: number,
  halfFrustumWidth: number,
  syBottom: number,
  syTop: number,
): boolean {
  const dx = wx - camX;
  const dz = wz - camZ;
  const sx = dx * CAMERA_COS_YAW - dz * CAMERA_SIN_YAW - sideOffset;
  const reachSx = bounds.halfX * CAMERA_COS_YAW + bounds.halfZ * CAMERA_SIN_YAW;
  if (sx + reachSx < -halfFrustumWidth - CULL_PAD || sx - reachSx > halfFrustumWidth + CULL_PAD) {
    return false;
  }
  const sy = -dx * SIN_YAW_SIN_EL - dz * COS_YAW_SIN_EL + wy * CAMERA_COS_EL;
  const reachSyXZ = bounds.halfX * SIN_YAW_SIN_EL + bounds.halfZ * COS_YAW_SIN_EL;
  if (sy + reachSyXZ + bounds.maxY * CAMERA_COS_EL < syBottom - CULL_PAD) {
    return false;
  }
  if (sy - reachSyXZ + bounds.minY * CAMERA_COS_EL > syTop + CULL_PAD) {
    return false;
  }
  return true;
}

/**
 * Pure 3D scene manager for Crab Crossing built on `src/arcade/kit3d/`.
 * Flat orthographic world (`curved: false`), instanced Guam pieces and rows,
 * strict draw-call & triangle budgets, and complete GPU disposal.
 */
export class CrossingWorld {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 120);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  readonly look: CrossingWorldLook;
  readonly islander: IslanderRig;

  private readonly ownedGeometries: BufferGeometry[] = [];
  private readonly allBatches: InstancedBatch[] = [];

  // Per-frame reusable scratch objects (zero allocations during update()).
  private readonly cameraStateScratch: MutableCrossingCameraState;
  private readonly poseScratch: MutableCrossingCameraPose = createCameraPoseScratch();
  private readonly rowBoundsScratch: VisibleRowBounds = { minRow: 0, maxRow: 0 };
  private readonly worldPtScratch: [number, number, number] = [0, 0, 0];
  private readonly rowKindByIndex = new Map<number, CrossingRowKind>();
  private readonly hopInputScratch: HopSampleInput = {
    fromRow: 0,
    fromCol: 4,
    toRow: 0,
    toCol: 4,
    progress: 0,
    direction: 'forward',
    crouch: 0,
    reducedMotion: false,
  };
  private readonly hopSampleScratch: MutableHopSample = createHopSampleScratch();
  private readonly islanderPoseScratch: CrossingIslanderPose;

  // Row ground strip batches (1 draw call per distinct surface look).
  private readonly sandLight: InstancedBatch;
  private readonly sandDark: InstancedBatch;
  private readonly grassLight: InstancedBatch;
  private readonly grassDark: InstancedBatch;
  private readonly roadPlain: InstancedBatch;
  private readonly roadDashed: InstancedBatch;
  private readonly tramRail: InstancedBatch;
  private readonly lagoonLight: InstancedBatch;
  private readonly lagoonDark: InstancedBatch;

  // Outlined playfield blocking props.
  private readonly palms: OutlinedBatch;
  private readonly hibiscus: OutlinedBatch;
  private readonly boulders: OutlinedBatch;

  // Lean un-inked off-playfield border scenery (keeps triangle budget lean while closing both coasts).
  private readonly borderPalms: InstancedBatch;
  private readonly borderHibiscus: InstancedBatch;
  private readonly borderBoulders: InstancedBatch;
  private readonly latteStones: InstancedBatch;
  private readonly seaTurtles: InstancedBatch;

  // Outlined vehicles & water rides (cars share one ink geometry across colour variants).
  private readonly carLits: InstancedBatch[];
  private readonly carInk: InstancedBatch;
  private readonly buses: OutlinedBatch;
  private readonly trams: OutlinedBatch;
  private readonly tramCars: OutlinedBatch;
  private readonly logs3: OutlinedBatch;
  private readonly logs4: OutlinedBatch;
  private readonly rafts: OutlinedBatch;
  private readonly canoes: OutlinedBatch;

  // Tram crossing warning lights: edge posts + post lenses + low kerb warning studs across cols 0..8.
  private readonly crossingPosts: OutlinedBatch;
  private readonly lampLeftOn: InstancedBatch;
  private readonly lampRightOn: InstancedBatch;
  private readonly lampLeftOff: InstancedBatch;
  private readonly lampRightOff: InstancedBatch;
  private readonly kerbStudOff: InstancedBatch;
  private readonly kerbLampRed: InstancedBatch;
  private readonly kerbLampAmber: InstancedBatch;

  // Collectibles & contact shadows.
  private readonly shells: InstancedBatch;
  private readonly shadowDiscs: InstancedBatch;
  private readonly shadowRects: InstancedBatch;

  constructor(world: WorldId, islanderLook: IslanderLook, initialCamera?: Pick<CrossingCameraInput, 'row' | 'col'>) {
    this.look = crossingLook(world);
    const init = createCrossingCamera(initialCamera ?? { row: 0, col: 4 });
    this.cameraStateScratch = {
      camRow: init.camRow,
      camCol: init.camCol,
      sideOffset: init.sideOffset ?? 0,
      retreating: init.retreating,
    };
    this.islanderPoseScratch = {
      sample: this.hopSampleScratch,
      supportY: 0,
      progress: 0,
      crouch: 0,
      clock: 0,
      visible: true,
    };

    const L = this.look;
    this.scene.background = new Color(L.background);

    // Warm sunlit Guam lighting matching kit3d/scene's direction, tinted cleanly per world.
    this.scene.add(new HemisphereLight(L.hemiSky, L.hemiGround, L.hemiIntensity));
    this.scene.add(new AmbientLight('#FFFFFF', 0.14));
    const sun = new DirectionalLight(L.sunColor, L.sunIntensity);
    sun.position.set(-7, 11, 5);
    this.scene.add(sun);

    const track = (b: InstancedBatch) => {
      this.allBatches.push(b);
      return b;
    };
    const trackOutlined = (b: OutlinedBatch) => {
      this.allBatches.push(b.lit, b.ink);
      return b;
    };
    const strip = (name: string, geo: BufferGeometry, capacity: number) => {
      this.ownedGeometries.push(geo);
      return track(makeBatch(name, this.scene, geo, this.materials.lit, capacity));
    };

    const R = MAX_CULL_ROWS;

    // Ground strips: sized for every row in the cull window being the same kind.
    this.sandLight = strip('sandLight', restRowStrip('sand', false, L), R);
    this.sandDark = strip('sandDark', restRowStrip('sand', true, L), R);
    this.grassLight = strip('grassLight', restRowStrip('grass', false, L), R);
    this.grassDark = strip('grassDark', restRowStrip('grass', true, L), R);
    this.roadPlain = strip('roadPlain', roadRowStrip(false, false, L), R);
    this.roadDashed = strip('roadDashed', roadRowStrip(true, true, L), R);
    this.tramRail = strip('tramRail', tramRowStrip(L), R);
    this.lagoonLight = strip('lagoonLight', lagoonRowStrip(false, L), R);
    this.lagoonDark = strip('lagoonDark', lagoonRowStrip(true, L), R);

    // Outlined playfield blocking props (up to 9 columns per rest row).
    this.palms = trackOutlined(makeOutlinedBatch('palms', this.scene, coconutPalm(), this.materials, R * PLAYFIELD_COLUMNS, this.ownedGeometries));
    this.hibiscus = trackOutlined(makeOutlinedBatch('hibiscus', this.scene, hibiscusBush(), this.materials, R * PLAYFIELD_COLUMNS, this.ownedGeometries));
    this.boulders = trackOutlined(makeOutlinedBatch('boulders', this.scene, islandBoulder(), this.materials, R * PLAYFIELD_COLUMNS, this.ownedGeometries));

    // Lean un-inked border scenery (up to 6 border cols per rest row; 2 latte/turtles per row).
    this.borderPalms = strip('borderPalms', borderPalm(), R * REST_BORDER_COLS.length);
    this.borderHibiscus = strip('borderHibiscus', borderHibiscus(), R * REST_BORDER_COLS.length);
    this.borderBoulders = strip('borderBoulders', borderBoulder(), R * REST_BORDER_COLS.length);
    this.latteStones = strip('latteStones', latteStone(), R * 2);
    this.seaTurtles = strip('seaTurtles', seaTurtle(), R * 2);

    // Island cars share one inflated ink geometry across all colour variants to save draw calls.
    // Sized for up to 6 cars/row of ANY single colour across the full cull window.
    const maxCarsPerRow = 6;
    const carGeos = CAR_PALETTES.map((_, i) => islandCar(i));
    const carInkGeo = inflate(carGeos[0], INK_THICKNESS);
    this.ownedGeometries.push(...carGeos, carInkGeo);
    this.carLits = carGeos.map((g, i) =>
      track(makeBatch(`car.lit[${i}]`, this.scene, g, this.materials.lit, R * maxCarsPerRow)),
    );
    this.carInk = track(makeBatch('car.ink', this.scene, carInkGeo, this.materials.ink, R * maxCarsPerRow));

    // Larger vehicles and water rides: sized to MAX_CULL_ROWS × densest legal count per row.
    this.buses = trackOutlined(makeOutlinedBatch('buses', this.scene, hafaAdaiBus(), this.materials, R * 5, this.ownedGeometries));
    this.trams = trackOutlined(makeOutlinedBatch('trams', this.scene, islandTram(), this.materials, R * 2, this.ownedGeometries));
    this.tramCars = trackOutlined(makeOutlinedBatch('tramCars', this.scene, tramCar(), this.materials, R * 5, this.ownedGeometries));
    this.logs3 = trackOutlined(makeOutlinedBatch('logs3', this.scene, lagoonLog(3), this.materials, R * 5, this.ownedGeometries));
    this.logs4 = trackOutlined(makeOutlinedBatch('logs4', this.scene, lagoonLog(4), this.materials, R * 4, this.ownedGeometries));
    this.rafts = trackOutlined(makeOutlinedBatch('rafts', this.scene, bambooRaft(), this.materials, R * 6, this.ownedGeometries));
    this.canoes = trackOutlined(makeOutlinedBatch('canoes', this.scene, islandCanoe(), this.materials, R * 5, this.ownedGeometries));

    // Crossing lights: edge posts (2 per tram row) + kerb warning studs (18 per tram row).
    const cl = crossingLight();
    this.crossingPosts = trackOutlined(makeOutlinedBatch('crossingPosts', this.scene, cl.post, this.materials, R * 2, this.ownedGeometries));
    this.ownedGeometries.push(cl.lampLeft, cl.lampRight, cl.lampLeftOff, cl.lampRightOff);
    this.lampLeftOn = track(makeBatch('lampLeftOn', this.scene, cl.lampLeft, this.materials.glow, R * 2));
    this.lampRightOn = track(makeBatch('lampRightOn', this.scene, cl.lampRight, this.materials.glow, R * 2));
    this.lampLeftOff = track(makeBatch('lampLeftOff', this.scene, cl.lampLeftOff, this.materials.lit, R * 2));
    this.lampRightOff = track(makeBatch('lampRightOff', this.scene, cl.lampRightOff, this.materials.lit, R * 2));

    const kerb = tramKerbLights();
    const maxKerbPerRow = PLAYFIELD_COLUMNS * KERB_Z_OFFSETS.length;
    this.ownedGeometries.push(kerb.off, kerb.red, kerb.amber);
    this.kerbStudOff = track(makeBatch('kerbStudOff', this.scene, kerb.off, this.materials.lit, R * maxKerbPerRow));
    this.kerbLampRed = track(makeBatch('kerbLampRed', this.scene, kerb.red, this.materials.glow, R * maxKerbPerRow));
    this.kerbLampAmber = track(makeBatch('kerbLampAmber', this.scene, kerb.amber, this.materials.glow, R * maxKerbPerRow));

    // Shells & contact shadows (up to 9 shells/row, 15 disc shadows/row, 6 vehicle rect shadows/row).
    const shellGeo = collectibleShell();
    const discGeo = contactShadowDisc(0.42, 12);
    const rectGeo = contactShadowRect(1, 0.82, 0, 0);
    this.ownedGeometries.push(shellGeo, discGeo, rectGeo);
    this.shells = track(makeBatch('shells', this.scene, shellGeo, this.materials.gold, R * PLAYFIELD_COLUMNS));
    this.shadowDiscs = track(
      makeBatch('shadowDiscs', this.scene, discGeo, this.materials.shadow, R * (PLAYFIELD_COLUMNS + REST_BORDER_COLS.length), -1),
    );
    this.shadowRects = track(makeBatch('shadowRects', this.scene, rectGeo, this.materials.shadow, R * maxCarsPerRow, -1));

    // Player's Islander rig with front face enabled for the 46° orthographic camera.
    this.islander = buildIslander(islanderLook, { face: true, materials: this.materials });
    this.scene.add(this.islander.root);
  }

  /** Return an immutable snapshot copy of the current camera state (never mutated by later frames). */
  get cameraState(): CrossingCameraState {
    return {
      camRow: this.cameraStateScratch.camRow,
      camCol: this.cameraStateScratch.camCol,
      sideOffset: this.cameraStateScratch.sideOffset,
      retreating: this.cameraStateScratch.retreating,
    };
  }

  /** Copy the current camera state into a caller-owned scratch object without allocating. */
  readCameraState(out: MutableCrossingCameraState): CrossingCameraState {
    out.camRow = this.cameraStateScratch.camRow;
    out.camCol = this.cameraStateScratch.camCol;
    out.sideOffset = this.cameraStateScratch.sideOffset;
    out.retreating = this.cameraStateScratch.retreating;
    return out;
  }

  /** Reset camera state directly (used on run restart or deterministic still framing). */
  setCameraState(state: CrossingCameraState): void {
    this.cameraStateScratch.camRow = state.camRow;
    this.cameraStateScratch.camCol = state.camCol;
    this.cameraStateScratch.sideOffset = state.sideOffset ?? 0;
    this.cameraStateScratch.retreating = state.retreating;
  }

  /** Step the pure camera and lay out every row, piece, border prop and the Islander for one frame. */
  update(frame: CrossingSceneFrame, dt: number): void {
    stepCrossingCamera(this.cameraStateScratch, frame.camera, dt, this.cameraStateScratch);
    const pose = cameraPose(this.cameraStateScratch, frame.camera.width, frame.camera.height, this.poseScratch);
    applyCrossingCamera(this.camera, pose);

    for (let i = 0; i < this.allBatches.length; i++) {
      this.allBatches[i].count = 0;
    }

    // Cull rows and every instanced piece strictly to what the camera sees across all viewports.
    const camRow = this.cameraStateScratch.camRow;
    const camCol = this.cameraStateScratch.camCol;
    const sideOffset = this.cameraStateScratch.sideOffset;
    const bounds = visibleRowBounds(camRow, pose.rowsVisible, pose.frustumWidth, this.rowBoundsScratch, sideOffset);
    const minVisibleRow = bounds.minRow;
    const maxVisibleRow = bounds.maxRow;
    const halfFrustumWidth = pose.frustumWidth * 0.5;
    const syTop = REST_SCREEN_Y * pose.frustumHeight;
    const syBottom = -(1 - REST_SCREEN_Y) * pose.frustumHeight;
    const camX = camCol - 4;
    const camZ = -camRow;

    // Index rows so adjacent road dashes, tram post clearance and Islander support read cleanly.
    const rowKindByIndex = this.rowKindByIndex;
    rowKindByIndex.clear();
    for (let i = 0; i < frame.rows.length; i++) {
      const r = frame.rows[i];
      rowKindByIndex.set(r.row, r.kind);
    }

    const pt = this.worldPtScratch;

    for (let i = 0; i < frame.rows.length; i++) {
      const r = frame.rows[i];
      if (r.row < minVisibleRow || r.row > maxVisibleRow) continue;
      const z = -r.row;
      const alt = Math.abs(r.row) % 2 === 1;
      const surfY = ROW_SURFACE_Y[r.kind];

      // 1. Ground strip.
      switch (r.kind) {
        case 'sand':
          pushMatrix(alt ? this.sandDark : this.sandLight, 0, 0, z);
          break;
        case 'grass':
          pushMatrix(alt ? this.grassDark : this.grassLight, 0, 0, z);
          break;
        case 'road': {
          const dashed = r.dashedNear ?? rowKindByIndex.get(r.row - 1) === 'road';
          pushMatrix(dashed ? this.roadDashed : this.roadPlain, 0, 0, z);
          break;
        }
        case 'tram':
          pushMatrix(this.tramRail, 0, 0, z);
          break;
        case 'lagoon':
          pushMatrix(alt ? this.lagoonDark : this.lagoonLight, 0, 0, z);
          break;
      }

      // 2. Playfield blocking props on rest strips (culled by real 3D reach).
      if (r.obstacles) {
        for (let j = 0; j < r.obstacles.length; j++) {
          const ob = r.obstacles[j];
          gridToWorld(r.row, ob.col, surfY, pt);
          const ox = pt[0];
          const oz = pt[2];
          if (!isBoxVisible(ox, surfY, oz, OBSTACLE_CULL_BOUNDS[ob.kind], camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) {
            continue;
          }
          const rot = ((hashInt(r.row * 31 + ob.col * 17) % 8) / 8) * Math.PI * 2;
          if (ob.kind === 'palm') {
            pushOutlined(this.palms, ox, surfY, oz, rot);
            pushMatrix(this.shadowDiscs, ox + 0.08, surfY + 0.015, oz + 0.06, 0, 1.05, 1, 1.05);
          } else if (ob.kind === 'hibiscus') {
            pushOutlined(this.hibiscus, ox, surfY, oz, rot);
            pushMatrix(this.shadowDiscs, ox, surfY + 0.015, oz, 0, 0.92, 1, 0.92);
          } else {
            pushOutlined(this.boulders, ox, surfY, oz, rot);
            pushMatrix(this.shadowDiscs, ox, surfY + 0.015, oz, 0, 0.95, 1, 0.95);
          }
        }
      }

      // 3. Collectible shells (sand, grass, road; culled by real 3D reach).
      if (r.shells) {
        for (let j = 0; j < r.shells.length; j++) {
          const sh = r.shells[j];
          gridToWorld(r.row, sh.col, surfY, pt);
          const sx = pt[0];
          const sz = pt[2];
          if (!isBoxVisible(sx, surfY, sz, SHELL_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) {
            continue;
          }
          const phase = frame.clock * 3.1 + (sh.id ?? r.row * 13 + sh.col) * 0.9;
          const bob = frame.reducedMotion ? 0.04 : 0.05 + Math.sin(phase) * 0.035;
          const rock = frame.reducedMotion ? 0.25 : 0.25 + Math.sin(phase * 0.8) * 0.35;
          pushMatrix(this.shells, sx, surfY + bob, sz, rock);
          pushMatrix(this.shadowDiscs, sx, surfY + 0.014, sz, 0, 0.56, 1, 0.56);
        }
      }

      // 4. Moving vehicles, trams and water rides (shared contract: col is centre, dir +1 -> +x, -1 -> -x).
      if (r.movers) {
        for (let j = 0; j < r.movers.length; j++) {
          const mv = r.movers[j];
          gridToWorld(r.row, mv.col, surfY, pt);
          const mx = pt[0];
          const mz = pt[2];
          if (!isBoxVisible(mx, surfY, mz, MOVER_CULL_BOUNDS[mv.kind], camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) {
            continue;
          }
          const ry = mv.direction > 0 ? 0 : Math.PI;
          switch (mv.kind) {
            case 'car': {
              const v = ((mv.variant ?? Math.abs(r.row)) % this.carLits.length + this.carLits.length) % this.carLits.length;
              pushMatrix(this.carLits[v], mx, surfY, mz, ry);
              pushMatrix(this.carInk, mx, surfY, mz, ry);
              pushMatrix(this.shadowRects, mx, surfY + 0.014, mz, 0, 1.88, 1, 0.94);
              break;
            }
            case 'bus':
              pushOutlined(this.buses, mx, surfY, mz, ry);
              pushMatrix(this.shadowRects, mx, surfY + 0.014, mz, 0, 2.9, 1, 1.02);
              break;
            case 'tram':
              pushOutlined(this.trams, mx, surfY + 0.09, mz, ry);
              pushMatrix(this.shadowRects, mx, surfY + 0.016, mz, 0, 8.9, 1, 1.02);
              break;
            case 'tramCar':
              pushOutlined(this.tramCars, mx, surfY + 0.09, mz, ry);
              pushMatrix(this.shadowRects, mx, surfY + 0.016, mz, 0, 2.9, 1, 1.02);
              break;
            case 'log3':
              pushOutlined(this.logs3, mx, surfY + 0.04, mz, ry);
              break;
            case 'log4':
              pushOutlined(this.logs4, mx, surfY + 0.04, mz, ry);
              break;
            case 'raft':
              pushOutlined(this.rafts, mx, surfY + 0.04, mz, ry);
              break;
            case 'canoe':
              pushOutlined(this.canoes, mx, surfY + 0.04, mz, ry);
              break;
          }
        }
      }

      // 5. Tram crossing lights: edge posts ONLY when the previous row is a rest strip (so posts never
      // stand in an adjacent traffic or water lane) + low kerb studs across columns 0..8.
      if (r.kind === 'tram') {
        const warn = r.tramWarning ?? 'off';
        const active = warn === 'warn' || warn === 'passing';
        const blinkPhase = Math.floor(frame.clock * 4) % 2 === 0;
        const leftLit = active && (frame.reducedMotion || blinkPhase);
        const rightLit = active && (frame.reducedMotion || !blinkPhase);

        const prevKind = rowKindByIndex.get(r.row - 1);
        if (prevKind === 'sand' || prevKind === 'grass') {
          const postY = 0.03;
          for (let p = 0; p < POST_COLS.length; p++) {
            gridToWorld(r.row, POST_COLS[p], postY, pt);
            const lx = pt[0];
            const posZ = pt[2] + POST_Z_OFFSET;
            if (!isBoxVisible(lx, postY, posZ, POST_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) {
              continue;
            }
            pushOutlined(this.crossingPosts, lx, postY, posZ, 0);
            pushMatrix(leftLit ? this.lampLeftOn : this.lampLeftOff, lx, postY, posZ, 0);
            pushMatrix(rightLit ? this.lampRightOn : this.lampRightOff, lx, postY, posZ, 0);
            pushMatrix(this.shadowDiscs, lx, postY + 0.014, posZ, 0, 0.52, 1, 0.52);
          }
        }

        // Low, flat warning studs along both kerbs across columns 0..8 so warnings stay in view on phones.
        const kerbY = surfY + 0.005;
        const phaseFlip = frame.reducedMotion ? 0 : (blinkPhase ? 0 : 1);
        for (let k = 0; k < KERB_Z_OFFSETS.length; k++) {
          const kz = z + KERB_Z_OFFSETS[k];
          for (let col = 0; col < PLAYFIELD_COLUMNS; col++) {
            const kx = col - 4;
            if (!isBoxVisible(kx, kerbY, kz, KERB_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) {
              continue;
            }
            if (!active) {
              pushMatrix(this.kerbStudOff, kx, kerbY, kz, 0);
            } else {
              const isRed = ((col + k + phaseFlip) & 1) === 0;
              pushMatrix(isRed ? this.kerbLampRed : this.kerbLampAmber, kx, kerbY, kz, 0);
            }
          }
        }
      }

      // 6. Side scenery closing both sides of the 9-column playfield (cols < 0 and cols > 8).
      this.placeBorderScenery(
        r,
        surfY,
        frame.clock,
        frame.reducedMotion,
        camX,
        camZ,
        sideOffset,
        halfFrustumWidth,
        syBottom,
        syTop,
      );
    }

    // Flush updated instance counts and invalidate cached raycast bounds so empty pools cost 0 draw calls.
    for (let i = 0; i < this.allBatches.length; i++) {
      const batch = this.allBatches[i];
      batch.mesh.count = batch.count;
      batch.mesh.visible = batch.count > 0;
      batch.mesh.boundingSphere = null;
      batch.mesh.boundingBox = null;
      if (batch.count > 0) batch.mesh.instanceMatrix.needsUpdate = true;
    }

    // 7. Pose the player's Islander using pre-allocated scratch records.
    const hi = this.hopInputScratch;
    hi.fromRow = frame.islander.fromRow;
    hi.fromCol = frame.islander.fromCol;
    hi.toRow = frame.islander.toRow;
    hi.toCol = frame.islander.toCol;
    hi.progress = frame.islander.progress;
    hi.direction = frame.islander.direction;
    hi.crouch = frame.islander.crouch;
    hi.reducedMotion = frame.reducedMotion;
    const hop = sampleHop(hi, this.hopSampleScratch);

    const currentRowKind = rowKindByIndex.get(Math.round(hop.row)) ?? 'sand';
    const defaultSupportY = currentRowKind === 'lagoon' ? 0.04 : ROW_SURFACE_Y[currentRowKind];
    const ip = this.islanderPoseScratch;
    ip.supportY = frame.islander.supportY ?? defaultSupportY;
    ip.progress = frame.islander.progress;
    ip.crouch = frame.islander.crouch;
    ip.clock = frame.clock;
    ip.visible = frame.islander.visible;
    poseCrossingIslander(this.islander, ip);
    const { offset, turn, scale } = frame.islander,
      root = this.islander.root;
    if (offset) root.position.set(root.position.x + offset.x, root.position.y + offset.y, root.position.z + offset.z);
    if (turn) root.rotation.y += turn;
    if (scale) root.scale.set(root.scale.x * scale.x, root.scale.y * scale.y, root.scale.z * scale.z);
    frame.islander.pose?.(this.islander);

    this.scene.updateMatrixWorld(true);
  }

  /**
   * Populate deterministic Guam scenery outside columns 0..8 so both sides of the playfield
   * feel closed and alive. Latte stones and sea turtles appear strictly outside playable columns,
   * border scenery uses lean un-inked geometry culled to the exact 2D frustum, edge columns (-1, 9)
   * stay clear of tall props right before tram rows, and sea turtles & reef boulders sit strictly
   * beyond the maximum reach of any log so they never overlap or disappear while a log passes.
   */
  private placeBorderScenery(
    r: CrossingRowData,
    surfY: number,
    clock: number,
    reducedMotion: boolean,
    camX: number,
    camZ: number,
    sideOffset: number,
    halfFrustumWidth: number,
    syBottom: number,
    syTop: number,
  ): void {
    const row = r.row;
    const kind = r.kind;
    const z = -row;
    const pt = this.worldPtScratch;

    if (kind === 'sand' || kind === 'grass') {
      const apronY = surfY + 0.03;
      const beforeTram = this.rowKindByIndex.get(row + 1) === 'tram';
      for (let i = 0; i < REST_BORDER_COLS.length; i++) {
        const col = REST_BORDER_COLS[i];
        const edge = col === -1 || col === 9;
        // Never place palms or other tall props on edge columns (-1, 9) right before a tram row
        // so nothing hides the crossing post lamps or clips the post base.
        if (beforeTram && edge) continue;

        const h = hashInt(row * 97 + col * 31 + 7);
        if (!edge && h % 3 !== 0) continue;
        gridToWorld(row, col, apronY, pt);
        const bx = pt[0];
        const rot = ((h >>> 4) % 8) * (Math.PI / 4);
        const pick = (h >>> 8) % 10;
        const isLatte =
          (col === -1 && Math.abs(row) % 4 === 0) ||
          (col === 9 && Math.abs(row) % 4 === 2);
        if (isLatte) {
          if (!isBoxVisible(bx, apronY, z, LATTE_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) continue;
          pushMatrix(this.latteStones, bx, apronY, z, col < 0 ? 0.22 : -0.22);
          pushMatrix(this.shadowDiscs, bx, apronY + 0.015, z, 0, 0.92, 1, 0.92);
        } else if (pick <= 4) {
          if (!isBoxVisible(bx, apronY, z, BORDER_PALM_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) continue;
          pushMatrix(this.borderPalms, bx, apronY, z, rot);
          pushMatrix(this.shadowDiscs, bx + 0.06, apronY + 0.015, z + 0.05, 0, 1.0, 1, 1.0);
        } else if (pick <= 7) {
          if (!isBoxVisible(bx, apronY, z, BORDER_HIBISCUS_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) continue;
          pushMatrix(this.borderHibiscus, bx, apronY, z, rot);
          pushMatrix(this.shadowDiscs, bx, apronY + 0.015, z, 0, 0.9, 1, 0.9);
        } else {
          if (!isBoxVisible(bx, apronY, z, BORDER_BOULDER_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) continue;
          pushMatrix(this.borderBoulders, bx, apronY, z, rot);
          pushMatrix(this.shadowDiscs, bx, apronY + 0.015, z, 0, 0.92, 1, 0.92);
        }
      }
      return;
    }

    if (kind === 'lagoon') {
      // Friendly green sea turtles and outer reef boulders sit permanently beyond the farthest
      // reach of any log (engine visibleThings max log4 edge is col -5.5 / +13.5, |x| = 9.5),
      // so no log can ever touch them and they never disappear while a log passes.
      for (let i = 0; i < LAGOON_SIDES.length; i++) {
        const side = LAGOON_SIDES[i];
        const h = hashInt(row * 131 + side * 53 + 19);
        if (h % 3 !== 0) {
          const jitter = ((h >>> 4) % 2) * 0.45;
          const col = side < 0 ? -6.1 - jitter : 14.1 + jitter;
          gridToWorld(row, col, surfY, pt);
          if (isBoxVisible(pt[0], surfY, z, TURTLE_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) {
            const bob = reducedMotion ? 0 : Math.sin(clock * 2.1 + row * 1.3 + side) * 0.02;
            const swimYaw = side < 0 ? 0.25 : Math.PI - 0.25;
            pushMatrix(this.seaTurtles, pt[0], surfY + 0.02 + bob, z, swimYaw);
          }
        }
        const farCol = side < 0 ? -7.4 - ((h >>> 5) % 2) * 0.8 : 15.4 + ((h >>> 5) % 2) * 0.8;
        gridToWorld(row, farCol, surfY, pt);
        if (isBoxVisible(pt[0], surfY, z, BORDER_BOULDER_CULL_BOUNDS, camX, camZ, sideOffset, halfFrustumWidth, syBottom, syTop)) {
          pushMatrix(this.borderBoulders, pt[0], surfY + 0.02, z, ((h >>> 5) % 8) * 0.7);
        }
      }
    }
  }

  /** Count visible draw calls and rendered triangles across the scene graph (matches WebGL render counts). */
  measureFrameStats(): FrameRenderStats {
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

  /** Free every geometry, instanced mesh buffer, Islander rig and scene material created by this world. */
  dispose(): void {
    this.islander.dispose();
    disposeScene(this.scene, this.ownedGeometries);
    this.materials.dispose();
    this.ownedGeometries.length = 0;
    this.allBatches.length = 0;
    this.rowKindByIndex.clear();
  }
}
