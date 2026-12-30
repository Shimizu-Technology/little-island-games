/**
 * Tall Order's 3D beach (order p1.09; spec-tall-order "View", "The tower", "Islander", "Performance"; design note order
 * p1.01, sections 3, 5 and 6). It draws the engine's state each frame and owns no rules: the falling fruit, the tray and
 * its bending tower with each order's ribbon, the merged column far down a tall tower, the missed fruit in the sand, the
 * tray's shadow once the camera climbs, and the child's own Islander holding the tray at shoulder height out to the
 * side. The backdrop climbs from the sand and the stand past the palm tops (from about 1 H up) into the clouds (from
 * about 2 H up), and stays a cloud sky above that.
 *
 * - **The camera** looks straight along -z and only ever moves straight up and down (three/view.ts, `cameraPose`).
 * - **What is drawn is what the engine tests.** Fruit, tray and tower stand in the fruit plane (z = 0) at the engine's
 *   places, the bend included. The drawn catch line is the engine's: the top fruit's top, or the tray's.
 * - **The falling-fruit window** (three/window.ts) clips only the fruit's own cloned lit and ink materials, so palms,
 *   clouds and the Islander above the playfield's top still draw. It is off in the end view.
 * - **The Islander** stands behind the fruit plane on one fixed side, so falling fruit always draw in front of them.
 * - **The drawing budget:** each kind of fruit is one instanced pair (lit and ink), the ribbons another, and everything
 *   below the top kept fruit is one merged column. Every resource it replaces is freed, and `dispose` frees the rest.
 * - **The end view** (order p1.10; three/endView.ts) moves the camera down the tower and zooms it out, with the
 *   falling-fruit window off. It zooms out by stepping the camera back with play's own field of view (view.ts,
 *   `endPose`), the sand and sea grow (`sandGrowth`) and are fitted to the view (`fitEndBeach`), and far out the tower's lower
 *   kept fruit are drawn as the column's pieces (FAR_ZOOM, END_FULL) (order p1.19 rework). A tall tower's dip draws one mid-sky veil over the scene, never the scene twice. Rio
 *   stands on a rock beside the stand and the picnic's cloth lies on the sand, both only in the end view, outside the
 *   play envelope; then the Islander carries the tower off to the picnic.
 * - **Home's sky and weather** (order p1.11; three/sky.ts): the sky's tints, lights and the fruit's ink outline, and
 *   the weather falling straight down behind the fruit, the tower and the Islander, all in one more draw. Reduce Motion
 *   removes the rain, snow and leaves and holds the fireflies still.
 * - **The catch feel** (order p1.11; three/feel.ts): an unneeded fruit hopping off the tower top through the fruit's
 *   own clipped materials as the top wobbles.
 * - **The motion between the engine's facts** (order p1.18; three/alive.ts): a caught fruit sinks from where it was
 *   tested into its nestled place and settles; a missed fruit falls on and lands in the sand behind the tray, or out of
 *   the bottom of a climbed view; falling fruit sway; each tower piece leans with the bend; and each order's ribbon is
 *   tied round its last fruit, under the next fruit caught above it.
 * - **The side scenery** (three/edges.ts): on each screen each palm and the stand is drawn whole or moved just past
 *   the screen's edge, never cut into a fragment in play.
 * - **The scenery fits each screen** (order p1.27b; three/scenery.ts): the stand and the first palm are placed for what
 *   the screen really shows, hazed by their depth, so even the narrow upright phone shows the stand and a palm at the
 *   start, the palm tops mid-climb and the clouds above; a band of shallows and a low headland give the sea depth.
 * - **The missed fruit lie apart** (order p1.27b; three/sandRest.ts): each in its own place in the sand, at most
 *   SAND_SHOWN at once, the oldest sinking as one more lands, so they never heap up.
 */
import {
  BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Scene, Vector3,
  type AmbientLight, type BufferAttribute, type DirectionalLight, type HemisphereLight, type Material, type MeshLambertMaterial, type WebGLRenderer,
} from 'three';
import type { Atmosphere } from '../../../../home/atmosphere';
import { buildIslander, type IslanderRig } from '../../../kit3d/islander';
import { createMaterials, type SceneMaterials } from '../../../kit3d/paint';
import { addLights } from '../../../kit3d/scene';
import type { IslanderLook } from '../../../../islander/look';
import { catchLine, cameraBottom } from '../order/camera';
import { MOST_FALLING, SAND_KEPT, type OrderState } from '../order/engine';
import { FRUIT_KINDS, type FruitKind } from '../order/levels';
import { bottomAt } from '../order/plan';
import { KEPT_PIECES, pieceOffsets } from '../order/tower';
import { FRUIT_SIZE, HELPER_TRAY_WIDTH, STEP_HEIGHT, TICKS_PER_SECOND, TRAY_WIDTH } from '../order/tuning';
import {
  cloudGeometry, COLUMN_RIBBON_COLOUR, COLUMN_RIBBON_SCALE, columnGeometry, columnPieceGeometry, crownsGeometry, endBeachTemplate, FRUIT_COLOURS, SAND_FAR, SAND_NEAR, SAND_WIDE, fruitGeometry, fruitWidth, INK, PICNIC_AT, picnicGeometry, ribbonGeometry, ribbonHeight, RIBBON_BELOW, RIO_AT, RIO_ROCK_TOP, rioGeometry, rockGeometry, sandGeometry, SHADOW_HALF, SHADOW_LIFT,
  ribbonSpan, SHADOW_Z, shadowGeometry, standGeometry, trayGeometry, trunksGeometry, weatherGeometry,
} from './pieces';
import { merge } from '../../../kit3d/paint';
import { hazeAt, hazed, PALMS_AT_REST, placeAcross, SCENE_PALMS, shoreTemplate, STAND_REACH, STAND_Z, type Points, type ScenePalm } from './scenery';
import { SAND_SHOWN, SandRest } from './sandRest';
import { edgeShift } from './edges';
import { entryScale, fallTurn, missAt, MissTracker, pieceTilts, SAND_DEPTH, topLift } from './alive';
import { bounceHop, towerWobble } from './feel';
import { SKY_LOOKS, WEATHER_LOOKS, WEATHER_PIECES, weatherPieces, type SkyId, type SkyLook, type WeatherId } from './sky';
import { END_FULL, PICNIC_WALK, type EndScene } from './endView';
import { BEACH_SKY, CAMERA_DISTANCE, cameraPose, CLOUDS_FROM, depthScale, endPose, islanderPlace, MID_SKY, type CameraPose, type ViewFrame } from './view';
import { inkShell } from './ink';
import { fruitWindow } from './window';
import { trayDesignFor, type TrayDesign, type TrayDesignId } from './trayLook';

/**
 * Every fruit a kind may need at once: the kept tower, the one hopping off its top, the most ever falling, the missed
 * ones in the sand and as many again sinking away (MissTracker keeps at most SAND_KEPT sinking).
 */
export const FRUIT_SLOTS = KEPT_PIECES + 1 + MOST_FALLING + SAND_KEPT * 2;
/** The far tower's swap (three/endView.ts): only the top END_FULL kept fruit are drawn whole once an end frame is `far`. */
export { END_FULL, FAR_ZOOM } from './endView';
/** The sand and sea reach past the end view's edges and under its bottom edge by this much, in H. */
export const SAND_MARGIN = 0.5;
/** The most clouds in view at once. */
export const CLOUD_SLOTS = 40;
/** Clouds sit in rows this far apart, from CLOUDS_FROM up, three to a row, this far behind the fruit plane. */
export const CLOUD_ROW = 0.45, CLOUD_DEPTH = -1.6;
/** Rio's one hop as the picnic's cheer begins (none under Reduce Motion): how long it takes, and how high, in H. */
export const RIO_HOP_SECONDS = 0.3, RIO_HOP_HEIGHT = 0.025;
/** Missed fruit lie in the sand this far behind the fruit plane, behind the tray, where the sand is in view (three/alive.ts). */
export const SAND_FRUIT_DEPTH = SAND_DEPTH;
/** At most this many missed fruit lie in the sand at once (three/sandRest.ts); the engine still keeps and counts all. */
export { SAND_SHOWN };
/** The tray's hand: where it holds the tray from under its inner side, in the rig's metres from the spine. */
const HAND_REACH = 0.5, HAND_BELOW = 0.34;
/** A step's length in H as the Islander follows the tray, for the legs' swing. */
const STRIDE = 0.06;

