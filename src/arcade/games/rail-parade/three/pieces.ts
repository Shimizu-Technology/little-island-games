/**
 * Rail Parade's own low-poly pieces, all original: Rilla the Guam rail in her four outfits, her
 * chicks, the brown tree snake, the mango, the cosy nest, hedges, the fence, the lawn, the snake's
 * shaded lane, learning tiles and the garden beyond the fence (ferns, bamboo, flowers, palms and
 * mango trees). One square is one unit; models stand at y = 0 and face -z, as the Islander does.
 */
import { Box3, PlaneGeometry, Vector3, type BufferGeometry } from 'three';
import type { OutfitId } from '../../../progress';
import { ball, box, capsule, cone, cyl, merge, paint, rbox } from '../../../kit3d/paint';
import { COS_EL, SIN_EL, BOTTOM_REACH } from './camera';
import { ACTOR_COLOURS as C, FOLIAGE_TRIM, WEAR, type FoliageTrim, type GardenLook } from './look';

/** Ground footprints, in squares (spec: Character and pickup scale). */
export const FOOTPRINT = {
  islander: 0.82,
  rilla: 0.75,
  chick: 0.62,
  /** The last chick of a long line; chicks taper toward it (Google Snake's 0.80 → 0.55 body). */
  chickTail: 0.5,
  mango: 0.8,
  nest: 0.95,
  hedge: 0.96,
  tile: 0.86,
  snakeHead: 0.62,
} as const;

/**
 * The fence runs this far outside the playable squares: far enough that the Islander, mid-stride
 * on an edge square or turned to the child on the far row, never puts a foot, hand or hair
 * through it. Its outer post and ink line still sit inside the view's SIDE_REACH.
 */
export const FENCE_GAP = 0.39;

const PI = Math.PI;
const _box = new Box3(), _size = new Vector3();

/** Widest ground extent (x or z) of a geometry. */
export function footprintOf(geo: BufferGeometry): number {
  geo.computeBoundingBox();
  _box.copy(geo.boundingBox!).getSize(_size);
  return Math.max(_size.x, _size.z);
}

