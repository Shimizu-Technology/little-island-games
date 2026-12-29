/**
 * order p1.16 (issue #564): Rio's order card shows a picture of each fruit kind, with its count under it.
 *
 * - **Pictures.** Each of the six kinds has its own picture (play/cardLook.ts), in its 3D fruit's colour, and no two
 *   kinds share a silhouette: each picture's outline is drawn on a grid, and every pair differs by shape, with colour
 *   left out, both as drawn and scaled to the same size (so a bigger or smaller copy of one shape still fails).
 * - **Counts.** Each count (got/need) stands under its own picture, never over it, and fits its place at every text
 *   size up to the 2x cap; the pictures keep their 40 pt size.
 * - **Room.** At the largest order (Free Play's two kinds, World 1's five of a kind) the card holds everything it draws,
 *   on the narrowest phone, the iPhone 15, the iPad both ways and the web at 390 and 1280 pt, at text sizes 1, 2 and the
 *   largest, and nothing the card draws meets the play envelope. The iPhone 15 keeps its 66 pt card and room.
 * - **Contrast.** Each picture's outline keeps at least 3:1 against the card and the counts at least 4.5:1, under every
 *   Home sky: the card's background is the same under all of them.
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FRUIT_KINDS, orderLevels, type FruitKind } from '../src/arcade/games/tall-order/order/levels';
import { FREE_LONGEST } from '../src/arcade/games/tall-order/order/free';
import { FRUIT_COLOURS } from '../src/arcade/games/tall-order/three/pieces';
import { CARD_BACKGROUND, CARD_FRUIT_COLOURS, CARD_INK, CARD_OUTLINE, CARD_PICTURES, CARD_TEXT, CARD_UNITS, inkOf, isTriangle, partCovers, pictureParts, starRim, toDevicePixels, triangleView, type CardPicture, type PictureBox, type PicturePart, type PictureTriangle } from '../src/arcade/games/tall-order/play/cardLook';
import { CARD, CARD_NUMBER, cardHeight, cardLeast, cardScoreSize, cardSlots, cardTextWidth, orderFraming, overlaps, type Box, type OrderFraming } from '../src/arcade/games/tall-order/play/framing';
import { timesOfDay, weatherKinds } from '../src/home/atmosphere';
import type { CardPart } from '../src/arcade/games/tall-order/order/orders';

/** The window the mocked React Native reports: its text size and pixels a point can be set per test. */
const win = vi.hoisted(() => ({ width: 390, height: 700, fontScale: 1, scale: undefined as number | undefined }));
vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ ...win }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/arcade/games/tall-order/play/Beach', () => ({ OrderBeach: () => null }));

const { OrderCard } = await import('../src/arcade/games/tall-order/play/Board');
const { CardFruit } = await import('../src/arcade/games/tall-order/play/CardFruit');

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(() => { vi.unstubAllGlobals(); });

/** The largest text size iOS offers, and the sizes checked. */
const LARGEST = 3.12, TEXT_SIZES = [1, 1.3, 2, LARGEST];
/** Samples per picture unit, and the grid's reach past the picture's own 40-unit box on each side. */
const RES = 4, MARGIN = 6;