export type OrderSceneFrame = {
  readonly state: OrderState;
  /** The view seam's numbers for this screen (play/framing.ts). */
  readonly framing: ViewFrame;
  readonly reducedMotion: boolean;
  /** Seconds since the last frame that moved play (0 while held). */
  readonly dt: number;
  /** The end view (order p1.10): its camera in place of the engine's, with the falling-fruit window off. */
  readonly end?: OrderEndFrame;
  /** Home's sky and weather (order p1.11). Absent: the day sky, clear. */
  readonly atmosphere?: Atmosphere;
};

/** The end view's frame (three/endView.ts, `endSceneAt`): the camera, the dip, the walk to the picnic and its cheer. */
export type OrderEndFrame = EndScene;

export type OrderFrameStats = { drawCalls: number; triangles: number };

type Pair = { lit: InstancedMesh; ink: InstancedMesh };

const hash01 = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** The sky behind the camera's view: the sky's tint at the sand, turning to its mid-sky tint as the camera climbs into the clouds. */
const sky = new Color(), skyTop = new Color();
export function skyAt(bottom: number, look: Pick<SkyLook, 'beach' | 'mid'>, out: Color) {
  const u = Math.max(0, Math.min(1, (bottom - 0.5) / (CLOUDS_FROM - 0.5)));
  return out.set(look.beach).lerp(skyTop.set(look.mid), u);
}

