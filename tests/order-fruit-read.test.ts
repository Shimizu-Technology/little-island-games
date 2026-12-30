/**
 * order p1.27a: every Tall Order fruit reads as fruit and matches its card. Drawing only.
 *
 * - **Catching is unchanged.** The engine's catch values and every fruit's drawn size are pinned: a change to any of
 *   them fails here. Both starfruit looks fill the same box.
 * - **The starfruit is never the reward star.** A first-time player took the old crisp star for the app's own reward
 *   star (src/arcade/Art.tsx `plumpStar`). The slice's lobes are shallower and far broader than the reward star's
 *   points, by stated margins, on the beach and on the card; the whole fruit's silhouette shares little with the star.
 *   The old star fails the same checks.
 * - **The papaya is its card's tall pear,** taller than it is wide, a narrower top over a fuller bottom, on both.
 * - **The breadfruit is round and bumpy,** as its card: its outline stays near a circle, with its knobs all round.
 * - **The banana is a bright, clean banana yellow,** never mustard or brown, under the day sky, and apart from the
 *   starfruit's gold.
 */
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { Box3, Color, SRGBColorSpace, Vector3, type BufferGeometry } from 'three';
import { defaultLook } from '../src/islander/look';
import { judge } from '../src/arcade/games/tall-order/order/catch';
import { FRUIT_KINDS, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import * as tuning from '../src/arcade/games/tall-order/order/tuning';
import { FRUIT_COLOURS, FRUIT_DEPTH, fruitGeometry, fruitWidth, SLICE_LOBE_DEPTH, starfruitSlice, starfruitWhole } from '../src/arcade/games/tall-order/three/pieces';
import { triangles } from '../src/arcade/games/tall-order/three/ink';
import { StandWorld } from '../src/arcade/games/tall-order/three/StandWorld';
import { CARD_PICTURES, CARD_UNITS, partCovers, pictureParts, STARFRUIT_LOOK, type CardPicture } from '../src/arcade/games/tall-order/play/cardLook';
import { apart, lightOn, lit, rgb, type Rgb } from './helpers/crossing-colour';
import { framingOf, roundAt, viewNamed } from './helpers/order-3d';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

/** A silhouette: N × N cells over a square `side` across, centred on (cx, cy); true where it covers. Its shape keeps its own proportions. */
type Shape = { n: number; cells: boolean[] };
const N = 160;
function shapeOf(covers: (x: number, y: number) => boolean, box: { x0: number; x1: number; y0: number; y1: number }): Shape {
  const side = Math.max(box.x1 - box.x0, box.y1 - box.y0) * 1.04, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, cells: boolean[] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cells.push(covers(cx + ((i + 0.5) / N - 0.5) * side, cy + ((j + 0.5) / N - 0.5) * side));
  return { n: N, cells };
}
/** A geometry's front silhouette, y turned down so it reads as a picture does. */
function geometryShape(g: BufferGeometry): Shape {
  const p = g.getAttribute('position'), tri = triangles(g), box = new Box3().setFromBufferAttribute(p as never), list: number[][] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let t = 0; t < tri.length; t += 3) {
    a.fromBufferAttribute(p, tri[t]); b.fromBufferAttribute(p, tri[t + 1]); c.fromBufferAttribute(p, tri[t + 2]);
    list.push([a.x, -a.y, b.x, -b.y, c.x, -c.y]);
  }
  const inTri = (x: number, y: number, q: number[]) => {
    const d0 = (q[2] - q[0]) * (y - q[1]) - (x - q[0]) * (q[3] - q[1]), d1 = (q[4] - q[2]) * (y - q[3]) - (x - q[2]) * (q[5] - q[3]), d2 = (q[0] - q[4]) * (y - q[5]) - (x - q[4]) * (q[1] - q[5]);
    return (d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0);
  };
  return shapeOf((x, y) => list.some(q => inTri(x, y, q)), { x0: box.min.x, x1: box.max.x, y0: -box.max.y, y1: -box.min.y });
}
/** A card picture's silhouette (its fill, without the ink). */
function cardShape(picture: CardPicture): Shape {
  const parts = pictureParts(picture), inside = (x: number, y: number) => parts.some(q => partCovers(q, 0, x, y));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let v = 0; v <= CARD_UNITS; v += 0.1) for (let u = 0; u <= CARD_UNITS; u += 0.1) if (inside(u, v)) { x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  return shapeOf(inside, { x0, x1, y0, y1 });
}
/** A closed outline's silhouette, y down. */
function outlineShape(points: readonly (readonly [number, number])[]): Shape {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const inside = (x: number, y: number) => {
    let odd = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, yi] = points[i], [xj, yj] = points[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
    }
    return odd;
  };
  return shapeOf(inside, { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
}

/**
 * The app's reward star, as the arcade draws it (src/arcade/Art.tsx `plumpStar`): its path read from the source, so the
 * test follows the real star if it ever changes. Each cubic is sampled 24 times.
 */
function rewardStar(): [number, number][] {
  const source = readFileSync(new URL('../src/arcade/Art.tsx', import.meta.url), 'utf8');
  const path = /const plumpStar =\s*"([^"]+)"/.exec(source)![1], tokens = path.match(/[MCZ]|-?\d*\.?\d+/g)!;
  const out: [number, number][] = [];
  let i = 0, at: [number, number] = [0, 0];
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === 'M') { at = [Number(tokens[i + 1]), Number(tokens[i + 2])]; out.push(at); i += 3; continue; }
    if (t === 'C') { i++; continue; }
    if (t === 'Z') break;
    const [x1, y1, x2, y2, x, y] = tokens.slice(i, i + 6).map(Number);
    for (let s = 1; s <= 24; s++) {
      const u = s / 24, v = 1 - u;
      out.push([v * v * v * at[0] + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x, v * v * v * at[1] + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y]);
    }
    at = [x, y];
    i += 6;
  }
  return out;
}
/** The old crisp starfruit (order p1.23), end on: ten rim points, the deep ones at 0.55 of the tips' reach, the first tip up (y down). */
const oldStar = (): [number, number][] => Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 === 0 ? 1 : 0.55;
  return [Math.cos(a) * r, Math.sin(a) * r];
});

