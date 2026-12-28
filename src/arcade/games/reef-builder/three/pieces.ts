import { BufferGeometry, CircleGeometry, Float32BufferAttribute, PlaneGeometry, RingGeometry, Shape, ShapeGeometry, SphereGeometry } from 'three';
import { ball, box, capsule, cone, cyl, merge, paint } from '../../../kit3d/paint';
import type { CoralShape } from '../play/corals';
import { CORAL_TONES, REEF_ACTORS, type ResolvedReefLook } from './look';
import { COS_PITCH, SIN_PITCH } from './view';

/**
 * Reef Builder's own models, built from kit3d's vertex-coloured parts. Every model is our own: rounded
 * polyp clusters, never bevelled jewel blocks. Units are reef spaces (1 = one space); models are built
 * centred on their own origin so the world can place them exactly on the grid. A model that is
 * outlined returns its silhouette parts separately, so the ink hull is smooth and unbroken.
 */

export type Outlined = { readonly geometry: BufferGeometry; readonly silhouette: BufferGeometry };

/** The sand faces sit in z = 0; a sand square is this wide, leaving a thin line of lagoon water between spaces. */
export const SAND_SIZE = 0.9;
export const SAND_DEPTH = 0.06;
/** Depth of a coral mound's centre in front of the sand. */
export const CORAL_Z = 0.21;
/** Cartoon ink width around coral at full size (spaces): 2.6 pt on a 393 pt-wide phone. */
export const CORAL_INK = 0.06;
/**
 * The coral ink never grows past this many points: every phone keeps its 0.06-space outline, and a large
 * space (an iPad's 114 pt) keeps a phone's outline instead of a 7 pt one, so an edge coral stays clear of
 * the frame's rails.
 */
export const CORAL_INK_MAX_PT = 2.7;
/** The coral ink in spaces for a space `cell` pt wide. */
export const coralInkFor = (cell: number) => Math.min(CORAL_INK, CORAL_INK_MAX_PT / Math.max(1, cell));
/** Ink around reef stones, trapped fish, the wild reef and Pip. */
export const PROP_INK = 0.045;
/** The Make Ten top's disc sits in front of the polyps; its numeral just in front of the disc. */
export const TOP_Z = 0.37;
export const DIGIT_Z = TOP_Z + 0.034;
export const DIGIT_HEIGHT = 0.44;
export const DIGIT_STROKE = 0.085;
/** Glows lie just in front of the sand: the landing light, then the preview halo. */
export const LANDING_Z = 0.012;
export const HALO_Z = 0.006;
/** The opening polyps of the clear preview, in front of every polyp. */
export const OPEN_Z = 0.34;
/** The trapped fish peeks out in front of its coral's mound (and of a Make Ten top). */
export const FISH_Z = 0.7;

/** Where a coral mound's five polyps sit (local x, y). */
export const POLYP_SPOTS: readonly (readonly [number, number])[] = [[-0.19, 0.18], [0.19, 0.18], [-0.19, -0.17], [0.19, -0.17], [0, 0.005]];

export function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function hexRgb(hex: string): [number, number, number] {
  const p = parseInt(hex.slice(1), 16);
  return [((p >> 16) & 255) / 255, ((p >> 8) & 255) / 255, (p & 255) / 255];
}

/** Two colours mixed in display space, returned in the linear light three expects. */
function mixRgb(a: string, b: string, t: number): [number, number, number] {
  const u = Math.max(0, Math.min(1, t)), A = hexRgb(a), B = hexRgb(b);
  const toLinear = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
  return [0, 1, 2].map(i => toLinear(A[i] + (B[i] - A[i]) * u)) as [number, number, number];
}

function withColours(g: BufferGeometry, f: (x: number, y: number, z: number) => [number, number, number]): BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (geo !== g) g.dispose();
  const pos = geo.getAttribute('position'), c = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [r, gg, b] = f(pos.getX(i), pos.getY(i), pos.getZ(i));
    c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new Float32BufferAttribute(c, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}

// ---------------------------------------------------------------------------------------------
// The nursery: sand spaces, the lagoon water behind them and the lashed bamboo frame.
// ---------------------------------------------------------------------------------------------

/** One pale sand space, its face at z = 0 (centred on the space). */
export function sandGeometry(colour: string = REEF_ACTORS.sand): BufferGeometry {
  return box(SAND_SIZE, SAND_SIZE, SAND_DEPTH, [0, 0, -SAND_DEPTH / 2], colour);
}

/** The lagoon water seen in the thin lines between the spaces: one sheet behind all 64. */
export function waterLinesGeometry(width: number, height: number): BufferGeometry {
  return box(width, height, 0.05, [0, 0, -SAND_DEPTH - 0.03], REEF_ACTORS.waterLine);
}

