/**
 * What makes each world its own place: its ground, the scenery beside the playfield, its light, and
 * the things only it has (moored outriggers, lanterns and lit windows, mangroves, rain, sea birds).
 * `CrossingWorld` draws the rules' pieces (vehicles, rides, shells, crossing lights) the same way in
 * every world and asks this module for the rest, row by row, so Endless can show two worlds at once.
 *
 * Everything for every world the round can show is built with the scene. Moving into the next world
 * only fills pools that were empty, so no frame builds anything. Nothing here stands on a square a
 * child can hop on, and nothing here is solid in the rules: latte stones and turtles are beside the
 * playfield in every world.
 */
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  InstancedBufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type BufferGeometry,
  type Material,
  type OrthographicCamera,
  type Scene,
} from 'three';
import type { WorldId } from '../../../types';
import type { SceneMaterials } from '../../../kit3d/paint';
import { hashInt, isBoxVisible, makeBatch, makeOutlinedBatch, pushMatrix, type CullView, type InstancedBatch, type OutlinedBatch, type PieceCullBounds } from './batches';
import { gridToWorld } from './camera';
import { crossingLook, type CrossingWorldLook } from './look';
import { borderBoulder, borderHibiscus, borderPalm, latteStone, seaTurtle } from './pieces';
import { lagoonRowStrip, restRowStrip, roadRowStrip, ROW_SURFACE_Y, tramRowStrip, type CrossingRowKind } from './rows';
import { blendAt, LIGHT_LEAD, sceneryWorlds, shareOf, worldAtRow, type Scenery, type SceneryBlend } from './scenery';
import {
  busLamps,
  carLamps,
  coralHead,
  headlightBeam,
  lanternFlame,
  lanternPost,
  lightPool,
  mangroveClump,
  mangroveTree,
  moonOnWater,
  mooredOutrigger,
  puddle,
  puddleAt,
  puddleRing,
  PUDDLES_PER_ROW,
  RAIN_PERIOD,
  rainShelter,
  rainStreaks,
  seaBird,
  tramLamps,
  type Puddle,
} from './worldPieces';

/** One world's ground: a pool for each row look. */
export type GroundSet = Record<'sandLight' | 'sandDark' | 'grassLight' | 'grassDark' | 'roadPlain' | 'roadDashed' | 'tramRail' | 'lagoonLight' | 'lagoonDark', InstancedBatch>;

export const REST_BORDER_COLS: readonly number[] = [-3, -2, -1, 9, 10, 11];
const SIDES: readonly (-1 | 1)[] = [-1, 1];