export class StandWorld {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 0.5, 0.1, 40);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  /** The fruit's own lit and ink materials, cloned from the scene's: only they carry the falling-fruit window. */
  readonly fruitLit: MeshLambertMaterial;
  readonly fruitInk: MeshBasicMaterial;
  /** The falling-fruit window, set each frame from the eased camera. */
  readonly window = new Plane(new Vector3(0, -1, 0), 1);
  islander: IslanderRig;
  /** The Islander's root, placed and scaled by its depth each frame. */
  readonly islanderRoot = new Group();
  readonly tray = new Group();
  readonly fruit: Record<FruitKind, Pair>;
  /** Each kind's reach round its middle, outline included (H): how much room it needs below the window to be whole. */
  private readonly reach: Record<FruitKind, number>;
  readonly ribbons: Pair;
  readonly column: Mesh;
  /** The far tower's column pieces, a fruit's and a ribbon's, coloured each (FAR_ZOOM). */
  readonly farPieces: InstancedMesh;
  readonly shadow: Mesh;
  readonly clouds: InstancedMesh;
  readonly sand: Mesh;
  /** The shallows and the headland, laid across the camera's view (three/scenery.ts): one draw. */
  readonly shore: Mesh;
  private readonly shoreAt: Float32Array;
  private shoreKey = '';
  /** The play beach as built, and the end view's (the template and its vertices as built: u across the view, y, z). */
  private readonly playBeach: BufferGeometry;
  private readonly endBeach: BufferGeometry;
  private readonly endBeachAt: Float32Array;
  readonly stand: Group = new Group();
  readonly palms: Group = new Group();
  /** Rio on a rock beside the stand, and the picnic: drawn only in the end view. */
  readonly rio: Group = new Group();
  readonly rioBird: Group = new Group();
  readonly picnic: Group = new Group();
  /** The dip's mid-sky veil, just in front of the camera: one draw over the scene, shown only while it dips. */
  readonly veil: Mesh;
  /** The sand, sea, palms and stand's own lit material, tinted for the sky; the clouds' own, tinted too. */
  readonly sceneryLit: MeshLambertMaterial;
  /** The far scenery's own (the stand, the palms and the shore): the scenery's, with the sky's haze added (three/sky.ts). */
  readonly farLit: MeshLambertMaterial;
  readonly cloudGlow: MeshBasicMaterial;
  /** Home's weather: every piece in one instanced draw, its geometry the weather's and its colour the sky's. */
  readonly weather: InstancedMesh;
  readonly weatherMat: MeshBasicMaterial;
  /** The sky and weather last drawn. */
  skyId: SkyId = 'day';
  weatherId: WeatherId = 'clear';
  /** Seconds of play drawn so far (0 while held), for the weather. */
  clock = 0;
  /** The camera as last placed. */
  pose: CameraPose = cameraPose({ width: 393, height: 852, H: 639, middle: 196.5, line: 780 }, 0);
  /** The camera's bottom edge last drawn, in H above the tray's line. */
  bottom = 0;
  /** The palms and the stand's sideways place on this screen (three/edges.ts): where they stand, or just past an edge. */
  palmsAt: readonly ScenePalm[] = PALMS_AT_REST;
  standX = 0;
  /** Where the missed fruit lie in the sand, apart (three/sandRest.ts). */
  readonly rests = new SandRest();
  /** The misses being drawn falling on into the sand, and the kept misses sinking away (three/alive.ts). */
  readonly misses = new MissTracker();
  /** How much of each fruit in the air the last play frame drew, by its number (entryScale): what the end fades from. */
  private readonly playEntry = new Map<number, number>();
  /**
   * Taken once as the end view begins (order p1.22 round 2), and dropped in play: the misses still in the air then, by
   * miss number, and each fruit not yet judged's entry scale. Neither is judged again against the end's moving sand,
   * so nothing faded comes back, and nothing hidden or half in view grows. A frame with no end is the one place it is
   * let go of: each new round has a new world (play/Beach.tsx, one per round), and an end never runs back within one
   * (order p1.22 round 4).
   */
  private endLatch: { readonly misses: Set<number>; readonly entry: Map<number, number> } | null = null;

  private readonly extraMaterials: Material[] = [];
  private readonly fixedGeometries: BufferGeometry[] = [];
  private readonly trayPieces: { width: number; lit: Mesh; ink: Mesh }[] = [];
  private columnKey = '';
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly s = new Vector3();
  private readonly tint = new Color();
  private lastRoot: number | null = null;
  private stepPhase = 0;
  private stepping = 0;
  private ground = 0;
  private groundKey = '';
  private trunks: Mesh | null = null;
  private trunksInk: Mesh | null = null;
  private trunkGeometry: BufferGeometry | null = null;
  private trunkInkGeometry: BufferGeometry | null = null;
  private readonly crowns: Mesh;
  private readonly crownsInk: Mesh;
  /** The stand's points (x, z) as it is built, its outline included, for placing it at the screen's edge. */
  private readonly standPoints: (readonly [number, number])[];
  private readonly hemi: HemisphereLight;
  private readonly ambient: AmbientLight;
  private readonly sun: DirectionalLight;

  /** The tray design this beach draws, kept for the round as the look is (three/trayLook.ts). */
  readonly design: TrayDesign;
  /**
   * The shader cache this beach has made ready (`warmUp`): the renderer's `properties`, which three makes anew when the
   * GL context is lost and restored on the same renderer, so a restored context is made ready again.
   */
  private warmed: unknown = null;

  constructor(look: IslanderLook, design: TrayDesignId | TrayDesign = 'island') {
    this.design = typeof design === 'string' ? trayDesignFor(design) : design;
    const m = this.materials;
    // A falling fruit grows in whole through their window's edge (three/alive.ts, `entryScale`), so the plane never cuts one.
    this.fruitLit = m.lit.clone();
    this.fruitInk = m.ink.clone();
    this.fruitLit.clippingPlanes = [this.window];
    this.fruitInk.clippingPlanes = [this.window];
    this.extraMaterials.push(this.fruitLit, this.fruitInk);
    this.scene.background = new Color(BEACH_SKY);
    addLights(this.scene);
    const light = <T>(is: string) => this.scene.children.find(o => (o as unknown as Record<string, boolean>)[is]) as T;
    this.hemi = light<HemisphereLight>('isHemisphereLight');
    this.ambient = light<AmbientLight>('isAmbientLight');
    this.sun = light<DirectionalLight>('isDirectionalLight');
    this.sceneryLit = m.lit.clone();
    this.farLit = m.lit.clone();
    this.cloudGlow = m.glow.clone();
    this.weatherMat = new MeshBasicMaterial({ color: '#FFFFFF' });
    this.extraMaterials.push(this.sceneryLit, this.farLit, this.cloudGlow, this.weatherMat);
    const own = (g: BufferGeometry) => { this.fixedGeometries.push(g); return g; };

    // The beach: sand and sea, the stand, the palms, and the cloud sky above.
    // In the end view the beach is the end camera's own (order p1.22): the template refitted to its view each frame.
    this.playBeach = own(sandGeometry());
    this.endBeach = own(endBeachTemplate());
    this.endBeachAt = Float32Array.from(this.endBeach.getAttribute('position').array as ArrayLike<number>);
    this.sand = new Mesh(this.playBeach, this.sceneryLit);
    this.sand.renderOrder = -2;
    this.scene.add(this.sand);
    const shore = own(shoreTemplate());
    this.shoreAt = Float32Array.from(shore.getAttribute('position').array as ArrayLike<number>);
    this.shore = new Mesh(shore, this.farLit);
    this.shore.renderOrder = -2;
    this.shore.frustumCulled = false;
    this.scene.add(this.shore);
    // The stand, hazed by its depth (three/scenery.ts), so it reads as standing back on the beach.
    const standGeo = own(hazed(standGeometry(), hazeAt(STAND_Z))), standInk = own(inkShell(standGeo, INK));
    this.stand.add(new Mesh(standGeo, this.farLit), new Mesh(standInk, m.ink));
    this.scene.add(this.stand);
    this.standPoints = pointsOf(standInk, STAND_Z);
    // The crowns are built for each screen (placeGround), so their geometry is held only as the meshes' own, as the
    // trunks' is: never in fixedGeometries. The first is the crowns, as the backdrop's tests name it.
    this.crowns = new Mesh(new BufferGeometry(), this.farLit);
    this.crownsInk = new Mesh(new BufferGeometry(), m.ink);
    this.palms.add(this.crowns, this.crownsInk);
    this.scene.add(this.palms);
    this.clouds = new InstancedMesh(own(cloudGeometry()), this.cloudGlow, CLOUD_SLOTS);
    this.clouds.count = 0;
    this.clouds.frustumCulled = false;
    this.scene.add(this.clouds);

    // The fruit: one instanced pair a kind, holding the tower's kept fruit, the falling fruit and the missed ones.
    const pair = (geo: BufferGeometry, slots: number): Pair => {
      const lit = new InstancedMesh(geo, this.fruitLit, slots), ink = new InstancedMesh(own(inkShell(geo, INK)), this.fruitInk, slots);
      for (const i of [lit, ink]) { i.count = 0; i.frustumCulled = false; this.scene.add(i); }
      return { lit, ink };
    };
    this.fruit = Object.fromEntries(FRUIT_KINDS.map(kind => [kind, pair(own(fruitGeometry(kind)), FRUIT_SLOTS)])) as Record<FruitKind, Pair>;
    this.reach = Object.fromEntries(FRUIT_KINDS.map(kind => [kind, fruitReach(kind, this.fruit[kind])])) as Record<FruitKind, number>;
    this.ribbons = pair(own(ribbonGeometry()), KEPT_PIECES);
    // The column's geometry is replaced as the tower grows (placeColumn), so it is held only as the mesh's own: never in
    // fixedGeometries, which would keep a freed geometry and free it twice.
    this.column = new Mesh(new BufferGeometry(), this.fruitLit);
    this.column.visible = false;
    this.column.frustumCulled = false;
    this.scene.add(this.column);
    this.farPieces = new InstancedMesh(own(columnPieceGeometry()), this.fruitLit, KEPT_PIECES * 2);
    // Its colour buffer from the start, so the material is built for coloured instances once.
    this.farPieces.setColorAt(0, new Color('#FFFFFF'));
    this.farPieces.count = 0;
    this.farPieces.frustumCulled = false;
    this.scene.add(this.farPieces);

    // The tray, at both widths, and its shadow for once the camera climbs. The tray is lit as the scenery is, tinted for
    // the sky (white by day and at sunset), so at night its pale weave stays dark enough behind the fruit's light ink.
    for (const width of [TRAY_WIDTH, HELPER_TRAY_WIDTH]) {
      const geo = own(trayGeometry(width, this.design)), lit = new Mesh(geo, this.sceneryLit), ink = new Mesh(own(inkShell(geo, INK)), m.ink);
      this.tray.add(lit, ink);
      this.trayPieces.push({ width, lit, ink });
    }
    this.scene.add(this.tray);
    // A soft oval behind the tower's fruit and the Islander (pieces.ts, SHADOW_Z), drawn where the playfield's bottom is
    // the engine's line (spec: the bottom safe inset plus 0.06 H above the screen's bottom edge). It tests depth and
    // writes none, and draws before the fruit, so the fruit, the tower and the Islander's face always draw over it.
    const shadowMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false, depthTest: true });
    this.extraMaterials.push(shadowMat);
    this.shadow = new Mesh(own(shadowGeometry()), shadowMat);
    this.shadow.visible = false;
    this.shadow.renderOrder = -1;
    this.scene.add(this.shadow);

    // The child's own Islander, with the front face, turned to face the beach, holding the tray out to the side.
    this.islander = this.buildRig(look);
    this.scene.add(this.islanderRoot);

    // The end view's own pieces: Rio on a rock beside the stand, the picnic's cloth, and the dip's veil.
    const rock = own(rockGeometry()), bird = own(rioGeometry()), cloth = own(picnicGeometry());
    const rockInk = own(inkShell(rock, INK)), birdInk = own(inkShell(bird, INK));
    this.rioBird.add(new Mesh(bird, m.lit), new Mesh(birdInk, m.ink));
    this.rioBird.position.y = RIO_ROCK_TOP;
    this.rio.add(new Mesh(rock, m.lit), new Mesh(rockInk, m.ink), this.rioBird);
    this.rio.visible = false;
    this.scene.add(this.rio);
    this.picnic.add(new Mesh(cloth, m.lit), new Mesh(own(inkShell(cloth, INK)), m.ink));
    this.picnic.visible = false;
    this.scene.add(this.picnic);
    const veilMat = new MeshBasicMaterial({ color: MID_SKY, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
    this.extraMaterials.push(veilMat);
    this.veil = new Mesh(own(new PlaneGeometry(1, 1)), veilMat);
    this.veil.visible = false;
    this.veil.renderOrder = 10;
    this.veil.frustumCulled = false;
    this.scene.add(this.veil);

    // Home's weather, behind the fruit, the tower and the Islander. Its geometry follows the weather (applyAtmosphere),
    // so it is held only as the mesh's own, never in fixedGeometries, as the column's is.
    this.weather = new InstancedMesh(new BufferGeometry(), this.weatherMat, WEATHER_PIECES);
    this.weather.count = 0;
    this.weather.visible = false;
    this.weather.frustumCulled = false;
    this.scene.add(this.weather);
    this.applyAtmosphere(undefined, true);
  }

  /** Home's sky and weather: the lights, tints, ink and veil for the sky, and the weather's piece and colour. */
  private applyAtmosphere(a: Atmosphere | undefined, force = false) {
    const skyId = a?.timeOfDay ?? 'day', weatherId = a?.weather ?? 'clear';
    if (force || skyId !== this.skyId) {
      const L = SKY_LOOKS[skyId];
      this.hemi.color.set(L.hemi.sky);
      this.hemi.groundColor.set(L.hemi.ground);
      this.hemi.intensity = L.hemi.intensity;
      this.ambient.intensity = L.ambient;
      this.sun.color.set(L.sun.color);
      this.sun.intensity = L.sun.intensity;
      this.sceneryLit.color.set(L.scenery);
      this.farLit.color.set(L.scenery);
      this.farLit.emissive.set(L.haze);
      this.cloudGlow.color.set(L.cloud);
      this.fruitInk.color.set(L.ink);
      (this.veil.material as MeshBasicMaterial).color.set(L.mid);
      this.skyId = skyId;
    }
    if (weatherId !== this.weatherId) {
      // The piece it replaces is freed here, once.
      const old = this.weather.geometry;
      this.weather.geometry = weatherId === 'clear' ? new BufferGeometry() : weatherGeometry(weatherId);
      // Clear weather draws nothing, so its empty piece is never drawn: no shader of its own (warmUp).
      this.weather.visible = weatherId !== 'clear';
      old.dispose();
      this.weatherId = weatherId;
    }
    if (weatherId !== 'clear') this.weatherMat.color.set(WEATHER_LOOKS[weatherId].colour[skyId]);
  }

  private buildRig(look: IslanderLook): IslanderRig {
    const rig = buildIslander(look, { face: true, materials: this.materials });
    rig.root.rotation.y = Math.PI;
    this.islanderRoot.add(rig.root);
    this.islander = rig;
    this.holdTray();
    return rig;
  }

  /** A new look: frees only the old rig's own geometry and builds the new one in its place. */
  setLook(look: IslanderLook): void {
    this.islanderRoot.remove(this.islander.root);
    this.islander.dispose();
    this.buildRig(look);
  }

  /**
   * The tray arm's pose: the hand under the tray's inner side at shoulder height, the elbow down. The Islander stands
   * on the tray's right, turned to face the camera, so the rig's right arm (its +x) reaches toward the tray.
   */
  private holdTray() {
    const r = this.islander, sx = r.armR.position.x, sy = r.armR.position.y;
    const tx = HAND_REACH, ty = sy - HAND_BELOW, a = 0.25, b = 0.28;
    const dx = tx - sx, dy = ty - sy, d = Math.min(a + b - 1e-3, Math.hypot(dx, dy));
    const phi = Math.atan2(dy, dx), at = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
    const upper = phi - at, ex = sx + a * Math.cos(upper), ey = sy + a * Math.sin(upper), fore = Math.atan2(ty - ey, tx - ex);
    // A joint hangs along -y; turning it by θ about z points it at angle θ - 90° from +x.
    r.armR.rotation.set(0, 0, upper + Math.PI / 2);
    r.foreR.rotation.set(0, 0, fore - upper);
    r.armL.rotation.set(0, 0, -0.14);
    r.foreL.rotation.set(0, 0, -0.1);
  }

  /** The sand's height: under the Islander's feet as they stand at the start of the round on this screen. */
  private placeGround(f: ViewFrame) {
    const key = `${f.width}|${f.height}|${f.H}|${f.middle}|${f.line}`;
    if (key === this.groundKey) return;
    this.groundKey = key;
    const pose = cameraPose(f, 0);
    this.ground = islanderPlace(pose, 0).y;
    this.sand.position.y = this.ground;
    // Each palm and the stand, placed for what this screen shows (three/scenery.ts): drawn whole on it, or moved just
    // past its edge, never a fragment (three/edges.ts).
    const half = f.width / f.H / 2;
    this.standX = placeAcross(this.standPoints, pose.x, half, -1, STAND_REACH);
    this.stand.position.set(this.standX, this.ground, STAND_Z);
    const palmsAt = SCENE_PALMS.map((p): ScenePalm => {
      const at = { x: 'x' in p ? p.x : 0, z: p.z, top: p.top, lean: p.lean };
      if ('x' in p) return { ...at, x: at.x + edgeShift(palmPoints(at), pose.x, half, at.x < 0 ? -1 : 1) };
      return { ...at, x: placeAcross(palmPoints(at), pose.x, half, p.side, p.reach, half >= p.from) };
    });
    if (!this.crowns.geometry.getAttribute('position') || palmsAt.some((p, i) => p.x !== this.palmsAt[i].x)) {
      const crowns = crownsOf(palmsAt), oldCrowns = this.crowns.geometry, oldInk = this.crownsInk.geometry;
      this.crowns.geometry = crowns;
      this.crownsInk.geometry = inkShell(crowns, INK);
      oldCrowns.dispose(); oldInk.dispose();
    }
    this.palmsAt = palmsAt;
    // The trunks reach down to this screen's sand.
    if (this.trunks && this.trunksInk) { this.palms.remove(this.trunks, this.trunksInk); this.trunkGeometry?.dispose(); this.trunkInkGeometry?.dispose(); }
    this.trunkGeometry = merge(this.palmsAt.map(p => hazed(trunksGeometry(this.ground, [p]), hazeAt(p.z))));
    this.trunkInkGeometry = inkShell(this.trunkGeometry, INK);
    this.trunks = new Mesh(this.trunkGeometry, this.farLit);
    this.trunksInk = new Mesh(this.trunkInkGeometry, this.materials.ink);
    this.palms.add(this.trunks, this.trunksInk);
  }

  update(frame: OrderSceneFrame): void {
    const { state: s, framing: f0, reducedMotion: rm, end } = frame;
    this.applyAtmosphere(frame.atmosphere);
    this.clock += Math.max(0, frame.dt);
    this.placeGround(f0);
    // The end view zooms out about the tray's line: the playfield then shows `zoom` H, its line where it always is.
    const f: ViewFrame = end && end.zoom !== 1 ? { ...f0, H: f0.H / end.zoom } : f0;
    const cam = end ? end.bottomH : cameraBottom(s.camera, s.height, s.tick, s.tune.easeTicks);
    this.bottom = cam;
    // Zoomed out, the camera steps back with play's own field of view (view.ts, endPose), never a wider one.
    // It also moves sideways as it zooms out (endView.ts, `x`), so the tower, the tray and the Islander end in view.
    const pose = (this.pose = end && (end.zoom !== 1 || end.x !== 0) ? endPose(f0, cam, end.zoom, end.x) : cameraPose(f0, cam));
    const c = this.camera, back = pose.z / CAMERA_DISTANCE;
    c.position.set(pose.x, pose.y, pose.z);
    c.quaternion.identity();
    c.fov = pose.fov;
    c.aspect = pose.aspect;
    c.near = 0.1 * back;
    // The far plane steps back with the camera (40 H in play), so the grown sand and sea are never cut off.
    c.far = 40 * back;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);

    // The window: through the camera and the playfield's top edge, on the fruit's own materials, and off in the end view.
    const w = fruitWindow(pose, cam);
    this.window.normal.set(w.normal[0], w.normal[1], w.normal[2]);
    this.window.constant = w.constant;
    const clip = end === undefined ? [this.window] : [];
    if (this.fruitLit.clippingPlanes?.length !== clip.length) { this.fruitLit.clippingPlanes = clip; this.fruitInk.clippingPlanes = [...clip]; }

    (this.scene.background as Color).copy(skyAt(cam, SKY_LOOKS[this.skyId], sky));

    // The tray and the Islander holding it; at the end the Islander carries the tower off toward the picnic.
    const walk = end ? PICNIC_WALK * end.walk : 0, tray = s.tray.x + walk, width = s.helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH;
    this.tray.position.set(tray, 0, 0);
    for (const p of this.trayPieces) p.lit.visible = p.ink.visible = p.width === width;
    this.placeIslander(pose, tray, frame.dt, rm);

    // Once the camera climbs in play, the tray's shadow at the playfield's bottom shows where the tray is.
    this.shadow.visible = cam > 0 && !end;
    // Behind the fruit plane, placed and sized so it is drawn exactly where it would be in the fruit plane.
    const k = depthScale(SHADOW_Z, pose.z);
    this.shadow.position.set(pose.x + (tray - pose.x) / k, pose.y + (cam + SHADOW_LIFT + SHADOW_HALF - pose.y) / k, SHADOW_Z);
    this.shadow.scale.set(width / k, 1 / k, 1);

    this.placeEnd(pose, end, rm);
    this.placeFruit(s, rm, pose, f, walk, end);
    this.placeColumn(s, walk);
    this.placeClouds(pose, f, end !== undefined);
    this.placeWeather(pose, f, rm);
  }

  /** Home's weather over the camera's whole view, falling straight down; none of the rain, snow or leaves under Reduce Motion. */
  private placeWeather(pose: CameraPose, f: ViewFrame, rm: boolean) {
    const pieces = weatherPieces(this.weatherId, this.clock, pose, f, rm);
    pieces.forEach((p, i) => {
      this.q.setFromAxisAngle(this.v.set(0, 0, 1), p.turn);
      this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.s.set(p.scale, p.scale, 1));
      this.weather.setMatrixAt(i, this.m);
    });
    this.weather.count = pieces.length;
    this.weather.instanceMatrix.needsUpdate = true;
  }

  /**
   * The end view's beach: the sand, the stand, the palms, Rio's rock and the picnic follow the Islander's feet as the
   * camera moves (the Islander is drawn as if in the fruit plane, so their root moves with the camera). Rio hops once as
   * the picnic's cheer begins, never under Reduce Motion. The veil dips the picture to the mid-sky tint.
   */
  private placeEnd(pose: CameraPose, end: OrderEndFrame | undefined, rm: boolean) {
    const lift = end ? islanderPlace(pose, 0).y - this.ground : 0;
    this.sand.position.y = this.ground + lift;
    const grow = end ? sandGrowth(pose, this.sand.position.y) : 1;
    // Play keeps the beach as built. The end view draws its own, fitted to the end camera's view at every depth, so no
    // part of it lies far past the screen, where the iOS Simulator's GL dropped the triangles at the screen's bottom-left
    // (order p1.22; the 40 H plane reached dozens of view widths out once the camera stepped back).
    if (end) {
      fitEndBeach(this.endBeach, this.endBeachAt, pose, grow);
      this.sand.geometry = this.endBeach;
      this.sand.scale.set(1, 1, grow);
    } else {
      this.sand.geometry = this.playBeach;
      this.sand.scale.set(1, 1, 1);
    }
    this.sand.frustumCulled = !end;
    // The shore lies across the camera's view at the sand's depths (three/scenery.ts): fitted again only as the view
    // changes, so in play once per screen.
    const key = `${pose.x}|${pose.z}|${pose.fov}|${pose.aspect}|${grow}`;
    if (key !== this.shoreKey) { this.shoreKey = key; fitEndBeach(this.shore.geometry, this.shoreAt, pose, grow); }
    this.shore.position.y = this.sand.position.y;
    this.shore.scale.set(1, 1, grow);
    this.stand.position.set(this.standX, this.ground + lift, STAND_Z);
    this.palms.position.y = lift;
    this.rio.visible = this.picnic.visible = end !== undefined;
    // Rio and the rock are drawn as the end view drew them up close: the camera steps back as the end zooms out (view.ts,
    // endPose), so they are moved and sized to stand where, and as large as, that nearer camera saw them.
    // About the camera's place before its sideways move (order p1.21), so the rock stays put on the sand as it moves.
    const keep = depthScale(RIO_AT[1]) / depthScale(RIO_AT[1], pose.z), from = pose.x - (end?.x ?? 0);
    this.rio.position.set(from + (RIO_AT[0] - from) * keep, this.ground + lift, RIO_AT[1]);
    this.rio.scale.setScalar(keep);
    this.picnic.position.set(PICNIC_AT[0], this.ground + lift, PICNIC_AT[1]);
    const hop = end && !rm && end.cheer >= 0 && end.cheer < RIO_HOP_SECONDS ? Math.sin((end.cheer / RIO_HOP_SECONDS) * Math.PI) * RIO_HOP_HEIGHT : 0;
    this.rioBird.position.y = RIO_ROCK_TOP + hop;
    const dip = end?.dip ?? 0, veil = this.veil, mat = veil.material as MeshBasicMaterial;
    veil.visible = dip > 0;
    mat.opacity = dip;
    // Just in front of the camera, covering its whole view with a margin.
    const near = 0.5 * (pose.z / CAMERA_DISTANCE), high = 2 * near * Math.tan((pose.fov * Math.PI) / 360) * 1.2;
    veil.position.set(pose.x, pose.y, pose.z - near);
    veil.scale.set(high * pose.aspect, high, 1);
  }

  /** The Islander, on the tray's fixed side, drawn as if in the fruit plane, stepping as they follow the tray. */
  private placeIslander(pose: CameraPose, tray: number, dt: number, rm: boolean) {
    const at = islanderPlace(pose, tray), root = this.islanderRoot;
    root.position.set(at.x, at.y, at.z);
    root.scale.setScalar(at.scale);
    const moved = this.lastRoot === null ? 0 : Math.abs(tray - this.lastRoot);
    this.lastRoot = tray;
    this.stepPhase += (moved / STRIDE) * Math.PI;
    // The legs swing while the tray moves and settle when it stops. Under Reduce Motion the Islander glides, legs still.
    const target = rm ? 0 : Math.min(1, moved / Math.max(dt, 1e-3) / 0.6);
    this.stepping += (target - this.stepping) * Math.min(1, dt * 12);
    if (rm) this.stepping = 0;
    const swing = Math.sin(this.stepPhase) * 0.38 * this.stepping, r = this.islander;
    r.thighL.rotation.x = swing;
    r.thighR.rotation.x = -swing;
    r.shinL.rotation.x = Math.max(0, -swing) * 0.8;
    r.shinR.rotation.x = Math.max(0, swing) * 0.8;
    r.body.position.y = Math.abs(Math.sin(this.stepPhase)) * 0.015 * this.stepping;
  }

  private placeFruit(s: OrderState, rm: boolean, pose: CameraPose, f: ViewFrame, walk: number, end: OrderEndFrame | undefined) {
    const ended = end !== undefined, farTower = end?.far ?? false;
    // Kept tower fruit and ribbons out of the camera's view are left out of the frame; everything in view is drawn.
    const half = f.height / f.H / 2 + FRUIT_SIZE * 2, seen = (y: number) => y >= pose.y - half && y <= pose.y + half;
    const counts = Object.fromEntries(FRUIT_KINDS.map(k => [k, 0])) as Record<FruitKind, number>;
    const put = (kind: FruitKind, x: number, y: number, z: number, turn = 0, scale = 1) => {
      const pair = this.fruit[kind], i = counts[kind];
      if (i >= FRUIT_SLOTS) return;
      if (turn) this.q.setFromAxisAngle(this.v.set(0, 0, 1), turn); else this.q.identity();
      this.m.compose(this.v.set(x, y, z), this.q, this.s.set(scale, scale, scale));
      pair.lit.setMatrixAt(i, this.m);
      pair.ink.setMatrixAt(i, this.m);
      counts[kind] = i + 1;
    };
    const r = FRUIT_SIZE / 2;
    // The tower's kept fruit, each at its bent place and turned to the bend's slope through it. The top one sinks from
    // where it was caught into its nestled place as it settles (three/alive.ts; drawing only). The engine stops on the
    // round's last tick, so in the end view the settle and the top's wobble carry on by the end's own clock (order
    // p1.21): a round that ended just after a catch never leaves its top fruit hanging above the tower and to one side.
    const trayX = s.tray.x + walk, tick = end ? s.tick + Math.round(end.t * TICKS_PER_SECOND) : s.tick;
    const bent = pieceOffsets(s.bend, tick, s.tray.x), kept = bent.length, straight = s.height - kept, base = s.height - s.tower.length;
    const tilts = pieceTilts(s.bend.lean), lift = topLift(s.bend.settle, tick, rm);
    const bounced = s.free?.bounce ?? null, wobble = towerWobble(s.height, bounced, tick);
    // A far end frame (endView.ts, `far`) draws the kept fruit below the top END_FULL as the column's pieces.
    const farBelow = ended && farTower ? Math.max(0, kept - END_FULL) : 0, far = this.farPieces;
    let pieces = 0;
    const piece = (x: number, y: number, turn: number, colour: string, wide = 1, high = 1) => {
      this.q.setFromAxisAngle(this.v.set(0, 0, 1), turn);
      this.m.compose(this.v.set(x, y, 0), this.q, this.s.set(wide, high, wide));
      far.setMatrixAt(pieces, this.m);
      far.setColorAt(pieces, this.tint.set(colour));
      pieces++;
    };
    for (let k = 0; k < kept; k++) {
      const i = straight + k, kind = s.tower[i - base], top = i === s.height - 1;
      const y = (i + 1) * STEP_HEIGHT - r + (top ? lift : 0);
      if (!kind || !seen(y)) continue;
      if (k < farBelow) piece(trayX + bent[k], i * STEP_HEIGHT, tilts[k], FRUIT_COLOURS[kind]);
      else put(kind, trayX + bent[k] + (top ? wobble : 0), y, 0, tilts[k]);
    }
    // An unneeded fruit hops off the tower top and away, drawn with the fruit's own clipped materials (drawing only).
    const hop = ended ? null : bounceHop(bounced, s.tick);
    if (hop && bounced) put(bounced.kind, hop.x, hop.y, 0);
    // The falling fruit, straight down at the engine's places, swaying a little and upright by the catch line. Each
    // grows in whole about its bottom as it comes through the window's edge, never cut by it. A round finished with
    // fruit in the air leaves them out of its end view: only the tower goes to the picnic. Each fades away where it
    // was as the end begins (order p1.22, endFade), with no window: the end view has none.
    // The missed fruit: each falls on from where the engine let go of it and lands in its own place in the sand behind
    // the tray (three/sandRest.ts), then lies there; once SAND_SHOWN lie there, the oldest sinks into the sand as one
    // more lands. The engine still keeps and counts every miss.
    this.misses.update(s, this.clock);
    this.rests.update(s.missed, s.sand, s.tick, this.clock);
    const sandY = this.sand.position.y, first = s.missed - s.sand.length;
    const restY = (kind: FruitKind) => sandY + (rm ? FRUIT_SIZE : fruitWidth(kind)) / 2 * 0.85;
    const lying = (x: number, lie: number) => (Math.PI / 2) * (x >= 0 ? 1 : -1) * lie;
    // As the end view begins, the fruit still in the air are taken once (endLatch): the misses still falling on (a
    // flight is let go of on the frame it lands, so every one left was in the air on the last play frame), and the
    // fruit not yet judged at the size the last play frame drew them.
    if (!end) this.endLatch = null;
    else if (!this.endLatch) {
      const misses = new Set<number>();
      s.sand.forEach((_, j) => { if (this.misses.flightOf(first + j)) misses.add(first + j); });
      this.endLatch = { misses, entry: new Map(this.playEntry) };
    }
    const latch = this.endLatch;
    const line = catchLine(s.height), w = this.window, fade = end ? endFade(end.t) : 1;
    if (!end) this.playEntry.clear();
    if (fade > 0) for (const fr of s.fruit) {
      const b = bottomAt(fr.from, fr.at, s.tick, fr.fall);
      const grow = latch ? latch.entry.get(fr.n) ?? 0 : entryScale(w.normal.x * fr.x + w.normal.y * b + w.constant, w.normal.y, this.reach[fr.kind]);
      if (!end) this.playEntry.set(fr.n, grow);
      if (grow > 0) put(fr.kind, fr.x, b + r * grow, 0, fallTurn(fr.n, s.tick, b - line, rm), grow * fade);
    }
    // A miss still in the air as the round ended fades away where it is as the end begins (order p1.22): the end
    // picture never holds a fruit in the air, however far it had to fall, and once faded it is never drawn again in
    // this end view, even where it would have landed. The engine counted it missed already.
    s.sand.forEach((fr, j) => {
      const flight = this.misses.flightOf(first + j), rest = this.rests.restOf(first + j, this.clock);
      const at = flight ? missAt(flight, this.clock - flight.clock, restY(fr.kind), rm) : null;
      // It drifts from where it fell to its own place as it falls back onto the sand.
      const x = at ? fr.x + ((rest?.x ?? fr.x) - fr.x) * Math.min(1, at.z / SAND_DEPTH) : rest?.x ?? fr.x;
      if (latch && latch.misses.has(first + j)) {
        if (fade > 0) put(fr.kind, x, at ? at.y : restY(fr.kind), at ? at.z : SAND_DEPTH, lying(x, at ? at.lie : rm ? 0 : 1), fade);
        return;
      }
      if (at && at.landed) this.misses.landed(first + j);
      if (at && !at.landed) put(fr.kind, x, at.y, at.z, lying(x, at.lie));
      // Lying in its place, or sinking away from it once newer misses push it out of the shown few.
      else if (rest && rest.sunk < 1) put(fr.kind, x, restY(fr.kind) - rest.sunk * r, SAND_DEPTH, lying(x, rm ? 0 : 1), 1 - rest.sunk);
    });
    for (const l of this.rests.leaving(this.clock)) if (l.sunk < 1) put(l.kind, l.x, restY(l.kind) - l.sunk * r, SAND_DEPTH, lying(l.x, rm ? 0 : 1), 1 - l.sunk);
    for (const kind of FRUIT_KINDS) {
      const p = this.fruit[kind];
      p.lit.count = p.ink.count = counts[kind];
      p.lit.instanceMatrix.needsUpdate = p.ink.instanceMatrix.needsUpdate = true;
    }
    // Each order's leaf ribbon, tied round the order's last fruit just under its middle (pieces.ts, ribbonHeight), so it
    // stays under the next fruit caught above it, and turned with that fruit. It is drawn just wider than that fruit
    // (ribbonSpan), and sinks with it as it settles.
    let n = 0;
    for (const h of s.ribbons) {
      const round = h - 1, k = round - straight;
      if (k < 0 || k >= kept || n >= KEPT_PIECES) continue;
      const kind = s.tower[round - base], turn = tilts[k], y = ribbonHeight(h) + RIBBON_BELOW + (round === s.height - 1 ? lift : 0);
      if (!seen(y)) continue;
      if (k < farBelow) { piece(trayX + bent[k], ribbonHeight(h) - 0.006, turn, COLUMN_RIBBON_COLOUR, COLUMN_RIBBON_SCALE.wide, COLUMN_RIBBON_SCALE.high); continue; }
      this.q.setFromAxisAngle(this.v.set(0, 0, 1), turn);
      this.m.compose(this.v.set(trayX + bent[k] + (round === s.height - 1 ? wobble : 0) + RIBBON_BELOW * Math.sin(turn), y - RIBBON_BELOW * Math.cos(turn), 0), this.q, this.s.set(kind ? ribbonSpan(kind) : 1, 1, 1));
      this.ribbons.lit.setMatrixAt(n, this.m);
      this.ribbons.ink.setMatrixAt(n, this.m);
      n++;
    }
    this.ribbons.lit.count = this.ribbons.ink.count = n;
    this.ribbons.lit.instanceMatrix.needsUpdate = this.ribbons.ink.instanceMatrix.needsUpdate = true;
    far.count = pieces;
    far.instanceMatrix.needsUpdate = true;
    if (far.instanceColor) far.instanceColor.needsUpdate = true;
  }

  /** Below the top kept fruit the tower stands straight on the tray, drawn as one merged column with its ribbon bands. */
  private placeColumn(s: OrderState, walk: number) {
    const merged = Math.max(0, s.height - KEPT_PIECES), base = s.height - s.tower.length;
    const below = s.ribbons.filter(r => r <= merged);
    const key = `${merged}|${base}|${below.join(',')}`;
    if (key !== this.columnKey) {
      this.columnKey = key;
      const kinds: (FruitKind | null)[] = [];
      for (let j = 0; j < merged; j++) kinds.push(j >= base ? s.tower[j - base] : null);
      this.column.geometry.dispose();
      this.column.geometry = merged > 0 ? columnGeometry(kinds, below) : new BufferGeometry();
    }
    this.column.visible = merged > 0;
    this.column.position.set(s.tray.x + walk, 0, 0);
  }

  /**
   * Clouds from CLOUDS_FROM up, three to a row, as far up as the camera sees: a cloud sky however high the tower goes.
   * In the end view they start above the sea's far edge as the camera sees it (`cloudFloor`), never over the sand.
   */
  private placeClouds(pose: CameraPose, f: ViewFrame, end: boolean) {
    const half = (f.height / f.H / 2) * ((pose.z - CLOUD_DEPTH) / pose.z) + 0.2;
    const floor = end ? cloudFloor(pose, this.sand.position.y, SAND_FAR * this.sand.scale.z) : CLOUDS_FROM;
    const lo = Math.max(0, Math.floor((pose.y - half - CLOUDS_FROM) / CLOUD_ROW), Math.ceil((floor - CLOUDS_FROM) / CLOUD_ROW)), hi = Math.floor((pose.y + half - CLOUDS_FROM) / CLOUD_ROW);
    const view = (f.width / f.H / 2) * ((pose.z - CLOUD_DEPTH) / pose.z), wide = view + 0.3;
    let n = 0;
    for (let row = lo; row <= hi && n < CLOUD_SLOTS; row++) {
      for (let k = 0; k < 3 && n < CLOUD_SLOTS; k++) {
        // The first of each row inside the view's middle, so every row shows a cloud even on a narrow screen (order p1.27b).
        const x = pose.x + (hash01(row * 3 + k) * 2 - 1) * (k === 0 ? view * 0.6 : Math.max(wide, 0.8)), y = CLOUDS_FROM + row * CLOUD_ROW + hash01(row * 7 + k + 11) * CLOUD_ROW * 0.6;
        const scale = 0.8 + hash01(row * 5 + k + 3) * 0.6;
        this.m.compose(this.v.set(x, y, CLOUD_DEPTH - hash01(row + k * 13) * 0.3), this.q.identity(), this.s.set(scale * 1.3, scale, scale));
        this.clouds.setMatrixAt(n++, this.m);
      }
    }
    this.clouds.count = n;
    this.clouds.instanceMatrix.needsUpdate = true;
  }

  render(renderer: WebGLRenderer): void {
    // The window is set on the fruit's own materials, which three clips only with local clipping on.
    renderer.localClippingEnabled = true;
    if (this.warmed !== (renderer.properties ?? renderer)) this.warmUp(renderer);
    renderer.render(this.scene, this.camera);
  }

  /**
   * Every shader this beach can ever draw with, made ready before the first frame is drawn (order p1.24). On iOS, expo-gl
   * queues GL calls for its GL thread, and a call that must answer (three asks whether a shader linked, and where its
   * uniforms are, the first time it draws with it) sends the queue there at once. When the GL thread is behind, that
   * send can put the frame on screen as it stands: cleared to the sky, with nothing drawn yet. Made ready in the first
   * frame, which the round's cover hides, no later frame asks anything: not the first falling fruit, the column, the
   * weather or Helper's tray in play, and not the end view's fruit without their window, its Rio, picnic, veil or far
   * tower. So no frame is ever shown part-drawn, at the round's start or as the end view begins.
   */
  private warmUp(renderer: WebGLRenderer) {
    this.warmed = renderer.properties ?? renderer;
    // A renderer with no shader cache to fill (a drawing stand-in) has nothing to make ready.
    if (typeof renderer.compile !== 'function' || !renderer.properties) return;
    const window = this.fruitLit.clippingPlanes ?? [];
    // The column and the weather may start empty; a shader depends on a geometry's attributes (its normals, say), so
    // each is made ready with a stand-in built the way its real geometry is, then given back. An empty column is never
    // drawn, nor is clear weather's (both hidden), so their empty geometries need no shader of their own.
    const column = this.column.geometry, weather = this.weather.geometry;
    const stand = [columnGeometry(['mango'], []), weatherGeometry('rain')] as const;
    this.column.geometry = stand[0];
    this.weather.geometry = stand[1];
    // The fruit draw with their window in play and without it in the end view: a shader each way.
    for (const planes of [[this.window], []]) {
      this.fruitLit.clippingPlanes = planes;
      this.fruitInk.clippingPlanes = [...planes];
      renderer.compile(this.scene, this.camera);
    }
    this.fruitLit.clippingPlanes = window;
    this.fruitInk.clippingPlanes = [...window];
    this.column.geometry = column;
    this.weather.geometry = weather;
    // compile() links each shader; three asks the GL about it only on its first draw. Ask now, in this frame.
    const materials = new Set<Material>();
    this.scene.traverse(o => { const m = (o as Mesh).material; if (m) for (const one of Array.isArray(m) ? m : [m]) materials.add(one); });
    for (const m of materials) {
      const programs = (renderer.properties.get(m) as { programs?: Map<string, { getUniforms(): unknown; getAttributes(): unknown }> }).programs;
      for (const program of programs?.values() ?? []) { program.getUniforms(); program.getAttributes(); }
    }
    for (const g of stand) g.dispose();
  }

  /** Draw calls and triangles this frame would cost, read from the scene graph (as Beach Ball counts them). */
  measureFrameStats(): OrderFrameStats {
    let drawCalls = 0, triangles = 0;
    this.scene.traverseVisible(o => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const inst = o as InstancedMesh, n = inst.isInstancedMesh ? inst.count : 1;
      if (n <= 0) return;
      const idx = m.geometry.getIndex(), pos = m.geometry.getAttribute('position');
      const count = Math.min(idx ? idx.count : pos ? pos.count : 0, m.geometry.drawRange.count);
      if (count <= 0) return;
      drawCalls += 1;
      triangles += Math.floor(count / 3) * n;
    });
    return { drawCalls, triangles };
  }

  /** Geometries and materials this world owns, in or out of the scene graph (for the disposal checks). */
  ownedResources(): { geometries: BufferGeometry[]; materials: Material[] } {
    const m = this.materials;
    return {
      geometries: [...this.fixedGeometries, this.column.geometry, this.weather.geometry, this.crowns.geometry, this.crownsInk.geometry, ...(this.trunkGeometry ? [this.trunkGeometry] : []), ...(this.trunkInkGeometry ? [this.trunkInkGeometry] : [])],
      materials: [...this.extraMaterials, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow],
    };
  }

  /** Frees every geometry, instance buffer and material, each exactly once. The Islander frees only its own geometry. */
  dispose(): void {
    // Its shaders go with its materials: a beach drawn again after this would make them ready again.
    this.warmed = null;
    const rigOwn = new Set<BufferGeometry>();
    this.islander.root.traverse(o => { const m = o as Mesh; if (m.isMesh) rigOwn.add(m.geometry); });
    this.islander.dispose();
    const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(), instanced = new Set<InstancedMesh>();
    this.scene.traverse(o => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      geometries.add(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
      if ((o as InstancedMesh).isInstancedMesh) instanced.add(o as InstancedMesh);
    });
    const own = this.ownedResources();
    for (const g of own.geometries) geometries.add(g);
    for (const mat of own.materials) materials.add(mat);
    for (const g of rigOwn) geometries.delete(g);
    for (const i of instanced) i.dispose();
    for (const g of geometries) g.dispose();
    for (const mat of materials) mat.dispose();
    this.fixedGeometries.length = 0;
    this.trunkGeometry = this.trunkInkGeometry = null;
  }
}

