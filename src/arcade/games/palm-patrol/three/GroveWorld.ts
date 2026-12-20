import {
  AmbientLight,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  type InstancedMesh,
  type Material,
  type WebGLRenderer,
} from 'three';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import { buildIslander, type IslanderRig } from '../../../kit3d/islander';
import { createMaterials, inflate, type SceneMaterials } from '../../../kit3d/paint';
import { finish, finishOutlined, makeBatch, makeInkedBatch, makeOutlinedBatch, push, pushOutlined, reset, resetOutlined, INK, type Batch, type OutlinedBatch } from './batches';
import { BURST_PIECES, burstParticle, dizzyAt, DIZZY_STARS, type BurstParticle, type BurstPiece } from './bursts';
import { disposeGrove } from './dispose';
import type { GroveSceneFrame, GroveShield } from './frame';
import { launcherBarrelGeometry, launcherCartGeometry, launcherDesignFor, LAUNCHER_HANDLE, type BarrelMount, type LauncherDesignId } from './launcher';
import { GARDEN_RAIN, GROVE_ACTORS as A, resolveGroveLook, WEATHER_COLOURS, type GroveWorldId, type ResolvedGroveLook } from './look';
import {
  armoredBeetleGeometry,
  beetleGeometry,
  breezeShieldGeometry,
  bubbleGlintGeometry,
  blossomGeometry,
  bubbleShellGeometry,
  CAMERA_TILT,
  confettiGeometry,
  crackedArmorGeometry,
  crownBeetleGeometry,
  crownGeometry,
  driftShadowGeometry,
  emeraldFrondGeometry,
  fireflyGeometry,
  goldenCoconutGeometry,
  hash01,
  huskGeometry,
  leafGeometry,
  netWrapGeometry,
  palmCrownGeometry,
  palmTrunkGeometry,
  PALM_CROWN_AT,
  PIP_GAP,
  PIP_RADIUS,
  pipBackGeometry,
  pipGeometry,
  plantedStripGeometry,
  rainGeometry,
  sandGeometry,
  seaGeometry,
  shieldGeometry,
  shieldSlotGeometry,
  snowGeometry,
  softShadowGeometry,
  sparkLeafGeometry,
  sparkStarGeometry,
  SPROUT_XS,
  sproutPalmGeometry,
  swoopGlowGeometry,
  telegraphRimGeometry,
} from './pieces';
import { ISLANDER_SCALE, poseGroveIslander } from './stance';
import {
  applyGroveCamera,
  BEETLE_HALF_H,
  COS_EL,
  CROWN_HALF_H,
  CROWN_SCALE,
  DEFENSE_Y,
  groveCameraPose,
  groveFraming,
  groveToWorld,
  ISLANDER_Y,
  PLAYFIELD_W,
  SHIELD_XS,
  SHIELD_Y,
  SIN_EL,
  twinTossXs,
  worldToGrove,
  type GroveFraming,
} from './view';
import { groveLookOf } from './worlds';
import { crownSwayOf, palmStandsIn, SceneryMixer, shareIn, WorldProps, type GroveScenery } from './worldScenery';

/** Altitudes the grove draws each actor at (u). Every one is altitude-compensated (see view.ts). */
export const GROVE_ALT = { beetle: 64, husk: 24, powerUp: 52, swoopGlow: 140, weather: 150 } as const;

/** Contact shadows sit this far above the sand (u): over the ripples (0.15) and planted strip (0.2). */
export const GROVE_SHADOW_LIFT = 0.35;

/** Pool sizes: the spec's maximum load (15 beetles, 12 husks, 3 power-ups) with room to spare. */
export const GROVE_POOLS = { beetles: 15, crowns: 2, husks: 12, powerUps: 3, shadows: 48, palms: 96, sprouts: 8, drift: 10, weather: 72, gardenRain: 60, stars: 160, leaves: 80, confetti: 48, blossoms: 16 } as const;

/** Where the grove draws the catch sparkle round the Islander, and a leaf shield's rustle (altitudes, u). */
export const FX_ALT = { catch: 40, rustle: 22 } as const;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (u: number) => { const t = clamp01(u); return t * t * (3 - 2 * t); };

/** Drifting high cloud and leaf shadows move down the beach at 3.0% of H per second (18 u/s). */
export const DRIFT_SPEED = 0.03 * 600;
const DRIFT_SPAN = 1300, DRIFT_TOP = -320, DRIFT_COUNT = 9;

/** How far a drifting shadow has moved down the beach (u): none under Reduce Motion. */
export function driftOffset(clock: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : clock * DRIFT_SPEED;
}

/**
 * Where drifting shadow `i` sits (logical units, wrapping down the beach), how big it is and how it
 * is turned. The nine sit in three columns of three, so no two ever overlap (every triangle that
 * carries any shadow lies within DRIFT_REACH × scale of its middle): sunlight is blocked once, and
 * a shadow is never darker than the sky's `driftShadow`.
 */
export const DRIFT_REACH = 1.66;
export function driftShadowAt(i: number, clock: number, reducedMotion: boolean): { x: number; y: number; scale: number; turn: number } {
  const col = i % 3, row = Math.floor(i / 3) % 3;
  const base = (row * DRIFT_SPAN) / 3 + (col * DRIFT_SPAN) / 9 + (hash01(i * 7 + 3) - 0.5) * 20;
  const y = DRIFT_TOP + ((((base + driftOffset(clock, reducedMotion)) % DRIFT_SPAN) + DRIFT_SPAN) % DRIFT_SPAN);
  return { x: -560 + (1480 * (col + 0.5)) / 3 + (hash01(i * 7 + 4) - 0.5) * 40, y, scale: 70 + hash01(i * 7 + 5) * 50, turn: (hash01(i) - 0.5) * 0.7 };
}

/** Put a new geometry on a mesh, freeing the one it replaces (a placeholder, or one already freed). */
function swap(mesh: Mesh | InstancedMesh, g: BufferGeometry): void {
  if (mesh.geometry !== g) mesh.geometry.dispose();
  mesh.geometry = g;
}

/** `stands`: in the row across the top of the beach, or halfway down a side, where a world's own scenery may need its place. */
type Palm = { x: number; y: number; ry: number; s: number; phase: number; stands?: 'top' | 'side' };

