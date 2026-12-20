import { BufferGeometry, CircleGeometry, CylinderGeometry, Float32BufferAttribute, LatheGeometry, RingGeometry, Shape, ShapeGeometry, Vector2 } from 'three';
import { ball, box, cone, cyl, merge, paint } from '../../../kit3d/paint';
import { canoeLane } from './canoeLane';
import { dockPosts } from './dock';
import type { HarborWorldId } from './look';
import { hash01, HEADLAND_TOP } from './pieces';
import { COS_PITCH, SIN_PITCH, type HarborCover, type HarborFraming, type Rect } from './view';

/**
 * Each later world's own harbor pieces, original and in the harbor's chunky 3D style (spec: "What
 * makes each world different"). They tell the worlds apart at a glance and stand only on open water
 * or in the sky. A piece is drawn whole or not at all: never over the hold, the dock or the characters,
 * never behind the board's cards, buttons, hint, sums, Finish or slim bar, never in the sailing canoes'
 * lane, and never across another piece. Picnic Harbor (World 1) keeps exactly the harbor it has.
 *
 * - Trade Wind Bay: puffy trade-wind clouds drifting in the sky, and mooring buoys whose pennants
 *   stream out in the breeze.
 * - Moon Tide: a big full moon, dark reef rocks ringed with moonlit foam, and silver glints on the tide.
 * - Outrigger Passage: outrigger canoes moored in the passage, and red and white channel posts.
 * - Monsoon Harbor: heavy monsoon clouds, and rain rings spreading on the water.
 * - Star Compass Bay: a sky of twinkling stars, and latte stone islets, each in a ring of compass stones.
 *
 * Outrigger canoes and latte stones are Chamorro heritage. They only ever rest on the water or stand on
 * their islet, whole, and are never hit, broken or collected.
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
  /** The narrowest a piece may be drawn (pt). Smaller than this it no longer reads, so it is left out. */
  readonly least: number;
  /** The most pieces of this kind a harbor shows. */
  readonly most: number;
  readonly motion: PieceMotion;
};

/**
 * How far the outrigger canoes and the latte stones lean toward the camera, which looks almost level across
 * the water (8 degrees down). Leaned, a canoe is drawn as a child on the dock would see it, with its float well
 * apart from its hull, and a latte stone shows the flat top of its capstone.
 */
export const OUTRIGGER_LEAN = 0.46;
export const LATTE_LEAN = 0.3;

/** A model leaned toward the camera, then lifted so that its lowest part rests on the water. */
function leaned(g: BufferGeometry, lean: number): BufferGeometry {
  g.rotateX(lean);
  g.computeBoundingBox();
  return g.translate(0, 0.02 - g.boundingBox!.min.y, 0);
}

/** A strip of quads between two rows of points, painted in one colour. Its outer side is on the left as it runs along the rows. */
function strip(a: readonly (readonly [number, number, number])[], b: readonly (readonly [number, number, number])[], colour: string): BufferGeometry {
  const pos: number[] = [];
  for (let i = 1; i < a.length; i++) pos.push(...a[i - 1], ...a[i], ...b[i - 1], ...b[i - 1], ...a[i], ...b[i]);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return paint(g, colour);
}

/** The outrigger canoe's own sizes (cells): its hull's length, and how far its float stands from the hull. */
export const OUTRIGGER = { length: 2.7, float: 1.8, apart: 1.02 } as const;

/**
 * A moored outrigger canoe, seen from the side. Its hull is long, narrow and carved, deepest in the middle, with
 * both ends sweeping up out of the water. The slim float rides apart from the hull, level with it, and two
 * lashed booms join them across the open water between.
 */