/** Whether a point (in units) is inside a part grown by `grow` all round: a turned rounded box, or a triangle. */
const insidePart = (p: PicturePart, grow: number, x: number, y: number) => partCovers(p, grow, x, y);
/** A part's area, in square units. */
const areaOf = (p: PicturePart) => {
  if (!isTriangle(p)) return p.w * p.h;
  const [a, b, c] = p.points;
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
};
/** A picture's silhouette, its outline's outer edge, sampled over its box and MARGIN units round it. */
function silhouette(picture: CardPicture) {
  const parts = pictureParts(picture), n = (CARD_UNITS + 2 * MARGIN) * RES, cells: boolean[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / RES - MARGIN, y = (j + 0.5) / RES - MARGIN;
    cells.push(parts.some(p => insidePart(p, CARD_OUTLINE, x, y)));
  }
  return { n, cells };
}
type Mask = ReturnType<typeof silhouette>;
/** How much two silhouettes share: their overlap over their union (1 is the same shape in the same place). */
const iou = (a: boolean[], b: boolean[]) => { let both = 0, either = 0; a.forEach((v, i) => { if (v && b[i]) both++; if (v || b[i]) either++; }); return both / either; };
/** A silhouette scaled, the same both ways, to fill a 64-cell square across its longer side, and centred: its shape alone, whatever its size and place. */
function fitted(m: Mask) {
  let x0 = m.n, y0 = m.n, x1 = -1, y1 = -1;
  m.cells.forEach((v, k) => { if (!v) return; const i = k % m.n, j = Math.floor(k / m.n); x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); });
  const S = 64, side = Math.max(x1 - x0, y1 - y0) + 1, cx = (x0 + x1 + 1) / 2, cy = (y0 + y1 + 1) / 2, out: boolean[] = [];
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = Math.floor(cx + ((i + 0.5) / S - 0.5) * side), y = Math.floor(cy + ((j + 0.5) / S - 0.5) * side);
    out.push(x >= 0 && y >= 0 && x < m.n && y < m.n && m.cells[y * m.n + x]);
  }
  return out;
}
/** The silhouette's box, in units. */
function extent(m: Mask): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  m.cells.forEach((v, k) => { if (!v) return; const i = k % m.n, j = Math.floor(k / m.n); x0 = Math.min(x0, i); x1 = Math.max(x1, i + 1); y0 = Math.min(y0, j); y1 = Math.max(y1, j + 1); });
  return { x0: x0 / RES - MARGIN, y0: y0 / RES - MARGIN, x1: x1 / RES - MARGIN, y1: y1 / RES - MARGIN };
}

/** WCAG's contrast ratio of two sRGB colours. */
function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const MASKS = Object.fromEntries(FRUIT_KINDS.map(k => [k, silhouette(CARD_PICTURES[k])])) as Record<FruitKind, Mask>;
const PAIRS = FRUIT_KINDS.flatMap((a, i) => FRUIT_KINDS.slice(i + 1).map(b => [a, b] as const));
/** No two silhouettes may share more than this of their union, as drawn or scaled to one size. */
const MOST_SHARED = 0.8;

describe('each kind\'s picture on the card', () => {
  it('is in its 3D fruit\'s colour, and stays inside its 40 pt picture with its outline', () => {
    expect(CARD_FRUIT_COLOURS).toEqual(FRUIT_COLOURS);
    for (const kind of FRUIT_KINDS) {
      // The fruit's own colour is its largest part's.
      const body = pictureParts(CARD_PICTURES[kind]).reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a));
      expect(body.fill, kind).toBe(FRUIT_COLOURS[kind]);
      const e = extent(MASKS[kind]);
      expect(e.x0, kind).toBeGreaterThanOrEqual(0);
      expect(e.y0, kind).toBeGreaterThanOrEqual(0);
      expect(e.x1, kind).toBeLessThanOrEqual(CARD_UNITS);
      expect(e.y1, kind).toBeLessThanOrEqual(CARD_UNITS);
    }
  });

  it('has a silhouette no other kind shares, so no two kinds tell apart by colour alone', () => {
    const shared: Record<string, [number, number]> = {};
    for (const [a, b] of PAIRS) {
      const drawn = iou(MASKS[a].cells, MASKS[b].cells), shape = iou(fitted(MASKS[a]), fitted(MASKS[b]));
      shared[`${a}/${b}`] = [Math.round(drawn * 100) / 100, Math.round(shape * 100) / 100];
      expect(drawn, `${a} and ${b}, as drawn`).toBeLessThanOrEqual(MOST_SHARED);
      expect(shape, `${a} and ${b}, scaled to one size`).toBeLessThanOrEqual(MOST_SHARED);
      expect(JSON.stringify(CARD_PICTURES[a]), `${a} and ${b}`).not.toBe(JSON.stringify(CARD_PICTURES[b]));
    }
    // The closest pairs, as measured: the mango and the breadfruit (and the papaya and the breadfruit) as drawn, the
    // breadfruit and the lime scaled to one size. The lime stands upright since order p1.17, as the 3D lime does.
    expect(shared['mango/breadfruit']).toEqual([0.73, 0.73]);
    expect(shared['papaya/breadfruit']).toEqual([0.73, 0.71]);
    expect(shared['breadfruit/lime']).toEqual([0.63, 0.7]);
    // The two green kinds the stand-in rounds mixed up differ by shape: the star's points against the small oval.
    expect(Math.max(...shared['starfruit/lime'])).toBeLessThanOrEqual(0.7);
    // Planted fault: drawing the lime with the starfruit's star, in the lime's colour, fails the first check in the loop.
  });
});

