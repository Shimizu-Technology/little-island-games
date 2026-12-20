import { BufferGeometry, CircleGeometry, Color, CylinderGeometry, Float32BufferAttribute, LatheGeometry, Shape, ShapeGeometry, SphereGeometry, Vector2 } from 'three';
import { ball, box, cone, cyl, merge, paint } from '../../../kit3d/paint';
import type { GroveWorldId } from './look';
import { hash01, SHORE_Y } from './pieces';

/**
 * Each later world's own scenery, original and in the grove's 3D style (spec: "What makes each world
 * different"): pieces of a Guam beach that tell the worlds apart at a glance, standing where no beetle,
 * husk, bubble or shield ever flies. Coconut Cove (World 1) keeps exactly the palms and sea it has.
 *
 * - Breezy Palms: outrigger sailing canoes out on the lagoon and dune grass bent by the sea breeze; its palm
 *   crowns toss further in the wind.
 * - Moonlit Grove: bamboo lantern posts with warm lights, and the moon's silver path on the sea.
 * - Breadfruit Ridge: breadfruit trees heavy with green fruit along the top, in place of palms, and pale limestone rocks.
 * - Rain Garden: clumps of big taro leaves with red ginger, rain puddles on the sand, and a light rain of its own
 *   (GroveWorld.ts) while the Home sky is clear.
 * - Sunrise Palms: latte sets, two parallel rows of stones standing in clearings, and the rising sun's gold path on
 *   the sea. Latte stones are Chamorro heritage: they only ever stand, and are never hit, broken or collected.
 *
 * Units are logical units (u); every piece stands on the sand at its origin with up +y, and every
 * builder returns fresh geometry that the caller owns and frees.
 */

type V3 = [number, number, number];

/** How a piece moves: sways in the breeze, bobs on the water, flickers as a light, or holds still. */
export type PropMotion = 'sway' | 'bob' | 'flicker' | 'still';

/**
 * One placed piece: where it stands on the sand (logical x, y), its turn, its size, and its own phase. A piece of a
 * set also carries how far the set is drawn across (`set`, left and right): it shows only while all of that is on screen.
 */
export type PropPlace = { readonly x: number; readonly y: number; readonly ry: number; readonly s: number; readonly phase: number; readonly set?: readonly [number, number] };

export type PropKind = {
  readonly name: string;
  /** Lit like the sand and palms, or self-lit (a lantern's glow, the moon's or the sun's path on the sea). */
  readonly material: 'lit' | 'glow';
  readonly build: () => BufferGeometry;
  /** How far a piece reaches from where it stands, in u at size 1, so the grove can skip pieces out of view. */
  readonly reach: number;
  /** Height above the sand the piece stands at (u): flat pieces sit just over the sand or sea. */
  readonly lift: number;
  readonly motion: PropMotion;
  readonly renderOrder: number;
  readonly places: () => readonly PropPlace[];
};

/** Where pieces may stand. The playfield's columns are x 0 to 360, and no piece reaches into y 42.5 to 545 there. */
export const PROP_ZONES = {
  /** Among the palm canopy across the top of the beach. */
  canopyY: [-70, 24] as const,
  /** The strip of sand just above the waterline, below the Islander's rail. */
  shoreY: [558, SHORE_Y - 2] as const,
  /** Out on the sea. */
  seaY: [600, 780] as const,
  /** The side margins of wide screens: clear of the playfield's columns. */
  sideX: [-40, 400] as const,
} as const;