/** Tall palms: a canopy row across the top of the beach and groves down both side margins. */
function groveTrees(): Palm[] {
  const palms: Palm[] = [];
  let k = 0;
  for (let x = -960; x <= 1320; x += 76, k++) {
    palms.push({ x: x + hash01(k) * 18, y: -12 + hash01(k + 50) * 10, ry: k % 2 ? 0.18 : Math.PI - 0.18, s: 0.92 + hash01(k + 90) * 0.16, phase: hash01(k + 130) * 6.28, stands: 'top' });
  }
  for (const y of [136, 330, 520]) {
    for (let c = 0; c < 6; c++, k++) {
      const jitter = (hash01(k) - 0.5) * 30, stands = y === 330 ? 'side' : undefined;
      palms.push({ x: -96 - c * 165 + jitter, y: y + (c % 2) * 40, ry: Math.PI, s: 0.9 + hash01(k + 7) * 0.2, phase: hash01(k + 9) * 6.28, stands });
      palms.push({ x: PLAYFIELD_W + 96 + c * 165 - jitter, y: y + ((c + 1) % 2) * 40, ry: 0, s: 0.9 + hash01(k + 11) * 0.2, phase: hash01(k + 13) * 6.28, stands });
    }
  }
  return palms;
}

export type GroveWorldOptions = {
  readonly launcher?: LauncherDesignId;
  readonly atmosphere?: Atmosphere;
  /** The world the grove starts in (Coconut Cove when left out). */
  readonly world?: GroveWorldId;
  /** Every world this round may show, built before it starts (Endless's cycle); the start world when left out. */
  readonly worlds?: readonly GroveWorldId[];
};

export type GroveFrameStats = { drawCalls: number; triangles: number };

/**
 * The 3D beach grove: fixed camera, full-bleed Coconut Cove, the child's own Islander behind Coco,
 * and every Palm Patrol model, drawn from a plain frame each update. It owns no rules.
 */
