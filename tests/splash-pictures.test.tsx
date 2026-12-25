/**
 * splash p1.18 (issue #486): Fruit Splash's still pictures keep the Islander's face in view and keep the fruit easy to see.
 *
 * - **The face.** In the pair picture (level card, map, Pause, closet) and the shelf and Home icon, the child's Islander
 *   stands where the picture puts them, and their whole face clears the basket, Flip, the tossed fruit and the sparkles,
 *   inside the picture and inside the medallion's ring, in both poses (holding the basket, and cheering).
 * - **What each shows.** Flip tosses a fruit in every picture; the result's basket holds two fruit halves, skin side up.
 *   The fruit are the round's own skins.
 * - **Colour.** Every fruit's outline keeps at least 3:1 against everything drawn behind it (the medallion and shelf tile,
 *   the Home icon's cream, the waves, foam and sand, Flip, every part of the basket, the other fruit, halves and leaves),
 *   and every part the basket draws, fill or stroke, is at least 15 CIEDE2000 from every fruit's skin and the puffer
 *   fish's colour (the bar #556 and #562 set for the 3D basket), for each of the four baskets. No picture draws a cut
 *   face, so the fruit's flesh is not behind or beside the basket here; its distance is logged for the record. The parts are read from the drawn picture itself, so every part a child sees,
 *   however small, is measured; nothing is filtered by angle. No picture draws a puffer fish, so its outline bar has
 *   nothing to measure here (the 3D lagoon's own test measures it).
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outfitIds } from '../src/arcade/progress';
import { allArcadeGames } from '../src/arcade/registry';
import { INSIDE_COLOURS, SKINS } from '../src/arcade/games/fruit-splash/three/pieces';
import {
  ALONE_FRUIT, PAIR_BASKET, PAIR_FRUIT, PAIR_ISLANDER, PICTURE_FLIP, PICTURE_FRUIT, PICTURE_INK, PICTURE_LEAF, SplashCompanionArt, SplashShelfArt,
} from '../src/arcade/games/fruit-splash/play/pictures';
import { resolvePose } from '../src/islander/rig/poses';
import { apart, contrast, rgb } from './helpers/crossing-colour';

beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(() => { vi.unstubAllGlobals(); });

vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios } }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Circle: 'Circle', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Rect: 'Rect' }));
vi.mock('../src/islander/rig/Islander', () => ({ Islander: 'Islander' }));

/** The bars the brief sets, as literals. */
const BAR = { outline: 3, apart: 15 } as const;
/** The medallion's own surface for Fruit Splash (src/arcade/Art.tsx), the shelf tile's (the game's surface) and the Home icon's cream. */
const MEDALLION = '#D8EFEA', ICON_CREAM = '#FFF9E9';
/** The waves, foam and sand the pictures draw (pictures.tsx). */
const SCENERY = ['#3E9FB8', '#E6F6F8', '#EBD7A8'];
/** The puffer fish's body (three/pieces.ts): nothing on the basket may read as one either. */
const PUFFER = '#6F8FA6';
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
const svgs = (tree: ReactTestInstance) => tree.findAll(n => String(n.type) === 'Svg' && n.props.viewBox === '0 0 120 120');
const groups = (tree: ReactTestInstance, id: string) => tree.findAll(n => String(n.type) === 'G' && typeof n.props.testID === 'string' && n.props.testID.startsWith(id));

