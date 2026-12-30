/**
 * Fruit Splash's 3D lagoon (splash p1.14; spec-fruit-splash "View", "Trail and cut", "Performance"; design note §3 and
 * Amendment 1). A fixed view out over our own Guam lagoon from the shore, on the shared arcade 3D kit, drawn from
 * `SplashFrame` alone: it never reads or changes the engine's state, so swapping it for the stand-in changes no round.
 *
 * - **The camera** (three/camera.ts) stands straight in front of the launch plane and frames the view's whole screen
 *   with a lens shift. It never moves, zooms or shakes; it changes only when the screen does.
 * - **What is drawn is what can be cut.** Each whole fruit and puffer fish is centred on the launch plane at the
 *   engine's place, at the engine's radius (three/pieces.ts keeps every point inside it).
 * - **Crossing fruit: one depth-isolated pass per toss.** The frame lists whole objects oldest toss first. Each group of
 *   one toss goes on its own layer: the oldest on layer 0 with the scenery, the halves and the Islander, the next on
 *   layer 1, and so on. `render` draws layer 0, then clears depth before each later group, so a rising fruit from the
 *   next toss is drawn whole over a fruit still falling from the one before and never cuts into it. The trail has its
 *   own last layer, drawn after the last group on every frame that has one, with no depth test. The sky is a mesh, so
 *   `scene.background` stays null (a background colour would clear the picture on every pass), and every light is on
 *   every whole-object layer.
 * - **The waterline.** Every whole-object material (body and ink) carries one clipping plane through the waterline and
 *   the camera's eye, so no pixel of a whole object is drawn below the screen's waterline in any pass. The water and sky
 *   are drawn first and write no depth; the shore lies under the Islander's soles, its shadow on its flat top. None of
 *   them hides what stands in front of it.
 * - **Splits.** Each half shows the fruit's inside, at DEPTH.halves behind every whole object, drawn where `halfAt`
 *   puts it, and glides behind the basket's front rim into it.
 * - **The Islander** is built from the child's saved look, facing the lagoon's camera, fitted inside the view's
 *   Islander place (never over the band), with the woven basket in the hand on the band's side. The basket is the
 *   design chosen in the Baskets closet (splash p1.16, three/basketLook.ts): only its colours change, never its shape,
 *   and the Islander's own look never changes with it.
 * - **Flip** (splash p1.15; play/dolphin.ts) swims out in the waves behind the band, his nearest point behind the
 *   halves' plane, so the depth test never lets him cover a whole fruit or puffer fish. He is drawn on an unlit material
 *   each sky tints, clipped at the water's surface so only what is above the water shows. He is never cut, touched,
 *   dressed or fed: nothing but his own body is ever part of him.
 * - **A sliced puffer fish** puffs up grumpy where it was cut and rolls back into the sea, behind every whole object, as
 *   the board shows its −3. **A sliced fruit** sprays a few drops of juice behind the whole objects. Neither ever covers
 *   a whole fruit or puffer fish.
 * - **Home's sky and weather** (three/sky.ts): the sky, water, islands and reef are painted again in place for the sky,
 *   with the lights, Flip's tint and the whole objects' ink. The weather falls straight down behind the play, all in one
 *   instanced draw, and stops at the water.
 * - **The drawing budget:** each fruit look's halves are one instanced mesh; whole objects come from a fixed pool; the
 *   trail ribbons are fixed buffers rewritten each frame. Nothing is made after the constructor but a new look's rig
 *   and a new weather's piece, and `dispose` frees everything, each exactly once.
 */
import {
  BufferAttribute, BufferGeometry, Box3, Color, DoubleSide, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, Quaternion, Scene, Vector3,
  type AmbientLight, type DirectionalLight, type HemisphereLight, type Material, type MeshLambertMaterial, type Object3D, type WebGLRenderer,
} from 'three';
import { buildIslander, type IslanderRig } from '../../../kit3d/islander';
import { createMaterials, inflate, type SceneMaterials } from '../../../kit3d/paint';
import { addLights } from '../../../kit3d/scene';
import type { IslanderLook } from '../../../../islander/look';
import type { OutfitId } from '../../../progress';
import { FLIP_LENGTH, FLIP_Z } from '../play/dolphin';
import { DEPTH, JUICE_SECONDS, PUFF_SECONDS, TRAIL_SLOTS, TRAIL_TICKS, type SplashFrame } from '../play/frame';
import { FLIP_RING_Z } from '../play/flipRings';
import { TRAIL_SECONDS, trailRibbon } from '../play/trail';
import { PUFFER_SIZE, TICKS_PER_SECOND } from '../splash/tuning';
import type { SplashWorld } from '../play/world';
import { atDepth, CAMERA_DISTANCE, FAR, NEAR, onLaunchPlane, splashCamera, waterlinePlane } from './camera';
import {
  BASKET_HANDLE, basketGeometry, dolphinGeometry, FRUIT_LOOKS, fruitGeometry, halfGeometry, horizonColour, horizonGeometry, INK, INSIDE_COLOURS, juiceGeometry, puffedGeometry, puffedInkGeometry,
  pufferGeometry, pufferInkGeometry, PUFF_ROLL, PUFFER_ROCK, repaint, SHORE_TOP, shoreGeometry, skyColour, skyGeometry, sprayGeometry, waterColour, waterGeometry, weatherGeometry,
} from './pieces';
import { basketDesignFor, type BasketDesign } from './basketLook';
import { LAGOON_SKIES, WEATHER_LOOKS, WEATHER_PIECES, type SkyId, type WeatherId } from './sky';