/** Pieces at steady spacing across the whole beach (wider than any screen), each nudged by its own hash. */
function row(seed: number, x0: number, x1: number, step: number, y: number, jitterY: number, size: [number, number], skip?: (x: number) => boolean): PropPlace[] {
  const out: PropPlace[] = [];
  for (let x = x0, k = 0; x <= x1; x += step, k++) {
    const h = (n: number) => hash01(seed * 997 + k * 31 + n);
    const px = x + (h(1) - 0.5) * step * 0.4;
    if (skip?.(px)) continue;
    out.push({ x: px, y: y + (h(2) - 0.5) * 2 * jitterY, ry: h(3) * Math.PI * 2, s: size[0] + h(4) * (size[1] - size[0]), phase: h(5) * Math.PI * 2 });
  }
  return out;
}
/** Pieces down both side margins, outside the playfield's columns, between the side palms. */
function sides(seed: number, ys: readonly number[], size: [number, number]): PropPlace[] {
  const out: PropPlace[] = [];
  ys.forEach((y, k) => {
    for (let c = 0; c < 4; c++) {
      const h = (n: number) => hash01(seed * 991 + k * 41 + c * 7 + n);
      const off = 60 + c * 150 + (h(1) - 0.5) * 40;
      out.push({ x: PROP_ZONES.sideX[0] - off, y: y + (h(2) - 0.5) * 30, ry: h(3) * 6.28, s: size[0] + h(4) * (size[1] - size[0]), phase: h(5) * 6.28 });
      out.push({ x: PROP_ZONES.sideX[1] + off, y: y + (h(6) - 0.5) * 30, ry: h(7) * 6.28, s: size[0] + h(8) * (size[1] - size[0]), phase: h(9) * 6.28 });
    }
  });
  return out;
}
/** A flat disc lying on the ground, radius 1 before scaling, painted with a centre and rim colour. */
function flatDisc(segments: number, centre: string, rim: string): BufferGeometry {
  const g = new CircleGeometry(1, segments).rotateX(-Math.PI / 2).toNonIndexed();
  const p = g.getAttribute('position'), cols = new Float32Array(p.count * 3);
  const a = new Color(centre), b = new Color(rim);
  for (let i = 0; i < p.count; i++) {
    const r = Math.min(1, Math.hypot(p.getX(i), p.getZ(i)));
    cols[i * 3] = a.r * (1 - r) + b.r * r;
    cols[i * 3 + 1] = a.g * (1 - r) + b.g * r;
    cols[i * 3 + 2] = a.b * (1 - r) + b.b * r;
  }
  g.setAttribute('color', new Float32BufferAttribute(cols, 3));
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  return g;
}

// ---------------------------------------------------------------------------------------------
// Breezy Palms
// ---------------------------------------------------------------------------------------------

/** An outrigger sailing canoe: a long wooden hull, its float on two booms, a mast and a striped crab-claw sail. */
export function proaGeometry(): BufferGeometry {
  const hull = '#6B4226', float = '#8A5E36', wood = '#A87C4C', sail = '#FFF1D6', stripe = '#D9623B';
  const parts: BufferGeometry[] = [
    ball(1, [0, 4, 0], hull, 8, [32, 5, 6.5]),
    box(50, 1.4, 5, [0, 8.2, 0], wood),
    ball(1, [0, 3, -24], float, 8, [20, 3, 3]),
    // Each boom is built along x and turned a quarter turn, so the box stays one piece along its length.
    box(26, 1.6, 2, [-11, 7, -12], wood, [0, Math.PI / 2, 0]),
    box(26, 1.6, 2, [11, 7, -12], wood, [0, Math.PI / 2, 0]),
    cyl(1.1, 1.4, 42, [0, 29, 0], wood, 5),
  ];
  // The crab-claw sail: two thin leaves of cloth leaning apart from the mast's foot, with a stripe on each.
  for (const [lean, len] of [[-0.42, 46], [0.5, 40]] as const) {
    parts.push(ball(1, [0, len / 2, 0], sail, 8, [11, len / 2, 0.8]).rotateZ(lean).translate(0, 8, 1.2));
    parts.push(ball(1, [0, len * 0.72, 0], stripe, 6, [7, 3, 0.9]).rotateZ(lean).translate(0, 8, 1.3));
  }
  return merge(parts);
}

/** A tuft of dune grass, every blade bent the same way by the breeze. */
export function duneGrassGeometry(): BufferGeometry {
  const tones = ['#A9CC5E', '#D4DC86', '#7FB04A'];
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, r = 3 + (i % 3) * 1.5, h = 14 + (i % 3) * 5;
    parts.push(cone(1.6, h, [Math.cos(a) * r, h / 2, Math.sin(a) * r], tones[i % 3], 4, [0, 0, -0.35 - (i % 2) * 0.15]));
  }
  return merge(parts);
}

// ---------------------------------------------------------------------------------------------
// Moonlit Grove
// ---------------------------------------------------------------------------------------------

/** Where a lantern hangs on its post. */
export const LANTERN_AT: V3 = [7, 30, 0];