/** A soft round contact shadow on the sand under a coral or stone (faces the camera), and how far it is set down and right. */
export const SHADOW_RADIUS = 0.4;
export const SHADOW_OFFSET: readonly [number, number] = [0.04, -0.05];
export function contactShadowGeometry(): BufferGeometry {
  return new CircleGeometry(SHADOW_RADIUS, 20).scale(1, 0.92, 1);
}

/** How far (× the pole's radius) the side poles run up past the top rail's centre, and the rails past the side poles. */
export const FRAME_OVERHANG = 1.15;

export type FrameSpec = {
  /** Half the frame's inside width and height (world), its poles' radius and depth, and how far its legs reach down. */
  readonly halfW: number; readonly halfH: number; readonly radius: number; readonly z: number; readonly legBottom: number;
  /**
   * The frame's ink width and the clear gap (world) the reef keeps from its rails. The corner lashings are
   * kept that clear of the reef's corner too (`lashingReach`). Left out, they keep their full length.
   */
  readonly ink?: number; readonly gap?: number;
};

/** A corner lashing: two crossed rope wraps, each this thick (× the pole's radius) and at most this far from the corner to its tip's centre. */
export const LASHING_RADIUS = 0.42;
export const LASHING_REACH = 1.1;
/** The wraps sit this far (× the pole's radius) in front of the poles, which the 10° camera draws a little lower. */
export const LASHING_LIFT = 0.8;

/**
 * How far (world, corner to tip's centre) each lashing wrap may run along its diagonal. The reef's corner
 * space starts `r + ink + gap` inside both rails' centre lines, so each wrap's inked tip stays `gap` clear of
 * that corner on screen, even at the top corners, where being in front draws the wrap a little lower,
 * toward the reef. At most LASHING_REACH; never so short that the wrap stops covering both poles.
 */
export function lashingReach(r: number, ink: number, gap: number): number {
  const D = r + ink + gap, tip = r * LASHING_RADIUS + ink + gap, down = r * LASHING_LIFT * SIN_PITCH;
  const clear = (h: number) => {
    const dx = D - (h * Math.SQRT1_2), dy = D - (h * Math.SQRT1_2 * COS_PITCH + down);
    return dx <= 0 || dy <= 0 ? -1 : Math.hypot(dx, dy) - tip;
  };
  let lo = r * 0.5, hi = r * LASHING_REACH;
  if (clear(hi) >= 0) return hi;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (clear(mid) >= 0) lo = mid; else hi = mid; }
  return lo;
}

/**
 * The lashed bamboo coral nursery frame: four poles around the reef whose side poles run on down into the
 * lagoon as its legs, rope lashed across each corner, and darker nodes along every pole. Capsules keep
 * every outline smooth.
 */
export function frameGeometry(s: FrameSpec): Outlined {
  const a = REEF_ACTORS, r = s.radius, z = s.z, over = r * FRAME_OVERHANG;
  const across = 2 * (s.halfW + over), sideTop = s.halfH + over;
  const shape: BufferGeometry[] = [], detail: BufferGeometry[] = [];
  for (const y of [s.halfH, -s.halfH]) shape.push(capsule(r, Math.max(0.01, across - 2 * r), [0, y, z], a.bamboo, [0, 0, Math.PI / 2], 10));
  for (const x of [-s.halfW, s.halfW]) {
    const len = sideTop - s.legBottom;
    shape.push(capsule(r, Math.max(0.01, len - 2 * r), [x, (sideTop + s.legBottom) / 2, z], a.bamboo, undefined, 10));
  }
  // Lashings: two crossed rope wraps on each corner, in front of both poles, their tips clear of the reef.
  const reach = s.ink === undefined || s.gap === undefined ? r * LASHING_REACH : lashingReach(r, s.ink, s.gap);
  for (const x of [-s.halfW, s.halfW]) for (const y of [-s.halfH, s.halfH]) {
    for (const turn of [Math.PI / 4, -Math.PI / 4]) shape.push(capsule(r * LASHING_RADIUS, 2 * reach, [x, y, z + r * LASHING_LIFT], a.rope, [0, 0, turn], 8));
    detail.push(ball(r * 0.34, [x, y, z + r * 1.15], a.ropeDark, 8));
  }
  // Nodes: slim darker rings, inside the poles' ink.
  const ring = (at: [number, number, number], horizontal: boolean) => detail.push(cyl(r * 1.08, r * 1.08, r * 0.32, at, a.bambooNode, 10, horizontal ? [0, 0, Math.PI / 2] : undefined));
  const step = 1.9;
  for (const y of [s.halfH, -s.halfH]) for (let x = -s.halfW + step * 0.7; x < s.halfW - 0.4; x += step) ring([x, y, z], true);
  for (const x of [-s.halfW, s.halfW]) for (let y = s.halfH - step * 0.7; y > s.legBottom + 0.6; y -= step) ring([x, y, z], false);
  const silhouette = merge(shape.map(g => g.clone()));
  return { geometry: merge([...shape, ...detail]), silhouette };
}