/** Scale a model uniformly so its widest ground extent is `footprint` squares. */
function fit(geo: BufferGeometry, footprint: number): BufferGeometry {
  const s = footprint / footprintOf(geo);
  geo.scale(s, s, s);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ---------------------------------------------------------------------------------------------
// Rilla and her chicks

/** What Rilla wears on her head for each closet outfit. */
function rillaWear(outfit: OutfitId): BufferGeometry[] {
  switch (outfit) {
    case 'island': {
      // A little island flower tucked behind her eye.
      const at: [number, number, number] = [0.12, 0.73, -0.13];
      return [
        ...[0, 1, 2, 3, 4].map(i => {
          const a = (i / 5) * PI * 2;
          return ball(0.045, [at[0] + Math.cos(a) * 0.045, at[1] + Math.sin(a) * 0.045, at[2]], WEAR.flower, 6, [1, 1, 0.5]);
        }),
        ball(0.03, [at[0], at[1], at[2] - 0.015], WEAR.flowerMiddle, 6),
      ];
    }
    case 'sunhat':
      return [
        cyl(0.21, 0.21, 0.026, [0, 0.74, -0.18], WEAR.brim, 14),
        cyl(0.088, 0.1, 0.09, [0, 0.795, -0.18], WEAR.straw, 12),
        cyl(0.102, 0.102, 0.026, [0, 0.77, -0.18], WEAR.band, 12),
      ];
    case 'explorer':
      return [
        // Snorkel mask over both eyes, its strap, and the snorkel.
        rbox(0.27, 0.085, 0.05, [0, 0.64, -0.29], WEAR.glass, 0.02),
        rbox(0.29, 0.1, 0.035, [0, 0.64, -0.265], WEAR.frame, 0.02),
        cyl(0.152, 0.152, 0.03, [0, 0.64, -0.19], WEAR.frame, 12),
        cyl(0.032, 0.032, 0.26, [0.17, 0.77, -0.2], WEAR.snorkel, 6),
        ball(0.042, [0.17, 0.9, -0.2], WEAR.snorkel, 6),
      ];
    case 'starlight':
      return [
        // A gold star on her crown and a lilac sash round her neck.
        ball(0.06, [0, 0.82, -0.18], WEAR.star, 8),
        ...[0, 1, 2, 3, 4].map(i => {
          const a = (i / 5) * PI * 2;
          return cone(0.045, 0.09, [Math.sin(a) * 0.08, 0.82 + Math.cos(a) * 0.08, -0.18], WEAR.star, 5, [0, 0, -a]);
        }),
        cyl(0.13, 0.15, 0.06, [0, 0.45, -0.11], WEAR.sash, 12),
        ball(0.045, [0.04, 0.44, -0.25], WEAR.star, 6),
      ];
  }
}

/** Rilla the Guam rail, about 0.75 square long, in one outfit. */
export function rillaModel(outfit: OutfitId): BufferGeometry {
  const parts: BufferGeometry[] = [
    // A plump body, darker back and folded wings.
    ball(0.27, [0, 0.31, 0.02], C.railBack, 14, [0.9, 0.8, 1.05]),
    ball(0.21, [0, 0.39, 0.07], C.railBackDark, 12, [0.82, 0.5, 1.0]),
    ball(0.16, [-0.18, 0.33, 0.05], C.railBackDark, 10, [0.35, 0.6, 1.1]),
    ball(0.16, [0.18, 0.33, 0.05], C.railBackDark, 10, [0.35, 0.6, 1.1]),
    // Barred belly: pale underparts with dark bars on the flanks.
    ball(0.22, [0, 0.22, -0.02], C.railBarLight, 12, [0.92, 0.66, 1.0]),
    ...[0.155, 0.205, 0.255].map(y => cyl(0.205 - Math.abs(y - 0.205) * 0.5, 0.205 - Math.abs(y - 0.205) * 0.5, 0.024, [0, y, 0.0], C.railBarDark, 14)),
    // Short dark tail, cocked up.
    cone(0.075, 0.12, [0, 0.4, 0.28], C.railBackDark, 6, [PI / 2 + 0.6, 0, 0]),
    // A tall neck, head, grey brow and throat: she stands above her chicks.
    ball(0.12, [0, 0.47, -0.13], C.railHead, 10, [1, 1.3, 1]),
    ball(0.15, [0, 0.62, -0.19], C.railHead, 14),
    capsule(0.028, 0.13, [-0.095, 0.67, -0.2], C.railBrow, [PI / 2, 0, 0], 6),
    capsule(0.028, 0.13, [0.095, 0.67, -0.2], C.railBrow, [PI / 2, 0, 0], 6),
    ball(0.085, [0, 0.55, -0.27], C.railBrow, 8, [1, 0.8, 0.8]),
    // Her long rail's bill.
    cone(0.042, 0.15, [0, 0.59, -0.39], C.railBill, 8, [-PI / 2, 0, 0]),
    // Eyes: bright and set to the sides, readable from above.
    ...[-1, 1].flatMap(side => [
      ball(0.048, [side * 0.094, 0.64, -0.27], C.eyeWhite, 10),
      ball(0.03, [side * 0.106, 0.647, -0.293], C.pupil, 8),
      ball(0.011, [side * 0.114, 0.662, -0.31], C.eyeWhite, 5),
    ]),
    // The Guam rail's white-barred wings, seen from above.
    ...[-1, 1].flatMap(side => [0, 1, 2].map(k =>
      capsule(0.018, 0.12, [side * 0.165, 0.42 - k * 0.012, -0.02 + k * 0.085], C.railBarLight, [0, 0, PI / 2 + side * 0.5], 5))),
    // Legs and toes.
    ...[-1, 1].flatMap(side => [
      cyl(0.022, 0.022, 0.18, [side * 0.07, 0.09, 0.02], C.railLeg, 6),
      box(0.05, 0.02, 0.13, [side * 0.07, 0.01, -0.03], C.railLeg),
    ]),
    ...rillaWear(outfit),
  ];
  return fit(merge(parts), FOOTPRINT.rilla);
}

/** One of Rilla's chicks: a soft brown puffball with a cream bib, about 0.62 square. */
export function chickModel(): BufferGeometry {
  return chickBuild().lit;
}

/**
 * The chick and the shape its ink line follows: body, head and crown only, so the outline costs a
 * fraction of the chick (38 of them can be on the lawn at once).
 */
export function chickBuild(): { lit: BufferGeometry; outline: BufferGeometry } {
  const silhouette = () => [
    ball(0.21, [0, 0.2, 0.04], C.chick, 8, [1, 0.9, 1.05]),
    ball(0.16, [0, 0.38, -0.08], C.chick, 8),
    ball(0.1, [0, 0.5, -0.02], C.chickCrown, 5, [1.1, 0.5, 1.0]),
  ];
  const parts: BufferGeometry[] = [
    ...silhouette(),
    ball(0.11, [0, 0.27, -0.13], C.chickBib, 5, [1, 0.8, 0.7]),
    cone(0.035, 0.07, [0, 0.36, -0.26], C.chickBill, 5, [-PI / 2, 0, 0]),
    ...[-1, 1].flatMap(side => [
      // Eyes high on the head, where the tilted view sees them.
      ball(0.05, [side * 0.075, 0.47, -0.17], C.eyeWhite, 5),
      ball(0.032, [side * 0.08, 0.485, -0.19], C.pupil, 4),
      ball(0.075, [side * 0.18, 0.23, 0.06], C.chickCrown, 4, [0.45, 0.7, 1]),
    ]),
  ];
  const lit = merge(parts);
  const s = FOOTPRINT.chick / footprintOf(lit);
  lit.scale(s, s, s);
  const outline = merge(silhouette());
  outline.scale(s, s, s);
  for (const g of [lit, outline]) { g.computeBoundingBox(); g.computeBoundingSphere(); }
  return { lit, outline };
}

// ---------------------------------------------------------------------------------------------
// The brown tree snake

/** One round body bead of radius 1 (scaled per bead), in the snake's tan or its darker band. */
export function snakeBead(band: boolean): BufferGeometry {
  return ball(1, [0, 0, 0], band ? C.snakeBand : C.snake, 10);
}

/** The snake's head: rounded, big friendly eyes, a cream chin. About half a square long. */
export function snakeHead(): BufferGeometry {
  const parts: BufferGeometry[] = [
    ball(0.2, [0, 0.13, -0.02], C.snake, 12, [1, 0.62, 1.25]),
    ball(0.16, [0, 0.085, -0.06], C.snakeBelly, 10, [1, 0.42, 1.15]),
    ball(0.12, [0, 0.19, 0.04], C.snakeBand, 8, [1.1, 0.4, 0.9]),
    ...[-1, 1].flatMap(side => [
      ball(0.075, [side * 0.1, 0.2, -0.1], C.eyeWhite, 10),
      ball(0.05, [side * 0.112, 0.215, -0.135], C.pupil, 8),
      ball(0.016, [side * 0.122, 0.235, -0.16], C.eyeWhite, 5),
      ball(0.02, [side * 0.05, 0.15, -0.26], C.snakeBand, 5),
    ]),
  ];
  return fit(merge(parts), FOOTPRINT.snakeHead);
}

/** The snake's patrol lane across one row: shaded dirt with leaf litter, edge to edge. */
export function snakeLane(cols: number): BufferGeometry {
  const parts: BufferGeometry[] = [
    box(cols + 0.02, 0.012, 0.9, [0, 0.006, 0], C.lane),
    box(cols + 0.02, 0.014, 0.05, [0, 0.007, -0.45], C.laneEdge),
    box(cols + 0.02, 0.014, 0.05, [0, 0.007, 0.45], C.laneEdge),
  ];
  for (let i = 0; i < cols * 3; i++) {
    const h = hash(i * 7 + 3);
    const x = -cols / 2 + 0.15 + ((h % 1000) / 1000) * (cols - 0.3);
    const z = (((h >>> 10) % 1000) / 1000 - 0.5) * 0.7;
    const leaf = C.leafLitter[(h >>> 20) % C.leafLitter.length];
    parts.push(ball(0.07, [x, 0.016, z], leaf, 5, [1.4, 0.12, 0.7]));
  }
  return merge(parts);
}

// ---------------------------------------------------------------------------------------------
// Pickups

/** A ripe mango with its stem and leaf, about 0.8 square across. */
export function mangoModel(): BufferGeometry {
  const parts: BufferGeometry[] = [
    ball(0.3, [0, 0.3, 0], C.mango, 14, [0.86, 1, 0.76]),
    ball(0.2, [0.09, 0.36, -0.09], C.mangoBlush, 10, [0.75, 0.95, 0.65]),
    cyl(0.025, 0.03, 0.09, [0, 0.62, 0], C.mangoStem, 6),
    ball(0.1, [0.11, 0.65, 0], C.mangoLeaf, 8, [1.5, 0.22, 0.62]),
  ];
  return fit(merge(parts), FOOTPRINT.mango);
}

/** The cosy nest: a woven bowl with a soft lining and three eggs, about 0.95 square across. */
export function nestModel(): BufferGeometry {
  const parts: BufferGeometry[] = [cyl(0.4, 0.3, 0.16, [0, 0.08, 0], C.nestTwig, 14)];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * PI * 2;
    parts.push(capsule(0.05, 0.16, [Math.cos(a) * 0.4, 0.17, Math.sin(a) * 0.4], i % 2 ? C.nestTwig : C.nestTwigLight, [PI / 2, -a + 0.4, 0], 6));
  }
  parts.push(cyl(0.33, 0.33, 0.02, [0, 0.17, 0], C.nestLining, 14));
  parts.push(ball(0.075, [-0.08, 0.21, 0.04], C.nestEgg, 8, [1, 0.8, 1.2]));
  parts.push(ball(0.075, [0.1, 0.21, 0.02], C.nestEgg, 8, [1, 0.8, 1.2]));
  parts.push(ball(0.075, [0, 0.21, -0.1], C.nestEgg, 8, [1, 0.8, 1.2]));
  return fit(merge(parts), FOOTPRINT.nest);
}

