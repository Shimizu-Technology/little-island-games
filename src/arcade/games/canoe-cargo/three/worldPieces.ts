import { BufferGeometry, CircleGeometry, RingGeometry, Shape, ShapeGeometry } from 'three';
import { ball, box, cone, cyl, merge, paint } from '../../../kit3d/paint';
import type { HarborWorldId } from './look';
import { hash01 } from './pieces';
import type { HarborFraming, Rect } from './view';

/**
 * Each later world's own harbor pieces, original and in the harbor's chunky 3D style (spec: "What
 * makes each world different"). They tell the worlds apart at a glance and stand only on open water
 * or in the sky, never over the hold, the dock or the characters. Picnic Harbor (World 1) keeps
 * exactly the harbor it has.
 *
 * - Trade Wind Bay: puffy trade-wind clouds drifting in the sky, and mooring buoys whose pennants
 *   stream out in the breeze.
 * - Moon Tide: a big full moon, dark reef rocks ringed with moonlit foam, and silver glints on the tide.
 * - Outrigger Passage: outrigger canoes moored in the passage, and red and white channel posts.
 * - Monsoon Harbor: heavy monsoon clouds, and rain rings spreading on the water.
 * - Star Compass Bay: a sky of twinkling stars, and latte stone islets, each in a ring of compass stones.
 *
 * One cell is one world unit. Every piece stands at its origin with up +y (sky pieces face the
 * camera), and every builder returns fresh geometry that the caller owns and frees.
 */

/** How a piece moves: bobs on the water, drifts across the sky, twinkles, spreads as a ring, or holds still. */
export type PieceMotion = 'bob' | 'drift' | 'twinkle' | 'spread' | 'still';

/** Where a piece goes: on the open water around the hold, or in the sky above the horizon. */
export type PieceZone = 'water' | 'sky';

export type PieceKind = {
  readonly name: string;
  /** Lit like the harbor, or self-lit (the moon, the stars, glints and rain rings). */
  readonly material: 'lit' | 'glow';
  readonly zone: PieceZone;
  readonly build: () => BufferGeometry;
  /** How much room a piece takes on screen, in cells: its width and height. */
  readonly size: readonly [number, number];
  /** The most pieces of this kind a harbor shows. */
  readonly most: number;
  readonly motion: PieceMotion;
};

type V3 = [number, number, number];

/** A puffy cloud of flattened balls. */
function cloud(body: string, shade: string, puffs: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < puffs; i++) {
    const x = (i - (puffs - 1) / 2) * 0.55, r = 0.42 + ((i * 37) % 5) * 0.06, up = i % 2 ? 0.18 : 0.05;
    parts.push(ball(r, [x, up, 0], i % 2 ? body : shade, 6, [1.25, 0.8, 0.45]));
  }
  return merge(parts);
}

/** A flat ring lying on the water, as a rain ring or a reef's foam. */
const flatRing = (inner: number, outer: number, colour: string, segments: number, y = 0.02) =>
  paint(new RingGeometry(inner, outer, segments).rotateX(-Math.PI / 2).translate(0, y, 0), colour);

