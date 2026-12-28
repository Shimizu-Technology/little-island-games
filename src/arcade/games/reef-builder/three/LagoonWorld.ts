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
import { CORALS, CORAL_COLORS, POLYP_INDEX, ROCK_VALUE, TRAY_SIZE } from '../play/corals';
import { finish, finishOutlined, makeBatch, makeInkedBatch, push, pushOutlined, reset, resetOutlined, type Batch, type OutlinedBatch } from './batches';
import { disposeLagoon } from './dispose';
import type { ReefCelebration, ReefCoralPiece, ReefSceneFrame, ReefTraySlot } from './frame';
import { PARTICLE, REEF_ACTORS, resolveReefLook, type ResolvedReefLook } from './look';
import {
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
  frameGeometry,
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
  sandGeometry,
  SHADOW_OFFSET,
  schoolFishGeometry,
  bandRailGeometry,
  bubbleGeometry,
  clearLightGeometry,
  rippleGeometry,
  sandPuffGeometry,
  skyGeometry,
  sparkleGeometry,
  TOP_Z,
  topDiscGeometry,
  trayPocketGeometry,
  trappedFishGeometry,
  waterLinesGeometry,
  weatherParticleGeometry,
  wildCoralGeometry,
  wildStoneGeometry,
  type CoralPart,
  type Outlined,
} from './pieces';
import { FRAME_INK_PT, frameReachPt, frameTopY, POLE_RADIUS_PT, poleRadiusPt, railOffsetPt, railTopY, reefReachPt, RIM_GAP_PT, SLIM_POLE_RADIUS_PT } from './frameReach';
import { buildPip, type PipModel } from './pip';
import { hiddenBelowRim, poseReefIslander, RIM_ON_BODY, type ReefIslanderMood } from './stance';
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
const FACING_CAMERA = -Math.atan2(SIN_PITCH, COS_PITCH);

/** A coral part's half-extent from its centre, across (x) and along (y) the reef, its outline included. */
function coralFootprint(b: OutlinedBatch): { x: number; y: number } {
  let x = 0, y = 0;
  for (const g of [b.lit.mesh.geometry, b.ink.mesh.geometry]) {
    if (!g.boundingBox) g.computeBoundingBox();
    const box = g.boundingBox!;
    x = Math.max(x, -box.min.x, box.max.x);
    y = Math.max(y, -box.min.y, box.max.y);
  }
  return { x, y };
}
/** Biggest coral: 6 cells, 7 bridges, 2 hubs (the brain coral). */
const MAX_CELLS = 6, MAX_BRIDGES = 7, MAX_HUBS = 2;

/** Pool sizes: the whole reef, the tray's three slots, the coral in hand, and the spec's maximum load with room to spare. */
export const LAGOON_POOLS = {
  board: SPACES, sand: SPACES, stones: SPACES, fish: SPACES, shadows: SPACES, tops: SPACES + 3 * MAX_CELLS + MAX_CELLS,
  landing: MAX_CELLS, preview: SPACES,
  trayCells: 3 * MAX_CELLS, trayBridges: 3 * MAX_BRIDGES, trayHubs: 3 * MAX_HUBS,
  school: 14, wild: 10, weather: 56,
  // RB1.14's celebrations: six bubbles a tray slot, four grains a settled space, a light and a sparkle a space, every
  // trapped fish swimming at once, the tide's coral, and the Clean Reef's sunlight ripples.
  bubbles: 3 * 6, puffs: MAX_CELLS * 4 * 2, lights: SPACES, sparkles: SPACES, swimming: SPACES, tide: SPACES, ripples: 8,
} as const;
/** The bubbles rising from an empty tray slot: how many, and their size (spaces). */
const SLOT_BUBBLES = 6, BUBBLE_SIZE = 0.55;
/** How far (pt) Pip may rise above its line in a loop or a cheer: never past the room under the score line. */
const PIP_HOP_PT = 10;

// The frame's reach on screen: one pure helper, shared with the layout tests.
export { FRAME_INK_PT, frameReachPt, frameTopY, POLE_RADIUS_PT, poleRadiusPt, railOffsetPt, railTopY, reefReachPt, RIM_GAP_PT, SLIM_POLE_RADIUS_PT };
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
/** How far (pt on screen) Pip's lowest point floats above the lagoon's surface at rest. */
export const PIP_FLOAT_PT = 0.5;
/** At most this many clumps of wild reef on the lagoon. */
const WILD_CLUMPS = 14;
/** Clean Reef school fish length (pt). */
const SCHOOL_FISH_PT = 15;
/** Seconds to blend Free Play's scenery on the scene clock. */
const SCENERY_FADE = 0.8;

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
  /** Sideways: the slim bamboo rail at the band's lower edge (screen rect and depth). */
  rail: { rect: Rect; z: number } | null;
};