/**
 * Sideways, the band is beside the reef, so it ends in one slim bamboo rail of the same nursery at its lower
 * edge, like the far rim upright: a pole with darker nodes and a rope wrap near each end. `width` and
 * `radius` in world units, centred on its own origin.
 */
export function bandRailGeometry(width: number, radius: number): Outlined {
  const a = REEF_ACTORS, shape: BufferGeometry[] = [], detail: BufferGeometry[] = [];
  shape.push(capsule(radius, Math.max(0.01, width - 2 * radius), [0, 0, 0], a.bamboo, [0, 0, Math.PI / 2], 10));
  for (const x of [-width / 2 + radius * 2.4, width / 2 - radius * 2.4]) {
    shape.push(capsule(radius * LASHING_RADIUS, radius * 1.6, [x, 0, radius * LASHING_LIFT], a.rope, [0, 0, Math.PI / 4], 8));
    detail.push(ball(radius * 0.34, [x, 0, radius * 1.15], a.ropeDark, 8));
  }
  const step = 1.9, from = -width / 2 + radius * 4.5, to = width / 2 - radius * 4.5;
  for (let x = from + step * 0.4; x < to; x += step) detail.push(cyl(radius * 1.08, radius * 1.08, radius * 0.32, [x, 0, 0], a.bambooNode, 10, [0, 0, Math.PI / 2]));
  const silhouette = merge(shape.map(g => g.clone()));
  return { geometry: merge([...shape, ...detail]), silhouette };
}

// ---------------------------------------------------------------------------------------------
// Corals: one chunky rounded mound per space with five polyps, joined into clusters by bridges and hubs.
// ---------------------------------------------------------------------------------------------

/**
 * The camera-facing part of an ellipsoid (radii rx, ry, rz) centred at `at`: everything a 10° camera can
 * see, from its crown out to `reach` past its rim. Its hidden back costs no triangles; a coral's outline
 * is a flat ink oval in the part's widest ring (`coralInkGeometry`), not a hull of this dome.
 */
function dome(rx: number, ry: number, rz: number, at: [number, number, number], colour: string, seg: number, rings: number, reach = 0.3): BufferGeometry {
  const g = new SphereGeometry(1, seg, rings, 0, Math.PI * 2, 0, Math.PI / 2 + reach).rotateX(Math.PI / 2);
  g.scale(rx, ry, rz).translate(at[0], at[1], at[2]);
  return paint(g, colour);
}

/** A polyp knob with its mouth painted on its crown (the mouth costs no extra triangles); its base sinks into the mound. */
function polyp(r: number, at: [number, number, number], colour: string, mouth: string, seg: number): BufferGeometry {
  const knob = dome(r, r, r, [0, 0, 0], colour, seg, 3, 0.1);
  const body = hexRgb(colour), lip = hexRgb(mouth), lin = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
  return withColours(knob, (_x, _y, z) => (z > r * 0.72 ? lip : body).map(lin) as [number, number, number]).translate(at[0], at[1], at[2]);
}

/** The coral's three parts: a mound per space, a bridge between side-by-side spaces, a hub in a full square. */
export type CoralPart = 'cell' | 'bridge' | 'hub';
/** Each part's footprint (half-width, half-height, depth) and the depth of its widest ring. */
export const CORAL_PARTS: Record<CoralPart, { rx: number; ry: number; rz: number; z: number }> = {
  cell: { rx: 0.43, ry: 0.43, rz: 0.25, z: 0 },
  bridge: { rx: 0.36, ry: 0.31, rz: 0.2, z: -0.02 },
  hub: { rx: 0.3, ry: 0.3, rz: 0.18, z: -0.03 },
};

/**
 * A coral part's cartoon outline: a smooth ink oval `ink` wider than the part all round, lying in the
 * part's widest ring, so the part covers all of it but the ring. The camera looks 10° down at a part in
 * the reef's plane, so this oval is exactly its silhouette plus the ink, an unbroken ring at any size.
 * It faces away from the camera, for kit3d's back-face ink material.
 */
export function coralInkGeometry(part: CoralPart, ink: number): BufferGeometry {
  const p = CORAL_PARTS[part];
  return paint(new CircleGeometry(1, 64).scale(p.rx + ink, p.ry + ink, 1).rotateY(Math.PI).translate(0, 0, p.z), '#2E211B');
}

/** Model detail: full on the reef and in hand; `small` for the tray's 0.45-size corals, with fewer facets. */
export type CoralDetail = 'full' | 'small';
const DETAIL = { full: { mound: 20, rings: 6, part: 16, knob: 8 }, small: { mound: 12, rings: 4, part: 10, knob: 6 } } as const;