/** Whole objects drawn at once: two tosses of up to three, with room to spare. */
export const WHOLE_SLOTS = 8;
/** Halves drawn at once, of each fruit look. */
export const HALF_SLOTS = 16;
/** The trail's own layer, after every whole-object layer. Whole-object groups use layers 0 to WHOLE_SLOTS − 1. */
export const TRAIL_LAYER = 31;
/** The Islander and basket fill this share of the view's Islander place, so they never touch its edges. */
export const ISLANDER_FIT = 0.985;
/** In front of the launch plane: the sandbar and the Islander, and the basket in their hand, nearer still. */
const ISLANDER_Z = DEPTH.shore + 0.04, BASKET_Z = DEPTH.shore + 0.1;
/**
 * The Islander's contact shadow (kit3d/islander.ts): its radius in rig metres, how far it lies above the soles (and the
 * sand's top below them), so it never fights the sand for depth, and how far the sand's top reaches past it.
 */
export const SHADOW_R = 0.42, SHADOW_LIFT = 0.006, SHORE_MARGIN = 1.15;
/** The view's sideways Islander place is 0.30 H tall: the basket is drawn at its size there and scaled with the place. */
const SIDE_PLACE = 0.3;
/** The trail: the most points drawn per trail. */
const TRAIL_POINTS = TRAIL_TICKS + 2;
/** Sliced puffer fish drawn at once, puffed up and rolling back into the sea. */
export const PUFF_SLOTS = 4;
/** How much a sliced puffer fish puffs up, and how long it takes before it rolls back into the sea (s). */
export const PUFF_GROW = 1.35, PUFF_GROW_SECONDS = 0.2, PUFF_ROLL_FROM = 0.25;
/** Juice drops from each sliced fruit, and drops drawn at once. */
export const JUICE_DROPS = 6, JUICE_SLOTS = 48;
/** Flip's own rings drawn at once (play/flipRings.ts), on the missed fruit's spray mesh after theirs. */
export const FLIP_RING_SLOTS = 3;
/**
 * Flip's ring's width as it begins and as it settles, in H as drawn (a missed fruit's grows from 0.08 to 0.23): wide
 * and tall enough that, behind him as he lies back in the waves, its spray arches well clear of his back.
 */
export const FLIP_RING_SIZE = [0.16, 0.36] as const;
/** The juice's depth: just behind the halves' plane, so behind every whole object. */
const JUICE_Z = DEPTH.halves - 0.01;

export type SplashFrameStats = { drawCalls: number; triangles: number };
type Slot = { lit: Mesh; ink: Mesh };

export class LagoonWorld implements SplashWorld {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(30, 1, NEAR, FAR);
  readonly materials: SceneMaterials = createMaterials({ curved: false });
  /** The whole objects' own lit and ink materials, cloned from the scene's: only they carry the waterline plane. */
  readonly wholeLit: MeshLambertMaterial;
  readonly wholeInk: MeshBasicMaterial;
  /**
   * The same pair, see-through, for whole objects fading out in the round's end beat (endBeat.ts, splash p1.24). Every
   * object fading on one frame fades by the same share (`endFade`: from the beat's start under Reduce Motion, otherwise
   * over the same window before the cap), so one pair serves them all.
   */
  readonly fadeLit: MeshLambertMaterial;
  readonly fadeInk: MeshBasicMaterial;
  readonly waterline: Plane;
  /** Whole-object slots: slot k draws the frame's k-th whole object. */
  readonly whole: Slot[] = [];
  /** Halves, one instanced mesh per fruit look. */
  readonly halves: InstancedMesh[] = [];
  readonly trails: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  readonly spray: InstancedMesh;
  /** Every ring's colour under the sky (`LagoonSky.ring`), a missed fruit's and Flip's, multiplying the spray's own. */
  readonly ringTint = new Color('#FFFFFF');
  readonly water: Mesh;
  readonly sky: Mesh;
  readonly shore: Mesh;
  readonly horizon: Mesh;
  /** Flip the dolphin, out in the waves: his own unlit material, tinted for the sky and clipped at the water's surface. */
  readonly flip: Mesh<BufferGeometry, MeshBasicMaterial>;
  readonly flipRoot = new Group();
  /** The water's surface (world y = 0): Flip and the puffed puffer fish show only above it. */
  readonly seaSurface = new Plane(new Vector3(0, 1, 0), 0);
  /** Sliced puffer fish, puffed up and rolling back into the sea, on their own materials clipped at the water's surface. */
  readonly puffs: Slot[] = [];
  readonly seaLit: MeshLambertMaterial;
  readonly seaInk: MeshBasicMaterial;
  /** The spray after a slice, in the colour of the cut fruit's inside. */
  readonly juice: InstancedMesh;
  /** Home's weather: every piece in one instanced draw, its geometry the weather's and its colour the sky's. */
  readonly weather: InstancedMesh;
  readonly weatherMat: MeshBasicMaterial;
  /** The sky and weather last drawn. */
  skyId: SkyId = 'day';
  weatherId: WeatherId = 'clear';
  /** The scene's three lights (kit3d/scene.ts `addLights`), set for each sky. */
  readonly lights: { hemi: HemisphereLight; ambient: AmbientLight; sun: DirectionalLight };
  islander: IslanderRig;
  /** The Islander's root, placed and scaled into the view's Islander place each frame. */
  readonly islanderRoot = new Group();
  readonly basket = new Group();
  /** The basket design chosen in the Baskets closet (three/basketLook.ts): it changes the basket's colours only. */
  readonly design: BasketDesign;
  /** The basket's own lit material, cloned from the scene's, tinted for the sky (three/sky.ts `basket`). */
  readonly basketLit: MeshLambertMaterial;
  /** How many whole-object groups (tosses) the last frame drew, and whether it drew a trail. */
  groups = 0;
  trailShown = false;