/** A silhouette's reach from its middle (its cells' centroid), every half degree round: how far out it covers. */
function reaches(s: Shape): number[] {
  let sx = 0, sy = 0, count = 0;
  s.cells.forEach((v, k) => { if (v) { sx += k % s.n; sy += Math.floor(k / s.n); count++; } });
  const mx = sx / count + 0.5, my = sy / count + 0.5;
  return Array.from({ length: 720 }, (_, k) => {
    const a = (k / 720) * 2 * Math.PI;
    let r = 0;
    for (let d = 0; d < s.n; d += 0.25) {
      const x = Math.floor(mx + Math.cos(a) * d), y = Math.floor(my + Math.sin(a) * d);
      if (x < 0 || y < 0 || x >= s.n || y >= s.n) break;
      if (s.cells[y * s.n + x]) r = d;
    }
    return r;
  });
}
/**
 * A star-like outline's two measures: its lobe depth (how far in its notches reach, as a share of its farthest reach:
 * 1 − least / most) and its point breadth (the share of the way round where it reaches at least 90% of its farthest:
 * narrow points have little, broad lobes much).
 */
function lobeMeasures(s: Shape) {
  const r = reaches(s), most = Math.max(...r), least = Math.min(...r);
  return { depth: 1 - least / most, breadth: r.filter(v => v >= 0.9 * most).length / r.length };
}
/** Two silhouettes' overlap over their union, each already filling its own square. */
const overlap = (a: Shape, b: Shape) => { let both = 0, either = 0; a.cells.forEach((v, i) => { if (v && b.cells[i]) both++; if (v || b.cells[i]) either++; }); return both / either; };

