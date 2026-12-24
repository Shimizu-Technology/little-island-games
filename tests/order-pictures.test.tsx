/**
 * order p1.14 (issue #510): Tall Order's still pictures keep the Islander's face in view and keep the fruit easy to see.
 *
 * - **The face.** In the pair picture (level card, map, Pause, closet) and the shelf and Home icon, the child's Islander
 *   stands where the picture puts them, and their whole face clears the short tower, the tray, Rio and the sparkles,
 *   inside the picture and inside the medallion's ring, in both poses (holding the tray, and cheering).
 * - **Colour.** Every fruit's outline keeps at least 3:1 against everything drawn behind it (the medallion, the shelf
 *   tile, the tray's every part, the fruit it nestles into), and every part the tray draws is at least 15 CIEDE2000 from
 *   every fruit colour (the bar #553 and #556 set for the 3D tray, to normal sight), for each of the four trays.
 *   The parts are read from the drawn picture itself, so every part a child sees is measured.
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outfitIds } from '../src/arcade/progress';
import { tallOrderGame } from '../src/arcade/games/tall-order/play/game';
import { FRUIT_COLOURS } from '../src/arcade/games/tall-order/three/pieces';
import { OrderCompanionArt, OrderShelfArt, PAIR_ISLANDER, PICTURE_FRUIT, PICTURE_INK } from '../src/arcade/games/tall-order/play/pictures';
import { resolvePose } from '../src/islander/rig/poses';
import { apart, contrast, rgb } from './helpers/crossing-colour';

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(() => { vi.unstubAllGlobals(); });

vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios } }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Rect: 'Rect' }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander' }));

/** The medallion's own surface for Tall Order (src/arcade/Art.tsx), and the shelf tile's (the game's surface). */
const MEDALLION = '#FCE9C4';
/** The picture's own drawing units: 120 across. */
const UNITS = 120;
/** The Islander's face around the head joint, in the rig's units: the head's whole outline (Islander.tsx `headPath`). */
const FACE = { left: 29.4, right: 29.4, up: 28, down: 27.6 } as const;

type Box = { x0: number; y0: number; x1: number; y1: number };
const meets = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

async function draw(node: React.ReactElement) {
  let root: TestRenderer.ReactTestRenderer | undefined;
  await act(async () => { root = TestRenderer.create(node); });
  return root!;
}
const svgOf = (tree: ReactTestInstance) => tree.findAll(n => String(n.type) === 'Svg' && n.props.viewBox === '0 0 120 120')[0];

/** Every drawn shape of the picture's own SVG as a box in its units (circles, ellipses and rects; Rio's paths by their group). */
function shapes(svg: ReactTestInstance): { what: string; box: Box }[] {
  const out: { what: string; box: Box }[] = [];
  for (const c of svg.findAll(n => String(n.type) === 'Circle' && PICTURE_FRUIT.includes(n.props.fill))) out.push({ what: `fruit ${c.props.fill}`, box: { x0: c.props.cx - c.props.r, y0: c.props.cy - c.props.r, x1: c.props.cx + c.props.r, y1: c.props.cy + c.props.r } });
  for (const tray of svg.findAll(n => typeof n.props.testID === 'string' && n.props.testID.startsWith('order-tray-art-') && String(n.type) === 'G')) {
    const rects = tray.findAll(n => String(n.type) === 'Rect');
    out.push({ what: 'tray', box: { x0: Math.min(...rects.map(r => r.props.x)), y0: Math.min(...rects.map(r => r.props.y)), x1: Math.max(...rects.map(r => r.props.x + r.props.width)), y1: Math.max(...rects.map(r => r.props.y + r.props.height)) } });
  }
  for (const rio of svg.findAll(n => n.props.testID === 'order-rio-art' && String(n.type) === 'G')) {
    const [, x, y, k] = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(rio.props.transform)!.map(Number);
    // Rio and the rock span x −13…16 and y −29…6 in Rio's own units.
    out.push({ what: 'Rio', box: { x0: x - 13 * k, y0: y - 29 * k, x1: x + 16 * k, y1: y + 6 * k } });
  }
  return out;
}

/** The Islander's face box in the picture's units, from where the picture stands them and their pose's head. */
function faceBox(tree: ReactTestInstance, size: number): Box {
  const islander = tree.findAll(n => String(n.type) === 'Islander')[0];
  const at = islander.parent!.props.style as { left: number; top: number };
  const k = (islander.props.size / 132) * (UNITS / size), [hx, hy] = resolvePose('front', islander.props.pose).joints.head;
  const x = (at.left / size) * UNITS + hx * k, y = (at.top / size) * UNITS + hy * k;
  return { x0: x - FACE.left * k, y0: y - FACE.up * k, x1: x + FACE.right * k, y1: y + FACE.down * k };
}