/** A bamboo lantern post with a woven lantern hanging from its crossbar (the light itself is its own piece). */
export function lanternPostGeometry(): BufferGeometry {
  const bamboo = '#A08850', node = '#7A6436', cage = '#7A5A30';
  const parts: BufferGeometry[] = [cyl(1.5, 1.9, 38, [0, 19, 0], bamboo, 5), box(12, 1.6, 1.6, [4, 36, 0], bamboo)];
  for (const y of [12, 26]) parts.push(cyl(2.1, 2.1, 1, [0, y, 0], node, 5));
  // The lantern's woven cage around the light: a top and a bottom cap and three ribs.
  parts.push(cyl(2.6, 3.6, 1.4, [LANTERN_AT[0], LANTERN_AT[1] + 4.6, 0], cage, 5), cyl(3.6, 2.6, 1.4, [LANTERN_AT[0], LANTERN_AT[1] - 4.6, 0], cage, 5));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    parts.push(box(0.9, 9, 0.9, [LANTERN_AT[0] + Math.cos(a) * 4.4, LANTERN_AT[1], Math.sin(a) * 4.4], cage));
  }
  return merge(parts);
}

/** A lantern's warm light, inside its cage, with a soft glow on the sand below the post. */
export function lanternLightGeometry(): BufferGeometry {
  const pool = flatDisc(12, '#FFE3A0', '#F2C66E').scale(11, 1, 8).translate(LANTERN_AT[0], 0.3, 2);
  return merge([ball(3.8, LANTERN_AT, '#FFF1C0', 5), pool]);
}

/** The moon's silver path on the sea, a band of shimmering ovals lying on the water (about 180 u long). */
export function moonPathGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 14; i++) {
    const y = i * 13, w = 10 + i * 2.6 + (i % 2) * 5;
    parts.push(flatDisc(10, i % 3 ? '#C9D6FF' : '#F2F0DC', '#9DB2EE').scale(w, 1, 2.6).translate((hash01(i + 400) - 0.5) * 10, 0, y));
  }
  return merge(parts);
}

// ---------------------------------------------------------------------------------------------
// Breadfruit Ridge
// ---------------------------------------------------------------------------------------------

/** One big breadfruit leaf, deeply lobed, growing out along +x and drooping to its tip. */
function breadfruitLeaf(len: number, colour: string): BufferGeometry {
  const half = len * 0.42, out: [number, number][] = [[0, 0]], back: [number, number][] = [];
  // Three pairs of finger lobes, then the tip.
  for (const [t, w] of [[0.24, 0.8], [0.33, 0.3], [0.52, 1], [0.6, 0.32], [0.8, 0.8], [0.84, 0.28]] as const) {
    out.push([t * len, w * half]);
    back.unshift([t * len, -w * half]);
  }
  const s = new Shape();
  [...out, [len, 0] as const, ...back].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const g = merge([paint(new ShapeGeometry(s).rotateX(-Math.PI / 2), colour)]);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const t = p.getX(i) / len; p.setY(i, p.getY(i) - len * 0.42 * t * t); }
  g.computeVertexNormals();
  return g;
}

/** The fruit's bright pale green, plain to see against the crown's deep leaves. */
export const BREADFRUIT_GREEN = '#B4DC62';
/** Where a breadfruit tree's crown sits above its foot: high enough that the steep camera still sees the trunk under it. */
export const BREADFRUIT_CROWN_Y = 118;
/** Its big round fruit, pale green: [turn round the crown (0 faces the camera), distance out, height from the crown's middle]. */
const FRUIT_AT: readonly V3[] = [[-1.05, 25, -4], [-0.2, 27, -6], [0.85, 26, -5], [-2.3, 20, 3], [1.9, 19, 3]];

/** A breadfruit tree: a stout trunk, a round crown of big lobed leaves, and large pale-green fruit all over it. */
export function breadfruitTreeGeometry(): BufferGeometry {
  const bark = '#7A5A3C', under = '#1D4F2A', deep = '#2A6B35', mid = '#3A8A3F', light = '#57A84A', H = BREADFRUIT_CROWN_Y;
  const parts: BufferGeometry[] = [paint(new CylinderGeometry(4.6, 7, H, 6, 1, true).translate(0, H / 2, 0), bark), paint(new SphereGeometry(1, 7, 4).scale(22, 13, 22).translate(0, H - 3, 0), under)];
  // Three tiers of leaves, the widest lowest, each turned to fill the gaps of the one under it.
  for (const [n, len, y, turn, colour] of [[8, 38, H, 0, deep], [6, 29, H + 7, 0.35, mid], [4, 19, H + 13, 0.1, light]] as const)
    for (let i = 0; i < n; i++) parts.push(breadfruitLeaf(len, colour).rotateY(turn + (i / n) * Math.PI * 2).translate(0, y, 0));
  for (const [a, r, y] of FRUIT_AT) {
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    parts.push(paint(new SphereGeometry(7.6, 7, 5).scale(0.94, 1.06, 0.94).translate(x, H + y, z), BREADFRUIT_GREEN), cone(1.5, 2.4, [x, H + y + 8.4, z], '#5F7F33', 4));
  }
  return merge(parts);
}

