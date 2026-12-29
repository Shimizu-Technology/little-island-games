/**
 * order p1.17 (issue #628): the 3D fruit, tray and ribbons look finished.
 *
 * - **Unbroken outlines.** Every fruit's and the tray's ink outline, as the beach builds it, is one closed shell round
 *   its piece: every copy of a corner moves to the same place (no face comes loose), every edge of the outline is shared
 *   by its faces (no gap), and the outline has exactly as many connected parts as the piece it outlines (no detached
 *   sliver). Each point moves out at least the ink's thickness.
 * - **Even outlines** (order p1.17 review): where two parts of the tray, the stand or the picnic sit flush, the hidden
 *   caps between them never flare the outline: every face's outline is at most 1.2 times the ink's thickness.
 * - **No ink over a fruit's own face:** seen from the front, no part of a fruit has its outline in front of its own
 *   lit face anywhere (no undercut, as the knobbly breadfruit had).
 * - **The starfruit is a star.** Its rim alternates tips and deep points by index, five tips 72° apart, the first up.
 * - **The card's star is the fruit's** (order p1.23): five sharp points and straight sides, no scallops, the same deep
 *   points, and the fruit's own silhouette.
 * - **Each fruit is one shape, and its card's.** Drawn on a grid in grey (shape only), every fruit is one connected
 *   silhouette (the banana's stem joins its bunch), and its silhouette is closer to its own order card picture than to
 *   any other kind's, after both are scaled to the same box.
 * - **The lime stands upright** (lead's call): full height, about 1.5 times as tall as wide, as its card picture is.
 * - **The ribbon is tied round the tower,** never reaching past its sides, and round the narrower upright lime just
 *   outside its width.
 * - **The shadow is soft and underneath:** a feathered oval behind the fruit and the Islander, in every look, testing depth.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import { Box3, Matrix4, Vector3, type BufferGeometry, type Material, type Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { FRUIT_SIZE } from '../src/arcade/games/tall-order/order/tuning';
import { FRUIT_DEPTH, INK, LIME_WIDE, RIBBON_CLEAR, ribbonGeometry, SHADOW_Z, STAR_INNER, starPrism } from '../src/arcade/games/tall-order/three/pieces';
import { inkShell, triangles, weldGroups } from '../src/arcade/games/tall-order/three/ink';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { CARD_PICTURES, CARD_STAR_INNER, CARD_UNITS, isTriangle, partCovers, pictureParts, starRim, type PictureBox } from '../src/arcade/games/tall-order/play/cardLook';
import { everyLook, framingOf, ORDER_VIEWS, roundAt, towerOf } from './helpers/order-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** An outline's faults against the piece it outlines: split corners, open edges, and its parts against the piece's. */
function shellFaults(lit: BufferGeometry, ink: BufferGeometry) {
  const lp = lit.getAttribute('position'), ip = ink.getAttribute('position');
  expect(ip.count).toBe(lp.count);
  // 1. Every copy of one place in the piece moves to one place in the outline.
  const src = weldGroups(lit), where = new Map<number, [number, number, number]>();
  let split = 0, least = Infinity;
  for (let i = 0; i < lp.count; i++) {
    const at: [number, number, number] = [ip.getX(i), ip.getY(i), ip.getZ(i)], first = where.get(src.group[i]);
    if (!first) where.set(src.group[i], at); else if (Math.hypot(at[0] - first[0], at[1] - first[1], at[2] - first[2]) > 1e-7) split++;
    least = Math.min(least, Math.hypot(at[0] - lp.getX(i), at[1] - lp.getY(i), at[2] - lp.getZ(i)));
  }
  // 2. Every edge of the outline is shared: an even count of faces on each (a closed shell).
  const shell = weldGroups(ink), tri = triangles(ink), edges = new Map<string, number>();
  for (let t = 0; t < tri.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = shell.group[tri[t + k]], b = shell.group[tri[t + ((k + 1) % 3)]];
    if (a === b) continue;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  const open = [...edges.values()].filter(n => n % 2 !== 0).length;
  // 3. Connected parts, the piece's and the outline's.
  return { split, open, least, parts: parts(lit), inkParts: parts(ink) };
}

/** How many connected parts a geometry has, its points joined where they share a place and along every edge. */
function parts(g: BufferGeometry): number {
  const { group, groups } = weldGroups(g), tri = triangles(g), up = Int32Array.from({ length: groups }, (_, i) => i);
  const find = (x: number): number => { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; };
  for (let t = 0; t < tri.length; t += 3) for (let k = 1; k < 3; k++) up[find(group[tri[t]])] = find(group[tri[t + k]]);
  const roots = new Set<number>();
  for (let i = 0; i < groups; i++) roots.add(find(i));
  return roots.size;
}

/** Each connected part of a geometry: its triangles' point indices, parts joined as in `parts`. */
function partTriangles(g: BufferGeometry): Uint32Array[] {
  const { group, groups } = weldGroups(g), tri = triangles(g), up = Int32Array.from({ length: groups }, (_, i) => i);
  const find = (x: number): number => { while (up[x] !== x) { up[x] = up[up[x]]; x = up[x]; } return x; };
  for (let t = 0; t < tri.length; t += 3) for (let k = 1; k < 3; k++) up[find(group[tri[t]])] = find(group[tri[t + k]]);
  const by = new Map<number, number[]>();
  for (let t = 0; t < tri.length; t += 3) {
    const r = find(group[tri[t]]);
    if (!by.has(r)) by.set(r, []);
    by.get(r)!.push(tri[t], tri[t + 1], tri[t + 2]);
  }
  return [...by.values()].map(v => Uint32Array.from(v));
}
/**
 * Seen from the front (the camera looks along -z), how many of N × N pixels over `box` show the outline in front of the
 * piece's own lit face: the nearest lit front face against the nearest outline back face (the outline draws its back
 * faces only), for the triangles `only` of both, which share their point indices.
 */
const PIXELS = 160;
function inkOverLit(lit: BufferGeometry, ink: BufferGeometry, only: Uint32Array, box: Box3): number {
  const nearest = (g: BufferGeometry, facing: 1 | -1) => {
    const out = new Float32Array(PIXELS * PIXELS).fill(-Infinity), p = g.getAttribute('position');
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e = new Vector3();
    const w = box.max.x - box.min.x, h = box.max.y - box.min.y;
    for (let t = 0; t < only.length; t += 3) {
      a.fromBufferAttribute(p, only[t]); b.fromBufferAttribute(p, only[t + 1]); c.fromBufferAttribute(p, only[t + 2]);
      n.subVectors(b, a).cross(e.subVectors(c, a));
      if (n.z * facing <= 0) continue;
      const xs = [a, b, c].map(v => ((v.x - box.min.x) / w) * PIXELS), ys = [a, b, c].map(v => ((v.y - box.min.y) / h) * PIXELS);
      const den = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2]);
      if (Math.abs(den) < 1e-12) continue;
      for (let j = Math.max(0, Math.floor(Math.min(...ys))); j < Math.min(PIXELS, Math.ceil(Math.max(...ys))); j++) {
        for (let i = Math.max(0, Math.floor(Math.min(...xs))); i < Math.min(PIXELS, Math.ceil(Math.max(...xs))); i++) {
          const x = i + 0.5, y = j + 0.5;
          const l0 = ((ys[1] - ys[2]) * (x - xs[2]) + (xs[2] - xs[1]) * (y - ys[2])) / den, l1 = ((ys[2] - ys[0]) * (x - xs[2]) + (xs[0] - xs[2]) * (y - ys[2])) / den;
          if (l0 < 0 || l1 < 0 || l0 + l1 > 1) continue;
          out[j * PIXELS + i] = Math.max(out[j * PIXELS + i], l0 * a.z + l1 * b.z + (1 - l0 - l1) * c.z);
        }
      }
    }
    return out;
  };
  const L = nearest(lit, 1), I = nearest(ink, -1);
  let over = 0;
  for (let q = 0; q < L.length; q++) if (L[q] > -Infinity && I[q] > L[q] + 1e-6) over++;
  return over;
}
/** The thickest a piece's outline is over any of its faces, as a share of INK: each outline point's move along the face's normal. */
function thickest(lit: BufferGeometry, ink: BufferGeometry): number {
  const p = lit.getAttribute('position'), q = ink.getAttribute('position'), tri = triangles(lit);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e = new Vector3();
  let most = 0;
  for (let t = 0; t < tri.length; t += 3) {
    a.fromBufferAttribute(p, tri[t]); b.fromBufferAttribute(p, tri[t + 1]); c.fromBufferAttribute(p, tri[t + 2]);
    n.subVectors(b, a).cross(e.subVectors(c, a));
    if (n.lengthSq() < 1e-24) continue;
    n.normalize();
    for (let k = 0; k < 3; k++) most = Math.max(most, e.fromBufferAttribute(q, tri[t + k]).sub(a.fromBufferAttribute(p, tri[t + k])).dot(n) / INK);
  }
  return most;
}