describe('the Islander\'s face stays in view', () => {
  const cases = [
    ...outfitIds.flatMap(outfit => [false, true].map(happy => ({ name: `pair, ${outfit}${happy ? ', happy' : ''}`, node: <OrderCompanionArt size={100} outfit={outfit} happy={happy} alone={false}/> }))),
    { name: 'shelf and Home icon', node: <OrderShelfArt size={100}/> },
  ];
  it.each(cases)('$name: the whole face clears the tower, the tray and Rio, inside the picture and the medallion', async ({ node }) => {
    const root = await draw(node), tree = root.root, face = faceBox(tree, 100);
    const drawn = shapes(svgOf(tree));
    expect(drawn.filter(s => s.what.startsWith('fruit'))).toHaveLength(3);
    expect(drawn.map(s => s.what)).toEqual(expect.arrayContaining(['tray', 'Rio']));
    for (const s of drawn) expect(meets(face, s.box), `${s.what} covers the face`).toBe(false);
    expect([face.x0 >= 0, face.y0 >= 0, face.x1 <= UNITS, face.y1 <= UNITS]).toEqual([true, true, true, true]);
    // The medallion draws the picture at 0.84 of its ring, centred: every corner of the face sits inside the ring.
    const ring = UNITS / 0.84 / 2;
    for (const [x, y] of [[face.x0, face.y0], [face.x1, face.y0], [face.x0, face.y1], [face.x1, face.y1]]) expect(Math.hypot(x - 60, y - 60)).toBeLessThan(ring);
    // The tower's nearest fruit stands at least 4 units clear of the face.
    const fruit = drawn.filter(s => s.what.startsWith('fruit'));
    expect(face.x0 - Math.max(...fruit.map(f => f.box.x1))).toBeGreaterThanOrEqual(4);
    await act(async () => root.unmount());
  });

  it('the Islander stands where the picture says, at its stated size', async () => {
    const root = await draw(<OrderCompanionArt size={100} outfit="island" happy={false} alone={false}/>), tree = root.root;
    const islander = tree.findAll(n => String(n.type) === 'Islander')[0];
    expect(islander.parent!.props.style).toMatchObject({ left: PAIR_ISLANDER.left * 100, top: PAIR_ISLANDER.top * 100 });
    expect(islander.props.size).toBe(PAIR_ISLANDER.tall * 100);
    // Planted fault: the tower moved over the face (x 60) would meet it.
    const face = faceBox(tree, 100);
    expect(meets(face, { x0: 51.5, y0: 30, x1: 68.5, y1: 80 })).toBe(true);
    await act(async () => root.unmount());
  });
});

describe('the fruit stay easy to see in the pictures', () => {
  const fruitColours = [...new Set([...Object.values(FRUIT_COLOURS), ...PICTURE_FRUIT])];
  it.each(outfitIds)('tray %s: every fruit outline at least 3:1 against what is behind it; every tray part at least 15 CIEDE2000 from every fruit', async outfit => {
    let leastContrast = Infinity, leastApart = Infinity, leastAt = '';
    for (const alone of [false, true]) {
      const root = await draw(<OrderCompanionArt size={100} outfit={outfit} happy={false} alone={alone}/>), svg = svgOf(root.root);
      const tray = svg.findAll(n => n.props.testID === `order-tray-art-${outfit}` && String(n.type) === 'G')[0];
      const parts = [...new Set(tray.findAll(n => typeof n.props.fill === 'string' && n.props.fill !== 'none').map(n => n.props.fill as string))];
      const fruit = svg.findAll(n => String(n.type) === 'Circle' && PICTURE_FRUIT.includes(n.props.fill));
      expect(fruit.every(f => f.props.stroke === PICTURE_INK)).toBe(true);
      // Behind a fruit's outline: the medallion and the shelf tile, the tray it stands on, and the fruit it nestles into.
      const behind = [MEDALLION, tallOrderGame.surface, ...parts, ...PICTURE_FRUIT];
      for (const b of behind) leastContrast = Math.min(leastContrast, contrast(rgb(PICTURE_INK), rgb(b)));
      for (const p of parts) for (const f of fruitColours) {
        const d = apart(rgb(p), rgb(f));
        if (d < leastApart) { leastApart = d; leastAt = `${p} vs ${f}`; }
      }
      await act(async () => root.unmount());
    }
    console.log(`picture tray ${outfit}: least outline contrast ${leastContrast.toFixed(2)}:1; least CIEDE2000 from a fruit ${leastApart.toFixed(1)} (${leastAt})`);
    expect(leastContrast).toBeGreaterThanOrEqual(3);
    expect(leastApart).toBeGreaterThanOrEqual(15);
  });

  it('planted faults: a mango-coloured rim, or a pale outline, would fail', () => {
    expect(apart(rgb('#F2A040'), rgb(FRUIT_COLOURS.mango))).toBeLessThan(15);
    expect(contrast(rgb('#C9B9A0'), rgb(MEDALLION))).toBeLessThan(3);
  });
});