/** A cluster of pale limestone rocks from the ridge, with moss on their tops. */
export function limestoneGeometry(): BufferGeometry {
  return merge([
    ball(1, [0, 6, 0], '#EAE4D6', 6, [13, 9, 9]),
    ball(1, [12, 4, 3], '#D2C9B6', 5, [8, 6, 6]),
    ball(1, [-3, 13.2, -2], '#7FA05A', 5, [6, 2, 4]),
  ]);
}

// ---------------------------------------------------------------------------------------------
// Rain Garden
// ---------------------------------------------------------------------------------------------

/** A clump of big heart-shaped taro leaves on tall stalks, with a spike of red ginger. */
export function taroGeometry(): BufferGeometry {
  const stalk = '#8FBF6A', leaf = '#3E9A52', leafLight = '#5DBA62', ginger = '#D8434C';
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.2, h = 18 + (i % 3) * 5, r = 9;
    parts.push(cyl(0.9, 1.3, h, [Math.cos(a) * 3, h / 2, Math.sin(a) * 3], stalk, 4, [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]));
    parts.push(flatDisc(8, i % 2 ? leafLight : leaf, leaf).scale(11, 1, 8).rotateZ(0.35).rotateY(-a).translate(Math.cos(a) * r, h + 1, Math.sin(a) * r));
  }
  parts.push(cyl(0.9, 1.1, 16, [0, 8, 0], stalk, 4), cone(3.2, 13, [0, 21, 0], ginger, 5));
  return merge(parts);
}

/** A rain puddle lying on the sand: pale sky-blue water with a bright rim and a raindrop's ring. */
export function puddleGeometry(): BufferGeometry {
  const ring = flatDisc(10, '#E6F6FA', '#E6F6FA').scale(0.34, 1, 0.34).translate(0.25, 0.05, -0.1);
  const inner = flatDisc(10, '#BFE0E8', '#BFE0E8').scale(0.28, 1, 0.28).translate(0.25, 0.08, -0.1);
  return merge([flatDisc(12, '#A9D4E2', '#E2F2F6'), ring, inner]);
}

// ---------------------------------------------------------------------------------------------
// Sunrise Palms
// ---------------------------------------------------------------------------------------------

/**
 * How far a latte stone leans back from the steep camera, so it is drawn as a child standing on the beach would see
 * it: the tall tapering pillar (haligi) in full, and the rounded capstone (tasa) above it with its flat side up.
 * Upright, the capstone would hide its own pillar from 70° and the stone would read as a mushroom.
 */
export const LATTE_LEAN = 0.72;

/** One latte stone: a tall four-sided limestone pillar, wider at its foot, under a half-round capstone, flat side up. */
export function latteGeometry(): BufferGeometry {
  const pillar = '#DEDDD8', bowl = '#C6C4BE', top = '#FFFFFF';
  const R = 8.4, foot = 17;
  // The capstone: the lower half of a ball, its rim the widest part, closed by its flat top.
  const round = [0.45, 0.85, 1.22, Math.PI / 2].map(a => new Vector2(Math.sin(a) * R, foot + R * 0.85 * (1 - Math.cos(a))));
  const stone = merge([
    paint(new CylinderGeometry(4.6, 7, foot + 1, 4, 1, true).rotateY(Math.PI / 4).scale(1, 1, 0.8).translate(0, (foot + 1) / 2, 0), pillar),
    paint(new LatheGeometry([...round, new Vector2(R, foot + R * 0.85 + 1)], 12), bowl),
    paint(new CircleGeometry(R, 12).rotateX(-Math.PI / 2).translate(0, foot + R * 0.85 + 1, 0), top),
  ]);
  // Only its shape leans: the light still falls on it as on an upright stone, brightest on its flat top.
  const at = stone.getAttribute('position'), c = Math.cos(LATTE_LEAN), n = Math.sin(LATTE_LEAN);
  for (let i = 0; i < at.count; i++) { const y = at.getY(i), z = at.getZ(i); at.setXYZ(i, at.getX(i), y * c + z * n, z * c - y * n); }
  // Its own soft shade on the sand, so it stands on the ground.
  return merge([flatDisc(8, '#B98472', '#D8A58E').scale(8.5, 1, 3.4).translate(2.5, 0.3, 0), stone]);
}