describe('the ink outlines are unbroken', () => {
  const world = new StandWorld(defaultLook);
  const pieces: [string, Mesh, Mesh][] = FRUIT_KINDS.map(kind => [kind, world.fruit[kind].lit as unknown as Mesh, world.fruit[kind].ink as unknown as Mesh]);
  const tray = world.tray.children as Mesh[];
  for (let i = 0; i + 1 < tray.length; i += 2) pieces.push([`tray ${i / 2 + 1}`, tray[i], tray[i + 1]]);
  pieces.push(['ribbon', world.ribbons.lit as unknown as Mesh, world.ribbons.ink as unknown as Mesh]);
  afterAll(() => world.dispose());

  it.each(pieces)('%s: one closed outline round the piece, with no loose sliver', (_, lit, ink) => {
    const f = shellFaults(lit.geometry, ink.geometry);
    expect(f.split, 'corners whose copies come apart').toBe(0);
    expect(f.open, 'edges of the outline open to the sky').toBe(0);
    expect(f.inkParts, 'outline parts against the piece\'s parts').toBe(f.parts);
    expect(f.least).toBeGreaterThanOrEqual(INK * (1 - 1e-4));
    // Planted fault: kit3d's inflate() back in StandWorld (each copy along its own face's normal) fails every piece here.
  });

  it('the split outline the beach drew before is caught: each face pushed along its own normal comes apart', () => {
    const lit = world.fruit.mango.lit.geometry, p = lit.getAttribute('position'), n = lit.getAttribute('normal');
    const old = lit.clone();
    const q = old.getAttribute('position');
    for (let i = 0; i < p.count; i++) q.setXYZ(i, p.getX(i) + n.getX(i) * INK, p.getY(i) + n.getY(i) * INK, p.getZ(i) + n.getZ(i) * INK);
    const f = shellFaults(lit, old);
    expect(f.split).toBeGreaterThan(0);
    expect(f.inkParts).toBeGreaterThan(f.parts);
    // The new shell of the same piece is whole.
    expect(shellFaults(lit, inkShell(lit, INK)).split).toBe(0);
  });
});

