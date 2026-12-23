/**
 * Amendment 2, #463: the board's touch and screen-reader label, as the mounted flying board hands it to its touch
 * surface (play/Board.tsx -> FlightSurface `label`). Where the mode rides it says Tavi; with RIDE_LOOK empty, and in
 * World 2 at the look checkpoint, it is today's glider label, word for word.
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
const { FLIGHT_3D, RIDE_LOOK } = await import('../src/arcade/games/fruit-bat-flight/play/switch');

const shipped = { flight: [...FLIGHT_3D], ride: [...RIDE_LOOK] };
const flight = FLIGHT_3D as Set<string>, ride = RIDE_LOOK as Set<string>;
function modes(f: readonly string[], r: readonly string[]) {
  flight.clear();
  ride.clear();
  for (const m of f) flight.add(m);
  for (const m of r) ride.add(m);
}

// Today's labels, and the ride's, written out.
const GLIDER = 'Fruit Bat Flight. Double-tap to lift the glider through the openings.';
const GLIDER_ENDLESS = 'Fruit Bat Flight, Endless. Double-tap to lift the glider.';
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
  modes(shipped.flight, shipped.ride);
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
  it('with RIDE_LOOK empty is today\'s glider label in World 1 and Endless', async () => {
    modes(['w1', 'endless'], []);
    expect(await label('w1-1')).toBe(GLIDER);
    expect(await label('w1-8')).toBe(GLIDER);
    expect(await label('endless')).toBe(GLIDER_ENDLESS);
  });

  it('at the look checkpoint says Tavi in World 1 and Endless, and keeps today\'s in World 2', async () => {
    modes(['w1', 'endless'], ['w1', 'endless']);
    expect(await label('w1-1')).toBe(TAVI);
    expect(await label('w1-8')).toBe(TAVI);
    expect(await label('endless')).toBe(TAVI_ENDLESS);
    expect(await label('w2-1')).toBe(GLIDER);
  });

  it('follows each mode\'s own id: Endless can ride while World 1 keeps the glider', async () => {
    modes(['w1', 'endless'], ['endless']);
    expect(await label('w1-1')).toBe(GLIDER);
    expect(await label('endless')).toBe(TAVI_ENDLESS);
  });
});