/** Every drawn thing that could cover the face, as a box in the picture's units. */
function shapes(tree: ReactTestInstance): { what: string; box: Box }[] {
  const out: { what: string; box: Box }[] = [];
  for (const g of groups(tree, 'splash-fruit-art')) {
    const c = g.findAll(n => String(n.type) === 'Circle')[0];
    // The leaf stands up to 0.9 of its radius over the fruit.
    out.push({ what: 'fruit', box: { x0: c.props.cx - c.props.r, y0: c.props.cy - 1.9 * c.props.r, x1: c.props.cx + c.props.r, y1: c.props.cy + c.props.r } });
  }
  for (const g of groups(tree, 'splash-basket-art-')) {
    // The pair's basket: its handle arches 0.45 of its width over the mouth, its sides go 0.56 of it down.
    const { x, y, w } = PAIR_BASKET;
    expect(g.findAll(n => String(n.type) === 'Rect')[0].props.x).toBeCloseTo(x - w / 2 - 1);
    out.push({ what: 'basket', box: { x0: x - w / 2 - 1, y0: y - 0.45 * w - 2, x1: x + w / 2 + 1, y1: y + 0.56 * w } });
  }
  for (const g of groups(tree, 'splash-flip-art')) {
    const [, x, y, k] = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(g.props.transform)!.map(Number);
    // Flip and his waves span x −28…28 and y −25…14 in his own units.
    out.push({ what: 'Flip', box: { x0: x - 28 * k, y0: y - 25 * k, x1: x + 28 * k, y1: y + 14 * k } });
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
    ...outfitIds.flatMap(outfit => [false, true].map(happy => ({ name: `pair, ${outfit}${happy ? ', happy' : ''}`, node: <SplashCompanionArt size={100} outfit={outfit} happy={happy} alone={false}/> }))),
    { name: 'shelf and Home icon', node: <SplashShelfArt size={100}/> },
  ];
  it.each(cases)('$name: the whole face clears the basket, Flip and the tossed fruit, inside the picture and the medallion', async ({ node }) => {
    const root = await draw(node), tree = root.root, face = faceBox(tree, 100), drawn = shapes(tree);
    expect(drawn.map(s => s.what).sort()).toEqual(['Flip', 'basket', 'fruit']);
    for (const s of drawn) expect(meets(face, s.box), `${s.what} covers the face`).toBe(false);
    expect([face.x0 >= 0, face.y0 >= 0, face.x1 <= UNITS, face.y1 <= UNITS]).toEqual([true, true, true, true]);
    // The medallion draws the picture at 0.84 of its ring, centred: every corner of the face sits inside the ring.
    const ring = UNITS / 0.84 / 2;
    for (const [x, y] of [[face.x0, face.y0], [face.x1, face.y0], [face.x0, face.y1], [face.x1, face.y1]]) expect(Math.hypot(x - 60, y - 60)).toBeLessThan(ring);
    // The tossed fruit stands at least 4 units clear of the face, and inside the ring too.
    const fruit = drawn.find(s => s.what === 'fruit')!.box;
    expect(fruit.x0 - face.x1).toBeGreaterThanOrEqual(4);
    expect(Math.hypot(PAIR_FRUIT.x - 60, PAIR_FRUIT.y - 60) + PAIR_FRUIT.r).toBeLessThan(ring);
    console.log(`face clear: nearest the face is ${Math.min(...drawn.map(s => Math.max(s.box.x0 - face.x1, face.x0 - s.box.x1, s.box.y0 - face.y1, face.y0 - s.box.y1))).toFixed(1)} units away (of ${UNITS})`);
    await act(async () => root.unmount());
  });

  it('the Islander stands where the picture says, at its stated size; planted fault: a fruit tossed over the face would meet it', async () => {
    const root = await draw(<SplashCompanionArt size={100} outfit="island" happy={false} alone={false}/>), tree = root.root;
    const islander = tree.findAll(n => String(n.type) === 'Islander')[0];
    expect(islander.parent!.props.style).toMatchObject({ left: PAIR_ISLANDER.left * 100, top: PAIR_ISLANDER.top * 100 });
    expect(islander.props.size).toBe(PAIR_ISLANDER.tall * 100);
    const face = faceBox(tree, 100), mid = { x: (face.x0 + face.x1) / 2, y: (face.y0 + face.y1) / 2 };
    expect(meets(face, { x0: mid.x - PAIR_FRUIT.r, y0: mid.y - PAIR_FRUIT.r, x1: mid.x + PAIR_FRUIT.r, y1: mid.y + PAIR_FRUIT.r })).toBe(true);
    await act(async () => root.unmount());
  });
});