describe('catching is unchanged (order p1.27a is drawing only)', () => {
  it('pins the engine\'s catch values and every fruit\'s drawn size', () => {
    // The engine: the fruit's size, the trays, the catch reaches and the step, with and without Helper.
    expect({ FRUIT_SIZE: tuning.FRUIT_SIZE, TRAY_WIDTH: tuning.TRAY_WIDTH, TRAY_SLACK: tuning.TRAY_SLACK, TOWER_REACH: tuning.TOWER_REACH, STEP_HEIGHT: tuning.STEP_HEIGHT, HELPER_TRAY_WIDTH: tuning.HELPER_TRAY_WIDTH, HELPER_TOWER_REACH: tuning.HELPER_TOWER_REACH, FALL_SPEED: tuning.FALL_SPEED, HELPER_FALL_SPEED: tuning.HELPER_FALL_SPEED })
      .toEqual({ FRUIT_SIZE: 0.11, TRAY_WIDTH: 0.18, TRAY_SLACK: 0.02, TOWER_REACH: 0.08, STEP_HEIGHT: 0.05, HELPER_TRAY_WIDTH: 0.22, HELPER_TOWER_REACH: 0.1, FALL_SPEED: 0.32, HELPER_FALL_SPEED: 0.26 });
    // The catch itself, by the fruit's middle, at the edges of the tray and the tower: the same for every kind.
    expect(judge(0.11, 0, 0, 0, 0, 0, 0, tuning.TRAY_WIDTH)).toBe(true);
    expect(judge(0.111, 0, 0, 0, 0, 0, 0, tuning.TRAY_WIDTH)).toBe(false);
    expect(judge(0.08, 0, 0, 0, 0, 0, 3, tuning.TRAY_WIDTH)).toBe(true);
    expect(judge(0.081, 0, 0, 0, 0, 0, 3, tuning.TRAY_WIDTH)).toBe(false);
    // Every fruit as drawn: FRUIT_SIZE tall and FRUIT_DEPTH deep; as wide as before, but the papaya, now its card's tall
    // pear (as the lime stands upright, catches go by the middle, so a narrower drawing changes no catch).
    const wide: Record<FruitKind, number> = { mango: 0.11, banana: 0.11, papaya: 0.08, starfruit: 0.11, breadfruit: 0.11, lime: 0.07 };
    for (const kind of FRUIT_KINDS) {
      const box = new Box3().setFromBufferAttribute(fruitGeometry(kind).getAttribute('position') as never);
      expect(box.max.y - box.min.y, `${kind} tall`).toBeCloseTo(tuning.FRUIT_SIZE, 6);
      expect(box.max.z - box.min.z, `${kind} deep`).toBeCloseTo(FRUIT_DEPTH, 6);
      expect(box.max.x - box.min.x, `${kind} wide`).toBeCloseTo(wide[kind], 6);
      expect(fruitWidth(kind), kind).toBe(wide[kind]);
      // Centred on its middle, where the engine has it.
      expect((box.max.y + box.min.y) / 2, `${kind} middle`).toBeCloseTo(0, 6);
      expect((box.max.x + box.min.x) / 2, `${kind} middle`).toBeCloseTo(0, 6);
    }
    // Planted fault: FRUIT_SIZE at 0.12, or the starfruit drawn 0.1 wide, fails here.
  });

  it('both starfruit looks fill the same square, so either catches the same', () => {
    for (const g of [starfruitSlice('#FFBE0B'), starfruitWhole('#FFBE0B')]) {
      const box = new Box3().setFromBufferAttribute(g.getAttribute('position') as never), w = box.max.x - box.min.x, h = box.max.y - box.min.y;
      // Built near square, then fitted to FRUIT_SIZE × FRUIT_SIZE like every fruit (fruitGeometry), so neither is stretched far.
      expect(Math.max(w / h, h / w)).toBeLessThan(1.15);
    }
  });
});

describe('the starfruit is never the reward star (order p1.27a)', () => {
  const star = lobeMeasures(outlineShape(rewardStar())), old = lobeMeasures(outlineShape(oldStar()));
  /** The slice's lobes are this much shallower than the reward star's points, and at least this many times as broad. */
  const SHALLOWER = 0.1, BROADER = 2;
  const notStar = (m: { depth: number; breadth: number }) => m.depth <= star.depth - SHALLOWER && m.breadth >= star.breadth * BROADER;

  it('the slice\'s lobes are shallower and broader than the reward star\'s points, on the beach and on the card', () => {
    const beach = lobeMeasures(geometryShape(starfruitSlice('#FFBE0B'))), card = lobeMeasures(cardShape([pictureParts(CARD_PICTURES.starfruit)]));
    console.log(`reward star depth ${star.depth.toFixed(3)} breadth ${star.breadth.toFixed(3)}; old starfruit ${old.depth.toFixed(3)} ${old.breadth.toFixed(3)}; slice ${beach.depth.toFixed(3)} ${beach.breadth.toFixed(3)}; card (${STARFRUIT_LOOK}) ${card.depth.toFixed(3)} ${card.breadth.toFixed(3)}`);
    // The reward star as measured: points reaching about 0.43 in, and narrow.
    expect(star.depth).toBeGreaterThan(0.38);
    expect(notStar(beach), 'the slice on the beach').toBe(true);
    if (STARFRUIT_LOOK === 'slice') expect(notStar(card), 'the slice on the card').toBe(true);
    expect(beach.depth).toBeCloseTo(SLICE_LOBE_DEPTH, 1);
    // The old crisp star (order p1.23) fails the same check: its points as deep as the reward star's, and as narrow.
    expect(notStar(old), 'the old crisp star').toBe(false);
  });

  it('the whole fruit, lying corner to corner, shares little of the reward star\'s silhouette, on the beach and on the card', () => {
    const reward = outlineShape(rewardStar());
    const beach = overlap(geometryShape(starfruitWhole('#FFBE0B')), reward), old = overlap(outlineShape(oldStar()), reward);
    console.log(`overlap with the reward star: the whole fruit ${beach.toFixed(3)}; the old crisp star ${old.toFixed(3)}`);
    expect(beach).toBeLessThan(0.6);
    // The old crisp star is the reward star's own shape: it fails the same check.
    expect(old).toBeGreaterThan(0.6);
  });
});

