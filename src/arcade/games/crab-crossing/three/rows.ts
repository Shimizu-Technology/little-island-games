import { CircleGeometry, Color, type BufferGeometry } from 'three';
import { box, merge, paint } from '../../../kit3d/paint';
import { PLAYFIELD_COLUMNS } from './camera';
import type { CrossingWorldLook } from './look';

const _a = new Color();
const _b = new Color();
/** `t` of the way from one hex colour to another. */
export const mixHex = (a: string, b: string, t: number) => `#${_a.set(a).lerp(_b.set(b), t).getHexString()}`;

/** Width of the outer scenery apron on each side of the 9-column playfield (covers wide landscape). */
export const BORDER_APRON_WIDTH = 12;
export const ROW_TOTAL_WIDTH = PLAYFIELD_COLUMNS + BORDER_APRON_WIDTH * 2;

const HALF_PLAY = PLAYFIELD_COLUMNS / 2; // 4.5
const APRON_CENTER = HALF_PLAY + BORDER_APRON_WIDTH / 2; // 10.5

/** Ground surface elevations per row kind (gives subtle toy-diorama depth between safe banks, road and water). */
export const ROW_SURFACE_Y = {
  sand: 0,
  grass: 0,
  road: -0.05,
  tram: -0.04,
  lagoon: -0.14,
} as const;

export type CrossingRowKind = keyof typeof ROW_SURFACE_Y;

/**
 * A flat patch of colour on the ground: a puddle, a reef under the water, a patch of shade. Nothing
 * drawn on the nine columns by a world stands up, so a child never takes decoration for a palm.
 */
function patch(x: number, y: number, z: number, rx: number, rz: number, color: string, seg = 8): BufferGeometry {
  return paint(new CircleGeometry(1, seg).rotateX(-Math.PI / 2).scale(rx, 1, rz).translate(x, y, z), color);
}

/** Canoe Lagoon's beach beside the playfield, in squares; past it the lagoon is open. */
export const SHORE_WIDTH = 1;

/** Rainy Coast's puddles: which rows hold them, where, and how big. The scene puts a drop's ring in each. */
export type Puddle = { readonly kind: CrossingRowKind; readonly alt: boolean; readonly x: number; readonly z: number; readonly size: number };
export const PUDDLES: readonly Puddle[] = (
  [
    ['road', false, -2.6, 0.16, 0.46],
    ['road', false, 2.1, -0.18, 0.36],
    ['road', true, -0.5, -0.12, 0.42],
    ['road', true, 3.4, 0.1, 0.34],
    ['road', true, -6.4, 0.05, 0.6],
    ['sand', false, -3.1, 0.1, 0.34],
    ['sand', false, 1.6, 0.18, 0.3],
    ['sand', false, 5.6, 0.1, 0.5],
    ['sand', true, -0.9, -0.16, 0.36],
    ['sand', true, -5.8, 0.1, 0.5],
    ['grass', false, 2.7, 0.14, 0.32],
    ['grass', true, -2.2, -0.12, 0.34],
  ] as const
).map(([kind, alt, x, z, size]) => ({ kind, alt, x, z, size }));
function puddles(kind: CrossingRowKind, alt: boolean, topY: number, look: CrossingWorldLook): BufferGeometry[] {
  if (look.id !== 'w5') return [];
  return PUDDLES.filter((p) => p.kind === kind && p.alt === alt).flatMap((p) => [
    patch(p.x, topY, p.z, p.size, p.size * 0.62, look.puddleRim, 9),
    patch(p.x - 0.02, topY + 0.002, p.z - 0.01, p.size * 0.84, p.size * 0.48, look.puddle, 9),
  ]);
}

