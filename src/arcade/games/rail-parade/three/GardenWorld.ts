/**
 * Rail Parade's 3D garden on the shared kit (`src/arcade/kit3d/`): the lawn, fence, hedges,
 * scenery, the parade (the child's own Islander, Rilla, her chicks), the brown tree snake in its
 * shaded lane, mangoes, the cosy nest and Clever Chicks' tiles, lit for the Home sky.
 *
 * It is given the shared contract's plain frame (`frame.ts`) and never the rules' state. Flat world
 * (`curved: false`), hex colours only, renderers only through the kit's `GLStage`, and `dispose()`
 * frees every geometry, instanced buffer and material it made.
 */
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Euler,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  OrthographicCamera,
  Quaternion,
  Scene,
  Vector3,
  BufferGeometry,
  type Material,
  type WebGLRenderer,
} from 'three';
import { defaultAtmosphere, type Atmosphere } from '../../../../atmosphere/palette';
import type { IslanderLook } from '../../../../islander/look';
import { buildIslander, type IslanderRig } from '../../../kit3d/islander';
import { contactShadowDisc, createMaterials, inflate, type SceneMaterials } from '../../../kit3d/paint';
import { disposeScene } from '../../../kit3d/scene';
import type { OutfitId } from '../../../progress';
import type { WorldId } from '../../../types';
import { applyRailCamera, railFraming, type RailFraming } from './camera';
import { colToX, PARADE_SLOTS, rowToZ, type RailGardenFrame } from './frame';
import { labelGeometry } from './glyphs';
import { ACTOR_COLOURS, GARDEN_LOOKS, gardenLight, type GardenLook } from './look';
import { createSample, EarlyTurn, easeStep, headingYaw, leanInto, memberDistance, RoundedPath, TailTrail } from './path';
import {
  apronModel,
  chickBuild,
  decorModel,
  fenceModel,
  FOOTPRINT,
  glowDisc,
  hedgeModel,
  lawnModel,
  mangoModel,
  nestModel,
  rillaModel,
  snakeBead,
  snakeHead,
  snakeLane,
  TILE_TOP,
  tileModel,
} from './pieces';
import { FACING_CHILD, poseParadeIslander, type IslanderPose } from './pose';
import { WeatherField } from './weather';

/** Chicks taper by this much per place in the line, down to the tail size. */
const CHICK_TAPER = 0.0063;
/** Snake body beads per square, and its thickest and thinnest bead radius. */
const BEADS_PER_SQUARE = 5;
const BEAD_MAX = 0.22;
const BEAD_MIN = 0.09;
/** Longest snake the pools are sized for (the spec's longest is 6). */
const SNAKE_SQUARES = 8;
/** Most hedges, tiles and labels a garden can show. */
const HEDGE_POOL = 48;
const TILE_POOL = 6;
/** Seconds idle before the Islander turns to the child. */
const LOOK_AT_CHILD_AFTER = 0.8;
/** How quickly turning eases (seconds to cover most of a turn). */
const TURN_TAU = 0.07;
const INK = 0.014;

export type RailGardenSetup = {
  readonly world: WorldId;
  readonly look: IslanderLook;
  readonly outfit: OutfitId;
  readonly atmosphere?: Atmosphere;
};

export type FrameRenderStats = { readonly drawCalls: number; readonly triangles: number };

type Pool = { readonly mesh: InstancedMesh; count: number };

const _m = new Matrix4(), _p = new Vector3(), _q = new Quaternion(), _e = new Euler(), _s = new Vector3();

function pool(scene: Scene, geo: BufferGeometry, mat: Material, capacity: number, renderOrder = 0): Pool {
  const mesh = new InstancedMesh(geo, mat, capacity);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  scene.add(mesh);
  return { mesh, count: 0 };
}