/** A silhouette's width at a share of the way down its height (0 its top, 1 its foot), and its height over its width. */
function profile(s: Shape) {
  const rows: [number, number][] = [];
  for (let j = 0; j < s.n; j++) {
    let x0 = Infinity, x1 = -Infinity;
    for (let i = 0; i < s.n; i++) if (s.cells[j * s.n + i]) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); }
    if (x1 >= x0) rows.push([j, x1 - x0 + 1]);
  }
  const top = rows[0][0], foot = rows[rows.length - 1][0], tall = foot - top + 1, wide = Math.max(...rows.map(r => r[1]));
  const at = (share: number) => rows.find(r => r[0] >= top + share * tall)![1];
  return { tallOverWide: tall / wide, at };
}

describe('the papaya is its card\'s tall pear (order p1.27a)', () => {
  it('stands taller than it is wide, a narrower top over a fuller bottom, on the beach and on the card', () => {
    const beach = profile(geometryShape(fruitGeometry('papaya'))), card = profile(cardShape(CARD_PICTURES.papaya));
    for (const [name, p] of [['beach', beach], ['card', card]] as const) {
      // Below the stem: the shoulder a quarter of the way down against the fullest part, three quarters down.
      const shoulder = p.at(0.3), bottom = p.at(0.75);
      console.log(`papaya ${name}: ${p.tallOverWide.toFixed(2)} times as tall as wide; shoulder ${(shoulder / bottom).toFixed(2)} of the bottom`);
      expect(p.tallOverWide, name).toBeGreaterThan(1.25);
      expect(shoulder / bottom, name).toBeLessThan(0.75);
    }
    // Planted fault: the old squat gourd (a ball under a smaller ball, FRUIT_SIZE wide) stands 1.0 times as tall as wide: fails the first check.
  });
});

/** Its outline's reach all round but the stalk's (the top 50°): how near a circle it stays, and how many knobs it has. */
function roundness(s: Shape) {
  const r = reaches(s), kept = r.map((v, k) => ({ v, a: k / 2 })).filter(q => Math.abs(((q.a - 270 + 540) % 360) - 180) > 25);
  const most = Math.max(...kept.map(q => q.v)), least = Math.min(...kept.map(q => q.v));
  // Knobs: the reach, smoothed over 5°, peaking above its neighbours 10° either side.
  const smooth = r.map((_, k) => { let sum = 0; for (let d = -5; d <= 5; d++) sum += r[(k + d + 720) % 720]; return sum / 11; });
  const knobs = smooth.filter((v, k) => Math.abs(((k / 2 - 270 + 540) % 360) - 180) > 25 && [...Array(20).keys()].every(d => v >= smooth[(k + d + 1) % 720] && v > smooth[(k - d - 1 + 720) % 720])).length;
  return { round: least / most, knobs };
}
describe('the breadfruit is round and bumpy, as its card (order p1.27a)', () => {
  it('stays near a circle all round, with knobs round its edge, on the beach and on the card', () => {
    const beach = roundness(geometryShape(fruitGeometry('breadfruit'))), card = roundness(cardShape(CARD_PICTURES.breadfruit));
    console.log(`breadfruit beach: least reach ${beach.round.toFixed(3)} of the most, ${beach.knobs} knobs; card ${card.round.toFixed(3)}, ${card.knobs} knobs`);
    for (const [name, m] of [['beach', beach], ['card', card]] as const) {
      expect(m.round, name).toBeGreaterThan(0.8);
      expect(m.knobs, name).toBeGreaterThanOrEqual(6);
    }
    // Planted fault: the old angular breadfruit (a ten-segment ball pushed by a fixed pattern) reaches only 0.77 of its
    // most, with 4 knobs: fails both.
  });
});