/** A latte set: two parallel rows of five stones each, the way a Chamorro latte house stood. x and y are its middle. */
export const LATTE_SET = { pairs: 5, apart: 32, rows: 25 } as const;
/** How far an end stone is drawn past its own middle at size 1: its capstone on the left, its shade on the right. */
export const LATTE_EDGE = [9.5, 13] as const;
function latteSet(x: number, y: number, s: number): PropPlace[] {
  const out: PropPlace[] = [], half = ((LATTE_SET.pairs - 1) / 2) * LATTE_SET.apart;
  const set = [x - (half + LATTE_EDGE[0]) * s, x + (half + LATTE_EDGE[1]) * s] as const;
  for (const row of [-0.5, 0.5]) for (let i = 0; i < LATTE_SET.pairs; i++) out.push({ x: x + (i - (LATTE_SET.pairs - 1) / 2) * LATTE_SET.apart * s, y: y + row * LATTE_SET.rows * s, ry: 0, s, phase: 0, set });
  return out;
}
/** The latte set across the top of the beach, in the middle of the playfield. None stands farther out: the screen's edge would cut it. */
const LATTE_SET_XS = [180] as const;
/** On a wide screen, one more set stands larger in a clearing on either side of the playfield. */
const LATTE_SIDE_XS = [-120, 479] as const;

/** The rising sun's gold path on the sea: warm ovals that widen toward the shore (about 180 u long). */
export function sunrisePathGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 14; i++) {
    const y = i * 13, w = 9 + i * 3.4 + (i % 2) * 6;
    parts.push(flatDisc(10, i % 3 ? '#FFD27A' : '#FFE9B8', '#FFA466').scale(w, 1, 2.8).translate((hash01(i + 700) - 0.5) * 12, 0, y));
  }
  return merge(parts);
}

// ---------------------------------------------------------------------------------------------
// Each world's pieces and where they stand
// ---------------------------------------------------------------------------------------------

/** The breadfruit trees along the top of the ridge: two stand whole inside a phone held upright. */
const BREADFRUIT_XS = Array.from({ length: 20 }, (_, k) => -900 + k * 108 + 45);

/**
 * Which palms step aside for a world's own scenery, by the x their crowns hang at and whether they stand in the row
 * across the top of the beach or halfway down a side: Breadfruit Ridge's trees take the whole top row, and Sunrise
 * Palms' latte sets stand in clearings.
 */
export function palmGivesWay(world: GroveWorldId, crownX: number, stands: 'top' | 'side'): boolean {
  if (world === 'w4') return stands === 'top';
  return world === 'w6' && (stands === 'top' ? LATTE_SET_XS : LATTE_SIDE_XS).some(x => Math.abs(crownX - x) < 118);
}

/** How far each world's palm crowns toss in the breeze, as a multiple of Coconut Cove's sway. */
export const CROWN_SWAY: Record<GroveWorldId, number> = { w1: 1, w2: 2.4, w3: 0.8, w4: 1, w5: 1.2, w6: 1 };

const SIDE_YS = [90, 240, 430] as const;
const kind = (k: Omit<PropKind, 'lift' | 'motion' | 'renderOrder'> & Partial<Pick<PropKind, 'lift' | 'motion' | 'renderOrder'>>): PropKind =>
  ({ lift: 0, motion: 'still', renderOrder: 0, ...k });