function push(p: Pool, x: number, y: number, z: number, ry = 0, s = 1, rx = 0, rz = 0, sy = s): void {
  if (p.count >= p.mesh.instanceMatrix.count) return;
  _p.set(x, y, z);
  _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
  _s.set(s, sy, s);
  _m.compose(_p, _q, _s);
  p.mesh.setMatrixAt(p.count++, _m);
}

function flush(p: Pool): void {
  p.mesh.count = p.count;
  p.mesh.visible = p.count > 0;
  if (p.count > 0) p.mesh.instanceMatrix.needsUpdate = true;
  p.mesh.boundingSphere = null;
}

/** Shortest-way easing of an angle toward a target. */
function easeAngle(from: number, to: number, k: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d * k;
}

export class RailGarden {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  readonly islander: IslanderRig;
  /** Rilla: her body and its ink line, which swap when she changes outfit. */
  readonly rilla = new Group();
  /** Whose scenery the garden wears; Endless changes it as the parade grows (`setWorld`). */
  get world(): WorldId { return this.scenery; }
  get look(): GardenLook { return GARDEN_LOOKS[this.scenery]; }
  framing: RailFraming | null = null;
  /**
   * Extra height for each place in the line (0 the Islander, 1 Rilla, then the chicks, and the
   * chick growing in), in squares: the play's hops are laid over the walk. Their shadows stay on
   * the ground. All 0 unless something sets them.
   */
  readonly lift = new Float32Array(PARADE_SLOTS + 1);

  private readonly owned: BufferGeometry[] = [];
  private readonly pools: Pool[] = [];
  private readonly hemi = new HemisphereLight('#FFFFFF', '#FFFFFF', 1);
  private readonly ambientLight = new AmbientLight('#FFFFFF', 0.1);
  private readonly sun = new DirectionalLight('#FFFFFF', 1);
  private readonly rillaLit: Mesh;
  private readonly rillaInk: Mesh;
  private outfit: OutfitId;
  private scenery: WorldId;
  private atmosphere: Atmosphere = defaultAtmosphere;
  private weather: WeatherField;
  /** A twilight world's own fireflies, drifting whatever the Home weather; null where the world has none. */
  private ambient: WeatherField | null = null;

  // Static garden, built for one garden size.
  private garden: { cols: number; rows: number; group: Group; geos: BufferGeometry[] } | null = null;
  private lane: Mesh | null = null;

  private readonly chicks: Pool;
  private readonly chickInk: Pool;
  private readonly shadows: Pool;
  private readonly hedges: Pool;
  private readonly hedgeInk: Pool;
  /** The current trim's geometry and its ink line, swapped when the scenery changes. */
  private hedgeGeos: [BufferGeometry, BufferGeometry];
  private readonly beads: Pool;
  private readonly bands: Pool;
  private readonly beadInk: Pool;
  private readonly tiles: Pool;
  private readonly tileInk: Pool;
  private readonly snakeHead: Group;
  private readonly mango: Group;
  private readonly nest: Group;
  private readonly pickupGlow: Mesh;
  private readonly helperGlow: Mesh;
  private readonly labels: Mesh[] = [];
  private readonly labelCache = new Map<string, BufferGeometry>();

  // Per-frame state and scratch (no allocation while playing).
  private readonly path = new RoundedPath();
  private readonly snakePath = new RoundedPath();
  private readonly trail = new TailTrail();
  private readonly early = new EarlyTurn();
  private readonly snakeTrail = new TailTrail();
  private readonly sample = createSample();
  private clock = 0;
  private idle = 0;
  private travelled = 0;
  private readonly lastHead = { x: 0, z: 0, set: false };
  private yaw = 0;
  private yawSet = false;
  private readonly pose: IslanderPose = { x: 0, z: 0, yaw: 0, moving: false, travelled: 0, reduceMotion: false };