const KINDS: Record<Exclude<HarborWorldId, 'w1'>, readonly PieceKind[]> = {
  w2: [
    {
      name: 'clouds', material: 'glow', zone: 'sky', size: [2.6, 1.1], most: 4, motion: 'drift',
      build: () => cloud('#FFFFFF', '#E3F1FA', 4),
    },
    {
      name: 'buoys', material: 'lit', zone: 'water', size: [1.3, 1.7], most: 6, motion: 'bob',
      build: () => {
        const flag = new Shape();
        flag.moveTo(0, 0); flag.lineTo(0.85, -0.16); flag.lineTo(0, -0.34);
        return merge([
          cyl(0.3, 0.34, 0.34, [0, 0.08, 0], '#F2A33A', 8),
          cyl(0.31, 0.35, 0.08, [0, 0.16, 0], '#FFFFFF', 8),
          cyl(0.035, 0.035, 1.2, [0, 0.8, 0], '#6E4A2A', 5),
          paint(new ShapeGeometry(flag).translate(0.03, 1.36, 0.01), '#E4473C'),
          paint(new ShapeGeometry(flag).scale(0.7, 0.6, 1).translate(0.03, 1.1, 0.012), '#FFD54A'),
        ]);
      },
    },
  ],
  w3: [
    {
      name: 'moon', material: 'glow', zone: 'sky', size: [2.4, 2.4], most: 1, motion: 'still',
      build: () => merge([
        paint(new RingGeometry(0.95, 1.2, 24).translate(0, 0, -0.02), '#8FA3D8'),
        paint(new CircleGeometry(0.95, 24), '#F4F1DE'),
        ...([[-0.32, 0.22, 0.2], [0.3, -0.18, 0.16], [0.08, 0.42, 0.11]] as const).map(([x, y, r]) =>
          paint(new CircleGeometry(r, 8).translate(x, y, 0.01), '#DCD7BE')),
      ]),
    },
    {
      name: 'reef', material: 'lit', zone: 'water', size: [1.8, 0.9], most: 5, motion: 'still',
      build: () => merge([
        ball(0.42, [-0.32, 0.1, 0], '#3D4A5E', 6, [1.2, 0.75, 1]),
        ball(0.36, [0.34, 0.06, 0.08], '#4A5A70', 6, [1.1, 0.7, 1]),
        ball(0.26, [0.05, 0.2, -0.2], '#56688A', 6),
        flatRing(0.72, 0.92, '#DCE8FF', 14),
      ]),
    },
    {
      name: 'glints', material: 'glow', zone: 'water', size: [1.2, 0.3], most: 10, motion: 'twinkle',
      build: () => merge([box(1.1, 0.02, 0.12, [0, 0.02, 0], '#E8F0FF'), box(0.5, 0.02, 0.1, [0.2, 0.025, 0.22], '#C6D8FF')]),
    },
  ],
  w4: [
    {
      name: 'outriggers', material: 'lit', zone: 'water', size: [2.8, 0.9], most: 4, motion: 'bob',
      build: () => merge([
        cyl(0.2, 0.15, 2.0, [0, 0.14, 0], '#B2743E', 8, [0, 0, Math.PI / 2]),
        cone(0.17, 0.4, [1.18, 0.22, 0], '#B2743E', 6, [0, 0, -Math.PI / 2 - 0.35]),
        cone(0.17, 0.4, [-1.18, 0.22, 0], '#B2743E', 6, [0, 0, Math.PI / 2 + 0.35]),
        box(1.9, 0.05, 0.32, [0, 0.3, 0], '#6E3F1E'),
        cyl(0.08, 0.08, 1.5, [0, 0.06, 0.85], '#8A552E', 6, [0, 0, Math.PI / 2]),
        box(0.06, 0.06, 0.9, [-0.5, 0.28, 0.42], '#6E3F1E'),
        box(0.06, 0.06, 0.9, [0.5, 0.28, 0.42], '#6E3F1E'),
        box(0.36, 0.12, 0.26, [0.15, 0.38, 0], '#E7D7A8'),
      ]),
    },
    {
      name: 'posts', material: 'lit', zone: 'water', size: [0.8, 1.9], most: 6, motion: 'still',
      build: () => merge([
        ...[0, 1, 2, 3].map(i => cyl(0.13, 0.14, 0.4, [0, 0.2 + i * 0.4, 0], i % 2 ? '#FFFFFF' : '#D8432E', 6)),
        cone(0.2, 0.3, [0, 1.75, 0], '#D8432E', 6),
        cyl(0.32, 0.32, 0.06, [0, 0.03, 0], '#E8F8F0', 8),
      ]),
    },
  ],
  w5: [
    {
      name: 'stormClouds', material: 'lit', zone: 'sky', size: [3, 1.2], most: 4, motion: 'drift',
      build: () => cloud('#8C88A6', '#6C6888', 4),
    },
    {
      name: 'rainRings', material: 'glow', zone: 'water', size: [1.8, 0.4], most: 8, motion: 'spread',
      build: () => merge([flatRing(0.62, 0.74, '#DDEBEE', 16), flatRing(0.26, 0.34, '#BFD6DA', 10, 0.025)]),
    },
  ],
  w6: [
    {
      name: 'stars', material: 'glow', zone: 'sky', size: [0.5, 0.5], most: 16, motion: 'twinkle',
      build: () => {
        const s = new Shape();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.08 : 0.24;
          if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        return paint(new ShapeGeometry(s), '#FFF2C2');
      },
    },
    {
      name: 'latte', material: 'lit', zone: 'water', size: [2.2, 1.3], most: 3, motion: 'still',
      build: () => {
        const parts: BufferGeometry[] = [cyl(0.95, 1.05, 0.12, [0, 0.0, 0], '#D9C08E', 10)];
        // Two latte stones: a tapered pillar with its broad cup-shaped cap on top.
        for (const x of [-0.38, 0.38]) {
          parts.push(cyl(0.12, 0.17, 0.7, [x, 0.41, -0.1], '#B7AE9C', 6));
          parts.push(ball(0.24, [x, 0.84, -0.1], '#C9C0AC', 6, [1, 0.55, 0.9]));
        }
        // A ring of small stones around the islet, one for each point of the compass.
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          parts.push(box(0.14, 0.1, 0.14, [Math.cos(a) * 0.82, 0.09, Math.sin(a) * 0.82] as V3, i % 2 ? '#8E8676' : '#F4D79A'));
        }
        return merge(parts);
      },
    },
  ],
};