export class GroveWorld {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 10);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  private framingNow: GroveFraming = groveFraming(390, 844, { top: 47, bottom: 34 });
  private look: ResolvedGroveLook;
  private launcherId: LauncherDesignId;
  /** The world the scenery shows, or the two it is easing between, and the next world's look while it eases. */
  private sceneryNow: GroveScenery = { from: 'w1', to: 'w1', t: 0 };
  private easingTo: ResolvedGroveLook | null = null;
  private readonly mixer = new SceneryMixer();
  private readonly props: WorldProps;

  // Extra materials the kit set does not have: see-through, soft-edged and glowing pieces.
  private readonly bubbleMat = new MeshBasicMaterial({ color: '#DFF8FF', transparent: true, opacity: 0.24, depthWrite: false });
  private readonly fadeMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  private readonly driftMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0.12 });
  private readonly breezeMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide });
  private readonly swoopMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  /** A hit's white flash: the beetle's own shape in plain white for two frames. */
  private readonly flashMat = new MeshBasicMaterial({ color: '#FFFFFF' });
  /** Sparkles, pips and dizzy stars: flat, unlit and always on top, so nothing hides them. */
  private readonly fxMat = new MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false });
  private readonly extraMaterials: Material[] = [this.bubbleMat, this.fadeMat, this.driftMat, this.breezeMat, this.swoopMat, this.flashMat, this.fxMat];

  private readonly hemi = new HemisphereLight('#FFFFFF', '#FFFFFF', 1);
  private readonly ambient = new AmbientLight('#FFFFFF', 0.1);
  private readonly sun = new DirectionalLight('#FFFFFF', 1);

  /** Geometries built once for this world's life. */
  private readonly fixedGeometries: BufferGeometry[] = [];
  /** Scenery geometries, rebuilt when the sky changes. */
  private sceneryGeometries: BufferGeometry[] = [];
  /** Launcher geometries, rebuilt when the design changes. */
  private launcherGeometries: BufferGeometry[] = [];
  private barrelModels!: Record<'plain' | BarrelMount, { lit: BufferGeometry; ink: BufferGeometry }>;
  private barrelPlaceholdersFreed = false;
  /** The current weather piece, rebuilt when the weather changes. */
  private weatherGeometry: BufferGeometry | null = null;

  // Scenery.
  private readonly sand = new Mesh();
  private readonly sea = new Mesh();
  private readonly strip = new Mesh();
  private trunks!: Batch;
  private crowns!: Batch;
  private sprouts!: OutlinedBatch;
  private drift!: Batch;
  private weather!: Batch;
  /** The Rain Garden's own light rain, shown while the Home sky is clear. */
  private gardenRain!: Batch;
  private readonly palms = groveTrees();

  // Actors.
  private beetles!: OutlinedBatch;
  private armored!: OutlinedBatch;
  private crownBeetles!: OutlinedBatch;
  private crownHats!: OutlinedBatch;
  private crownSeat: [number, number, number] = [0, 0, 0];
  // Hits and catches.
  private cracked!: OutlinedBatch;
  private flashes!: Record<'beetle' | 'armored' | 'crown', Batch>;
  private nets!: Batch;
  private pipBacks!: Batch;
  private pipsOn!: Batch;
  private pipsOff!: Batch;
  private pieces!: Record<BurstPiece, Batch>;
  private readonly particle: BurstParticle = { piece: 'star', dx: 0, dy: 0, size: 0, spin: 0 };
  private readonly headAt = new Vector3();
  /** How far the top of the Islander's head (hair and hat included) sits above the head joint, in stance (u). */
  private headTop = 0;
  private husks!: OutlinedBatch;
  private bubbles!: Batch;
  private glints!: Batch;
  private goldens!: Batch;
  private fronds!: Batch;
  private shields!: Record<1 | 2 | 3, OutlinedBatch>;
  private slots!: OutlinedBatch;
  private shadows!: Batch;
  private rims!: Batch;
  private readonly breeze: Mesh;
  private readonly swoops: [Mesh, Mesh];

  // The Islander and Coco.
  private islander: IslanderRig;
  /** The Islander's drawn centre relative to the rig root, in stance (logical units). */
  private islanderCentre = { x: 0, y: 0 };
  /** Where the push bar sits relative to the rig root, so the hands rest on it. */
  private handleFromRoot = { x: 0, z: 0 };
  private readonly launcher = new Group();
  private readonly cart = { lit: new Mesh(), ink: new Mesh(), glow: new Mesh() };
  private readonly barrels: { group: Group; lit: Mesh; ink: Mesh }[] = [];

  constructor(islanderLook: IslanderLook, options: GroveWorldOptions = {}) {
    const world = options.world ?? 'w1';
    this.sceneryNow = { from: world, to: world, t: 0 };
    this.look = resolveGroveLook(options.atmosphere ?? defaultAtmosphere, groveLookOf(world));
    this.launcherId = options.launcher ?? 'island';
    const m = this.materials;
    // Each world's own pieces, built now for every world the round may show.
    this.props = new WorldProps(this.scene, m);
    for (const w of options.worlds ?? [world]) this.props.ensure(w);
    this.sun.position.set(-7, 9, 3);
    this.scene.add(this.hemi, this.ambient, this.sun);

    this.sand.material = m.lit;
    this.sea.material = m.lit;
    this.strip.material = m.lit;
    this.sand.renderOrder = -3;
    this.sea.renderOrder = -3;
    this.strip.renderOrder = -2;
    this.scene.add(this.sand, this.sea, this.strip);

    const own = (g: BufferGeometry) => { this.fixedGeometries.push(g); return g; };
    // Scenery pools start empty: their geometry follows the sky and weather (see applyLook).
    this.trunks = makeBatch('palmTrunk', this.scene, new BufferGeometry(), m.lit, GROVE_POOLS.palms);
    this.crowns = makeBatch('palmCrown', this.scene, new BufferGeometry(), m.lit, GROVE_POOLS.palms);
    this.sprouts = { lit: makeBatch('sprout.lit', this.scene, new BufferGeometry(), m.lit, GROVE_POOLS.sprouts), ink: makeBatch('sprout.ink', this.scene, new BufferGeometry(), m.ink, GROVE_POOLS.sprouts) };
    this.drift = makeBatch('driftShadow', this.scene, own(driftShadowGeometry()), this.driftMat, GROVE_POOLS.drift, -1);
    this.weather = makeBatch('weather', this.scene, new BufferGeometry(), m.glow, GROVE_POOLS.weather, 4);
    this.gardenRain = makeBatch('gardenRain', this.scene, own(rainGeometry(GARDEN_RAIN)), m.glow, GROVE_POOLS.gardenRain, 4);

    // Actors.
    this.shadows = makeBatch('shadow', this.scene, own(softShadowGeometry()), this.fadeMat, GROVE_POOLS.shadows, -1);
    this.beetles = makeInkedBatch('beetle', this.scene, beetleGeometry(INK), m.lit, m.ink, GROVE_POOLS.beetles, this.fixedGeometries);
    this.armored = makeInkedBatch('armored', this.scene, armoredBeetleGeometry(INK), m.lit, m.ink, GROVE_POOLS.beetles, this.fixedGeometries);
    const crown = crownBeetleGeometry(INK);
    this.crownSeat = crown.crownSeat;
    this.crownBeetles = makeInkedBatch('crownBeetle', this.scene, crown, m.lit, m.ink, GROVE_POOLS.crowns, this.fixedGeometries);
    this.crownHats = makeOutlinedBatch('crown', this.scene, crownGeometry(), m.gold, m.ink, GROVE_POOLS.crowns, this.fixedGeometries, 0.8);
    this.husks = makeInkedBatch('husk', this.scene, huskGeometry(0.8), m.lit, m.ink, GROVE_POOLS.husks, this.fixedGeometries);
    // A hit flashes the beetle's own lit shape white; the armored one cracks to warm gold after its first hit.
    this.cracked = makeInkedBatch('crackedArmor', this.scene, crackedArmorGeometry(INK), m.lit, m.ink, GROVE_POOLS.beetles, this.fixedGeometries);
    this.flashes = {
      beetle: makeBatch('beetleFlash', this.scene, this.beetles.lit.mesh.geometry, this.flashMat, GROVE_POOLS.beetles),
      armored: makeBatch('armoredFlash', this.scene, this.armored.lit.mesh.geometry, this.flashMat, GROVE_POOLS.beetles),
      crown: makeBatch('crownFlash', this.scene, this.crownBeetles.lit.mesh.geometry, this.flashMat, GROVE_POOLS.crowns),
    };
    this.nets = makeBatch('netWrap', this.scene, own(netWrapGeometry()), m.lit, GROVE_POOLS.beetles, 1);
    this.pipBacks = makeBatch('pipBack', this.scene, own(pipBackGeometry()), this.fxMat, GROVE_POOLS.beetles, 6);
    this.pipsOn = makeBatch('pipOn', this.scene, own(pipGeometry(A.pipOn)), this.fxMat, GROVE_POOLS.beetles * 2, 7);
    this.pipsOff = makeBatch('pipOff', this.scene, own(pipGeometry(A.pipOff)), this.fxMat, GROVE_POOLS.beetles * 2, 7);
    this.pieces = {
      star: makeBatch('sparkStar', this.scene, own(sparkStarGeometry(A.sparkStar)), this.fxMat, GROVE_POOLS.stars, 8),
      white: makeBatch('sparkWhite', this.scene, own(sparkStarGeometry(A.sparkWhite)), this.fxMat, GROVE_POOLS.stars, 8),
      leaf: makeBatch('sparkLeaf', this.scene, own(sparkLeafGeometry()), this.fxMat, GROVE_POOLS.leaves, 8),
      gold: makeBatch('confettiGold', this.scene, own(confettiGeometry(A.confettiGold)), this.fxMat, GROVE_POOLS.confetti, 8),
      net: makeBatch('confettiNet', this.scene, own(confettiGeometry(A.confettiNet)), this.fxMat, GROVE_POOLS.confetti, 8),
      blossom: makeBatch('blossom', this.scene, own(blossomGeometry()), this.fxMat, GROVE_POOLS.blossoms, 8),
    };
    this.goldens = makeBatch('goldenCoconut', this.scene, own(goldenCoconutGeometry()), m.gold, GROVE_POOLS.powerUps);
    this.fronds = makeBatch('emeraldFrond', this.scene, own(emeraldFrondGeometry()), m.lit, GROVE_POOLS.powerUps);
    this.bubbles = makeBatch('bubble', this.scene, own(bubbleShellGeometry()), this.bubbleMat, GROVE_POOLS.powerUps * 2, 2);
    this.glints = makeBatch('bubbleGlint', this.scene, own(bubbleGlintGeometry()), m.glow, GROVE_POOLS.powerUps * 2, 3);
    this.shields = {
      3: makeOutlinedBatch('shield3', this.scene, shieldGeometry(3), m.lit, m.ink, 3, this.fixedGeometries),
      2: makeOutlinedBatch('shield2', this.scene, shieldGeometry(2), m.lit, m.ink, 3, this.fixedGeometries),
      1: makeOutlinedBatch('shield1', this.scene, shieldGeometry(1), m.lit, m.ink, 3, this.fixedGeometries),
    };
    this.slots = makeOutlinedBatch('shieldSlot', this.scene, shieldSlotGeometry(), m.lit, m.ink, 3, this.fixedGeometries, 0.8);
    this.rims = makeBatch('telegraphRim', this.scene, own(telegraphRimGeometry()), m.glow, GROVE_POOLS.beetles, 1);

    this.breeze = new Mesh(own(breezeShieldGeometry()), this.breezeMat);
    this.breeze.renderOrder = 3;
    this.breeze.frustumCulled = false;
    this.breeze.position.set(PLAYFIELD_W / 2, 0, (DEFENSE_Y - 6) / SIN_EL);
    const swoopGeo = own(swoopGlowGeometry());
    this.swoops = [new Mesh(swoopGeo, this.swoopMat), new Mesh(swoopGeo, this.swoopMat)];
    for (const s of this.swoops) { s.renderOrder = 3; s.frustumCulled = false; }
    this.scene.add(this.breeze, ...this.swoops);

    // Coco: cart, design glow, and two barrels (the second only during Twin Toss).
    this.cart.lit.material = m.lit;
    this.cart.ink.material = m.ink;
    this.cart.glow.material = m.glow;
    this.launcher.add(this.cart.lit, this.cart.ink, this.cart.glow);
    for (let i = 0; i < 2; i++) {
      const b = { group: new Group(), lit: new Mesh(undefined, m.lit), ink: new Mesh(undefined, m.ink) };
      b.group.add(b.lit, b.ink);
      this.launcher.add(b.group);
      this.barrels.push(b);
    }
    this.scene.add(this.launcher);

    this.islander = this.buildRig(islanderLook);
    this.applyLook();
    this.buildLauncher();
  }

  get framing(): GroveFraming { return this.framingNow; }
  get currentLook(): ResolvedGroveLook { return this.look; }
  get scenery(): GroveScenery { return this.sceneryNow; }
  get launcherDesign(): LauncherDesignId { return this.launcherId; }
  get rig(): IslanderRig { return this.islander; }

  private buildRig(look: IslanderLook): IslanderRig {
    const rig = buildIslander(look, { face: true, materials: this.materials });
    rig.root.scale.setScalar(ISLANDER_SCALE);
    // The rig's contact shadow lies at its feet (y = 0), on the sand itself: lift it 0.35 u like
    // every other actor's shadow so it never fights the sand, ripples or planted strip for depth.
    rig.shadow.position.y = GROVE_SHADOW_LIFT / ISLANDER_SCALE;
    this.scene.add(rig.root);
    // Measure the drawn centre and the hands in the stance pose, with the root at the origin.
    rig.root.position.set(0, 0, 0);
    poseGroveIslander(rig, { cheer: null, clock: 0, reducedMotion: true });
    rig.root.updateMatrixWorld(true);
    const v = new Vector3();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    rig.root.traverse(o => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || mesh === rig.shadow || mesh.material === this.materials.ink) return;
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
        const y = v.z * SIN_EL - v.y * COS_EL;
        if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    });
    this.islanderCentre = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    // The top of the head with its hair and hat, for the dizzy stars of the ending beat.
    this.headTop = new Box3().setFromObject(rig.head).max.y - rig.head.getWorldPosition(v).y;
    const hand = (fore: Group) => new Vector3(0, -0.28, 0).applyMatrix4(fore.matrixWorld);
    const l = hand(rig.foreL), r = hand(rig.foreR);
    this.handleFromRoot = { x: (l.x + r.x) / 2, z: Math.min(l.z, r.z) + 1.5 };
    return rig;
  }

  /** Swap in the child's new look (built fresh; the old rig is freed). */
  setIslanderLook(look: IslanderLook): void {
    this.scene.remove(this.islander.root);
    this.islander.dispose();
    this.islander = this.buildRig(look);
  }

  setAtmosphere(next: Atmosphere): void {
    const skyChanged = next.timeOfDay !== this.look.atmosphere.timeOfDay;
    const weatherChanged = next.weather !== this.look.atmosphere.weather;
    if (!skyChanged && !weatherChanged) return;
    this.look = resolveGroveLook(next, groveLookOf(this.sceneryNow.from));
    this.applyLook(skyChanged);
    // A new sky rebuilt the scenery in the world eased from: ease on toward the next world under the new sky.
    if (this.sceneryNow.from !== this.sceneryNow.to) this.easeScenery();
  }

  /**
   * Show a world's scenery, or `t` of the way from one world's to the next (Endless). The ease mixes the
   * painted scenery's colours and the lights in place and grows the next world's pieces out of the sand, so no
   * frame jumps; when it ends, the next world simply stays, with nothing rebuilt.
   */
  setScenery(next: GroveScenery): void {
    const now = this.sceneryNow;
    if (next.from === now.from && next.to === now.to && next.t === now.t) return;
    if (next.from !== now.from) {
      const atmosphere = this.look.atmosphere;
      if (next.from === now.to && this.mixer.holds(this.mixKey(now.to))) {
        // The ease reached its end: the scenery already shows this world, so keep its colours as they are.
        this.mixer.settle(this.sceneryTargets());
        this.look = resolveGroveLook(atmosphere, groveLookOf(next.from));
      } else {
        this.look = resolveGroveLook(atmosphere, groveLookOf(next.from));
        this.applyLook(true);
      }
    }
    this.sceneryNow = { from: next.from, to: next.to, t: Math.max(0, Math.min(1, next.t)) };
    this.easeScenery();
  }

  /** The key the mixer holds the next world's colours under: the world and the sky they were built for. */
  private mixKey(world: GroveWorldId): string {
    return `${world}/${this.look.atmosphere.timeOfDay}`;
  }

  /** Every painted piece of scenery whose colours ease between worlds. */
  private sceneryTargets(): BufferGeometry[] {
    return [this.sand.geometry, this.sea.geometry, this.strip.geometry, this.trunks.mesh.geometry, this.crowns.mesh.geometry, this.sprouts.lit.mesh.geometry];
  }

  /** The next world's colours for every eased piece, from the same builders under the same sky. */
  private sceneryColoursOf(world: GroveWorldId): Float32Array[] {
    const S = resolveGroveLook(this.look.atmosphere, groveLookOf(world)).sky;
    return [sandGeometry(S), seaGeometry(S), plantedStripGeometry(S), palmTrunkGeometry(S), palmCrownGeometry(S), sproutPalmGeometry(S)].map(g => {
      const c = Float32Array.from(g.getAttribute('color').array as Float32Array);
      g.dispose();
      return c;
    });
  }

  private easeScenery(): void {
    const { from, to, t } = this.sceneryNow;
    if (from === to || t <= 0) {
      this.mixer.restore(this.sceneryTargets());
      this.easingTo = null;
    } else {
      const key = this.mixKey(to);
      this.mixer.mix(this.sceneryTargets(), key, () => this.sceneryColoursOf(to), t);
      if (this.easingTo?.id !== to || this.easingTo.atmosphere !== this.look.atmosphere) this.easingTo = resolveGroveLook(this.look.atmosphere, groveLookOf(to));
    }
    this.applyLights();
  }

  /** Lights, the clear colour and the drifting shadows' strength: the world's, or eased toward the next one's. */
  private applyLights(): void {
    const L = this.look, S = L.sky, N = this.easingTo, t = N ? this.sceneryNow.t : 0;
    const mixColour = (c: Color, a: string, b: string | undefined) => { c.set(a); if (N && b) c.lerp(EASE_COLOUR.set(b), t); };
    const mix = (a: number, b: number | undefined) => (N && b !== undefined ? a + (b - a) * t : a);
    const background = this.scene.background instanceof Color ? this.scene.background : (this.scene.background = new Color());
    mixColour(background, S.background, N?.sky.background);
    mixColour(this.hemi.color, S.hemiSky, N?.sky.hemiSky);
    mixColour(this.hemi.groundColor, S.hemiGround, N?.sky.hemiGround);
    this.hemi.intensity = mix(L.light.hemiIntensity, N?.light.hemiIntensity);
    this.ambient.intensity = mix(S.ambientIntensity, N?.sky.ambientIntensity);
    mixColour(this.sun.color, S.sunColor, N?.sky.sunColor);
    this.sun.intensity = mix(L.light.sunIntensity, N?.light.sunIntensity);
    this.sun.position.set(mix(S.sunPosition[0], N?.sky.sunPosition[0]), mix(S.sunPosition[1], N?.sky.sunPosition[1]), mix(S.sunPosition[2], N?.sky.sunPosition[2]));
    // The drift geometry's peak alpha is 1, so the opacity is the shadow's strength.
    this.driftMat.opacity = mix(S.driftShadow, N?.sky.driftShadow);
  }

  setLauncher(id: LauncherDesignId): void {
    if (id === this.launcherId) return;
    this.launcherId = id;
    this.buildLauncher();
  }

  /** Lights, background and scenery colours for the current sky and weather. */
  private applyLook(rebuildScenery = true): void {
    const L = this.look, S = L.sky;
    this.applyLights();
    if (rebuildScenery) {
      // The pieces are rebuilt in this world's colours: any ease starts again from them.
      this.mixer.forget();
      for (const g of this.sceneryGeometries) g.dispose();
      const own = (g: BufferGeometry) => { this.sceneryGeometries.push(g); return g; };
      this.sceneryGeometries = [];
      swap(this.sand, own(sandGeometry(S)));
      swap(this.sea, own(seaGeometry(S)));
      swap(this.strip, own(plantedStripGeometry(S)));
      swap(this.trunks.mesh, own(palmTrunkGeometry(S)));
      swap(this.crowns.mesh, own(palmCrownGeometry(S)));
      const sprout = own(sproutPalmGeometry(S));
      swap(this.sprouts.lit.mesh, sprout);
      swap(this.sprouts.ink.mesh, own(inflate(sprout, 0.8)));
    }
    const w = L.atmosphere.weather;
    if (w !== 'clear') {
      const colour = WEATHER_COLOURS[w][0];
      const g = w === 'rain' ? rainGeometry(colour) : w === 'snow' ? snowGeometry(colour) : w === 'leaves' ? leafGeometry(colour) : fireflyGeometry(colour);
      swap(this.weather.mesh, g);
      this.weatherGeometry = g;
    }
  }

  private buildLauncher(): void {
    for (const g of this.launcherGeometries) g.dispose();
    this.launcherGeometries = [];
    const d = launcherDesignFor(this.launcherId);
    const { body, glow } = launcherCartGeometry(d);
    const bodyInk = inflate(body, INK);
    this.launcherGeometries.push(body, bodyInk);
    // A plain barrel on the deck, and the two Twin Toss barrels on their crossbar arms.
    const inked = (g: BufferGeometry) => { const ink = inflate(g, INK); this.launcherGeometries.push(g, ink); return { lit: g, ink }; };
    this.barrelModels = { plain: inked(launcherBarrelGeometry(d)), left: inked(launcherBarrelGeometry(d, 'left')), right: inked(launcherBarrelGeometry(d, 'right')) };
    swap(this.cart.lit, body);
    swap(this.cart.ink, bodyInk);
    if (glow) this.launcherGeometries.push(glow);
    this.cart.glow.visible = !!glow;
    if (glow) swap(this.cart.glow, glow);
    // The barrels' first geometries are placeholders; the models are shared, so set them directly.
    for (const b of this.barrels) {
      if (!this.barrelPlaceholdersFreed) { b.lit.geometry.dispose(); b.ink.geometry.dispose(); }
      b.lit.geometry = this.barrelModels.plain.lit;
      b.ink.geometry = this.barrelModels.plain.ink;
    }
    this.barrelPlaceholdersFreed = true;
  }

  /** Draw one frame of the grove from the rules' plain data. */
  update(frame: GroveSceneFrame): void {
    if (frame.atmosphere) this.setAtmosphere(frame.atmosphere);
    if (frame.launcher) this.setLauncher(frame.launcher);
    const f = (this.framingNow = groveFraming(frame.width, frame.height, frame.insets));
    applyGroveCamera(this.camera, groveCameraPose(f));
    const rm = frame.reducedMotion, clock = frame.clock;
    const at: [number, number, number] = [0, 0, 0];

    // Scenery: the world (or the ease between two), palms in view, each world's own pieces, drifting shadows, weather.
    if (frame.scenery) this.setScenery(frame.scenery);
    this.placeScenery(f, clock, rm);

    // Shadows go first: every actor drops one straight down onto the sand.
    reset(this.shadows);
    const shadow = (x: number, y: number, alt: number, rx: number, rz = rx) => {
      groveToWorld(x, y, alt, at);
      push(this.shadows, at[0], GROVE_SHADOW_LIFT, at[2], 0, 0, 0, rx, 1, rz);
    };

    // Beetles: flashing white for two frames after a hit, cracked gold once armor is hit, wrapped in a net and
    // dizzy while a netted one floats away (the Crown keeps its spinning crown), with armor pips over them.
    for (const b of [this.beetles, this.armored, this.cracked, this.crownBeetles, this.crownHats]) resetOutlined(b);
    for (const b of [this.rims, this.nets, this.pipBacks, this.pipsOn, this.pipsOff, this.flashes.beetle, this.flashes.armored, this.flashes.crown]) reset(b);
    for (const b of Object.values(this.pieces)) reset(b);
    const tilt = -CAMERA_TILT, dizzy = { x: 0, y: 0 };
    for (const b of frame.beetles) {
      const crown = b.kind === 'crown', size = crown ? CROWN_SCALE : 1;
      const tele = b.telegraph !== undefined ? clamp01(b.telegraph) : -1;
      const netted = b.netted !== undefined ? clamp01(b.netted) : -1;
      // Puff up slightly while warning (at most 10%: drawn edges stay within 3 u of the collision box).
      const puff = tele >= 0 ? 1 + 0.1 * Math.sin(Math.PI * Math.min(1, tele * 1.6)) : 1;
      // A netted beetle rocks gently side to side, dizzy; still under Reduce Motion.
      const rock = netted >= 0 && !rm ? 0.22 * Math.sin(netted * Math.PI * 4) : 0;
      groveToWorld(b.x, b.y, GROVE_ALT.beetle, at);
      const model = crown ? this.crownBeetles : b.kind === 'armored' ? (b.cracked ? this.cracked : this.armored) : this.beetles;
      const lit = b.flash ? this.flashes[crown ? 'crown' : b.kind === 'armored' ? 'armored' : 'beetle'] : model.lit;
      push(lit, at[0], at[1], at[2], 0, 0, rock, puff);
      push(model.ink, at[0], at[1], at[2], 0, 0, rock, puff);
      if (crown) {
        const s = this.crownSeat, c = Math.cos(rock), n = Math.sin(rock);
        const spin = rm ? 0 : clock * (netted >= 0 ? 9 : 2.4);
        pushOutlined(this.crownHats, at[0] + (s[0] * c - s[1] * n) * puff, at[1] + (s[0] * n + s[1] * c) * puff, at[2] + s[2] * puff, 0, spin, rock, 1);
      }
      if (netted >= 0) {
        // The net closes gently round the beetle over the first part of the float.
        push(this.nets, at[0], at[1], at[2], 0, 0, rock, size * (0.75 + 0.33 * smooth(netted / 0.3)));
        const top = b.y - (crown ? CROWN_HALF_H : BEETLE_HALF_H) - 6;
        for (let i = 0; i < DIZZY_STARS; i++) {
          dizzyAt(i, clock, rm, 11 * size, dizzy);
          groveToWorld(b.x + dizzy.x, top + dizzy.y, GROVE_ALT.beetle, at);
          push(this.pieces.star, at[0], at[1], at[2], tilt, 0, i, 3.4);
        }
        groveToWorld(b.x, b.y, GROVE_ALT.beetle, at);
      }
      if (tele >= 0) push(this.rims, at[0], at[1], at[2], 0, 0, 0, size * (rm ? 1 : 1 + 0.06 * Math.sin(clock * 18)));
      // Number Grove's golden glow is the same warm rim, a little wider, breathing slowly (steady under Reduce Motion).
      else if (b.glow && netted < 0) push(this.rims, at[0], at[1], at[2], 0, 0, 0, size * (rm ? 1.15 : 1.15 + 0.05 * Math.sin(clock * 3)));
      if (b.pips && b.pips.of > 0 && netted < 0) {
        // A clean pip bar just above the beetle: gold for each hit it still needs, grey for each it has taken.
        const y = b.y - (crown ? CROWN_HALF_H : BEETLE_HALF_H) - 8, of = b.pips.of;
        groveToWorld(b.x, y, GROVE_ALT.beetle, at);
        push(this.pipBacks, at[0], at[1], at[2], tilt, 0, 0, of / 2, 1, 1);
        for (let i = 0; i < of; i++) {
          groveToWorld(b.x + (i - (of - 1) / 2) * PIP_GAP * 2, y, GROVE_ALT.beetle, at);
          push(i < b.pips.on ? this.pipsOn : this.pipsOff, at[0], at[1], at[2], tilt, 0, 0, PIP_RADIUS);
        }
      }
      shadow(b.x, b.y, GROVE_ALT.beetle, 15 * size, 13 * size);
    }
    for (const b of [this.beetles, this.armored, this.cracked, this.crownBeetles, this.crownHats]) finishOutlined(b);
    for (const b of [this.rims, this.nets, this.pipBacks, this.pipsOn, this.pipsOff, this.flashes.beetle, this.flashes.armored, this.flashes.crown]) finish(b);

    // Sparkle bursts: none under Reduce Motion, which keeps only the flash.
    if (!rm) {
      const p = this.particle;
      for (const burst of frame.bursts ?? []) {
        const alt = burst.kind === 'catch-twin' || burst.kind === 'catch-repair' ? FX_ALT.catch : burst.kind === 'rustle' ? FX_ALT.rustle : GROVE_ALT.beetle;
        for (let i = 0; i < BURST_PIECES[burst.kind]; i++) {
          if (!burstParticle(burst.kind, burst.t, i, burst.seed, p) || p.size <= 0) continue;
          groveToWorld(burst.x + p.dx, burst.y + p.dy, alt, at);
          push(this.pieces[p.piece], at[0], at[1], at[2], tilt, 0, p.spin, p.size);
        }
      }
    }

    // Husks.
    resetOutlined(this.husks);
    for (const h of frame.husks) {
      groveToWorld(h.x, h.y, GROVE_ALT.husk, at);
      pushOutlined(this.husks, at[0], at[1], at[2], rm ? 0 : clock * 6, 0, 0);
      shadow(h.x, h.y, GROVE_ALT.husk, 5);
    }
    finishOutlined(this.husks);

    // Power-up bubbles.
    for (const b of [this.bubbles, this.glints, this.goldens, this.fronds]) reset(b);
    for (const p of frame.powerUps) {
      groveToWorld(p.x, p.y, GROVE_ALT.powerUp, at);
      const turn = rm ? 0 : clock * 1.4;
      push(this.bubbles, at[0], at[1], at[2]);
      push(this.glints, at[0], at[1], at[2]);
      if (p.kind === 'twin-toss') push(this.goldens, at[0], at[1], at[2], 0, turn, 0);
      else push(this.fronds, at[0], at[1], at[2], 0, turn, 0);
      shadow(p.x, p.y, GROVE_ALT.powerUp, 12);
    }
    for (const b of [this.bubbles, this.glints, this.goldens, this.fronds]) finish(b);

    // Leaf shields and empty slots.
    for (const b of [this.shields[1], this.shields[2], this.shields[3], this.slots]) resetOutlined(b);
    for (let i = 0; i < SHIELD_XS.length; i++) {
      const s: GroveShield = frame.shields[i] ?? { wear: 3 };
      groveToWorld(SHIELD_XS[i], SHIELD_Y, 0, at);
      // A bounce rustles the fronds: the shield rocks a little on its stakes and settles (still under Reduce Motion).
      const r = s.rustle !== undefined && !rm ? clamp01(s.rustle) : 1;
      const rock = 0.09 * Math.sin(r * Math.PI * 6) * (1 - r);
      pushOutlined(s.gap || s.wear === 0 ? this.slots : this.shields[s.wear], at[0], 0, at[2], 0, 0, rock);
    }
    for (const b of [this.shields[1], this.shields[2], this.shields[3], this.slots]) finishOutlined(b);

    // The Islander, centred on (x, 515), and Coco in front of them.
    const x = frame.islander.x;
    const sit = frame.islander.sit ?? null;
    poseGroveIslander(this.islander, { cheer: frame.islander.cheer ?? null, dip: frame.islander.dip ?? null, sit, clock, reducedMotion: rm });
    const rootX = x - this.islanderCentre.x, rootZ = (ISLANDER_Y - this.islanderCentre.y) / SIN_EL;
    this.islander.root.position.set(rootX, 0, rootZ);
    if (sit !== null) {
      // Cartoon dizzy stars circling just above the head, hair and hat included.
      this.islander.root.updateMatrixWorld(true);
      const head = this.islander.head.getWorldPosition(this.headAt);
      for (let i = 0; i < DIZZY_STARS; i++) {
        dizzyAt(i, clock, rm, 14, dizzy);
        push(this.pieces.star, head.x + dizzy.x, head.y + this.headTop + 7, head.z + dizzy.y / SIN_EL, tilt, 0, i, 4.2);
      }
    }
    for (const b of Object.values(this.pieces)) finish(b);
    this.launcher.position.set(x, 0, rootZ + this.handleFromRoot.z - LAUNCHER_HANDLE[2]);
    // Twin Toss: two barrels right under the pair of launch points, each on its own crossbar arm.
    const pair = frame.twinToss ? twinTossXs(x) : [x];
    const models = this.barrelModels;
    for (let i = 0; i < this.barrels.length; i++) {
      const b = this.barrels[i];
      b.group.visible = i < pair.length;
      if (!b.group.visible) continue;
      const model = pair.length === 1 ? models.plain : i === 0 ? models.left : models.right;
      b.lit.geometry = model.lit;
      b.ink.geometry = model.ink;
      b.group.position.set(pair[i] - x, 0, 0);
    }
    shadow(x, worldToGrove(0, 0, this.launcher.position.z).y, 0, 22, 17);
    finish(this.shadows);

    // Glows.
    this.breeze.visible = !!frame.breezeShield;
    this.breezeMat.opacity = rm ? 0.85 : 0.75 + 0.25 * Math.sin(clock * 5);
    const side = frame.swoopGlow ?? null;
    this.swoops[0].visible = side === 'left' || side === 'both';
    this.swoops[1].visible = side === 'right' || side === 'both';
    groveToWorld(-6, 70, GROVE_ALT.swoopGlow, at);
    this.swoops[0].position.set(at[0], at[1], at[2]);
    groveToWorld(PLAYFIELD_W + 6, 70, GROVE_ALT.swoopGlow, at);
    this.swoops[1].position.set(at[0], at[1], at[2]);
    this.swoopMat.opacity = rm ? 0.85 : 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(clock * Math.PI * 4));
  }

  private placeScenery(f: GroveFraming, clock: number, rm: boolean): void {
    const at: [number, number, number] = [0, 0, 0];
    // Pieces are culled by their drawn reach; a few units of slack cover the frond sway.
    const pad = 8;
    const inView = (x0: number, x1: number, y0: number, y1: number) => x1 >= f.viewLeft - pad && x0 <= f.viewRight + pad && y1 >= f.viewTop - pad && y0 <= f.viewBottom + pad;
    reset(this.trunks);
    reset(this.crowns);
    // Some worlds' crowns toss further in the breeze (Breezy Palms most of all).
    const toss = crownSwayOf(this.sceneryNow);
    for (const p of this.palms) {
      // A palm standing where a world's own trees or stones go sinks away as they grow, and comes back as they leave.
      const s = p.s * (p.stands ? palmStandsIn(this.sceneryNow, p.x + Math.cos(p.ry) * PALM_CROWN_AT[0] * p.s, p.stands) : 1);
      if (s <= 1e-4) continue;
      const cx = p.x + Math.cos(p.ry) * PALM_CROWN_AT[0] * s, cz = p.y / SIN_EL - Math.sin(p.ry) * PALM_CROWN_AT[0] * s;
      const cy = worldToGrove(cx, PALM_CROWN_AT[1] * s, cz).y;
      if (!inView(Math.min(p.x, cx) - 95 * s, Math.max(p.x, cx) + 95 * s, Math.min(p.y, cy) - 95 * s, Math.max(p.y, cy) + 95 * s)) continue;
      push(this.trunks, p.x, 0, p.y / SIN_EL, 0, p.ry, 0, s);
      const sway = rm ? 0 : Math.sin(clock * 0.9 + p.phase) * 0.05 * toss;
      push(this.crowns, cx, PALM_CROWN_AT[1] * s, cz, rm ? 0 : Math.cos(clock * 0.7 + p.phase) * 0.035 * toss, p.ry, sway, s);
    }
    finish(this.trunks);
    finish(this.crowns);

    // Young palms of the defense line, just beyond the rail on both sides.
    resetOutlined(this.sprouts);
    for (const x of SPROUT_XS) if (inView(x - 20, x + 20, DEFENSE_Y - 30, DEFENSE_Y + 10)) pushOutlined(this.sprouts, x, 0, DEFENSE_Y / SIN_EL, 0, hash01(x) * 6, 0);
    finishOutlined(this.sprouts);

    // Each world's own pieces: its canoes, lanterns, trees, leaves, stones and paths on the sea.
    this.props.place(this.sceneryNow, inView, clock, rm);

    // High cloud and leaf shadows drifting down the beach.
    reset(this.drift);
    for (let i = 0; i < DRIFT_COUNT; i++) {
      const d = driftShadowAt(i, clock, rm);
      const reach = DRIFT_REACH * d.scale;
      if (!inView(d.x - reach, d.x + reach, d.y - reach, d.y + reach)) continue;
      push(this.drift, d.x, 0.45, d.y / SIN_EL, 0, d.turn, 0, d.scale, 1, d.scale * 0.8);
    }
    finish(this.drift);

    // Weather, drifting high above the beetles across the whole screen: the Home's, or, under a clear Home sky,
    // the Rain Garden's own light, warm rain, which comes and goes with that world's share of the scenery.
    const w = this.look.atmosphere.weather, garden = w === 'clear' ? shareIn(this.sceneryNow, 'w5') : 0;
    this.placeWeather(this.weather, w, w === 'clear' ? 0 : GROVE_POOLS.weather, f, clock, rm);
    this.placeWeather(this.gardenRain, 'rain', Math.round(garden * GROVE_POOLS.gardenRain), f, clock, rm);
  }

  /** The first `n` pieces of one weather, falling or floating over the whole screen; still under Reduce Motion. */
  private placeWeather(batch: Batch, w: Atmosphere['weather'], n: number, f: GroveFraming, clock: number, rm: boolean): void {
    const at: [number, number, number] = [0, 0, 0];
    reset(batch);
    if (n > 0) {
      const t = rm ? 0 : clock, spanX = f.viewRight - f.viewLeft + 40, spanY = f.viewBottom - f.viewTop + 40;
      const fall = w === 'rain' ? 240 : w === 'snow' ? 36 : w === 'leaves' ? 28 : 0;
      for (let i = 0; i < n; i++) {
        let x = f.viewLeft - 20 + hash01(i * 13 + 1) * spanX;
        let y = f.viewTop - 20 + ((hash01(i * 13 + 2) * spanY + t * fall * (0.8 + hash01(i) * 0.4)) % spanY);
        if (w === 'snow' || w === 'leaves') x += Math.sin(t * 0.8 + i) * 10;
        if (w === 'fireflies') { x += Math.sin(t * 0.6 + i * 1.7) * 14; y += Math.cos(t * 0.5 + i * 2.3) * 10; }
        const s = w === 'fireflies' ? (rm ? 1 : 0.7 + 0.3 * Math.sin(t * 3 + i)) : 1;
        groveToWorld(x, y, GROVE_ALT.weather, at);
        push(batch, at[0], at[1], at[2], 0, w === 'leaves' ? t * 1.5 + i : 0, w === 'leaves' ? Math.sin(t + i) * 0.6 : 0, s);
      }
    }
    finish(batch);
  }

  /** Draw calls and triangles this frame would cost, read from the scene graph. */
  measureFrameStats(): GroveFrameStats {
    let drawCalls = 0, triangles = 0;
    this.scene.traverseVisible(o => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const inst = o as InstancedMesh;
      const n = inst.isInstancedMesh ? inst.count : 1;
      if (n <= 0) return;
      drawCalls += 1;
      const idx = m.geometry.getIndex(), pos = m.geometry.getAttribute('position');
      triangles += Math.floor((idx ? idx.count : pos ? pos.count : 0) / 3) * n;
    });
    return { drawCalls, triangles };
  }

  render(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  /** Geometries and materials this world owns outside the scene graph (for disposal checks). */
  ownedResources(): { geometries: BufferGeometry[]; materials: Material[] } {
    return {
      geometries: [...this.fixedGeometries, ...this.sceneryGeometries, ...this.launcherGeometries, ...this.props.geometries, ...(this.weatherGeometry ? [this.weatherGeometry] : [])],
      materials: [...this.extraMaterials, this.materials.lit, this.materials.gold, this.materials.ink, this.materials.glow, this.materials.litFlat, this.materials.glowFlat, this.materials.shadow],
    };
  }

  /** Free every geometry, instance buffer, material and texture, recursively. */
  dispose(): void {
    this.islander.dispose();
    const { geometries, materials } = this.ownedResources();
    disposeGrove(this.scene, geometries, materials);
    this.materials.dispose();
    this.fixedGeometries.length = 0;
    this.sceneryGeometries = [];
    this.launcherGeometries = [];
    this.props.geometries.length = 0;
    this.weatherGeometry = null;
  }
}

/** Scratch colour for the ease between two worlds' lights. */
const EASE_COLOUR = new Color();