  constructor(setup: RailGardenSetup) {
    this.scenery = setup.world;
    this.outfit = setup.outfit;
    const mats = this.materials;
    this.scene.add(this.hemi, this.ambientLight, this.sun, this.sun.target);
    this.setAtmosphere(setup.atmosphere ?? defaultAtmosphere);
    this.weather = new WeatherField(this.scene, mats, this.atmosphere.weather);
    this.fireflies();

    const own = <G extends BufferGeometry>(g: G) => { this.owned.push(g); return g; };
    const track = (p: Pool) => { this.pools.push(p); return p; };

    // Shadows first so they settle under everything.
    this.shadows = track(pool(this.scene, own(contactShadowDisc(0.5, 16)), mats.shadow, PARADE_SLOTS + 4, -1));

    const chick = chickBuild();
    this.chicks = track(pool(this.scene, own(chick.lit), mats.lit, PARADE_SLOTS));
    this.chickInk = track(pool(this.scene, own(inflate(chick.outline, INK)), mats.ink, PARADE_SLOTS));
    chick.outline.dispose();

    const hedge = hedgeModel(this.look), hedgeInk = inflate(hedge, INK);
    this.hedgeGeos = [hedge, hedgeInk];
    this.hedges = track(pool(this.scene, hedge, mats.lit, HEDGE_POOL));
    this.hedgeInk = track(pool(this.scene, hedgeInk, mats.ink, HEDGE_POOL));

    const beadCap = SNAKE_SQUARES * BEADS_PER_SQUARE + 4;
    const bead = own(snakeBead(false));
    this.beads = track(pool(this.scene, bead, mats.lit, beadCap));
    this.bands = track(pool(this.scene, own(snakeBead(true)), mats.lit, beadCap));
    this.beadInk = track(pool(this.scene, own(inflate(bead, INK / 0.1)), mats.ink, beadCap * 2));

    const tile = own(tileModel());
    this.tiles = track(pool(this.scene, tile, mats.lit, TILE_POOL));
    this.tileInk = track(pool(this.scene, own(inflate(tile, INK)), mats.ink, TILE_POOL));

    const outlinedGroup = (geo: BufferGeometry) => {
      const g = new Group();
      g.add(new Mesh(own(geo), mats.lit), new Mesh(own(inflate(geo, INK)), mats.ink));
      g.visible = false;
      this.scene.add(g);
      return g;
    };
    this.snakeHead = outlinedGroup(snakeHead());
    this.mango = outlinedGroup(mangoModel());
    this.nest = outlinedGroup(nestModel());
    this.pickupGlow = new Mesh(own(glowDisc(0.46, ACTOR_COLOURS.pickupGlow)), mats.glow);
    this.helperGlow = new Mesh(own(glowDisc(0.52, ACTOR_COLOURS.helperGlow)), mats.glow);
    for (const m of [this.pickupGlow, this.helperGlow]) { m.visible = false; m.renderOrder = -1; this.scene.add(m); }

    const empty = own(new BufferGeometry());
    for (let i = 0; i < TILE_POOL; i++) {
      const m = new Mesh(empty, mats.lit);
      m.visible = false;
      this.labels.push(m);
      this.scene.add(m);
    }

    this.rillaLit = new Mesh(empty, mats.lit);
    this.rillaInk = new Mesh(empty, mats.ink);
    this.rilla.add(this.rillaLit, this.rillaInk);
    this.scene.add(this.rilla);
    this.dressRilla(setup.outfit);

    // The child's own Islander, with the front face for the tilted view.
    this.islander = buildIslander(setup.look, { face: true, materials: mats });
    this.islander.root.remove(this.islander.shadow);
    this.scene.add(this.islander.root);
  }

  /**
   * Forget the walk so far: the stride, the idle wait, the facing and the tail trails. For a new
   * run, or a line that jumps; the next frame starts the Islander mid-pose wherever it stands.
   */
  restart(): void {
    this.idle = 0;
    this.travelled = 0;
    this.lastHead.set = false;
    this.yawSet = false;
    this.trail.reset();
    this.snakeTrail.reset();
    this.early.reset();
  }

  /** Rilla wears one of her four outfits. */
  setOutfit(outfit: OutfitId): void {
    if (outfit === this.outfit) return;
    this.outfit = outfit;
    this.dressRilla(outfit);
  }