/** Raised sand or grass rest strip: 9-column bright playfield framed by slightly deeper border aprons. */
export function restRowStrip(
  kind: 'sand' | 'grass',
  alt: boolean,
  look: CrossingWorldLook,
): BufferGeometry {
  const topColor = kind === 'sand'
    ? (alt ? look.sandDark : look.sandLight)
    : (alt ? look.grassDark : look.grassLight);
  const borderColor = kind === 'sand' ? look.sandBorder : look.grassBorder;
  const accentColor = kind === 'sand'
    ? (alt ? look.sandLight : look.sandDark)
    : (alt ? look.grassLight : look.grassDark);

  // Canoe Lagoon's strips end in a narrow beach with open water past it.
  const apron = look.id === 'w2' ? SHORE_WIDTH : BORDER_APRON_WIDTH,
    apronAt = HALF_PLAY + apron / 2;
  const parts: BufferGeometry[] = [
    // Playfield strip (top at y = 0, depth 0.36 so adjacent water/road steps show a clean bank edge).
    box(PLAYFIELD_COLUMNS, 0.36, 1, [0, -0.18, 0], topColor),
    // Outer left and right border aprons (slightly raised 0.03 to frame the 9-column playfield).
    box(apron, 0.39, 1, [-apronAt, -0.165, 0], borderColor),
    box(apron, 0.39, 1, [apronAt, -0.165, 0], borderColor),
  ];
  if (look.id === 'w2') {
    const open = BORDER_APRON_WIDTH - apron, at = HALF_PLAY + apron + open / 2, y = ROW_SURFACE_Y.lagoon;
    for (const side of [-1, 1]) {
      parts.push(box(open, 0.24, 1, [side * at, y - 0.12, 0], look.waterBorder));
      // Foam where the beach meets the water, and reef below it.
      parts.push(box(0.1, 0.012, 1, [side * (HALF_PLAY + apron + 0.05), y + 0.006, 0], look.waterFoam));
      parts.push(...reef(side * (HALF_PLAY + apron + 0.9), side * ROW_TOTAL_WIDTH / 2, y, alt, look, 1));
    }
  }
  if (look.id === 'w4') parts.push(...shade(alt, kind === 'sand' ? look.sandBorder : look.grassBorder, look));
  if (look.id === 'w6') parts.push(...sandbarEdge(alt, look));
  parts.push(...puddles(kind, alt, 0.013, look));

  // Subtle tile-grid stepping accents across the 9 columns so square columns read quietly.
  for (let c = 0; c < PLAYFIELD_COLUMNS; c++) {
    if ((c + (alt ? 1 : 0)) % 2 === 0) {
      parts.push(box(0.22, 0.015, 0.14, [c - 4 + (c % 3 - 1) * 0.18, 0.004, ((c * 37) % 5 - 2) * 0.12], accentColor));
    }
  }
  return merge(parts);
}

/**
 * Reef under Canoe Lagoon's water: pale shallows dotted with coral, `size` 1 beside the lanes and
 * smaller in them. The dots are far too small to stand on, so nobody takes one for a stone.
 */
function reef(from: number, to: number, topY: number, alt: boolean, look: CrossingWorldLook, size: number): BufferGeometry[] {
  const out: BufferGeometry[] = [], lo = Math.min(from, to), hi = Math.max(from, to), base = alt ? look.waterDeep : look.water;
  for (let i = 0, x = lo + (alt ? 1 : 0.4); x < hi - 0.4; i++, x += 1.5 + ((i * 7) % 4) * 0.32) {
    const z = (((i * 41 + (alt ? 11 : 0)) % 7) - 3) * 0.08;
    out.push(patch(x, topY + 0.002, z, 0.5 * size, 0.22 * size, mixHex(base, look.waterGlint, 0.4), 8));
    for (let k = 0; k < 4; k++) {
      const r = (0.1 - k * 0.012) * size;
      out.push(patch(x + (k * 0.2 - 0.3) * size, topY + 0.004, z + ((k * 5 + i) % 3 - 1) * 0.09 * size, r, r * 0.8, look.reef[(i + k) % look.reef.length], 6));
    }
  }
  return out;
}
/** Dark leaf shade over Mangrove Channels' banks: deep beside the playfield, a light dapple on it. */
function shade(alt: boolean, border: string, look: CrossingWorldLook): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  for (let i = 0; i < 7; i++)
    for (const side of [-1, 1]) out.push(patch(side * (4.95 + i * 1.5 + (alt ? 0.5 : 0)), 0.034, ((i * 29) % 5 - 2) * 0.1, 0.72, 0.42, mixHex(border, look.shade, 0.6), 7));
  return out;
}
/** Sunrise Sandbar: the bar's wet rim and the foam that washes along it, the whole way across. */
function sandbarEdge(alt: boolean, look: CrossingWorldLook): BufferGeometry[] {
  const out: BufferGeometry[] = [], half = ROW_TOTAL_WIDTH / 2;
  for (const side of [-1, 1]) {
    for (const [from, to, y] of [[-half, -HALF_PLAY, 0.034], [-HALF_PLAY, HALF_PLAY, 0.006], [HALF_PLAY, half, 0.034]] as const)
      out.push(box(to - from, 0.006, 0.13, [(from + to) / 2, y, side * 0.435], look.wetSand));
    for (let i = 0, x = -half + (alt ? 0.2 : 0.9); x < half - 1; i++, x += 1.35) {
      const w = 0.7 + ((i * 5) % 4) * 0.16;
      out.push(box(w, 0.008, 0.05 + ((i * 3) % 3) * 0.018, [x + w / 2, Math.abs(x + w / 2) > HALF_PLAY - w / 2 ? 0.04 : 0.011, side * 0.465], look.waterFoam));
    }
  }
  return out;
}