/** One space of coral in tone `color` (0..3), centred on its own origin (the mound's centre). */
export function coralCellGeometry(color: number, detail: CoralDetail = 'full'): BufferGeometry {
  const t = CORAL_TONES[color] ?? CORAL_TONES[0], d = DETAIL[detail];
  const parts = [dome(0.43, 0.43, 0.25, [0, 0, 0], t.body, d.mound, d.rings)];
  // Each polyp sits on the mound's own surface, a third of it sunk in, so every one shows (the centre one too).
  for (const [x, y] of POLYP_SPOTS) {
    const r = x === 0 ? 0.1 : 0.105, surface = 0.25 * Math.sqrt(Math.max(0, 1 - (x / 0.43) ** 2 - (y / 0.43) ** 2));
    parts.push(polyp(r, [x, y, surface - r * 0.35], t.polyp, t.mouth, d.knob));
  }
  return merge(parts);
}

/** The coral between two side-by-side spaces of one cluster (local x along the pair), so a cluster reads as one coral. */
export function coralBridgeGeometry(color: number, detail: CoralDetail = 'full'): BufferGeometry {
  const t = CORAL_TONES[color] ?? CORAL_TONES[0], p = CORAL_PARTS.bridge, d = DETAIL[detail];
  return merge([dome(p.rx, p.ry, p.rz, [0, 0, p.z], t.body, d.part, d.rings - 1), polyp(0.085, [0, 0, 0.12], t.polyp, t.mouth, d.knob)]);
}

/** The coral filling the middle of four spaces of one cluster (a block's centre). */
export function coralHubGeometry(color: number, detail: CoralDetail = 'full'): BufferGeometry {
  const t = CORAL_TONES[color] ?? CORAL_TONES[0], p = CORAL_PARTS.hub, d = DETAIL[detail];
  return merge([dome(p.rx, p.ry, p.rz, [0, 0, p.z], t.body, d.part, d.rings - 1)]);
}

export type ClusterLayout = {
  readonly cells: readonly (readonly [number, number])[];
  /** Pairs of side-by-side cells (row, col of the left or upper one) and whether the pair runs down (vertical). */
  readonly bridges: readonly { readonly row: number; readonly col: number; readonly down: boolean }[];
  /** Top-left cells of every full 2 × 2 square inside the cluster. */
  readonly hubs: readonly (readonly [number, number])[];
};

/** How a coral's cells join into one cluster: a bridge between every two side-by-side cells and a hub in every full square. */
export function clusterLayout(cells: readonly (readonly [number, number])[]): ClusterLayout {
  const has = (r: number, c: number) => cells.some(([a, b]) => a === r && b === c);
  const bridges: { row: number; col: number; down: boolean }[] = [], hubs: [number, number][] = [];
  for (const [r, c] of cells) {
    if (has(r, c + 1)) bridges.push({ row: r, col: c, down: false });
    if (has(r + 1, c)) bridges.push({ row: r, col: c, down: true });
    if (has(r, c + 1) && has(r + 1, c) && has(r + 1, c + 1)) hubs.push([r, c]);
  }
  return { cells, bridges, hubs };
}

// ---------------------------------------------------------------------------------------------
// Reef stones, trapped fish and Make Ten tops.
// ---------------------------------------------------------------------------------------------

/** A reef stone is drawn a little inside its space, its outline within an edge coral's. */
const STONE_SCALE = 0.96;

/** A weathered grey reef stone filling one space: lumpy, pitted and barnacled. */
export function reefStoneGeometry(): Outlined {
  const a = REEF_ACTORS;
  const lumps = [
    ball(1, [0, -0.02, 0], a.rock, 14, [0.42, 0.38, 0.24]),
    ball(1, [-0.11, 0.13, 0.05], a.rockLight, 12, [0.26, 0.2, 0.17]),
    ball(1, [0.18, -0.11, 0.04], a.rock, 12, [0.21, 0.19, 0.16]),
  ];
  const detail = [
    ball(1, [0.1, 0.06, 0.2], a.rockDark, 8, [0.06, 0.05, 0.03]),
    ball(1, [-0.17, -0.12, 0.18], a.rockDark, 8, [0.05, 0.04, 0.03]),
    ball(1, [0.02, -0.22, 0.17], a.rockDark, 8, [0.04, 0.035, 0.03]),
    ball(0.035, [-0.02, 0.24, 0.17], a.barnacle, 6),
    ball(0.03, [0.24, 0.12, 0.15], a.barnacle, 6),
    ball(0.028, [-0.28, 0.02, 0.15], a.barnacle, 6),
  ];
  // Centred on its space: the lumps' own box sits on the origin.
  const silhouette = merge(lumps);
  silhouette.computeBoundingBox();
  const b = silhouette.boundingBox!, dx = -(b.min.x + b.max.x) / 2, dy = -(b.min.y + b.max.y) / 2;
  const k = STONE_SCALE;
  return { geometry: merge([...lumps.map(g => g.clone()), ...detail]).translate(dx, dy, 0).scale(k, k, k), silhouette: silhouette.translate(dx, dy, 0).scale(k, k, k) };
}