/**
 * A kind's reach: the radius round its middle that holds all of it, its outline included. The same on every beach,
 * so worked out once (a new round's beach is built at once on Replay).
 */
const reachCache = new Map<FruitKind, number>();
function fruitReach(kind: FruitKind, pair: Pair): number {
  const known = reachCache.get(kind);
  if (known !== undefined) return known;
  let most = 0;
  for (const g of [pair.lit.geometry, pair.ink.geometry]) {
    const at = g.getAttribute('position');
    for (let i = 0; i < at.count; i++) most = Math.max(most, Math.hypot(at.getX(i), at.getY(i), at.getZ(i)));
  }
  reachCache.set(kind, most);
  return most;
}

/** A geometry's points as (x, z), moved `z` back: for placing a piece at the screen's edge (three/edges.ts). */
function pointsOf(g: BufferGeometry, z: number): (readonly [number, number])[] {
  const p = g.getAttribute('position'), out: (readonly [number, number])[] = [];
  for (let i = 0; i < p.count; i++) out.push([p.getX(i), p.getZ(i) + z]);
  return out;
}

/**
 * A palm's points as (x, z) where it stands, for placing it on the screen: its crown's, widened by the outline, and its
 * trunk's along its lean from the sand to the crown, as wide as its widest ring. The same on every screen, so worked
 * out once for each palm.
 */
