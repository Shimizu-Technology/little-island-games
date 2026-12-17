import {
  AmbientLight,
  InstancedMesh,
  OrthographicCamera,
  Scene,
  type BufferGeometry,
  type Mesh,
  type WebGLRenderer,
} from 'three';
import type { IslanderLook } from '../../../../islander/look';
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
  hashInt,
  INK_THICKNESS,
  isBoxVisible,
  makeBatch,
  makeOutlinedBatch,
  pushMatrix,
  pushOutlined,
  type CullView,
  type InstancedBatch,
  type OutlinedBatch,
  type PieceCullBounds,
} from './batches';
import {
  applyCrossingCamera,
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
import { REST_BORDER_COLS, WorldDressing } from './dressing';
import {
  createHopSampleScratch,
  poseCrossingIslander,
  sampleHop,
  type CrossingIslanderPose,
  type HopDirection,
  type HopSampleInput,
  type MutableHopSample,
} from './hop';
import {
  bambooRaft,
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
  shellOutline,
  tramCar,
  tramKerbLights,
} from './pieces';
import { ROW_SURFACE_Y, type CrossingRowKind } from './rows';
import { sceneryWorlds, type Scenery } from './scenery';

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

/** Maximum rows the cull window can hold at any supported aspect ratio (with spare headroom). */
export const MAX_CULL_ROWS = 26;

/** Crossing post columns outside the 9-column playfield (|x| = 4.9 > 4.5, clear of crossbuck). */
const POST_COLS: readonly number[] = [-0.9, 8.9];
/** Near-side Z offset for crossing posts so plinth (r=0.17) clears tram canopy overhang (+0.42). */
const POST_Z_OFFSET = 0.62;
/** Kerb light Z offsets along both sides of a tram row (outside rails ±0.25 and sleepers ±0.39). */
const KERB_Z_OFFSETS: readonly number[] = [-0.45, 0.45];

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
/** Mangrove Channels' clump: a whole square of roots and leaves. */
const CLUMP_CULL_BOUNDS: PieceCullBounds = { halfX: 0.64, halfZ: 0.64, minY: -0.05, maxY: 1.2 };

/**
 * Pure 3D scene manager for Crab Crossing built on `src/arcade/kit3d/`.
 * Flat orthographic world (`curved: false`), instanced Guam pieces and rows,
 * strict draw-call & triangle budgets, and complete GPU disposal.
 */
export class CrossingWorld {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 120);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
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

  /** Ground, side scenery and light, world by world. */
  readonly dressing: WorldDressing;
  private readonly view: CullView = { camX: 0, camZ: 0, sideOffset: 0, halfWidth: 0, syBottom: 0, syTop: 0 };
  /** Where the Islander stands, for the moonlight at their feet. */
  private readonly footing = { x: 0, y: 0, z: 0, shown: true };
  private warmed = false;

  // Outlined playfield blocking props.
  private readonly palms: OutlinedBatch;
  private readonly hibiscus: OutlinedBatch;
  private readonly boulders: OutlinedBatch;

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
  private readonly shellInk: InstancedBatch;
  private readonly shadowDiscs: InstancedBatch;
  private readonly shadowRects: InstancedBatch;

  constructor(scenery: Scenery, islanderLook: IslanderLook, initialCamera?: Pick<CrossingCameraInput, 'row' | 'col'>) {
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

    this.scene.add(new AmbientLight('#FFFFFF', 0.14));

    const track = (b: InstancedBatch) => {
      this.allBatches.push(b);
      return b;
    };
    const trackOutlined = (b: OutlinedBatch) => {
      this.allBatches.push(b.lit, b.ink);
      return b;
    };
    const R = MAX_CULL_ROWS;

    // Outlined playfield blocking props (up to 9 columns per rest row).
    this.palms = trackOutlined(makeOutlinedBatch('palms', this.scene, coconutPalm(), this.materials, R * PLAYFIELD_COLUMNS, this.ownedGeometries));
    this.hibiscus = trackOutlined(makeOutlinedBatch('hibiscus', this.scene, hibiscusBush(), this.materials, R * PLAYFIELD_COLUMNS, this.ownedGeometries));
    this.boulders = trackOutlined(makeOutlinedBatch('boulders', this.scene, islandBoulder(), this.materials, R * PLAYFIELD_COLUMNS, this.ownedGeometries));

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
    const shellInkGeo = shellOutline();
    this.ownedGeometries.push(shellGeo, shellInkGeo, discGeo, rectGeo);
    this.shells = track(makeBatch('shells', this.scene, shellGeo, this.materials.gold, R * PLAYFIELD_COLUMNS));
    this.shellInk = track(makeBatch('shells.ink', this.scene, shellInkGeo, this.materials.ink, R * PLAYFIELD_COLUMNS));
    this.shadowDiscs = track(
      makeBatch('shadowDiscs', this.scene, discGeo, this.materials.shadow, R * (PLAYFIELD_COLUMNS + REST_BORDER_COLS.length), -1),
    );
    this.shadowRects = track(makeBatch('shadowRects', this.scene, rectGeo, this.materials.shadow, R * maxCarsPerRow, -1));

    this.dressing = new WorldDressing(this.scene, scenery, this.materials, this.shadowDiscs, R, this.ownedGeometries);
    this.allBatches.push(...this.dressing.batches);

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
    const pose = cameraPose(this.cameraStateScratch, frame.camera.width, frame.camera.height, this.poseScratch, frame.camera.countingLevel);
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
    const view = this.view;
    view.camX = camCol - 4;
    view.camZ = -camRow;
    view.sideOffset = sideOffset;
    view.halfWidth = pose.frustumWidth * 0.5;
    view.syTop = REST_SCREEN_Y * pose.frustumHeight;
    view.syBottom = -(1 - REST_SCREEN_Y) * pose.frustumHeight;
    const dressing = this.dressing;
    dressing.light(camRow);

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
      const surfY = ROW_SURFACE_Y[r.kind];
      const dashed = r.kind === 'road' && (r.dashedNear ?? rowKindByIndex.get(r.row - 1) === 'road');
      // Mangrove Channels' solids are its own clumps; every other world has palms and hibiscus.
      const clumps = dressing.worldAt(r.row) === 'w4' ? dressing.clumps : null;

      // 1. Ground strip.
      dressing.ground(r, dashed, z);

      // 2. Playfield blocking props on rest strips (culled by real 3D reach).
      if (r.obstacles) {
        for (let j = 0; j < r.obstacles.length; j++) {
          const ob = r.obstacles[j];
          gridToWorld(r.row, ob.col, surfY, pt);
          const ox = pt[0];
          const oz = pt[2];
          if (!isBoxVisible(ox, surfY, oz, clumps ? CLUMP_CULL_BOUNDS : OBSTACLE_CULL_BOUNDS[ob.kind], view)) {
            continue;
          }
          const rot = ((hashInt(r.row * 31 + ob.col * 17) % 8) / 8) * Math.PI * 2;
          if (clumps && ob.kind !== 'boulder') {
            pushOutlined(clumps, ox, surfY, oz, rot);
            pushMatrix(this.shadowDiscs, ox, surfY + 0.015, oz, 0, 1.12, 1, 1.12);
          } else if (ob.kind === 'palm') {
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
          if (!isBoxVisible(sx, surfY, sz, SHELL_CULL_BOUNDS, view)) {
            continue;
          }
          const phase = frame.clock * 3.1 + (sh.id ?? r.row * 13 + sh.col) * 0.9;
          const bob = frame.reducedMotion ? 0.04 : 0.05 + Math.sin(phase) * 0.035;
          const rock = frame.reducedMotion ? 0.25 : 0.25 + Math.sin(phase * 0.8) * 0.35;
          pushMatrix(this.shells, sx, surfY + bob, sz, rock);
          pushMatrix(this.shellInk, sx, surfY + bob, sz, rock);
          pushMatrix(this.shadowDiscs, sx, surfY + 0.014, sz, 0, 0.56, 1, 0.56);
          dressing.glow(r.row, sx, surfY + 0.02, sz, 0.55);
        }
      }

      // 4. Moving vehicles, trams and water rides (shared contract: col is centre, dir +1 -> +x, -1 -> -x).
      if (r.movers) {
        for (let j = 0; j < r.movers.length; j++) {
          const mv = r.movers[j];
          gridToWorld(r.row, mv.col, surfY, pt);
          const mx = pt[0];
          const mz = pt[2];
          if (!isBoxVisible(mx, surfY, mz, MOVER_CULL_BOUNDS[mv.kind], view)) {
            continue;
          }
          const ry = mv.direction > 0 ? 0 : Math.PI;
          switch (mv.kind) {
            case 'car': {
              const v = ((mv.variant ?? Math.abs(r.row)) % this.carLits.length + this.carLits.length) % this.carLits.length;
              pushMatrix(this.carLits[v], mx, surfY, mz, ry);
              pushMatrix(this.carInk, mx, surfY, mz, ry);
              pushMatrix(this.shadowRects, mx, surfY + 0.014, mz, 0, 1.88, 1, 0.94);
              dressing.vehicle('car', r.row, mx, surfY, mz, mv.direction, ry);
              break;
            }
            case 'bus':
              pushOutlined(this.buses, mx, surfY, mz, ry);
              pushMatrix(this.shadowRects, mx, surfY + 0.014, mz, 0, 2.9, 1, 1.02);
              dressing.vehicle('bus', r.row, mx, surfY, mz, mv.direction, ry);
              break;
            case 'tram':
              pushOutlined(this.trams, mx, surfY + 0.09, mz, ry);
              pushMatrix(this.shadowRects, mx, surfY + 0.016, mz, 0, 8.9, 1, 1.02);
              dressing.vehicle('tram', r.row, mx, surfY + 0.09, mz, mv.direction, ry);
              break;
            case 'tramCar':
              pushOutlined(this.tramCars, mx, surfY + 0.09, mz, ry);
              pushMatrix(this.shadowRects, mx, surfY + 0.016, mz, 0, 2.9, 1, 1.02);
              dressing.vehicle('tramCar', r.row, mx, surfY + 0.09, mz, mv.direction, ry);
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
            if (!isBoxVisible(lx, postY, posZ, POST_CULL_BOUNDS, view)) {
              continue;
            }
            pushOutlined(this.crossingPosts, lx, postY, posZ, 0);
            pushMatrix(leftLit ? this.lampLeftOn : this.lampLeftOff, lx, postY, posZ, 0);
            pushMatrix(rightLit ? this.lampRightOn : this.lampRightOff, lx, postY, posZ, 0);
            pushMatrix(this.shadowDiscs, lx, postY + 0.014, posZ, 0, 0.52, 1, 0.52);
            dressing.glow(r.row, lx, postY + 0.02, posZ, 0.8);
          }
        }

        // Low, flat warning studs along both kerbs across columns 0..8 so warnings stay in view on phones.
        const kerbY = surfY + 0.005;
        const phaseFlip = frame.reducedMotion ? 0 : (blinkPhase ? 0 : 1);
        for (let k = 0; k < KERB_Z_OFFSETS.length; k++) {
          const kz = z + KERB_Z_OFFSETS[k];
          for (let col = 0; col < PLAYFIELD_COLUMNS; col++) {
            const kx = col - 4;
            if (!isBoxVisible(kx, kerbY, kz, KERB_CULL_BOUNDS, view)) {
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
      dressing.border(r, rowKindByIndex.get(r.row + 1) === 'tram', frame.clock, frame.reducedMotion, view);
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
    const footing = this.footing;
    footing.x = root.position.x;
    footing.y = ip.supportY + (currentRowKind === 'tram' ? 0.11 : 0.025);
    footing.z = root.position.z;
    footing.shown = frame.islander.visible !== false;
    dressing.sky(camRow, view, this.camera, footing, frame.clock, frame.reducedMotion);
    if (offset) root.position.set(root.position.x + offset.x, root.position.y + offset.y, root.position.z + offset.z);
    if (turn) root.rotation.y += turn;
    if (scale) root.scale.set(root.scale.x * scale.x, root.scale.y * scale.y, root.scale.z * scale.z);
    frame.islander.pose?.(this.islander);

    // Flush updated instance counts and invalidate cached raycast bounds so empty pools cost 0 draw calls.
    for (let i = 0; i < this.allBatches.length; i++) {
      const batch = this.allBatches[i];
      batch.mesh.count = batch.count;
      batch.mesh.visible = batch.count > 0;
      batch.mesh.boundingSphere = null;
      batch.mesh.boundingBox = null;
      if (batch.count > 0) batch.mesh.instanceMatrix.needsUpdate = true;
    }

    this.scene.updateMatrixWorld(true);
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
    // Endless meets the night's and the rain's shaders rows from now: make them ready with the first frame.
    if (!this.warmed) {
      this.warmed = true;
      if (sceneryWorlds(this.dressing.scenery).length > 1) renderer.compile(this.scene, this.camera);
    }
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