describe('the outlines are even, and never over a fruit\'s own face', () => {
  const world = new StandWorld(defaultLook);
  afterAll(() => world.dispose());
  const flush: [string, Mesh, Mesh][] = [];
  const tray = world.tray.children as Mesh[];
  for (let i = 0; i + 1 < tray.length; i += 2) flush.push([`tray ${i / 2 + 1}`, tray[i], tray[i + 1]]);
  flush.push(['stand', world.stand.children[0] as Mesh, world.stand.children[1] as Mesh], ['picnic', world.picnic.children[0] as Mesh, world.picnic.children[1] as Mesh]);

  it.each(flush)('%s: its parts sit flush, and its outline is never more than 1.2 times the ink thick over any face', (_, lit, ink) => {
    expect(thickest(lit.geometry, ink.geometry)).toBeLessThanOrEqual(1.2);
    // Planted fault: the hidden caps between flush parts counted in the push (the outline before) flare it to 1.77 (the
    // tray's rim on its body, the stand's awning stripes) and 2.5 (the cloth's squares): every piece fails.
  });

  it.each(FRUIT_KINDS)('%s: seen from the front, no part of it has its outline in front of its own face', kind => {
    const lit = world.fruit[kind].lit.geometry, ink = world.fruit[kind].ink.geometry, box = new Box3().setFromBufferAttribute(ink.getAttribute('position') as never);
    for (const only of partTriangles(lit)) expect(inkOverLit(lit, ink, only, box), `${kind}: outline pixels over its own face`).toBe(0);
    // The banana's parts cross one another: no finger's outline lies over another finger's face either (no dashes).
    if (kind === 'banana') expect(inkOverLit(lit, ink, triangles(lit), box), 'banana: outline pixels over the bunch').toBe(0);
    // Planted faults: the breadfruit's deep knobs (0.16 on 9 segments) undercut its outline, and the banana's fingers
    // set one in front of another (depths -3, 0 and 3) dash ink along its creases: each fails here.
  });
});