/** A small striped reef fish facing +x, tucked into a coral (blue and white, never Pip's gold). About 0.5 long. */
export function trappedFishGeometry(): Outlined {
  const a = REEF_ACTORS;
  const body = ball(1, [0, 0, 0], a.fish, 12, [0.2, 0.12, 0.08]);
  const tail = cone(0.1, 0.15, [-0.24, 0, 0], a.fishTail, 6, [0, 0, -Math.PI / 2]);
  const fin = cone(0.05, 0.09, [-0.02, 0.12, 0], a.fishTail, 5, [0, 0, 0.35]);
  const detail = [
    dome(0.026, 0.122, 0.082, [0.03, 0, 0], a.fishStripe, 8, 4),
    dome(0.024, 0.1, 0.07, [-0.09, 0, 0], a.fishStripe, 8, 4),
    dome(0.034, 0.034, 0.034, [0.12, 0.03, 0.055], a.fishEye, 7, 3),
    dome(0.019, 0.019, 0.019, [0.13, 0.03, 0.08], a.fishPupil, 6, 2),
  ];
  return { geometry: merge([body.clone(), tail.clone(), fin.clone(), ...detail]), silhouette: merge([body, tail, fin]) };
}

/** A Make Ten polyp top: a cream disc with a dark rim, facing the camera, centred on its origin. */
export function topDiscGeometry(): BufferGeometry {
  const a = REEF_ACTORS;
  // Two flat self-lit discs facing the camera: the dark rim, and the cream face just in front of it.
  return merge([paint(new CircleGeometry(0.335, 24).translate(0, 0, -0.004), a.topRim), paint(new CircleGeometry(0.3, 24), a.top)]);
}

type Pt = [number, number];
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, steps = 10): Pt[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as Pt;
  });
const flip = (strokes: Pt[][]): Pt[][] => strokes.map(s => s.map(([x, y]) => [-x, -y] as Pt));

/** Round, child-friendly numerals 1..9 as strokes in a box 0.56 wide and 1 tall, centred on the origin. */
const NINE: Pt[][] = [arc(0, 0.22, 0.24, 0.27, 0, 360, 16), [[0.24, 0.2], [0.23, -0.12], [0.13, -0.5]]];
export const DIGIT_STROKES: Record<number, Pt[][]> = {
  1: [[[-0.15, 0.3], [0.04, 0.5], [0.04, -0.5]], [[-0.17, -0.5], [0.25, -0.5]]],
  2: [[...arc(0, 0.22, 0.24, 0.27, 160, -25), [-0.25, -0.5], [0.27, -0.5]]],
  3: [arc(0, 0.25, 0.21, 0.24, 155, -90), arc(0, -0.235, 0.25, 0.265, 90, -155)],
  4: [[[0.13, -0.5], [0.13, 0.5], [-0.28, -0.17], [0.29, -0.17]]],
  5: [[[0.25, 0.5], [-0.19, 0.5], [-0.23, 0.07]], [[-0.23, 0.07], ...arc(0.0, -0.205, 0.26, 0.295, 128, -150)]],
  6: flip(NINE),
  7: [[[-0.27, 0.5], [0.28, 0.5], [-0.05, -0.5]]],
  8: [arc(0, 0.265, 0.2, 0.235, 0, 360, 16), arc(0, -0.235, 0.25, 0.265, 0, 360, 18)],
  9: NINE,
};

/**
 * Thick strokes, flat at z = 0, painted one colour: each a continuous ribbon whose joints are mitred, so a
 * curve's edge stays smooth, with a round cap at both ends and at every sharp corner.
 */
