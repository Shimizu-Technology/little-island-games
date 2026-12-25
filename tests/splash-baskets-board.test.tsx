/**
 * splash p1.16 (issue #484): the real board hands its round's world the basket chosen in the Baskets closet (the
 * game's saved outfit id), so the 3D lagoon draws that design in play; with none chosen it draws the first basket.
 * The GL surface is a stand-in that runs the board's own frame loop, as tests/splash-board.test.tsx's does.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import type { Mesh, Scene } from 'three';
import { basketGeometry } from '../src/arcade/games/fruit-splash/three/pieces';
import { BASKET_DESIGNS } from '../src/arcade/games/fruit-splash/three/basketLook';
import type { OutfitId } from '../src/arcade/progress';

const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean }, bars: new Set<object>(), focus: [] as unknown[], os: 'ios',
  // The screen's orientation as expo-screen-orientation reports it, and the listeners it would call.
  orientation: 3, listeners: new Set<(e: { orientationInfo: { orientation: number } }) => void>(),
  // Every getOrientationAsync call, and the answers a test holds back (null answers at once with `orientation`).
  asks: 0, held: null as null | ((now: number) => void)[],
}));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, Platform: { get OS() { return runtime.os; } }, useWindowDimensions: () => ({ width: 844, height: 330, fontScale: 1 }) }));
vi.mock('expo-screen-orientation', () => ({
  getOrientationAsync: () => { runtime.asks++; return runtime.held ? new Promise<number>(r => { runtime.held!.push(r); }) : Promise.resolve(runtime.orientation); },
  addOrientationChangeListener: (l: (e: { orientationInfo: { orientation: number } }) => void) => { runtime.listeners.add(l); return { remove: () => { runtime.listeners.delete(l); } }; },
}));
// The status bar records which boards hold it hidden, as the native stack of mounted bars does.
vi.mock('expo-status-bar', async () => {
  const { useEffect } = await import('react');
  return { StatusBar: (p: { hidden?: boolean }) => { useEffect(() => { const me = {}; if (p.hidden) runtime.bars.add(me); return () => { runtime.bars.delete(me); }; }, [p.hidden]); return null; } };
});
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: (n: unknown) => { runtime.focus.push(n); } }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
// The 3D lagoon is real here; only the saved look, the build's config and the Islander's 2D art modules stand in.
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
/** The scenes the board's world hands the renderer. */
const drawn: Scene[] = [];
const renderer = { autoClear: true, render(scene: Scene) { drawn.push(scene); }, clearDepth() {} } as never;
const frame = (dt: number) => act(() => { runtime.gl!.onFrame(renderer, 1, 1, dt); });
const W = 844, H = 330;
let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); runtime.focus.length = 0; runtime.os = 'ios'; runtime.orientation = 3; runtime.asks = 0; runtime.held = null; });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); });


/** The colours of the basket the world drew: its lit mesh's colour buffer. */
function basketColours(scene: Scene): number[] | undefined {
  const want = new Set(Object.values(BASKET_DESIGNS).map(d => { const g = basketGeometry(d), c = [...g.getAttribute('color').array].join(); g.dispose(); return c; }));
  let found: number[] | undefined;
  scene.traverse(o => { const m = o as Mesh; const c = m.isMesh ? m.geometry.getAttribute('color') : undefined; if (c && want.has([...c.array].join())) found = [...c.array]; });
  return found;
}

describe('the chosen basket reaches the round', () => {
  it.each([['sunhat'], ['starlight'], [undefined]] as const)('outfit %s: the lagoon draws that basket in play', (outfit: OutfitId | undefined) => {
    drawn.length = 0;
    const props = { level: splashLevel('w1-1'), seed: 5, helper: false, active: true, onResult: vi.fn(), onEnd: vi.fn(), width: W, height: H, outfit };
    act(() => { root = create(<SplashBoard {...props}/>); });
    frame(1 / 60);
    expect(drawn.length).toBeGreaterThan(0);
    const g = basketGeometry(BASKET_DESIGNS[outfit ?? 'island']), want = [...g.getAttribute('color').array];
    g.dispose();
    expect(basketColours(drawn[drawn.length - 1])).toEqual(want);
    // Planted fault: a board that never hands the world its outfit draws the first basket, which fails for sunhat and starlight.
  });
});
