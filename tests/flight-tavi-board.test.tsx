/**
 * p2.09 (issue #193): Tavi on the 3D board as React mounts it. The GL surface and the 3D stage are
 * stand-ins that record what the board asks of them; the flight is real. His cheer plays its sound,
 * `flight3d-cheer`, through the board's own sound path; the Islander flies the glider their saved
 * outfit opens; Endless cheers past the best it was given, and not without one.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlightView } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import type { FlightSurfaceProps } from '../src/arcade/games/fruit-bat-flight/play/touchSurface';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { wantsTap } from './helpers/flight';

const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean },
  view: null as null | FlightView,
  stages: [] as { glider: unknown; cheers: string[] }[],
  surface: [] as FlightSurfaceProps[],
  clock: 0,
}));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }), Platform: { OS: 'ios' } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', Copy: 'Copy' }));
vi.mock('../src/islander/active', () => ({ useActiveIslanderLook: () => 'look' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({
  GLStage: (p: { onFrame: GLFrame; active: boolean }) => {
    runtime.gl = p;
    return null;
  },
}));
vi.mock('../src/arcade/games/fruit-bat-flight/play/scene', () => ({
  FlightStage: class {
    record = { glider: undefined as unknown, cheers: [] as string[] };
    constructor(o: { gliderDesign?: unknown }) {
      this.record.glider = o.gliderDesign;
      runtime.stages.push(this.record);
    }
    setClearTop() {}
    update(v: FlightView, _dt: number, _w: number, _h: number, _r: boolean, _a: unknown, _m: unknown, cheers: readonly string[] = []) {
      runtime.view = v;
      this.record.cheers.push(...cheers);
    }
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
const { FLIGHT_GLIDERS } = await import('../src/arcade/games/fruit-bat-flight/three/gliders');

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(runtime, { gl: null, view: null, stages: [], surface: [], clock: 0 });
  vi.spyOn(performance, 'now').mockImplementation(() => (runtime.clock += 16));
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Partial<React.ComponentProps<typeof FlightBoard3D>>;
async function mount(p: Props) {
  const base = { level: W11, seed: 3, helper: false, active: true, onResult: () => {}, onTone: () => {}, width: 390, height: 844 };
  await act(async () => { tree = create(<FlightBoard3D {...base} {...p} />); });
}
const surface = () => runtime.surface[runtime.surface.length - 1];
/** Flies with the careful pilot for up to `seconds`, or until the engine has a result. */
async function fly(seconds: number) {
  for (let i = 0; i < seconds / FRAME && !(runtime.view && ['over', 'cleared', 'stopped'].includes(runtime.view.phase)); i++) {
    const v = runtime.view;
    if (v && (v.phase === 'start' || v.phase === 'hover' || (v.phase === 'fly' && wantsTap(v)))) await act(async () => surface().tap());
    const gl = runtime.gl!;
    await act(async () => gl.onFrame({} as never, 390, 844, FRAME));
  }
}

describe('Tavi on the board', () => {
  it('plays his cheer sound through the board\'s sound path at ten trees and the last tree, and the stage hears each cheer', async () => {
    const tones: string[] = [];
    await mount({ onTone: (tone) => tones.push(tone) });
    await fly(120);
    expect(runtime.view!.phase).toBe('cleared');
    expect(tones.filter(t => t === 'flight3d-cheer')).toHaveLength(2);
    expect(runtime.stages[0].cheers).toEqual(['ten-trees', 'last-tree']);
  });

  it('cheers in Endless past the best it was given, and never without one', async () => {
    await mount({ level: 'endless', best: 4 });
    await fly(40);
    expect(runtime.stages[0].cheers).toContain('own-best');
    await act(async () => tree!.unmount());
    tree = undefined;
    runtime.stages = [];
    runtime.view = null;
    await mount({ level: 'endless', best: null });
    await fly(40);
    expect(runtime.stages[0].cheers).not.toContain('own-best');
    expect(runtime.stages[0].cheers).toContain('ten-trees');
  });

  it('gives the Islander the glider their saved outfit opens, and the woven leaf with none', async () => {
    for (const outfit of ['island', 'sunhat', 'explorer', 'starlight'] as const) {
      runtime.stages = [];
      await mount({ outfit });
      expect(runtime.stages[0].glider).toBe(FLIGHT_GLIDERS[outfit]);
      await act(async () => tree!.unmount());
      tree = undefined;
    }
    runtime.stages = [];
    await mount({});
    expect(runtime.stages[0].glider).toBe(FLIGHT_GLIDERS.island);
  });
});