describe('the card\'s crisp star (order p1.23)', () => {
  const star = pictureParts(CARD_PICTURES.starfruit), tris = star.filter(isTriangle);
  it('each triangle\'s view, turned about its middle, puts its corners on the triangle\'s', () => {
    expect(tris).toHaveLength(5);
    for (const t of tris) {
      const v = triangleView(t), a = (v.turn * Math.PI) / 180, cx = v.x + v.width / 2, cy = v.y + v.height / 2;
      // The box's bottom left, bottom right and its top corner `left` in, turned about the box's middle.
      const at = ([x, y]: readonly [number, number]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)];
      const drawn = [at([v.x, v.y + v.height]), at([v.x + v.width, v.y + v.height]), at([v.x + v.left, v.y])];
      expect(v.left).toBeGreaterThanOrEqual(0);
      expect(v.right).toBeGreaterThanOrEqual(0);
      expect(v.height).toBeGreaterThan(0);
      for (const p of t.points) expect(Math.min(...drawn.map(d => Math.hypot(d[0] - p[0], d[1] - p[1]))), JSON.stringify(p)).toBeLessThan(1e-9);
    }
    // Planted fault: turning each view the other way (turn negated) puts the corners off the triangle's.
  });
  it('shows no seam inside the star: every edge of a part inside it lies well inside another part', () => {
    // Along each part's own edge, every point more than 0.6 units inside the star must be covered by another part,
    // 0.5 units in, so the ink drawn beneath never shows through between two parts.
    const inStar = (x: number, y: number, by: number) => star.some(q => partCovers(q, 0, x, y)) && [0, 1, 2, 3, 4, 5, 6, 7].every(k => star.some(q => partCovers(q, 0, x + by * Math.cos(k * Math.PI / 4), y + by * Math.sin(k * Math.PI / 4))));
    const coveredBy = (q: PicturePart, x: number, y: number, by: number) => [0, 1, 2, 3, 4, 5, 6, 7].every(k => partCovers(q, 0, x + by * Math.cos(k * Math.PI / 4), y + by * Math.sin(k * Math.PI / 4)));
    let seams = 0, checked = 0;
    star.forEach((p, i) => {
      const edge: (readonly [number, number])[] = [];
      if (isTriangle(p)) p.points.forEach((a, k) => { const b = p.points[(k + 1) % 3]; for (let s = 0; s <= 60; s++) edge.push([a[0] + ((b[0] - a[0]) * s) / 60, a[1] + ((b[1] - a[1]) * s) / 60]); });
      else for (let s = 0; s < 120; s++) edge.push([p.x + (p.w / 2) * Math.cos((s * Math.PI) / 60), p.y + (p.h / 2) * Math.sin((s * Math.PI) / 60)]);
      for (const [x, y] of edge) {
        if (!inStar(x, y, 0.6)) continue;
        checked++;
        if (!star.some((q, j) => j !== i && coveredBy(q, x, y, 0.5))) seams++;
      }
    });
    expect(checked).toBeGreaterThan(200);
    expect(seams).toBe(0);
    // Planted fault: the star as ten thin triangles round its middle, each meeting the next edge to edge, fails here.
  });
});

let root: TestRenderer.ReactTestRenderer | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; });
const host = (n: ReactTestInstance) => typeof n.type === 'string';
async function drawCard(frame: OrderFraming, parts: CardPart[], score = 12) {
  await act(async () => { root = TestRenderer.create(<OrderCard frame={frame} parts={parts} score={score} rio={{ cheering: false, lift: 0 }}/>); });
  return root!.root;
}
const boxOf = (n: ReactTestInstance): Box => { const s = n.props.style; return { x0: s.left, y0: s.top, x1: s.left + s.width, y1: s.top + s.height }; };
const shift = (b: Box, x: number, y: number): Box => ({ x0: b.x0 + x, y0: b.y0 + y, x1: b.x1 + x, y1: b.y1 + y });
const within = (b: Box, o: Box) => b.x0 >= o.x0 - 1e-9 && b.y0 >= o.y0 - 1e-9 && b.x1 <= o.x1 + 1e-9 && b.y1 <= o.y1 + 1e-9;

/** World 1's longest order (five of one kind) and Free Play's largest (two kinds, three of each), the widest counts each asks. */
const LONGEST_LEVEL = Math.max(...orderLevels.map(l => l.orderLength));
const LARGEST_ORDERS: { freePlay: boolean; parts: CardPart[] }[] = [
  { freePlay: false, parts: [{ kind: 'lime', got: LONGEST_LEVEL, need: LONGEST_LEVEL }] },
  { freePlay: true, parts: [{ kind: 'starfruit', got: FREE_LONGEST / 2, need: FREE_LONGEST / 2 }, { kind: 'breadfruit', got: FREE_LONGEST / 2, need: FREE_LONGEST / 2 }] },
];