const layoutKey = (f: ReefStageLayout) => [f.width, f.height, f.cell, f.trayScale ?? TRAY_SCALE, f.board.x, f.board.y, f.band.x, f.band.y, f.band.width, f.band.height, f.tray.x, f.tray.y, f.tray.width, f.tray.height, f.islanderX, f.pipFrom, f.pipTo, f.orientation].join('|');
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
  private sceneryAt: ReefSceneFrame['scenery'];
  private sceneryFade: { start: number; from: Float32Array[]; to: Float32Array[] } | null = null;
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
  /** RB1.14: the slot bubbles, the sand puff, a clear's light and sparkle, fish swimming off, the tide's coral and ripples. */
  private readonly bubbleMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
  private readonly puffMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false });
  private readonly lightMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false });
  private readonly sparkleMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false });
  private readonly swimLit = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 1 });
  private readonly swimInk: MeshBasicMaterial;
  private readonly tideLit = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 1 });
  private readonly tideInk: MeshBasicMaterial;
  private readonly rippleMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false });

  /** Geometries this world built and still holds (freed on replace and on dispose). */
  private readonly owned = new Set<BufferGeometry>();

  private readonly sky: Mesh;
  private readonly lagoon: Mesh;
  private readonly islets: Mesh;
  private readonly waterLines: Mesh;
  private readonly frameLit: Mesh;
  private readonly frameInk: Mesh;
  private readonly railLit: Mesh;
  private readonly railInk: Mesh;
  private readonly sand: Batch;
  private readonly sandAlt: Batch;
  private readonly shadows: Batch;
  /** Reef coral, one pool per colour: four draw calls and their four ink hulls for a full reef. */
  private readonly board: readonly OutlinedBatch[];
  private readonly pockets: readonly Mesh<BufferGeometry, MeshBasicMaterial>[];
  private readonly pocketGeometryKeys: string[] = [];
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
  private readonly bubbles: Batch;
  private readonly puffs: Batch;
  private readonly lights: Batch;
  private readonly sparkles: Batch;
  private readonly swimming: OutlinedBatch;
  /** The tide's coral, one pool per colour, see-through as it fades. */
  private readonly tideCoral: readonly OutlinedBatch[];
  private readonly ripples: Batch;
  /** What the celebrations drew this frame, for tests. */
  private celebrationNow: ReefCelebration | null = null;
  private readonly islanderHolder = new Group();
  private readonly pipHolder = new Group();
  /** The coral ink width (spaces) the outlines are built for: capped in points, so it follows the screen. */
  private coralInk = 0;
  /** The tray scale the tray's outlines were built for (they stay as wide on screen as the reef's). */
  private trayScale = TRAY_SCALE;

  constructor(look: IslanderLook, options: LagoonWorldOptions = {}) {
    const m = this.materials;
    addLights(this.scene);
    const lights = this.scene.children as unknown as { isHemisphereLight?: boolean; isAmbientLight?: boolean; isDirectionalLight?: boolean }[];
    this.hemi = lights.find(l => l.isHemisphereLight) as unknown as HemisphereLight;
    this.ambient = lights.find(l => l.isAmbientLight) as unknown as AmbientLight;
    this.sun = lights.find(l => l.isDirectionalLight) as unknown as DirectionalLight;
    this.dimInk = new MeshBasicMaterial({ color: `#${m.ink.color.getHexString()}`, side: BackSide, transparent: true, opacity: DIM_OPACITY });
    this.swimInk = new MeshBasicMaterial({ color: `#${m.ink.color.getHexString()}`, side: BackSide, transparent: true, opacity: 1 });
    this.tideInk = new MeshBasicMaterial({ color: `#${m.ink.color.getHexString()}`, side: BackSide, transparent: true, opacity: 1 });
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
    this.railLit = new Mesh(placeholder(), m.lit);
    this.railInk = new Mesh(placeholder(), m.ink);
    const named: [Mesh, string][] = [[this.sky, 'sky'], [this.lagoon, 'lagoon'], [this.islets, 'islets'], [this.waterLines, 'water.lines'], [this.frameLit, 'frame.lit'], [this.frameInk, 'frame.ink'], [this.railLit, 'band.rail.lit'], [this.railInk, 'band.rail.ink']];
    for (const [mesh, name] of named) mesh.name = name;
    this.scene.add(this.sky, this.lagoon, this.islets, this.waterLines, this.frameLit, this.frameInk, this.railLit, this.railInk);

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
    this.pockets = Array.from({ length: TRAY_SIZE }, (_, i) => {
      const pocket = new Mesh(placeholder(), new MeshBasicMaterial({ color: '#132C30', vertexColors: true, transparent: true, depthWrite: false }));
      pocket.name = `tray.pocket.${i}`;
      pocket.rotation.x = FACING_CAMERA;
      pocket.renderOrder = -2;
      pocket.visible = false;
      this.scene.add(pocket);
      return pocket;
    });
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
    this.bubbles = makeBatch('fx.bubbles', this.scene, own(bubbleGeometry()), this.bubbleMat, LAGOON_POOLS.bubbles, 6);
    this.puffs = makeBatch('fx.puffs', this.scene, own(sandPuffGeometry()), this.puffMat, LAGOON_POOLS.puffs, 2);
    this.lights = makeBatch('fx.lights', this.scene, own(clearLightGeometry()), this.lightMat, LAGOON_POOLS.lights, 6);
    this.sparkles = makeBatch('fx.sparkles', this.scene, own(sparkleGeometry()), this.sparkleMat, LAGOON_POOLS.sparkles, 2);
    const swim = inked(trappedFishGeometry(), PROP_INK);
    this.swimming = makeInkedBatch('fx.swimming', this.scene, swim.lit, swim.ink, this.swimLit, this.swimInk, LAGOON_POOLS.swimming);
    this.tideCoral = cells.map((g, c) => makeInkedBatch(`fx.tide.${CORAL_COLORS[c]}`, this.scene, g, inks.board.cell, this.tideLit, this.tideInk, LAGOON_POOLS.tide));
    for (const b of [this.swimming, ...this.tideCoral]) { b.lit.mesh.renderOrder = 4; b.ink.mesh.renderOrder = 4; }
    this.ripples = makeBatch('fx.ripples', this.scene, own(rippleGeometry()), this.rippleMat, LAGOON_POOLS.ripples, -1);

    this.rig = buildIslander(look, { face: true, materials: m });
    this.islanderHolder.add(this.rig.root);
    this.pip = buildPip(this.outfitNow, m);
    this.pipHolder.add(this.pip.root);
    this.islanderHolder.name = 'islander';
    this.pipHolder.name = 'pip';
    this.scene.add(this.islanderHolder, this.pipHolder);
    this.prepareRig();

    this.stand = { rimY: 0, standTop: 0, islanderZ: -40, pip: { scale: 1, bottomY: 0, height: 1 }, rail: null };
    this.applyLook(this.lookNow);
    this.applyLayout(this.layoutNow);
    this.layoutBackdrop(this.layoutNow);
  }

  get layout(): ReefStageLayout { return this.layoutNow; }
  get currentLook(): ResolvedReefLook { return this.lookNow; }
  get outfit(): OutfitId { return this.outfitNow; }
  /** Where the characters stand for this framing, for tests. */
  get standing(): Readonly<Stand> { return this.stand; }
  /** The celebrations drawn on the last update (play/celebrate.ts), for tests. */
  get celebration(): ReefCelebration | null { return this.celebrationNow; }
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

  private applyLook(look: ResolvedReefLook, weatherChanged = true): void {
    this.lookNow = look;
    const s = look.sky;
    this.scene.background = null;
    this.hemi.color.set(s.hemiSky); this.hemi.groundColor.set(s.hemiGround); this.hemi.intensity = s.hemiIntensity;
    this.ambient.intensity = s.ambientIntensity;
    this.sun.color.set(s.sunColor); this.sun.intensity = look.sunIntensity;
    this.sun.position.set(s.sunPosition[0], s.sunPosition[1], s.sunPosition[2]);
    if (weatherChanged && look.weather.form !== PARTICLE.none) {
      this.swap(this.weather.mesh, weatherParticleGeometry(look.weather.form, look.weather.particle, look.weather.particleAlt));
      // Leaves are lit like the scenery; the other particles glow.
      this.weather.mesh.material = look.weather.form === PARTICLE.leaf ? this.materials.lit : this.materials.glow;
    }
  }

  private applyLayout(f: ReefStageLayout): void {
    this.layoutNow = f;
    applyReefCamera(this.camera, f);
    this.layoutCoralInk(f);
    this.layoutFrame(f);
    this.placeCharacters(f);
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
    this.sky.rotation.set(FACING_CAMERA, 0, 0);
    this.sky.scale.set(p.right - p.left + 8, p.top - p.bottom + 8, 1);
    const ux = (p.top + p.bottom) / 2;
    this.sky.position.set(cx, ux * COS_PITCH - d * SIN_PITCH, -ux * SIN_PITCH - d * COS_PITCH);
  }

  private backdropColours() {
    return [this.sky, this.lagoon, this.islets].map(mesh => mesh.geometry.getAttribute('color'));
  }

  private blendScenery(clock: number, reducedMotion: boolean): void {
    const fade = this.sceneryFade;
    if (!fade) return;
    const t = reducedMotion ? 1 : clamp((clock - fade.start) / SCENERY_FADE, 0, 1);
    const mix = t * t * (3 - 2 * t);
    this.backdropColours().forEach((colours, mesh) => {
      const from = fade.from[mesh], to = fade.to[mesh], values = colours.array;
      for (let i = 0; i < values.length; i++) values[i] = from[i] + (to[i] - from[i]) * mix;
      colours.needsUpdate = true;
    });
    if (t === 1) this.sceneryFade = null;
  }

  /**
   * The coral outlines for this screen's space size: 0.06 of a space, at most CORAL_INK_MAX_PT, so an edge
   * coral's outline never reaches the frame's rails on a large screen. The reef and the coral in hand share
   * one set of ink ovals, the tray (and its dimmed corals) another, as wide on screen.
   */
  private layoutCoralInk(f: ReefStageLayout): void {
    const ink = coralInkFor(f.cell), trayScale = f.trayScale ?? TRAY_SCALE;
    if (ink === this.coralInk && trayScale === this.trayScale) return;
    this.coralInk = ink;
    this.trayScale = trayScale;
    const parts = ['cell', 'bridge', 'hub'] as const;
    const reef = (part: CoralPart) => [...(part === 'cell' ? [...this.board, ...this.tideCoral] : []), ...this.held.map(c => c[part])];
    const tray = (part: CoralPart) => [...this.tray, ...this.trayDim].map(c => c[part]);
    for (const part of parts) {
      for (const [width, pools] of [[ink, reef(part)], [ink / trayScale, tray(part)]] as const) {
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
    // Sideways the rim is the band's own rail, its ink just inside the band's lower edge.
    const rimY = upright ? railTopY(f) : bandBottom - 2 * pole - FRAME_INK_PT - 0.5;
    // Fit the head, shoulders and hands between the score line and the rim, and inside the Islander's spot.
    const ptPerM = Math.max(1, Math.min((rimY - standTop - 2) / (this.rigTop - RIM_ON_BODY), 72 / this.rigWidth));
    const s = ptPerM / (f.cell * COS_PITCH);
    let islanderZ: number;
    if (upright) {
      // Ankle-deep: deep enough that the lagoon's surface meets their ankles, and always in front of the horizon.
      const rootY = WATER_Y - ANKLE_DEPTH * s, rimWorld = rootY + RIM_ON_BODY * s;
      const upRim = (f.board.y + f.board.height / 2 - rimY) / f.cell;
      islanderZ = Math.max(this.horizonZFor(f) + 3, (rimWorld * COS_PITCH - upRim) / SIN_PITCH);
    } else {
      // Sideways there is no frame in front, so they wade out until the lagoon's surface meets them along the
      // rail's middle: the rail hides that waterline, and the water hides everything below it.
      islanderZ = Math.max(this.horizonZFor(f) + 3, waterDepthAt(f, rimY + pole, WATER_Y));
    }
    // Their rim line is drawn exactly on the rim's top (at the horizon clamp they stand a little deeper).
    const [ix, rimAt] = screenToWorld(f, f.islanderX, rimY, islanderZ);
    this.islanderHolder.position.set(ix, rimAt - RIM_ON_BODY * s, islanderZ);
    this.islanderHolder.scale.setScalar(s);

    // Sideways, the band ends in one slim rail, in front of the Islander and Pip.
    let rail: Stand['rail'] = null;
    if (!upright) {
      const left = f.band.x + 4, right = f.band.x + f.band.width - 4;
      const rect: Rect = { x: left - FRAME_INK_PT, y: rimY - FRAME_INK_PT, width: right - left + 2 * FRAME_INK_PT, height: 2 * pole + 2 * FRAME_INK_PT };
      const z = islanderZ + 2, radius = pole / f.cell;
      const g = bandRailGeometry((right - left) / f.cell, radius);
      this.swap(this.railLit, g.geometry);
      this.swap(this.railInk, inflate(g.silhouette, FRAME_INK_PT / f.cell));
      g.silhouette.dispose();
      const [rx, ry] = screenToWorld(f, (left + right) / 2, rimY + pole, z);
      for (const mesh of [this.railLit, this.railInk]) mesh.position.set(rx, ry, z);
      rail = { rect, z };
    }
    this.railLit.visible = this.railInk.visible = !!rail;

    // Pip: a set height, its belly skimming the lagoon just above the rim.
    const height = Math.min(PIP_HEIGHT_PT, (rimY - standTop) * 0.7);
    const scaleByHeight = height / (this.pip.height * f.cell * COS_PITCH);
    const scale = Math.min(scaleByHeight, PIP_LENGTH_PT / (this.pip.length * f.cell));
    this.stand = { rimY, standTop, islanderZ, pip: { scale, bottomY: rimY - 1.5, height: this.pip.height * scale * f.cell * COS_PITCH }, rail };
  }

  private horizonZFor(f: ReefStageLayout): number { return waterDepthAt(f, this.horizonY(f), WATER_Y); }

  /**
   * Pip at `at` (0..1) along its line this frame, bobbing gently unless motion is reduced. A loop is a barrel roll with
   * a small hop and a cheer a hop with its nose up; a nuzzle tips Pip toward the Islander. The hop never rises past the
   * room under the score line, so Pip stays inside the band. Under Reduce Motion each is a still cheer pose.
   */
  private placePip(at: number, clock: number, still: boolean, mood: ReefCelebration['pip'] = null): void {
    const f = this.layoutNow, st = this.stand.pip, s = st.scale;
    const bob = still ? 0 : Math.sin(clock * 2.1) * 1.2;
    const cx = f.pipFrom + clamp(at, 0, 1) * (f.pipTo - f.pipFrom);
    const room = Math.max(0, st.bottomY - st.height - this.stand.standTop - 2);
    const arc = mood && !mood.still && mood.kind !== 'nuzzle' ? Math.sin(Math.PI * clamp(mood.t, 0, 1)) : 0;
    const hop = Math.min(room, PIP_HOP_PT * (mood?.kind === 'loop' ? 1 : 0.6)) * arc;
    const bottom = st.bottomY - Math.max(0, mood ? 0 : bob) - hop;
    // Pip floats on the lagoon: at rest its lowest point sits a hair above the surface, so the opaque water
    // never slices through its body (the bob lifts it, never sinks it).
    const z = waterDepthAt(f, st.bottomY + PIP_FLOAT_PT, WATER_Y);
    const rootX = cx - (this.pip.minX + this.pip.length / 2) * s * f.cell;
    // Pip's lowest point (a fin and its ink) sits on `bottom`, not its belly.
    const [x, y] = screenToWorld(f, rootX, bottom + this.pip.minY * s * f.cell * COS_PITCH, z);
    this.pipHolder.position.set(x, y, z);
    this.pipHolder.scale.setScalar(s);
    this.pip.body.position.set(0, 0, 0);
    if (!mood) this.pip.body.rotation.set(0, 0, still ? 0 : Math.sin(clock * 3.3) * 0.04);
    else if (mood.kind === 'nuzzle') this.pip.body.rotation.set(0, 0, mood.still ? 0.12 : 0.12 * Math.sin(Math.PI * clamp(mood.t, 0, 1)) + 0.04 * Math.sin(clock * 3));
    // Pip's nose (-x) tips up for a cheer; a loop rolls Pip once around its own length.
    else if (mood.still) this.pip.body.rotation.set(0, 0, -0.22);
    else if (mood.kind === 'loop') {
      // The roll turns about Pip's own middle, so Pip never dips below its line as it goes over.
      const t = clamp(mood.t, 0, 1), roll = Math.PI * 2 * t * t * (3 - 2 * t), cy = (this.pip.minY + this.pip.maxY) / 2;
      this.pip.body.rotation.set(roll, 0, 0);
      this.pip.body.position.set(0, cy - cy * Math.cos(roll), -cy * Math.sin(roll));
    }
    else this.pip.body.rotation.set(0, 0, -0.22 * arc);
  }

  /** Clumps of wild reef on the lagoon outside the frame, the tray and the band. */
  private layoutWildReef(f: ReefStageLayout): void {
    for (const b of this.wild) resetOutlined(b);
    // Clear of the frame's poles and legs around the reef (and of everything in the band and tray).
    const pad = railOffsetPt(f) + poleRadiusPt(f) + FRAME_INK_PT + 6, top = this.horizonY(f) + 18;
    const keepOut: Rect[] = [f.band, f.tray];
    if (this.stand.rail) keepOut.push(this.stand.rail.rect);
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
    const atmosphere = frame.atmosphere ?? defaultAtmosphere;
    const scenery = frame.scenery ?? 'w1';
    const lk = lookKey(atmosphere);
    const skyChanged = lk !== this.lookAt;
    const lookChanged = skyChanged || scenery !== this.sceneryAt;
    const from = lookChanged && !skyChanged && !frame.reducedMotion
      ? this.backdropColours().map(c => Float32Array.from(c.array)) : null;
    if (lookChanged) {
      this.lookAt = lk;
      this.sceneryAt = scenery;
      this.sceneryFade = null;
      this.applyLook(resolveReefLook(atmosphere, scenery), skyChanged);
    }
    const fk = layoutKey(layout);
    const layoutChanged = fk !== this.layoutAt;
    if (layoutChanged) {
      this.layoutAt = fk;
      this.applyLayout(layout);
    }
    if (lookChanged || layoutChanged) this.layoutBackdrop(layout);
    if (from) this.sceneryFade = { start: frame.clock, from, to: this.backdropColours().map(c => Float32Array.from(c.array)) };
    this.blendScenery(frame.clock, frame.reducedMotion);
    if (frame.outfit) this.setOutfit(frame.outfit);
    const f = this.layoutNow;

    this.drawBoard(frame);
    this.drawTray(frame.tray ?? [], frame.trayShapes, frame.celebration?.pocketFades ?? [], f);
    this.drawHeld(frame.held ?? null, f);
    this.drawGlows(frame);
    for (const b of [this.tops, this.topsDim, ...this.digits, ...this.digitsDim]) finish(b);

    const fx = frame.celebration ?? null;
    this.celebrationNow = fx;
    const mood: ReefIslanderMood | undefined = fx?.islander ?? undefined;
    poseReefIslander(this.rig, { look: frame.islander?.look, clock: frame.clock, reducedMotion: frame.reducedMotion, ...(mood ? { mood } : {}) });
    const drift = frame.reducedMotion ? 0 : 0.5 - 0.5 * Math.cos(frame.clock * 0.35);
    // As the reef settles out of hearts, Pip swims over to nuzzle the Islander, and the water stills.
    const nuzzle = fx?.pip?.kind === 'nuzzle' ? fx.pip : null;
    const at = frame.pip?.at ?? drift;
    this.placePip(nuzzle ? (nuzzle.still ? 0 : at * (1 - nuzzle.t * nuzzle.t * (3 - 2 * nuzzle.t))) : at, frame.clock, frame.reducedMotion || !!fx?.calm, fx?.pip ?? null);
    this.drawSchool(frame.school ?? null, frame.clock, frame.reducedMotion || !!fx?.clean?.still);
    this.drawCelebration(frame, fx);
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
    // A just-cleared line's coral stays on its spaces for its 120 ms glow (unless a new coral already landed there).
    for (const g of frame.celebration?.glowing ?? []) {
      if (g.space < 0 || g.space >= SPACES || (frame.board[g.space] ?? 0) > 0) continue;
      const [cx, cy, cz] = cellToWorld(spaceRow(g.space), spaceCol(g.space), CORAL_Z);
      pushOutlined(this.board[clamp(Math.round(g.color), 0, COLOURS - 1)], cx, cy, cz, 0, 0, 0, 1, ROW_STRETCH, 1);
      this.pushShadow(spaceRow(g.space), spaceCol(g.space));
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

  /** Each slot keeps its pocket at rest through a lift or return, and fades its old shape after placement. */
  private drawTray(tray: readonly (ReefTraySlot | null)[], shapes: ReefSceneFrame['trayShapes'], fades: NonNullable<ReefCelebration['pocketFades']>, f: ReefStageLayout): void {
    this.clusterReset(this.tray);
    this.clusterReset(this.trayDim);
    const z = this.trayZ(f), pocketZ = z - 0.5, slotW = f.tray.width / TRAY_SIZE;
    const base = f.trayScale ?? TRAY_SCALE, slotY = f.tray.y + f.tray.height / 2;
    const ink = this.coralInk / base;
    for (let i = 0; i < TRAY_SIZE; i++) {
      const piece = tray[i], slotX = f.tray.x + slotW * (i + 0.5);
      const resting = shapes?.[i] ?? piece?.shape;
      const fade = resting === undefined ? fades.find(p => p.slot === i) : undefined;
      const pocketShape = resting ?? fade?.shape, pocket = this.pockets[i]!;
      pocket.visible = pocketShape !== undefined;
      if (pocketShape !== undefined) {
        const key = `${pocketShape}|${ink}|${base * f.cell}`;
        if (this.pocketGeometryKeys[i] !== key) {
          this.swap(pocket, trayPocketGeometry(CORALS[pocketShape] ?? CORALS[POLYP_INDEX], ink, base * f.cell));
          this.pocketGeometryKeys[i] = key;
        }
        pocket.material.opacity = fade?.opacity ?? piece?.pocket ?? 1;
        pocket.position.set(...screenToWorld(f, slotX, slotY, pocketZ));
        pocket.scale.set(base, base, 1);
      }
      if (!piece) continue;
      const shape = CORALS[piece.shape] ?? CORALS[POLYP_INDEX];
      const s = base * clamp(piece.scale ?? 1, 0.05, 1 / base), step = s * f.cell;
      const cx = piece.at?.x ?? slotX, cy = piece.at?.y ?? slotY;
      const at = (r: number, c: number) => screenToWorld(f, cx + (c - (shape.cols - 1) / 2) * step, cy + (r - (shape.rows - 1) / 2) * step, z);
      const colour = clamp(Math.round(piece.color), 0, COLOURS - 1);
      this.pushCluster((piece.dim ? this.trayDim : this.tray)[colour], piece, at, s, !!piece.dim);
    }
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
    // The clear's glow: the gold halo behind each glowing coral, full bright.
    const glowing = frame.celebration?.glowing ?? [];
    if (glowing.length && !(preview && preview.glow > 0)) { this.haloMat.opacity = 0.8; }
    for (const g of glowing) {
      if (g.space < 0 || g.space >= SPACES || (frame.board[g.space] ?? 0) > 0) continue;
      const [hx, hy, hz] = cellToWorld(spaceRow(g.space), spaceCol(g.space), HALO_Z);
      push(this.halo, hx, hy, hz, 0, 0, 0, 1, ROW_STRETCH, 1);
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

  /**
   * RB1.14's celebrations (play/celebrate.ts): the empty slot's bubbles, the sand puff, a clear's lifted light and its
   * sparkle, fish swimming free or off with the tide, the tide's coral rolling away and the Clean Reef's sunlight
   * ripples. All of it draws only what the frame says; nothing here keeps time of its own.
   */
  private drawCelebration(frame: ReefSceneFrame, fx: ReefCelebration | null): void {
    for (const b of [this.bubbles, this.puffs, this.lights, this.sparkles, this.ripples]) reset(b);
    resetOutlined(this.swimming);
    for (const b of this.tideCoral) resetOutlined(b);
    if (fx) {
      const f = this.layoutNow, z = this.trayZ(f), slotW = f.tray.width / 3;
      // Bubbles: a ring of small bubbles rising from the empty slot, widening and shrinking away over 270 ms.
      for (const b of fx.bubbles) {
        const t = clamp(b.t, 0, 1), cx = f.tray.x + slotW * (b.slot + 0.5), cy = f.tray.y + f.tray.height / 2;
        const r = f.cell * (0.25 + 0.35 * t), size = BUBBLE_SIZE * (1 - 0.7 * t) * (0.7 + 0.3 * Math.min(1, t * 4));
        for (let i = 0; i < SLOT_BUBBLES; i++) {
          const ang = (i / SLOT_BUBBLES) * Math.PI * 2 + 0.4;
          const [x, y] = screenToWorld(f, cx + Math.cos(ang) * r, cy + Math.sin(ang) * r * 0.7 - f.cell * 0.6 * t, z + 0.5);
          push(this.bubbles, x, y, z + 0.5, 0, 0, 0, size * (0.8 + 0.4 * hash01(i + 3)));
        }
      }
      // The sand puff: four soft grains spreading from each corner of a settled space, low on the sand.
      for (const p of fx.puffs) {
        const t = clamp(p.t, 0, 1), row = spaceRow(p.space), col = spaceCol(p.space), out = 0.36 + 0.2 * t, size = 1.3 * (1 - t);
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          const [x, y, zz] = cellToWorld(row + dy * out, col + dx * out, 0.08 + 0.1 * t);
          push(this.puffs, x, y, zz, 0, 0, 0, size);
        }
      }
      // The clear's soft light, lifted off the reef and drifting out over the rim (fading in place under Reduce Motion).
      this.lightMat.opacity = 0.9 * clamp(fx.lightOpacity, 0, 1);
      for (const l of fx.lights) {
        const [x, y, zz] = cellToWorld(l.row - 0.25 * l.lift, l.col, CORAL_Z + 0.5 * l.lift);
        // Past the rim the light fades as it goes out over the wild reef: within three spaces past a side rim, within one
        // below the bottom rim (sideways, where the screen ends soon under the frame).
        const over = Math.max(0, l.col < 0 ? -l.col : l.col - (REEF_COLS - 1)), below = Math.max(0, l.row - (REEF_ROWS - 1));
        const size = l.size * Math.max(0, Math.min(1 - over / 3, 1 - below));
        if (size > 0.02) push(this.lights, x, y, zz, 0, 0, 0, size * 1.1, size * 1.1 * ROW_STRETCH, 1);
      }
      for (const sp of fx.sparkles) {
        if (sp.space < 0 || sp.space >= SPACES) continue;
        const [x, y, zz] = cellToWorld(spaceRow(sp.space), spaceCol(sp.space), LANDING_Z + 0.02);
        const size = Math.sqrt(clamp(sp.opacity, 0, 1));
        if (size > 0.02) push(this.sparkles, x, y, zz, 0, 0, 0, size, size * ROW_STRETCH, 1);
      }
      // Fish swimming free over the rim, or off with the tide, unharmed; each faces the way it swims.
      this.swimLit.opacity = this.swimInk.opacity = clamp(fx.swimOpacity, 0, 1);
      for (const s of fx.swimming) {
        const [x, y, zz] = cellToWorld(s.row, s.col, FISH_Z);
        pushOutlined(this.swimming, x, y - 0.16 * ROW_STRETCH, zz, 0, s.heading < 0 ? Math.PI : 0, 0.08, 0.9, 0.9 * ROW_STRETCH, 0.9);
      }
      // The tide's coral, rolling off its three rows (or fading where it was under Reduce Motion). Each shrinks to
      // nothing as it reaches the rim's inner edge, so no coral is drawn over the bamboo or cut off by the screen.
      if (fx.tide) {
        this.tideLit.opacity = this.tideInk.opacity = clamp(fx.tide.opacity, 0, 1);
        for (const c of fx.tide.coral) {
          const pool = this.tideCoral[clamp(Math.round(c.color), 0, COLOURS - 1)]!, foot = coralFootprint(pool);
          const [x, y, zz] = cellToWorld(c.row, c.col, CORAL_Z), turn = -(c.col - spaceCol(c.space)) * 0.6;
          // Half its width across the reef at full size, turned as it rolls; the room left before the rim.
          const half = foot.x * Math.abs(Math.cos(turn)) + foot.y * ROW_STRETCH * Math.abs(Math.sin(turn));
          const k = Math.min(clamp(c.size, 0, 1), (REEF_COLS / 2 - Math.abs(x)) / half);
          if (k > 0.02) pushOutlined(pool, x, y, zz, 0, 0, turn, k, k * ROW_STRETCH, k);
        }
      }
      // Sunlight ripples on the open lagoon beside and below the frame for the Clean Reef's 1.2 s (still under Reduce Motion).
      if (fx.clean) this.drawRipples(fx.clean.t, fx.clean.still);
    }
    for (const b of [this.bubbles, this.puffs, this.lights, this.sparkles, this.ripples]) finish(b);
    finishOutlined(this.swimming);
    for (const b of this.tideCoral) finishOutlined(b);
  }

  /** The Clean Reef's sunlight ripples: rings widening on the lagoon outside the frame, the tray and the band. */
  private drawRipples(t: number, still: boolean): void {
    const f = this.layoutNow, k = clamp(t, 0, 1);
    this.rippleMat.opacity = 0.65 * (still ? Math.min(1, Math.min(k, 1 - k) / 0.15) : Math.sin(Math.PI * k));
    const spots = this.rippleSpots(f);
    for (let i = 0; i < spots.length; i++) {
      const { sx, sy, z } = spots[i]!;
      const [x] = screenToWorld(f, sx, sy, z);
      const grow = still ? 0.75 : 0.35 + 0.65 * clamp(k * 1.2 - (i % 3) * 0.08, 0, 1);
      const r = (0.9 + 0.3 * hash01(i + 11)) * grow;
      push(this.ripples, x, WATER_Y + 0.01, z, 0, 0, 0, r, 1, r);
    }
  }

  private rippleCache: { key: string; spots: { sx: number; sy: number; z: number }[] } | null = null;
  /**
   * Where the Clean Reef's ripples go: up to six spots of open lagoon, spread apart, each ring wholly on screen and
   * clear of the frame, the band, the tray and the bar above the band (so none is cut off or crosses a part of the game).
   */
  private rippleSpots(f: ReefStageLayout): { sx: number; sy: number; z: number }[] {
    const key = layoutKey(f);
    if (this.rippleCache?.key === key) return this.rippleCache.spots;
    // A ring is at most 1.2 spaces across its middle and, seen 10 degrees down, about a fifth of that tall (pt).
    const rx = 1.25 * f.cell, ry = 0.32 * f.cell, gap = 6, pad = railOffsetPt(f) + poleRadiusPt(f) + FRAME_INK_PT + 4;
    const keepOut = [
      { x: f.board.x - pad, y: f.board.y - pad, width: f.board.width + 2 * pad, height: f.board.height + 2 * pad },
      f.band, f.tray, { x: 0, y: 0, width: f.width, height: f.band.y },
    ];
    const open: { sx: number; sy: number; z: number }[] = [];
    for (let gy = 0; gy < 12; gy++) {
      for (let gx = 0; gx < 12; gx++) {
        const sx = ((gx + 0.5) / 12) * f.width, sy = ((gy + 0.5) / 12) * f.height;
        const ring = { x: sx - rx - gap, y: sy - ry - gap, width: 2 * (rx + gap), height: 2 * (ry + gap) };
        if (ring.x < 0 || ring.y < 0 || ring.x + ring.width > f.width || ring.y + ring.height > f.height) continue;
        if (keepOut.some(o => ring.x < o.x + o.width && o.x < ring.x + ring.width && ring.y < o.y + o.height && o.y < ring.y + ring.height)) continue;
        const z = waterDepthAt(f, sy, WATER_Y);
        if (z > this.horizonZFor(f) + 2) open.push({ sx, sy, z });
      }
    }
    // Spread them: start nearest the reef's centre, then each next spot as far as it can be from those taken.
    const spots: { sx: number; sy: number; z: number }[] = [];
    const cx = f.board.x + f.board.width / 2, cy = f.board.y + f.board.height / 2;
    const dist = (a: { sx: number; sy: number }, x: number, y: number) => Math.hypot(a.sx - x, (a.sy - y) * 2);
    while (spots.length < 6 && spots.length < open.length) {
      let best = -1, score = -Infinity;
      for (let i = 0; i < open.length; i++) {
        const o = open[i]!;
        if (spots.includes(o)) continue;
        const s = spots.length ? Math.min(...spots.map(p => dist(o, p.sx, p.sy))) : -dist(o, cx, cy);
        if (spots.length && s < 2.4 * rx) continue;
        if (s > score) { score = s; best = i; }
      }
      if (best < 0) break;
      spots.push(open[best]!);
    }
    this.rippleCache = { key, spots };
    return spots;
  }

  private updateWeather(clock: number, still: boolean): void {
    reset(this.weather);
    const weather = this.lookNow.weather;
    // The weather falls into the far lagoon, behind the Islander and Pip: it never crosses a face or the reef.
    this.weatherZ = Math.max(this.horizonZ + 1, Math.min(this.stand.islanderZ, this.pipHolder.position.z) - 2);
    // Under Reduce Motion rain, snow and leaves are taken away; fireflies stay, holding still.
    if (weather.form !== PARTICLE.none && !(still && weather.form !== PARTICLE.spark)) {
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
      materials: [this.dimLit, this.dimInk, this.dimGlow, ...this.pockets.map(pocket => pocket.material), this.landingMat, this.haloMat, this.openMat, this.bubbleMat, this.puffMat, this.lightMat, this.sparkleMat, this.swimLit, this.swimInk, this.tideLit, this.tideInk, this.rippleMat, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow],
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
