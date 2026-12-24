/**
 * Amendment 2, #463: the pictures around the game (the level card, map and Pause sheet's "pair", and the result's
 * "alone", Art.tsx's companionArt) where the modes ride. They show the child's own Islander riding Tavi in the saddle
 * their outfit maps to (three/gliders.ts colours, play/drawing.ts `rideShapes`); the result shows Tavi in the saddle
 * beside the one Islander already there. So do the shelf and Home icon and the closet (#466;
 * tests/flight-saddles.test.tsx). The glider's pictures went with the glider (p1.13b).
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ View: 'View', Image: 'Image', Text: 'Text', StyleSheet: { create: (s: object) => s, flatten: (s: unknown) => s }, Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios } }));
vi.mock('react-native-svg', () => ({
  default: 'Svg', Circle: 'Circle', ClipPath: 'ClipPath', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G', Line: 'Line', LinearGradient: 'LinearGradient',
  Path: 'Path', Polygon: 'Polygon', RadialGradient: 'RadialGradient', Rect: 'Rect', Stop: 'Stop', Text: 'SvgText', Mask: 'Mask', Image: 'SvgImage',
}));

const { FlightCompanionArt } = await import('../src/arcade/games/fruit-bat-flight/play/pictures');
const { rideShapes, RIDE_BOX, RIDE_SEAT } = await import('../src/arcade/games/fruit-bat-flight/play/drawing');
const { FLIGHT_GLIDERS } = await import('../src/arcade/games/fruit-bat-flight/three/gliders');
const { arcadeShelfArt } = await import('../src/arcade/shelfArt');
const { closetCopy, closetTitle } = await import('../src/arcade/presentation');
const { arcadeGames } = await import('../src/arcade/registry');

const OUTFITS = ['island', 'sunhat', 'explorer', 'starlight'] as const;

let tree: ReactTestRenderer | undefined;
beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

/** The medallion's art at its smallest (the Pause sheet's 96 pt medallion, 0.84 of it) and at the card's. */
const SIZES = [81, 91];
async function draw(outfit: (typeof OUTFITS)[number], alone: boolean, size = 91) {
  if (tree) await act(async () => tree!.unmount());
  await act(async () => { tree = TestRenderer.create(<FlightCompanionArt size={size} outfit={outfit} happy={false} alone={alone}/>); });
  return tree!.root;
}
const ids = (root: ReactTestInstance) => root.findAll((n) => typeof n.props.testID === 'string').map((n) => n.props.testID as string);
const drawn = (root: ReactTestInstance) => root.findAll((n) => (n.type as unknown) === 'Path').map((n) => `${n.props.d}|${n.props.fill}|${n.props.stroke ?? ''}`);
const has = (root: ReactTestInstance, shapes: readonly { d: string; fill?: string; stroke?: string }[]) => {
  const all = new Set(drawn(root));
  return shapes.every((s) => all.has(`${s.d}|${s.fill ?? 'none'}|${s.stroke ?? ''}`));
};

{
  describe('the pictures', () => {
    it('shows the child\'s Islander riding Tavi in their outfit\'s saddle, never the glider', async () => {
      for (const outfit of OUTFITS) for (const size of SIZES) {
        const design = FLIGHT_GLIDERS[outfit], root = await draw(outfit, false, size);
        expect(ids(root), outfit).toEqual(expect.arrayContaining(['flight-ride-pair', `flight-ride-art-${outfit}`, 'flight-ride-islander']));
        expect(ids(root).some((id) => id.startsWith('flight-glider-art') || id === 'flight-hero-pair'), outfit).toBe(false);
        // Tavi and the saddle in this outfit's colours, drawn from the shared shapes.
        const { behind, front } = rideShapes(design);
        expect(has(root, [...behind, ...front]), outfit).toBe(true);
        expect(behind.some((s) => s.fill === design.weaveLight) && behind.some((s) => s.fill === design.bandA), outfit).toBe(true);
        // Readable at its smallest: the seated Islander stands over half the medallion's art.
        const width = root.findByProps({ testID: `flight-ride-art-${outfit}` }).props.style.width as number;
        expect((RIDE_SEAT.islander * width) / RIDE_BOX.width / size, `${outfit} at ${size}`).toBeGreaterThan(0.5);
      }
    });

    it('on the result, shows Tavi in the saddle beside the one Islander already there', async () => {
      for (const outfit of OUTFITS) {
        const root = await draw(outfit, true);
        expect(ids(root), outfit).toEqual(expect.arrayContaining(['flight-ride-alone', `flight-ride-tavi-${outfit}`]));
        expect(ids(root), outfit).not.toContain('flight-ride-islander');
        expect(root.findAll((n) => n.props.testID === 'flight-ride-islander' || (typeof n.type !== 'string' && (n.type as { displayName?: string; name?: string }).name === 'Islander')), outfit).toHaveLength(0);
        const { behind, front } = rideShapes(FLIGHT_GLIDERS[outfit]);
        expect(has(root, [...behind, ...front]), outfit).toBe(true);
      }
    });

    it('rides in the closet\'s name and words, and in the shelf and Home icon (#466)', () => {
      const game = arcadeGames.find((g) => g.id === 'fruit-bat-flight')!;
      expect(closetTitle(game)).toBe('Saddles');
      expect(closetCopy(game).verb).toBe('ride');
      const shelf = arcadeShelfArt('fruit-bat-flight', 64);
      expect((shelf as React.ReactElement<{ size: number }>).props).toEqual({ size: 64 });
      // At step 2 it is the ride, never the glider.
      if (shelf) {
        let shown: ReactTestRenderer | undefined;
        act(() => { shown = TestRenderer.create(shelf); });
        const root = shown!.root;
        expect(ids(root)).toEqual(expect.arrayContaining(['flight-shelf-ride', 'flight-ride-art-island', 'flight-ride-islander']));
        expect(ids(root).some((id) => id === 'flight-shelf-art' || id.startsWith('flight-glider-art'))).toBe(false);
        act(() => shown!.unmount());
      }
    });
  });
}