describe('the starfruit is a star', () => {
  it('alternates tips and deep points by index: five tips 72° apart, the first straight up, the deep points at STAR_INNER', () => {
    const g = starPrism('#BBD655'), p = g.getAttribute('position'), rim = new Map<string, { a: number; r: number }>();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y);
      if (r < 1e-6) continue;
      rim.set(`${x.toFixed(5)},${y.toFixed(5)}`, { a: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360, r });
    }
    const round = [...rim.values()].sort((u, v) => u.a - v.a);
    expect(round).toHaveLength(10);
    const tips = round.filter(q => Math.abs(q.r - 1) < 1e-6), deep = round.filter(q => Math.abs(q.r - STAR_INNER) < 1e-6);
    expect(tips).toHaveLength(5);
    expect(deep).toHaveLength(5);
    round.forEach((q, i) => expect(Math.abs(q.r - round[(i + 1) % 10].r)).toBeCloseTo(1 - STAR_INNER, 6));
    expect(tips.some(t => Math.abs(t.a - 90) < 1e-4)).toBe(true);
    tips.forEach((t, i) => expect((t.a - tips[0].a + 360) % 360).toBeCloseTo(72 * i, 4));
    // Planted fault: the old prism (each point's radius from a rounded angle) gives every rim point radius 1: no deep points.
  });
});

