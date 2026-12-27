import {
  BackSide,
  Box3,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  type AmbientLight,
  type BufferGeometry,
  type DirectionalLight,
  type HemisphereLight,
  type InstancedMesh,
  type Material,
  type WebGLRenderer,
} from 'three';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { buildIslander, type IslanderRig } from '../../../kit3d/islander';
import { createMaterials, inflate, type SceneMaterials } from '../../../kit3d/paint';
import { addLights } from '../../../kit3d/scene';
import { CORALS, CORAL_COLORS, ROCK_VALUE } from '../play/corals';
import { finish, finishOutlined, makeBatch, makeInkedBatch, push, pushOutlined, reset, resetOutlined, type Batch, type OutlinedBatch } from './batches';
import { disposeLagoon } from './dispose';
import type { ReefCoralPiece, ReefSceneFrame, ReefTraySlot } from './frame';
import { PARTICLE, REEF_ACTORS, resolveReefLook, type ResolvedReefLook } from './look';
import {
  CORAL_PARTS,
  CORAL_Z,
  clusterLayout,
  coralInkFor,
  contactShadowGeometry,
  coralBridgeGeometry,
  coralCellGeometry,
  coralHubGeometry,
  coralInkGeometry,
  digitGeometry,
  DIGIT_Z,
  FISH_Z,
  FRAME_OVERHANG,
  frameGeometry,
  HALO_SIZE,
  HALO_Z,
  hash01,
  isletGeometry,
  lagoonGeometry,
  LANDING_Z,
  landingGlowGeometry,
  OPEN_Z,
  openPolypsGeometry,
  previewHaloGeometry,
  PROP_INK,
  reefStoneGeometry,
  SAND_DEPTH,
  SAND_SIZE,
  sandGeometry,
  SHADOW_OFFSET,
  schoolFishGeometry,
  screenFenceGeometry,
  skyGeometry,
  TOP_Z,
  topDiscGeometry,
  trappedFishGeometry,
  waterLinesGeometry,
  weatherParticleGeometry,
  wildCoralGeometry,
  wildStoneGeometry,
  type CoralPart,
  type Outlined,
} from './pieces';
import { buildPip, type PipModel } from './pip';
import { hiddenBelowRim, poseReefIslander, RIM_ON_BODY } from './stance';
import {
  applyReefCamera,
  cellToWorld,
  COS_PITCH,
  REEF_COLS,
  REEF_ROWS,
  reefCameraPose,
  reefStageLayout,
  ROW_STRETCH,
  SCORE_LINE_PT,
  screenToWorld,
  SIN_PITCH,
  spaceCol,
  spaceRow,
  TRAY_SCALE,
  waterDepthAt,
  type Rect,
  type ReefStageLayout,
} from './view';

const COLOURS = CORAL_COLORS.length;
const SPACES = REEF_ROWS * REEF_COLS;
/** Biggest coral: 6 cells, 7 bridges, 2 hubs (the brain coral). */
const MAX_CELLS = 6, MAX_BRIDGES = 7, MAX_HUBS = 2;

/** Pool sizes: the whole reef, the tray's three slots, the coral in hand, and the spec's maximum load with room to spare. */
export const LAGOON_POOLS = {
  board: SPACES, sand: SPACES, stones: SPACES, fish: SPACES, shadows: SPACES, tops: SPACES + 3 * MAX_CELLS + MAX_CELLS,
  landing: MAX_CELLS, preview: SPACES,
  trayCells: 3 * MAX_CELLS, trayBridges: 3 * MAX_BRIDGES, trayHubs: 3 * MAX_HUBS,
  school: 14, wild: 10, weather: 56,
} as const;

/**
 * The far rim's bamboo: pole radius and its gap from the spaces, in screen points, so the band keeps its
 * room on every screen. A short band (the iPad's 76 pt) gets the slimmer pole, so the Islander keeps more
 * of the band's 48 pt below the score line.
 */
export const POLE_RADIUS_PT = 6.5;
export const SLIM_POLE_RADIUS_PT = 4;
/** Clear space (pt) between the frame's ink and what the reef draws inside it. */
export const RIM_GAP_PT = 0.5;
/** The frame's and screen's cartoon outline, in points (the poles are sized in points too). */
export const FRAME_INK_PT = 1.8;
export const poleRadiusPt = (f: ReefStageLayout) => (f.band.height >= 90 ? POLE_RADIUS_PT : SLIM_POLE_RADIUS_PT);
/**
 * How far (pt) anything drawn on an edge space reaches from its centre toward the frame: its sand face
 * (SAND_SIZE of the space, plus the sliver of the face's top edge the 10° camera shows), a coral's outline
 * (capped in points) and the preview halo. Stones, contact shadows, the landing light and Make Ten tops
 * sit inside these.
 */
export const reefReachPt = (f: ReefStageLayout) =>
  f.cell * Math.max(SAND_SIZE / 2 + SAND_DEPTH * SIN_PITCH, CORAL_PARTS.cell.rx + coralInkFor(f.cell), HALO_SIZE / 2);
/**
 * How far (pt) the frame's pole centres sit outside the reef's edge: the rails are seated against what the
 * reef draws, their ink RIM_GAP_PT clear of it. On a large screen the sand sets this (so the band keeps
 * its room); on a phone an edge coral's outline does.
 */
export const railOffsetPt = (f: ReefStageLayout) => poleRadiusPt(f) + FRAME_INK_PT + RIM_GAP_PT + reefReachPt(f) - f.cell / 2;
/** The top of the far rail on screen (pt): only the Islander's head, shoulders and hands rise above it upright. */
export const railTopY = (f: ReefStageLayout) => f.board.y - railOffsetPt(f) - poleRadiusPt(f);
/**
 * The very top of the frame on screen (pt): the side poles run FRAME_OVERHANG of a pole's radius up past
 * the rail (higher than the corner lashings reach), and their ink.
 */
export const frameTopY = (f: ReefStageLayout) => f.board.y - railOffsetPt(f) - FRAME_OVERHANG * poleRadiusPt(f) - FRAME_INK_PT;
/** The horizon's islets: their height, their half-width (their sand ring is 4.7 times their height) and edge margin, in pt. */
export const ISLET_RISE_PT = 13;
export const ISLET_HALF_WIDTH_PT = ISLET_RISE_PT * 4.2 * 1.12;
export const ISLET_MARGIN_PT = 6;
/** How far an islet's sand ring reaches below the horizon on screen (pt): its depth scales with its height. */
export const ISLET_BELOW_PT = ISLET_RISE_PT * 0.45;
/**
 * The horizon (pt): under the band's top, and above the frame by the islets' sand ring and a margin, so the
 * rail never stands in open sky and never touches an islet.
 */