export function strokeGeometry(strokes: Pt[][], width: number, colour: string): BufferGeometry {
  const pos: number[] = [], half = width / 2, parts: BufferGeometry[] = [];
  const unit = (dx: number, dy: number): Pt => { const l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
  for (const raw of strokes) {
    const s = raw.filter((p, i) => i === 0 || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > 1e-6);
    if (s.length < 2) continue;
    const closed = Math.hypot(s[0][0] - s[s.length - 1][0], s[0][1] - s[s.length - 1][1]) < 1e-4;
    const n = s.length, left: Pt[] = [], right: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const prev = i > 0 ? s[i - 1] : closed ? s[n - 2] : null, next = i < n - 1 ? s[i + 1] : closed ? s[1] : null;
      const a = prev ? unit(s[i][0] - prev[0], s[i][1] - prev[1]) : null, b = next ? unit(next[0] - s[i][0], next[1] - s[i][1]) : null;
      const d = a && b ? unit(a[0] + b[0], a[1] + b[1]) : (a ?? b)!;
      // The miter: the offset along the joint's normal that keeps the ribbon `width` wide on both sides.
      const cos = a && b ? Math.max(0.5, d[0] * a[0] + d[1] * a[1]) : 1;
      const nx = (-d[1] * half) / cos, ny = (d[0] * half) / cos;
      left.push([s[i][0] + nx, s[i][1] + ny]); right.push([s[i][0] - nx, s[i][1] - ny]);
      const sharp = a && b ? a[0] * b[0] + a[1] * b[1] < 0.9 : !closed;
      if (sharp) parts.push(new CircleGeometry(half, 12).translate(s[i][0], s[i][1], 0));
    }
    for (let i = 1; i < n; i++) {
      const [l0, r0, l1, r1] = [left[i - 1], right[i - 1], left[i], right[i]];
      pos.push(l0[0], l0[1], 0, r0[0], r0[1], 0, l1[0], l1[1], 0, l1[0], l1[1], 0, r0[0], r0[1], 0, r1[0], r1[1], 0);
    }
  }
  const ribbon = new BufferGeometry();
  ribbon.setAttribute('position', new Float32BufferAttribute(pos, 3));
  ribbon.computeVertexNormals();
  return merge([paint(ribbon, colour), ...parts.map(p => paint(p, colour))]);
}

/** Make Ten numeral `value` (1..9), centred on its own origin, DIGIT_HEIGHT tall. */
export function digitGeometry(value: number): BufferGeometry {
  const v = Math.max(1, Math.min(9, Math.round(value)));
  const strokes = DIGIT_STROKES[v].map(s => s.map(([x, y]) => [x * DIGIT_HEIGHT, y * DIGIT_HEIGHT] as Pt));
  return strokeGeometry(strokes, DIGIT_STROKE, REEF_ACTORS.digit);
}

// ---------------------------------------------------------------------------------------------
// Glows: the sunlit landing light, the opening-polyp clear preview.
// ---------------------------------------------------------------------------------------------

function roundedSquare(size: number, radius: number): Shape {
  const s = new Shape(), h = size / 2, r = Math.min(radius, h);
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h);
  return s;
}

/** The sunlit landing light on one space: a warm gold glow with a pale sunlit core, filling the sand square. */
export function landingGlowGeometry(): BufferGeometry {
  const a = REEF_ACTORS;
  return merge([
    paint(new ShapeGeometry(roundedSquare(SAND_SIZE, 0.16), 4), a.landing),
    paint(new ShapeGeometry(roundedSquare(SAND_SIZE * 0.62, 0.14), 4).translate(0, 0, 0.002), a.landingCore),
  ]);
}

/** The preview halo is a little wider than a sand face, so it rims the space without reaching the frame's rails. */
export const HALO_SIZE = 0.92;

/** The gold halo behind a coral in a line that would clear. */
export function previewHaloGeometry(): BufferGeometry {
  return paint(new ShapeGeometry(roundedSquare(HALO_SIZE, 0.18), 4), REEF_ACTORS.preview);
}

/** A six-petal open polyp. */
function flower(r: number): Shape {
  const s = new Shape();
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30) * Math.PI * 2, k = r * (0.62 + 0.38 * Math.abs(Math.cos(a * 3)));
    const x = Math.cos(a) * k, y = Math.sin(a) * k;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return s;
}

/** The opening polyps of the clear preview: a gold-cream flower over each of a mound's five polyps. */
export function openPolypsGeometry(): BufferGeometry {
  const a = REEF_ACTORS, parts: BufferGeometry[] = [];
  for (const [x, y] of POLYP_SPOTS) {
    parts.push(paint(new ShapeGeometry(flower(0.13)).translate(x, y, 0), a.previewCore));
    parts.push(paint(new CircleGeometry(0.045, 8).translate(x, y, 0.002), a.preview));
  }
  return merge(parts);
}

// ---------------------------------------------------------------------------------------------
// RB1.14's celebrations: each a small self-lit model facing the camera, centred on its origin.
// ---------------------------------------------------------------------------------------------

/** One small bubble: a pale sphere-like disc with a blue rim and a bright glint, about 0.2 across. */
export function bubbleGeometry(): BufferGeometry {
  const a = REEF_ACTORS;
  return merge([
    paint(new CircleGeometry(0.1, 14).translate(0, 0, -0.002), a.bubbleRim),
    paint(new CircleGeometry(0.082, 14), a.bubble),
    paint(new CircleGeometry(0.026, 8).translate(-0.03, 0.03, 0.002), a.lightCore),
  ]);
}

