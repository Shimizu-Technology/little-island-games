/**
 * Amendment 2, #463: the board's touch and screen-reader label, as the mounted flying board hands it to its touch
 * surface (play/Board.tsx -> FlightSurface `label`). Every world and Endless rides, so it says Tavi.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlightSurfaceProps } from '../src/arcade/games/fruit-bat-flight/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({ surface: [] as FlightSurfaceProps[] }));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }), Platform: { OS: 'ios' } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { lagoonMeasurement: false } } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (_p: { onFrame: GLFrame }) => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', () => ({
  FlightStage: class {
    setClearTop() {}
    update() {}
    render() {}
    dispose() {}
  },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/play/Surface', () => ({
  FlightSurface: (p: FlightSurfaceProps) => {
    runtime.surface.push(p);
    return null;
  },
}));

const { FlightBoard3D } = await import('../src/arcade/games/fruit-bat-flight/play/Board');
const { flightLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/levels');

// The ride's labels, written out.
const TAVI = 'Fruit Bat Flight. Double-tap to lift Tavi through the openings.';
const TAVI_ENDLESS = 'Fruit Bat Flight, Endless. Double-tap to lift Tavi.';

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  runtime.surface = [];
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

/** The label the mounted board hands its touch surface, for a level id or Endless. */
async function label(level: string) {
  runtime.surface = [];
  if (tree) await act(async () => tree!.unmount());
  const own = level === 'endless' ? 'endless' : flightLevel(level as never)!;
  await act(async () => {
    tree = create(<FlightBoard3D level={own} seed={0} helper={false} active onResult={() => {}} onTone={() => {}} width={390} height={844}/>);
  });
  expect(runtime.surface.length, level).toBeGreaterThan(0);
  return runtime.surface[runtime.surface.length - 1].label;
}

describe('the flying board\'s touch and screen-reader label', () => {
  it('says Tavi in every world and Endless', async () => {
    for (const w of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']) for (const n of [1, 8]) expect(await label(`${w}-${n}`)).toBe(TAVI);
    expect(await label('endless')).toBe(TAVI_ENDLESS);
  });
});
