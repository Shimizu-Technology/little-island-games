import {
  AmbientLight,
  BackSide,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  Plane,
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
import { beachFraming, type BeachFraming, type BeachMode } from '../play/framing';
import type { BeachWorldId } from '../play/scenery';
import { fadeEachInstance, finish, makeBatch, push, reset, type Batch } from './batches';
import { ballCues, bounceAltitude, type BallCues } from './cues';
import { disposeBeach } from './dispose';
import type { BeachBallFrame, BeachEffectKind, BeachSceneFrame, BeachSeatFrame } from './frame';
import { BEACH_ACTORS, BEACH_WEATHER_COLOURS, resolveBeachLook, type ResolvedBeachLook } from './look';
import { paddleDesignFor, paddleGeometry, PADDLE_WIDTHS, type PaddleDesignId } from './paddle';
import {
  ballShadowGeometry,
  beachBallGeometry,
  confettiStarGeometry,
  dropRingGeometry,
  fireflyGeometry,
  floatRingGeometry,
  hash01,
  lagoonGeometry,
  leafGeometry,
  palmCrownGeometry,
  palmTrunkGeometry,
  PALM_CROWN_AT,
  PALM_LEAN,
  PALM_REACH,
  railsGeometry,
  rainGeometry,
  rippleGeometry,
  ringRippleGeometry,
  sandGeometry,
  seaTurtleGeometry,
  sideDressingGeometry,
  snowGeometry,
  sparkGeometry,
  surfSplashGeometry,
  trailGeometry,
  TRAIL_POINTS,
  wallFlareGeometry,
  windStreakGeometry,
  writeTrail,
} from './pieces';
import { ISLANDER_SCALE, poseBeachIslander } from './stance';
import { beachLookOf } from './worldLooks';
import {
  applyBeachCamera,
  BALL_R,
  beachCameraPose,
  COURT_H,
  COURT_W,
  PADDLE_BACK_Y,
  PADDLE_W_HELPER,
  PADDLE_W_NORMAL,
  PADDLE_Y,
  RING_HOME_X,
  RING_Y,
} from './view';

/** Ink line thickness for actors (court units). */
export const INK = 0.8;
/** Contact shadows sit this far above the sand (u), over the ripples (0.15 and 0.2 u). */
export const SHADOW_LIFT = 0.35;
/** Each Islander's hands rest this far behind the paddle's back edge (u). */
export const HAND_GAP = 1;
/** The heel and toe points on each shin's sole, in rig units, that must stay on the sand. */
const SOLE_TOES = [0.09, -0.18] as const;
/** The most balls the beach draws at once. */
export const BALL_SLOTS = 2;
/** Weather drifts this high above the sand (u), above every Islander. */
export const WEATHER_ALT = 110;

/** The pool sizes hold the spec's maximum load with room to spare. */
export const BEACH_POOLS = {
  palms: 40,
  ripples: 12,
  weather: 48,
  dropRing: 4,
  wallFlare: 4,
  surfSplash: 4,
  confetti: 60,
  windStreak: 16,
  spark: 40,
  ringRipple: 4,
} as const;
/** A resting Bibi's paddle is drawn at this opacity. */
export const DIM_OPACITY = 0.4;
/** Bibi's steady tired outline sits this far outside her paddle (u), at this opacity. */
export const TIRED_OUTLINE = 2.5;
export const TIRED_OUTLINE_OPACITY = 0.6;
/** A still block dips the paddle back by up to this share of its 20 u thickness, for this long (s). */
export const CUSHION_DIP = 0.08;
/** A flick tilts the paddle toward the shot by up to this much (radians), which moves its ends less than 1 u. */
export const FLICK_TILT = 0.016;
export const REBOUND_TIME = 0.2;
/** A full gust leans every palm crown by this much (radians) the way the wind blows. */
export const GUST_LEAN = 0.14;

/**
 * The drawn ball and its trail stop at both goal lines (z = 0 and z = 600 in scene space), so a ball
 * leaving through a goal never draws past the court's end, under the HUD or anywhere else. A plane keeps
 * what lies on its positive side: the first keeps z >= 0 and the second keeps z <= 600. The ball's
 * shadow on the sand is not clipped.
 */
export function goalClipPlanes(): [Plane, Plane] {
  return [new Plane(new Vector3(0, 0, 1), 0), new Plane(new Vector3(0, 0, -1), COURT_H)];
}

/** Nothing scenic is drawn inside this box around the court, so fronds never cover the ball or rails. */
export const COURT_CLEAR = { minX: -12, maxX: COURT_W + 12, minY: -40, maxY: COURT_H + 40 } as const;

export type Palm = { readonly x: number; readonly y: number; readonly ry: number; readonly s: number; readonly phase: number; readonly crown: { readonly x: number; readonly y: number } };

/**
 * Where the palms stand: one past each corner of the court, leaning away from it, and two groves down
 * each side margin. Every crown's fronds stay outside `COURT_CLEAR`.
 */
export function beachPalms(): Palm[] {
  const palms: Palm[] = [];
  const at = (cx: number, cy: number, s: number, k: number) => {
    const dx = cx - COURT_W / 2, dy = cy - COURT_H / 2, len = Math.hypot(dx, dy) || 1;
    // The trunk's lean points along +x before its turn; rotation.y = ry sends +x to (cos ry, -sin ry).
    const ry = Math.atan2(-dy / len, dx / len);
    const lean = PALM_LEAN * s;
    palms.push({ x: cx - Math.cos(ry) * lean, y: cy + Math.sin(ry) * lean, ry, s, phase: hash01(k + 130) * 6.28, crown: { x: cx, y: cy } });
  };
  let k = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) at(sx < 0 ? COURT_CLEAR.minX - 72 : COURT_CLEAR.maxX + 72, sy < 0 ? COURT_CLEAR.minY - 72 : COURT_CLEAR.maxY + 72, 0.95, k++);
  for (const sx of [-1, 1]) {
    for (let col = 0; col < 2; col++) {
      for (let row = 0; row < 4; row++, k++) {
        const s = 0.9 + hash01(k + 7) * 0.2;
        const off = 112 + col * 150 + (hash01(k) - 0.5) * 20;
        const x = sx < 0 ? COURT_CLEAR.minX - off : COURT_CLEAR.maxX + off;
        at(x, 40 + row * 175 + ((col % 2) * 80) + (hash01(k + 3) - 0.5) * 30, s, k);
      }
    }
  }
  return palms;
}

