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
  cameraPose,
  createCrossingCamera,
  gridToWorld,
  stepCrossingCamera,
  type CrossingCameraInput,
  type CrossingCameraState,
} from './camera';
import { poseCrossingIslander, sampleHop, type HopDirection } from './hop';
import { crossingLook, type CrossingWorldLook } from './look';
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
  latteStone,
  seaTurtle,
  tramCar,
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
  readonly mesh: InstancedMesh;
  readonly capacity: number;
  count: number;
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

/** Deterministic unsigned integer hash for reproducible border scenery without Math.random. */
function hashInt(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function makeBatch(scene: Scene, geo: BufferGeometry, mat: Material, capacity: number, renderOrder = 0): InstancedBatch {
  const mesh = new InstancedMesh(geo, mat, capacity);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  scene.add(mesh);
  return { mesh, capacity, count: 0 };
}

function pushMatrix(batch: InstancedBatch, x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1): void {
  if (batch.count >= batch.capacity) return;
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
    lit: makeBatch(scene, geo, materials.lit, capacity),
    ink: makeBatch(scene, inkGeo, materials.ink, capacity),
  };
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
  cameraState: CrossingCameraState;

  private readonly ownedGeometries: BufferGeometry[] = [];
  private readonly allBatches: InstancedBatch[] = [];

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

  // Outlined static & scenery pieces.
  private readonly palms: OutlinedBatch;
  private readonly hibiscus: OutlinedBatch;
  private readonly boulders: OutlinedBatch;
  private readonly latteStones: OutlinedBatch;
  private readonly seaTurtles: OutlinedBatch;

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

  // Tram crossing warning lights (posts + glowing/unlit left & right lenses).
  private readonly crossingPosts: OutlinedBatch;
  private readonly lampLeftOn: InstancedBatch;
  private readonly lampRightOn: InstancedBatch;
  private readonly lampLeftOff: InstancedBatch;
  private readonly lampRightOff: InstancedBatch;

  // Collectibles & contact shadows.
  private readonly shells: InstancedBatch;
  private readonly shadowDiscs: InstancedBatch;
  private readonly shadowRects: InstancedBatch;

  constructor(world: WorldId, islanderLook: IslanderLook, initialCamera?: Pick<CrossingCameraInput, 'row' | 'col'>) {
    this.look = crossingLook(world);
    this.cameraState = createCrossingCamera(initialCamera ?? { row: 0, col: 4 });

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
    const strip = (geo: BufferGeometry, capacity: number) => {
      this.ownedGeometries.push(geo);
      return track(makeBatch(this.scene, geo, this.materials.lit, capacity));
    };

    // Ground strips (supports up to 48 visible rows per type comfortably).
    this.sandLight = strip(restRowStrip('sand', false, L), 36);
    this.sandDark = strip(restRowStrip('sand', true, L), 36);
    this.grassLight = strip(restRowStrip('grass', false, L), 36);
    this.grassDark = strip(restRowStrip('grass', true, L), 36);
    this.roadPlain = strip(roadRowStrip(false, false, L), 36);
    this.roadDashed = strip(roadRowStrip(true, true, L), 36);
    this.tramRail = strip(tramRowStrip(L), 24);
    this.lagoonLight = strip(lagoonRowStrip(false, L), 36);
    this.lagoonDark = strip(lagoonRowStrip(true, L), 36);

    // Static & border scenery props.
    this.palms = trackOutlined(makeOutlinedBatch(this.scene, coconutPalm(), this.materials, 140, this.ownedGeometries));
    this.hibiscus = trackOutlined(makeOutlinedBatch(this.scene, hibiscusBush(), this.materials, 120, this.ownedGeometries));
    this.boulders = trackOutlined(makeOutlinedBatch(this.scene, islandBoulder(), this.materials, 120, this.ownedGeometries));
    this.latteStones = trackOutlined(makeOutlinedBatch(this.scene, latteStone(), this.materials, 48, this.ownedGeometries));
    this.seaTurtles = trackOutlined(makeOutlinedBatch(this.scene, seaTurtle(), this.materials, 48, this.ownedGeometries));

    // Island cars share one inflated ink geometry across all colour variants to save draw calls.
    const carGeos = CAR_PALETTES.map((_, i) => islandCar(i));
    const carInkGeo = inflate(carGeos[0], INK_THICKNESS);
    this.ownedGeometries.push(...carGeos, carInkGeo);
    this.carLits = carGeos.map(g => track(makeBatch(this.scene, g, this.materials.lit, 36)));
    this.carInk = track(makeBatch(this.scene, carInkGeo, this.materials.ink, 96));

    // Larger vehicles and water rides.
    this.buses = trackOutlined(makeOutlinedBatch(this.scene, hafaAdaiBus(), this.materials, 36, this.ownedGeometries));
    this.trams = trackOutlined(makeOutlinedBatch(this.scene, islandTram(), this.materials, 16, this.ownedGeometries));
    this.tramCars = trackOutlined(makeOutlinedBatch(this.scene, tramCar(), this.materials, 24, this.ownedGeometries));
    this.logs3 = trackOutlined(makeOutlinedBatch(this.scene, lagoonLog(3), this.materials, 48, this.ownedGeometries));
    this.logs4 = trackOutlined(makeOutlinedBatch(this.scene, lagoonLog(4), this.materials, 48, this.ownedGeometries));
    this.rafts = trackOutlined(makeOutlinedBatch(this.scene, bambooRaft(), this.materials, 48, this.ownedGeometries));
    this.canoes = trackOutlined(makeOutlinedBatch(this.scene, islandCanoe(), this.materials, 48, this.ownedGeometries));

    // Crossing lights.
    const cl = crossingLight();
    this.crossingPosts = trackOutlined(makeOutlinedBatch(this.scene, cl.post, this.materials, 32, this.ownedGeometries));
    this.ownedGeometries.push(cl.lampLeft, cl.lampRight, cl.lampLeftOff, cl.lampRightOff);
    this.lampLeftOn = track(makeBatch(this.scene, cl.lampLeft, this.materials.glow, 32));
    this.lampRightOn = track(makeBatch(this.scene, cl.lampRight, this.materials.glow, 32));
    this.lampLeftOff = track(makeBatch(this.scene, cl.lampLeftOff, this.materials.lit, 32));
    this.lampRightOff = track(makeBatch(this.scene, cl.lampRightOff, this.materials.lit, 32));

    // Shells & contact shadows.
    const shellGeo = collectibleShell();
    const discGeo = contactShadowDisc(0.42, 12);
    const rectGeo = contactShadowRect(1, 0.82, 0, 0);
    this.ownedGeometries.push(shellGeo, discGeo, rectGeo);
    this.shells = track(makeBatch(this.scene, shellGeo, this.materials.gold, 80));
    this.shadowDiscs = track(makeBatch(this.scene, discGeo, this.materials.shadow, 240, -1));
    this.shadowRects = track(makeBatch(this.scene, rectGeo, this.materials.shadow, 120, -1));

    // Player's Islander rig with front face enabled for the 46° orthographic camera.
    this.islander = buildIslander(islanderLook, { face: true, materials: this.materials });
    this.scene.add(this.islander.root);
  }

  /** Reset camera state directly (used on run restart or deterministic still framing). */
  setCameraState(state: CrossingCameraState): void {
    this.cameraState = state;
  }

  /** Step the pure camera and lay out every row, piece, border prop and the Islander for one frame. */
  update(frame: CrossingSceneFrame, dt: number): void {
    this.cameraState = stepCrossingCamera(this.cameraState, frame.camera, dt);
    const pose = cameraPose(this.cameraState, frame.camera.width, frame.camera.height);
    applyCrossingCamera(this.camera, pose);

    for (const batch of this.allBatches) batch.count = 0;

    // Cull rows strictly outside the visible camera band so off-screen rows never spend GPU triangles.
    const minVisibleRow = Math.floor(this.cameraState.camRow - (pose.rowsVisible * 0.45 + 3));
    const maxVisibleRow = Math.ceil(this.cameraState.camRow + (pose.rowsVisible * 0.95 + 4));

    // Index road rows so adjacent road rows automatically show lane divider dashes.
    const rowKindByIndex = new Map<number, CrossingRowKind>();
    for (const r of frame.rows) rowKindByIndex.set(r.row, r.kind);

    for (const r of frame.rows) {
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

      // 2. Playfield blocking props on rest strips.
      if (r.obstacles) {
        for (const ob of r.obstacles) {
          const [ox, , oz] = gridToWorld(r.row, ob.col, surfY);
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

      // 3. Collectible shells (sand, grass, road).
      if (r.shells) {
        for (const sh of r.shells) {
          const [sx, , sz] = gridToWorld(r.row, sh.col, surfY);
          const phase = frame.clock * 3.1 + (sh.id ?? r.row * 13 + sh.col) * 0.9;
          const bob = frame.reducedMotion ? 0.04 : 0.05 + Math.sin(phase) * 0.035;
          const rock = frame.reducedMotion ? 0.25 : 0.25 + Math.sin(phase * 0.8) * 0.35;
          pushMatrix(this.shells, sx, surfY + bob, sz, rock);
          pushMatrix(this.shadowDiscs, sx, surfY + 0.014, sz, 0, 0.56, 1, 0.56);
        }
      }

      // 4. Moving vehicles, trams and water rides (shared contract: col is centre, dir +1 -> +x, -1 -> -x).
      if (r.movers) {
        for (const mv of r.movers) {
          const [mx, , mz] = gridToWorld(r.row, mv.col, surfY);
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

      // 5. Tram crossing lights flanking the playfield on every tram row.
      if (r.kind === 'tram') {
        const warn = r.tramWarning ?? 'off';
        const active = warn === 'warn' || warn === 'passing';
        const blinkPhase = Math.floor(frame.clock * 4) % 2 === 0;
        const leftLit = active && (frame.reducedMotion || blinkPhase);
        const rightLit = active && (frame.reducedMotion || !blinkPhase);
        // Sit just outside the rails on the near side so trams clear cleanly and lights read clearly.
        for (const col of [-0.75, 8.75]) {
          const [lx, , lz] = gridToWorld(r.row, col, surfY);
          const posZ = lz + 0.42;
          pushOutlined(this.crossingPosts, lx, surfY, posZ, 0);
          pushMatrix(leftLit ? this.lampLeftOn : this.lampLeftOff, lx, surfY, posZ, 0);
          pushMatrix(rightLit ? this.lampRightOn : this.lampRightOff, lx, surfY, posZ, 0);
          pushMatrix(this.shadowDiscs, lx, surfY + 0.014, posZ, 0, 0.55, 1, 0.55);
        }
      }

      // 6. Side scenery closing both sides of the 9-column playfield (cols < 0 and cols > 8).
      this.placeBorderScenery(r.row, r.kind, surfY, frame.clock, frame.reducedMotion);
    }

    // Flush updated instance counts and toggle visibility so empty pools cost 0 draw calls.
    for (const batch of this.allBatches) {
      batch.mesh.count = batch.count;
      batch.mesh.visible = batch.count > 0;
      if (batch.count > 0) batch.mesh.instanceMatrix.needsUpdate = true;
    }

    // 7. Pose the player's Islander.
    const hop = sampleHop({
      fromRow: frame.islander.fromRow,
      fromCol: frame.islander.fromCol,
      toRow: frame.islander.toRow,
      toCol: frame.islander.toCol,
      progress: frame.islander.progress,
      direction: frame.islander.direction,
      crouch: frame.islander.crouch,
      reducedMotion: frame.reducedMotion,
    });
    const currentRowKind = rowKindByIndex.get(Math.round(hop.row)) ?? 'sand';
    const defaultSupportY = currentRowKind === 'lagoon' ? 0.04 : ROW_SURFACE_Y[currentRowKind];
    poseCrossingIslander(this.islander, {
      sample: hop,
      supportY: frame.islander.supportY ?? defaultSupportY,
      progress: frame.islander.progress,
      crouch: frame.islander.crouch,
      clock: frame.clock,
      visible: frame.islander.visible,
    });

    this.scene.updateMatrixWorld(true);
  }

  /**
   * Populate deterministic Guam scenery outside columns 0..8 so both sides of the playfield
   * feel closed and alive. Latte stones and sea turtles appear strictly outside playable columns.
   */
  private placeBorderScenery(
    row: number,
    kind: CrossingRowKind,
    surfY: number,
    clock: number,
    reducedMotion: boolean,
  ): void {
    const z = -row;
    if (kind === 'sand' || kind === 'grass') {
      const apronY = surfY + 0.03;
      const borderCols = [-3, -2, -1, 9, 10, 11];
      for (const col of borderCols) {
        const h = hashInt(row * 97 + col * 31 + 7);
        const edge = col === -1 || col === 9;
        // Edge columns (-1 and 9) always close the playfield; outer columns form a natural staggered grove.
        if (!edge && h % 3 !== 0) continue;
        const [bx] = gridToWorld(row, col, apronY);
        const rot = ((h >>> 4) % 8) * (Math.PI / 4);
        const pick = (h >>> 8) % 10;
        // Place iconic Guam latte stones reliably on alternating coast edges, never inside walkable columns.
        const isLatte =
          (col === -1 && Math.abs(row) % 4 === 0) ||
          (col === 9 && Math.abs(row) % 4 === 2);
        if (isLatte) {
          pushOutlined(this.latteStones, bx, apronY, z, col < 0 ? 0.22 : -0.22);
          pushMatrix(this.shadowDiscs, bx, apronY + 0.015, z, 0, 0.92, 1, 0.92);
        } else if (pick <= 4) {
          // Border trees/bushes omit ink outline (Lagoon Run rule: ink only on touchable playfield props)
          // so the 9-column playfield reads crisply and triangle counts stay lean.
          pushMatrix(this.palms.lit, bx, apronY, z, rot);
          pushMatrix(this.shadowDiscs, bx + 0.06, apronY + 0.015, z + 0.05, 0, 1.0, 1, 1.0);
        } else if (pick <= 7) {
          pushMatrix(this.hibiscus.lit, bx, apronY, z, rot);
          pushMatrix(this.shadowDiscs, bx, apronY + 0.015, z, 0, 0.9, 1, 0.9);
        } else {
          pushMatrix(this.boulders.lit, bx, apronY, z, rot);
          pushMatrix(this.shadowDiscs, bx, apronY + 0.015, z, 0, 0.92, 1, 0.92);
        }
      }
      return;
    }

    if (kind === 'lagoon') {
      // Friendly green sea turtles swimming peacefully in the near border lagoon (outside cols 0..8),
      // while outer reef boulders sit cleanly farther out so turtles and boulders never overlap.
      for (const side of [-1, 1] as const) {
        const h = hashInt(row * 131 + side * 53 + 19);
        if (h % 2 === 0) {
          const col = side < 0 ? -1.45 - (h % 2) * 0.75 : 9.45 + (h % 2) * 0.75;
          const [tx] = gridToWorld(row, col, surfY);
          const bob = reducedMotion ? 0 : Math.sin(clock * 2.1 + row * 1.3 + side) * 0.02;
          const swimYaw = side < 0 ? 0.25 : Math.PI - 0.25;
          pushOutlined(this.seaTurtles, tx, surfY + 0.02 + bob, z, swimYaw);
        }
        // Outer reef boulders along the far bank edge to close the view.
        const farCol = side < 0 ? -4.2 - (h % 2) * 0.9 : 12.2 + (h % 2) * 0.9;
        const [rx] = gridToWorld(row, farCol, surfY);
        pushMatrix(this.boulders.lit, rx, surfY + 0.02, z, ((h >>> 5) % 8) * 0.7);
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
      for (const child of obj.children) visit(child as typeof obj);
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
  }
}