describe('the counts', () => {
  it('stand under their own picture, never over it, at every text size, and the pictures keep their size', async () => {
    for (const s of TEXT_SIZES) for (const { freePlay, parts } of LARGEST_ORDERS) {
      const f = orderFraming(393, 852, { top: 59, bottom: 34 }, s, freePlay), tag = `${s}x, ${parts.length} kinds`;
      const card = await drawCard(f, parts);
      const pictures = card.findAll(n => host(n) && n.props.testID === 'order-card-picture').map(boxOf);
      const counts = card.findAll(n => host(n) && n.props.testID === 'order-card-count');
      const rio = boxOf(card.findByProps({ testID: 'order-card-rio' })), score = card.findAll(n => host(n) && n.props.testID === 'order-card-score');
      expect(pictures, tag).toHaveLength(parts.length);
      expect(counts.map(c => c.children.join('')), tag).toEqual(parts.map(p => `${p.got}/${p.need}`));
      // Each kind's own picture, at 40 pt at every text size.
      parts.forEach(({ kind }) => expect(card.findAll(n => host(n) && n.props.testID === `order-card-fruit-${kind}`).map(n => n.props.style), tag).toEqual([{ width: CARD.picture, height: CARD.picture }]));
      for (const p of pictures) expect([p.x1 - p.x0, p.y1 - p.y0], tag).toEqual([CARD.picture, CARD.picture]);
      // The numbers row: each count under its picture, as wide as it and half the gap each side, as tall as its text.
      const line = CARD.scoreLine * Math.min(s, CARD.textMax);
      counts.forEach((c, i) => {
        const b = boxOf(c), p = pictures[i];
        expect(b.y0, tag).toBeGreaterThanOrEqual(p.y1);
        expect(b.y1 - b.y0, tag).toBeCloseTo(line, 9);
        expect((b.x0 + b.x1) / 2, tag).toBeCloseTo((p.x0 + p.x1) / 2, 9);
        for (const q of [...pictures, rio]) expect(overlaps(b, q), tag).toBe(false);
        // What the count draws fits its place, so it never spills onto a neighbour.
        expect(cardTextWidth(`${parts[i].got}/${parts[i].need}`, f.cardText), tag).toBeLessThanOrEqual(b.x1 - b.x0);
        expect(c.props.maxFontSizeMultiplier).toBe(CARD.textMax);
        expect(c.props.style.fontSize).toBe(CARD_NUMBER.size);
      });
      expect(score, tag).toHaveLength(1);
      for (const q of [...pictures, ...counts.map(boxOf)]) expect(overlaps(boxOf(score[0]), q), tag).toBe(false);
    }
    // Planted fault: putting the counts back over the pictures (each count's box at its picture's) fails the first check in the loop.
  });

  it('the widest count each kind of round asks fits under its picture at 2x: 5/5 is 40.3 pt of 46', () => {
    expect(cardTextWidth('5/5', 2)).toBeCloseTo(40.3, 1);
    expect(cardSlots(1, 2).counts[0].x1 - cardSlots(1, 2).counts[0].x0).toBe(CARD.picture + CARD.gap);
    // Any single-digit count fits, at any text size: the numbers stop growing at 2x.
    for (const s of TEXT_SIZES) expect(cardTextWidth('9/9', s)).toBeLessThanOrEqual(CARD.picture + CARD.gap);
  });

  it('a long score shrinks to its place under Rio rather than run into the first count', () => {
    for (const s of TEXT_SIZES) for (const score of [0, 9, 99, 999, 9999]) {
      const slot = cardSlots(2, s).score, size = cardScoreSize(score, s);
      expect(cardTextWidth(`${score}`, s, size), `${score} at ${s}x`).toBeLessThanOrEqual(slot.x1 - slot.x0 + 1e-9);
      if (score < 100) expect(size).toBe(CARD_NUMBER.size);
    }
  });
});