/** A soft flat glow under a pickup or the helper's tile. */
export function glowDisc(radius: number, color: string): BufferGeometry {
  return paint(cyl(radius, radius, 0.004, [0, 0.003, 0], color, 20), color);
}

/** A learning tile, about 0.86 square: a cream wooden plaque, its label is drawn on top. */
export function tileModel(): BufferGeometry {
  return fit(merge([
    rbox(0.86, 0.06, 0.86, [0, 0.05, 0], C.tileEdge, 0.08),
    rbox(0.8, 0.04, 0.8, [0, 0.085, 0], C.tile, 0.08),
  ]), FOOTPRINT.tile);
}
/** Height of a tile's top face, where its label lies. */
export const TILE_TOP = 0.106;

// ---------------------------------------------------------------------------------------------
// Garden

/** Bark for the grove's short trunks. */
const TRUNK = '#8B6038';

/** A clipped hedge: a box with a leafy top. */
function clippedHedge(look: GardenLook): BufferGeometry[] {
  const parts: BufferGeometry[] = [box(0.86, 0.42, 0.86, [0, 0.21, 0], look.hedge)];
  for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]] as const) {
    parts.push(ball(0.24, [x, 0.42, z], look.hedgeTop, 6, [1, 0.66, 1]));
  }
  parts.push(ball(0.22, [0, 0.5, 0], look.hedgeTop, 6, [1, 0.6, 1]));
  parts.push(ball(0.07, [-0.12, 0.6, -0.16], look.hedgeLight, 4));
  parts.push(ball(0.06, [0.18, 0.57, 0.05], look.hedgeLight, 4));
  return parts;
}