export const reefHorizonY = (f: ReefStageLayout) => Math.max(4, Math.min(f.band.y + 12, frameTopY(f) - ISLET_BELOW_PT - 3));
/** The lagoon's surface, below the reef's bottom row (world y). */
export const WATER_Y = -(REEF_ROWS / 2) * ROW_STRETCH - 0.8;
/** The Islander's soles sit this far (rig metres) under the lagoon's surface: ankle-deep. */
export const ANKLE_DEPTH = 0.1;
/** The opacity of a tray coral that fits nowhere on the reef right now. */
export const DIM_OPACITY = 0.45;
/** Pip's drawn height (pt, outfit included) at most, and its longest. */
const PIP_HEIGHT_PT = 30, PIP_LENGTH_PT = 40;
/** At most this many clumps of wild reef on the lagoon. */
const WILD_CLUMPS = 14;
/** Clean Reef school fish length (pt). */
const SCHOOL_FISH_PT = 15;

export type LagoonFrameStats = { drawCalls: number; triangles: number };

/** The cluster pools of one colour: its cells, the bridges between them and the hubs in full squares. */
type ClusterBatches = { cell: OutlinedBatch; bridge: OutlinedBatch; hub: OutlinedBatch };
/** Where the characters stand for the current framing. */
type Stand = {
  /** The rim's top on screen (pt): only the head, shoulders and hands rise above it. */
  rimY: number;
  /** The top of the band's Islander-and-Pip room (under the score line). */
  standTop: number;
  islanderZ: number;
  pip: { scale: number; bottomY: number; height: number };
  /** Sideways: the woven screen the Islander stands behind (screen rect and depth). */
  fence: { rect: Rect; z: number } | null;
};

const layoutKey = (f: ReefStageLayout) => [f.width, f.height, f.cell, f.board.x, f.board.y, f.band.x, f.band.y, f.band.width, f.band.height, f.tray.x, f.tray.y, f.tray.width, f.tray.height, f.islanderX, f.pipFrom, f.pipTo, f.orientation].join('|');
const lookKey = (a: Atmosphere) => `${a.timeOfDay}|${a.weather}`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** A reef stone: listed in `rocks`, or (outside Make Ten, with no list) the board's rock value. */
const isRock = (frame: ReefSceneFrame, rocks: ReadonlySet<number>, s: number) => rocks.has(s) || (!frame.makeTen && frame.board[s] === ROCK_VALUE && !rocks.size);

export type LagoonWorldOptions = {
  readonly outfit?: OutfitId;
  readonly atmosphere?: Atmosphere;
};

/**
 * The 3D Little Lagoon: the fixed pitch-corrected camera, the lashed bamboo coral nursery frame in the
 * shallow lagoon with its 64 pale sand spaces, the wild reef outside it, every Reef Builder model, the
 * child's own Islander behind the far rim and Pip swimming beside them, drawn from a plain frame each
 * update. It owns no rules, and moves nothing on its own beyond Pip's drift and a breath.
 */
