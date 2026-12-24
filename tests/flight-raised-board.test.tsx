/**
 * #462 and #465: what the boards ask the stage for. Every stage draws the raised forest with the Islander riding Tavi
 * (play/scene.ts), so a board asks only for its world: every world's levels their own, Endless all six worlds in
 * turn, and Number Canopy Sunset Forest with the raised rings. No board asks for the forest or the ride itself. The
 * forest is covered by tests/flight-raised-forest.test.ts, Number Canopy's ride by tests/flight-ride-canopy.test.ts,
 * and every stage as drawn by tests/flight-one-look.test.ts.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';

const runtime = vi.hoisted(() => ({ stages: [] as { world: string; scenery: unknown; rings: unknown; asked: string[] }[], gl: [] as { onFrame: GLFrame }[] }));
vi.mock('react-native', () => {
  class Value {
    constructor(public value: number) {}
    setValue(v: number) { this.value = v; }
    stopAnimation() {}
    interpolate() { return this; }
  }
  class ValueXY {
    x = 0;
    y = 0;
    setValue() {}
    getTranslateTransform() { return []; }
  }
  return {
    View: 'View',
    Pressable: 'Pressable',
    Platform: { OS: 'ios' },
    Animated: { View: 'AnimatedView', Value, ValueXY, timing: () => ({ start() {} }) },
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
    AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(false), addEventListener: () => ({ remove() {} }), announceForAccessibility() {} },
  };
});
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ nativeDriver: true, useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame }) => {
    runtime.gl.push(p);
    return null;
  },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/play/Surface', () => ({ FlightSurface: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', async () => {
  const { flightView } = await import('../src/arcade/games/fruit-bat-flight/three/view');
  return {
    FlightStage: class {
      world = { currentView: flightView(390, 844) };
      constructor(o: { world: string; scenery?: unknown; rings?: unknown }) {
        runtime.stages.push({ world: o.world, scenery: o.scenery, rings: o.rings, asked: Object.keys(o).sort() });
      }
      setClearTop() {}
      setRings() {}
      update() {}
      render() {}
      dispose() {}
    },
  };
});

const { FlightBoard3D } = await import('../src/arcade/games/fruit-bat-flight/play/Board');
const { CanopyBoard3D } = await import('../src/arcade/games/fruit-bat-flight/play/CanopyBoard');
const { flightLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/levels');
const { canopyLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/canopy');
const { createRaisedRingsSlot } = await import('../src/arcade/games/fruit-bat-flight/three/rings');

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  runtime.stages.length = 0;
  runtime.gl.length = 0;
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactElement, frames = 0) {
  runtime.stages.length = 0;
  await act(async () => {
    tree = create(node);
  });
  // Whatever builds its forest on the first frame drawn (the lesson) builds it now.
  for (let i = 0; i < frames; i++) runtime.gl[runtime.gl.length - 1].onFrame({} as never, 330, 248, 1 / 60);
  await act(async () => tree!.unmount());
  tree = undefined;
  return runtime.stages[runtime.stages.length - 1];
}

const flightBoard = (level: ReturnType<typeof flightLevel> | 'endless') => (
  <FlightBoard3D level={level!} seed={0} helper={false} active onResult={() => {}} onTone={() => {}} width={390} height={844} />
);

describe('what the boards ask the stage for', () => {
  it('every world\'s levels ask for their own world, and Endless for all six in turn, and nothing else', async () => {
    for (const w of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const) {
      for (const n of [1, 8]) {
        const stage = await mount(flightBoard(flightLevel(`${w}-${n}`)));
        expect(stage, `${w}-${n}`).toMatchObject({ world: w, scenery: undefined });
        expect(stage.asked, `${w}-${n}`).toEqual(['atmosphere', 'gliderDesign', 'look', 'world']);
      }
    }
    const endless = await mount(flightBoard('endless'));
    expect(endless).toMatchObject({ world: 'w1', scenery: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] });
    expect(endless.asked).toEqual(['atmosphere', 'gliderDesign', 'look', 'scenery', 'world']);
  });

  it('Number Canopy\'s board asks for Sunset Forest and the raised rings', async () => {
    const stage = await mount(<CanopyBoard3D level={canopyLevel('learn-1')!} seed={1} helper={false} active onResult={() => {}} onTone={() => {}} width={390} height={844} />);
    expect(stage).toMatchObject({ world: 'w1', rings: createRaisedRingsSlot });
    expect(stage.asked).toEqual(['atmosphere', 'gliderDesign', 'look', 'rings', 'world']);
  });
});