  private dressRilla(outfit: OutfitId): void {
    const old = [this.rillaLit.geometry, this.rillaInk.geometry];
    const geo = rillaModel(outfit);
    this.rillaLit.geometry = geo;
    this.rillaInk.geometry = inflate(geo, INK);
    // The shared empty placeholder is freed with the scene; an old outfit is freed now.
    for (const g of old) if (g.getAttribute('position')) g.dispose();
  }

  /**
   * Light the garden for a Home sky; its weather drifts softly over the garden. A twilight world
   * (Firefly Grove) tints and dims that light a little and darkens the sky behind the garden.
   */
  setAtmosphere(a: Atmosphere): void {
    this.atmosphere = a;
    const light = gardenLight(a.timeOfDay, this.look);
    this.scene.background = new Color(light.background);
    this.hemi.color.set(light.hemiSky);
    this.hemi.groundColor.set(light.hemiGround);
    this.hemi.intensity = light.hemiIntensity;
    this.ambientLight.color.set(light.ambient);
    this.ambientLight.intensity = light.ambientIntensity;
    this.sun.color.set(light.sun);
    this.sun.intensity = light.sunIntensity;
    this.sun.position.set(light.sunFrom[0], light.sunFrom[1], light.sunFrom[2]);
    if (this.weather && this.weather.kind !== a.weather) {
      this.weather.dispose(this.scene);
      this.weather = new WeatherField(this.scene, this.materials, a.weather);
    }
    if (this.weather) this.fireflies();
  }

  /**
   * Wear another world's scenery (Endless, every 15 chicks): its lawn, fence, scenery beyond the fence,
   * trim, light and fireflies. Only the drawing changes; the frame drawn is the same. The old world's
   * geometry is freed now, so changing worlds never adds GPU memory.
   */
  setWorld(world: WorldId): void {
    if (world === this.scenery) return;
    this.scenery = world;
    this.freeGarden();
    const [oldHedge, oldInk] = this.hedgeGeos;
    const hedge = hedgeModel(this.look), hedgeInk = inflate(hedge, INK);
    this.hedgeGeos = [hedge, hedgeInk];
    this.hedges.mesh.geometry = hedge;
    this.hedgeInk.mesh.geometry = hedgeInk;
    oldHedge.dispose();
    oldInk.dispose();
    this.setAtmosphere(this.atmosphere);
  }

  /** The world's own fireflies: on in a twilight world unless the Home weather already brings them. */
  private fireflies(): void {
    const want = this.look.fireflies && this.atmosphere.weather !== 'fireflies';
    if (want === !!this.ambient) return;
    if (this.ambient) { this.ambient.dispose(this.scene); this.ambient = null; }
    else this.ambient = new WeatherField(this.scene, this.materials, 'fireflies');
  }

  get sky(): Atmosphere { return this.atmosphere; }

  /** Build the lawn, fence and scenery for a garden size, freeing the last one. */
  private buildGarden(cols: number, rows: number): void {
    if (this.garden && this.garden.cols === cols && this.garden.rows === rows) return;
    this.freeGarden();
    const mats = this.materials, look = this.look;
    const group = new Group();
    const lawn = lawnModel(look, cols, rows), apron = apronModel(look), decor = decorModel(look, cols, rows);
    const fence = fenceModel(look, cols, rows), fenceInk = inflate(fence, INK), lane = snakeLane(cols);
    group.add(new Mesh(apron, mats.lit), new Mesh(lawn, mats.lit), new Mesh(decor, mats.lit));
    group.add(new Mesh(fence, mats.lit), new Mesh(fenceInk, mats.ink));
    this.lane = new Mesh(lane, mats.lit);
    this.lane.visible = false;
    group.add(this.lane);
    this.scene.add(group);
    this.garden = { cols, rows, group, geos: [lawn, apron, decor, fence, fenceInk, lane] };
  }