describe('the banana is a bright, clean banana yellow (order p1.27a)', () => {
  const world = new StandWorld(defaultLook);
  afterAll(() => world.dispose());
  world.update({ state: roundAt(0), framing: framingOf(viewNamed('iPhone 15 upright')), reducedMotion: false, dt: 1 / 60, atmosphere: { timeOfDay: 'day', weather: 'clear' } });
  /** Each facet the camera sees of a kind, by day, with its colour as lit and its share of the fruit's face. */
  function seen(kind: FruitKind) {
    const made = fruitGeometry(kind), g = made.index ? made.toNonIndexed() : made, p = g.getAttribute('position'), c = g.getAttribute('color'), toward = world.camera.getWorldDirection(new Vector3()).negate();
    const a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3(), out: { colour: Rgb; area: number }[] = [];
    for (let t = 0; t < p.count; t += 3) {
      a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); d.fromBufferAttribute(p, t + 2);
      n.crossVectors(b.clone().sub(a), d.clone().sub(a));
      const shown = (n.length() / 2) * n.normalize().dot(toward);
      if (!(shown > 0)) continue;
      const surface = [0, 1, 2].map(k => (c.getComponent(t, k) + c.getComponent(t + 1, k) + c.getComponent(t + 2, k)) / 3) as unknown as Rgb;
      out.push({ colour: lit(surface, lightOn(world.scene, [n.x, n.y, n.z])), area: shown });
    }
    const total = out.reduce((s, f) => s + f.area, 0);
    return out.map(f => ({ ...f, area: f.area / total }));
  }
  const hsl = (c: Rgb) => { const o = { h: 0, s: 0, l: 0 }; new Color(...(c.map(v => Math.min(1, v)) as [number, number, number])).getHSL(o, SRGBColorSpace); return { h: o.h * 360, s: o.s * 100, l: o.l * 100 }; };
  const mean = (facets: { colour: Rgb; area: number }[]) => [0, 1, 2].map(k => facets.reduce((s, f) => s + f.colour[k] * f.area, 0)) as unknown as Rgb;

  it('every facet the camera sees is banana yellow, few read dark, none brown, and the bunch as seen is bright', () => {
    const facets = seen('banana'), body = facets.filter(f => hsl(f.colour).h > 30), share = body.reduce((s, f) => s + f.area, 0);
    const looks = body.filter(f => f.area >= 0.01).map(f => hsl(f.colour)), whole = hsl(mean(body.map(f => ({ ...f, area: f.area / share }))));
    const dark = body.filter(f => hsl(f.colour).l < 40).reduce((s, f) => s + f.area, 0) / share;
    console.log(`banana by day: ${looks.length} facets, hue ${Math.min(...looks.map(l => l.h)).toFixed(0)}–${Math.max(...looks.map(l => l.h)).toFixed(0)}°, lightness ${Math.min(...looks.map(l => l.l)).toFixed(0)}–${Math.max(...looks.map(l => l.l)).toFixed(0)}%, ${(dark * 100).toFixed(0)}% of its face darker than 40%; as seen hue ${whole.h.toFixed(0)}°, saturation ${whole.s.toFixed(0)}%, lightness ${whole.l.toFixed(0)}%`);
    // Banana yellow on every facet (the stem left out): never orange-brown, never lime.
    for (const l of looks) {
      expect(l.h).toBeGreaterThanOrEqual(44);
      expect(l.h).toBeLessThanOrEqual(60);
      expect(l.l).toBeGreaterThanOrEqual(32);
    }
    // Mustard is a dark yellow: at most a fifth of the bunch's face reads darker than 40%, and the whole is bright.
    expect(dark).toBeLessThanOrEqual(0.2);
    expect(whole.l).toBeGreaterThanOrEqual(48);
    // Planted fault: the old banana (#F2D33A, no lean, no paler undersides) reads mustard: 36% of its face darker than
    // 40%, its darkest facet 26%, the whole 40% light; it fails the lightness checks.
  });

  it('stays apart from the starfruit\'s gold, by hue as well as by shape, whichever starfruit is on', () => {
    const banana = mean(seen('banana')), star = mean(seen('starfruit'));
    const by = apart(banana, star), dh = hsl(banana).h - hsl(star).h;
    console.log(`banana against the starfruit (${STARFRUIT_LOOK}) by day: CIEDE2000 ${by.toFixed(1)}, banana ${dh.toFixed(1)}° nearer lemon`);
    // At least the golden pairs' own floor in colour (tests/order-sky.test.ts GOLDEN_APART), and nearer lemon in hue.
    expect(by).toBeGreaterThanOrEqual(6);
    expect(dh).toBeGreaterThanOrEqual(5);
    expect(rgb(FRUIT_COLOURS.banana)).not.toEqual(rgb(FRUIT_COLOURS.starfruit));
  });
});