export class LagoonWorld {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 10);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  rig: IslanderRig;
  pip: PipModel;

  private layoutNow: ReefStageLayout;
  private layoutAt = '';
  private lookNow: ResolvedReefLook;
  private lookAt = '';
  private outfitNow: OutfitId;
  private stand: Stand;
  private rigTop = 1.9;
  private rigWidth = 0.6;
  private horizonZ = -60;
  private weatherZ = -58;

  private readonly hemi: HemisphereLight;
  private readonly ambient: AmbientLight;
  private readonly sun: DirectionalLight;

  /** A tray coral that fits nowhere: lit, ink and self-lit tops all at 0.45 opacity. */
  private readonly dimLit = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: DIM_OPACITY });
  private readonly dimInk: MeshBasicMaterial;
  private readonly dimGlow = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: DIM_OPACITY });
  /** The sunlit landing light, the gold preview halo and the opening polyps. */
  private readonly landingMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false });
  private readonly haloMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false });
  private readonly openMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1 });

  /** Geometries this world built and still holds (freed on replace and on dispose). */
  private readonly owned = new Set<BufferGeometry>();

  private readonly sky: Mesh;
  private readonly lagoon: Mesh;
  private readonly islets: Mesh;
  private readonly waterLines: Mesh;
  private readonly frameLit: Mesh;
  private readonly frameInk: Mesh;
  private readonly fenceLit: Mesh;
  private readonly fenceInk: Mesh;
  private readonly sand: Batch;
  private readonly sandAlt: Batch;
  private readonly shadows: Batch;
  /** Reef coral, one pool per colour: four draw calls and their four ink hulls for a full reef. */
  private readonly board: readonly OutlinedBatch[];
  private readonly tray: readonly ClusterBatches[];
  private readonly trayDim: readonly ClusterBatches[];
  private readonly held: readonly ClusterBatches[];
  private readonly stones: OutlinedBatch;
  private readonly fish: OutlinedBatch;
  private readonly tops: Batch;
  private readonly topsDim: Batch;
  /** Numerals 1..9, one pool each (index 0 is the 1). */
  private readonly digits: readonly Batch[];
  private readonly digitsDim: readonly Batch[];
  private readonly landing: Batch;
  private readonly halo: Batch;
  private readonly openPolyps: Batch;
  private readonly school: OutlinedBatch;
  private readonly wild: readonly OutlinedBatch[];
  private readonly weather: Batch;
  private readonly islanderHolder = new Group();
  private readonly pipHolder = new Group();
  /** The coral ink width (spaces) the outlines are built for: capped in points, so it follows the screen. */
  private coralInk = 0;

  constructor(look: IslanderLook, options: LagoonWorldOptions = {}) {
    const m = this.materials;
    addLights(this.scene);
    const lights = this.scene.children as unknown as { isHemisphereLight?: boolean; isAmbientLight?: boolean; isDirectionalLight?: boolean }[];
    this.hemi = lights.find(l => l.isHemisphereLight) as unknown as HemisphereLight;
    this.ambient = lights.find(l => l.isAmbientLight) as unknown as AmbientLight;
    this.sun = lights.find(l => l.isDirectionalLight) as unknown as DirectionalLight;
    this.dimInk = new MeshBasicMaterial({ color: `#${m.ink.color.getHexString()}`, side: BackSide, transparent: true, opacity: DIM_OPACITY });
    this.outfitNow = options.outfit ?? 'island';
    this.lookNow = resolveReefLook(options.atmosphere ?? defaultAtmosphere);
    this.layoutNow = reefStageLayout(393, 852, { top: 59, bottom: 34, left: 0, right: 0 });

    const own = <G extends BufferGeometry>(g: G): G => { this.owned.add(g); return g; };
    const placeholder = () => own(new PlaneGeometry(1, 1));
    const inked = (o: Outlined, ink: number) => { const hull = inflate(o.silhouette, ink); o.silhouette.dispose(); return { lit: own(o.geometry), ink: own(hull) }; };

    this.sky = new Mesh(placeholder(), m.glowFlat);
    this.sky.renderOrder = -10;
    this.lagoon = new Mesh(placeholder(), m.glowFlat);
    this.islets = new Mesh(placeholder(), m.litFlat);
    this.waterLines = new Mesh(own(waterLinesGeometry(REEF_COLS + 0.12, REEF_ROWS * ROW_STRETCH + 0.12)), m.lit);
    this.frameLit = new Mesh(placeholder(), m.lit);
    this.frameInk = new Mesh(placeholder(), m.ink);
    this.fenceLit = new Mesh(placeholder(), m.lit);
    this.fenceInk = new Mesh(placeholder(), m.ink);
    const named: [Mesh, string][] = [[this.sky, 'sky'], [this.lagoon, 'lagoon'], [this.islets, 'islets'], [this.waterLines, 'water.lines'], [this.frameLit, 'frame.lit'], [this.frameInk, 'frame.ink'], [this.fenceLit, 'fence.lit'], [this.fenceInk, 'fence.ink']];
    for (const [mesh, name] of named) mesh.name = name;
    this.scene.add(this.sky, this.lagoon, this.islets, this.waterLines, this.frameLit, this.frameInk, this.fenceLit, this.fenceInk);

    this.sand = makeBatch('sand', this.scene, own(sandGeometry(REEF_ACTORS.sand)), m.lit, LAGOON_POOLS.sand);
    this.sandAlt = makeBatch('sand.alt', this.scene, own(sandGeometry(REEF_ACTORS.sandAlt)), m.lit, LAGOON_POOLS.sand);
    this.shadows = makeBatch('shadows', this.scene, own(contactShadowGeometry()), m.shadow, LAGOON_POOLS.shadows);

    // Coral: every colour has its own geometry and pool, so the reef is drawn in batches by colour.
    const cells = Array.from({ length: COLOURS }, (_, c) => coralCellGeometry(c));
    const bridges = Array.from({ length: COLOURS }, (_, c) => coralBridgeGeometry(c));
    const hubs = Array.from({ length: COLOURS }, (_, c) => coralHubGeometry(c));
    const small = { cells: Array.from({ length: COLOURS }, (_, c) => coralCellGeometry(c, 'small')), bridges: Array.from({ length: COLOURS }, (_, c) => coralBridgeGeometry(c, 'small')), hubs: Array.from({ length: COLOURS }, (_, c) => coralHubGeometry(c, 'small')) };
    for (const g of [...cells, ...bridges, ...hubs, ...small.cells, ...small.bridges, ...small.hubs]) own(g);
    // Outlines: one smooth ink oval per part, shared by every colour; the tray's is as wide on screen as the
    // reef's. They are rebuilt when a screen's space size changes them (`layoutCoralInk`).
    const inkOf = (ink: number) => ({ cell: own(coralInkGeometry('cell', ink)), bridge: own(coralInkGeometry('bridge', ink)), hub: own(coralInkGeometry('hub', ink)) });
    this.coralInk = coralInkFor(this.layoutNow.cell);
    const inks = { board: inkOf(this.coralInk), tray: inkOf(this.coralInk / TRAY_SCALE) };
    const full = { cells, bridges, hubs };
    const cluster = (c: number, models: typeof full, ink: typeof inks.board, litMat: Material, inkMat: Material, cap: { cells: number; bridges: number; hubs: number }, name: string): ClusterBatches => ({
      cell: makeInkedBatch(`${name}.cell.${CORAL_COLORS[c]}`, this.scene, models.cells[c], ink.cell, litMat, inkMat, cap.cells),
      bridge: makeInkedBatch(`${name}.bridge.${CORAL_COLORS[c]}`, this.scene, models.bridges[c], ink.bridge, litMat, inkMat, cap.bridges),
      hub: makeInkedBatch(`${name}.hub.${CORAL_COLORS[c]}`, this.scene, models.hubs[c], ink.hub, litMat, inkMat, cap.hubs),
    });
    this.board = cells.map((g, c) => makeInkedBatch(`coral.${CORAL_COLORS[c]}`, this.scene, g, inks.board.cell, m.lit, m.ink, LAGOON_POOLS.board));
    const trayCap = { cells: LAGOON_POOLS.trayCells, bridges: LAGOON_POOLS.trayBridges, hubs: LAGOON_POOLS.trayHubs };
    this.tray = cells.map((_, c) => cluster(c, small, inks.tray, m.lit, m.ink, trayCap, 'tray'));
    this.trayDim = cells.map((_, c) => cluster(c, small, inks.tray, this.dimLit, this.dimInk, trayCap, 'tray.dim'));
    this.held = cells.map((_, c) => cluster(c, full, inks.board, m.lit, m.ink, { cells: MAX_CELLS, bridges: MAX_BRIDGES, hubs: MAX_HUBS }, 'held'));
    // A dimmed coral is see-through: its nearest parts (the mounds) draw first and write depth, so the
    // bridges and hubs behind them never blend twice; the outline draws last, behind them all.
    for (const c of this.trayDim) {
      c.cell.lit.mesh.renderOrder = 3; c.bridge.lit.mesh.renderOrder = 3.5; c.hub.lit.mesh.renderOrder = 4;
      for (const b of [c.cell, c.bridge, c.hub]) b.ink.mesh.renderOrder = 5;
    }
    for (const c of this.held) for (const b of [c.cell, c.bridge, c.hub]) { b.lit.mesh.renderOrder = 10; b.ink.mesh.renderOrder = 10; }

    const stone = inked(reefStoneGeometry(), PROP_INK);
    this.stones = makeInkedBatch('stones', this.scene, stone.lit, stone.ink, m.lit, m.ink, LAGOON_POOLS.stones);
    const fish = inked(trappedFishGeometry(), PROP_INK);
    this.fish = makeInkedBatch('fish', this.scene, fish.lit, fish.ink, m.lit, m.ink, LAGOON_POOLS.fish);
    const top = own(topDiscGeometry());
    this.tops = makeBatch('tops', this.scene, top, m.glow, LAGOON_POOLS.tops);
    this.topsDim = makeBatch('tops.dim', this.scene, top, this.dimGlow, 3 * MAX_CELLS, 6);
    const digitGeos = Array.from({ length: 9 }, (_, i) => own(digitGeometry(i + 1)));
    this.digits = digitGeos.map((g, i) => makeBatch(`digits.${i + 1}`, this.scene, g, m.glow, LAGOON_POOLS.tops));
    this.digitsDim = digitGeos.map((g, i) => makeBatch(`digits.dim.${i + 1}`, this.scene, g, this.dimGlow, 3 * MAX_CELLS, 7));
    this.landing = makeBatch('landing', this.scene, own(landingGlowGeometry()), this.landingMat, LAGOON_POOLS.landing, 1);
    this.halo = makeBatch('preview.halo', this.scene, own(previewHaloGeometry()), this.haloMat, LAGOON_POOLS.preview, 1);
    this.openPolyps = makeBatch('preview.polyps', this.scene, own(openPolypsGeometry()), this.openMat, LAGOON_POOLS.preview, 2);
    const school = inked(schoolFishGeometry(), PROP_INK);
    this.school = makeInkedBatch('school', this.scene, school.lit, school.ink, m.lit, m.ink, LAGOON_POOLS.school);
    this.wild = [wildCoralGeometry(REEF_ACTORS.wildRose, 3), wildCoralGeometry(REEF_ACTORS.wildOlive, 11), wildStoneGeometry()].map((o, i) => {
      const w = inked(o, PROP_INK);
      return makeInkedBatch(`wild.${i}`, this.scene, w.lit, w.ink, m.lit, m.ink, LAGOON_POOLS.wild);
    });
    this.weather = makeBatch('weather', this.scene, placeholder(), m.glow, LAGOON_POOLS.weather);

    this.rig = buildIslander(look, { face: true, materials: m });
    this.islanderHolder.add(this.rig.root);
    this.pip = buildPip(this.outfitNow, m);
    this.pipHolder.add(this.pip.root);
    this.islanderHolder.name = 'islander';
    this.pipHolder.name = 'pip';
    this.scene.add(this.islanderHolder, this.pipHolder);
    this.prepareRig();

    this.stand = { rimY: 0, standTop: 0, islanderZ: -40, pip: { scale: 1, bottomY: 0, height: 1 }, fence: null };
    this.applyLook(this.lookNow);
    this.applyLayout(this.layoutNow);
  }

  get layout(): ReefStageLayout { return this.layoutNow; }
  get currentLook(): ResolvedReefLook { return this.lookNow; }
  get outfit(): OutfitId { return this.outfitNow; }
  /** Where the characters stand for this framing, for tests. */
  get standing(): Readonly<Stand> { return this.stand; }
  /** The lagoon's far edge (world z) and the depth the weather falls at. */
  get depths() { return { horizon: this.horizonZ, weather: this.weatherZ, islander: this.stand.islanderZ }; }

  /** Swap a mesh's geometry for a new one this world owns, freeing the old one when nothing else draws it. */
  private swap(mesh: Mesh | InstancedMesh, g: BufferGeometry): void {
    const old = mesh.geometry;
    this.owned.add(g);
    mesh.geometry = g;
    if (old !== g) {
      let shared = false;
      this.scene.traverse(o => { if ((o as Mesh).isMesh && (o as Mesh).geometry === old) shared = true; });
      if (!shared) { old.dispose(); this.owned.delete(old); }
    }
  }

  /** Hide what the rim hides, pose at rest and measure the rig above its rim line. */
  private prepareRig(): void {
    for (const o of hiddenBelowRim(this.rig)) o.visible = false;
    poseReefIslander(this.rig, { clock: 0, reducedMotion: true });
    this.rig.root.updateMatrixWorld(true);
    const inv = this.rig.root.matrixWorld.clone().invert(), box = new Box3(), part = new Box3();
    this.rig.root.traverseVisible(o => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.computeBoundingBox();
      part.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);
      box.union(part);
    });
    this.rigTop = Math.max(RIM_ON_BODY + 0.3, box.max.y);
    this.rigWidth = Math.max(0.3, box.max.x - box.min.x);
  }

  /** Swap the child's Islander (a new look from the closet), freeing the old rig. */
  setIslanderLook(look: IslanderLook): void {
    this.rig.root.removeFromParent();
    this.rig.dispose();
    this.rig = buildIslander(look, { face: true, materials: this.materials });
    this.islanderHolder.add(this.rig.root);
    this.prepareRig();
    this.placeCharacters(this.layoutNow);
  }

  private setOutfit(outfit: OutfitId): void {
    if (outfit === this.outfitNow) return;
    this.outfitNow = outfit;
    this.pip.root.removeFromParent();
    this.pip.dispose();
    this.pip = buildPip(outfit, this.materials);
    this.pipHolder.add(this.pip.root);
    this.placeCharacters(this.layoutNow);
  }

  private applyLook(look: ResolvedReefLook): void {
    this.lookNow = look;
    const s = look.sky;
    this.scene.background = null;
    this.hemi.color.set(s.hemiSky); this.hemi.groundColor.set(s.hemiGround); this.hemi.intensity = s.hemiIntensity;
    this.ambient.intensity = s.ambientIntensity;
    this.sun.color.set(s.sunColor); this.sun.intensity = look.sunIntensity;
    this.sun.position.set(s.sunPosition[0], s.sunPosition[1], s.sunPosition[2]);
    if (look.weather.form !== PARTICLE.none) {
      this.swap(this.weather.mesh, weatherParticleGeometry(look.weather.form, look.weather.particle, look.weather.particleAlt));
      // Leaves are lit like the scenery; the other particles glow.
      this.weather.mesh.material = look.weather.form === PARTICLE.leaf ? this.materials.lit : this.materials.glow;
    }
    this.layoutBackdrop(this.layoutNow);
  }

  private applyLayout(f: ReefStageLayout): void {
    this.layoutNow = f;
    applyReefCamera(this.camera, f);
    this.layoutCoralInk(f);
    this.layoutFrame(f);
    this.placeCharacters(f);
    this.layoutBackdrop(f);
    this.layoutWildReef(f);
  }

  /**
   * The horizon sits just under the top of the band, behind the score line, and always above the frame's
   * top rail (sideways the band starts level with the reef, so the rail sets it there).
   */
  private horizonY(f: ReefStageLayout): number { return reefHorizonY(f); }

  /** Sky, lagoon and islets: everything that depends on the sky and on the screen. */
  private layoutBackdrop(f: ReefStageLayout): void {
    const p = reefCameraPose(f), look = this.lookNow;
    const cx = (p.left + p.right) / 2, span = p.right - p.left + 60;
    this.horizonZ = waterDepthAt(f, this.horizonY(f), WATER_Y);
    const near = Math.max(60, (WATER_Y * COS_PITCH - p.bottom + 4) / SIN_PITCH);
    this.swap(this.lagoon, lagoonGeometry(look, near, this.horizonZ - 1, span));
    this.lagoon.position.set(cx, WATER_Y, 0);
    // Islets: whole on screen, one at each edge, never cut off by the viewport.
    const rise = ISLET_RISE_PT / (f.cell * COS_PITCH), inset = ISLET_HALF_WIDTH_PT + ISLET_MARGIN_PT;
    const [lx] = screenToWorld(f, inset, this.horizonY(f), this.horizonZ);
    const [rx] = screenToWorld(f, f.width - inset, this.horizonY(f), this.horizonZ);
    this.swap(this.islets, isletGeometry(look, lx, rx, rise));
    this.islets.position.set(0, WATER_Y, this.horizonZ);
    // Sky: a camera-facing sheet behind the islets covering the whole view.
    const d = -this.horizonZ * COS_PITCH + 40;
    this.swap(this.sky, skyGeometry(look));
    this.sky.rotation.set(-Math.atan2(SIN_PITCH, COS_PITCH), 0, 0);
    this.sky.scale.set(p.right - p.left + 8, p.top - p.bottom + 8, 1);
    const ux = (p.top + p.bottom) / 2;
    this.sky.position.set(cx, ux * COS_PITCH - d * SIN_PITCH, -ux * SIN_PITCH - d * COS_PITCH);
  }

  /**
   * The coral outlines for this screen's space size: 0.06 of a space, at most CORAL_INK_MAX_PT, so an edge
   * coral's outline never reaches the frame's rails on a large screen. The reef and the coral in hand share
   * one set of ink ovals, the tray (and its dimmed corals) another, as wide on screen.
   */
  private layoutCoralInk(f: ReefStageLayout): void {
    const ink = coralInkFor(f.cell);
    if (ink === this.coralInk) return;
    this.coralInk = ink;
    const parts = ['cell', 'bridge', 'hub'] as const;
    const reef = (part: CoralPart) => [...(part === 'cell' ? this.board : []), ...this.held.map(c => c[part])];
    const tray = (part: CoralPart) => [...this.tray, ...this.trayDim].map(c => c[part]);
    for (const part of parts) {
      for (const [width, pools] of [[ink, reef(part)], [ink / TRAY_SCALE, tray(part)]] as const) {
        const g = coralInkGeometry(part, width);
        for (const pool of pools) this.swap(pool.ink.mesh, g);
      }
    }
  }

  /** The nursery frame for this screen: poles a fixed size in points, so the band keeps its room on an iPad too. */
  private layoutFrame(f: ReefStageLayout): void {
    const pole = poleRadiusPt(f), r = pole / f.cell, z = r + 0.02, out = railOffsetPt(f) / f.cell, up = REEF_ROWS / 2 + out;
    const frame = frameGeometry({ halfW: REEF_COLS / 2 + out, halfH: up / COS_PITCH, radius: r, z: 0, legBottom: (WATER_Y - 1.2 - (z * SIN_PITCH) / COS_PITCH), ink: FRAME_INK_PT / f.cell, gap: RIM_GAP_PT / f.cell });
    this.swap(this.frameLit, frame.geometry);
    this.swap(this.frameInk, inflate(frame.silhouette, FRAME_INK_PT / f.cell));
    frame.silhouette.dispose();
    // The whole frame sits at depth z; its y lifts by z · tan(10°) so its poles land on their screen spots.
    for (const mesh of [this.frameLit, this.frameInk]) mesh.position.set(0, (z * SIN_PITCH) / COS_PITCH, z);
  }

  /** Stand the Islander behind the rim and set Pip's swimming line, both inside the band. */
  private placeCharacters(f: ReefStageLayout): void {
    const upright = f.orientation === 'upright';
    const standTop = f.band.y + SCORE_LINE_PT + 1, pole = poleRadiusPt(f);
    const bandBottom = f.band.y + f.band.height;
    const rimY = upright ? railTopY(f) : bandBottom - 2 * pole - 2;
    // Fit the head, shoulders and hands between the score line and the rim, and inside the Islander's spot.
    const ptPerM = Math.max(1, Math.min((rimY - standTop - 2) / (this.rigTop - RIM_ON_BODY), 72 / this.rigWidth));
    const s = ptPerM / (f.cell * COS_PITCH);
    const rootY = WATER_Y - ANKLE_DEPTH * s, rimWorld = rootY + RIM_ON_BODY * s;
    const upRim = (f.board.y + f.board.height / 2 - rimY) / f.cell;
    // Deep enough that the lagoon's surface meets their ankles, and always in front of the horizon.
    const islanderZ = Math.max(this.horizonZFor(f) + 3, (rimWorld * COS_PITCH - upRim) / SIN_PITCH);
    // Their rim line is drawn exactly on the rim's top (at the horizon clamp they stand a little deeper).
    const [ix, rimAt] = screenToWorld(f, f.islanderX, rimY, islanderZ);
    this.islanderHolder.position.set(ix, rimAt - RIM_ON_BODY * s, islanderZ);
    this.islanderHolder.scale.setScalar(s);

    // Sideways, a short woven screen of the nursery stands in front of them, from the rim down into the lagoon.
    let fence: Stand['fence'] = null;
    if (!upright) {
      const z = islanderZ + 2, by = f.board.y + f.board.height / 2;
      const waterScreenY = by - (WATER_Y * COS_PITCH - z * SIN_PITCH) * f.cell;
      const left = f.band.x + 4, right = f.band.x + f.band.width - 4;
      const rect: Rect = { x: left, y: rimY, width: right - left, height: Math.max(8, waterScreenY - rimY + 6) };
      const radius = pole / f.cell, width = rect.width / f.cell, height = rect.height / (f.cell * COS_PITCH) + 0.6;
      const g = screenFenceGeometry(width, height, radius);
      this.swap(this.fenceLit, g.geometry);
      this.swap(this.fenceInk, inflate(g.silhouette, FRAME_INK_PT / f.cell));
      g.silhouette.dispose();
      const [fx, fy] = screenToWorld(f, left + rect.width / 2, rimY, z);
      for (const mesh of [this.fenceLit, this.fenceInk]) mesh.position.set(fx, fy, z);
      fence = { rect, z };
    }
    this.fenceLit.visible = this.fenceInk.visible = !!fence;

    // Pip: a set height, its belly skimming the lagoon just above the rim.
    const height = Math.min(PIP_HEIGHT_PT, (rimY - standTop) * 0.7);
    const scaleByHeight = height / (this.pip.height * f.cell * COS_PITCH);
    const scale = Math.min(scaleByHeight, PIP_LENGTH_PT / (this.pip.length * f.cell));
    this.stand = { rimY, standTop, islanderZ, pip: { scale, bottomY: rimY - 1.5, height: this.pip.height * scale * f.cell * COS_PITCH }, fence };
  }

  private horizonZFor(f: ReefStageLayout): number { return waterDepthAt(f, this.horizonY(f), WATER_Y); }

  /** Pip at `at` (0..1) along its line this frame, bobbing gently unless motion is reduced. */
  private placePip(at: number, clock: number, still: boolean): void {
    const f = this.layoutNow, st = this.stand.pip, s = st.scale;
    const bob = still ? 0 : Math.sin(clock * 2.1) * 1.2;
    const cx = f.pipFrom + clamp(at, 0, 1) * (f.pipTo - f.pipFrom);
    const bottom = st.bottomY - Math.max(0, bob);
    // The lagoon's surface crosses Pip a quarter of the way up: Pip is swimming, never in the air.
    const z = waterDepthAt(f, bottom - st.height * 0.25, WATER_Y);
    const rootX = cx - (this.pip.minX + this.pip.length / 2) * s * f.cell;
    // Pip's lowest point (a fin and its ink) sits on `bottom`, not its belly.
    const [x, y] = screenToWorld(f, rootX, bottom + this.pip.minY * s * f.cell * COS_PITCH, z);
    this.pipHolder.position.set(x, y, z);
    this.pipHolder.scale.setScalar(s);
    this.pip.body.rotation.set(0, 0, still ? 0 : Math.sin(clock * 3.3) * 0.04);
  }

  /** Clumps of wild reef on the lagoon outside the frame, the tray and the band. */
  private layoutWildReef(f: ReefStageLayout): void {
    for (const b of this.wild) resetOutlined(b);
    // Clear of the frame's poles and legs around the reef (and of everything in the band and tray).
    const pad = railOffsetPt(f) + poleRadiusPt(f) + FRAME_INK_PT + 6, top = this.horizonY(f) + 18;
    const keepOut: Rect[] = [f.band, f.tray];
    if (this.stand.fence) keepOut.push(this.stand.fence.rect);
    const step = Math.max(34, Math.min(f.width, f.height) / 9);
    // The nearest row first, its feet along the screen's bottom edge (on an iPad the only open water
    // below the tray), then rows back toward the horizon.
    const rows = [f.height - 6];
    for (let gy = top; gy < f.height - step * 0.5; gy += step * 0.8) rows.push(gy);
    let n = 0;
    for (const gy of rows) {
      const edge = gy === rows[0];
      for (let gx = step * 0.3; gx < f.width && n < WILD_CLUMPS; gx += step) {
        const k = Math.round(gx * 7 + gy * 13);
        const x = gx + (hash01(k) - 0.5) * step * 0.6, y = gy + (edge ? -hash01(k + 1) * 6 : (hash01(k + 1) - 0.5) * step * 0.3);
        if (hash01(k + 2) > 0.62) continue;
        // Farther clumps are drawn smaller, so the lagoon reads as deep.
        const far = clamp((f.height - y) / f.height, 0, 1);
        const sizePt = (34 - 16 * far) * (0.8 + hash01(k + 3) * 0.4);
        // Keep the whole clump (it rises about its own size above its foot) clear of the reef, tray and band.
        const clump: Rect = { x: x - sizePt * 0.5, y: y - sizePt, width: sizePt, height: sizePt * 1.15 };
        // Whole on screen: never cut off at an edge.
        if (clump.x < 2 || clump.x + clump.width > f.width - 2 || clump.y + clump.height > f.height - 2) continue;
        const near = (r: Rect, gap: number) => clump.x < r.x + r.width + gap && clump.x + clump.width > r.x - gap && clump.y < r.y + r.height + gap && clump.y + clump.height > r.y - gap;
        if (near(f.board, pad) || keepOut.some(r => near(r, 6))) continue;
        const z = waterDepthAt(f, y, WATER_Y);
        if (!(z > this.horizonZFor(f) + 2)) continue;
        const [wx] = screenToWorld(f, x, y, z);
        const pool = this.wild[Math.floor(hash01(k + 4) * this.wild.length) % this.wild.length];
        if (pool.lit.count >= pool.lit.capacity) continue;
        pushOutlined(pool, wx, WATER_Y, z, 0, (hash01(k + 5) - 0.5) * 1.2, 0, sizePt / (f.cell * 0.9));
        n++;
      }
    }
    for (const b of this.wild) finishOutlined(b);
  }

  update(frame: ReefSceneFrame): void {
    const layout = frame.layout ?? reefStageLayout(frame.width, frame.height, frame.insets);
    const lk = lookKey(frame.atmosphere ?? defaultAtmosphere);
    if (lk !== this.lookAt) {
      this.lookAt = lk;
      this.applyLook(resolveReefLook(frame.atmosphere ?? defaultAtmosphere));
    }
    const fk = layoutKey(layout);
    if (fk !== this.layoutAt) {
      this.layoutAt = fk;
      this.applyLayout(layout);
    }
    if (frame.outfit) this.setOutfit(frame.outfit);
    const f = this.layoutNow;

    this.drawBoard(frame);
    this.drawTray(frame.tray ?? [], f);
    this.drawHeld(frame.held ?? null, f);
    this.drawGlows(frame);
    for (const b of [this.tops, this.topsDim, ...this.digits, ...this.digitsDim]) finish(b);

    poseReefIslander(this.rig, { look: frame.islander?.look, clock: frame.clock, reducedMotion: frame.reducedMotion });
    const drift = frame.reducedMotion ? 0 : 0.5 - 0.5 * Math.cos(frame.clock * 0.35);
    this.placePip(frame.pip?.at ?? drift, frame.clock, frame.reducedMotion);
    this.drawSchool(frame.school ?? null, frame.clock, frame.reducedMotion);
    this.updateWeather(frame.clock, frame.reducedMotion);
  }

  /** Sand, coral by colour, reef stones, trapped fish, contact shadows and Make Ten tops: each exactly on its space. */
  private drawBoard(frame: ReefSceneFrame): void {
    for (const b of [this.sand, this.sandAlt, this.shadows]) reset(b);
    for (const b of this.board) resetOutlined(b);
    resetOutlined(this.stones);
    resetOutlined(this.fish);
    reset(this.tops); reset(this.topsDim);
    for (const d of [...this.digits, ...this.digitsDim]) reset(d);
    const rocks = new Set(frame.rocks ?? []), fish = new Set(frame.fish ?? []);
    for (let s = 0; s < SPACES; s++) {
      const row = spaceRow(s), col = spaceCol(s), [x, y] = cellToWorld(row, col);
      push(hash01(s * 3 + 7) < 0.5 ? this.sand : this.sandAlt, x, y, 0, 0, 0, 0, 1, ROW_STRETCH, 1);
      const v = frame.board[s] ?? 0;
      if (isRock(frame, rocks, s)) {
        const [rx, ry, rz] = cellToWorld(row, col, CORAL_Z - 0.03);
        pushOutlined(this.stones, rx, ry, rz, 0, 0, 0, 1, ROW_STRETCH, 1);
        this.pushShadow(row, col);
        continue;
      }
      if (v <= 0) continue;
      const colour = clamp(Math.round(frame.appearance[s] ?? 0), 0, COLOURS - 1);
      const [cx, cy, cz] = cellToWorld(row, col, CORAL_Z);
      pushOutlined(this.board[colour], cx, cy, cz, 0, 0, 0, 1, ROW_STRETCH, 1);
      this.pushShadow(row, col);
      if (frame.makeTen) this.pushTop(cx, cy, cz, v, 1, false);
      if (fish.has(s)) {
        const [fx, fy, fz] = cellToWorld(row, col, FISH_Z);
        pushOutlined(this.fish, fx + 0.06, fy - 0.16 * ROW_STRETCH, fz, 0, 0, 0.08, 0.9, 0.9 * ROW_STRETCH, 0.9);
      }
    }
    for (const b of [this.sand, this.sandAlt, this.shadows]) finish(b);
    for (const b of this.board) finishOutlined(b);
    finishOutlined(this.stones);
    finishOutlined(this.fish);
  }

  private pushShadow(row: number, col: number): void {
    const [x, y] = cellToWorld(row, col, 0.004);
    push(this.shadows, x + SHADOW_OFFSET[0], y + SHADOW_OFFSET[1], 0.004, 0, 0, 0, 1, ROW_STRETCH, 1);
  }

  /** A Make Ten top and its numeral, centred on a mound at (x, y, z) of scale `s`. */
  private pushTop(x: number, y: number, z: number, value: number, s: number, dim: boolean): void {
    const n = clamp(Math.round(value), 1, 9);
    const lift = (d: number) => y + (d * s * SIN_PITCH) / COS_PITCH;
    push(dim ? this.topsDim : this.tops, x, lift(TOP_Z), z + TOP_Z * s, 0, 0, 0, s, s * ROW_STRETCH, s);
    push((dim ? this.digitsDim : this.digits)[n - 1], x, lift(DIGIT_Z), z + DIGIT_Z * s, 0, 0, 0, s, s * ROW_STRETCH, s);
  }

  /**
   * One coral cluster: a mound on every cell, a bridge between side-by-side cells and a hub in every full
   * square. `at(row, col)` gives each cell centre's world point; `s` is the drawn scale.
   */
  private pushCluster(batches: ClusterBatches, piece: ReefCoralPiece, at: (row: number, col: number) => [number, number, number], s: number, dim: boolean): void {
    const shape = CORALS[piece.shape] ?? CORALS[0], layout = clusterLayout(shape.cells);
    for (const [r, c] of layout.cells) {
      const [x, y, z] = at(r, c);
      pushOutlined(batches.cell, x, y, z, 0, 0, 0, s, s * ROW_STRETCH, s);
      if (piece.value !== undefined) this.pushTop(x, y, z, piece.value, s, dim);
    }
    for (const b of layout.bridges) {
      const [ax, ay, az] = at(b.row, b.col), [bx, by, bz] = at(b.down ? b.row + 1 : b.row, b.down ? b.col : b.col + 1);
      // A bridge along local x; a downward one is turned a quarter, its local x then running down the world's y.
      if (b.down) pushOutlined(batches.bridge, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 0, 0, Math.PI / 2, s * ROW_STRETCH, s, s);
      else pushOutlined(batches.bridge, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 0, 0, 0, s, s * ROW_STRETCH, s);
    }
    for (const [r, c] of layout.hubs) {
      const a = at(r, c), d = at(r + 1, c + 1);
      pushOutlined(batches.hub, (a[0] + d[0]) / 2, (a[1] + d[1]) / 2, (a[2] + d[2]) / 2, 0, 0, 0, s, s * ROW_STRETCH, s);
    }
  }

  private clusterReset(set: readonly ClusterBatches[]): void { for (const c of set) for (const b of [c.cell, c.bridge, c.hub]) resetOutlined(b); }
  private clusterFinish(set: readonly ClusterBatches[]): void { for (const c of set) for (const b of [c.cell, c.bridge, c.hub]) finishOutlined(b); }

  /** Depth the tray is drawn at: just in front of the lagoon's surface where the camera sees the tray's bottom. */
  private trayZ(f: ReefStageLayout): number { return waterDepthAt(f, f.tray.y + f.tray.height, WATER_Y) + 1.5; }

  /** The tray's three slots: each coral at 0.45 of a space, centred in its slot; a coral that fits nowhere at 0.45 opacity. */
  private drawTray(tray: readonly (ReefTraySlot | null)[], f: ReefStageLayout): void {
    this.clusterReset(this.tray);
    this.clusterReset(this.trayDim);
    const z = this.trayZ(f), slotW = f.tray.width / 3;
    tray.slice(0, 3).forEach((piece, i) => {
      if (!piece) return;
      const shape = CORALS[piece.shape] ?? CORALS[0];
      const s = TRAY_SCALE * clamp(piece.scale ?? 1, 0.05, 1 / TRAY_SCALE), step = s * f.cell;
      const cx = piece.at?.x ?? f.tray.x + slotW * (i + 0.5), cy = piece.at?.y ?? f.tray.y + f.tray.height / 2;
      const at = (r: number, c: number) => screenToWorld(f, cx + (c - (shape.cols - 1) / 2) * step, cy + (r - (shape.rows - 1) / 2) * step, z);
      const colour = clamp(Math.round(piece.color), 0, COLOURS - 1);
      this.pushCluster((piece.dim ? this.trayDim : this.tray)[colour], piece, at, s, !!piece.dim);
    });
    this.clusterFinish(this.tray);
    this.clusterFinish(this.trayDim);
  }

  /** The coral in the child's hand: full size, its top-left corner at (left, top), in front of everything on screen. */
  private drawHeld(held: ReefSceneFrame['held'], f: ReefStageLayout): void {
    this.clusterReset(this.held);
    if (held) {
      const z = waterDepthAt(f, f.height + f.cell * 4, WATER_Y) + 3;
      const s = clamp(held.scale ?? 1, 0.05, 1), step = s * f.cell;
      const at = (r: number, c: number) => screenToWorld(f, held.left + (c + 0.5) * step, held.top + (r + 0.5) * step, z);
      this.pushCluster(this.held[clamp(Math.round(held.color), 0, COLOURS - 1)], held, at, s, false);
    }
    this.clusterFinish(this.held);
  }

  /** The sunlit landing light on its empty spaces, and the opening-polyp gold preview on coral in lines that would clear. */
  private drawGlows(frame: ReefSceneFrame): void {
    reset(this.landing); reset(this.halo); reset(this.openPolyps);
    for (const s of frame.landing ?? []) {
      if (s < 0 || s >= SPACES) continue;
      const [x, y, z] = cellToWorld(spaceRow(s), spaceCol(s), LANDING_Z);
      push(this.landing, x, y, z, 0, 0, 0, 1, ROW_STRETCH, 1);
    }
    const preview = frame.preview;
    if (preview && preview.glow > 0) {
      const glow = clamp(preview.glow, 0, 1);
      this.haloMat.opacity = 0.8 * glow;
      this.openMat.opacity = glow;
      const rocks = new Set(frame.rocks ?? []);
      for (const s of preview.spaces) {
        if (s < 0 || s >= SPACES) continue;
        const [hx, hy, hz] = cellToWorld(spaceRow(s), spaceCol(s), HALO_Z);
        push(this.halo, hx, hy, hz, 0, 0, 0, 1, ROW_STRETCH, 1);
        // Polyps open only on coral: never on empty sand (the landing light shows there) or on a stone.
        if (!((frame.board[s] ?? 0) > 0) || isRock(frame, rocks, s)) continue;
        const [ox, oy, oz] = cellToWorld(spaceRow(s), spaceCol(s), CORAL_Z + OPEN_Z);
        push(this.openPolyps, ox, oy, oz, 0, 0, 0, 1, ROW_STRETCH, 1);
      }
    }
    finish(this.landing); finish(this.halo); finish(this.openPolyps);
  }

  /** The Clean Reef school sweeping across the band, `t` of the way, skimming the lagoon's surface; never outside the band. */
  private drawSchool(t: number | null, clock: number, still: boolean): void {
    resetOutlined(this.school);
    if (t !== null) {
      const f = this.layoutNow, st = this.stand, room: Rect = { x: f.band.x, y: st.standTop, width: f.band.width, height: st.rimY - st.standTop };
      const s = SCHOOL_FISH_PT / (0.34 * f.cell), half = SCHOOL_FISH_PT * 0.9 + 2;
      const lead = f.band.x - f.band.width * 0.3 + clamp(t, 0, 1) * f.band.width * 1.6;
      for (let i = 0; i < LAGOON_POOLS.school; i++) {
        const row = i % 3, x = lead - Math.floor(i / 3) * 22 - row * 9, wave = still ? 0 : Math.sin(clock * 4 + i) * 2;
        const y = room.y + 8 + row * Math.max(6, (room.height - 18) / 2) + wave;
        if (x - half < room.x || x + half > room.x + room.width || y - 6 < room.y || y + 6 > room.y + room.height) continue;
        const z = waterDepthAt(f, y + 3, WATER_Y);
        const [wx, wy] = screenToWorld(f, x, y, z);
        pushOutlined(this.school, wx, wy, z, 0, 0, still ? 0 : Math.sin(clock * 6 + i) * 0.08, s);
      }
    }
    finishOutlined(this.school);
  }

  private updateWeather(clock: number, still: boolean): void {
    reset(this.weather);
    const weather = this.lookNow.weather;
    // The weather falls into the far lagoon, behind the Islander and Pip: it never crosses a face or the reef.
    this.weatherZ = Math.max(this.horizonZ + 1, Math.min(this.stand.islanderZ, this.pipHolder.position.z) - 2);
    if (weather.form !== PARTICLE.none) {
      const p = reefCameraPose(this.layoutNow), w = p.right - p.left, h = p.top - p.bottom, z = this.weatherZ;
      const t = still ? 0 : clock;
      for (let i = 0; i < LAGOON_POOLS.weather; i++) {
        const u = hash01(i * 5 + 1), v = hash01(i * 5 + 2);
        const fall = (((v * h + t * weather.fall) % h) + h) % h;
        const sway = !weather.drift || still ? 0 : Math.sin(t * 1.3 + i) * 0.4;
        const rx = p.left + u * w + sway, ux = p.top - fall, y = (ux + z * SIN_PITCH) / COS_PITCH;
        // A drop, flake or leaf shrinks away as it reaches the lagoon's surface, never sliced by it.
        const size = clamp((y - WATER_Y) / 0.5, 0, 1);
        if (size <= 0.02) continue;
        push(this.weather, rx, y, z, 0, 0, weather.drift ? hash01(i) * 3 : 0.18, size);
      }
    }
    finish(this.weather);
  }

  /** Draw calls and triangles this frame would cost, read from the scene graph. */
  measureFrameStats(): LagoonFrameStats {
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
      materials: [this.dimLit, this.dimInk, this.dimGlow, this.landingMat, this.haloMat, this.openMat, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow],
    };
  }

  /** Free every geometry, instance buffer, material and texture, recursively. */
  dispose(): void {
    const { geometries, materials } = this.ownedResources();
    this.rig.dispose();
    this.pip.dispose();
    disposeLagoon(this.scene, geometries, materials);
    this.owned.clear();
  }
}