const palmCache = new Map<string, Points>();
function palmPoints(p: ScenePalm): Points {
  const key = `${p.x}|${p.z}|${p.top}|${p.lean}`, known = palmCache.get(key);
  if (known) return known;
  const crown = crownsGeometry([p]), out: (readonly [number, number])[] = [], wide = 0.032 + INK;
  for (const [x, z] of pointsOf(crown, 0)) out.push([x - INK, z], [x + INK, z]);
  crown.dispose();
  for (let k = 0; k <= 8; k++) { const u = k / 8, x = p.x + p.lean * u * u; out.push([x - wide, p.z - wide], [x + wide, p.z + wide]); }
  palmCache.set(key, out);
  return out;
}
/** Every palm's crown, each hazed by its depth (three/scenery.ts), merged into one geometry. */
function crownsOf(palms: readonly ScenePalm[]): BufferGeometry {
  return merge(palms.map(p => hazed(crownsGeometry([p]), hazeAt(p.z))));
}

/** A cloud's lowest point below its middle, at scale 1 (pieces.ts, cloudGeometry); clouds are drawn at up to 1.4. */
export const CLOUD_LOW = 0.12;
/**
 * The lowest a cloud row may start in the end view: high enough that every cloud, at its depth (CLOUD_DEPTH, up to
 * 0.3 further back) and its largest, is drawn above the sea's far edge (at depth `farZ`, on the sand at `ground`).
 * Seen from a camera high above the beach the far sea stands higher on screen than a low cloud nearer the camera.
 */