describe('the card\'s starfruit is the falling one\'s star (order p1.23)', () => {
  /** The card star's edge, as far out from its middle as it covers, every half degree round from straight up. */
  function reach(): number[] {
    const parts = pictureParts(CARD_PICTURES.starfruit), [mx, my] = starRim().middle;
    return Array.from({ length: 720 }, (_, k) => {
      const a = (k / 720) * 2 * Math.PI, dx = Math.sin(a), dy = -Math.cos(a);
      let lo = 0, hi = CARD_UNITS;
      // The edge, found by halving between a point it covers and one past the picture.
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (parts.some(q => partCovers(q, 0, mx + dx * m, my + dy * m))) lo = m; else hi = m; }
      return lo;
    });
  }
  it('has five sharp points with straight sides, no scallops, the fruit\'s deep points, and the fruit\'s silhouette', () => {
    const r = reach(), n = r.length, { rim, middle } = starRim();
    // Its points: the farthest reach in each fifth round from straight up, every one at a tip of the rim.
    const peaks = r.filter((v, k) => v > r[(k + n - 1) % n] + 1e-6 && v >= r[(k + 1) % n] - 1e-6);
    const dips = r.filter((v, k) => v < r[(k + n - 1) % n] - 1e-6 && v <= r[(k + 1) % n] + 1e-6);
    expect(peaks, 'points round the star').toHaveLength(5);
    expect(dips, 'deep points round the star').toHaveLength(5);
    // No scallops: the edge runs straight from each tip to the deep points beside it, within 0.15 units (a sixth of a
    // point on a 40 pt picture) all along it.
    let most = 0;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI, p = [middle[0] + Math.sin(a) * r[k], middle[1] - Math.cos(a) * r[k]];
      const near = Math.min(...rim.map((u, i) => {
        const v = rim[(i + 1) % 10], ex = v[0] - u[0], ey = v[1] - u[1], t = Math.max(0, Math.min(1, ((p[0] - u[0]) * ex + (p[1] - u[1]) * ey) / (ex * ex + ey * ey)));
        return Math.hypot(p[0] - u[0] - t * ex, p[1] - u[1] - t * ey);
      }));
      most = Math.max(most, near);
    }
    expect(most, 'farthest the edge strays from the straight sides, in units').toBeLessThanOrEqual(0.15);
    // The same star as the fruit's: its deep points as deep, and its silhouette, both scaled to their own box.
    expect(CARD_STAR_INNER).toBe(STAR_INNER);
    const world = new StandWorld(defaultLook), own = overlap(silhouette3d(world.fruit.starfruit.lit.geometry), silhouetteCard('starfruit'));
    world.dispose();
    console.log(`starfruit card: ${peaks.length} points, edge within ${most.toFixed(3)} units of straight, overlap with the fruit ${own.toFixed(3)}`);
    expect(own, 'the card star over the fruit\'s silhouette').toBeGreaterThanOrEqual(0.95);
    // Planted fault: the old card star (each point four rounded boxes, narrower to the tip, round a middle round)
    // fails: its scalloped edge strays 2.8 units from the straight sides.
  });
});

/** A fruit's front silhouette, shape only, on a GRID × GRID grid filling its own box: true where it covers. */
const GRID = 40;
function silhouette3d(g: BufferGeometry): boolean[] {
  const p = g.getAttribute('position'), tri = triangles(g), box = new Box3().setFromBufferAttribute(p as never);
  const w = box.max.x - box.min.x, h = box.max.y - box.min.y, out: boolean[] = new Array(GRID * GRID).fill(false);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let t = 0; t < tri.length; t += 3) {
    a.fromBufferAttribute(p, tri[t]); b.fromBufferAttribute(p, tri[t + 1]); c.fromBufferAttribute(p, tri[t + 2]);
    const xs = [a, b, c].map(v => ((v.x - box.min.x) / w) * GRID), ys = [a, b, c].map(v => ((box.max.y - v.y) / h) * GRID);
    const area = (xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0]);
    if (Math.abs(area) < 1e-9) continue;
    for (let j = Math.max(0, Math.floor(Math.min(...ys))); j < Math.min(GRID, Math.ceil(Math.max(...ys))); j++) {
      for (let i = Math.max(0, Math.floor(Math.min(...xs))); i < Math.min(GRID, Math.ceil(Math.max(...xs))); i++) {
        const x = i + 0.5, y = j + 0.5;
        const d0 = (xs[1] - xs[0]) * (y - ys[0]) - (x - xs[0]) * (ys[1] - ys[0]);
        const d1 = (xs[2] - xs[1]) * (y - ys[1]) - (x - xs[1]) * (ys[2] - ys[1]);
        const d2 = (xs[0] - xs[2]) * (y - ys[2]) - (x - xs[2]) * (ys[0] - ys[2]);
        if ((d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0)) out[j * GRID + i] = true;
      }
    }
  }
  return out;
}
/** A card picture's silhouette on the same grid, filling its own box. */
function silhouetteCard(kind: FruitKind): boolean[] {
  const parts = pictureParts(CARD_PICTURES[kind]);
  const inside = (u: number, v: number) => parts.some(q => partCovers(q, 0, u, v));
  // Its box, found finely, then the grid over it.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let v = 0; v <= CARD_UNITS; v += 0.1) for (let u = 0; u <= CARD_UNITS; u += 0.1) if (inside(u, v)) { x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  return Array.from({ length: GRID * GRID }, (_, k) => inside(x0 + (((k % GRID) + 0.5) / GRID) * (x1 - x0), y0 + ((Math.floor(k / GRID) + 0.5) / GRID) * (y1 - y0)));
}
const overlap = (a: boolean[], b: boolean[]) => { let both = 0, either = 0; a.forEach((v, i) => { if (v && b[i]) both++; if (v || b[i]) either++; }); return both / either; };
/** How many separate blobs a silhouette has, cells joined to their eight neighbours. */
function blobs(s: boolean[]): number {
  const seen = new Array(s.length).fill(false);
  let n = 0;
  for (let k = 0; k < s.length; k++) {
    if (!s[k] || seen[k]) continue;
    n++;
    const stack = [k];
    seen[k] = true;
    while (stack.length) {
      const c = stack.pop()!, x = c % GRID, y = Math.floor(c / GRID);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, m = ny * GRID + nx;
        if (nx >= 0 && ny >= 0 && nx < GRID && ny < GRID && s[m] && !seen[m]) { seen[m] = true; stack.push(m); }
      }
    }
  }
  return n;
}

