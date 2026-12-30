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
import { CARD_BACKGROUND, CARD_FRUIT_COLOURS, CARD_INK, CARD_OUTLINE, CARD_PICTURES, CARD_TEXT, CARD_UNITS, inkOf, partCovers, pictureParts, type CardPicture, type PicturePart } from '../src/arcade/games/tall-order/play/cardLook';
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

/** Whether a point (in units) is inside a part grown by `grow` all round: a turned rounded box. */
const insidePart = (p: PicturePart, grow: number, x: number, y: number) => partCovers(p, grow, x, y);
/** A part's area, in square units. */
const areaOf = (p: PicturePart) => p.w * p.h;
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
    // The two green kinds the stand-in rounds mixed up differ by shape: the starfruit's lobes against the small oval.
    expect(Math.max(...shared['starfruit/lime'])).toBeLessThanOrEqual(0.7);
    // Planted fault: drawing the lime with the starfruit's slice, in the lime's colour, fails the first check in the loop.
  });
});

/**
 * How many points of a group's part edges lie inside the group but are not covered, 0.5 units all round, by the group's
 * other parts: where two parts meet edge to edge, the ink drawn beneath the group shows through as a seam.
 */
function seamsIn(group: readonly PicturePart[]): number {
  const around = (x: number, y: number, by: number, parts: readonly PicturePart[]) => [0, 1, 2, 3, 4, 5, 6, 7].every(k => parts.some(q => partCovers(q, 0, x + by * Math.cos((k * Math.PI) / 4), y + by * Math.sin((k * Math.PI) / 4))));
  let seams = 0;
  group.forEach((p, i) => {
    const others = group.filter((_, j) => j !== i);
    // The part's own edge, found every 3° round its middle by halving between a point it covers and one past it.
    for (let k = 0; k < 120; k++) {
      const dx = Math.cos((k * Math.PI) / 60), dy = Math.sin((k * Math.PI) / 60);
      let lo = 0, hi = Math.hypot(p.w, p.h);
      for (let n = 0; n < 30; n++) { const m = (lo + hi) / 2; if (partCovers(p, 0, p.x + dx * m, p.y + dy * m)) lo = m; else hi = m; }
      const x = p.x + dx * lo, y = p.y + dy * lo;
      // Only points well inside the group, 0.6 units all round: the group's own outline is meant to be inked.
      if (around(x, y, 0.6, group) && !around(x, y, 0.5, others)) seams++;
    }
  });
  return seams;
}

describe('the card\'s starfruit (order p1.27a)', () => {
  it('shows no seam inside any of its groups: every edge of a part inside a group lies well inside its other parts', () => {
    for (const group of CARD_PICTURES.starfruit) expect(seamsIn(group)).toBe(0);
    expect(pictureParts(CARD_PICTURES.starfruit).length).toBeGreaterThan(10);
    // Planted fault, checked here: two boxes meeting edge to edge show a seam along their shared edge.
    const fill = FRUIT_COLOURS.starfruit;
    expect(seamsIn([{ x: 15, y: 20, w: 10, h: 12, r: 0, turn: 0, fill }, { x: 25, y: 20, w: 10, h: 12, r: 0, turn: 0, fill }])).toBeGreaterThan(0);
  });
});

let root: TestRenderer.ReactTestRenderer | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; });
const host = (n: ReactTestInstance) => typeof n.type === 'string';
async function drawCard(frame: OrderFraming, parts: CardPart[], score = 12) {
  await act(async () => { root = TestRenderer.create(<OrderCard frame={frame} parts={parts} score={score} rio={{ cheering: false, lift: 0 }}/>); });
  return root!.root;
}

describe('CardFruit draws its drawing', () => {
  it('one rounded view per ink part and per fill part, in the drawing\'s order and colours, scaled to its size', async () => {
    for (const kind of FRUIT_KINDS) {
      await act(async () => { root = TestRenderer.create(<CardFruit kind={kind} size={80}/>); });
      const k = 80 / CARD_UNITS;
      const want = CARD_PICTURES[kind].flatMap(group => [...group.flatMap(p => inkOf(p, CARD_OUTLINE, CARD_INK)), ...group]);
      const views = root!.root.findByProps({ testID: `order-card-fruit-${kind}` }).findAll(n => host(n) && n.props.testID === undefined);
      expect(views.map(v => v.props.style.backgroundColor)).toEqual(want.map(p => p.fill));
      views.forEach((v, i) => {
        expect(v.props.style.width).toBeCloseTo(want[i].w * k, 6);
        expect(v.props.style.borderRadius).toBeCloseTo(want[i].r * k, 6);
      });
      act(() => root?.unmount()); root = undefined;
    }
  });
});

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
      // The ink drawn under each part of the picture (a grown box): every edge a
      // child sees is the ink.
      expect(colours.filter(c => c === CARD_INK).length, kind).toBe(pictureParts(CARD_PICTURES[kind]).flatMap(p => inkOf(p, CARD_OUTLINE, CARD_INK)).length);
    }
    for (const t of card.findAll(n => host(n) && (n.props.testID === 'order-card-count' || n.props.testID === 'order-card-score'))) expect(t.props.style.color).toBe(CARD_TEXT);
    // Planted fault: an outline in the starfruit's own green (#BBD655, 1.5:1 on the card) fails the 3:1 check in the loop.
  });
});
