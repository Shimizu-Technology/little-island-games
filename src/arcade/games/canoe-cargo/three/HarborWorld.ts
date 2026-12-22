import {
  AmbientLight,
  Box3,
  Color,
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
import { cargoKinds, type CargoKind } from '../cargo/bundles';
import { finish, finishOutlined, makeBatch, makeInkedBatch, push, pushOutlined, reset, resetOutlined, type Batch, type OutlinedBatch } from './batches';
import { canoeLane, type CanoeLane } from './canoeLane';
import { disposeHarbor } from './dispose';
import { DOCK_PILINGS_PER_ROW, dockSpan, pilingXs } from './dock';
import type { HarborCanoe, HarborCell, HarborSceneFrame } from './frame';
import { HARBOR_WEATHER, PARTICLE, type HarborWeather, type HarborWorldId, type ResolvedHarborLook } from './look';
import { harborLookOf } from './worlds';
import { headlandRise, horizonOf } from './worldPieces';
import { WorldPieces, type HarborScenery } from './worldScenery';
import {
  BADGE_Z,
  badgeGeometry,
  digitGeometry,
  HINT_Z,
  hintCellGeometry,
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
  lanternGlowGeometry,
  rescueFoamGeometry,
  sailFlashGeometry,
  sailingCanoeGeometry,
  spotlightGeometry,
  sprayDropGeometry,
  skyGeometry,
  stuckCrateGeometry,
  WATER_Y,
  weatherParticleGeometry,
  HOLD_FRONT_Z,
  HOLD_BACK_Z,
  CARGO_INK,
  PARCEL_FRONT,
} from './pieces';
import { buildPoko, type PokoModel } from './poko';
import { attachPaddle, poseHarborIslander, type Paddle } from './stance';
import {
  applyHarborCamera,
  CEILING_ROWS,
  cellToWorld,
  COS_PITCH,
  harborCameraPose,
  harborFraming,
  HOLD_COLS,
  HOLD_ROWS,
  ROW_STRETCH,
  screenToWorld,
  SIN_PITCH,
  type HarborCover,
  type HarborFraming,
} from './view';

/** Pool sizes: a full hold plus its ceiling buffer, and the spec's maximum load with room to spare. */
export const HARBOR_POOLS = { parcels: (HOLD_ROWS + CEILING_ROWS) * HOLD_COLS + 4, lantern: 8, hint: 4, canoes: 8, pilings: 2 * DOCK_PILINGS_PER_ROW + 2, weather: 56, flash: 4, spray: 32 } as const;

/** Depths (world z) of the dock, Poko's piling and the weather; `canoes` is the nearest a sailing canoe comes (just behind the hold). */
export const HARBOR_DEPTH = { portraitDeckFront: -0.66, portraitDeckDepth: 2.2, portraitStand: -1.4, portraitPoko: -0.95, landscapeDeckFront: 1.1, landscapeDeckDepth: 2.4, landscapeStand: -0.1, landscapePoko: 0.55, weather: -8, canoes: -3 } as const;

/** Where the amber gunwale glow sits at rest (world y), along the top of the hold. */
const HIGH_WATER_Y = (HOLD_ROWS / 2) * ROW_STRETCH + RIM_HEIGHT - 0.12;
/** The sunset spotlight reaches this far above the hold's keel (world units): over the rim and into the sky. */
const SPOTLIGHT_HEIGHT = HOLD_ROWS * ROW_STRETCH + 7;
/**
 * The gold sail-flash is drawn here, in front of every detail on a parcel's face: a fish's eye and tail, a
 * coconut and a crate's lashing knot stand out as far as 0.12 of a cell, and the hold's rail is at 0.6.
 */
export const FLASH_Z = PARCEL_FRONT + 0.15;

/**
 * Where a sailing canoe floats for grid point (row, col): on the lagoon surface (y = `WATER_Y`), at the
 * depth whose waterline is drawn on the row's lower edge, so a canoe launched from a cleared row sails
 * level with that row. The depth stays between just behind the hold and just in front of the horizon.
 */
export function canoeOnLagoon(row: number, col: number, horizonZ: number): [number, number, number] {
  const up = (HOLD_ROWS - 1) / 2 - row - 0.5;
  const z = Math.min(HARBOR_DEPTH.canoes, Math.max(horizonZ + 2, (WATER_Y * COS_PITCH - up) / SIN_PITCH));
  return [cellToWorld(row, col)[0], WATER_Y, z];
}

export type HarborWorldOptions = {
  readonly outfit?: OutfitId;
  readonly atmosphere?: Atmosphere;
  /** The world whose harbor shows first (Picnic Harbor when not given). */
  readonly world?: HarborWorldId;
  /** Every world the round may show, built before it starts (Free Play's cycle); just `world` when not given. */
  readonly worlds?: readonly HarborWorldId[];
  /** Where the board draws its own cards, buttons and words over this framing (play/covers.ts). Nothing when not given. */
  readonly covers?: (f: HarborFraming) => readonly HarborCover[];
};

/** The backdrop's pieces that ease from one world to the next: the colours of the sky, lagoon and headland, and the headland's height. */
type Backdrop = { readonly sky: BufferGeometry; readonly lagoon: BufferGeometry; readonly headland: BufferGeometry };
/** The size the backdrop was last built at, so the next world's colours can be built to match it vertex for vertex. */
type BackdropSize = { readonly near: number; readonly far: number; readonly span: number };
/** The lights a look sets. */
type Lights = { hemiSky: Color; hemiGround: Color; hemi: number; ambient: number; sunColor: Color; sun: number; sunAt: [number, number, number] };
function lightsOf(look: ResolvedHarborLook): Lights {
  const s = look.sky;
  return {
    hemiSky: new Color(s.hemiSky), hemiGround: new Color(s.hemiGround), hemi: s.hemiIntensity, ambient: s.ambientIntensity,
    sunColor: new Color(s.sunColor), sun: look.sunIntensity, sunAt: [s.sunPosition[0], s.sunPosition[1], s.sunPosition[2]],
  };
}
/** What an ease mixes: the colours of the three, and the headland's shape, since each world's stands as tall as its sky leaves it. */
const backdropParts = (b: Backdrop) => [...[b.sky, b.lagoon, b.headland].map(g => g.getAttribute('color')), b.headland.getAttribute('position'), b.headland.getAttribute('normal')];

export type HarborFrameStats = { drawCalls: number; triangles: number };

const framingKey = (f: HarborFrameInput) => `${f.width}|${f.height}|${f.insets?.top}|${f.insets?.bottom}|${f.insets?.left}|${f.insets?.right}|${f.overlayTop}|${f.showButtons}|${f.mode}`;
type HarborFrameInput = Pick<HarborSceneFrame, 'width' | 'height' | 'insets' | 'overlayTop' | 'showButtons' | 'mode'>;
const lookKey = (a: Atmosphere) => `${a.timeOfDay}|${a.weather}`;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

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
  private atmosphereNow: Atmosphere;
  /** The world the harbor shows, or the two it is easing between. */
  private sceneryNow: HarborScenery;
  /** While an ease runs: the backdrop's colours for the world eased from and the world eased to, for one sky and screen. */
  private mixing: { key: string; from: Float32Array[]; to: Float32Array[]; lightsTo: Lights } | null = null;
  private readonly coversOf: (f: HarborFraming) => readonly HarborCover[];
  private lane: CanoeLane | null = null;
  private backdropSize: BackdropSize = { near: 60, far: -100, span: 60 };
  private readonly pieces: WorldPieces;
  private outfitNow: OutfitId;
  private rigHeight = 1.8;

  private readonly hemi = new HemisphereLight('#E8F4FF', '#B8946A', 1.15);
  private readonly ambient = new AmbientLight('#FFFFFF', 0.18);
  private readonly sun = new DirectionalLight('#FFE9C7', 2.4);

  /** Transparent glows: the lantern light, and the foam column and high-water glow (vertex alpha). */
  private readonly lanternMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
  private readonly fxMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  /** The glows whose strength changes each frame, each on its own material: the amber gunwale, the gold sail-flash, the lantern glow and the sunset spotlight. */
  private readonly amberMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  private readonly flashMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  private readonly glowMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  private readonly spotMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  /** Helper's shimmer in Number Voyage, on its own material so its strength can breathe each frame. */
  private readonly hintMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });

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
  /** The numerals 1, 2 and 3 on Number Voyage badges, one pool for each, in that order. */
  private readonly digits: readonly Batch[];
  private readonly lantern: Batch;
  private readonly hint: Batch;
  private readonly canoeBodies: OutlinedBatch;
  private readonly canoeSails: Batch;
  private readonly dropColumn: Mesh;
  private readonly highWater: Mesh;
  private readonly rescue: Mesh;
  private readonly flash: Batch;
  private readonly lanternGlow: Mesh;
  private readonly spotlight: Mesh;
  private readonly spray: Batch;
  private readonly weather: Batch;
  private weatherNow: HarborWeather = HARBOR_WEATHER.clear;
  private readonly islanderHolder = new Group();
  private readonly pokoHolder = new Group();
  private pokoPiling = { x: 0, y: 0, z: 0, height: 0, scale: 1 };
  /** The lagoon's far edge (world z), under the headland. */
  private horizonZ = -200;

  constructor(look: IslanderLook, options: HarborWorldOptions = {}) {
    const m = this.materials;
    this.scene.add(this.hemi, this.ambient, this.sun);
    this.outfitNow = options.outfit ?? 'island';
    const world = options.world ?? 'w1';
    this.atmosphereNow = options.atmosphere ?? defaultAtmosphere;
    this.sceneryNow = { from: world, to: world, t: 0 };
    this.lookNow = harborLookOf(this.atmosphereNow, world);
    this.coversOf = options.covers ?? (() => []);
    this.pieces = new WorldPieces(this.scene, m);
    for (const w of options.worlds ?? [world]) this.pieces.ensure(w);
    this.pieces.ensure(world);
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
    this.digits = [1, 2, 3].map(n => makeBatch(`digits.${n}`, this.scene, own(digitGeometry(n)), m.glow, HARBOR_POOLS.parcels));
    this.lantern = makeBatch('lantern', this.scene, own(lanternCellGeometry()), this.lanternMat, HARBOR_POOLS.lantern, 1);
    this.hint = makeBatch('hint', this.scene, own(hintCellGeometry()), this.hintMat, HARBOR_POOLS.hint, 1);

    const canoe = sailingCanoeGeometry();
    this.canoeBodies = makeInkedBatch('canoes', this.scene, own(canoe.body), own(inflate(canoe.body, CARGO_INK)), m.lit, m.ink, HARBOR_POOLS.canoes);
    this.canoeSails = makeBatch('canoes.sail', this.scene, own(canoe.sail), m.lit, HARBOR_POOLS.canoes);

    this.dropColumn = new Mesh(own(dropColumnGeometry()), this.fxMat);
    this.dropColumn.renderOrder = 2;
    this.highWater = new Mesh(own(highWaterGlowGeometry()), this.amberMat);
    this.highWater.renderOrder = 2;
    this.highWater.position.set(0, HIGH_WATER_Y, HOLD_FRONT_Z + 0.14);
    this.rescue = new Mesh(own(rescueFoamGeometry()), m.glow);
    this.lanternGlow = new Mesh(own(lanternGlowGeometry()), this.glowMat);
    this.lanternGlow.renderOrder = 2;
    this.lanternGlow.position.set(0, RIM_HEIGHT / 2, HOLD_FRONT_Z + 0.1);
    // The spotlight falls on the back planks, behind the lantern light and every parcel, so the cargo stays as readable as ever.
    this.spotlight = new Mesh(own(spotlightGeometry(SPOTLIGHT_HEIGHT)), this.spotMat);
    this.spotlight.renderOrder = 1;
    this.spotlight.position.set(0, -(HOLD_ROWS / 2) * ROW_STRETCH, HOLD_BACK_Z + 0.02);
    for (const mesh of [this.dropColumn, this.highWater, this.rescue, this.lanternGlow, this.spotlight]) { mesh.visible = false; this.scene.add(mesh); }
    // The gold sail-flash sits just in front of the parcels' faces, so a full row reads as one bright gold band.
    this.flash = makeBatch('flash', this.scene, own(sailFlashGeometry()), this.flashMat, HARBOR_POOLS.flash, 3);
    this.spray = makeBatch('spray', this.scene, own(sprayDropGeometry()), m.glow, HARBOR_POOLS.spray, 3);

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
  /** The world the harbor shows now, or the two it is easing between. */
  get scenery(): HarborScenery { return this.sceneryNow; }
  /** Each kind of a world's own pieces and the screen spots they take, for tests. */
  piecesOf(world: HarborWorldId) { return this.pieces.spotsOf(world); }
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
    this.rig.root.traverseVisible(o => { const mesh = o as Mesh; if (mesh.isMesh && mesh !== this.rig.shadow) box.expandByObject(mesh); });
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
    const weather = look.weather;
    this.weatherNow = weather;
    if (weather.form !== PARTICLE.none) {
      this.swap(this.weather.mesh, weatherParticleGeometry(weather.form, weather.particle, weather.particleAlt));
      // Leaves are lit like the scenery; the other particles glow.
      this.weather.mesh.material = weather.form === PARTICLE.leaf ? this.materials.lit : this.materials.glow;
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
    const uh = (hy - horizonOf(f)) / f.cell;
    const far = (WATER_Y * COS_PITCH - uh) / SIN_PITCH;
    this.horizonZ = far;
    const near = Math.max(60, (WATER_Y * COS_PITCH - p.bottom + 4) / SIN_PITCH);
    // The whole backdrop (sky, lagoon and headland) is built anew in the current world's own colours, so
    // nothing is left half-mixed; an ease under way mixes again from these colours at the same point.
    this.mixing = null;
    this.backdropSize = { near, far, span };
    this.swap(this.sky, skyGeometry(look));
    // The lagoon runs from under the camera's feet to the horizon.
    this.swap(this.lagoon, lagoonGeometry(look, near, far - 1, span));
    this.lagoon.position.set(cx, WATER_Y, 0);
    this.swap(this.headland, headlandGeometry(look, span, headlandRise(f, look.world)));
    this.headland.position.set(cx, WATER_Y, far);
    // Sky: a camera-facing sheet behind the headland covering the whole view.
    const d = -far * COS_PITCH + 40;
    this.sky.rotation.set(-Math.atan2(SIN_PITCH, COS_PITCH), 0, 0);
    this.sky.scale.set(p.right - p.left + 8, p.top - p.bottom + 8, 1);
    const ux = (p.top + p.bottom) / 2;
    this.sky.position.set(cx, ux * COS_PITCH - d * SIN_PITCH, -ux * SIN_PITCH - d * COS_PITCH);
    if (lookOnly) return;
    const covers = this.coversOf(f);
    this.pieces.layout(f, covers);
    this.lane = canoeLane(f, covers);

    // Dock: a deck across the top of the hold in portrait, a timber pier on the left in landscape.
    resetOutlined(this.pilings);
    const portrait = f.orientation === 'portrait';
    const standZ = portrait ? HARBOR_DEPTH.portraitStand : HARBOR_DEPTH.landscapeStand;
    const [, deckY] = screenToWorld(f, f.islander.x, f.islander.footY, standZ);
    const frontZ = portrait ? HARBOR_DEPTH.portraitDeckFront : HARBOR_DEPTH.landscapeDeckFront;
    const depth = portrait ? HARBOR_DEPTH.portraitDeckDepth : HARBOR_DEPTH.landscapeDeckDepth;
    const { left, right } = dockSpan(f);
    const length = right - left;
    const deckGeo = dockDeckGeometry(length, depth);
    this.swap(this.deck, deckGeo);
    this.swap(this.deckInk, inflate(deckGeo, CARGO_INK));
    for (const mesh of [this.deck, this.deckInk]) mesh.position.set((left + right) / 2, deckY, frontZ);
    // Poko's own taller piling first, rising from the deck to Poko's feet, so it always has a slot.
    const pokoZ = portrait ? HARBOR_DEPTH.portraitPoko : HARBOR_DEPTH.landscapePoko;
    const [px, py] = screenToWorld(f, f.poko.x, f.poko.footY, pokoZ);
    const base = portrait ? deckY - 0.2 : WATER_Y - 0.4;
    this.pokoPiling = { x: px, y: base, z: pokoZ, height: py - base, scale: 1.25 };
    pushOutlined(this.pilings, px, base, pokoZ, 0, 0, 0, 1.25, py - base, 1.25);
    // Dock pilings in two rows.
    const postH = deckY - 0.22 - WATER_Y + 0.4;
    for (const x of pilingXs(f)) {
      for (const z of [frontZ - 0.35, frontZ - depth + 0.35]) pushOutlined(this.pilings, x, WATER_Y - 0.4, z, 0, 0, 0, 1, postH, 1);
    }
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
    if (voyage && c.value !== undefined) {
      const by = y + (BADGE_Z * SIN_PITCH) / COS_PITCH;
      push(this.badges, x, by, z, 0, 0, 0, 1, ROW_STRETCH, 1);
      // The numeral rides on its badge with the same lift, so it is centred on the cell too.
      const digits = this.digits[c.value - 1];
      if (digits) push(digits, x, by, z, 0, 0, 0, 1, ROW_STRETCH, 1);
    }
  }

  update(frame: HarborSceneFrame): void {
    const fk = framingKey(frame);
    const atmosphere = frame.atmosphere ?? defaultAtmosphere;
    const lk = lookKey(atmosphere);
    const scenery = frame.scenery ?? { ...this.sceneryNow, to: this.sceneryNow.from, t: 0 };
    for (const w of [scenery.from, scenery.to]) this.pieces.ensure(w);
    // A new sky, or a new world to ease from, rebuilds the backdrop in that world's own colours.
    if (lk !== this.lookAt || scenery.from !== this.lookNow.world) {
      this.lookAt = lk;
      this.atmosphereNow = atmosphere;
      this.lookNow = harborLookOf(atmosphere, scenery.from);
      this.applyLook(this.lookNow);
    }
    if (fk !== this.framingAt) {
      this.framingAt = fk;
      this.applyFraming(harborFraming(frame.width, frame.height, frame.insets, frame.overlayTop ?? 62, frame.showButtons ?? false, frame.mode ?? 'normal'));
    }
    this.sceneryNow = { from: scenery.from, to: scenery.to, t: Math.max(0, Math.min(1, scenery.t)) };
    this.easeBackdrop();
    if (frame.outfit) this.setOutfit(frame.outfit);
    const voyage = (frame.mode ?? 'normal') === 'number-voyage';

    // Cargo: settled parcels, stuck crates and the falling bundle, each drawn at its exact cell.
    for (const kind of cargoKinds) resetOutlined(this.parcels[kind]);
    resetOutlined(this.stuck);
    reset(this.badges);
    for (const d of this.digits) reset(d);
    for (const c of frame.board) this.pushCell(c, voyage);
    for (const c of frame.active ?? []) this.pushCell(c, voyage);
    for (const kind of cargoKinds) finishOutlined(this.parcels[kind]);
    finishOutlined(this.stuck);
    finish(this.badges);
    for (const d of this.digits) finish(d);

    // Lantern landing light: one warm cell glow per landing cell, nothing else.
    reset(this.lantern);
    for (const g of frame.landing ?? []) {
      const [x, y, z] = cellToWorld(g.row, g.col, LANTERN_Z);
      push(this.lantern, x, y, z, 0, 0, 0, 1, ROW_STRETCH, 1);
    }
    finish(this.lantern);

    // Helper's golden lantern shimmer: a warm ring on each cell of the hint's spot, in Number Voyage only.
    reset(this.hint);
    const hint = voyage ? frame.hint : null;
    if (hint && hint.glow > 0) {
      this.hintMat.opacity = Math.min(1, hint.glow);
      for (const g of hint.cells) {
        const [x, y, z] = cellToWorld(g.row, g.col, HINT_Z);
        push(this.hint, x, y, z, 0, 0, 0, 1, ROW_STRETCH, 1);
      }
    }
    finish(this.hint);

    // Sailing canoes cross the open water under an upright hold where there is some. Otherwise they float on the
    // lagoon behind the hold, each with its waterline on its row's lower edge.
    resetOutlined(this.canoeBodies);
    reset(this.canoeSails);
    for (const c of frame.canoes ?? []) {
      const at = this.canoeAt(c);
      if (!at) continue;
      const [x, z, s] = at;
      pushOutlined(this.canoeBodies, x, WATER_Y, z, 0, 0, 0, s);
      push(this.canoeSails, x, WATER_Y, z, 0, 0, 0, s);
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

    // The hull: the carved frame, its back planks and its gunwale glows move up and down together; the cargo stays on its cells.
    const hullY = -(frame.hull ?? 0) * ROW_STRETCH;
    for (const mesh of [this.holdBack, this.holdFrame, this.holdInk]) mesh.position.y = hullY;
    this.lanternGlow.position.y = RIM_HEIGHT / 2 + hullY;
    this.highWater.position.y = HIGH_WATER_Y + hullY;
    this.amberMat.opacity = frame.highWater ? Math.max(0, Math.min(1, frame.amber ?? 1)) : 0;

    // The gold sail-flash: a band across each full row, running from the left wall as the gold wave sweeps across.
    reset(this.flash);
    const flash = frame.flash;
    if (flash && flash.sweep > 0 && flash.glow > 0) {
      this.flashMat.opacity = Math.min(1, flash.glow);
      for (const row of flash.rows) {
        const [, y, z] = cellToWorld(row, 0, FLASH_Z);
        push(this.flash, -HOLD_COLS / 2, y, z, 0, 0, 0, HOLD_COLS * Math.min(1, flash.sweep), ROW_STRETCH, 1);
      }
    }
    finish(this.flash);
    const glow = frame.lanternGlow ?? 0, spot = frame.spotlight ?? 0;
    this.lanternGlow.visible = glow > 0;
    this.glowMat.opacity = Math.min(1, glow);
    this.spotlight.visible = spot > 0;
    this.spotMat.opacity = Math.min(1, spot);

    // Sea-foam spray drops, in front of the hold.
    reset(this.spray);
    for (const d of frame.spray ?? []) {
      const [x, y] = cellToWorld(d.row, d.col);
      push(this.spray, x, y, HOLD_FRONT_Z + 0.3, 0, 0, 0, Math.max(0.05, d.size));
    }
    finish(this.spray);

    this.posePoko(frame.poko?.cheer ?? 0, frame.poko?.wave ?? 0, frame.clock, frame.reducedMotion);
    poseHarborIslander(this.rig, { ...(frame.islander ?? {}), clock: frame.clock, reducedMotion: frame.reducedMotion }, this.paddle);
    this.pieces.place(this.sceneryNow, this.horizonZ, frame.clock, frame.reducedMotion);
    this.updateWeather(frame.clock, frame.reducedMotion);
  }

  /** Where a sailing canoe floats (world x and z) and its size: in the lane under the hold, or behind the hold. Null once it has crossed. */
  private canoeAt(c: HarborCanoe): [number, number, number] | null {
    const lane = this.lane, f = this.framingNow, col = lane ? c.lane ?? c.col : c.col;
    if (col === null) return null;
    if (!lane) {
      const [x, , z] = canoeOnLagoon(c.row, col, this.horizonZ);
      return [x, z, 1];
    }
    const up = (f.hold.y + f.hold.height / 2 - lane.waterline) / f.cell;
    // On a wide screen the crossing is stretched, so a canoe still comes in from outside the picture.
    return [cellToWorld(0, col)[0] * lane.stretch, (WATER_Y * COS_PITCH - up) / SIN_PITCH, lane.scale];
  }

  /** The lane the canoes sail in on this screen, or null while they sail behind the hold. */
  get canoeLane(): CanoeLane | null { return this.lane; }

  /** The backdrop's three painted pieces. */
  private backdrop(): Backdrop {
    return { sky: this.sky.geometry, lagoon: this.lagoon.geometry, headland: this.headland.geometry };
  }

  /**
   * Ease the backdrop `t` of the way to the next world: its sky, lagoon and headland colours and the
   * headland's height are mixed in place, vertex by vertex, and the lights are mixed too. Nothing is rebuilt while the ease runs,
   * so every frame moves on smoothly from the last; a new sky or screen mid-ease builds the whole
   * backdrop again and carries on from the same `t`, so the colours land where the ease has them.
   */
  private easeBackdrop(): void {
    const { from, to, t } = this.sceneryNow;
    const list = backdropParts(this.backdrop());
    if (from === to || t <= 0) {
      if (this.mixing) {
        list.forEach((a, i) => { (a.array as Float32Array).set(this.mixing!.from[i]); a.needsUpdate = true; });
        this.mixing = null;
        this.setLights(lightsOf(this.lookNow), lightsOf(this.lookNow), 0);
      }
      return;
    }
    const key = `${to}|${this.lookAt}|${this.framingAt}`;
    if (!this.mixing || this.mixing.key !== key) {
      // Both ends are built from their looks, never read back from the live pieces, which may be part-mixed.
      const lookTo = harborLookOf(this.atmosphereNow, to);
      this.mixing = { key, from: this.backdropOf(this.lookNow), to: this.backdropOf(lookTo), lightsTo: lightsOf(lookTo) };
    }
    const mix = this.mixing;
    list.forEach((part, i) => {
      const a = mix.from[i], b = mix.to[i], out = part.array as Float32Array;
      if (a.length === b.length && out.length === a.length) for (let k = 0; k < out.length; k++) out[k] = a[k] + (b[k] - a[k]) * t;
      part.needsUpdate = true;
    });
    this.setLights(lightsOf(this.lookNow), mix.lightsTo, t);
  }

  /**
   * The parts of the backdrop that ease (`backdropParts`) for a look, at the size the harbor last laid them
   * out. The geometries built to read them are freed at once.
   */
  private backdropOf(look: ResolvedHarborLook): Float32Array[] {
    const { near, far, span } = this.backdropSize;
    const made: Backdrop = { sky: skyGeometry(look), lagoon: lagoonGeometry(look, near, far - 1, span), headland: headlandGeometry(look, span, headlandRise(this.framingNow, look.world)) };
    const parts = backdropParts(made).map(a => Float32Array.from(a.array));
    for (const g of [made.sky, made.lagoon, made.headland]) g.dispose();
    return parts;
  }

  private setLights(a: Lights, b: Lights, t: number): void {
    this.hemi.color.lerpColors(a.hemiSky, b.hemiSky, t);
    this.hemi.groundColor.lerpColors(a.hemiGround, b.hemiGround, t);
    this.hemi.intensity = lerp(a.hemi, b.hemi, t);
    this.ambient.intensity = lerp(a.ambient, b.ambient, t);
    this.sun.color.lerpColors(a.sunColor, b.sunColor, t);
    this.sun.intensity = lerp(a.sun, b.sun, t);
    this.sun.position.set(lerp(a.sunAt[0], b.sunAt[0], t), lerp(a.sunAt[1], b.sunAt[1], t), lerp(a.sunAt[2], b.sunAt[2], t));
  }

  /**
   * Poko's cheer lifts both wings and flaps them with a little hop; the encouraging wave lifts the
   * right wing and waves it slowly. Under Reduce Motion the wings rise and hold still.
   */
  private posePoko(cheer: number, wave: number, clock: number, still: boolean): void {
    const c = Math.max(0, Math.min(1, cheer)), w = Math.max(0, Math.min(1, wave));
    const flap = still ? 0 : Math.sin(clock * 18) * 0.35, sway = still ? 0 : Math.sin(clock * 6) * 0.4;
    this.poko.wingL.rotation.z = -0.25 - c * (1.2 + flap);
    this.poko.wingR.rotation.z = 0.25 + Math.max(c * (1.2 + flap), w * (1.7 + sway));
    this.poko.body.position.y = still ? 0 : c * 0.08 * Math.abs(Math.sin(clock * 9));
  }

  private updateWeather(clock: number, still: boolean): void {
    reset(this.weather);
    const weather = this.weatherNow;
    if (weather.form !== PARTICLE.none) {
      const p = harborCameraPose(this.framingNow), w = p.right - p.left, h = p.top - p.bottom, z = HARBOR_DEPTH.weather;
      const t = still ? 0 : clock;
      for (let i = 0; i < HARBOR_POOLS.weather; i++) {
        const u = hash01(i * 5 + 1), v = hash01(i * 5 + 2);
        const fall = (((v * h + t * weather.fall) % h) + h) % h;
        const sway = !weather.drift || still ? 0 : Math.sin(t * 1.3 + i) * 0.4;
        const rx = p.left + u * w + sway, ux = p.top - fall;
        push(this.weather, rx, (ux + z * SIN_PITCH) / COS_PITCH, z, 0, 0, weather.drift ? hash01(i) * 3 : 0.18);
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
      geometries: [...this.owned, ...this.pieces.geometries],
      materials: [this.lanternMat, this.hintMat, this.fxMat, this.amberMat, this.flashMat, this.glowMat, this.spotMat, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow],
    };
  }

  /** Poko's wing and hop pose this frame, for tests. */
  get pokoPose() { return { wingL: this.poko.wingL.rotation.z, wingR: this.poko.wingR.rotation.z, hop: this.poko.body.position.y }; }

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
    this.pieces.geometries.length = 0;
  }
}