describe('each fruit is one shape, and its own card\'s', () => {
  const world = new StandWorld(defaultLook);
  afterAll(() => world.dispose());
  const fruit = Object.fromEntries(FRUIT_KINDS.map(k => [k, silhouette3d(world.fruit[k].lit.geometry)])) as Record<FruitKind, boolean[]>;
  const cards = Object.fromEntries(FRUIT_KINDS.map(k => [k, silhouetteCard(k)])) as Record<FruitKind, boolean[]>;

  it.each(FRUIT_KINDS)('%s: one connected silhouette, closer to its own card picture than to any other kind\'s', kind => {
    expect(blobs(fruit[kind]), 'separate pieces in the silhouette').toBe(1);
    const own = overlap(fruit[kind], cards[kind]), others = FRUIT_KINDS.filter(k => k !== kind).map(k => ({ k, o: overlap(fruit[kind], cards[k]) }));
    console.log(`${kind}: overlap with its card ${own.toFixed(3)}; best other ${Math.max(...others.map(o => o.o)).toFixed(3)}`);
    for (const o of others) expect(own, `${kind} against the ${o.k} card`).toBeGreaterThan(o.o);
    expect(own).toBeGreaterThan(0.6);
    // The mango, the lime and the breadfruit are the rounds most alike: the mango keeps a clear lead (order p1.17).
    if (kind === 'mango') expect(own - Math.max(...others.map(o => o.o))).toBeGreaterThanOrEqual(0.05);
    // Planted faults: the old banana (its stem floating above the bunch) and the old starfruit slab each fail here.
  });
});

describe('the lime stands upright, as its card does', () => {
  it('is drawn the full fruit height and about 1.5 times as tall as it is wide, and so is its card picture', () => {
    const world = new StandWorld(defaultLook), box = new Box3().setFromBufferAttribute(world.fruit.lime.lit.geometry.getAttribute('position') as never);
    world.dispose();
    const tall = box.max.y - box.min.y, wide = box.max.x - box.min.x;
    expect(tall).toBeCloseTo(FRUIT_SIZE, 6);
    expect(tall / wide).toBeGreaterThan(1.4);
    expect(tall / wide).toBeLessThan(1.7);
    const parts = pictureParts(CARD_PICTURES.lime).filter((q): q is PictureBox => !isTriangle(q));
    const x0 = Math.min(...parts.map(q => q.x - q.w / 2)), x1 = Math.max(...parts.map(q => q.x + q.w / 2));
    const y0 = Math.min(...parts.map(q => q.y - q.h / 2)), y1 = Math.max(...parts.map(q => q.y + q.h / 2));
    expect((y1 - y0) / (x1 - x0)).toBeGreaterThan(1.4);
    // Planted fault: the lime drawn FRUIT_SIZE wide (the round lime) fails the second check.
  });
});