export function outriggerGeometry(): BufferGeometry {
  const N = 14, side = '#A4602F', low = '#7B4320', rail = '#EBC888', inside = '#3F2414', boom = '#E2C083', lash = '#6E3F1E', foam = '#DDFFEE';
  const at = Array.from({ length: N + 1 }, (_, i) => (i / N) * 2 - 1);
  const x = (u: number) => (u * OUTRIGGER.length) / 2;
  // The hull's line: how wide it is, how high its rail runs, and where its keel is.
  const wide = (u: number) => 0.015 + 0.185 * Math.pow(Math.max(0, 1 - u * u), 0.7);
  const top = (u: number) => 0.3 + 0.36 * Math.pow(Math.abs(u), 2.8);
  const keel = (u: number) => 0.44 * Math.pow(Math.abs(u), 3.4);
  const row = (z: (u: number) => number, y: (u: number) => number) => at.map(u => [x(u), y(u), z(u)] as const);
  const edge = (u: number) => top(u) - 0.06;
  const parts = [
    // Its near side, from the rail down: the pale rail, the carved side and the darker foot.
    strip(row(u => wide(u), u => keel(u) + (edge(u) - keel(u)) * 0.45), row(u => wide(u) + 0.012, edge), side),
    strip(row(u => wide(u) * 0.35, keel), row(u => wide(u), u => keel(u) + (edge(u) - keel(u)) * 0.45), low),
    strip(row(u => wide(u) + 0.025, u => edge(u) - 0.02), row(u => wide(u) + 0.025, top), rail),
    // The open inside, and the far rail behind it.
    strip(row(u => wide(u), u => top(u) - 0.012), row(u => -wide(u), u => top(u) - 0.012), inside),
    strip(row(u => -wide(u), u => top(u) - 0.02), row(u => -wide(u) - 0.01, u => top(u) + 0.035), rail),
  ];
  // The float: a slim log whose ends rise a little, in line with the hull.
  const z = OUTRIGGER.apart, half = OUTRIGGER.float / 2;
  parts.push(
    cyl(0.085, 0.085, OUTRIGGER.float - 0.5, [0, 0.1, z], side, 8, [0, 0, Math.PI / 2]),
    cone(0.085, 0.3, [half - 0.11, 0.125, z], side, 8, [0, 0, -Math.PI / 2 + 0.18]),
    cone(0.085, 0.3, [0.11 - half, 0.125, z], side, 8, [0, 0, Math.PI / 2 - 0.18]),
  );
  // Two booms, lashed across the hull and to the float.
  for (const bx of [-0.46, 0.46]) {
    const from = [0.36, -0.2] as const, to = [0.2, z] as const, run = to[1] - from[1], fall = to[0] - from[0];
    parts.push(
      cyl(0.04, 0.04, Math.hypot(run, fall), [bx, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2], boom, 6, [Math.atan2(run, fall), 0, 0]),
      box(0.12, 0.05, 0.1, [bx, 0.36, 0.2], lash), box(0.12, 0.16, 0.11, [bx, 0.17, z], lash),
    );
  }
  // A line of foam where each one meets the water.
  parts.push(
    paint(new CircleGeometry(1, 18).rotateX(-Math.PI / 2).scale(0.98, 1, 0.13).translate(0, 0.0, 0.06), foam),
    paint(new CircleGeometry(1, 14).rotateX(-Math.PI / 2).scale(0.78, 1, 0.08).translate(0, 0.03, z + 0.05), foam),
  );
  return leaned(merge(parts), OUTRIGGER_LEAN);
}

/** A latte stone's own sizes (cells): its pillar's height and half-widths at the top and the foot, and its capstone. */
export const LATTE = { pillar: 0.92, neck: 0.14, foot: 0.235, cap: 0.36, capDeep: 0.29, apart: 0.47 } as const;

/**
 * A pair of latte stones on a small islet, inside a ring of compass stones. Each is a four-sided limestone pillar
 * (haligi), wider at its foot, under a capstone (tåsa) like half a ball with its flat side up.
 */
