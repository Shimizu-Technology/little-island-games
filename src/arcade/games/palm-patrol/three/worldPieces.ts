import { BufferGeometry, CircleGeometry, Float32BufferAttribute } from 'three';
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
 * - Breadfruit Ridge: breadfruit trees heavy with green fruit among the palms, and pale limestone rocks.
 * - Rain Garden: clumps of big taro leaves with red ginger, and rain puddles on the sand.
 * - Sunrise Palms: pairs of latte stones along the beach, and the rising sun's gold path on the sea.
 *
 * Units are logical units (u); every piece stands on the sand at its origin with up +y, and every
 * builder returns fresh geometry that the caller owns and frees.
 */

type V3 = [number, number, number];

/** How a piece moves: sways in the breeze, bobs on the water, flickers as a light, or holds still. */
export type PropMotion = 'sway' | 'bob' | 'flicker' | 'still';

/** One placed piece: where it stands on the sand (logical x, y), its turn, its size, and its own phase. */
export type PropPlace = { readonly x: number; readonly y: number; readonly ry: number; readonly s: number; readonly phase: number };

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
  const a = paint(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3)), centre).getAttribute('color');
  const b = paint(new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3)), rim).getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const r = Math.min(1, Math.hypot(p.getX(i), p.getZ(i)));
    for (let c = 0; c < 3; c++) cols[i * 3 + c] = (a.array[c] as number) * (1 - r) + (b.array[c] as number) * r;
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
    ball(1, [0, 4, 0], hull, 10, [32, 5, 6.5]),
    box(50, 1.4, 5, [0, 8.2, 0], wood),
    ball(1, [0, 3, -24], float, 8, [20, 3, 3]),
    box(2, 1.6, 26, [-11, 7, -12], wood),
    box(2, 1.6, 26, [11, 7, -12], wood),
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
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, r = 3 + (i % 3) * 1.5, h = 14 + (i % 3) * 5;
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
  const parts: BufferGeometry[] = [cyl(1.5, 1.9, 38, [0, 19, 0], bamboo, 6), box(12, 1.6, 1.6, [4, 36, 0], bamboo)];
  for (const y of [9, 19, 29]) parts.push(cyl(2.1, 2.1, 1, [0, y, 0], node, 6));
  // The lantern's woven cage around the light: a top and a bottom cap and four ribs.
  parts.push(cyl(2.6, 3.6, 1.4, [LANTERN_AT[0], LANTERN_AT[1] + 4.6, 0], cage, 6), cyl(3.6, 2.6, 1.4, [LANTERN_AT[0], LANTERN_AT[1] - 4.6, 0], cage, 6));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    parts.push(box(0.9, 9, 0.9, [LANTERN_AT[0] + Math.cos(a) * 4.4, LANTERN_AT[1], Math.sin(a) * 4.4], cage));
  }
  return merge(parts);
}

/** A lantern's warm light, inside its cage, with a soft glow on the sand below the post. */
export function lanternLightGeometry(): BufferGeometry {
  const pool = flatDisc(14, '#FFE3A0', '#F2C66E').scale(11, 1, 8).translate(LANTERN_AT[0], 0.3, 2);
  return merge([ball(3.8, LANTERN_AT, '#FFE9A0', 8), ball(2.2, [LANTERN_AT[0], LANTERN_AT[1] + 0.6, 1.6], '#FFF8DA', 6), pool]);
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

/** A breadfruit tree: a stout trunk, a dome of big lobed leaves and round green fruit hanging under it. */
export function breadfruitTreeGeometry(): BufferGeometry {
  const bark = '#6E5034', leafDeep = '#2F7A3A', leaf = '#3F8F44', leafLight = '#6CBF55', fruit = '#A8D45A';
  const parts: BufferGeometry[] = [cyl(4.2, 6.4, 56, [0, 28, 0], bark, 7), cyl(2, 3, 20, [5, 46, 0], bark, 5, [0, 0, -0.7]), cyl(2, 3, 20, [-5, 44, 0], bark, 5, [0, 0, 0.75])];
  const dome: [number, number, number, number, string][] = [
    [0, 70, 0, 22, leaf], [-17, 62, 4, 16, leafDeep], [17, 62, -3, 16, leafDeep], [6, 64, 15, 15, leaf], [-6, 64, -15, 15, leafDeep], [0, 82, 2, 14, leafLight],
  ];
  for (const [x, y, z, r, c] of dome) parts.push(ball(r, [x, y, z], c, 8, [1, 0.78, 1]));
  // Big lobed leaves lying over the dome's edge.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    parts.push(ball(1, [Math.cos(a) * 24, 60, Math.sin(a) * 24], i % 2 ? leafLight : leaf, 6, [9, 1.8, 5]).rotateY(-a));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    parts.push(ball(4.6, [Math.cos(a) * 15, 50 + (i % 2) * 4, Math.sin(a) * 15], fruit, 6));
  }
  return merge(parts);
}