/** A fern island: a low leafy mound with fronds fanning out to the square's edges. */
function fernIsland(look: GardenLook): BufferGeometry[] {
  const parts: BufferGeometry[] = [box(0.76, 0.22, 0.76, [0, 0.11, 0], look.hedge)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + PI / 6;
    // Each frond is built along +z, tilted up, turned to its angle and set on the mound.
    parts.push(ball(0.14, [0, 0, 0.22], i % 2 ? look.hedgeTop : look.hedge, 4, [0.6, 0.3, 1.55]).rotateX(-0.3).rotateY(a).translate(0, 0.28, 0));
  }
  parts.push(ball(0.17, [0, 0.38, 0], look.hedgeTop, 5, [1, 0.75, 1]));
  parts.push(ball(0.06, [0.05, 0.5, -0.04], look.hedgeLight, 4));
  return parts;
}

/** A bamboo clump: a mossy base and four canes with their nodes and leaf tufts, no taller than a hedge. */
function bambooClump(look: GardenLook): BufferGeometry[] {
  const parts: BufferGeometry[] = [box(0.84, 0.14, 0.84, [0, 0.07, 0], look.hedge)];
  for (const [x, z, h] of [[-0.2, -0.2, 0.46], [0.2, -0.16, 0.4], [-0.16, 0.2, 0.36], [0.21, 0.2, 0.43]] as const) {
    parts.push(cyl(0.075, 0.08, h, [x, h / 2 + 0.1, z], look.bambooNode, 5));
    parts.push(cyl(0.088, 0.088, 0.035, [x, 0.1 + h * 0.55, z], look.bamboo, 5));
    parts.push(ball(0.16, [x, h + 0.1, z], look.hedgeTop, 4, [1.3, 0.4, 0.8]));
  }
  return parts;
}

