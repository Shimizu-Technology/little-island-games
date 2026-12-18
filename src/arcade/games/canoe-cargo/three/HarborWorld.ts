import {
  AmbientLight,
  Box3,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  type BufferGeometry,
  type InstancedMesh,
  type Material,
  type WebGLRenderer,
} from 'three';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { buildIslander, type IslanderRig } from '../../../kit3d/islander';
import { createMaterials, inflate, type SceneMaterials } from '../../../kit3d/paint';
import { cargoKinds, type CargoKind } from '../engine';
import { finish, finishOutlined, makeBatch, makeInkedBatch, push, pushOutlined, reset, resetOutlined, type Batch, type OutlinedBatch } from './batches';
import { disposeHarbor } from './dispose';
import type { HarborCell, HarborSceneFrame } from './frame';
import { resolveHarborLook, type ResolvedHarborLook } from './look';
import {
  BADGE_Z,
  badgeGeometry,
  dockDeckGeometry,
  dropColumnGeometry,
  hash01,
  headlandGeometry,
  highWaterGlowGeometry,
  holdGeometry,
  lagoonGeometry,
  LANTERN_Z,
  lanternCellGeometry,
  parcelGeometry,
  parcelInkGeometry,
  pilingGeometry,
  RIM_HEIGHT,
  rescueFoamGeometry,
  sailingCanoeGeometry,
  skyGeometry,
  stuckCrateGeometry,
  WALL_THICK,
  WATER_Y,
  weatherParticleGeometry,
  HOLD_FRONT_Z,
  CARGO_INK,
} from './pieces';
import { buildPoko, type PokoModel } from './poko';
import { attachPaddle, poseHarborIslander, type Paddle } from './stance';
import {
  applyHarborCamera,
  cellToWorld,
  COS_PITCH,
  harborCameraPose,
  harborFraming,
  HOLD_COLS,
  HOLD_ROWS,
  ROW_STRETCH,
  screenToWorld,
  SIN_PITCH,
  type HarborFraming,
} from './view';

/** Pool sizes: a full hold plus its ceiling buffer, and the spec's maximum load with room to spare. */
export const HARBOR_POOLS = { parcels: (HOLD_ROWS + 3) * HOLD_COLS + 4, lantern: 8, canoes: 4, pilings: 24, weather: 56 } as const;

/** Depths (world z) of the dock, Poko's piling, the weather and the canoes sailing away behind the hold. */
export const HARBOR_DEPTH = { portraitDeckFront: -0.66, portraitDeckDepth: 2.2, portraitStand: -1.4, portraitPoko: -0.95, landscapeDeckFront: 1.1, landscapeDeckDepth: 2.4, landscapeStand: -0.1, landscapePoko: 0.55, weather: -8, canoes: -3 } as const;

export type HarborWorldOptions = {
  readonly outfit?: OutfitId;
  readonly atmosphere?: Atmosphere;
};

export type HarborFrameStats = { drawCalls: number; triangles: number };

const framingKey = (f: HarborFrameInput) => `${f.width}|${f.height}|${f.insets?.top}|${f.insets?.bottom}|${f.insets?.left}|${f.insets?.right}|${f.overlayTop}|${f.showButtons}|${f.mode}`;
type HarborFrameInput = Pick<HarborSceneFrame, 'width' | 'height' | 'insets' | 'overlayTop' | 'showButtons' | 'mode'>;
const lookKey = (a: Atmosphere) => `${a.timeOfDay}|${a.weather}`;

/**
 * The 3D Picnic Harbor: fixed camera, full-bleed lagoon and headland, the carved canoe hold, the
 * child's own Islander and Poko on the dock, and every Canoe Cargo model, drawn from a plain frame
 * each update. It owns no rules.
 */