describe('the ribbon, the shadow and the window', () => {
  it('ties the ribbon round the tower: in front of and behind the fruit, never past the tower\'s sides', () => {
    const box = new Box3().setFromBufferAttribute(ribbonGeometry().getAttribute('position') as never);
    expect(box.max.x).toBeLessThanOrEqual(FRUIT_SIZE / 2 + RIBBON_CLEAR + 1e-9);
    expect(box.min.x).toBeGreaterThanOrEqual(-FRUIT_SIZE / 2 - RIBBON_CLEAR - 1e-9);
    expect(box.min.z).toBeLessThan(-FRUIT_DEPTH / 2);
    expect(box.max.z).toBeGreaterThan(FRUIT_DEPTH / 2);
  });

  it('ties the ribbon round a lime just outside the lime\'s width, and round the other fruit just outside theirs', () => {
    const world = new StandWorld(defaultLook), m = new Matrix4(), box = new Box3();
    const ribbon = new Box3().setFromBufferAttribute(world.ribbons.lit.geometry.getAttribute('position') as never);
    for (const kind of FRUIT_KINDS) {
      // A tower of one kind with a ribbon every third fruit: every ribbon is tied round that kind.
      world.update({ state: roundAt(0, Array.from({ length: 12 }, () => kind), false, { ribbons: [3, 6, 9, 12] }), framing: framingOf(ORDER_VIEWS[0]), reducedMotion: true, dt: 0 });
      expect(world.ribbons.lit.count).toBeGreaterThan(0);
      const wide = kind === 'lime' ? LIME_WIDE : FRUIT_SIZE;
      for (let i = 0; i < world.ribbons.lit.count; i++) {
        world.ribbons.lit.getMatrixAt(i, m);
        box.copy(ribbon).applyMatrix4(m);
        const centre = m.elements[12];
        expect(box.max.x - centre, kind).toBeLessThanOrEqual(wide / 2 + RIBBON_CLEAR + 1e-9);
        expect(box.max.x - centre, kind).toBeGreaterThanOrEqual(wide / 2 + RIBBON_CLEAR - 1e-6);
      }
    }
    world.dispose();
    // Planted fault: every ribbon drawn at its built width rings out past the lime: the lime fails the first check.
  });

  it('draws the shadow as a feathered oval behind the fruit and the whole Islander, testing depth and writing none, before the fruit', () => {
    const world = new StandWorld(defaultLook), mat = world.shadow.material as Material & { vertexColors: boolean };
    expect(mat.depthTest).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mat.transparent && mat.vertexColors).toBe(true);
    const col = world.shadow.geometry.getAttribute('color'), pos = world.shadow.geometry.getAttribute('position');
    expect(col.itemSize).toBe(4);
    let edge = 0, middle = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i) / 0.5, pos.getY(i) / (new Box3().setFromBufferAttribute(pos as never).max.y));
      if (r > 0.999) edge = Math.max(edge, col.getW(i)); else if (r < 1e-6) middle = col.getW(i);
    }
    expect(edge).toBe(0);
    expect(middle).toBe(1);
    // Behind the fruit, and behind every part of the Islander.
    expect(SHADOW_Z).toBeLessThan(-FRUIT_DEPTH / 2);
    for (const look of everyLook()) {
      world.setLook(look);
      for (const v of ORDER_VIEWS) for (const tray of [-0.12, 0.12]) {
        world.update({ state: roundAt(tray, towerOf(60), false), framing: framingOf(v), reducedMotion: false, dt: 0 });
        world.scene.updateMatrixWorld(true);
        expect(world.shadow.visible).toBe(true);
        expect(world.shadow.position.z).toBe(SHADOW_Z);
        expect(SHADOW_Z, `${v.label}, ${JSON.stringify(look)}`).toBeLessThan(new Box3().setFromObject(world.islanderRoot).min.z);
      }
    }
    expect(world.shadow.renderOrder).toBeLessThan(world.fruit.mango.lit.renderOrder);
    world.dispose();
    // Planted fault: the old material (depthTest off, drawn last) fails the first line.
  });
});