/** Each world's own pieces (none in Coconut Cove). */
export function worldPropKinds(world: GroveWorldId): readonly PropKind[] {
  const [, canopyFront] = PROP_ZONES.canopyY, [shoreTop, shoreBottom] = PROP_ZONES.shoreY, [seaTop] = PROP_ZONES.seaY;
  const shore = (shoreTop + shoreBottom) / 2, shoreJitter = (shoreBottom - shoreTop) / 2;
  switch (world) {
    case 'w2':
      return [
        kind({ name: 'proa', material: 'lit', build: proaGeometry, reach: 50, lift: 0.2, motion: 'bob',
          places: () => [...row(21, -900, 1260, 230, seaTop + 50, 40, [0.9, 1.1]), ...row(22, -785, 1145, 230, seaTop + 140, 30, [0.8, 0.95])].map(p => ({ ...p, ry: p.ry > Math.PI ? 0.25 : Math.PI - 0.25 })) }),
        kind({ name: 'duneGrass', material: 'lit', build: duneGrassGeometry, reach: 24, motion: 'sway',
          places: () => [...row(23, -900, 1260, 34, shore, shoreJitter, [0.85, 1.15]), ...row(24, -900, 1260, 70, canopyFront - 2, 4, [0.9, 1.1]), ...sides(25, SIDE_YS, [0.9, 1.2])].map(p => ({ ...p, ry: 0 })) }),
      ];
    case 'w3':
      return [
        kind({ name: 'lanternPost', material: 'lit', build: lanternPostGeometry, reach: 40,
          places: () => [...row(31, -960, 1320, 165, canopyFront - 4, 3, [1, 1]), ...row(32, -900, 1260, 185, shore, shoreJitter, [0.72, 0.78]), ...sides(33, [90, 430], [1, 1.1])].map(p => ({ ...p, ry: 0 })) }),
        kind({ name: 'lanternLight', material: 'glow', build: lanternLightGeometry, reach: 40, motion: 'flicker', renderOrder: 1,
          places: () => [...row(31, -960, 1320, 165, canopyFront - 4, 3, [1, 1]), ...row(32, -900, 1260, 185, shore, shoreJitter, [0.72, 0.78]), ...sides(33, [90, 430], [1, 1.1])].map(p => ({ ...p, ry: 0 })) }),
        kind({ name: 'moonPath', material: 'glow', build: moonPathGeometry, reach: 200, lift: 0.5, renderOrder: -1,
          places: () => [{ x: 180, y: seaTop + 4, ry: 0, s: 1, phase: 0 }] }),
      ];
    case 'w4':
      return [
        kind({ name: 'breadfruit', material: 'lit', build: breadfruitTreeGeometry, reach: 95, motion: 'sway',
          places: () => [...BREADFRUIT_XS.map((x, k) => ({ x, y: 34 - 10 * (k % 2), ry: (hash01(410 + k) - 0.5) * 0.5, s: 1 + 0.08 * hash01(430 + k), phase: hash01(450 + k) * 6.28 })), ...sides(42, [250], [1, 1.15]).map(p => ({ ...p, ry: 0 }))] }),
        kind({ name: 'limestone', material: 'lit', build: limestoneGeometry, reach: 26,
          places: () => [...row(44, -900, 1260, 150, shore, shoreJitter, [0.5, 0.65]), ...sides(45, [90, 430], [1, 1.4])].map(p => ({ ...p, ry: p.ry > Math.PI ? 0.3 : -0.3 })) }),
      ];
    case 'w5':
      return [
        kind({ name: 'taro', material: 'lit', build: taroGeometry, reach: 34, motion: 'sway',
          places: () => [...row(51, -900, 1260, 110, canopyFront - 4, 3, [0.9, 1.15]), ...row(52, -900, 1260, 120, shore, shoreJitter, [0.75, 0.95], x => x > -40 && x < 400), ...sides(53, [170, 360], [1, 1.3])] }),
        kind({ name: 'puddle', material: 'lit', build: puddleGeometry, reach: 24, lift: 0.25, renderOrder: -1,
          places: () => [...row(54, -880, 1240, 120, shore, shoreJitter * 0.6, [9, 14]), ...sides(55, [170, 360], [14, 22])] }),
      ];
    case 'w6':
      return [
        kind({ name: 'latte', material: 'lit', build: latteGeometry, reach: 36,
          places: () => [...LATTE_SET_XS.flatMap(x => latteSet(x, 30, 0.77)), ...LATTE_SIDE_XS.flatMap(x => latteSet(x, 288, 1.04))] }),
        kind({ name: 'sunrisePath', material: 'glow', build: sunrisePathGeometry, reach: 200, lift: 0.5, renderOrder: -1,
          places: () => [{ x: 180, y: seaTop + 4, ry: 0, s: 1, phase: 0 }] }),
      ];
    default:
      return [];
  }
}