/** A mango grove block: a round tree crown on a short trunk, over a leafy skirt. */
function groveBlock(look: GardenLook): BufferGeometry[] {
  return [
    box(0.84, 0.12, 0.84, [0, 0.06, 0], look.hedge),
    cyl(0.07, 0.09, 0.22, [0, 0.18, 0], TRUNK, 5),
    ball(0.42, [0, 0.4, 0], look.hedge, 6, [1, 0.55, 1]),
    ball(0.22, [-0.14, 0.52, -0.12], look.hedgeTop, 5, [1, 0.55, 1]),
    ball(0.2, [0.16, 0.5, 0.1], look.hedgeTop, 5, [1, 0.55, 1]),
    ball(0.06, [-0.04, 0.6, 0.08], look.hedgeLight, 4),
    ball(0.05, [0.2, 0.56, -0.14], look.hedgeLight, 4),
  ];
}

/** A stepped sunrise terrace: a low clipped tier, a higher one stepped back on it, and a little flower bed. */
function sunriseTerrace(look: GardenLook): BufferGeometry[] {
  return [
    box(0.86, 0.2, 0.86, [0, 0.1, 0], look.hedge),
    box(0.82, 0.04, 0.82, [0, 0.215, 0], look.hedgeTop),
    box(0.52, 0.22, 0.52, [0.12, 0.33, -0.12], look.hedge),
    box(0.48, 0.04, 0.48, [0.12, 0.455, -0.12], look.hedgeTop),
    ball(0.055, [-0.24, 0.26, 0.2], look.flowers[0], 4),
    ball(0.055, [-0.1, 0.26, 0.28], look.flowers[1], 4),
    ball(0.055, [0.18, 0.5, -0.18], look.flowers[2 % look.flowers.length], 4),
  ];
}

const TRIMS: Record<FoliageTrim, (look: GardenLook) => BufferGeometry[]> = {
  hedge: clippedHedge,
  fern: fernIsland,
  bamboo: bambooClump,
  grove: groveBlock,
  terrace: sunriseTerrace,
};

/**
 * One square the parade walks around, in its world's own trim (`FOLIAGE_TRIM`): a clipped hedge, a fern
 * island, a bamboo clump, a mango grove block or a sunrise terrace. It fills its square and never
 * reaches past its edges.
 */
export function hedgeModel(look: GardenLook): BufferGeometry {
  return fit(merge(TRIMS[FOLIAGE_TRIM[look.id]](look)), FOOTPRINT.hedge);
}

/** The lawn's checkerboard of squares, as one flat mesh. */
export function lawnModel(look: GardenLook, cols: number, rows: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const g = new PlaneGeometry(1, 1).rotateX(-PI / 2).translate(c - (cols - 1) / 2, 0, r - (rows - 1) / 2);
      parts.push(paint(g, (r + c) % 2 ? look.lawnDark : look.lawnLight));
    }
  }
  return merge(parts);
}

/** The lawn beyond the fence, wide enough to fill any screen. */
export function apronModel(look: GardenLook): BufferGeometry {
  return paint(new PlaneGeometry(160, 160).rotateX(-PI / 2).translate(0, -0.01, 0), look.lawnOuter);
}

