/**
 * #462: the flying board hands the `RIDE_LOOK` switch to the forest, for World 1 and Endless. As shipped (off)
 * it asks for today's forest; on, for the raised one. Number Canopy's board never asks (it keeps today's look
 * until its own ticket). The forest itself is covered by tests/flight-raised-forest.test.ts.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const runtime = vi.hoisted(() => ({ ride: false, stages: [] as { world: string; raised: unknown; scenery: unknown }[] }));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }), Platform: { OS: 'ios' } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/Surface', () => ({ FlightSurface: () => null }));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', () => ({
  FlightStage: class {
    constructor(o: { world: string; raised?: unknown; scenery?: unknown }) {
      runtime.stages.push({ world: o.world, raised: o.raised, scenery: o.scenery });
    }
    setClearTop() {}
    update() {}
    render() {}
    dispose() {}
  },
}));
// The switch as shipped, with RIDE_LOOK read through the test's own value.
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal => {
  const real = await importOriginal<typeof import('../src/arcade/games/fruit-bat-flight/play/switch')>();
  return { ...real, get RIDE_LOOK() { return runtime.ride; } };
});

const { FlightBoard3D } = await import('../src/arcade/games/fruit-bat-flight/play/Board');
const { RIDE_LOOK: shipped } = await vi.importActual<typeof import('../src/arcade/games/fruit-bat-flight/play/switch')>('../src/arcade/games/fruit-bat-flight/play/switch');
const { flightLevel } = await import('../src/arcade/games/fruit-bat-flight/flight/levels');

let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  runtime.stages.length = 0;
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

async function stageFor(level: ReturnType<typeof flightLevel> | 'endless') {
  await act(async () => {
    tree = create(<FlightBoard3D level={level!} seed={0} helper={false} active onResult={() => {}} onTone={() => {}} width={390} height={844} />);
  });
  await act(async () => tree!.unmount());
  tree = undefined;
  return runtime.stages[runtime.stages.length - 1];
}

describe('the flying board and RIDE_LOOK', () => {
  it('asks for today\'s forest with the switch as shipped, and the raised forest with it on, in World 1 and Endless', async () => {
    for (const ride of [shipped, true]) {
      runtime.ride = ride;
      const w1 = await stageFor(flightLevel('w1-1'));
      const endless = await stageFor('endless');
      expect(w1).toMatchObject({ world: 'w1', raised: ride });
      expect(endless).toMatchObject({ world: 'w1', raised: ride });
    }
    expect(shipped).toBe(false);
  });

  it('Number Canopy\'s board never asks for the raised forest', () => {
    const source = readFileSync(new URL('../src/arcade/games/fruit-bat-flight/play/CanopyBoard.tsx', import.meta.url), 'utf8');
    expect(source).not.toMatch(/RIDE_LOOK|raised/);
  });
});