/** Beside a rest strip. A world's list is its mix: a square's hash picks one of the ten. */
type Edge = 'palm' | 'hibiscus' | 'boulder' | 'lantern' | 'tree' | 'bird' | 'glider' | 'turtle';
const COAST: readonly Edge[] = ['palm', 'palm', 'palm', 'palm', 'palm', 'hibiscus', 'hibiscus', 'hibiscus', 'boulder', 'boulder'];
const EDGES: Record<WorldId, readonly Edge[]> = {
  w1: COAST,
  w2: ['palm', 'palm', 'palm', 'palm', 'palm', 'hibiscus', 'hibiscus', 'hibiscus', 'hibiscus', 'boulder'],
  w3: ['lantern', 'lantern', 'lantern', 'lantern', 'lantern', 'palm', 'palm', 'turtle', 'hibiscus', 'boulder'],
  w4: ['tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'tree', 'turtle', 'boulder'],
  w5: ['palm', 'palm', 'palm', 'palm', 'hibiscus', 'hibiscus', 'hibiscus', 'hibiscus', 'turtle', 'boulder'],
  w6: ['bird', 'bird', 'bird', 'bird', 'bird', 'glider', 'glider', 'glider', 'boulder', 'turtle'],
  learn: COAST,
};
/** The far columns fill one square in this many; the mangroves' shade and the birds fill more. */
const FAR_EVERY: Record<WorldId, number> = { w1: 3, w2: 3, w3: 2, w4: 1, w5: 3, w6: 2, learn: 3 };

type EdgePiece = { readonly bounds: PieceCullBounds; readonly shadow: number };
const EDGE_PIECES: Record<Edge, EdgePiece> = {
  palm: { bounds: { halfX: 0.66, halfZ: 0.66, minY: -0.03, maxY: 1.66 }, shadow: 1 },
  hibiscus: { bounds: { halfX: 0.6, halfZ: 0.6, minY: -0.06, maxY: 0.62 }, shadow: 0.9 },
  boulder: { bounds: { halfX: 0.6, halfZ: 0.6, minY: -0.07, maxY: 0.61 }, shadow: 0.92 },
  lantern: { bounds: { halfX: 1.3, halfZ: 1.3, minY: -0.02, maxY: 1.52 }, shadow: 0.45 },
  tree: { bounds: { halfX: 0.62, halfZ: 0.62, minY: -0.05, maxY: 1.6 }, shadow: 1.25 },
  bird: { bounds: { halfX: 0.46, halfZ: 0.46, minY: -0.02, maxY: 0.54 }, shadow: 0.5 },
  glider: { bounds: { halfX: 0.8, halfZ: 0.8, minY: -0.02, maxY: 1.7 }, shadow: 0.6 },
  turtle: { bounds: { halfX: 0.62, halfZ: 0.62, minY: -0.08, maxY: 0.32 }, shadow: 0.9 },
};
const BOULDER = EDGE_PIECES.boulder.bounds;
const LATTE: PieceCullBounds = { halfX: 0.52, halfZ: 0.52, minY: -0.02, maxY: 1.28 };
const TURTLE = EDGE_PIECES.turtle.bounds;
const OUTRIGGER: PieceCullBounds = { halfX: 1.4, halfZ: 0.5, minY: -0.05, maxY: 1.72 };
const SHELTER: PieceCullBounds = { halfX: 1.35, halfZ: 0.55, minY: -0.02, maxY: 1.35 };
const PUDDLE: PieceCullBounds = { halfX: 0.78, halfZ: 0.4, minY: 0, maxY: 0.02 };
/** Middle of an outrigger's mooring and of a shelter with its umbrella, in squares from the middle column: clear of the next square in. */
const MOORING = 7.1;
const SHELTER_AT = 7.15;

/**
 * How fast a world's own water eases toward its neighbour's near a border: 0 keeps its own colour, 1 is
 * half way at the border, 2 is all the way. Night sand and wet roads lie close to a brighter world's
 * water, so those two nearly keep their own and their neighbours do the changing.
 */
const WATER_LEAN: Record<WorldId, number> = { w1: 1, w2: 1.8, w3: 0.1, w4: 2, w5: 0.2, w6: 1, learn: 1 };

/** Vehicles that carry lamps at night: how far their nose is from their middle, and how high the beam lies. */
type LampKind = 'car' | 'bus' | 'tram' | 'tramCar';
const NOSE: Record<LampKind, number> = { car: 0.93, bus: 1.45, tram: 4.45, tramCar: 1.45 };

/** Seconds for a ring to spread in a puddle, and the rain's fall in world units a second. */
const RING_SECONDS = 1.1;
const RAIN_SPEED = 9;
const RAIN_OPACITY = 0.78;

export type DressedRow = { readonly row: number; readonly kind: CrossingRowKind };

export class WorldDressing {
  /** Every pool made here, for the scene to empty and fill with its own. */
  readonly batches: InstancedBatch[] = [];
  readonly grounds = new Map<WorldId, GroundSet>();
  /** Mangrove Channels' solid square; the scene draws it where the rules have a palm or a hibiscus. */
  readonly clumps: OutlinedBatch | null = null;

  readonly borderPalms: InstancedBatch;
  readonly borderHibiscus: InstancedBatch;
  readonly borderBoulders: InstancedBatch;
  readonly latteStones: InstancedBatch;
  readonly seaTurtles: InstancedBatch;
  private readonly outriggers: InstancedBatch | null = null;
  private readonly corals: InstancedBatch | null = null;
  private readonly lanterns: InstancedBatch | null = null;
  private readonly flames: InstancedBatch | null = null;
  private readonly trees: InstancedBatch | null = null;
  private readonly shelters: InstancedBatch | null = null;
  private readonly puddles: InstancedBatch | null = null;
  private readonly rings: InstancedBatch | null = null;
  private readonly birds: InstancedBatch | null = null;
  private readonly gliders: InstancedBatch | null = null;
  private readonly lamps: Record<LampKind, InstancedBatch> | null = null;
  private readonly beams: InstancedBatch | null = null;
  private readonly warmPools: InstancedBatch | null = null;
  private readonly coolPools: InstancedBatch | null = null;
  private waterMaterial: MeshLambertMaterial | undefined;
  private readonly moon: Mesh | null = null;
  private readonly rain: Mesh | null = null;

  private readonly hemi: HemisphereLight;
  private readonly sun: DirectionalLight;
  private readonly background: Color;
  /** Each world's light as colours ready to mix. */
  private readonly lights = new Map<WorldId, { look: CrossingWorldLook; background: Color; sky: Color; ground: Color; sun: Color; water: Color; waterDeep: Color }>();
  private readonly blend: SceneryBlend = { from: 'w1', to: 'w1', t: 0 };
  private readonly tint = new Color();
  private readonly pt: [number, number, number] = [0, 0, 0];
  private readonly wet: Puddle = { x: 0, z: 0, size: 0 };

  constructor(
    scene: Scene,
    readonly scenery: Scenery,
    materials: SceneMaterials,
    private readonly shadowDiscs: InstancedBatch,
    rows: number,
    owned: BufferGeometry[],
  ) {
    const worlds = sceneryWorlds(scenery),
      has = (w: WorldId) => worlds.includes(w),
      pool = (name: string, geo: BufferGeometry, capacity: number, mat: Material = materials.lit, order = 0) => {
        owned.push(geo);
        const b = makeBatch(name, scene, geo, mat, capacity, order);
        this.batches.push(b);
        return b;
      };
    // Light that fades out at its edge. One material: the moon and the rain have their own, to fade in and out.
    const haze = () => new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }),
      // Made only where something wears it: the scene frees the materials it finds on its meshes.
      light = has('w3') || has('w5') ? haze() : undefined;

    for (const w of worlds) {
      const look = crossingLook(w),
        // Only Endless tints its water, one colour to a row; a material of its own keeps that apart from everything else.
        water = scenery === 'endless' ? this.waterMaterial ??= new MeshLambertMaterial({ vertexColors: true }) : materials.lit,
        strip = (name: string, geo: BufferGeometry) => pool(`${w}.${name}`, geo, rows),
        lagoon = (name: string, geo: BufferGeometry) => {
          const b = pool(`${w}.${name}`, geo, rows, water);
          if (scenery === 'endless') b.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(rows * 3).fill(1), 3);
          return b;
        };
      this.grounds.set(w, {
        sandLight: strip('sandLight', restRowStrip('sand', false, look)),
        sandDark: strip('sandDark', restRowStrip('sand', true, look)),
        grassLight: strip('grassLight', restRowStrip('grass', false, look)),
        grassDark: strip('grassDark', restRowStrip('grass', true, look)),
        roadPlain: strip('roadPlain', roadRowStrip(false, false, look)),
        roadDashed: strip('roadDashed', roadRowStrip(true, true, look)),
        tramRail: strip('tramRail', tramRowStrip(look)),
        lagoonLight: lagoon('lagoonLight', lagoonRowStrip(false, look)),
        lagoonDark: lagoon('lagoonDark', lagoonRowStrip(true, look)),
      });
      this.lights.set(w, {
        look,
        background: new Color(look.background),
        sky: new Color(look.hemiSky),
        ground: new Color(look.hemiGround),
        sun: new Color(look.sunColor),
        water: new Color(look.water),
        waterDeep: new Color(look.waterDeep),
      });
    }

    // Beside the playfield: at most one piece to each of the six border squares of a row.
    const perRow = rows * REST_BORDER_COLS.length;
    this.borderPalms = pool('borderPalms', borderPalm(), perRow);
    this.borderHibiscus = pool('borderHibiscus', borderHibiscus(), perRow);
    this.borderBoulders = pool('borderBoulders', borderBoulder(), perRow);
    this.latteStones = pool('latteStones', latteStone(), rows * 2);
    this.seaTurtles = pool('seaTurtles', seaTurtle(), perRow);
    if (has('w2')) {
      this.outriggers = pool('outriggers', mooredOutrigger(), rows * 2);
      this.corals = pool('corals', coralHead(), rows * 4);
    }
    if (has('w3')) {
      this.lanterns = pool('lanterns', lanternPost(), perRow);
      this.flames = pool('flames', lanternFlame(), perRow, materials.glow);
      this.lamps = {
        car: pool('lamps.car', carLamps(), rows * 6, materials.glow),
        bus: pool('lamps.bus', busLamps(), rows * 5, materials.glow),
        tram: pool('lamps.tram', tramLamps(3), rows * 2, materials.glow),
        tramCar: pool('lamps.tramCar', tramLamps(1), rows * 5, materials.glow),
      };
      this.beams = pool('beams', headlightBeam(), rows * 6, light);
      // Lanterns, crossing posts and shells each stand in their own pool of light.
      this.warmPools = pool('warmPools', lightPool('#FFCB6B', 0.6), rows * (REST_BORDER_COLS.length + 9 + 2), light);
      this.coolPools = pool('coolPools', lightPool('#DDEBFF', 0.72), 1, light);
      this.moon = this.still(scene, moonOnWater(), haze(), 0, owned);
    }
    if (has('w4')) {
      const clumps = makeOutlinedBatch('clumps', scene, mangroveClump(), materials, rows * 9, owned);
      this.batches.push(clumps.lit, clumps.ink);
      this.clumps = clumps;
      this.trees = pool('trees', mangroveTree(), perRow);
    }
    if (has('w5')) {
      this.shelters = pool('shelters', rainShelter(), rows * 2);
      // Under the vehicles' shadows, and the rings over them.
      this.puddles = pool('puddles', puddle(crossingLook('w5').puddle), rows * PUDDLES_PER_ROW, light, -2);
      this.rings = pool('rings', puddleRing(), rows * PUDDLES_PER_ROW, light);
      const rain = haze();
      // In front of everything, so it is drawn last and never meets the scene's depth.
      rain.depthTest = false;
      this.rain = this.still(scene, rainStreaks(), rain, 10, owned);
    }
    if (has('w6')) {
      this.birds = pool('birds', seaBird(false), perRow);
      this.gliders = pool('gliders', seaBird(true), perRow);
    }

    const first = this.lights.get(worlds[0])!;
    this.background = first.background.clone();
    scene.background = this.background;
    this.hemi = new HemisphereLight(first.look.hemiSky, first.look.hemiGround, first.look.hemiIntensity);
    this.sun = new DirectionalLight(first.look.sunColor, first.look.sunIntensity);
    this.sun.position.set(-7, 11, 5);
    scene.add(this.hemi, this.sun);
  }
  private still(scene: Scene, geo: BufferGeometry, material: Material, order: number, owned: BufferGeometry[]) {
    const m = new Mesh(geo, material);
    m.frustumCulled = false;
    m.visible = false;
    m.renderOrder = order;
    owned.push(geo);
    scene.add(m);
    return m;
  }

  worldAt(row: number): WorldId {
    return worldAtRow(this.scenery, row);
  }

  /** The row's ground strip. Near the seam between two worlds its water leans toward the other world's. */
  ground(r: DressedRow, dashed: boolean, z: number) {
    const world = this.worldAt(r.row),
      g = this.grounds.get(world)!,
      alt = Math.abs(r.row) % 2 === 1;
    switch (r.kind) {
      case 'sand':
        return pushMatrix(alt ? g.sandDark : g.sandLight, 0, 0, z);
      case 'grass':
        return pushMatrix(alt ? g.grassDark : g.grassLight, 0, 0, z);
      case 'road':
        return pushMatrix(dashed ? g.roadDashed : g.roadPlain, 0, 0, z);
      case 'tram':
        return pushMatrix(g.tramRail, 0, 0, z);
      case 'lagoon': {
        const b = alt ? g.lagoonDark : g.lagoonLight;
        if (b.mesh.instanceColor) this.tintWater(b, r.row, world, alt);
        pushMatrix(b, 0, 0, z);
      }
    }
  }
  private tintWater(b: InstancedBatch, row: number, world: WorldId, alt: boolean) {
    // A full pool draws no more rows: leave the last one its own colour.
    if (b.count >= b.capacity) return;
    const key = alt ? 'waterDeep' : 'water',
      own = this.lights.get(world)![key],
      // Half a row on, so the two rows that meet at the seam are the same distance from its middle.
      mix = blendAt(this.scenery, row + 0.5, this.blend),
      next = mix.from === world ? mix.to : mix.from,
      c = this.tint.copy(own).lerp(this.lights.get(next)![key], Math.min(1, (1 - shareOf(mix, world)) * WATER_LEAN[world]));
    b.mesh.instanceColor!.setXYZ(b.count, c.r / own.r, c.g / own.g, c.b / own.b);
    b.mesh.instanceColor!.needsUpdate = true;
  }

  /** Lit windows, headlights and their beam on the road, where it is night. */
  vehicle(kind: LampKind, row: number, x: number, y: number, z: number, direction: 1 | -1, ry: number) {
    if (!this.lamps || this.worldAt(row) !== 'w3') return;
    pushMatrix(this.lamps[kind], x, y, z, ry);
    pushMatrix(this.beams!, x + direction * NOSE[kind], y + 0.02, z, ry);
  }
  /** A small pool of warm light on the ground at night: under a shell, or at a crossing post's foot. */
  glow(row: number, x: number, y: number, z: number, size: number) {
    if (this.warmPools && this.worldAt(row) === 'w3') pushMatrix(this.warmPools, x, y, z, 0, size, 1, size);
  }

  /** Everything beside one row's nine columns, and the puddles on it. */
  border(r: DressedRow, beforeTram: boolean, clock: number, still: boolean, view: Readonly<CullView>) {
    const world = this.worldAt(r.row);
    if (r.kind === 'sand' || r.kind === 'grass') this.besideRest(r.row, world, beforeTram, clock, still, view);
    else if (r.kind === 'lagoon') this.besideLagoon(r.row, world, clock, still, view);
    if (world === 'w5' && r.kind !== 'lagoon' && r.kind !== 'tram') this.rainOn(r, clock, still, view);
  }

  private besideRest(row: number, world: WorldId, beforeTram: boolean, clock: number, still: boolean, view: Readonly<CullView>) {
    const z = -row, y = 0.03, pt = this.pt;
    // Canoe Lagoon's beach is one square wide, then open water; Rainy Coast's shelter takes two squares.
    let shelter = 0;
    if (world === 'w2' || world === 'w5')
      for (const side of SIDES) {
        const h = hashInt(row * 61 + side * 29 + 5);
        if (world === 'w2') this.mooring(row, side, h, clock, still, view);
        else if (h % 3 === 0) {
          shelter |= side < 0 ? 1 : 2;
          const x = side * SHELTER_AT;
          if (isBoxVisible(x, y, z, SHELTER, view)) pushMatrix(this.shelters!, x, y, z, 0);
        }
      }
    for (let i = 0; i < REST_BORDER_COLS.length; i++) {
      const col = REST_BORDER_COLS[i],
        near = col === -1 || col === 9;
      // Keep the squares beside a tram crossing clear, so nothing hides its lamps or stands on its posts.
      if (beforeTram && near) continue;
      if (!near && (world === 'w2' || (shelter & (col < 0 ? 1 : 2)) !== 0)) continue;
      const h = hashInt(row * 97 + col * 31 + 7);
      if (!near && h % FAR_EVERY[world] !== 0) continue;
      gridToWorld(row, col, y, pt);
      const x = pt[0];
      if ((col === -1 && Math.abs(row) % 4 === 0) || (col === 9 && Math.abs(row) % 4 === 2)) {
        if (!isBoxVisible(x, y, z, LATTE, view)) continue;
        pushMatrix(this.latteStones, x, y, z, col < 0 ? 0.22 : -0.22);
        pushMatrix(this.shadowDiscs, x, y + 0.015, z, 0, 0.92, 1, 0.92);
        continue;
      }
      const edge = EDGES[world][(h >>> 8) % 10];
      if (!isBoxVisible(x, y, z, EDGE_PIECES[edge].bounds, view)) continue;
      this.edge(edge, x, y, z, h, clock, still);
    }
  }
  private edge(edge: Edge, x: number, y: number, z: number, h: number, clock: number, still: boolean) {
    const rot = ((h >>> 4) % 8) * (Math.PI / 4),
      shade = EDGE_PIECES[edge].shadow;
    let sx = 0, sz = 0;
    switch (edge) {
      case 'palm':
        pushMatrix(this.borderPalms, x, y, z, rot);
        sx = 0.06;
        sz = 0.05;
        break;
      case 'hibiscus':
        pushMatrix(this.borderHibiscus, x, y, z, rot);
        break;
      case 'boulder':
        pushMatrix(this.borderBoulders, x, y, z, rot);
        break;
      case 'tree': {
        const tall = 0.9 + ((h >>> 12) % 4) * 0.07;
        pushMatrix(this.trees!, x, y, z, rot, 1, tall, 1);
        break;
      }
      case 'lantern':
        pushMatrix(this.lanterns!, x, y, z, 0);
        pushMatrix(this.flames!, x, y, z, 0);
        pushMatrix(this.warmPools!, x, y + 0.02, z, 0, 1.25, 1, 1.25);
        break;
      case 'bird':
        // Standing about on the sand, each facing its own way.
        pushMatrix(this.birds!, x, y, z, rot);
        break;
      case 'glider': {
        const bob = still ? 0 : Math.sin(clock * 1.7 + h % 7) * 0.09;
        pushMatrix(this.gliders!, x, y + 0.95 + bob, z, rot);
        break;
      }
      case 'turtle':
        // Up on the sand for a rest, low enough that the sand covers the ripple it swims in.
        pushMatrix(this.seaTurtles, x, y - 0.015, z, rot);
        break;
    }
    pushMatrix(this.shadowDiscs, x + sx, y + 0.015, z + sz, 0, shade, 1, shade);
  }
  /** Canoe Lagoon: the water beside the beach holds an outrigger at its mooring, or a turtle. */
  private mooring(row: number, side: -1 | 1, h: number, clock: number, still: boolean, view: Readonly<CullView>) {
    const z = -row, y = ROW_SURFACE_Y.lagoon, x = side * MOORING,
      bob = still ? 0 : Math.sin(clock * 1.6 + row * 1.3 + side) * 0.02;
    if (h % 5 < 3) {
      if (isBoxVisible(x, y, z, OUTRIGGER, view)) pushMatrix(this.outriggers!, x, y + 0.02 + bob, z, side < 0 ? 0 : Math.PI);
    } else if (isBoxVisible(x, y, z, TURTLE, view)) pushMatrix(this.seaTurtles, x, y + 0.02 + bob, z, side < 0 ? 0.25 : Math.PI - 0.25);
  }

  /** Turtles and reef stay out past the farthest any log, raft or canoe travels (|x| = 9.5). */
  private besideLagoon(row: number, world: WorldId, clock: number, still: boolean, view: Readonly<CullView>) {
    const z = -row, y = ROW_SURFACE_Y.lagoon, pt = this.pt,
      reef = world === 'w2' ? this.corals! : this.borderBoulders;
    for (const side of SIDES) {
      const h = hashInt(row * 131 + side * 53 + 19);
      if (h % 3 !== 0) {
        const jitter = ((h >>> 4) % 2) * 0.45;
        gridToWorld(row, side < 0 ? -6.1 - jitter : 14.1 + jitter, y, pt);
        if (isBoxVisible(pt[0], y, z, TURTLE, view)) {
          const bob = still ? 0 : Math.sin(clock * 2.1 + row * 1.3 + side) * 0.02;
          pushMatrix(this.seaTurtles, pt[0], y + 0.02 + bob, z, side < 0 ? 0.25 : Math.PI - 0.25);
        }
      }
      const far = ((h >>> 5) % 2) * 0.8;
      gridToWorld(row, side < 0 ? -7.4 - far : 15.4 + far, y, pt);
      if (isBoxVisible(pt[0], y, z, BOULDER, view)) pushMatrix(reef, pt[0], y + 0.02, z, ((h >>> 5) % 8) * 0.7);
    }
  }

  /** The puddles on a row and a drop's ring spreading in each; half spread and still with Reduce Motion. */
  private rainOn(r: DressedRow, clock: number, still: boolean, view: Readonly<CullView>) {
    const y = ROW_SURFACE_Y[r.kind] + (r.kind === 'road' ? 0.01 : 0.014), p = this.wet;
    for (let i = 0; i < PUDDLES_PER_ROW; i++) {
      puddleAt(r.row, i, p);
      const z = -r.row + p.z;
      // Beside the playfield the ground stands a little higher, and road and rails do not.
      const up = i > 0 && r.kind !== 'road' ? 0.03 : 0;
      if (!isBoxVisible(p.x, y + up, z, PUDDLE, view)) continue;
      pushMatrix(this.puddles!, p.x, y + up, z, 0, p.size, 1, p.size);
      const u = still ? 0.5 : (clock / RING_SECONDS + (hashInt(r.row * 7 + i) % 16) / 16) % 1,
        size = p.size * (0.15 + 0.45 * u);
      pushMatrix(this.rings!, p.x, y + up + 0.003, z, 0, size, 1, size * 0.5);
    }
  }

  /** The light over the whole view, eased by how far along the camera is. */
  light(camRow: number) {
    if (this.scenery !== 'endless') return;
    const mix = blendAt(this.scenery, camRow + LIGHT_LEAD, this.blend),
      a = this.lights.get(mix.from)!, b = this.lights.get(mix.to)!, t = mix.t;
    this.background.copy(a.background).lerp(b.background, t);
    this.hemi.color.copy(a.sky).lerp(b.sky, t);
    this.hemi.groundColor.copy(a.ground).lerp(b.ground, t);
    this.hemi.intensity = a.look.hemiIntensity + (b.look.hemiIntensity - a.look.hemiIntensity) * t;
    this.sun.color.copy(a.sun).lerp(b.sun, t);
    this.sun.intensity = a.look.sunIntensity + (b.look.sunIntensity - a.look.sunIntensity) * t;
  }

  /**
   * The moon in the water, the Islander's own pool of moonlight, and the rain. Each fades with its
   * world's share of the light. The rain hangs in front of the camera and falls by sliding one
   * repeat of its streaks; with Reduce Motion it hangs still.
   */
  sky(camRow: number, view: Readonly<CullView>, camera: OrthographicCamera, islander: { x: number; y: number; z: number; shown: boolean }, clock: number, still: boolean) {
    const mix = blendAt(this.scenery, camRow + LIGHT_LEAD, this.blend);
    if (this.moon) {
      const night = shareOf(mix, 'w3');
      this.moon.visible = night > 0;
      (this.moon.material as MeshBasicMaterial).opacity = night;
      // Under the land and over the water, up and to the right of the Islander.
      this.moon.position.set(view.camX - 1.3, ROW_SURFACE_Y.lagoon + 0.02, view.camZ - 6.4);
      // It goes out with them while a hit or a splash hides them.
      if (night > 0 && islander.shown) pushMatrix(this.coolPools!, islander.x, islander.y, islander.z, 0, 1.05 * night, 1, 1.05 * night);
    }
    if (this.rain) {
      const wet = shareOf(mix, 'w5'),
        m = this.rain;
      m.visible = wet > 0;
      (m.material as MeshBasicMaterial).opacity = RAIN_OPACITY * wet;
      m.quaternion.copy(camera.quaternion);
      m.position.set(0, still ? 0 : -((clock * RAIN_SPEED) % RAIN_PERIOD), -1).applyQuaternion(camera.quaternion).add(camera.position);
      // The camera's frame is not centred on its own position: hang the rain in the middle of it.
      m.translateY((camera.top + camera.bottom) / 2 + RAIN_PERIOD / 2);
      m.translateX((camera.left + camera.right) / 2);
    }
  }
}