export function cloudFloor(pose: CameraPose, ground: number, farZ: number): number {
  // Looking down on the beach, a cloud at a given height is drawn lowest when it is nearest the camera; looking up at
  // it (the camera under the sand's height, never in the end view), when it is furthest.
  const z = ground <= pose.y ? CLOUD_DEPTH : CLOUD_DEPTH - 0.3;
  return Math.max(CLOUDS_FROM, pose.y + ((ground - pose.y) * (pose.z - z)) / (pose.z - farZ) + CLOUD_LOW * 1.4);
}

/** Fruit still in the air as the round ends fade away over this long, in seconds, as the end view begins (order p1.22). */
export const END_FADE_SECONDS = 0.3;
/**
 * How much of a fruit still in the air as the round ended is drawn, `t` seconds into the end: from whole to none over
 * END_FADE_SECONDS, easing in and out. Each fades by shrinking about its middle where it is, under Reduce Motion as well:
 * the fruit share one solid material, and nothing travels.
 */
export function endFade(t: number): number {
  const u = Math.min(1, Math.max(0, t / END_FADE_SECONDS));
  return 1 - u * u * (3 - 2 * u);
}

/** The end view's beach reaches this far past each side of the view, as a share of the view's width there. */
export const BEACH_EDGE = 0.02;