/** The pieces a world shows (none for Picnic Harbor). */
export const worldPieceKinds = (world: HarborWorldId): readonly PieceKind[] => (world === 'w1' ? [] : KINDS[world]);

/** One placed piece: its screen spot (feet for water pieces, centre for sky pieces), its size and its own phase. */
export type PieceSpot = { readonly x: number; readonly y: number; readonly s: number; readonly phase: number };

type Box = { x0: number; x1: number; y0: number; y1: number };
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const boxOf = (r: Rect, pad = 0): Box => ({ x0: r.x - pad, x1: r.x + r.width + pad, y0: r.y - pad, y1: r.y + r.height + pad });

/** How far a drifting sky piece sways to each side of its spot, in cells. */
export const SKY_SWAY = 0.6;

/**
 * How far the hold's carved frame, rim, hull ends and outrigger reach past its cells on screen, in
 * cells, with a little room to spare: the hull's end cones reach about 1.6 cells out at each side, the
 * rim and its bamboo rail 0.6 cells above, and the outrigger about 1.1 cells below (pieces.ts).
 */
export const HOLD_KEEP_OUT = { side: 1.8, top: 1.0, bottom: 1.5 } as const;

/**
 * Screen boxes no piece may touch: the hold with its frame, hull and outrigger, the dock and its
 * pier, and the Islander and Poko.
 */
export function keepOut(f: HarborFraming, zone: PieceZone = 'water'): Box[] {
  const c = f.cell, h = f.hold, k = HOLD_KEEP_OUT;
  const out: Box[] = [{ x0: h.x - k.side * c, x1: h.x + h.width + k.side * c, y0: h.y - k.top * c, y1: h.y + h.height + k.bottom * c }];
  // Sky pieces stand far behind the dock and the characters, so only the hold's outline keeps them apart.
  if (zone === 'sky') return out;
  out.push(boxOf(f.pier, c * 0.6));
  for (const spot of [f.islander, f.poko]) out.push({ x0: spot.x - spot.height * 0.7, x1: spot.x + spot.height * 0.7, y0: spot.footY - spot.height * 1.1, y1: spot.footY + c * 1.5 });
  // In portrait the dock band runs the full width above the hold, over the water (the sky shows above it).
  if (f.orientation === 'portrait' && zone === 'water') out.push({ x0: -Infinity, x1: Infinity, y0: -Infinity, y1: f.top + f.dockBand + c * 0.4 });
  return out;
}

