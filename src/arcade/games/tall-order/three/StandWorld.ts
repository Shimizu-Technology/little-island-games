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
 *   falling-fruit window off. A tall tower's dip draws one mid-sky veil over the scene, never the scene twice. Rio
 *   stands on a rock beside the stand and the picnic's cloth lies on the sand, both only in the end view, outside the
 *   play envelope; then the Islander carries the tower off to the picnic.
 * - **Home's sky and weather** (order p1.11; three/sky.ts): the sky's tints, lights and the fruit's ink outline, and
 *   the weather falling straight down behind the fruit, the tower and the Islander, all in one more draw. Reduce Motion
 *   removes the rain, snow and leaves and holds the fireflies still.
 * - **The catch feel** (order p1.11; three/feel.ts): the top fruit's settle bounce (none under Reduce Motion), and an
 *   unneeded fruit hopping off the tower top through the fruit's own clipped materials as the top wobbles.
 */
import {
  BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Scene, Vector3,
  type AmbientLight, type DirectionalLight, type HemisphereLight, type Material, type MeshLambertMaterial, type WebGLRenderer,
} from 'three';
import type { Atmosphere } from '../../../../home/atmosphere';
import { buildIslander, type IslanderRig } from '../../../kit3d/islander';
import { createMaterials, type SceneMaterials } from '../../../kit3d/paint';
import { addLights } from '../../../kit3d/scene';
import type { IslanderLook } from '../../../../islander/look';
import { cameraBottom } from '../order/camera';
import { MOST_FALLING, SAND_KEPT, type OrderState } from '../order/engine';
import { FRUIT_KINDS, type FruitKind } from '../order/levels';
import { bottomAt } from '../order/plan';
import { KEPT_PIECES, pieceOffsets, settleBounce } from '../order/tower';
import { FRUIT_SIZE, HELPER_TRAY_WIDTH, STEP_HEIGHT, TRAY_WIDTH } from '../order/tuning';
import {
  cloudGeometry, columnGeometry, crownsGeometry, fruitGeometry, INK, PICNIC_AT, picnicGeometry, ribbonGeometry, RIO_AT, RIO_ROCK_TOP, rioGeometry, rockGeometry, sandGeometry, SHADOW_HALF, SHADOW_LIFT,
  ribbonSpan, SHADOW_Z, shadowGeometry, STAND_AT, standGeometry, trayGeometry, trunksGeometry, weatherGeometry,
} from './pieces';
import { bounceHop, towerWobble } from './feel';
import { SKY_LOOKS, WEATHER_LOOKS, WEATHER_PIECES, weatherPieces, type SkyId, type SkyLook, type WeatherId } from './sky';
import { PICNIC_WALK, type EndScene } from './endView';
import { BEACH_SKY, cameraPose, CLOUDS_FROM, depthScale, islanderPlace, MID_SKY, type CameraPose, type ViewFrame } from './view';
import { inkShell } from './ink';
import { fruitWindow, softenWindow } from './window';
import { trayDesignFor, type TrayDesign, type TrayDesignId } from './trayLook';