type View = { label: string; w: number; h: number; top: number; bottom: number; left?: number; right?: number };
/** The narrowest phone and web view the game is framed for, the family's iPhone 15 and iPad mini both ways, and the web's two windows. */
const VIEWS: View[] = [
  { label: 'iPhone SE upright', w: 375, h: 667, top: 20, bottom: 0 },
  { label: '320 × 800 web view', w: 320, h: 800, top: 0, bottom: 0 },
  { label: 'iPhone 15 upright', w: 393, h: 852, top: 59, bottom: 34 },
  { label: 'iPad mini upright', w: 744, h: 1133, top: 24, bottom: 20 },
  { label: 'iPad mini sideways', w: 1133, h: 744, top: 24, bottom: 20 },
  { label: 'web 390', w: 390, h: 844, top: 0, bottom: 0 },
  { label: 'web 1280', w: 1280, h: 800, top: 0, bottom: 0 },
];

describe('the card\'s room at the largest order', () => {
  it('holds everything it draws, and nothing it draws meets the play envelope, on every view at every text size', async () => {
    const widths: Record<string, number> = {};
    for (const v of VIEWS) for (const s of TEXT_SIZES) for (const { freePlay, parts } of LARGEST_ORDERS) {
      const f = orderFraming(v.w, v.h, { top: v.top, bottom: v.bottom, left: v.left ?? 0, right: v.right ?? 0 }, s, freePlay), tag = `${v.label} at ${s}x, ${freePlay ? 'Free Play' : 'a level'}`;
      const card = await drawCard(f, parts, 999);
      const drawn = card.findAll(n => host(n) && ['order-card-rio', 'order-card-picture', 'order-card-count', 'order-card-score'].includes(n.props.testID)).map(n => shift(boxOf(n), f.card.x0, f.card.y0));
      expect(drawn, tag).toHaveLength(2 + 2 * parts.length);
      for (const b of drawn) {
        expect(within(b, f.card), tag).toBe(true);
        expect(overlaps(b, f.envelope), tag).toBe(false);
      }
      expect(f.card.y1 - f.card.y0, tag).toBeCloseTo(cardHeight(s), 9);
      expect(f.card.x1 - f.card.x0, tag).toBeGreaterThanOrEqual(cardLeast(parts.length));
      expect(overlaps(f.card, f.envelope), tag).toBe(false);
      if (s === 1 || s === 2) widths[`${v.label}, ${freePlay ? 'Free Play' : 'level'}, ${s}x`] = Math.round((f.card.x1 - f.card.x0) * 10) / 10;
    }
    // The card's width at the largest order: World 1's one kind needs 94 pt, Free Play's two kinds 140 pt, at every text size.
    expect([cardLeast(1), cardLeast(2)]).toEqual([94, 140]);
    // As measured: the narrowest phone's Free Play card at 2x is 146 pt for its 140; a landscape iPad's is the widest, 300.
    expect(widths).toMatchObject({
      'iPhone SE upright, Free Play, 2x': 146, 'iPhone SE upright, level, 2x': 243, '320 × 800 web view, Free Play, 2x': 292, '320 × 800 web view, level, 2x': 188,
      'iPhone 15 upright, Free Play, 1x': 177.6, 'iPhone 15 upright, Free Play, 2x': 164, 'iPhone 15 upright, level, 2x': 261,
      'iPad mini sideways, Free Play, 2x': 300, 'iPad mini upright, Free Play, 2x': 300, 'web 390, Free Play, 2x': 161, 'web 1280, Free Play, 2x': 300,
    });
    // Planted fault: a card that stops growing at 1x (cardHeight without its text size) leaves the 2x numbers row past
    // the card's bottom and into the playfield on the iPhone 15, and fails the first check in the loop.
  });

  it('the iPhone 15 keeps its 66 pt card in the bar at 1x, and 81 pt with 6 pt to spare above the playfield at 2x', () => {
    for (const freePlay of [false, true]) {
      const one = orderFraming(393, 852, { top: 59, bottom: 34 }, 1, freePlay), two = orderFraming(393, 852, { top: 59, bottom: 34 }, 2, freePlay);
      expect([one.card.y0, one.card.y1, one.fill, one.cardUnderBar]).toEqual([63, 129, 0.75, false]);
      expect(two.card.y1 - two.card.y0).toBe(81);
      expect(two.fieldTop - two.card.y1).toBeGreaterThanOrEqual(6);
      expect(two.fill).toBeGreaterThanOrEqual(0.7);
      // The numbers row ends inside the card at 2x: 6 + 40 + 2 + 30 = 78 pt of 81.
      expect(cardSlots(freePlay ? 2 : 1, 2).score.y1).toBe(78);
    }
  });
});