/** A little puff of sand: three soft overlapping grains, about 0.24 across. */
export function sandPuffGeometry(): BufferGeometry {
  const a = REEF_ACTORS;
  return merge([
    paint(new CircleGeometry(0.08, 10).translate(-0.05, -0.02, 0), a.puff),
    paint(new CircleGeometry(0.07, 10).translate(0.05, -0.01, 0.001), a.puff, 0.04),
    paint(new CircleGeometry(0.06, 10).translate(0, 0.05, 0.002), a.puff, 0.08),
  ]);
}

/** The soft light a cleared coral lifts as: a warm glow around a pale core, about 0.6 across. */
export function clearLightGeometry(): BufferGeometry {
  const a = REEF_ACTORS;
  return merge([paint(new CircleGeometry(0.3, 18), a.light), paint(new CircleGeometry(0.17, 14).translate(0, 0, 0.002), a.lightCore)]);
}

/** A soft four-point sparkle on a just-cleared space, about 0.5 across. */
export function sparkleGeometry(): BufferGeometry {
  const s = new Shape();
  for (let i = 0; i <= 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 2, r = i % 2 === 0 ? 0.25 : 0.07;
    const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  return paint(new ShapeGeometry(s), REEF_ACTORS.sparkle);
}

/** A sunlight ripple lying flat on the lagoon: a ring of radius 1, its band 0.3 wide. */
export function rippleGeometry(): BufferGeometry {
  return paint(new RingGeometry(0.7, 1, 40).rotateX(-Math.PI / 2), REEF_ACTORS.ripple);
}

// ---------------------------------------------------------------------------------------------
// The Clean Reef school, the wild reef outside the frame, and the lagoon backdrop.
// ---------------------------------------------------------------------------------------------

/** One little Clean Reef fish facing +x, about 0.34 long. */
export function schoolFishGeometry(): Outlined {
  const a = REEF_ACTORS;
  const body = ball(1, [0, 0, 0], a.school, 10, [0.16, 0.085, 0.06]);
  const tail = cone(0.07, 0.11, [-0.19, 0, 0], a.schoolFin, 5, [0, 0, -Math.PI / 2]);
  const detail = [dome(0.12, 0.045, 0.045, [0.01, -0.03, 0.02], a.schoolBelly, 8, 3), dome(0.022, 0.022, 0.022, [0.1, 0.02, 0.045], a.fishPupil, 6, 2)];
  return { geometry: merge([body.clone(), tail.clone(), ...detail]), silhouette: merge([body, tail]) };
}

/** A wild reef bush of branching coral rising from the water (y = 0 is the surface), about 0.7 tall. */
export function wildCoralGeometry(colour: string, seed: number): Outlined {
  const parts: BufferGeometry[] = [ball(1, [0, -0.04, 0], colour, 8, [0.36, 0.2, 0.26])];
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.19 + (hash01(seed + i) - 0.5) * 0.06, lean = (i - 1) * 0.36, h = 0.34 + hash01(seed + 10 + i) * 0.22;
    // A rounded branch: the capsule's own round end is its tip.
    parts.push(capsule(0.07, h, [x + Math.sin(lean) * h * 0.5, h * 0.5, 0], colour, [0, 0, -lean], 5));
  }
  return { geometry: merge(parts.map(g => g.clone())), silhouette: merge(parts) };
}

/** A rounded stone of the wild reef breaking the surface. */
export function wildStoneGeometry(): Outlined {
  const a = REEF_ACTORS;
  const lumps = [ball(1, [0, 0.02, 0], a.wildStone, 12, [0.42, 0.26, 0.3]), ball(1, [0.2, 0.1, -0.02], a.wildStone, 10, [0.2, 0.18, 0.2])];
  return { geometry: merge([...lumps.map(g => g.clone()), ball(1, [-0.12, -0.02, 0.24], a.wildStoneDark, 8, [0.1, 0.06, 0.04])]), silhouette: merge(lumps) };
}

export function skyGeometry(look: ResolvedReefLook): BufferGeometry {
  return withColours(new PlaneGeometry(1, 1, 1, 8), (_x, y) => mixRgb(look.skyHorizon, look.skyTop, y + 0.5));
}

/** The lagoon's surface, from `near` (toward the camera) to `far` (the horizon), `width` across. */
export function lagoonGeometry(look: ResolvedReefLook, near: number, far: number, width: number): BufferGeometry {
  const span = near - far;
  return withColours(new PlaneGeometry(width, span, 1, 12).rotateX(-Math.PI / 2).translate(0, 0, (near + far) / 2),
    (_x, _y, z) => mixRgb(look.sky.lagoonNear, look.sky.lagoonFar, Math.min(1, ((near - z) / span) * 1.6)));
}

type PocketVertex = readonly [x: number, y: number, alpha: number];