export function latteGeometry(): BufferGeometry {
  const pillar = '#DDD8CB', bowl = '#BDB5A6', lid = '#FBF7EC', l = LATTE, ground = 0.06;
  const parts: BufferGeometry[] = [cyl(1.0, 1.08, 0.12, [0, 0, 0], '#D9C08E', 16)];
  const round = [0, 0.4, 0.8, 1.2, Math.PI / 2].map(a => new Vector2(Math.max(0.001, Math.sin(a) * l.cap), l.capDeep * (1 - Math.cos(a))));
  for (const x of [-l.apart, l.apart]) {
    const base = ground + l.pillar;
    parts.push(
      paint(new CylinderGeometry(l.neck * Math.SQRT2, l.foot * Math.SQRT2, l.pillar + 0.04, 4, 1, true).rotateY(Math.PI / 4).scale(1, 1, 0.8).translate(x, ground + l.pillar / 2, -0.12), pillar),
      paint(new LatheGeometry([...round, new Vector2(l.cap, l.capDeep + 0.04)], 14).translate(x, base, -0.12), bowl),
      paint(new CircleGeometry(l.cap, 14).rotateX(-Math.PI / 2).translate(x, base + l.capDeep + 0.04, -0.12), lid),
    );
  }
  // A ring of small stones around the islet, one for each point of the compass.
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    parts.push(box(0.15, 0.09, 0.15, [Math.cos(a) * 0.86, 0.09, Math.sin(a) * 0.86], i % 2 ? '#8E8676' : '#F4D79A'));
  }
  return leaned(merge(parts), LATTE_LEAN);
}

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
      name: 'clouds', material: 'glow', zone: 'sky', least: 34, most: 4, motion: 'drift',
      build: () => cloud('#FFFFFF', '#E3F1FA', 4),
    },
    {
      name: 'buoys', material: 'lit', zone: 'water', least: 16, most: 6, motion: 'bob',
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
      name: 'moon', material: 'glow', zone: 'sky', least: 18, most: 1, motion: 'still',
      build: () => merge([
        paint(new RingGeometry(0.95, 1.2, 24).translate(0, 0, -0.02), '#8FA3D8'),
        paint(new CircleGeometry(0.95, 24), '#F4F1DE'),
        ...([[-0.32, 0.22, 0.2], [0.3, -0.18, 0.16], [0.08, 0.42, 0.11]] as const).map(([x, y, r]) =>
          paint(new CircleGeometry(r, 8).translate(x, y, 0.01), '#DCD7BE')),
      ]),
    },
    {
      name: 'reef', material: 'lit', zone: 'water', least: 26, most: 5, motion: 'still',
      build: () => merge([
        ball(0.42, [-0.32, 0.1, 0], '#3D4A5E', 6, [1.2, 0.75, 1]),
        ball(0.36, [0.34, 0.06, 0.08], '#4A5A70', 6, [1.1, 0.7, 1]),
        ball(0.26, [0.05, 0.2, -0.2], '#56688A', 6),
        flatRing(0.72, 0.92, '#DCE8FF', 14),
      ]),
    },
    {
      name: 'glints', material: 'glow', zone: 'water', least: 16, most: 10, motion: 'twinkle',
      build: () => merge([box(1.1, 0.02, 0.12, [0, 0.02, 0], '#E8F0FF'), box(0.5, 0.02, 0.1, [0.2, 0.025, 0.22], '#C6D8FF')]),
    },
  ],
  w4: [
    {
      name: 'outriggers', material: 'lit', zone: 'water', least: 44, most: 4, motion: 'bob',
      build: outriggerGeometry,
    },
    {
      name: 'posts', material: 'lit', zone: 'water', least: 13, most: 6, motion: 'still',
      build: () => merge([
        ...[0, 1, 2, 3].map(i => cyl(0.13, 0.14, 0.4, [0, 0.2 + i * 0.4, 0], i % 2 ? '#FFFFFF' : '#D8432E', 6)),
        cone(0.2, 0.3, [0, 1.75, 0], '#D8432E', 6),
        cyl(0.32, 0.32, 0.06, [0, 0.03, 0], '#E8F8F0', 8),
      ]),
    },
  ],
  w5: [
    {
      name: 'stormClouds', material: 'lit', zone: 'sky', least: 38, most: 4, motion: 'drift',
      build: () => cloud('#8C88A6', '#6C6888', 4),
    },
    {
      name: 'rainRings', material: 'glow', zone: 'water', least: 22, most: 8, motion: 'spread',
      build: () => merge([flatRing(0.62, 0.74, '#DDEBEE', 16), flatRing(0.26, 0.34, '#BFD6DA', 10, 0.025)]),
    },
  ],
  w6: [
    {
      name: 'stars', material: 'glow', zone: 'sky', least: 7, most: 16, motion: 'twinkle',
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
      name: 'latte', material: 'lit', zone: 'water', least: 34, most: 3, motion: 'still',
      build: latteGeometry,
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
const grown = (b: Box, by: number): Box => ({ x0: b.x0 - by, x1: b.x1 + by, y0: b.y0 - by, y1: b.y1 + by });

/** How far a drifting sky piece sways to each side of its spot at full size, in cells; a smaller one sways less. */
export const SKY_SWAY = 0.6;

/**
 * How far the hold reaches past its cells on screen, in cells, with a little room to spare (pieces.ts
 * `holdGeometry`). Its walls and bamboo poles reach `side` out at each side and its rim `top` above. Its hull and
 * bows reach `bow` out at each side, from `bowTop` above the keel's cells down to the outrigger pole `bottom` below.
 */
export const HOLD_KEEP_OUT = { side: 0.78, top: 1.0, bow: 1.8, bowTop: 0.7, bottom: 1.25 } as const;

/** The room a piece keeps from the screen's edge, from the board's own pieces and from another piece (pt). */
const EDGE_ROOM = 8;
const COVER_ROOM = 3;
const PIECE_ROOM = 5;

/**
 * Screen boxes no piece may touch: the hold with its frame, hull and outrigger, the dock with its posts, the
 * Islander and Poko, everything the board draws over the harbor (`covers`), and the sailing canoes' lane.
 */
export function keepOut(f: HarborFraming, covers: readonly HarborCover[] = [], zone: PieceZone = 'water'): Box[] {
  const c = f.cell, h = f.hold, k = HOLD_KEEP_OUT, keel = h.y + h.height;
  const out: Box[] = [
    { x0: h.x - k.side * c, x1: h.x + h.width + k.side * c, y0: h.y - k.top * c, y1: keel },
    { x0: h.x - k.bow * c, x1: h.x + h.width + k.bow * c, y0: keel - k.bowTop * c, y1: keel + k.bottom * c },
    ...covers.map(r => boxOf(r, COVER_ROOM)),
  ];
  for (const spot of [f.islander, f.poko]) out.push({ x0: spot.x - spot.height * 0.6, x1: spot.x + spot.height * 0.6, y0: spot.footY - spot.height * 1.05, y1: spot.footY + c * 0.5 });
  if (zone === 'sky') return out;
  // The dock: across the top of the hold in portrait, and along the left side in landscape with its posts in the water under it.
  if (f.orientation === 'portrait') {
    out.push({ x0: -Infinity, x1: Infinity, y0: -Infinity, y1: f.top + f.dockBand + c * 0.4 });
    for (const x of dockPosts(f)) out.push({ x0: x - 0.25 * c, x1: x + 0.25 * c, y0: h.y, y1: keel + k.bottom * c });
  } else out.push(boxOf(f.pier), { x0: -Infinity, x1: h.x, y0: f.islander.footY - 0.4 * c, y1: keel + k.bottom * c });
  const lane = canoeLane(f, covers);
  if (lane) out.push({ x0: -Infinity, x1: Infinity, y0: lane.top, y1: lane.bottom });
  return out;
}

/** The horizon's screen height: the sky shows above it, the lagoon below. */
export const horizonOf = (f: HarborFraming) => (f.orientation === 'portrait' ? f.top + f.dockBand * 0.3 : f.top * 0.75);

/** The share of the sky's strip a later world's headland fills, so its clouds, moon or stars show over it. */
export const HEADLAND_SHARE = 0.28;
/**
 * How tall a world's headland stands on this screen, as a share of Picnic Harbor's own. Picnic Harbor's hills fill
 * the whole strip above the horizon. The later worlds show their sky there, so their headland is a low, far shore.
 */
export const headlandRise = (f: HarborFraming, world: HarborWorldId) => (world === 'w1' ? 1 : Math.min(1, (HEADLAND_SHARE * horizonOf(f)) / (HEADLAND_TOP * f.cell)));

/** How far a piece is drawn from its spot, in cells at full size: to each side, up and down, its own motion included. */
export type PieceReach = { readonly side: number; readonly up: number; readonly down: number };
const REACH = new Map<PieceKind, PieceReach>();
/** A kind's reach, measured once from its own model as the harbor's camera draws it. */
export function pieceReach(kind: PieceKind): PieceReach {
  const known = REACH.get(kind);
  if (known) return known;
  const g = kind.build(), p = g.getAttribute('position');
  let side = 0, up = 0, down = 0;
  for (let i = 0; i < p.count; i++) {
    // Sky pieces face the camera; water pieces stand upright on the lagoon.
    const y = kind.zone === 'sky' ? p.getY(i) : p.getY(i) * COS_PITCH - p.getZ(i) * SIN_PITCH;
    side = Math.max(side, Math.abs(p.getX(i))); up = Math.max(up, y); down = Math.max(down, -y);
  }
  g.dispose();
  // A bobbing piece rocks and rises a little, and a rain ring spreads a touch past its own size.
  const rock = kind.motion === 'bob' ? 0.05 : 0, grow = kind.motion === 'spread' ? 1.06 : 1, sway = kind.motion === 'drift' ? SKY_SWAY : 0;
  const reach = { side: side * grow + rock * up + sway, up: up * grow + rock * side + (rock ? 0.04 : 0), down: down * grow + rock * side + (rock ? 0.04 : 0) };
  REACH.set(kind, reach);
  return reach;
}

/** The screen box a piece takes at a spot, its own motion included. */
export function pieceBox(f: HarborFraming, kind: PieceKind, p: Pick<PieceSpot, 'x' | 'y' | 's'>): Box {
  const r = pieceReach(kind), k = p.s * f.cell;
  return { x0: p.x - r.side * k, x1: p.x + r.side * k, y0: p.y - r.up * k, y1: p.y + r.down * k };
}

/** The sizes a piece may take, largest first: where the open water is narrow, pieces come smaller rather than not at all. */
const SIZES = [1, 0.85, 0.7, 0.58, 0.48, 0.4, 0.32, 0.25, 0.2] as const;
/** A piece is as far as it can be from the others out of this many open spots, so the pieces spread over all the open water. */
const TRIES = 14;

/**
 * Where a world's pieces go on this screen, for each of its kinds in order: spread over the open water around the
 * hold (or across the sky), each wholly clear of everything `keepOut` lists, of the screen's edges and of every
 * other piece, at most `most` of each kind. Pure: the same screen always gives the same spots. A kind with no
 * room at all gets none.
 */
export function worldSpots(f: HarborFraming, world: HarborWorldId, covers: readonly HarborCover[] = []): PieceSpot[][] {
  const spots = spotsUnder(f, world, covers);
  // The smallest phones have room only beside the hint and the slim bar at their usual size, not at the largest their text may grow to.
  return spots.some(s => s.length) ? spots : spotsUnder(f, world, covers.map(r => (r.brief ? { ...r.brief, brief: r.brief } : r)));
}

function spotsUnder(f: HarborFraming, world: HarborWorldId, covers: readonly HarborCover[]): PieceSpot[][] {
  const horizon = horizonOf(f), seed = Number(world.slice(1)) * 10, placed: Box[] = [];
  const blocked = { sky: keepOut(f, covers, 'sky'), water: keepOut(f, covers, 'water') };
  const skyEnd = horizon - headlandRise(f, world) * HEADLAND_TOP * f.cell;
  return worldPieceKinds(world).map((kind, n) => {
    const out: PieceSpot[] = [], r = pieceReach(kind), own = (seed + n) * 1000;
    const top = kind.zone === 'sky' ? 2 : horizon + 0.6 * f.cell, bottom = kind.zone === 'sky' ? skyEnd : f.height - EDGE_ROOM;
    const wide = (r.side - (kind.motion === 'drift' ? SKY_SWAY : 0)) * 2 * f.cell;
    for (const s of SIZES) {
      if (wide * s < kind.least) break;
      const k = s * f.cell, dx = r.side * k, up = r.up * k, down = r.down * k;
      const x0 = EDGE_ROOM + dx, x1 = f.width - EDGE_ROOM - dx, y0 = top + up, y1 = bottom - down;
      if (x1 < x0 || y1 < y0) continue;
      // Every open spot on a fine grid, the first and last rows and columns included.
      const nx = Math.max(1, Math.ceil((x1 - x0) / 5)), ny = Math.max(1, Math.ceil((y1 - y0) / 4)), open: { x: number; y: number }[] = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const x = x0 + ((x1 - x0) * i) / nx, y = y0 + ((y1 - y0) * j) / ny, box = pieceBox(f, kind, { x, y, s });
        if (!blocked[kind.zone].some(b => overlaps(box, b))) open.push({ x, y });
      }
      for (let tries = 0; out.length < kind.most && tries < kind.most * 3; tries++) {
        let best: { x: number; y: number } | null = null, far = -1;
        for (let t = 0; t < TRIES && open.length; t++) {
          const p = open[Math.floor(hash01(own + out.length * 131 + tries * 17 + t * 7 + s * 100) * open.length) % open.length];
          const box = grown(pieceBox(f, kind, { ...p, s }), PIECE_ROOM);
          if (placed.some(b => overlaps(box, b))) continue;
          const d = Math.min(1e6, ...placed.map(b => Math.hypot(p.x - (b.x0 + b.x1) / 2, p.y - (b.y0 + b.y1) / 2)));
          if (d > far) { far = d; best = p; }
        }
        if (!best) continue;
        out.push({ ...best, s, phase: hash01(own + out.length * 13 + 5) * Math.PI * 2 });
        placed.push(pieceBox(f, kind, { ...best, s }));
      }
      // Pieces of one kind keep to one size where that size has room for a couple of them.
      if (out.length >= Math.min(2, kind.most)) break;
    }
    return out;
  });
}