export type BeachWorldOptions = {
  readonly atmosphere?: Atmosphere;
  /** The world whose beach is drawn first (World 1's when absent). A frame's own `world` changes it. */
  readonly world?: BeachWorldId;
  /** Each seat's paddle design at the start. Bibi's seat always shows the plain driftwood paddle. */
  readonly designs?: readonly [PaddleDesignId?, PaddleDesignId?];
};

export type BeachFrameStats = { drawCalls: number; triangles: number };

type SeatPaddle = {
  readonly group: Group;
  readonly lit: Mesh;
  readonly ink: Mesh;
  readonly glow: Mesh;
  design: PaddleDesignId;
  /** The two widths' models, 86 u and 116 u. */
  models: { body: BufferGeometry; ink: BufferGeometry; glow: BufferGeometry | null }[];
  width: number;
};

type BallSlot = {
  readonly group: Group;
  readonly lit: Mesh;
  readonly ink: Mesh;
  readonly shadow: Mesh;
  readonly shadowMat: MeshBasicMaterial;
  readonly trail: Mesh;
  /** The trail's drawn points, reused every frame. */
  readonly points: { x: number; y: number }[];
};

type SeatRig = {
  rig: IslanderRig;
  /** How far in front of the rig's root its hands rest in the hold pose (u). */
  reach: number;
  /** The rig's own geometry, which only `rig.dispose()` frees. */
  own: Set<BufferGeometry>;
};

/**
 * The 3D beach: the fixed straight-down camera, the world's full-bleed beach, the Islanders at their paddles,
 * and every Beach Ball model, drawn from a plain frame each update. It owns no rules.
 */