/** Keep the part of the polygon on this cell's side of its shared bisector with a neighbour. */
function clipPocket(polygon: readonly PocketVertex[], dx: number, dy: number): PocketVertex[] {
  const bisector = (dx * dx + dy * dy) / 2;
  const distance = ([x, y]: PocketVertex) => x * dx + y * dy - bisector;
  const clipped: PocketVertex[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!;
    const da = distance(a), db = distance(b);
    if (da <= 0) clipped.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return clipped;
}

/** A soft union of discs, in tray cells. Clipping to the nearest cell keeps overlaps from darkening twice. */
export function trayPocketGeometry(shape: CoralShape, ink: number, cellPt: number): BufferGeometry {
  // Allow for both the 3 pt rim and the outer edge of a bridge halfway between two cell centres.
  const margin = Math.max(0.15, 3.35 / cellPt);
  const radius = Math.max(CORAL_PARTS.cell.rx + ink + margin, Math.hypot(0.5, CORAL_PARTS.bridge.ry + ink + margin)) + 0.01;
  const outer = radius + 0.13, segments = 32;
  const alpha = 0.85, positions: number[] = [], colours: number[] = [];
  const ring = (r: number, opacity: number): PocketVertex[] => Array.from({ length: segments }, (_, i) => {
    const angle = 2 * Math.PI * i / segments;
    return [r * Math.cos(angle), r * Math.sin(angle), opacity];
  });
  const core = ring(radius, alpha), feather = ring(outer, 0);
  const centre: PocketVertex = [0, 0, alpha];
  for (const [row, col] of shape.cells) {
    const x = col - (shape.cols - 1) / 2, y = (shape.rows - 1) / 2 - row;
    const neighbours = shape.cells.map(([r, c]) => [c - col, row - r] as const)
      .filter(([dx, dy]) => (dx !== 0 || dy !== 0) && dx * dx + dy * dy < 4 * outer * outer);
    const add = (vertices: readonly PocketVertex[]) => {
      const polygon = neighbours.reduce<readonly PocketVertex[]>((p, [dx, dy]) => clipPocket(p, dx, dy), vertices);
      for (let i = 1; i + 1 < polygon.length; i++) {
        for (const [px, py, a] of [polygon[0]!, polygon[i]!, polygon[i + 1]!]) {
          positions.push(x + px, y + py, 0);
          colours.push(1, 1, 1, a);
        }
      }
    };
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      add([centre, core[i]!, core[j]!]);
      add([core[i]!, feather[i]!, feather[j]!, core[j]!]);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colours, 4));
  return geometry;
}

/** Two low islets on the horizon, at the screen's left and right edges (world x), each `rise` world units tall. */
export function isletGeometry(look: ResolvedReefLook, left: number, right: number, rise: number): BufferGeometry {
  const s = look.sky, parts: BufferGeometry[] = [];
  for (const [x, dir] of [[left, 1], [right, -1]] as const) {
    const w = rise * 4.2;
    // Depths scale with the islet's height (sized in points), so its sand ring stays a set height on screen.
    parts.push(ball(1, [x, -rise * 0.05, rise * 0.3], s.isletSand, 12, [w * 1.12, rise * 0.22, rise * 0.5]));
    parts.push(ball(1, [x, 0, 0], s.islet, 14, [w, rise, rise * 0.45]));
    parts.push(ball(1, [x + dir * w * 0.45, 0, -rise * 0.1], s.isletDark, 12, [w * 0.55, rise * 0.72, rise * 0.35]));
    // One palm leaning out over the water.
    const px = x + dir * w * 0.55, h = rise * 1.25;
    parts.push(cyl(rise * 0.05, rise * 0.07, h, [px, rise * 0.55 + h / 2 - rise * 0.2, rise * 0.2], '#7A5636', 6, [0, 0, -dir * 0.2]));
    parts.push(cone(rise * 0.5, rise * 0.3, [px + dir * h * 0.2, rise * 0.4 + h, rise * 0.2], s.islet, 7, [Math.PI, 0, 0]));
  }
  return merge(parts);
}

const PARTICLE_BUILDERS: readonly ((colour: string, alt: string) => BufferGeometry)[] = [
  colour => box(0.03, 0.42, 0.03, [0, 0, 0], colour),
  colour => ball(0.07, [0, 0, 0], colour, 6),
  (colour, alt) => merge([ball(1, [0, 0, 0], colour, 6, [0.14, 0.07, 0.03]), box(0.1, 0.012, 0.012, [0.12, 0, 0], alt)]),
  (colour, alt) => merge([ball(0.06, [0, 0, 0], colour, 6), ball(0.1, [0, 0, -0.01], alt, 6, [1, 1, 0.2])]),
];

/** The model for a weather particle form (not for the form that draws nothing). */
export function weatherParticleGeometry(form: number, colour: string, alt: string): BufferGeometry {
  return PARTICLE_BUILDERS[form](colour, alt);
}