  private freeGarden(): void {
    if (!this.garden) return;
    this.scene.remove(this.garden.group);
    for (const g of this.garden.geos) g.dispose();
    this.garden = null;
    this.lane = null;
  }

  private label(text: string): BufferGeometry {
    let g = this.labelCache.get(text);
    if (!g) {
      g = labelGeometry(text, ACTOR_COLOURS.tileInk, 0);
      this.labelCache.set(text, g);
    }
    return g;
  }

  /** Lay out one frame of the garden. `dt` is seconds since the last frame. */
  update(frame: RailGardenFrame, dt: number): void {
    const step = Math.max(0, dt);
    this.clock += step;
    const { cols, rows } = frame;
    this.buildGarden(cols, rows);
    const f = this.framing;
    if (!f || f.width !== Math.max(1, frame.width) || f.height !== Math.max(1, frame.height) || f.cols !== cols || f.rows !== rows || (f.pad !== null) !== frame.arrows || f.learning !== frame.learning) {
      this.framing = railFraming({ width: frame.width, height: frame.height, cols, rows, arrows: frame.arrows, learning: frame.learning });
      applyRailCamera(this.camera, this.framing);
    }
    for (const p of this.pools) p.count = 0;

    const reduce = frame.reduceMotion, clock = this.clock;
    const moving = frame.next !== null && frame.body.length > 0;
    const eased = moving ? easeStep(frame.progress, frame.learning) : 0;
    this.idle = moving ? 0 : this.idle + step;
    const X = (col: number) => colToX(cols, col), Z = (row: number) => rowToZ(rows, row);

    // The parade on its one rounded path.
    const body = frame.body.length > PARADE_SLOTS ? frame.body.slice(0, PARADE_SLOTS) : frame.body;
    // A certain turn is drawn early: its corner and the Islander's lean start before the square.
    const trail = this.trail.update(body), early = this.early;
    early.update(moving ? frame.next : null, body, eased, trail, frame.ahead ?? null, step);
    this.path.set(moving ? frame.next : null, body, eased, trail, early.ahead, early.radius, early.held);
    const s = this.sample;
    const n = body.length;
    const newcomer = moving && frame.tailHold && n >= 1 && n < PARADE_SLOTS;

    // Islander.
    const rig = this.islander;
    rig.root.visible = n > 0;
    if (n > 0) {
      this.path.sample(memberDistance(0, moving, eased), s);
      const x = X(s.col + early.offset.col), z = Z(s.row + early.offset.row);
      if (this.lastHead.set) this.travelled += Math.hypot(x - this.lastHead.x, z - this.lastHead.z);
      this.lastHead.x = x; this.lastHead.z = z; this.lastHead.set = true;
      let facing = !moving && this.idle >= LOOK_AT_CHILD_AFTER ? FACING_CHILD : headingYaw(s.dirCol, s.dirRow);
      // Through a turn drawn early, the Islander leans into it and its heading keeps up with the curve.
      if (moving && early.ahead) facing = leanInto(facing, headingYaw(early.ahead.col - frame.next!.col, early.ahead.row - frame.next!.row));
      else if (moving && early.held > 0) facing = leanInto(facing, headingYaw(frame.next!.col - body[0].col, frame.next!.row - body[0].row));
      // A paused frame (dt 0) keeps the turn exactly where it was; only real time eases it on.
      if (!this.yawSet) { this.yaw = facing; this.yawSet = true; }
      else if (step > 0) this.yaw = easeAngle(this.yaw, facing, 1 - Math.exp(-step / TURN_TAU));
      const pose = this.pose;
      pose.x = x; pose.z = z; pose.yaw = this.yaw; pose.moving = moving; pose.travelled = this.travelled; pose.reduceMotion = reduce;
      poseParadeIslander(rig, pose);
      rig.root.position.y += this.lift[0];
      push(this.shadows, x, 0.012, z, 0, FOOTPRINT.islander * 0.62);
    }

    // Rilla.
    this.rilla.visible = n > 1;
    if (n > 1) {
      this.path.sample(memberDistance(1, moving, eased), s);
      const x = X(s.col), z = Z(s.row), phase = this.travelled * Math.PI * 1.6 + 0.9;
      const hop = moving && !reduce ? Math.abs(Math.sin(phase)) * 0.045 : 0;
      this.rilla.position.set(x, hop + this.lift[1], z);
      this.rilla.rotation.set(0, headingYaw(s.dirCol, s.dirRow), moving && !reduce ? Math.sin(phase) * 0.08 : 0, 'YXZ');
      push(this.shadows, x, 0.012, z, 0, FOOTPRINT.rilla * 0.6);
    }

    // Chicks, tapering toward the tail, and the new chick growing in on the tail square.
    for (let i = 2; i < n + (newcomer ? 1 : 0); i++) {
      const joining = i === n;
      this.path.sample(joining ? n - 1 + (moving ? 1 : 0) : memberDistance(i, moving, eased), s);
      const x = X(s.col), z = Z(s.row);
      const size = Math.max(FOOTPRINT.chickTail, FOOTPRINT.chick - CHICK_TAPER * (i - 2)) / FOOTPRINT.chick;
      const grow = joining ? smooth(Math.min(1, eased / 0.7)) : 1;
      // Not drawn at all until it has some size: a zero-scale matrix has no normal to light.
      if (grow <= 1e-4) continue;
      const phase = this.travelled * Math.PI * 1.6 + i * 0.7;
      const waddle = moving && !reduce && !joining;
      const hop = (waddle ? Math.abs(Math.sin(phase)) * 0.04 : 0) + this.lift[i];
      const roll = waddle ? Math.sin(phase) * 0.12 : 0;
      const yaw = headingYaw(s.dirCol, s.dirRow);
      push(this.chicks, x, hop, z, yaw, size * grow, 0, roll);
      push(this.chickInk, x, hop, z, yaw, size * grow, 0, roll);
      push(this.shadows, x, 0.012, z, 0, FOOTPRINT.chick * 0.6 * size * grow);
    }

    // The brown tree snake in its shaded lane.
    const snake = frame.snake;
    if (this.lane) {
      this.lane.visible = !!snake && snake.cells.length > 0;
      if (snake && snake.cells.length > 0) this.lane.position.set(0, 0, Z(snake.cells[0].row));
    }
    this.snakeHead.visible = !!snake && snake.cells.length > 0;
    if (snake && snake.cells.length > 0) {
      const snakeMoving = snake.next !== null && moving;
      this.snakePath.set(snakeMoving ? snake.next : null, snake.cells, eased, this.snakeTrail.update(snake.cells));
      const head = memberDistance(0, snakeMoving, eased);
      this.snakePath.sample(head, s);
      const hx = X(s.col), hz = Z(s.row);
      const sway = reduce ? 0 : Math.sin(clock * 5) * 0.06;
      this.snakeHead.position.set(hx, 0, hz);
      this.snakeHead.rotation.set(0, headingYaw(s.dirCol, s.dirRow) + sway, 0);
      push(this.shadows, hx, 0.012, hz, 0, 0.32);
      const length = Math.min(snake.cells.length, SNAKE_SQUARES) - 1 + 0.45;
      const beads = Math.max(2, Math.round(length * BEADS_PER_SQUARE));
      for (let b = 1; b <= beads; b++) {
        const t = b / beads;
        this.snakePath.sample(head + t * length, s);
        const r = BEAD_MAX + (BEAD_MIN - BEAD_MAX) * t;
        const wiggle = reduce ? 0 : Math.sin(clock * 6 - b * 0.9) * 0.035 * (1 - t);
        const bx = X(s.col) + s.dirRow * wiggle, bz = Z(s.row) - s.dirCol * wiggle;
        push(b % 3 === 0 ? this.bands : this.beads, bx, r * 0.85, bz, 0, r, 0, 0, r * 0.85);
        push(this.beadInk, bx, r * 0.85, bz, 0, r, 0, 0, r * 0.85);
      }
    }

    // Hedges.
    for (const h of frame.hedges) {
      const turn = ((h.col * 7 + h.row * 13) % 4) * (Math.PI / 2);
      push(this.hedges, X(h.col), 0, Z(h.row), turn);
      push(this.hedgeInk, X(h.col), 0, Z(h.row), turn);
    }

    // Mango or nest.
    const pickup = frame.pickup;
    this.mango.visible = pickup?.kind === 'mango';
    this.nest.visible = pickup?.kind === 'nest';
    this.pickupGlow.visible = !!pickup;
    if (pickup) {
      const x = X(pickup.col), z = Z(pickup.row);
      const obj = pickup.kind === 'mango' ? this.mango : this.nest;
      const bob = pickup.kind === 'mango' && !reduce ? 0.03 + Math.sin(clock * 3.2) * 0.03 : 0;
      obj.position.set(x, bob, z);
      obj.rotation.set(0, pickup.kind === 'mango' && !reduce ? Math.sin(clock * 1.3) * 0.35 : 0, 0);
      this.pickupGlow.position.set(x, 0, z);
      push(this.shadows, x, 0.012, z, 0, pickup.kind === 'mango' ? 0.42 : 0.5);
    }

    // Clever Chicks' tiles, and the helper's golden glow on the right one.
    this.helperGlow.visible = false;
    for (let i = 0; i < this.labels.length; i++) this.labels[i].visible = false;
    for (let i = 0; i < frame.tiles.length && i < TILE_POOL; i++) {
      const t = frame.tiles[i], x = X(t.col), z = Z(t.row);
      push(this.tiles, x, 0, z);
      push(this.tileInk, x, 0, z);
      const label = this.labels[i];
      label.geometry = this.label(t.label);
      label.position.set(x, TILE_TOP, z);
      label.visible = true;
      if (frame.helper && t.kind === 'target') {
        this.helperGlow.visible = true;
        this.helperGlow.position.set(x, 0, z);
      }
    }

    this.weather.update(clock, cols, rows, reduce);
    this.ambient?.update(clock, cols, rows, reduce);
    for (const p of this.pools) flush(p);
    this.scene.updateMatrixWorld(true);
  }