/**
 * Fits the end view's beach to the camera (order p1.22): each vertex of the template (pieces.ts, endBeachTemplate) goes
 * to its depth as built times `grow` (the mesh's own z scale) and across the view's width at that depth, from just past
 * its left side to just past its right (BEACH_EDGE). The camera looks straight along -z, so its sides are straight
 * lines on the sand and the beach's sides follow them exactly: the sand reaches both sides of the screen at every depth,
 * and its near edge (SAND_NEAR × grow) the screen's bottom edge, whatever the camera's height and sideways move.
 */
export function fitEndBeach(beach: BufferGeometry, at: Float32Array, pose: CameraPose, grow: number): void {
  const p = beach.getAttribute('position') as BufferAttribute, out = p.array as Float32Array;
  const halfWide = Math.tan((pose.fov * Math.PI) / 360) * pose.aspect;
  for (let i = 0; i < at.length; i += 3) {
    // The view's half-width at this depth: its distance in front of the camera (never behind it) times the slope.
    const ahead = Math.max(pose.z - at[i + 2] * grow, pose.z * 0.05);
    out[i] = pose.x + at[i] * 2 * halfWide * ahead * (1 + BEACH_EDGE);
    out[i + 1] = at[i + 1];
    out[i + 2] = at[i + 2];
  }
  p.needsUpdate = true;
  beach.computeBoundingSphere();
  beach.boundingBox = null;
}