/** Asphalt road strip with optional dashed lane divider along the near (+z) edge for multi-row roads. */
export function roadRowStrip(
  alt: boolean,
  dashed: boolean,
  look: CrossingWorldLook,
): BufferGeometry {
  const topY = ROW_SURFACE_Y.road;
  const bodyH = 0.32;
  const cy = topY - bodyH / 2;
  const roadColor = alt ? look.roadAlt : look.road;

  const parts: BufferGeometry[] = [
    box(PLAYFIELD_COLUMNS, bodyH, 1, [0, cy, 0], roadColor),
    box(BORDER_APRON_WIDTH, bodyH, 1, [-APRON_CENTER, cy, 0], look.roadBorder),
    box(BORDER_APRON_WIDTH, bodyH, 1, [APRON_CENTER, cy, 0], look.roadBorder),
    // Subtle playfield boundary curb markers at columns -0.5 and +8.5.
    box(0.08, 0.03, 0.96, [-HALF_PLAY, topY + 0.015, 0], look.roadCurb),
    box(0.08, 0.03, 0.96, [HALF_PLAY, topY + 0.015, 0], look.roadCurb),
  ];

  parts.push(...puddles('road', alt, topY + 0.004, look));
  if (dashed) {
    // Crisp lane divider dashes spanning the road width.
    for (let x = -11; x <= 11; x += 1.5) {
      parts.push(box(0.68, 0.014, 0.09, [x, topY + 0.007, 0.46], look.roadDash));
    }
  }
  return merge(parts);
}

/** Tram crossing strip: gravel ballast bed, chunky timber sleepers, and gleaming twin steel rails. */
export function tramRowStrip(look: CrossingWorldLook): BufferGeometry {
  const topY = ROW_SURFACE_Y.tram;
  const bodyH = 0.32;
  const cy = topY - bodyH / 2;
  const parts: BufferGeometry[] = [
    box(PLAYFIELD_COLUMNS, bodyH, 1, [0, cy, 0], look.railBallast),
    box(BORDER_APRON_WIDTH, bodyH, 1, [-APRON_CENTER, cy, 0], look.railBorder),
    box(BORDER_APRON_WIDTH, bodyH, 1, [APRON_CENTER, cy, 0], look.railBorder),
  ];

  // Timber railway sleepers across the visible span (spaced every 0.85 units).
  for (let x = -13; x <= 13; x += 0.85) {
    parts.push(box(0.24, 0.045, 0.78, [x, topY + 0.022, 0], look.railSleeper));
  }

  // Twin steel rails (dark web + bright worn steel top catching the sunlight).
  for (const rz of [-0.25, 0.25]) {
    parts.push(box(ROW_TOTAL_WIDTH, 0.05, 0.07, [0, topY + 0.06, rz], look.railSteel));
    parts.push(box(ROW_TOTAL_WIDTH, 0.025, 0.085, [0, topY + 0.09, rz], look.railHead));
  }
  return merge(parts);
}

/** Lagoon water strip: sunken turquoise channel, deeper border water, and bright seafoam ripples. */
export function lagoonRowStrip(alt: boolean, look: CrossingWorldLook): BufferGeometry {
  const topY = ROW_SURFACE_Y.lagoon;
  const bodyH = 0.24;
  const cy = topY - bodyH / 2;
  const waterColor = alt ? look.waterDeep : look.water;

  const parts: BufferGeometry[] = [
    box(PLAYFIELD_COLUMNS, bodyH, 1, [0, cy, 0], waterColor),
    box(BORDER_APRON_WIDTH, bodyH, 1, [-APRON_CENTER, cy, 0], look.waterBorder),
    box(BORDER_APRON_WIDTH, bodyH, 1, [APRON_CENTER, cy, 0], look.waterBorder),
  ];

  if (look.id === 'w2') {
    parts.push(...reef(-HALF_PLAY, HALF_PLAY, topY, alt, look, 0.72));
    for (const side of [-1, 1]) parts.push(...reef(side * (HALF_PLAY + 0.4), side * ROW_TOTAL_WIDTH / 2, topY, alt, look, 1));
  }
  if (look.id === 'w6')
    // Sand showing through water shallow enough to wade.
    for (let i = 0; i < 15; i++)
      parts.push(patch(-15 + i * 2.15 + (alt ? 0.8 : 0), topY + 0.002, (((i * 17) % 5) - 2) * 0.12, 0.85, 0.16, mixHex(waterColor, look.sandLight, 0.42), 8));

  // Soft varied aqua wave shimmer streaks so lagoon water reads organically (distinct from road dashes).
  for (let i = 0; i < 11; i++) {
    const x = -10.2 + i * 2.0 + (alt ? 0.55 : -0.3) + ((i * 19) % 5 - 2) * 0.12;
    const z = ((i * 53 + (alt ? 17 : 0)) % 7 - 3) * 0.11;
    const w = 0.28 + (i % 3) * 0.18;
    const tint = i % 2 === 0 ? look.waterGlint : look.waterFoam;
    parts.push(box(w, 0.01, 0.036, [x, topY + 0.006, z], tint));
  }
  return merge(parts);
}