export class HarborWorld {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 10);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  rig: IslanderRig;
  paddle: Paddle;
  poko: PokoModel;

  private framingNow: HarborFraming;
  private framingAt = '';
  private lookNow: ResolvedHarborLook;
  private lookAt = '';
  private outfitNow: OutfitId;
  private rigHeight = 1.8;

  private readonly hemi = new HemisphereLight('#E8F4FF', '#B8946A', 1.15);
  private readonly ambient = new AmbientLight('#FFFFFF', 0.18);
  private readonly sun = new DirectionalLight('#FFE9C7', 2.4);

  /** Transparent glows: the lantern light, and the foam column and high-water glow (vertex alpha). */
  private readonly lanternMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
  private readonly fxMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });

  /** Geometries this world built and still holds (freed on replace and on dispose). */
  private readonly owned = new Set<BufferGeometry>();

  private readonly sky: Mesh;
  private readonly lagoon: Mesh;
  private readonly headland: Mesh;
  private readonly holdBack: Mesh;
  private readonly holdFrame: Mesh;
  private readonly holdInk: Mesh;
  private readonly deck: Mesh;
  private readonly deckInk: Mesh;
  private readonly pilings: OutlinedBatch;
  private readonly parcels: Record<CargoKind, OutlinedBatch>;
  private readonly stuck: OutlinedBatch;
  private readonly badges: Batch;
  private readonly lantern: Batch;
  private readonly canoeBodies: OutlinedBatch;
  private readonly canoeSails: Batch;
  private readonly dropColumn: Mesh;
  private readonly highWater: Mesh;
  private readonly rescue: Mesh;
  private readonly weather: Batch;
  private weatherKind: Atmosphere['weather'] = 'clear';
  private readonly islanderHolder = new Group();
  private readonly pokoHolder = new Group();
  private pokoPiling = { x: 0, y: 0, z: 0, height: 0, scale: 1 };

  constructor(look: IslanderLook, options: HarborWorldOptions = {}) {
    const m = this.materials;
    this.scene.add(this.hemi, this.ambient, this.sun);
    this.outfitNow = options.outfit ?? 'island';
    this.lookNow = resolveHarborLook(options.atmosphere ?? defaultAtmosphere);
    this.framingNow = harborFraming(390, 844, { top: 47, bottom: 34, left: 0, right: 0 });

    const own = <G extends BufferGeometry>(g: G): G => { this.owned.add(g); return g; };
    const placeholder = () => own(new PlaneGeometry(1, 1));
    this.sky = new Mesh(placeholder(), m.glowFlat);
    this.sky.renderOrder = -10;
    this.lagoon = new Mesh(placeholder(), m.glowFlat);
    this.headland = new Mesh(placeholder(), m.litFlat);
    this.scene.add(this.sky, this.lagoon, this.headland);

    const hold = holdGeometry();
    this.holdBack = new Mesh(own(hold.back), m.lit);
    this.holdFrame = new Mesh(own(hold.frame), m.lit);
    this.holdInk = new Mesh(own(inflate(hold.frame, CARGO_INK)), m.ink);
    this.scene.add(this.holdBack, this.holdFrame, this.holdInk);

    this.deck = new Mesh(placeholder(), m.lit);
    this.deckInk = new Mesh(placeholder(), m.ink);
    this.scene.add(this.deck, this.deckInk);
    const piling = own(pilingGeometry());
    this.pilings = makeInkedBatch('pilings', this.scene, piling, own(inflate(piling, CARGO_INK)), m.lit, m.ink, HARBOR_POOLS.pilings);

    const parcelInk = own(parcelInkGeometry());
    this.parcels = Object.fromEntries(cargoKinds.map(kind => [kind, makeInkedBatch(`parcel.${kind}`, this.scene, own(parcelGeometry(kind)), parcelInk, m.lit, m.ink, HARBOR_POOLS.parcels)])) as Record<CargoKind, OutlinedBatch>;
    this.stuck = makeInkedBatch('stuck', this.scene, own(stuckCrateGeometry()), parcelInk, m.lit, m.ink, HARBOR_POOLS.parcels);
    this.badges = makeBatch('badges', this.scene, own(badgeGeometry()), m.glow, HARBOR_POOLS.parcels);
    this.lantern = makeBatch('lantern', this.scene, own(lanternCellGeometry()), this.lanternMat, HARBOR_POOLS.lantern, 1);

    const canoe = sailingCanoeGeometry();
    this.canoeBodies = makeInkedBatch('canoes', this.scene, own(canoe.body), own(inflate(canoe.body, CARGO_INK)), m.lit, m.ink, HARBOR_POOLS.canoes);
    this.canoeSails = makeBatch('canoes.sail', this.scene, own(canoe.sail), m.lit, HARBOR_POOLS.canoes);

    this.dropColumn = new Mesh(own(dropColumnGeometry()), this.fxMat);
    this.dropColumn.renderOrder = 2;
    this.highWater = new Mesh(own(highWaterGlowGeometry()), this.fxMat);
    this.highWater.renderOrder = 2;
    this.highWater.position.set(0, (HOLD_ROWS / 2) * ROW_STRETCH + RIM_HEIGHT - 0.12, HOLD_FRONT_Z + 0.14);
    this.rescue = new Mesh(own(rescueFoamGeometry()), m.glow);
    for (const mesh of [this.dropColumn, this.highWater, this.rescue]) { mesh.visible = false; this.scene.add(mesh); }

    this.weather = makeBatch('weather', this.scene, placeholder(), m.glow, HARBOR_POOLS.weather);

    this.rig = buildIslander(look, { face: true, materials: m });
    this.paddle = attachPaddle(this.rig, m);
    this.measureRig();
    this.islanderHolder.add(this.rig.root);
    this.poko = buildPoko(this.outfitNow, m);
    this.pokoHolder.add(this.poko.root);
    this.scene.add(this.islanderHolder, this.pokoHolder);

    this.applyLook(this.lookNow);
    this.applyFraming(this.framingNow);
  }

  get framing(): HarborFraming { return this.framingNow; }
  get currentLook(): ResolvedHarborLook { return this.lookNow; }
  get outfit(): OutfitId { return this.outfitNow; }

  /** Swap a mesh's geometry for a new one this world owns, freeing the old. */
  private swap(mesh: Mesh | InstancedMesh, g: BufferGeometry): void {
    const old = mesh.geometry;
    this.owned.add(g);
    mesh.geometry = g;
    if (old !== g) {
      // Shared placeholders and pool geometries are only freed when nothing else still draws them.
      let shared = false;
      this.scene.traverse(o => { if ((o as Mesh).isMesh && (o as Mesh).geometry === old) shared = true; });
      if (!shared) { old.dispose(); this.owned.delete(old); }
    }
  }

  private measureRig(): void {
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.root.updateMatrixWorld(true);
    const box = new Box3();
    this.rig.root.traverse(o => { const mesh = o as Mesh; if (mesh.isMesh && mesh !== this.rig.shadow && mesh.visible) box.expandByObject(mesh); });
    this.rigHeight = Math.max(1, box.max.y);
  }

  /** Swap the child's Islander (a new look from the closet), freeing the old rig. */
  setIslanderLook(look: IslanderLook): void {
    this.paddle.dispose();
    this.rig.root.removeFromParent();
    this.rig.dispose();
    this.rig = buildIslander(look, { face: true, materials: this.materials });
    this.paddle = attachPaddle(this.rig, this.materials);
    this.measureRig();
    this.islanderHolder.add(this.rig.root);
    this.placeCharacters(this.framingNow);
  }

  private setOutfit(outfit: OutfitId): void {
    if (outfit === this.outfitNow) return;
    this.outfitNow = outfit;
    this.poko.root.removeFromParent();
    this.poko.dispose();
    this.poko = buildPoko(outfit, this.materials);
    this.pokoHolder.add(this.poko.root);
    this.placeCharacters(this.framingNow);
  }

  private applyLook(look: ResolvedHarborLook): void {
    this.lookNow = look;
    const s = look.sky;
    this.scene.background = null;
    this.hemi.color.set(s.hemiSky); this.hemi.groundColor.set(s.hemiGround); this.hemi.intensity = s.hemiIntensity;
    this.ambient.intensity = s.ambientIntensity;
    this.sun.color.set(s.sunColor); this.sun.intensity = look.sunIntensity;
    this.sun.position.set(s.sunPosition[0], s.sunPosition[1], s.sunPosition[2]);
    this.swap(this.sky, skyGeometry(look));
    const kind = look.atmosphere.weather;
    this.weatherKind = kind;
    if (kind !== 'clear') {
      this.swap(this.weather.mesh, weatherParticleGeometry(kind, look.weather.particle, look.weather.particleAlt));
      this.weather.mesh.material = kind === 'leaves' ? this.materials.lit : this.materials.glow;
    }
    this.layoutScenery(this.framingNow, true);
  }

  private applyFraming(f: HarborFraming): void {
    this.framingNow = f;
    applyHarborCamera(this.camera, f);
    this.layoutScenery(f, false);
    this.placeCharacters(f);
  }

  /** Lay out everything that depends on the screen: backdrop, lagoon, headland, dock and pilings. */
  private layoutScenery(f: HarborFraming, lookOnly: boolean): void {
    const p = harborCameraPose(f), look = this.lookNow;
    const cx = (p.left + p.right) / 2, span = p.right - p.left + 60;
    // The horizon sits behind the header (and the top of the portrait dock band).
    const hy = f.hold.y + f.hold.height / 2;
    const horizonY = f.orientation === 'portrait' ? f.top + f.dockBand * 0.3 : f.top * 0.75;
    const uh = (hy - horizonY) / f.cell;
    const far = (WATER_Y * COS_PITCH - uh) / SIN_PITCH;
    const near = Math.max(60, (WATER_Y * COS_PITCH - p.bottom + 4) / SIN_PITCH);
    // The lagoon runs from under the camera's feet to the horizon.
    this.swap(this.lagoon, lagoonGeometry(look, near, far - 1, span));
    this.lagoon.position.set(cx, WATER_Y, 0);
    this.swap(this.headland, headlandGeometry(look, span));
    this.headland.position.set(cx, WATER_Y, far);
    // Sky: a camera-facing sheet behind the headland covering the whole view.
    const d = -far * COS_PITCH + 40;
    this.sky.rotation.set(-Math.atan2(SIN_PITCH, COS_PITCH), 0, 0);
    this.sky.scale.set(p.right - p.left + 8, p.top - p.bottom + 8, 1);
    const ux = (p.top + p.bottom) / 2;
    this.sky.position.set(cx, ux * COS_PITCH - d * SIN_PITCH, -ux * SIN_PITCH - d * COS_PITCH);
    if (lookOnly) return;

    // Dock: a deck across the top of the hold in portrait, a timber pier on the left in landscape.
    resetOutlined(this.pilings);
    const portrait = f.orientation === 'portrait';
    const standZ = portrait ? HARBOR_DEPTH.portraitStand : HARBOR_DEPTH.landscapeStand;
    const [, deckY] = screenToWorld(f, f.islander.x, f.islander.footY, standZ);
    const frontZ = portrait ? HARBOR_DEPTH.portraitDeckFront : HARBOR_DEPTH.landscapeDeckFront;
    const depth = portrait ? HARBOR_DEPTH.portraitDeckDepth : HARBOR_DEPTH.landscapeDeckDepth;
    const holdEdge = HOLD_COLS / 2 + WALL_THICK + 0.3;
    const left = p.left - 2, right = portrait ? p.right + 2 : -holdEdge;
    const length = right - left;
    const deckGeo = dockDeckGeometry(length, depth);
    this.swap(this.deck, deckGeo);
    this.swap(this.deckInk, inflate(deckGeo, CARGO_INK));
    for (const mesh of [this.deck, this.deckInk]) mesh.position.set((left + right) / 2, deckY, frontZ);
    const postH = deckY - 0.22 - WATER_Y + 0.4;
    for (let x = left + 1.2; x <= right - 0.4; x += 2.4) {
      for (const z of [frontZ - 0.35, frontZ - depth + 0.35]) pushOutlined(this.pilings, x, WATER_Y - 0.4, z, 0, 0, 0, 1, postH, 1);
    }
    // Poko's own taller piling, rising from the deck to Poko's feet.
    const pokoZ = portrait ? HARBOR_DEPTH.portraitPoko : HARBOR_DEPTH.landscapePoko;
    const [px, py] = screenToWorld(f, f.poko.x, f.poko.footY, pokoZ);
    const base = portrait ? deckY - 0.2 : WATER_Y - 0.4;
    this.pokoPiling = { x: px, y: base, z: pokoZ, height: py - base, scale: 1.25 };
    pushOutlined(this.pilings, px, base, pokoZ, 0, 0, 0, 1.25, py - base, 1.25);
    finishOutlined(this.pilings);
  }

  /** Stand the Islander and Poko on their framed spots, sized to fit. */
  private placeCharacters(f: HarborFraming): void {
    const portrait = f.orientation === 'portrait';
    const standZ = portrait ? HARBOR_DEPTH.portraitStand : HARBOR_DEPTH.landscapeStand;
    const [ix, iy] = screenToWorld(f, f.islander.x, f.islander.footY, standZ);
    this.islanderHolder.position.set(ix, iy, standZ);
    this.islanderHolder.scale.setScalar(f.islander.height / f.cell / COS_PITCH / this.rigHeight);
    const pokoZ = portrait ? HARBOR_DEPTH.portraitPoko : HARBOR_DEPTH.landscapePoko;
    const [px, py] = screenToWorld(f, f.poko.x, f.poko.footY, pokoZ);
    this.pokoHolder.position.set(px, py, pokoZ);
    this.pokoHolder.scale.setScalar(f.poko.height / f.cell / COS_PITCH / this.poko.height);
  }

  private pushCell(c: HarborCell, voyage: boolean): void {
    const [x, y, z] = cellToWorld(c.row, c.col);
    if (c.stuck) pushOutlined(this.stuck, x, y, z, 0, 0, 0, 1, ROW_STRETCH, 1);
    else pushOutlined(this.parcels[c.kind] ?? this.parcels.crate, x, y, z, 0, 0, 0, 1, ROW_STRETCH, 1);
    // The badge sits on the parcel's front face: lift it by its depth so it is drawn on the cell centre.
    if (voyage && c.value !== undefined) push(this.badges, x, y + (BADGE_Z * SIN_PITCH) / COS_PITCH, z, 0, 0, 0, 1, ROW_STRETCH, 1);
  }

  update(frame: HarborSceneFrame): void {
    const fk = framingKey(frame);
    const atmosphere = frame.atmosphere ?? defaultAtmosphere;
    const lk = lookKey(atmosphere);
    if (lk !== this.lookAt) { this.lookAt = lk; this.lookNow = resolveHarborLook(atmosphere); this.applyLook(this.lookNow); }
    if (fk !== this.framingAt) {
      this.framingAt = fk;
      this.applyFraming(harborFraming(frame.width, frame.height, frame.insets, frame.overlayTop ?? 62, frame.showButtons ?? false, frame.mode ?? 'normal'));
    }
    if (frame.outfit) this.setOutfit(frame.outfit);
    const voyage = (frame.mode ?? 'normal') === 'number-voyage';

    // Cargo: settled parcels, stuck crates and the falling bundle, each drawn at its exact cell.
    for (const kind of cargoKinds) resetOutlined(this.parcels[kind]);
    resetOutlined(this.stuck);
    reset(this.badges);
    for (const c of frame.board) this.pushCell(c, voyage);
    for (const c of frame.active ?? []) this.pushCell(c, voyage);
    for (const kind of cargoKinds) finishOutlined(this.parcels[kind]);
    finishOutlined(this.stuck);
    finish(this.badges);

    // Lantern landing light: one warm cell glow per landing cell, nothing else.
    reset(this.lantern);
    for (const g of frame.landing ?? []) {
      const [x, y, z] = cellToWorld(g.row, g.col, LANTERN_Z);
      push(this.lantern, x, y, z, 0, 0, 0, 1, ROW_STRETCH, 1);
    }
    finish(this.lantern);

    // Sailing canoes glide behind the hold.
    resetOutlined(this.canoeBodies);
    reset(this.canoeSails);
    for (const c of frame.canoes ?? []) {
      const [x, , z] = cellToWorld(c.row, c.col, HARBOR_DEPTH.canoes);
      pushOutlined(this.canoeBodies, x, WATER_Y, z);
      push(this.canoeSails, x, WATER_Y, z);
    }
    finishOutlined(this.canoeBodies);
    finish(this.canoeSails);

    const drop = frame.dropColumn;
    this.dropColumn.visible = !!drop && drop.toRow > drop.fromRow && drop.width > 0;
    if (drop && this.dropColumn.visible) {
      const [x] = cellToWorld(0, drop.col + (drop.width - 1) / 2);
      const bottom = ((HOLD_ROWS - 1) / 2 - (drop.toRow - 0.5)) * ROW_STRETCH;
      this.dropColumn.position.set(x, bottom, 0.02);
      this.dropColumn.scale.set(drop.width * 0.94, (drop.toRow - drop.fromRow) * ROW_STRETCH, 1);
    }
    this.highWater.visible = !!frame.highWater;
    this.rescue.visible = !!frame.rescue;
    if (frame.rescue) {
      const [, y] = cellToWorld(frame.rescue.row, 0);
      this.rescue.position.set(0, y - 0.5 * ROW_STRETCH, HOLD_FRONT_Z - 0.1);
    }

    poseHarborIslander(this.rig, { ...(frame.islander ?? {}), clock: frame.clock, reducedMotion: frame.reducedMotion }, this.paddle);
    this.updateWeather(frame.clock, frame.reducedMotion);
  }

  private updateWeather(clock: number, still: boolean): void {
    reset(this.weather);
    if (this.weatherKind !== 'clear') {
      const p = harborCameraPose(this.framingNow), w = p.right - p.left, h = p.top - p.bottom, z = HARBOR_DEPTH.weather;
      const speed = { rain: 9, snow: 1.1, leaves: 0.8, fireflies: 0.15, clear: 0 }[this.weatherKind];
      const t = still ? 0 : clock;
      for (let i = 0; i < HARBOR_POOLS.weather; i++) {
        const u = hash01(i * 5 + 1), v = hash01(i * 5 + 2);
        const fall = (((v * h + t * speed) % h) + h) % h;
        const sway = this.weatherKind === 'rain' || still ? 0 : Math.sin(t * 1.3 + i) * 0.4;
        const rx = p.left + u * w + sway, ux = p.top - fall;
        push(this.weather, rx, (ux + z * SIN_PITCH) / COS_PITCH, z, 0, 0, this.weatherKind === 'rain' ? 0.18 : hash01(i) * 3);
      }
    }
    finish(this.weather);
  }

  /** Draw calls and triangles this frame would cost, read from the scene graph. */
  measureFrameStats(): HarborFrameStats {
    let drawCalls = 0, triangles = 0;
    this.scene.traverseVisible(o => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      const inst = o as InstancedMesh;
      const n = inst.isInstancedMesh ? inst.count : 1;
      if (n <= 0) return;
      drawCalls += 1;
      const idx = mesh.geometry.getIndex(), pos = mesh.geometry.getAttribute('position');
      triangles += Math.floor((idx ? idx.count : pos ? pos.count : 0) / 3) * n;
    });
    return { drawCalls, triangles };
  }

  render(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  /** Geometries and materials this world owns, in the graph or not (for disposal checks). */
  ownedResources(): { geometries: BufferGeometry[]; materials: Material[] } {
    const m = this.materials;
    return {
      geometries: [...this.owned],
      materials: [this.lanternMat, this.fxMat, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow],
    };
  }

  /** Where Poko's own piling stands (world units), for tests and later choreography. */
  get pokoPerch() { return this.pokoPiling; }

  /** Free every geometry, instance buffer, material and texture, recursively. */
  dispose(): void {
    const { geometries, materials } = this.ownedResources();
    this.paddle.dispose();
    this.rig.dispose();
    this.poko.dispose();
    disposeHarbor(this.scene, geometries, materials);
    this.owned.clear();
  }
}