export class BeachWorld {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, 10);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  private framingNow: BeachFraming = beachFraming(390, 844, { top: 47, bottom: 34 }, 'solo');
  private look: ResolvedBeachLook;

  // These are extra materials the kit set does not have: the always-on-top ball, and soft see-through pieces.
  private readonly ballLit = new MeshLambertMaterial({ vertexColors: true, depthTest: false });
  private readonly ballInk = new MeshBasicMaterial({ color: '#2E211B', side: BackSide, depthTest: false });
  private readonly trailMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest: false, side: DoubleSide });
  private readonly fadeMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide });
  // The effect pools' materials read each piece's own opacity, so pieces of one pool fade one by one.
  private readonly fxFade = fadeEachInstance(new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }));
  private readonly fxLit = fadeEachInstance(new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  // A resting Bibi's paddle swaps to these dimmed copies of the kit's paddle materials, and her tired outline has its own.
  private readonly dimLit: MeshLambertMaterial;
  private readonly dimInk: MeshBasicMaterial;
  private readonly outlineMat = new MeshBasicMaterial({ color: BEACH_ACTORS.tiredOutline, side: BackSide, transparent: true, opacity: TIRED_OUTLINE_OPACITY, depthWrite: false });
  private readonly extraMaterials: Material[] = [this.ballLit, this.ballInk, this.trailMat, this.fadeMat, this.fxFade, this.fxLit, this.outlineMat];
  /** The goal-line planes the ball, its ink and its trail are clipped at. */
  readonly goalClip = goalClipPlanes();

  private readonly hemi = new HemisphereLight('#FFFFFF', '#FFFFFF', 1);
  private readonly ambient = new AmbientLight('#FFFFFF', 0.1);
  private readonly sun = new DirectionalLight('#FFFFFF', 1);

  /** One empty geometry every mesh starts on before its model is built, freed with the world. */
  private readonly empty = new BufferGeometry();
  /** Geometries built once for this world's life. */
  private readonly fixedGeometries: BufferGeometry[] = [this.empty];
  /** Scenery geometries, rebuilt when the sky or the world changes. */
  private sceneryGeometries: BufferGeometry[] = [];
  /** The current weather piece, rebuilt when the weather changes. */
  private weatherGeometry: BufferGeometry | null = null;

  // These meshes draw the scenery.
  private readonly sand = new Mesh(this.empty);
  private readonly lagoon = new Mesh(this.empty);
  private readonly dressing = new Mesh(this.empty);
  private readonly rails: { lit: Mesh; ink: Mesh };
  private trunks!: Batch;
  private crowns!: Batch;
  private ripples!: Batch;
  private weather!: Batch;
  private readonly palms = beachPalms();
  /** A scratch point for finding the soles each frame. */
  private readonly sole = new Vector3();

  // This group holds the tide-pool float ring and the napping sea turtle.
  private readonly ring = new Group();

  // These hold the actors: balls, paddles and the Islanders holding them.
  private readonly balls: BallSlot[] = [];
  private readonly paddles: [SeatPaddle, SeatPaddle];
  private readonly seatRigs: [SeatRig | null, SeatRig | null] = [null, null];

  // The effect pools stay hidden until the effects tracker places pieces.
  private readonly effects: Record<BeachEffectKind, Batch>;
  /** This is Bibi's steady tired outline, drawn round Seat 1's paddle under Reduce Motion. */
  private readonly tiredOutline: Mesh;

  constructor(seat0: IslanderLook, seat1: IslanderLook | null, options: BeachWorldOptions = {}) {
    this.look = resolveBeachLook(options.atmosphere ?? defaultAtmosphere, beachLookOf(options.world ?? 'w1'));
    for (const mat of [this.ballLit, this.ballInk, this.trailMat]) mat.clippingPlanes = this.goalClip;
    const m = this.materials;
    this.dimLit = m.lit.clone();
    this.dimInk = m.ink.clone();
    for (const dim of [this.dimLit, this.dimInk]) Object.assign(dim, { transparent: true, opacity: DIM_OPACITY, depthWrite: false });
    this.extraMaterials.push(this.dimLit, this.dimInk);
    this.scene.add(this.hemi, this.ambient, this.sun);
    const own = (g: BufferGeometry) => { this.fixedGeometries.push(g); return g; };

    for (const g of [this.sand, this.lagoon, this.dressing]) g.material = m.lit;
    this.sand.renderOrder = -3;
    this.lagoon.renderOrder = -3;
    this.scene.add(this.sand, this.lagoon, this.dressing);
    const rails = own(railsGeometry());
    this.rails = { lit: new Mesh(rails, m.lit), ink: new Mesh(own(inflate(rails, INK)), m.ink) };
    this.scene.add(this.rails.lit, this.rails.ink);
    // Scenery pools start empty: their geometry follows the sky and weather (see applyLook).
    this.trunks = makeBatch('palmTrunk', this.scene, this.empty, m.lit, BEACH_POOLS.palms);
    this.crowns = makeBatch('palmCrown', this.scene, this.empty, m.lit, BEACH_POOLS.palms);
    this.ripples = makeBatch('ripple', this.scene, this.empty, this.fadeMat, BEACH_POOLS.ripples, -2);
    this.weather = makeBatch('weather', this.scene, this.empty, m.glow, BEACH_POOLS.weather, 4);

    // The float ring circles the tide pool, and the turtle naps inside it.
    const ringGeo = own(floatRingGeometry()), turtleGeo = own(seaTurtleGeometry());
    this.ring.name = 'floatRing';
    this.ring.add(new Mesh(ringGeo, m.lit), new Mesh(own(inflate(ringGeo, INK)), m.ink));
    const turtle = new Group();
    turtle.name = 'turtle';
    turtle.rotation.y = 0.6;
    turtle.add(new Mesh(turtleGeo, m.lit), new Mesh(own(inflate(turtleGeo, INK)), m.ink));
    this.ring.add(turtle);
    this.ring.visible = false;
    this.scene.add(this.ring);

    // Each seat gets a paddle carrying its seat's emblem.
    const designs = options.designs ?? [];
    this.paddles = [this.makePaddle(0, designs[0] ?? 'island'), this.makePaddle(1, seat1 ? designs[1] ?? 'island' : 'island')];
    // Bibi's tired outline follows her 86 u driftwood paddle; only its inflated shell is kept.
    const bibi = paddleGeometry(paddleDesignFor('island'), 1, PADDLE_W_NORMAL);
    this.tiredOutline = new Mesh(own(inflate(bibi.body, TIRED_OUTLINE)), this.outlineMat);
    bibi.body.dispose();
    bibi.glow?.dispose();
    this.tiredOutline.name = 'tiredOutline';
    this.tiredOutline.renderOrder = 1;
    this.tiredOutline.visible = false;
    this.paddles[1].group.add(this.tiredOutline);

    // Each of the two ball slots has ink, a ball, a trail and its own shadow, so each shadow softens on its own.
    const ballGeo = own(beachBallGeometry()), ballInkGeo = own(inflate(ballGeo, INK)), shadowGeo = own(ballShadowGeometry());
    for (let i = 0; i < BALL_SLOTS; i++) {
      const group = new Group();
      const lit = new Mesh(ballGeo, this.ballLit), ink = new Mesh(ballInkGeo, this.ballInk);
      // Each slot draws its ink then its ball, above every earlier slot, so two balls never mix.
      ink.renderOrder = 10 + 2 * i;
      lit.renderOrder = 11 + 2 * i;
      group.add(ink, lit);
      const shadowMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
      this.extraMaterials.push(shadowMat);
      const shadow = new Mesh(shadowGeo, shadowMat);
      shadow.renderOrder = -1;
      const trail = new Mesh(own(trailGeometry()), this.trailMat);
      trail.renderOrder = 9;
      trail.frustumCulled = false;
      group.visible = shadow.visible = trail.visible = false;
      this.scene.add(group, shadow, trail);
      this.balls.push({ group, lit, ink, shadow, shadowMat, trail, points: Array.from({ length: TRAIL_POINTS }, () => ({ x: 0, y: 0 })) });
    }

    // The effect meshes are built once here, and the effects tracker places them. Each pool fades piece by piece.
    this.effects = {
      'drop-ring': makeBatch('dropRing', this.scene, own(dropRingGeometry()), this.fxFade, BEACH_POOLS.dropRing, 2, true),
      'wall-flare': makeBatch('wallFlare', this.scene, own(wallFlareGeometry()), this.fxFade, BEACH_POOLS.wallFlare, 2, true),
      'surf-splash': makeBatch('surfSplash', this.scene, own(surfSplashGeometry()), this.fxLit, BEACH_POOLS.surfSplash, 1, true),
      confetti: makeBatch('confetti', this.scene, own(confettiStarGeometry()), this.fxLit, BEACH_POOLS.confetti, 3, true),
      'wind-streak': makeBatch('windStreak', this.scene, own(windStreakGeometry()), this.fxFade, BEACH_POOLS.windStreak, 3, true),
      spark: makeBatch('spark', this.scene, own(sparkGeometry()), this.fxFade, BEACH_POOLS.spark, 3, true),
      'ring-ripple': makeBatch('ringRipple', this.scene, own(ringRippleGeometry()), this.fxFade, BEACH_POOLS.ringRipple, 1, true),
    };

    this.seatRigs[0] = this.buildRig(seat0);
    this.seatRigs[1] = seat1 ? this.buildRig(seat1) : null;
    this.applyLook();
  }

  get framing(): BeachFraming { return this.framingNow; }
  get currentLook(): ResolvedBeachLook { return this.look; }
  /** The Islander at a seat, or null where Bibi plays. */
  rig(seat: 0 | 1): IslanderRig | null { return this.seatRigs[seat]?.rig ?? null; }
  paddleDesign(seat: 0 | 1): PaddleDesignId { return this.paddles[seat].design; }
  /** This gives each effect pool by kind, for the scene checks. */
  get effectPools(): Readonly<Record<BeachEffectKind, Batch>> { return this.effects; }

  private makePaddle(seat: 0 | 1, design: PaddleDesignId): SeatPaddle {
    const m = this.materials;
    const p: SeatPaddle = { group: new Group(), lit: new Mesh(this.empty, m.lit), ink: new Mesh(this.empty, m.ink), glow: new Mesh(this.empty, m.glow), design, models: [], width: PADDLE_W_NORMAL };
    p.group.name = `paddle${seat}`;
    // Seat 1 faces down the court, toward Seat 0.
    p.group.rotation.y = seat === 1 ? Math.PI : 0;
    p.group.add(p.lit, p.ink, p.glow);
    this.scene.add(p.group);
    this.buildPaddleModels(p, seat);
    return p;
  }

  private buildPaddleModels(p: SeatPaddle, seat: 0 | 1): void {
    const old = p.models;
    const d = paddleDesignFor(p.design);
    p.models = PADDLE_WIDTHS.map(w => {
      const { body, glow } = paddleGeometry(d, seat, w);
      return { body, ink: inflate(body, INK), glow };
    });
    this.showPaddleWidth(p);
    // The models these replace are freed here, once, whether or not they were on screen.
    for (const model of old) for (const g of [model.body, model.ink, model.glow]) g?.dispose();
  }

  /** Point a paddle's meshes at its current width's model. Both widths stay built. */
  private showPaddleWidth(p: SeatPaddle): void {
    const model = p.models[p.width === PADDLE_W_HELPER ? 1 : 0];
    p.lit.geometry = model.body;
    p.ink.geometry = model.ink;
    p.glow.geometry = model.glow ?? this.empty;
    p.glow.visible = !!model.glow;
  }

  private setPaddle(seat: 0 | 1, design: PaddleDesignId, width: number): void {
    const p = this.paddles[seat];
    if (design !== p.design) {
      p.design = design;
      this.buildPaddleModels(p, seat);
    }
    if (width !== p.width) {
      p.width = width;
      this.showPaddleWidth(p);
    }
  }

  private buildRig(look: IslanderLook): SeatRig {
    const rig = buildIslander(look, { face: true, materials: this.materials });
    rig.root.scale.setScalar(ISLANDER_SCALE);
    this.scene.add(rig.root);
    // Measure the hands in the hold pose with the root at the origin, facing -z.
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.set(0, 0, 0);
    poseBeachIslander(rig, { clock: 0, reducedMotion: true });
    rig.root.updateMatrixWorld(true);
    const hand = (fore: Group) => new Vector3(0, -0.28, 0).applyMatrix4(fore.matrixWorld);
    const l = hand(rig.foreL), r = hand(rig.foreR);
    const own = new Set<BufferGeometry>();
    rig.root.traverse(o => { const m = o as Mesh; if (m.isMesh) own.add(m.geometry); });
    return { rig, reach: -(l.z + r.z) / 2, own };
  }

  /** Swap in a seat's new look, built fresh. The old rig frees only its own geometry. */
  setSeatLook(seat: 0 | 1, look: IslanderLook | null): void {
    const old = this.seatRigs[seat];
    if (old) {
      this.scene.remove(old.rig.root);
      old.rig.dispose();
    }
    this.seatRigs[seat] = look ? this.buildRig(look) : null;
  }

  setAtmosphere(next: Atmosphere): void {
    const skyChanged = next.timeOfDay !== this.look.atmosphere.timeOfDay;
    const weatherChanged = next.weather !== this.look.atmosphere.weather;
    if (!skyChanged && !weatherChanged) return;
    this.look = resolveBeachLook(next, beachLookOf(this.look.id));
    this.applyLook(skyChanged, weatherChanged);
  }

  /** Draw another world's beach from the next frame on. The same world again changes and builds nothing. */
  setWorld(next: BeachWorldId): void {
    if (next === this.look.id) return;
    this.look = resolveBeachLook(this.look.atmosphere, beachLookOf(next));
    this.applyLook(true, false);
  }

  /** Lights, background and scenery colours for the current world, sky and weather. */
  private applyLook(rebuildScenery = true, rebuildWeather = true): void {
    const L = this.look, S = L.sky;
    this.scene.background = new Color(S.background);
    this.hemi.color.set(S.hemiSky);
    this.hemi.groundColor.set(S.hemiGround);
    this.hemi.intensity = L.light.hemiIntensity;
    this.ambient.intensity = S.ambientIntensity;
    this.sun.color.set(S.sunColor);
    this.sun.intensity = L.light.sunIntensity;
    this.sun.position.set(S.sunPosition[0], S.sunPosition[1], S.sunPosition[2]);
    if (rebuildScenery) {
      const old = this.sceneryGeometries;
      this.sceneryGeometries = [sandGeometry(S), lagoonGeometry(S), sideDressingGeometry(S), palmTrunkGeometry(S), palmCrownGeometry(S), rippleGeometry(S)];
      const [sand, lagoon, dressing, trunk, crown, ripple] = this.sceneryGeometries;
      this.sand.geometry = sand;
      this.lagoon.geometry = lagoon;
      this.dressing.geometry = dressing;
      this.trunks.mesh.geometry = trunk;
      this.crowns.mesh.geometry = crown;
      this.ripples.mesh.geometry = ripple;
      // The scenery these replace is freed here, once.
      for (const g of old) g.dispose();
    }
    const w = L.atmosphere.weather;
    if (w !== 'clear' && rebuildWeather) {
      const colour = BEACH_WEATHER_COLOURS[w];
      const g = w === 'rain' ? rainGeometry(colour) : w === 'snow' ? snowGeometry(colour) : w === 'leaves' ? leafGeometry(colour) : fireflyGeometry(colour);
      this.weatherGeometry?.dispose();
      this.weather.mesh.geometry = g;
      this.weatherGeometry = g;
    }
  }


  /** Draw one frame of the beach from the rules' plain data. */
  update(frame: BeachSceneFrame): void {
    if (frame.atmosphere) this.setAtmosphere(frame.atmosphere);
    if (frame.world) this.setWorld(frame.world);
    const mode: BeachMode = frame.mode ?? (this.seatRigs[1] ? 'together' : 'solo');
    const f = (this.framingNow = beachFraming(frame.width, frame.height, frame.insets ?? { top: 0, bottom: 0 }, mode));
    applyBeachCamera(this.camera, beachCameraPose(f));
    const rm = frame.reducedMotion, clock = frame.clock;

    this.placeScenery(f, clock, rm, rm || !Number.isFinite(frame.gust) ? 0 : Math.max(-1, Math.min(1, frame.gust ?? 0)));

    // The float ring shows only when the frame asks for it, and the turtle breathes inside it.
    this.ring.visible = !!frame.ring;
    if (frame.ring) {
      this.ring.position.set(Number.isFinite(frame.ring.x) ? frame.ring.x : RING_HOME_X, 0, RING_Y);
      const turtle = this.ring.children[2];
      turtle.scale.set(1, rm ? 1 : 1 + 0.035 * Math.sin(clock * 1.3), 1);
    }

    // Each seat places its paddle and the Islander holding it.
    for (const seat of [0, 1] as const) this.placeSeat(seat, frame.seats[seat], clock, rm);

    // Each ball is drawn over its locked shadow, with its height cues.
    for (let i = 0; i < this.balls.length; i++) {
      const slot = this.balls[i], b = frame.balls[i];
      const on = !!b && Number.isFinite(b.x) && Number.isFinite(b.y);
      slot.group.visible = slot.shadow.visible = on;
      slot.trail.visible = false;
      if (!on) continue;
      const cue = ballCues(b.alt ?? bounceAltitude(b.y), rm);
      slot.group.position.set(b.x + cue.offsetX, BALL_R + cue.altitude, b.y + cue.offsetY);
      slot.group.scale.setScalar(cue.scale);
      slot.group.rotation.set(rm ? 0 : b.spin ?? 0, 0, 0);
      slot.shadow.position.set(b.x, SHADOW_LIFT, b.y);
      slot.shadow.scale.set(BALL_R * cue.shadowScale, 1, BALL_R * cue.shadowScale);
      slot.shadowMat.opacity = cue.shadowOpacity;
      if (!rm && b.trail && b.trail.length >= 1) slot.trail.visible = writeTrail(slot.trail.geometry, slot.points, BALL_R + 1, this.trailPoints(slot, b, cue)) > 0;
    }

    // Effect pieces are drawn exactly where the caller placed them.
    for (const pool of Object.values(this.effects)) reset(pool);
    for (const e of frame.effects ?? []) {
      const pool = this.effects[e.kind];
      if (!pool || !Number.isFinite(e.x) || !Number.isFinite(e.y)) continue;
      const scale = e.scale ?? 1;
      push(pool, e.x, e.alt ?? 0, e.y, 0, e.turn ?? 0, 0, scale, scale, scale, e.opacity ?? 1);
    }
    for (const pool of Object.values(this.effects)) finish(pool);
  }

  /**
   * The trail's points, newest first: the drawn ball, then each sample shifted by its own height cue,
   * so the ribbon follows the ball as drawn. A sample that lands on the point before it is skipped.
   * It writes them into the slot's reused points and returns how many it wrote.
   */
  private trailPoints(slot: BallSlot, b: BeachBallFrame, cue: BallCues): number {
    const out = slot.points;
    out[0].x = b.x + cue.offsetX;
    out[0].y = b.y + cue.offsetY;
    let n = 1;
    for (const sample of b.trail ?? []) {
      if (n >= out.length) break;
      if (!Number.isFinite(sample.x) || !Number.isFinite(sample.y)) continue;
      const c = ballCues(sample.alt ?? bounceAltitude(sample.y), false);
      const x = sample.x + c.offsetX, y = sample.y + c.offsetY;
      if (Math.hypot(x - out[n - 1].x, y - out[n - 1].y) < 1e-6) continue;
      out[n].x = x;
      out[n].y = y;
      n++;
    }
    return n;
  }

  private placeSeat(seat: 0 | 1, s: BeachSeatFrame | undefined, clock: number, rm: boolean): void {
    const human = seat === 0 || !!this.seatRigs[1];
    const x = s && Number.isFinite(s.x) ? s.x : COURT_W / 2;
    // Bibi always plays the plain driftwood paddle at 86 u.
    const design = human ? paddleDesignFor(s?.design ?? this.paddles[seat].design).id : 'island';
    const width = human && s?.helper ? PADDLE_W_HELPER : PADDLE_W_NORMAL;
    this.setPaddle(seat, design, width);
    const paddle = this.paddles[seat];
    paddle.group.position.set(x, 0, PADDLE_Y[seat]);
    // A return dips the paddle back softly on a still block, or tilts it crisply toward the shot on a flick.
    const r = rm ? null : s?.rebound ?? null;
    const k = r && r.t >= 0 && r.t < REBOUND_TIME ? Math.sin(Math.PI * (r.t / REBOUND_TIME)) : 0;
    const tilt = r && r.flick ? FLICK_TILT * k * r.dir * (seat === 0 ? -1 : 1) : 0;
    paddle.group.rotation.y = (seat === 1 ? Math.PI : 0) + tilt;
    paddle.group.scale.set(1, 1, r && !r.flick ? 1 - CUSHION_DIP * k : 1);
    // A resting Bibi's paddle is dimmed, and a tired Bibi under Reduce Motion shows a steady outline.
    const dim = seat === 1 && !human && !!s?.dim;
    paddle.lit.material = dim ? this.dimLit : this.materials.lit;
    paddle.ink.material = dim ? this.dimInk : this.materials.ink;
    if (seat === 1) this.tiredOutline.visible = !human && !!s?.outline;

    const held = this.seatRigs[seat];
    if (!held) return;
    const rig = held.rig;
    // Seat 1 is turned round, so its own right is the court's left.
    const swing = s?.swing ? { t: s.swing.t, dir: (seat === 0 ? s.swing.dir : -s.swing.dir) as -1 | 1 } : null;
    const pose = poseBeachIslander(rig, { swing, celebrate: s?.celebrate ?? null, clock, reducedMotion: rm });
    const z = seat === 0 ? PADDLE_BACK_Y[0] + HAND_GAP + held.reach : PADDLE_BACK_Y[1] - HAND_GAP - held.reach;
    rig.root.rotation.set(0, seat === 0 ? 0 : Math.PI, 0);
    rig.root.position.set(x, 0, z);
    // Keep the soles on the sand in every pose, then let a cheer hop lift the whole Islander.
    rig.root.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const shin of [rig.shinL, rig.shinR]) {
      for (const toe of SOLE_TOES) lowest = Math.min(lowest, this.sole.set(0, -0.445, toe).applyMatrix4(shin.matrixWorld).y);
    }
    const lift = -(lowest - pose.hop * ISLANDER_SCALE);
    rig.root.position.y = lift;
    rig.shadow.position.y = (SHADOW_LIFT - lift) / ISLANDER_SCALE;
  }

  private placeScenery(f: BeachFraming, clock: number, rm: boolean, gust: number): void {
    const v = f.view, pad = 8;
    const inView = (x0: number, x1: number, y0: number, y1: number) => x1 >= v.left - pad && x0 <= v.right + pad && y1 >= v.top - pad && y0 <= v.bottom + pad;
    reset(this.trunks);
    reset(this.crowns);
    for (const p of this.palms) {
      const reach = PALM_REACH * p.s;
      if (!inView(p.crown.x - reach, p.crown.x + reach, p.crown.y - reach, p.crown.y + reach)) continue;
      push(this.trunks, p.x, 0, p.y, 0, p.ry, 0, p.s);
      // Each crown sways gently, and a gust turns it further the way the wind blows.
      const sway = rm ? 0 : Math.sin(clock * 0.9 + p.phase) * 0.06 - gust * GUST_LEAN;
      push(this.crowns, p.crown.x, PALM_CROWN_AT[1] * p.s, p.crown.y, rm ? 0 : Math.cos(clock * 0.7 + p.phase) * 0.03, p.ry + sway, 0, p.s);
    }
    finish(this.trunks);
    finish(this.crowns);

    // Soft tide ripples spread on the lagoon at both ends, and they hold still under Reduce Motion.
    reset(this.ripples);
    for (let i = 0; i < BEACH_POOLS.ripples; i++) {
      const end = i % 2, x = 30 + hash01(i * 11 + 1) * (COURT_W - 60), d = 20 + hash01(i * 11 + 2) * 40;
      const y = end ? COURT_H + d : -d;
      const phase = rm ? 0.5 : ((clock * 0.35 + hash01(i * 11 + 3)) % 1);
      if (!inView(x - 30, x + 30, y - 30, y + 30)) continue;
      push(this.ripples, x, 0.25, y, 0, 0, 0, 6 + phase * 22, 1, 3 + phase * 9);
    }
    finish(this.ripples);

    // Weather drifts high above everything, across the whole screen.
    reset(this.weather);
    const w = this.look.atmosphere.weather;
    if (w !== 'clear') {
      const t = rm ? 0 : clock, spanX = v.right - v.left + 40, spanY = v.bottom - v.top + 40;
      const drift = w === 'rain' ? 200 : w === 'snow' ? 30 : w === 'leaves' ? 24 : 0;
      for (let i = 0; i < BEACH_POOLS.weather; i++) {
        let x = v.left - 20 + hash01(i * 13 + 1) * spanX;
        let y = v.top - 20 + ((hash01(i * 13 + 2) * spanY + t * drift * (0.8 + hash01(i) * 0.4)) % spanY);
        if (w === 'snow' || w === 'leaves') x += Math.sin(t * 0.8 + i) * 10;
        if (w === 'fireflies') { x += Math.sin(t * 0.6 + i * 1.7) * 14; y += Math.cos(t * 0.5 + i * 2.3) * 10; }
        const s = w === 'fireflies' ? (rm ? 1 : 0.7 + 0.3 * Math.sin(t * 3 + i)) : 1;
        push(this.weather, x, WEATHER_ALT, y, 0, w === 'leaves' ? t * 1.5 + i : 0, 0, s);
      }
    }
    finish(this.weather);
  }

  /** Draw calls and triangles this frame would cost, read from the scene graph. */
  measureFrameStats(): BeachFrameStats {
    let drawCalls = 0, triangles = 0;
    this.scene.traverseVisible(o => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const inst = o as InstancedMesh;
      const n = inst.isInstancedMesh ? inst.count : 1;
      if (n <= 0) return;
      const idx = m.geometry.getIndex(), pos = m.geometry.getAttribute('position');
      const range = m.geometry.drawRange;
      const count = Math.min(idx ? idx.count : pos ? pos.count : 0, range.count);
      if (count <= 0) return;
      drawCalls += 1;
      triangles += Math.floor(count / 3) * n;
    });
    return { drawCalls, triangles };
  }

  render(renderer: WebGLRenderer): void {
    // The goal-line clip is set on the ball's own materials, which three draws only with local clipping on.
    renderer.localClippingEnabled = true;
    renderer.render(this.scene, this.camera);
  }

  /** Geometries and materials this world owns, in or out of the scene graph (for disposal checks). */
  ownedResources(): { geometries: BufferGeometry[]; materials: Material[] } {
    const paddleModels = this.paddles.flatMap(p => p.models.flatMap(m => [m.body, m.ink, ...(m.glow ? [m.glow] : [])]));
    const m = this.materials;
    return {
      geometries: [...this.fixedGeometries, ...this.sceneryGeometries, ...paddleModels, ...(this.weatherGeometry ? [this.weatherGeometry] : [])],
      materials: [...this.extraMaterials, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow],
    };
  }

  /**
   * Free every geometry, instance buffer, material and texture, recursively, each exactly once. Each
   * Islander frees only its own rig geometry; the materials it shares are this world's own set.
   */
  dispose(): void {
    // Each rig frees its own geometry; anything else hung on a rig is freed with the scene below.
    const rigOwn = new Set<BufferGeometry>();
    for (const held of this.seatRigs) {
      if (!held) continue;
      held.rig.dispose();
      for (const g of held.own) rigOwn.add(g);
    }
    this.seatRigs[0] = this.seatRigs[1] = null;
    const { geometries, materials } = this.ownedResources();
    disposeBeach(this.scene, geometries, materials, rigOwn);
    this.fixedGeometries.length = 0;
    this.sceneryGeometries = [];
    this.weatherGeometry = null;
    for (const p of this.paddles) p.models = [];
  }
}