/** A cluster of pale limestone rocks from the ridge, with moss on their tops. */
export function limestoneGeometry(): BufferGeometry {
  return merge([
    ball(1, [0, 6, 0], '#D9D1BD', 7, [13, 9, 10]),
    ball(1, [12, 4, 5], '#BEB39A', 6, [8, 6, 7]),
    ball(1, [-11, 3.5, 6], '#CFC6AE', 6, [7, 5, 6]),
    ball(1, [-2, 13.5, -1], '#7FA05A', 6, [7, 2, 5]),
    ball(1, [12, 9, 4], '#8DB066', 5, [4, 1.4, 3]),
  ]);
}

// ---------------------------------------------------------------------------------------------
// Rain Garden
// ---------------------------------------------------------------------------------------------

/** A clump of big heart-shaped taro leaves on tall stalks, with a spike of red ginger. */
export function taroGeometry(): BufferGeometry {
  const stalk = '#8FBF6A', leaf = '#3E9A52', leafLight = '#5DBA62', ginger = '#D8434C', gingerTip = '#F2A0A4';
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2, h = 18 + (i % 3) * 5, r = 9;
    parts.push(cyl(0.9, 1.3, h, [Math.cos(a) * 3, h / 2, Math.sin(a) * 3], stalk, 4, [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]));
    parts.push(ball(1, [0, 0, 0], i % 2 ? leafLight : leaf, 8, [11, 1.6, 8]).rotateZ(0.35).rotateY(-a).translate(Math.cos(a) * r, h + 1, Math.sin(a) * r));
  }
  parts.push(cyl(0.9, 1.1, 16, [0, 8, 0], stalk, 4), cone(3.2, 11, [0, 20, 0], ginger, 6), ball(1.4, [0, 26, 0], gingerTip, 5));
  return merge(parts);
}

/** A rain puddle lying on the sand: pale sky-blue water with a bright rim and a raindrop's ring. */
export function puddleGeometry(): BufferGeometry {
  const ring = flatDisc(16, '#E6F6FA', '#E6F6FA').scale(0.34, 1, 0.34).translate(0.25, 0.05, -0.1);
  const inner = flatDisc(16, '#BFE0E8', '#BFE0E8').scale(0.28, 1, 0.28).translate(0.25, 0.08, -0.1);
  return merge([flatDisc(20, '#A9D4E2', '#E2F2F6'), ring, inner]);
}

// ---------------------------------------------------------------------------------------------
// Sunrise Palms
// ---------------------------------------------------------------------------------------------

/** A pair of latte stones: two tapering stone pillars, each crowned with its bowl-shaped capstone. */
export function latteGeometry(): BufferGeometry {
  const pillar = '#C9B79C', cap = '#DCCBB0', shade = '#A8967C';
  const parts: BufferGeometry[] = [];
  for (const x of [-11, 11]) {
    parts.push(cyl(3.6, 5.4, 24, [x, 12, 0], pillar, 4, [0, Math.PI / 4, 0]));
    parts.push(cyl(9, 5, 7, [x, 27.5, 0], cap, 8), cyl(9.2, 9.2, 0.8, [x, 31.2, 0], shade, 8));
  }
  return merge(parts);
}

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