describe('contrast on the card', () => {
  it('each picture\'s outline is 10.3:1 against the card and the counts 10.3:1, the same under every Home sky', async () => {
    const outline = contrast(CARD_INK, CARD_BACKGROUND), text = contrast(CARD_TEXT, CARD_BACKGROUND);
    for (const sky of timesOfDay) for (const weather of weatherKinds) {
      expect(outline, `${sky}, ${weather}`).toBeGreaterThanOrEqual(3);
      expect(text, `${sky}, ${weather}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(outline).toBeCloseTo(10.26, 1);
    expect(text).toBeCloseTo(10.26, 1);
    const f = orderFraming(393, 852, { top: 59, bottom: 34 }, 1, true);
    const card = await drawCard(f, LARGEST_ORDERS[1].parts);
    // The card draws on its own fixed background, whatever the sky; OrderCard takes no sky at all.
    expect(card.findByProps({ testID: 'order-card' }).props.style.backgroundColor).toBe(CARD_BACKGROUND);
    expect(Object.keys(card.findByType(OrderCard).props).sort()).toEqual(['frame', 'parts', 'rio', 'score']);
    // Every outline the pictures draw is the one ink, and every number the one text colour.
    for (const { kind } of LARGEST_ORDERS[1].parts) {
      const picture = card.findAll(n => host(n) && n.props.testID === `order-card-fruit-${kind}`)[0];
      const colours = picture.findAll(m => host(m) && m !== picture).map(m => m.props.style.backgroundColor ?? m.props.style.borderBottomColor);
      // The ink drawn under each part of the picture (a grown box, or a triangle's sides and corners): every edge a
      // child sees is the ink.
      expect(colours.filter(c => c === CARD_INK).length, kind).toBe(pictureParts(CARD_PICTURES[kind]).flatMap(p => inkOf(p, CARD_OUTLINE, CARD_INK)).length);
    }
    for (const t of card.findAll(n => host(n) && (n.props.testID === 'order-card-count' || n.props.testID === 'order-card-score'))) expect(t.props.style.color).toBe(CARD_TEXT);
    // Planted fault: an outline in the starfruit's own green (#BBD655, 1.5:1 on the card) fails the 3:1 check in the loop.
  });
});

/**
 * order p1.23 review: the star as CardFruit draws it. Each view it renders is read back into the shape it draws: a
 * triangle view (no content, a coloured bottom border and clear side borders) into its three corners, turned about the
 * box's middle; a box view into its rounded box. Sizes in points; `k` points a unit.
 */
type Drawn = { colour: string; part: PicturePart; style: Record<string, unknown> };
function drawnParts(root: ReactTestInstance, k: number): Drawn[] {
  const picture = root.findAll(n => host(n) && n.props.testID === 'order-card-fruit-starfruit')[0];
  return picture.findAll(n => host(n) && n !== picture).map(n => {
    const st = n.props.style, turn = Number(/^(-?[\d.e-]+)deg$/.exec(st.transform[0].rotate)![1]);
    if (st.backgroundColor !== undefined) {
      return { colour: st.backgroundColor, style: st, part: { x: (st.left + st.width / 2) / k, y: (st.top + st.height / 2) / k, w: st.width / k, h: st.height / k, r: st.borderRadius / k, turn, fill: st.backgroundColor } as PictureBox };
    }
    const L = st.borderLeftWidth + st.borderRightWidth, h = st.borderBottomWidth, cx = st.left + L / 2, cy = st.top + h / 2, a = (turn * Math.PI) / 180;
    const at = (x: number, y: number) => [(cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a)) / k, (cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)) / k] as const;
    const points = [at(st.left, st.top + h), at(st.left + L, st.top + h), at(st.left + st.borderLeftWidth, st.top)] as const;
    return { colour: st.borderBottomColor, style: st, part: { points, fill: st.borderBottomColor } as PictureTriangle };
  });
}
async function drawFruit(size: number, scale: number | undefined) {
  win.scale = scale;
  await act(async () => { root = TestRenderer.create(<CardFruit kind="starfruit" size={size}/>); });
  return root!.root;
}
const STAR = pictureParts(CARD_PICTURES.starfruit), STAR_TRIANGLES = STAR.filter(isTriangle);
/** The farthest any drawn corner may be from its triangle's: one device pixel, from rounding each border. */
const near = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('the card star as CardFruit draws it (order p1.23 review)', () => {
  afterEach(() => { win.scale = undefined; win.fontScale = 1; });

  it.each([[40, 2], [24, 3], [56, 2], [40, 1]])('at %s pt on a %sx screen: each triangle is a contentless view of clear side borders and a coloured bottom, its corners on the triangle\'s, every border whole pixels', async (size, scale) => {
    const k = size / CARD_UNITS, drawn = drawnParts(await drawFruit(size, scale), k), triangles = drawn.filter(d => isTriangle(d.part));
    // The five triangles of the star in ink (under) and in the starfruit's colour (on top).
    const fills = triangles.filter(d => d.colour === FRUIT_COLOURS.starfruit), inks = triangles.filter(d => d.colour === CARD_INK);
    expect(fills).toHaveLength(5);
    expect(inks).toHaveLength(5);
    expect(triangles).toHaveLength(10);
    for (const d of triangles) {
      const st = d.style;
      expect(st, 'a triangle view').toMatchObject({ position: 'absolute', width: 0, height: 0, borderStyle: 'solid', borderTopWidth: 0, borderLeftColor: 'transparent', borderRightColor: 'transparent' });
      for (const w of [st.borderBottomWidth, st.borderLeftWidth, st.borderRightWidth] as number[]) expect(Math.abs(w * scale - Math.round(w * scale)), 'whole device pixels').toBeLessThan(1e-9);
    }
    STAR_TRIANGLES.forEach((t, i) => {
      const d = fills[i].part as PictureTriangle, v = triangleView(t);
      // Each border is the triangle view's, scaled and rounded to whole pixels.
      expect(fills[i].style).toMatchObject({ borderBottomWidth: toDevicePixels(v.height * k, scale), borderLeftWidth: toDevicePixels(v.left * k, scale), borderRightWidth: toDevicePixels(v.right * k, scale) });
      for (const p of t.points) expect(Math.min(...d.points.map(q => near(q, p))) * k, `${size} pt: corner ${JSON.stringify(p)}, in points`).toBeLessThanOrEqual(1 / scale + 1e-9);
    });
    // Planted faults: the left border drawn in the colour (not clear) fails the view's match; the border widths
    // without `k` fail at 24 and 56 pt; the widths unrounded fail the whole-pixel check on the 3x screen.
  });

  it('at text size 1.3 the card\'s star keeps its 40 pt picture and its corners', async () => {
    win.fontScale = 1.3; win.scale = 3;
    const f = orderFraming(393, 852, { top: 59, bottom: 34 }, 1.3, true);
    await act(async () => { root = TestRenderer.create(<OrderCard frame={f} parts={LARGEST_ORDERS[1].parts} score={12} rio={{ cheering: false, lift: 0 }}/>); });
    const picture = root!.root.findAll(n => host(n) && n.props.testID === 'order-card-fruit-starfruit')[0];
    expect(picture.props.style).toMatchObject({ width: CARD.picture, height: CARD.picture });
    const k = CARD.picture / CARD_UNITS, fills = drawnParts(root!.root, k).filter(d => isTriangle(d.part) && d.colour === FRUIT_COLOURS.starfruit);
    expect(fills).toHaveLength(5);
    STAR_TRIANGLES.forEach((t, i) => { for (const p of t.points) expect(Math.min(...(fills[i].part as PictureTriangle).points.map(q => near(q, p))) * k).toBeLessThanOrEqual(1 / 3 + 1e-9); });
  });
});

describe('a screen that reports no pixel scale (order p1.23 review)', () => {
  afterEach(() => { win.scale = undefined; });
  /** The card's star triangles' placings and border widths, drawn by OrderCard with the window reporting `scale`. */
  async function starStyles(scale: number | undefined) {
    win.scale = scale;
    const f = orderFraming(393, 852, { top: 59, bottom: 34 }, 1, true);
    await act(async () => { root = TestRenderer.create(<OrderCard frame={f} parts={LARGEST_ORDERS[1].parts} score={12} rio={{ cheering: false, lift: 0 }}/>); });
    const out = drawnParts(root!.root, CARD.picture / CARD_UNITS).filter(d => isTriangle(d.part)).map(d => [d.style.left, d.style.top, d.style.borderBottomWidth, d.style.borderLeftWidth, d.style.borderRightWidth] as number[]);
    act(() => root?.unmount()); root = undefined;
    return out;
  }
  it.each([[0], [undefined], [-2], [Number.NaN], [Number.POSITIVE_INFINITY]])('with a scale of %s the star draws as at 1x: every placing and border finite and the same', async scale => {
    const one = await starStyles(1), got = await starStyles(scale);
    expect(got).toHaveLength(10);
    for (const v of got.flat()) expect(Number.isFinite(v), `${scale}: ${v}`).toBe(true);
    expect(got).toEqual(one);
    // Planted fault: toDevicePixels without its guard (rounding at the scale as given) draws NaN at scale 0 and with
    // no scale: fails the finite check.
  });
});

describe('the star\'s ink (order p1.23 review)', () => {
  /** Whether any of `parts` covers (x, y), each as drawn (grown by nothing). */
  const covers = (parts: readonly PicturePart[], x: number, y: number) => parts.some(q => partCovers(q, 0, x, y));
  it('each triangle\'s ink is its shape grown by the outline all round: a band along every side and a round at every corner', () => {
    let checked = 0, wrong = 0;
    for (const t of STAR_TRIANGLES) {
      const ink = inkOf(t, CARD_OUTLINE, CARD_INK), xs = t.points.map(p => p[0]), ys = t.points.map(p => p[1]);
      expect(ink.every(q => q.fill === CARD_INK)).toBe(true);
      for (let x = Math.min(...xs) - 3.05; x <= Math.max(...xs) + 3; x += 0.1) for (let y = Math.min(...ys) - 3.05; y <= Math.max(...ys) + 3; y += 0.1) {
        checked++;
        if (covers(ink, x, y) !== partCovers(t, CARD_OUTLINE, x, y)) wrong++;
      }
    }
    expect(checked).toBeGreaterThan(20000);
    expect(wrong, 'points where the ink and the triangle grown by the outline differ').toBe(0);
    // Planted fault: the side bands `grow` wide (not 2 × grow) leave the outline half as thick along each side: fails.
  });

  it('round the whole star the ink is an even band the outline wide, following its straight edges and its points', () => {
    const ink = STAR.flatMap(q => inkOf(q, CARD_OUTLINE, CARD_INK));
    const [mx, my] = starRim().middle;
    let least = Infinity, most = 0;
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * 2 * Math.PI, dx = Math.sin(a), dy = -Math.cos(a);
      const edge = (parts: readonly PicturePart[]) => { let lo = 0, hi = CARD_UNITS; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (covers(parts, mx + dx * m, my + dy * m)) lo = m; else hi = m; } return { x: mx + dx * lo, y: my + dy * lo }; };
      const outer = edge(ink);
      // How far the ink's outer edge lies from the star: its distance to the nearest point the star covers.
      let lo = 0, hi = 4;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (STAR.some(q => partCovers(q, m, outer.x, outer.y))) hi = m; else lo = m; }
      least = Math.min(least, hi); most = Math.max(most, hi);
    }
    expect(least, 'the thinnest the outline gets').toBeGreaterThanOrEqual(CARD_OUTLINE - 0.02);
    expect(most, 'the thickest the outline gets').toBeLessThanOrEqual(CARD_OUTLINE + 0.02);
    // Planted fault: no round at the corners leaves the ink at each tip thinner (a notch): fails the first check.
  });

  it('the ink CardFruit draws is inkOf\'s ink in shape, not only in count', async () => {
    const drawn = drawnParts(await drawFruit(40, 3), 1).filter(d => d.colour === CARD_INK).map(d => d.part);
    const want = STAR.flatMap(q => inkOf(q, CARD_OUTLINE, CARD_INK));
    expect(drawn).toHaveLength(want.length);
    // Every point well clear (a third of a point, one 3x pixel) of the wanted ink's edge is ink in both or in neither.
    const offs = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [Math.cos((i * Math.PI) / 4) / 3, Math.sin((i * Math.PI) / 4) / 3]);
    let checked = 0, wrong = 0;
    for (let x = -2.9; x <= CARD_UNITS + 3; x += 0.2) for (let y = -2.9; y <= CARD_UNITS + 3; y += 0.2) {
      const v = covers(want, x, y);
      if (offs.some(([dx, dy]) => covers(want, x + dx, y + dy) !== v)) continue;
      checked++;
      if (covers(drawn, x, y) !== v) wrong++;
    }
    expect(checked).toBeGreaterThan(30000);
    expect(wrong, 'points the drawn ink gets wrong').toBe(0);
    // Planted fault: CardFruit drawing each part's ink half as thick (inkOf with CARD_OUTLINE / 2) fails here.
  });
});