/**
 * How much the sand and sea grow about the fruit plane's foot in a zoomed-out end view, so they reach past both of the
 * screen's sides and under its bottom edge (order p1.19 rework). The camera looks straight along -z from `pose`; the
 * sand lies at height `ground`. A ray through the screen's bottom edge meets the sand at a depth in front of the fruit
 * plane: the sand must reach that far toward the camera. Its far edge, the sea's, must be wider than the view there.
 * 1 in play and wherever the beach as built already reaches. Since order p1.22 the end view's beach takes its sides
 * from the view itself (`fitEndBeach`); the growth still sets its depths, the width loop below included.
 */
export function sandGrowth(pose: CameraPose, ground: number): number {
  const halfHigh = Math.tan((pose.fov * Math.PI) / 360) * pose.z, halfWide = halfHigh * pose.aspect;
  const drop = pose.y - ground, bottom = pose.y - halfHigh;
  // The depth where the screen's bottom edge meets the sand: in front of the fruit plane if the edge is below the sand there.
  const near = bottom < ground && drop > 0 ? pose.z * (1 - drop / (pose.y - bottom)) : 0;
  let grow = Math.max(1, (near + SAND_MARGIN) / SAND_NEAR);
  // The width the 40 H beach once needed. The end beach's sides now follow the view (fitEndBeach), but this still pushes
  // the sea's far edge back on the widest views (up to 43% at 600 fruit on a 1280-wide web view and the iPad mini held
  // sideways, mid-zoom), so the sand's and sea's depths there stay as they were (order p1.22 round 2).
  for (let i = 0; i < 3; i++) {
    // At the sea's far edge the view is widest; as wide again either side of the camera, and a margin.
    const farZ = SAND_FAR * grow, wide = (halfWide * (pose.z - farZ)) / pose.z + Math.abs(pose.x) + SAND_MARGIN;
    grow = Math.max(grow, wide / (SAND_WIDE / 2));
  }
  return grow;
}