/** The horizon's screen height: the sky shows above it, the lagoon below. */
export const horizonOf = (f: HarborFraming) => (f.orientation === 'portrait' ? f.top + f.dockBand * 0.3 : f.top * 0.75);

/** Candidate water spots for a piece `pw` by `ph` points, its feet on a staggered grid. */
function waterSpots(f: HarborFraming, pw: number, ph: number, s: number, top: number, blocked: readonly Box[], seed: number): PieceSpot[] {
  const out: PieceSpot[] = [], c = f.cell, stepX = pw * 1.5, stepY = ph * 1.6;
  for (let y = top + ph, row = 0; y <= f.height - 2; y += stepY, row++) {
    for (let x = pw / 2 + 2 + (row % 2) * stepX * 0.5, col = 0; x <= f.width - pw / 2 - 2; x += stepX, col++) {
      const jx = (hash01(seed * 7 + row * 41 + col) - 0.5) * stepX * 0.3;
      const spot = { x: Math.max(pw / 2 + 2, Math.min(f.width - pw / 2 - 2, x + jx)), y, s, phase: hash01(seed * 3 + row * 29 + col) * Math.PI * 2 };
      const room: Box = { x0: spot.x - pw / 2, x1: spot.x + pw / 2, y0: spot.y - ph, y1: spot.y + c * 0.2 };
      if (!blocked.some(b => overlaps(room, b))) out.push(spot);
    }
  }
  return out;
}

/**
 * Where a kind's pieces go on this screen: spread over the open water around the hold (or across the
 * sky), each fully clear of everything `keepOut` lists and of the screen's edges, at most `most` of
 * them. Pure: the same framing always gives the same spots.
 */
export function pieceSpots(f: HarborFraming, kind: PieceKind, seed: number): PieceSpot[] {
  const c = f.cell, [w, h] = kind.size, horizon = horizonOf(f), blocked = keepOut(f, kind.zone);
  const out: PieceSpot[] = [];
  if (kind.zone === 'sky') {
    // A row across the sky strip, its pieces sized to fit the strip's height, wherever the hold and the characters leave it open.
    const room = horizon - 4;
    const s = Math.min(1, (room * 0.8) / (h * c));
    if (s < 0.3) return out;
    const pw = w * c * s, ph = h * c * s, sway = SKY_SWAY * c;
    const n = Math.max(1, Math.floor(f.width / (pw * 1.4)));
    for (let i = 0; i < n && out.length < kind.most; i++) {
      const u = (i + 0.5 + (hash01(seed * 31 + i) - 0.5) * 0.5) / n;
      const x = Math.max(pw / 2 + sway + 2, Math.min(f.width - pw / 2 - sway - 2, u * f.width));
      const y = 2 + room / 2 + (hash01(seed * 17 + i) - 0.5) * Math.max(0, room - ph) * 0.8;
      const box: Box = { x0: x - pw / 2 - sway, x1: x + pw / 2 + sway, y0: y - ph / 2, y1: y + ph / 2 };
      if (!blocked.some(b => overlaps(box, b))) out.push({ x, y, s, phase: hash01(seed * 13 + i) * Math.PI * 2 });
    }
    return out;
  }
  // Water: a grid of candidate spots below the horizon, kept where the whole piece fits in the open.
  // Where the open water is narrow (the iPad upright), the pieces come smaller rather than not at all.
  let candidates: PieceSpot[] = [];
  for (const s of [1, 0.75, 0.55]) {
    candidates = waterSpots(f, w * c * s, h * c * s, s, horizon + c, blocked, seed);
    if (candidates.length) break;
  }
  // Spread the pieces over every open stretch: take every k-th candidate, starting from a hashed one.
  if (candidates.length <= kind.most) return candidates;
  const k = candidates.length / kind.most, start = hash01(seed) * k;
  for (let i = 0; i < kind.most; i++) out.push(candidates[Math.floor(start + i * k) % candidates.length]);
  return out;
}