/** A low garden fence all the way round, just outside the playable squares. */
export function fenceModel(look: GardenLook, cols: number, rows: number): BufferGeometry {
  const hx = cols / 2 + FENCE_GAP, hz = rows / 2 + FENCE_GAP;
  const parts: BufferGeometry[] = [];
  const post = (x: number, z: number) => {
    parts.push(box(0.15, 0.44, 0.15, [x, 0.22, z], look.fencePost));
    parts.push(cone(0.12, 0.09, [x, 0.485, z], look.fence, 4, [0, PI / 4, 0]));
  };
  const rails = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0), rot: [number, number, number] = [0, Math.atan2(-(z1 - z0), x1 - x0), 0];
    for (const y of [0.15, 0.32]) parts.push(box(len, 0.075, 0.06, [(x0 + x1) / 2, y, (z0 + z1) / 2], look.fence, rot));
  };
  // Posts at every square's edge along all four sides.
  for (let c = 0; c <= cols; c++) {
    const x = c - cols / 2;
    const xs = c === 0 ? -hx : c === cols ? hx : x;
    post(xs, -hz); post(xs, hz);
  }
  for (let r = 1; r < rows; r++) {
    const z = r - rows / 2;
    post(-hx, z); post(hx, z);
  }
  rails(-hx, -hz, hx, -hz); rails(-hx, hz, hx, hz);
  rails(-hx, -hz, -hx, hz); rails(hx, -hz, hx, hz);
  return merge(parts);
}

// Scenery beyond the fence -------------------------------------------------------------------

function fern(look: GardenLook, x: number, z: number, s: number, turn: number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = turn + (i / 5) * PI * 2;
    // Each frond is built pointing along +z at the origin, turned to its angle, then moved into place.
    out.push(ball(0.17 * s, [0, 0, 0.2 * s], i % 2 ? look.fern : look.fernDark, 4, [0.55, 0.3, 1.6]).rotateY(a).translate(x, 0.14 * s, z));
  }
  return out;
}

function bamboo(look: GardenLook, x: number, z: number, h: number, seed: number): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const bx = x + ((seed >>> (k * 3)) % 5 - 2) * 0.1, bz = z + ((seed >>> (k * 3 + 9)) % 5 - 2) * 0.1, hh = h * (0.75 + k * 0.12);
    out.push(cyl(0.06, 0.065, hh, [bx, hh / 2, bz], look.bamboo, 5));
    out.push(cyl(0.072, 0.072, 0.04, [bx, hh * 0.5, bz], look.bambooNode, 5));
    out.push(ball(0.22, [bx + 0.1, hh, bz], look.bambooLeaf, 4, [1.4, 0.35, 0.6]));
  }
  return out;
}

function flowers(look: GardenLook, x: number, z: number, seed: number): BufferGeometry[] {
  const out: BufferGeometry[] = [ball(0.17, [x, 0.1, z], look.fernDark, 5, [1.2, 0.6, 1.2])];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI * 2 + seed * 0.1;
    out.push(ball(0.075, [x + Math.cos(a) * 0.12, 0.2, z + Math.sin(a) * 0.12], look.flowers[(seed + k) % look.flowers.length], 4));
  }
  return out;
}

function palm(look: GardenLook, x: number, z: number, h: number, seed: number): BufferGeometry[] {
  const lean = ((seed % 7) - 3) * 0.05;
  const out: BufferGeometry[] = [cyl(0.09, 0.14, h, [x + lean * h / 2, h / 2, z], '#A27A4E', 7, [0, 0, -lean])];
  const top: [number, number, number] = [x + lean * h, h, z];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + seed;
    const frond = ball(0.5, [0, 0, 0], i % 2 ? look.fern : look.fernDark, 5, [1, 0.12, 0.34]);
    frond.translate(0.45, 0, 0).rotateZ(-0.25).rotateY(-a).translate(top[0], top[1] - 0.05, top[2]);
    out.push(frond);
  }
  return out;
}

function mangoTree(look: GardenLook, x: number, z: number, h: number): BufferGeometry[] {
  return [
    cyl(0.09, 0.13, h * 0.6, [x, h * 0.3, z], '#8B6038', 5),
    ball(0.7, [x, h * 0.75, z], look.hedgeTop, 7, [1, 0.75, 1]),
    ball(0.45, [x + 0.35, h * 0.85, z - 0.1], look.hedgeLight, 5, [1, 0.7, 1]),
    ball(0.1, [x - 0.3, h * 0.62, z - 0.45], C.mango, 4),
    ball(0.1, [x + 0.42, h * 0.66, z - 0.3], C.mango, 4),
  ];
}