describe('what each picture shows', () => {
  it.each(outfitIds)('basket %s: Flip tosses a fruit in both pictures, and the result\'s basket holds two halves', async outfit => {
    for (const alone of [false, true]) {
      const root = await draw(<SplashCompanionArt size={100} outfit={outfit} happy={false} alone={alone}/>), tree = root.root;
      expect(groups(tree, 'splash-fruit-art'), `alone ${alone}`).toHaveLength(1);
      expect(groups(tree, 'splash-half-art'), `alone ${alone}`).toHaveLength(alone ? 2 : 0);
      const fruit = groups(tree, 'splash-fruit-art')[0].findAll(n => String(n.type) === 'Circle')[0].props;
      expect([fruit.cx, fruit.cy, fruit.r]).toEqual(alone ? [ALONE_FRUIT.x, ALONE_FRUIT.y, ALONE_FRUIT.r] : [PAIR_FRUIT.x, PAIR_FRUIT.y, PAIR_FRUIT.r]);
      await act(async () => root.unmount());
    }
  });

  it('the fruit are the round\'s own skins', () => {
    expect([...PICTURE_FRUIT]).toEqual([...SKINS]);
  });
});

describe('the fruit stay easy to see in the pictures', () => {
  const splash = allArcadeGames.find(g => g.id === 'fruit-splash')!;
  const fruitColours = [...new Set([...SKINS, ...PICTURE_FRUIT, PUFFER])];
  const coloursOf = (g: ReactTestInstance) => [...new Set(g.findAll(n => true).flatMap(n => [n.props.fill, n.props.stroke]).filter((c): c is string => typeof c === 'string' && c !== 'none'))];

  it.each(outfitIds)('basket %s: every fruit outline at least 3:1 against what is behind it; every basket part at least 15 CIEDE2000 from every fruit', async outfit => {
    let leastContrast = Infinity, contrastAt = '', leastApart = Infinity, apartAt = '', leastFlesh = Infinity;
    for (const alone of [false, true]) {
      const root = await draw(<SplashCompanionArt size={100} outfit={outfit} happy={false} alone={alone}/>), tree = root.root;
      const basket = groups(tree, `splash-basket-art-${outfit}`)[0];
      const parts = coloursOf(basket).filter(c => c !== PICTURE_INK);
      const fruit = [...groups(tree, 'splash-fruit-art'), ...groups(tree, 'splash-half-art')];
      for (const f of fruit) for (const shape of f.findAll(n => String(n.type) === 'Circle' || (String(n.type) === 'Path' && n.props.fill !== PICTURE_LEAF))) expect(shape.props.stroke, 'fruit outline').toBe(PICTURE_INK);
      // Behind a fruit's outline: the tile, the scenery, Flip, the basket, and the other fruit, halves and leaves.
      const behind = [MEDALLION, splash.surface, ICON_CREAM, ...SCENERY, ...Object.values(PICTURE_FLIP), ...parts, ...PICTURE_FRUIT, PICTURE_LEAF];
      for (const b of behind) {
        const c = contrast(rgb(PICTURE_INK), rgb(b));
        if (c < leastContrast) { leastContrast = c; contrastAt = b; }
      }
      for (const p of parts) for (const f of fruitColours) {
        const d = apart(rgb(p), rgb(f));
        if (d < leastApart) { leastApart = d; apartAt = `${p} vs ${f}`; }
      }
      for (const p of parts) for (const f of INSIDE_COLOURS) leastFlesh = Math.min(leastFlesh, apart(rgb(p), rgb(f)));
      expect(tree.findAll(n => INSIDE_COLOURS.includes(n.props.fill)), 'a cut face drawn').toEqual([]);
      expect(svgs(tree).length).toBeGreaterThan(0);
      await act(async () => root.unmount());
    }
    console.log(`picture basket ${outfit}: least outline contrast ${leastContrast.toFixed(2)}:1 (${contrastAt}); least CIEDE2000 from a fruit ${leastApart.toFixed(1)} (${apartAt}); from a fruit's flesh (not drawn) ${leastFlesh.toFixed(1)}`);
    expect(leastContrast).toBeGreaterThanOrEqual(BAR.outline);
    expect(leastApart).toBeGreaterThanOrEqual(BAR.apart);
  });

  it('planted faults: a mango-coloured rim, or a pale outline, would fail', () => {
    expect(apart(rgb('#F4C048'), rgb(SKINS[1]))).toBeLessThan(BAR.apart);
    expect(contrast(rgb('#B9C8C4'), rgb(MEDALLION))).toBeLessThan(BAR.outline);
  });
});
