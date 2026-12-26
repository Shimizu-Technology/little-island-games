/**
 * splash p1.21 (#568 look notes, M1): the frame before the lagoon is never another scene. Behind a round the arcade
 * screen draws its shared 2D scene (for a game with no scene of its own, an underwater reef). Until the 3D lagoon's
 * first frame is drawn, and while the board itself loads, the round's whole place shows the lagoon's plain sky colour
 * for Home's sky (three/sky.ts `plainSky`), opaque, under the GL surface, so the reef never shows through.
 *
 * Planted faults (each fails a test here): the loading fallback put back to nothing (`fallback={null}`); the board's
 * backdrop removed; the backdrop drawn over the GL surface instead of under it; a see-through backdrop.
 */
import React, { isValidElement, type ReactElement } from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { LAGOON_SKIES, plainSky, type SkyId } from '../src/arcade/games/fruit-splash/three/sky';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame }, drawn: 0 }));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 844, height: 390, fontScale: 1 }) }));
vi.mock('expo-screen-orientation', () => ({ getOrientationAsync: () => Promise.resolve(3), addOrientationChangeListener: () => ({ remove() {} }) }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
// The GL surface never draws a frame here: what shows is what lies under it.
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { runtime.gl = p; return React.createElement('GLView', { testID: 'splash-gl' }); } }));
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
const { LazySplashBoard } = await import('../src/arcade/games/fruit-splash/play/lazy');

let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); });

const SKIES: SkyId[] = ['day', 'sunset', 'night'];
const level = splashLevel('w1-1');
const props = (sky: SkyId) => ({ level, seed: level.seeds[0], helper: false, active: true, onResult() {}, onEnd() {}, width: 844, height: 390, atmosphere: { timeOfDay: sky, weather: 'clear' } as never });
/** Covers the round's whole place, with an opaque lagoon sky colour for `sky`. */
function coversWithSky(node: ReactTestInstance, sky: SkyId) {
  const st = node.props.style;
  expect(st).toEqual(expect.objectContaining({ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }));
  expect(st.backgroundColor).toBe(plainSky(sky));
  expect(st.backgroundColor).toMatch(/^#[0-9A-F]{6}$/i);
  expect(st.opacity ?? 1).toBe(1);
}

const hostParent = (n: ReactTestInstance) => { let p = n.parent; while (p && typeof p.type !== 'string') p = p.parent; return p; };

describe('the frame before the lagoon', () => {
  it('the plain sky is the lagoon\'s own sky colour, under each of Home\'s skies', () => {
    for (const sky of SKIES) expect(LAGOON_SKIES[sky].sky.map(s => s[1])).toContain(plainSky(sky));
    expect(new Set(SKIES.map(s => plainSky(s))).size).toBe(3);
  });

  it('while the board loads, the round\'s place shows the plain lagoon sky, never nothing', () => {
    for (const sky of SKIES) {
      const suspense = LazySplashBoard(props(sky)) as ReactElement<{ fallback: unknown }>;
      expect(isValidElement(suspense.props.fallback), 'a fallback that draws nothing lets the arcade\'s 2D scene show').toBe(true);
      act(() => { root = create(suspense.props.fallback as ReactElement); });
      coversWithSky(root!.root.findAll(n => typeof n.type === 'string' && n.props.testID === 'splash-loading')[0], sky);
      act(() => root!.unmount());
      root = undefined;
    }
  });

  it('the board\'s first render, before any GL frame, lies the plain lagoon sky under the GL surface over its whole place', () => {
    for (const sky of SKIES) {
      act(() => { root = create(<SplashBoard {...props(sky)}/>); });
      const all = root!.root.findAll(n => typeof n.type === 'string');
      const back = all.find(n => n.props.testID === 'splash-backdrop'), gl = all.find(n => n.props.testID === 'splash-gl');
      expect(back, 'the board has no backdrop: until the lagoon draws, the 2D scene behind shows').toBeDefined();
      coversWithSky(back!, sky);
      // Under the GL surface: in the same view, drawn before it.
      expect(hostParent(back!)).toBe(hostParent(gl!));
      expect(all.indexOf(back!)).toBeLessThan(all.indexOf(gl!));
      act(() => root!.unmount());
      root = undefined;
    }
  });
});