  /** Count visible draw calls and rendered triangles (matches WebGL render counts). */
  measureFrameStats(): FrameRenderStats {
    let drawCalls = 0, triangles = 0;
    const visit = (o: { visible: boolean; children: unknown[] }) => {
      if (!o.visible) return;
      const m = o as unknown as Mesh;
      if (m.isMesh && m.geometry) {
        const inst = o as unknown as InstancedMesh;
        const count = inst.isInstancedMesh ? inst.count : 1;
        const idx = m.geometry.getIndex(), pos = m.geometry.getAttribute('position');
        const verts = idx ? idx.count : pos ? pos.count : 0;
        if (count > 0 && verts > 0) { drawCalls++; triangles += Math.floor(verts / 3) * count; }
      }
      for (const c of o.children) visit(c as typeof o);
    };
    visit(this.scene as unknown as { visible: boolean; children: unknown[] });
    return { drawCalls, triangles };
  }

  render(renderer: WebGLRenderer): void {
    renderer.render(this.scene, this.camera);
  }

  /** Free every geometry, instanced buffer, rig and material this garden made. */
  dispose(): void {
    this.islander.dispose();
    this.weather.dispose(this.scene);
    this.ambient?.dispose(this.scene);
    this.ambient = null;
    const extra = [...this.owned, ...this.hedgeGeos, ...this.labelCache.values()];
    if (this.garden) extra.push(...this.garden.geos);
    disposeScene(this.scene, extra);
    this.materials.dispose();
    this.owned.length = 0;
    this.labelCache.clear();
    this.pools.length = 0;
    this.garden = null;
  }
}

const smooth = (t: number) => t * t * (3 - 2 * t);