  private readonly fixedGeometries: BufferGeometry[] = [];
  private readonly extraMaterials: Material[] = [];
  /** Every half's material: unlit, its vertex colours multiplied by the sky's `halves` tint. */
  readonly halvesMat: MeshBasicMaterial;
  private readonly fruitGeos: { lit: BufferGeometry; ink: BufferGeometry }[] = [];
  private readonly pufferGeo: { lit: BufferGeometry; ink: BufferGeometry };
  private readonly puffedGeo: BufferGeometry;
  private cameraKey = '';
  private placeKey = '';
  /** The rig's own height and half-width in its metres, in its rest pose (shadow left out). */
  private rigSize = { height: 1, half: 0.3 };
  /** The rig's soles, in its metres from its origin (zero or below), where its shadow lies and the sand's top meets them. */
  private rigSoles = 0;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly s = new Vector3();
  private readonly z = new Vector3(0, 0, 1);
  private readonly euler = new Euler();
  private readonly colour = new Color();
  private readonly edge = new Float32Array(TRAIL_POINTS * 4);

  constructor(look: IslanderLook, design?: OutfitId) {
    const m = this.materials;
    this.design = basketDesignFor(design);
    this.basketLit = m.lit.clone();
    const w = waterlinePlane();
    this.waterline = new Plane(new Vector3(w.normal[0], w.normal[1], w.normal[2]), w.constant);
    this.wholeLit = m.lit.clone();
    this.wholeInk = m.ink.clone();
    this.wholeLit.clippingPlanes = [this.waterline];
    this.wholeInk.clippingPlanes = [this.waterline];
    this.fadeLit = this.wholeLit.clone();
    this.fadeInk = this.wholeInk.clone();
    for (const mat of [this.fadeLit, this.fadeInk]) { mat.clippingPlanes = [this.waterline]; mat.transparent = true; }
    // The halves' own material, so Reduce Motion's end beat can fade them alone (splash p1.21). Unlit (splash p1.25):
    // a cut face turned to the camera caught the low sun edge-on and half the sky's brown ground light, so it drew at
    // under half its colour, mango gold as #B99138. Each sky now sets the halves' tint instead (three/sky.ts `halves`).
    this.halvesMat = new MeshBasicMaterial({ vertexColors: true });
    this.extraMaterials.push(this.wholeLit, this.wholeInk, this.fadeLit, this.fadeInk, this.basketLit, this.halvesMat);
    // A sky mesh, never a background colour: a Color background clears the picture on every pass.
    this.scene.background = null;
    addLights(this.scene);
    const own = <G extends BufferGeometry>(g: G) => { this.fixedGeometries.push(g); return g; };

    // The lagoon: sky, far islands and reef, water to every edge, and the sandbar. Drawn first, writing no depth.
    const backdrop = (geo: BufferGeometry, order: number) => {
      const mat = new MeshBasicMaterial({ vertexColors: true, depthWrite: false, fog: false });
      this.extraMaterials.push(mat);
      const mesh = new Mesh(own(geo), mat);
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    };
    this.sky = backdrop(skyGeometry(), -4);
    this.horizon = backdrop(horizonGeometry(), -3);
    this.water = backdrop(waterGeometry(CAMERA_DISTANCE - 0.2), -2);
    this.shore = new Mesh(own(shoreGeometry()), m.lit);
    this.scene.add(this.shore);

    // Whole fruit and puffer fish: a pool of slots, each with its lit body and ink outline on the clipped materials.
    for (let k = 0; k < FRUIT_LOOKS; k++) { const lit = own(fruitGeometry(k)); this.fruitGeos.push({ lit, ink: own(inflate(lit, INK)) }); }
    const puffer = own(pufferGeometry());
    this.pufferGeo = { lit: puffer, ink: own(pufferInkGeometry()) };
    for (let i = 0; i < WHOLE_SLOTS; i++) {
      const lit = new Mesh(this.fruitGeos[0].lit, this.wholeLit), ink = new Mesh(this.fruitGeos[0].ink, this.wholeInk);
      for (const mesh of [lit, ink]) { mesh.visible = false; mesh.frustumCulled = false; this.scene.add(mesh); }
      this.whole.push({ lit, ink });
    }

    // Halves: one instanced mesh per fruit look, on their own unlit material (never clipped: a half may glide below
    // the waterline to a basket on the shore).
    for (let k = 0; k < FRUIT_LOOKS; k++) {
      const mesh = new InstancedMesh(own(halfGeometry(k)), this.halvesMat, HALF_SLOTS);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.halves.push(mesh);
    }

    // Flip, out in the waves behind the band, above the water's surface only.
    const flipMat = new MeshBasicMaterial({ vertexColors: true });
    flipMat.clippingPlanes = [this.seaSurface];
    this.extraMaterials.push(flipMat);
    this.flip = new Mesh(own(dolphinGeometry()), flipMat);
    this.flip.frustumCulled = false;
    this.flipRoot.add(this.flip);
    this.scene.add(this.flipRoot);

    // Sliced puffer fish, puffed up: behind every whole object, above the water's surface only.
    this.seaLit = m.lit.clone();
    this.seaInk = m.ink.clone();
    this.seaLit.clippingPlanes = [this.seaSurface];
    this.seaInk.clippingPlanes = [this.seaSurface];
    this.extraMaterials.push(this.seaLit, this.seaInk);
    const puffed = own(puffedGeometry()), puffedInk = own(puffedInkGeometry());
    this.puffedGeo = puffed;
    for (let i = 0; i < PUFF_SLOTS; i++) {
      const lit = new Mesh(puffed, this.seaLit), ink = new Mesh(puffedInk, this.seaInk);
      for (const mesh of [lit, ink]) { mesh.visible = false; mesh.frustumCulled = false; this.scene.add(mesh); }
      this.puffs.push({ lit, ink });
    }

    // A sliced fruit's juice, behind the whole objects.
    const juiceMat = new MeshBasicMaterial({ color: '#FFFFFF' });
    this.extraMaterials.push(juiceMat);
    this.juice = new InstancedMesh(own(juiceGeometry()), juiceMat, JUICE_SLOTS);
    for (let i = 0; i < JUICE_SLOTS; i++) this.juice.setColorAt(i, new Color('#FFFFFF'));
    this.juice.count = 0;
    this.juice.frustumCulled = false;
    this.scene.add(this.juice);

    // Home's weather, behind the play. Its piece follows the weather (applySky); solid and depth-tested.
    this.weatherMat = new MeshBasicMaterial({ color: '#FFFFFF' });
    this.extraMaterials.push(this.weatherMat);
    this.weather = new InstancedMesh(new BufferGeometry(), this.weatherMat, WEATHER_PIECES);
    this.weather.count = 0;
    this.weather.frustumCulled = false;
    this.scene.add(this.weather);

    // A missed fruit's spray on the water, and Flip's own rings where he leaves it and goes back in (splash p1.25).
    const sprayMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide });
    this.extraMaterials.push(sprayMat);
    this.spray = new InstancedMesh(own(sprayGeometry()), sprayMat, WHOLE_SLOTS + FLIP_RING_SLOTS);
    // Each ring's own colour multiplies the spray's: the sky's `ring`, set as each ring is placed.
    for (let i = 0; i < WHOLE_SLOTS + FLIP_RING_SLOTS; i++) this.spray.setColorAt(i, this.ringTint);
    this.spray.count = 0;
    this.spray.frustumCulled = false;
    this.scene.add(this.spray);

    // The trail: a ribbon per finger slot, on its own last layer, no depth test, the same for everyone.
    const trailMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide });
    this.extraMaterials.push(trailMat);
    // Three vertices a point: the left edge, the middle and the right edge, so the ribbon is white down the middle and
    // sea-green at its edges, and shows on the pale sky and the water alike.
    const index: number[] = [];
    for (let k = 0; k + 1 < TRAIL_POINTS; k++) {
      const [l, c, r, l2, c2, r2] = [3 * k, 3 * k + 1, 3 * k + 2, 3 * k + 3, 3 * k + 4, 3 * k + 5];
      index.push(l, c, l2, c, c2, l2, c, r, c2, r, r2, c2);
    }
    for (let i = 0; i < TRAIL_SLOTS; i++) {
      const g = own(new BufferGeometry());
      g.setAttribute('position', new BufferAttribute(new Float32Array(TRAIL_POINTS * 3 * 3), 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array(TRAIL_POINTS * 3 * 4), 4));
      g.setIndex(index);
      g.setDrawRange(0, 0);
      const mesh = new Mesh(g, trailMat);
      mesh.layers.set(TRAIL_LAYER);
      mesh.renderOrder = 10;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.scene.add(mesh);
      this.trails.push(mesh);
    }

    // The child's own Islander with the front face, facing the lagoon's camera, and the basket they hold, in the chosen
    // design's colours.
    this.islander = this.buildRig(look);
    this.scene.add(this.islanderRoot);
    const basket = own(basketGeometry(this.design));
    this.basket.add(new Mesh(basket, this.basketLit), new Mesh(own(inflate(basket, 0.003)), m.ink));
    this.scene.add(this.basket);

    // Every light lights every whole-object layer.
    this.scene.traverse(o => { if ((o as { isLight?: boolean }).isLight) for (let l = 0; l < WHOLE_SLOTS; l++) o.layers.enable(l); });
    const light = <T>(test: (o: Object3D) => boolean) => this.scene.children.find(test) as T;
    this.lights = {
      hemi: light<HemisphereLight>(o => !!(o as HemisphereLight).isHemisphereLight),
      ambient: light<AmbientLight>(o => !!(o as AmbientLight).isAmbientLight),
      sun: light<DirectionalLight>(o => !!(o as DirectionalLight).isDirectionalLight),
    };
    this.applySky('day', 'clear', true);
  }

  /** Home's sky and weather: the lagoon painted again in place, the lights, Flip's tint, the ink, and the weather's piece and colour. */
  private applySky(skyId: SkyId, weatherId: WeatherId, force = false) {
    if (force || skyId !== this.skyId) {
      const L = LAGOON_SKIES[skyId];
      repaint(this.sky.geometry, skyColour(L), false);
      repaint(this.water.geometry, waterColour(L), false);
      repaint(this.horizon.geometry, horizonColour(L), true);
      this.lights.hemi.color.set(L.hemi.sky);
      this.lights.hemi.groundColor.set(L.hemi.ground);
      this.lights.hemi.intensity = L.hemi.intensity;
      this.lights.ambient.intensity = L.ambient;
      this.lights.sun.color.set(L.sun.color);
      this.lights.sun.intensity = L.sun.intensity;
      this.flip.material.color.set(L.flip);
      this.halvesMat.color.set(L.halves);
      this.ringTint.set(L.ring);
      this.wholeInk.color.set(L.ink);
      this.fadeInk.color.set(L.ink);
      this.seaInk.color.set(L.ink);
      this.basketLit.color.set(L.basket);
      this.basketLit.emissive.set(L.basketGlow);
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
    // The rig's size in its rest pose, its contact shadow left out, measured before it joins the scene: the place fits this.
    const box = new Box3(), part = new Box3();
    rig.root.updateMatrixWorld(true);
    rig.root.traverse(o => { const mesh = o as Mesh; if (mesh.isMesh && mesh !== rig.shadow) box.union(part.setFromObject(mesh, true)); });
    this.rigSize = { height: box.max.y - Math.min(0, box.min.y), half: Math.max(box.max.x, -box.min.x) };
    // The shadow lies at the soles (shoes reach below the rig's origin), a hair above the sand.
    this.rigSoles = Math.min(0, box.min.y);
    rig.shadow.position.y = this.rigSoles + SHADOW_LIFT;
    this.islanderRoot.add(rig.root);
    this.placeKey = '';
    return rig;
  }

  /** A new look: frees only the old rig's own geometry and builds the new one in its place. */
  setLook(look: IslanderLook): void {
    this.islanderRoot.remove(this.islander.root);
    this.islander.dispose();
    this.islander = this.buildRig(look);
  }

  update(f: SplashFrame): void {
    this.applySky(f.sky, f.weather);
    this.placeCamera(f);
    this.placeIslander(f);
    this.placeWhole(f);
    this.placeHalves(f);
    this.placeSpray(f);
    this.placeFlip(f);
    this.placePuffs(f);
    this.placeJuice(f);
    this.placeWeather(f);
    this.placeTrails(f);
  }

  /** Flip where his pose puts him, out in the waves: nose to flukes along the screen, pitched, and rolled along his body. */
  private placeFlip(f: SplashFrame) {
    const d = f.flip;
    this.flipRoot.position.set(d.x, d.y, d.z);
    // Heading about the vertical outermost, then pitch, then roll along his body (with no heading, as ever: 'ZXY').
    this.flipRoot.rotation.copy(this.euler.set(d.roll, d.yaw ?? 0, d.pitch, 'YZX'));
    this.flipRoot.scale.setScalar(FLIP_LENGTH);
  }

  /**
   * Each sliced puffer fish where it was cut: it puffs up, then rolls back into the sea, away from the band's middle,
   * sinking below the water's surface by the time its −3 goes. It rolls no more than PUFF_ROLL either way, so its grumpy
   * face stays upright. Its nearest point stays on the halves' plane, behind every whole object. Under Reduce Motion it
   * sinks without rolling.
   */
  private placePuffs(f: SplashFrame) {
    // Its nearest point, ink outline included, on the halves' plane at its fullest. It is drawn `at.scale` (k = (D − z)/D)
    // times its size, so its centre sits where z + R·k = DEPTH.halves: z = (DEPTH.halves − R)/(1 − R/D).
    const R = (PUFFER_SIZE / 2) * PUFF_GROW * (1 + INK), z = (DEPTH.halves - R) / (1 - R / CAMERA_DISTANCE);
    this.puffs.forEach((slot, i) => {
      const p = f.puffs[i];
      slot.lit.visible = slot.ink.visible = !!p;
      if (!p) return;
      const grow = 1 + (PUFF_GROW - 1) * Math.min(1, p.age / PUFF_GROW_SECONDS), side = p.x < 0 ? -1 : 1;
      const u = Math.max(0, Math.min(1, (p.age - PUFF_ROLL_FROM) / (PUFF_SECONDS - PUFF_ROLL_FROM)));
      const at = atDepth(p.x + side * 0.08 * u, p.y * (1 - u * u) - 0.3 * u * u, z);
      for (const mesh of [slot.lit, slot.ink]) {
        mesh.position.set(at.x, at.y, at.z);
        mesh.scale.setScalar((PUFFER_SIZE / 2) * grow * at.scale);
        mesh.rotation.set(0, 0, f.reduced ? 0 : -side * u * PUFF_ROLL);
      }
    });
  }

  /** Each sliced fruit's juice: a few drops flying out from the cut and falling, in the colour of the fruit's inside. */
  private placeJuice(f: SplashFrame) {
    let n = 0;
    for (const j of f.juice) {
      const base = Math.atan2(j.dy, j.dx), fade = 1 - j.age / JUICE_SECONDS, flesh = INSIDE_COLOURS[j.look] ?? INSIDE_COLOURS[0];
      for (let k = 0; k < JUICE_DROPS && n < JUICE_SLOTS; k++) {
        const a = base + Math.PI / 2 + ((k / JUICE_DROPS) * 2 - 1) * 1.4 + (k % 2 ? Math.PI : 0), d = 0.04 + 0.5 * j.age;
        const at = atDepth(j.x + Math.cos(a) * d, j.y + Math.sin(a) * d - 1.2 * j.age * j.age, JUICE_Z), size = 0.024 * fade * at.scale;
        this.m.compose(this.v.set(at.x, at.y, at.z), this.q.identity(), this.s.set(size, size, 1));
        this.juice.setMatrixAt(n, this.m);
        this.juice.setColorAt(n, this.colour.set(flesh));
        n++;
      }
    }
    this.juice.count = n;
    this.juice.instanceMatrix.needsUpdate = true;
    if (this.juice.instanceColor) this.juice.instanceColor.needsUpdate = true;
  }

  /** Home's weather, falling straight down behind the play; none of the rain, snow or leaves under Reduce Motion. */
  private placeWeather(f: SplashFrame) {
    f.weatherPieces.forEach((p, i) => {
      if (i >= WEATHER_PIECES) return;
      const k = (CAMERA_DISTANCE - p.z) / CAMERA_DISTANCE;
      this.q.setFromAxisAngle(this.z, p.turn);
      this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.s.set(p.scale * k, p.scale * k, 1));
      this.weather.setMatrixAt(i, this.m);
    });
    this.weather.count = Math.min(WEATHER_PIECES, f.weatherPieces.length);
    this.weather.instanceMatrix.needsUpdate = true;
  }

  private placeCamera(f: SplashFrame) {
    const key = `${f.camera.left}|${f.camera.right}|${f.camera.top}|${f.camera.bottom}`;
    if (key === this.cameraKey) return;
    this.cameraKey = key;
    const p = splashCamera(f), c = this.camera;
    c.position.set(p.x, p.y, p.z);
    c.quaternion.identity();
    c.fov = p.fov;
    c.aspect = p.aspect;
    c.setViewOffset(p.offset.fullWidth, p.offset.fullHeight, p.offset.x, p.offset.y, p.offset.width, p.offset.height);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
  }

  /**
   * The Islander, standing in the view's place (feet at its foot, centred), scaled to fit it whatever they wear, and the
   * basket in the hand on the band's side with its mouth at the view's basket point, where the halves glide. Both are in
   * front of the band. The fit is measured as drawn: the posed rig's every mesh box seen through the camera (shoes below
   * the rig's origin and nearer parts drawn larger and lower included), corrected until it sits inside the place.
   */
  private placeIslander(f: SplashFrame) {
    const p = f.islander, b = f.basket;
    const key = `${p.x}|${p.y}|${p.width}|${p.height}|${b.x}|${b.y}`;
    if (key === this.placeKey) return;
    this.placeKey = key;
    // The basket, at the place's own scale, its mouth at the basket point.
    const size = p.height / SIDE_PLACE, mouth = atDepth(b.x, b.y, BASKET_Z);
    this.basket.position.set(mouth.x, mouth.y, mouth.z);
    this.basket.scale.setScalar(size * mouth.scale);
    // A first fit from the rest pose, then measured and corrected as drawn: a few rounds settle it.
    const root = this.islanderRoot, at = atDepth(p.x, p.y, ISLANDER_Z);
    let fit = ISLANDER_FIT * Math.min(p.height / this.rigSize.height, p.width / 2 / Math.max(this.rigSize.half, 1e-6));
    let foot = { x: p.x, y: p.y };
    for (let round = 0; round < 4; round++) {
      const place = atDepth(foot.x, foot.y, ISLANDER_Z);
      root.position.set(place.x, place.y, place.z);
      root.scale.setScalar(fit * at.scale);
      this.holdBasket(f, foot, fit, size);
      const box = this.drawnBox();
      const tall = box.maxY - box.minY, half = Math.max(box.maxX - foot.x, foot.x - box.minX);
      const c = Math.min(1, ISLANDER_FIT * Math.min(p.height / tall, p.width / 2 / half) / (round === 0 ? 1 : 0.999));
      fit *= c;
      // After scaling about the feet, lift the lowest drawn point to just above the place's foot and centre the body.
      const low = foot.y + c * (box.minY - foot.y), mid = foot.x + c * ((box.minX + box.maxX) / 2 - foot.x);
      foot = { x: foot.x + (p.x - mid), y: foot.y + (p.y + p.height * (1 - ISLANDER_FIT) * 0.5 - low) };
    }
    const place = atDepth(foot.x, foot.y, ISLANDER_Z);
    root.position.set(place.x, place.y, place.z);
    root.scale.setScalar(fit * at.scale);
    this.holdBasket(f, foot, fit, size);
    // The sandbar under the soles (splash p1.20): its flat top just under the shadow, which lies at the soles, so the
    // Islander stands on the sand and the shadow is on it, never above it. As wide as the place, and front to back
    // past the shadow, whatever the sky, weather or device.
    const metre = fit * at.scale, soles = place.y + metre * this.rigSoles, shadow = SHADOW_R * metre * SHORE_MARGIN * 2;
    const wide = Math.max(p.width * ISLANDER_FIT * at.scale, shadow / SHORE_TOP);
    this.shore.position.set(place.x, soles - SHADOW_LIFT * metre, place.z);
    this.shore.scale.set(wide, wide, Math.max(0.35 * wide, shadow / SHORE_TOP));
  }

  /** The posed rig as drawn, its contact shadow left out, in lagoon units: every mesh's box corners seen through the camera. */
  private drawnBox() {
    const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }, c = this.v, rig = this.islander;
    rig.root.updateMatrixWorld(true);
    this.islanderRoot.updateMatrixWorld(true);
    rig.root.traverse(o => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || mesh === rig.shadow || !mesh.visible) return;
      const g = mesh.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox!;
      for (let i = 0; i < 8; i++) {
        c.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(mesh.matrixWorld);
        const q = onLaunchPlane(c.x, c.y, c.z);
        box.minX = Math.min(box.minX, q.x); box.maxX = Math.max(box.maxX, q.x);
        box.minY = Math.min(box.minY, q.y); box.maxY = Math.max(box.maxY, q.y);
      }
    });
    return box;
  }

  /**
   * The basket arm's pose: the hand on the basket's handle, the elbow out. The rig faces the camera, so its right arm
   * (its +x) is on the screen's left. The arm on the basket's side reaches, the other hangs at the side. `foot` is the
   * lagoon point the rig's feet stand on and `fit` the lagoon units per rig metre there.
   */
  private holdBasket(f: SplashFrame, foot: { x: number; y: number }, fit: number, size: number) {
    const r = this.islander, right = f.basket.x < foot.x;
    const [arm, fore, other, otherFore] = right ? [r.armR, r.foreR, r.armL, r.foreL] : [r.armL, r.foreL, r.armR, r.foreR];
    // The rig's +x side for this arm (the rig is turned to face the camera, so its +x is the screen's −x).
    const out = right ? 1 : -1;
    // The handle's top in the rig's own metres from its feet, and the shoulder: the spine's joints up from the hips.
    const tx = -(f.basket.x - foot.x) / fit, ty = (f.basket.y + BASKET_HANDLE * size - foot.y) / fit;
    const sx = arm.position.x, sy = r.hips.position.y + r.spine.position.y + arm.position.y;
    // Two bones: the upper arm (0.25 m) and the forearm to the hand (0.28 m), the elbow bent outward.
    const a = 0.25, b = 0.28, dx = tx - sx, dy = ty - sy;
    const d = Math.max(1e-3, Math.min(a + b - 1e-3, Math.hypot(dx, dy))), phi = Math.atan2(dy, dx);
    const gamma = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
    const alpha = phi + out * gamma, ex = sx + a * Math.cos(alpha), ey = sy + a * Math.sin(alpha);
    const beta = Math.atan2(ty - ey, tx - ex);
    // A joint hangs along −y; turning it by θ about z points it at θ − 90° from +x.
    arm.rotation.set(0, 0, alpha + Math.PI / 2);
    fore.rotation.set(0, 0, beta - alpha);
    // The other arm hangs relaxed at the side, a little out.
    other.rotation.set(0, 0, -out * 0.12);
    otherFore.rotation.set(0, 0, -out * 0.08);
  }

  /** Whole objects at the engine's places, each toss's group on its own layer, oldest first. */
  private placeWhole(f: SplashFrame) {
    let group = -1, toss = Number.NaN, fade = 1;
    for (const o of f.objects) fade = Math.min(fade, Math.max(0, o.fade ?? 1));
    this.fadeLit.opacity = this.fadeInk.opacity = fade;
    this.whole.forEach((slot, i) => {
      const o = f.objects[i];
      slot.lit.visible = slot.ink.visible = !!o;
      if (!o) return;
      if (o.toss !== toss) { toss = o.toss; group = Math.min(group + 1, WHOLE_SLOTS - 1); }
      const geo = o.kind === 'puffer' ? this.pufferGeo : this.fruitGeos[o.look] ?? this.fruitGeos[0];
      const fading = (o.fade ?? 1) < 1;
      slot.lit.material = fading ? this.fadeLit : this.wholeLit;
      slot.ink.material = fading ? this.fadeInk : this.wholeInk;
      for (const [mesh, g] of [[slot.lit, geo.lit], [slot.ink, geo.ink]] as const) {
        mesh.geometry = g;
        mesh.position.set(o.x, o.y, DEPTH.whole);
        mesh.scale.setScalar(o.r);
        // A fruit's slow tumble: the body stays a ball of the engine's radius whichever way it turns. A puffer fish only
        // rocks gently on the screen's own axis, so its face and tail stay toward the child all the way.
        if (o.kind === 'puffer') mesh.rotation.set(0, 0, PUFFER_ROCK * Math.sin(o.spin));
        else mesh.rotation.set(0.3, o.spin * 0.6, o.spin);
        mesh.layers.set(group);
      }
    });
    this.groups = group + 1;
  }

  /** Each half where `halfAt` puts it, behind every whole object, its inside facing the camera, its cut along the swipe. */
  private placeHalves(f: SplashFrame) {
    const counts = this.halves.map(() => 0);
    for (const h of f.halves) {
      const look = h.look >= 0 && h.look < FRUIT_LOOKS ? h.look : 0, mesh = this.halves[look], i = counts[look];
      if (i >= HALF_SLOTS) continue;
      const at = atDepth(h.x, h.y, DEPTH.halves);
      this.q.setFromAxisAngle(this.z, h.angle + (h.side === 0 ? 0 : Math.PI));
      this.m.compose(this.v.set(at.x, at.y, at.z), this.q, this.s.setScalar(h.r * at.scale));
      mesh.setMatrixAt(i, this.m);
      counts[look] = i + 1;
    }
    this.halves.forEach((mesh, k) => { mesh.count = counts[k]; mesh.instanceMatrix.needsUpdate = true; });
    // Reduce Motion's end beat fades the halves where they are; otherwise they are solid, as every other piece.
    const fade = Math.min(1, Math.max(0, f.halvesFade ?? 1)), see = fade < 1, mat = this.halvesMat;
    if (mat.transparent !== see) { mat.transparent = see; mat.needsUpdate = true; }
    mat.opacity = fade;
  }

  private placeSpray(f: SplashFrame) {
    let n = 0;
    for (const s of f.splashes) {
      if (n >= WHOLE_SLOTS) break;
      const grow = 0.08 + 0.3 * s.age, at = atDepth(s.x, 0, DEPTH.whole);
      this.m.compose(this.v.set(at.x, at.y, at.z), this.q.identity(), this.s.set(grow * at.scale, grow * at.scale * (1 - s.age), 1));
      // In the sky's ring colour, as Flip's (round 2): white by day, toward the water at sunset and night.
      this.spray.setColorAt(n, this.ringTint);
      this.spray.setMatrixAt(n++, this.m);
    }
    // Flip's rings: at his depth on the water's surface, just behind him (his body covers the ring's middle) and far
    // behind the halves, so none ever covers a whole fruit, a puffer fish or a half. Each grows out and settles flat.
    let k = 0;
    for (const r of f.flipRings) {
      if (k++ >= FLIP_RING_SLOTS) break;
      // `r.x` is at his depth; the ring stands a little farther, under the same point on screen.
      const u = Math.min(1, Math.max(0, r.age / r.life)), at = (CAMERA_DISTANCE - FLIP_RING_Z) / CAMERA_DISTANCE, grow = (FLIP_RING_SIZE[0] + (FLIP_RING_SIZE[1] - FLIP_RING_SIZE[0]) * u) * at;
      this.m.compose(this.v.set((r.x * (CAMERA_DISTANCE - FLIP_RING_Z)) / (CAMERA_DISTANCE - FLIP_Z), 0, FLIP_RING_Z), this.q.identity(), this.s.set(grow, grow * (1 - u), 1));
      this.spray.setColorAt(n, this.ringTint);
      this.spray.setMatrixAt(n++, this.m);
    }
    this.spray.count = n;
    this.spray.instanceMatrix.needsUpdate = true;
    if (this.spray.instanceColor) this.spray.instanceColor.needsUpdate = true;
  }

  /** Each trail as a ribbon on the launch plane, drawn at DEPTH.trail where its points are: wide and bright at the head. */
  private placeTrails(f: SplashFrame) {
    const edge = this.edge;
    this.trailShown = false;
    this.trails.forEach((mesh, i) => {
      const t = f.trails[i], n = t ? trailRibbon(t.points, edge, TRAIL_POINTS) : 0;
      mesh.visible = n > 1;
      if (n < 2) { mesh.geometry.setDrawRange(0, 0); return; }
      this.trailShown = true;
      const pos = mesh.geometry.getAttribute('position') as BufferAttribute, col = mesh.geometry.getAttribute('color') as BufferAttribute;
      const from = t.points.length - n;
      for (let k = 0; k < n; k++) {
        const p = t.points[from + k], fade = Math.max(0, 1 - p.age / TRAIL_SECONDS);
        // A sea-spray sparkle: every few ticks a brighter band down the trail's middle.
        const glint = Math.round((p.age * TICKS_PER_SECOND) / 3) % 2 ? 0.9 : 1;
        const vertices = [[edge[k * 4], edge[k * 4 + 1]], [p.x, p.y], [edge[k * 4 + 2], edge[k * 4 + 3]]];
        vertices.forEach(([x, y], e) => {
          const at = atDepth(x, y, DEPTH.trail), middle = e === 1;
          pos.setXYZ(3 * k + e, at.x, at.y, at.z);
          if (middle) col.setXYZW(3 * k + e, glint, glint, glint, 0.35 + 0.6 * fade);
          else col.setXYZW(3 * k + e, 0.17, 0.7, 0.82, 0.15 + 0.6 * fade);
        });
      }
      pos.needsUpdate = col.needsUpdate = true;
      mesh.geometry.setDrawRange(0, (n - 1) * 12);
    });
  }

  /**
   * Layer 0 (the scenery, the halves, the Islander and the oldest toss's whole objects), then each later toss's group
   * after clearing depth, then the trail last with no depth test, on every frame that has one. The renderer and the
   * camera are put back however a pass ends.
   */
  render(renderer: WebGLRenderer): void {
    // The waterline plane is set on the whole objects' own materials, which three clips only with local clipping on.
    renderer.localClippingEnabled = true;
    const layers = this.camera.layers;
    layers.set(0);
    renderer.render(this.scene, this.camera);
    const clears = renderer.autoClear;
    try {
      renderer.autoClear = false;
      for (let g = 1; g < this.groups; g++) {
        renderer.clearDepth();
        layers.set(g);
        renderer.render(this.scene, this.camera);
      }
      if (this.trailShown) {
        layers.set(TRAIL_LAYER);
        renderer.render(this.scene, this.camera);
      }
    } finally {
      layers.set(0);
      renderer.autoClear = clears;
    }
  }

  /** Draw calls and triangles this frame costs, every layer's pass together, read from the scene graph. */
  measureFrameStats(): SplashFrameStats {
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
    return { geometries: [...this.fixedGeometries, this.weather.geometry], materials: [...this.extraMaterials, m.lit, m.gold, m.ink, m.glow, m.litFlat, m.glowFlat, m.shadow] };
  }

  /**
   * The whole-object looks, each built once with the scene and shared by every slot and every toss: one geometry per
   * fruit look, the sleepy puffer fish and the puffed one. They belong to the world, so a caller reads them and never
   * frees them; `dispose` frees them with the scene.
   */
  looks(): { fruit: readonly BufferGeometry[]; puffer: BufferGeometry; puffed: BufferGeometry } {
    return { fruit: this.fruitGeos.map(f => f.lit), puffer: this.pufferGeo.lit, puffed: this.puffedGeo };
  }

  /** Frees every geometry, instance buffer and material, each exactly once. The Islander frees only its own geometry. */
  dispose(): void {
    const rigOwn = new Set<BufferGeometry>();
    this.islander.root.traverse(o => { const mesh = o as Mesh; if (mesh.isMesh) rigOwn.add(mesh.geometry); });
    this.islander.dispose();
    const geometries = new Set<BufferGeometry>(), materials = new Set<Material>(), instanced = new Set<InstancedMesh>();
    this.scene.traverse((o: Object3D) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(mat);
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
  }
}