/** How tall scenery in front of the fence may stand at depth `d` past it without covering the garden. */
export const frontHeightLimit = (d: number) => Math.max(0, (d * SIN_EL - BOTTOM_REACH - 0.05) / COS_EL);

/** One placed piece of scenery, for tests: its kind, where it stands, and its reach. */
export type DecorPlacement = { kind: 'fern' | 'bamboo' | 'flowers' | 'palm' | 'mango-tree'; x: number; z: number; radius: number; height: number };

/**
 * Where the garden beyond the fence grows: a fixed, seeded layout for the world and garden size.
 * Nothing stands within reach of the fence, and nothing in front of the garden is tall enough to
 * cover a playable square on screen.
 */
export function decorLayout(look: GardenLook, cols: number, rows: number): DecorPlacement[] {
  const out: DecorPlacement[] = [];
  const hx = cols / 2 + FENCE_GAP, hz = rows / 2 + FENCE_GAP;
  const worldSeed = look.id.charCodeAt(look.id.length - 1);
  const STEP = 1.35;
  for (let gz = -Math.ceil((hz + 11.5) / STEP); gz <= Math.ceil((hz + 8.5) / STEP); gz++) {
    for (let gx = -Math.ceil((hx + 9) / STEP); gx <= Math.ceil((hx + 9) / STEP); gx++) {
      const h = hash(gx * 92821 + gz * 68917 + worldSeed * 7919);
      const x = (gx + ((h % 100) / 100 - 0.5) * 0.6) * STEP, z = (gz + (((h >>> 8) % 100) / 100 - 0.5) * 0.6) * STEP;
      const outX = Math.abs(x) - hx, outZ = Math.abs(z) - hz;
      const out1 = Math.max(outX, outZ);
      if (out1 < 0.55) continue;
      const roll = ((h >>> 16) % 1000) / 1000;
      if (roll > 0.2) continue;
      const pick = ((h >>> 4) % 1000) / 1000;
      const front = z > hz && outX < 0.6;
      const limit = front ? frontHeightLimit(z - rows / 2 - 0.6) : Infinity;
      const far = out1 > 2.2;
      let p: DecorPlacement;
      const palmTo = far ? look.palms * 0.3 : 0, treeTo = palmTo + (far ? look.mangoTrees * 0.3 : 0);
      const bambooTo = treeTo + (out1 > 1.2 ? look.bamboos * 0.35 : 0), fernTo = bambooTo + 0.15 + look.ferns * 0.4;
      if (pick < palmTo) p = { kind: 'palm', x, z, radius: 1.0, height: 2.6 + (h % 5) * 0.15 };
      else if (pick < treeTo) p = { kind: 'mango-tree', x, z, radius: 0.8, height: 2.2 };
      else if (pick < bambooTo) p = { kind: 'bamboo', x, z, radius: 0.45, height: 1.6 + (h % 4) * 0.2 };
      else if (pick < fernTo) p = { kind: 'fern', x, z, radius: 0.5, height: 0.45 };
      else p = { kind: 'flowers', x, z, radius: 0.3, height: 0.28 };
      if (p.height > limit) {
        if (limit < 0.3) continue;
        p = { kind: 'flowers', x, z, radius: 0.3, height: 0.28 };
      }
      // Keep every piece's reach clear of the fence.
      if (out1 - p.radius < 0.2) continue;
      out.push(p);
    }
  }
  return out;
}

/** The garden beyond the fence as one merged mesh (no ink: it sits behind the play). */
export function decorModel(look: GardenLook, cols: number, rows: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  decorLayout(look, cols, rows).forEach((p, i) => {
    const seed = hash(i * 31 + 7);
    if (p.kind === 'fern') parts.push(...fern(look, p.x, p.z, 1.5, seed % 6));
    else if (p.kind === 'bamboo') parts.push(...bamboo(look, p.x, p.z, p.height, seed));
    else if (p.kind === 'palm') parts.push(...palm(look, p.x, p.z, p.height, seed));
    else if (p.kind === 'mango-tree') parts.push(...mangoTree(look, p.x, p.z, p.height));
    else parts.push(...flowers(look, p.x, p.z, seed));
  });
  return merge(parts);
}

/** Deterministic unsigned integer hash (no Math.random: the garden is the same every time). */
export function hash(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}