/** Every fruit a kind may need at once: the kept tower, the most ever falling and the missed ones in the sand. */
export const FRUIT_SLOTS = KEPT_PIECES + MOST_FALLING + SAND_KEPT;
/** The most clouds in view at once. */
export const CLOUD_SLOTS = 40;
/** Clouds sit in rows this far apart, from CLOUDS_FROM up, three to a row, this far behind the fruit plane. */
export const CLOUD_ROW = 0.45, CLOUD_DEPTH = -1.6;
/** Rio's one hop as the picnic's cheer begins (none under Reduce Motion): how long it takes, and how high, in H. */
export const RIO_HOP_SECONDS = 0.3, RIO_HOP_HEIGHT = 0.025;
/** Missed fruit lie in the sand this far behind the fruit plane, between the tray and the stand. */
export const SAND_FRUIT_DEPTH = -0.5;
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
  readonly ribbons: Pair;
  readonly column: Mesh;
  readonly shadow: Mesh;
  readonly clouds: InstancedMesh;
  readonly sand: Mesh;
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

  private readonly extraMaterials: Material[] = [];
  private readonly fixedGeometries: BufferGeometry[] = [];
  private readonly trayPieces: { width: number; lit: Mesh; ink: Mesh }[] = [];
  private columnKey = '';
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly s = new Vector3();
  private lastRoot: number | null = null;
  private stepPhase = 0;
  private stepping = 0;
  private ground = 0;
  private groundKey = '';
  private trunks: Mesh | null = null;
  private trunksInk: Mesh | null = null;
  private trunkGeometry: BufferGeometry | null = null;
  private trunkInkGeometry: BufferGeometry | null = null;
  private readonly hemi: HemisphereLight;
  private readonly ambient: AmbientLight;
  private readonly sun: DirectionalLight;

  /** The tray design this beach draws, kept for the round as the look is (three/trayLook.ts). */
  readonly design: TrayDesign;

  constructor(look: IslanderLook, design: TrayDesignId | TrayDesign = 'island') {
    this.design = typeof design === 'string' ? trayDesignFor(design) : design;
    const m = this.materials;
    // Their window has a soft edge (three/window.ts, `softenWindow`): a fruit fades in as it comes through it.
    this.fruitLit = softenWindow(m.lit.clone());
    this.fruitInk = softenWindow(m.ink.clone());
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
    this.cloudGlow = m.glow.clone();
    this.weatherMat = new MeshBasicMaterial({ color: '#FFFFFF' });
    this.extraMaterials.push(this.sceneryLit, this.cloudGlow, this.weatherMat);
    const own = (g: BufferGeometry) => { this.fixedGeometries.push(g); return g; };

    // The beach: sand and sea, the stand, the palms, and the cloud sky above.
    this.sand = new Mesh(own(sandGeometry()), this.sceneryLit);
    this.sand.renderOrder = -2;
    this.scene.add(this.sand);
    const standGeo = own(standGeometry());
    this.stand.add(new Mesh(standGeo, this.sceneryLit), new Mesh(own(inkShell(standGeo, INK)), m.ink));
    this.scene.add(this.stand);
    const crowns = own(crownsGeometry());
    this.palms.add(new Mesh(crowns, this.sceneryLit), new Mesh(own(inkShell(crowns, INK)), m.ink));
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
    this.ribbons = pair(own(ribbonGeometry()), KEPT_PIECES);
    // The column's geometry is replaced as the tower grows (placeColumn), so it is held only as the mesh's own: never in
    // fixedGeometries, which would keep a freed geometry and free it twice.
    this.column = new Mesh(new BufferGeometry(), this.fruitLit);
    this.column.visible = false;
    this.column.frustumCulled = false;
    this.scene.add(this.column);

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
    this.rioBird.add(new Mesh(bird, m.lit), new Mesh(own(inkShell(bird, INK)), m.ink));
    this.rioBird.position.y = RIO_ROCK_TOP;
    this.rio.add(new Mesh(rock, m.lit), new Mesh(own(inkShell(rock, INK)), m.ink), this.rioBird);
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
      this.cloudGlow.color.set(L.cloud);
      this.fruitInk.color.set(L.ink);
      (this.veil.material as MeshBasicMaterial).color.set(L.mid);
      this.skyId = skyId;
    }
    if (weatherId !== this.weatherId) {
      // The piece it replaces is freed here, once.
      const old = this.weather.geometry;
      this.weather.geometry = weatherId === 'clear' ? new BufferGeometry() : weatherGeometry(weatherId);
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
    this.ground = islanderPlace(cameraPose(f, 0), 0).y;
    this.sand.position.y = this.ground;
    this.stand.position.set(STAND_AT[0], this.ground, STAND_AT[1]);
    // The trunks reach down to this screen's sand.
    if (this.trunks && this.trunksInk) { this.palms.remove(this.trunks, this.trunksInk); this.trunkGeometry?.dispose(); this.trunkInkGeometry?.dispose(); }
    this.trunkGeometry = trunksGeometry(this.ground);
    this.trunkInkGeometry = inkShell(this.trunkGeometry, INK);
    this.trunks = new Mesh(this.trunkGeometry, this.sceneryLit);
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
    const pose = (this.pose = cameraPose(f, cam));
    const c = this.camera;
    c.position.set(pose.x, pose.y, pose.z);
    c.quaternion.identity();
    c.fov = pose.fov;
    c.aspect = pose.aspect;
    c.near = 0.1;
    c.far = 40;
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
    const k = depthScale(SHADOW_Z);
    this.shadow.position.set(pose.x + (tray - pose.x) / k, pose.y + (cam + SHADOW_LIFT + SHADOW_HALF - pose.y) / k, SHADOW_Z);
    this.shadow.scale.set(width / k, 1 / k, 1);

    this.placeEnd(pose, end, rm);
    this.placeFruit(s, rm, pose, f, walk, end !== undefined);
    this.placeColumn(s, walk);
    this.placeClouds(pose, f);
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
    this.stand.position.y = this.ground + lift;
    this.palms.position.y = lift;
    this.rio.visible = this.picnic.visible = end !== undefined;
    this.rio.position.set(RIO_AT[0], this.ground + lift, RIO_AT[1]);
    this.picnic.position.set(PICNIC_AT[0], this.ground + lift, PICNIC_AT[1]);
    const hop = end && !rm && end.cheer >= 0 && end.cheer < RIO_HOP_SECONDS ? Math.sin((end.cheer / RIO_HOP_SECONDS) * Math.PI) * RIO_HOP_HEIGHT : 0;
    this.rioBird.position.y = RIO_ROCK_TOP + hop;
    const dip = end?.dip ?? 0, veil = this.veil, mat = veil.material as MeshBasicMaterial;
    veil.visible = dip > 0;
    mat.opacity = dip;
    // Just in front of the camera, covering its whole view with a margin.
    const near = 0.5, high = 2 * near * Math.tan((pose.fov * Math.PI) / 360) * 1.2;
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

  private placeFruit(s: OrderState, rm: boolean, pose: CameraPose, f: ViewFrame, walk: number, ended: boolean) {
    // Kept tower fruit and ribbons out of the camera's view are left out of the frame; everything in view is drawn.
    const half = f.height / f.H / 2 + FRUIT_SIZE * 2, seen = (y: number) => y >= pose.y - half && y <= pose.y + half;
    const counts = Object.fromEntries(FRUIT_KINDS.map(k => [k, 0])) as Record<FruitKind, number>;
    const put = (kind: FruitKind, x: number, y: number, z: number, lying = false) => {
      const pair = this.fruit[kind], i = counts[kind];
      if (i >= FRUIT_SLOTS) return;
      this.q.identity();
      if (lying) this.q.setFromAxisAngle(this.v.set(0, 0, 1), Math.PI / 2 * (x >= 0 ? 1 : -1));
      this.m.compose(this.v.set(x, y, z), this.q, this.s.set(1, 1, 1));
      pair.lit.setMatrixAt(i, this.m);
      pair.ink.setMatrixAt(i, this.m);
      counts[kind] = i + 1;
    };
    const r = FRUIT_SIZE / 2;
    // The tower's kept fruit, each at its bent place; the top one bounces as it settles (drawing only; none under Reduce Motion).
    const trayX = s.tray.x + walk;
    const bent = pieceOffsets(s.bend, s.tick, s.tray.x), kept = bent.length, straight = s.height - kept, base = s.height - s.tower.length;
    const bounce = rm ? 0 : settleBounce(s.bend, s.tick), bounced = s.free?.bounce ?? s.number?.bounce ?? null, wobble = towerWobble(s.height, bounced, s.tick);
    for (let k = 0; k < kept; k++) {
      const i = straight + k, kind = s.tower[i - base], top = i === s.height - 1;
      const y = (i + 1) * STEP_HEIGHT - r + (top ? bounce : 0);
      if (kind && seen(y)) put(kind, trayX + bent[k] + (top ? wobble : 0), y, 0);
    }
    // An unneeded fruit hops off the tower top and away, drawn with the fruit's own clipped materials (drawing only).
    const hop = ended ? null : bounceHop(bounced, s.tick);
    if (hop && bounced) put(bounced.kind, hop.x, hop.y, 0);
    // The falling fruit, straight down at the engine's places. A Free Play round finished with fruit in the air leaves
    // them out of its end view: only the tower goes to the picnic.
    if (!ended) for (const f of s.fruit) put(f.kind, f.x, bottomAt(f.from, f.at, s.tick, f.fall) + r, 0);
    // The missed fruit, lying in the sand where they fell.
    for (const f of s.sand) put(f.kind, f.x, this.sand.position.y + r * 0.8, SAND_FRUIT_DEPTH, true);
    for (const kind of FRUIT_KINDS) {
      const p = this.fruit[kind];
      p.lit.count = p.ink.count = counts[kind];
      p.lit.instanceMatrix.needsUpdate = p.ink.instanceMatrix.needsUpdate = true;
    }
    // Each order's leaf ribbon, tied round the kept fruit at its height: the fruit whose middle is there (the one above the
    // order's last fruit), or that last fruit at the tower's top. It is drawn just wider than that fruit (ribbonSpan).
    let n = 0;
    for (const h of s.ribbons) {
      const k = h - 1 - straight;
      if (k < 0 || k >= kept || n >= KEPT_PIECES || !seen(h * STEP_HEIGHT)) continue;
      const round = h < s.height && k + 1 < kept ? h : h - 1, kind = s.tower[round - base];
      this.m.compose(this.v.set(trayX + bent[round - straight], h * STEP_HEIGHT, 0), this.q.identity(), this.s.set(kind ? ribbonSpan(kind) : 1, 1, 1));
      this.ribbons.lit.setMatrixAt(n, this.m);
      this.ribbons.ink.setMatrixAt(n, this.m);
      n++;
    }
    this.ribbons.lit.count = this.ribbons.ink.count = n;
    this.ribbons.lit.instanceMatrix.needsUpdate = this.ribbons.ink.instanceMatrix.needsUpdate = true;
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

  /** Clouds from CLOUDS_FROM up, three to a row, as far up as the camera sees: a cloud sky however high the tower goes. */
  private placeClouds(pose: CameraPose, f: ViewFrame) {
    const half = (f.height / f.H / 2) * ((pose.z - CLOUD_DEPTH) / pose.z) + 0.2;
    const lo = Math.max(0, Math.floor((pose.y - half - CLOUDS_FROM) / CLOUD_ROW)), hi = Math.floor((pose.y + half - CLOUDS_FROM) / CLOUD_ROW);
    const wide = (f.width / f.H / 2) * ((pose.z - CLOUD_DEPTH) / pose.z) + 0.3;
    let n = 0;
    for (let row = lo; row <= hi && n < CLOUD_SLOTS; row++) {
      for (let k = 0; k < 3 && n < CLOUD_SLOTS; k++) {
        const x = pose.x + (hash01(row * 3 + k) * 2 - 1) * Math.max(wide, 0.8), y = CLOUDS_FROM + row * CLOUD_ROW + hash01(row * 7 + k + 11) * CLOUD_ROW * 0.6;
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
    renderer.render(this.scene, this.camera);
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
      geometries: [...this.fixedGeometries, this.column.geometry, this.weather.geometry, ...(this.trunkGeometry ? [this.trunkGeometry] : []), ...(this.trunkInkGeometry ? [this.trunkInkGeometry] : [])],
      materials: [...this.extraMaterials, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow],
    };
  }

  /** Frees every geometry, instance buffer and material, each exactly once. The Islander frees only its own geometry. */
  dispose(): void {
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