/** How far each world's palm crowns toss in the breeze, as a multiple of Coconut Cove's sway. */
export const CROWN_SWAY: Record<GroveWorldId, number> = { w1: 1, w2: 2.4, w3: 0.8, w4: 1, w5: 1.2, w6: 1 };

const SIDE_YS = [90, 240, 430] as const;
const kind = (k: Omit<PropKind, 'lift' | 'motion' | 'renderOrder'> & Partial<Pick<PropKind, 'lift' | 'motion' | 'renderOrder'>>): PropKind =>
  ({ lift: 0, motion: 'still', renderOrder: 0, ...k });

/** Each world's own pieces (none in Coconut Cove). */
export function worldPropKinds(world: GroveWorldId): readonly PropKind[] {
  const [canopyTop, canopyFront] = PROP_ZONES.canopyY, [shoreTop, shoreBottom] = PROP_ZONES.shoreY, [seaTop] = PROP_ZONES.seaY;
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
          places: () => [...row(31, -960, 1320, 96, canopyFront - 4, 3, [1, 1]), ...row(32, -900, 1260, 120, shore, shoreJitter, [0.9, 1]), ...sides(33, SIDE_YS, [1, 1.1])].map(p => ({ ...p, ry: 0 })) }),
        kind({ name: 'lanternLight', material: 'glow', build: lanternLightGeometry, reach: 40, motion: 'flicker', renderOrder: 1,
          places: () => [...row(31, -960, 1320, 96, canopyFront - 4, 3, [1, 1]), ...row(32, -900, 1260, 120, shore, shoreJitter, [0.9, 1]), ...sides(33, SIDE_YS, [1, 1.1])].map(p => ({ ...p, ry: 0 })) }),
        kind({ name: 'moonPath', material: 'glow', build: moonPathGeometry, reach: 200, lift: 0.5, renderOrder: -1,
          places: () => [{ x: 180, y: seaTop + 4, ry: 0, s: 1, phase: 0 }] }),
      ];
    case 'w4':
      return [
        kind({ name: 'breadfruit', material: 'lit', build: breadfruitTreeGeometry, reach: 95, motion: 'sway',
          places: () => [...row(41, -922, 1282, 152, canopyTop + 22, 10, [0.9, 1.1]), ...sides(42, SIDE_YS, [0.9, 1.05])] }),
        kind({ name: 'limestone', material: 'lit', build: limestoneGeometry, reach: 26,
          places: () => [...row(43, -900, 1260, 110, canopyFront - 4, 3, [0.9, 1.2]), ...row(44, -900, 1260, 90, shore, shoreJitter, [0.7, 1]), ...sides(45, SIDE_YS, [1, 1.4])] }),
      ];
    case 'w5':
      return [
        kind({ name: 'taro', material: 'lit', build: taroGeometry, reach: 34, motion: 'sway',
          places: () => [...row(51, -900, 1260, 58, canopyFront - 4, 3, [0.9, 1.15]), ...row(52, -900, 1260, 64, shore, shoreJitter, [0.75, 0.95]), ...sides(53, SIDE_YS, [1, 1.3])] }),
        kind({ name: 'puddle', material: 'lit', build: puddleGeometry, reach: 24, lift: 0.25, renderOrder: -1,
          places: () => [...row(54, -880, 1240, 120, shore, shoreJitter * 0.6, [9, 14]), ...sides(55, [170, 360], [14, 22])] }),
      ];
    case 'w6':
      return [
        kind({ name: 'latte', material: 'lit', build: latteGeometry, reach: 36,
          places: () => [...row(61, -960, 1320, 132, canopyFront - 6, 3, [1, 1.1]), ...row(62, -900, 1260, 180, shore, shoreJitter, [0.75, 0.85], x => x > 60 && x < 300), ...sides(63, SIDE_YS, [1.1, 1.3])].map(p => ({ ...p, ry: 0 })) }),
        kind({ name: 'sunrisePath', material: 'glow', build: sunrisePathGeometry, reach: 200, lift: 0.5, renderOrder: -1,
          places: () => [{ x: 180, y: seaTop + 4, ry: 0, s: 1, phase: 0 }] }),
      ];
    default:
      return [];
  }
}