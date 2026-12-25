/**
 * splash p1.14 (issue #482; spec-fruit-splash "Performance"): in Little Island Dev the Pause sheet shows Fruit Splash's
 * frame meter, through the game's own `PauseExtra`; it counts the frames the lagoon drew while a round played (paused
 * time never counts) and the level map starts a new tally. A family build shows no meter.
 *
 * Planted faults (each fails a test here): count paused frames (`playing` always true); leave `onMap` unset.
 */
import React from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame }, meter: true }));
vi.mock('react-native', () => ({ View: 'View', AccessibilityInfo: {}, Text: 'Text', Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 844, height: 330, fontScale: 1 }) }));
vi.mock('expo-screen-orientation', () => ({ getOrientationAsync: () => Promise.resolve(3), addOrientationChangeListener: () => ({ remove() {} }) }));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
vi.mock('expo-constants', () => ({ default: { get expoConfig() { return { extra: { lagoonMeasurement: runtime.meter } }; } } }));
vi.mock('../src/components/readerFocus', () => ({ sendReaderTo: () => {} }));
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale', Copy: 'Copy' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame }) => { runtime.gl = p; return null; } }));
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
const { splashTally, resetSplashTally } = await import('../src/arcade/games/fruit-splash/play/meter');
const { SplashPauseMeter } = await import('../src/arcade/games/fruit-splash/play/PauseMeter');
const play = (await import('../src/arcade/games/fruit-splash/play/entry')).splashPlay();
const renderer = { autoClear: true, localClippingEnabled: false, render() {}, clearDepth() {} } as never;
let now = 1000, root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('performance', { now: () => now }); now = 1000; runtime.meter = true; });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); });

/** `seconds` of frames at 60 a second, each drawn on the board's frame callback. */
function run(seconds: number) {
  for (let k = 0; k < seconds * 60; k++) { now += 1000 / 60; act(() => { runtime.gl!.onFrame(renderer, 1, 1, 1 / 60); }); }
}
const mount = (active = true) => {
  const props = { level: splashLevel('w1-1'), seed: 5, helper: false, active, onResult: vi.fn(), onEnd: vi.fn(), width: 844, height: 330 };
  act(() => { root = TestRenderer.create(<SplashBoard {...props}/>); });
  return props;
};

describe('the frame meter', () => {
  it('in Little Island Dev the Pause sheet shows it, counted while the round plays; a family build shows none', async () => {
    expect(play.onMap).toBe(resetSplashTally);
    expect(play.PauseExtra).toBeDefined();
    resetSplashTally();
    const props = mount();
    run(2);
    const played = splashTally().frames;
    expect(played).toBeGreaterThan(100);
    expect(splashTally().slow).toBe(0);
    // Paused (the sheet up, the board inactive): no frame counts.
    act(() => { root!.update(<SplashBoard {...props} active={false}/>); });
    run(1);
    expect(splashTally().frames).toBeLessThanOrEqual(played + 1);
    let sheet!: ReactTestRenderer;
    await act(async () => { sheet = TestRenderer.create(<SplashPauseMeter/>); });
    const text = sheet.root.findAll(n => String(n.type) === 'Copy').map(n => n.children.join(''));
    expect(text[0]).toBe('Frame meter (test build)');
    expect(text[1]).toMatch(/^2 s measured · 0\.0% of frames slower than 33 ms/);
    await act(async () => { sheet.unmount(); });
    // Through the game's own Pause extra, as the shared Pause sheet draws it.
    const Extra = play.PauseExtra!;
    await act(async () => { sheet = TestRenderer.create(<Extra level="endless"/>); });
    await act(async () => { await new Promise(r => setTimeout(r, 0)); });
    expect(sheet.root.findAll(n => n.props.testID === 'splash-frame-meter')).toHaveLength(1);
    await act(async () => { sheet.unmount(); });
    // The level map starts a new tally.
    play.onMap!();
    expect(splashTally().frames).toBe(0);
    runtime.meter = false;
    await act(async () => { sheet = TestRenderer.create(<SplashPauseMeter/>); });
    expect(sheet.toJSON()).toBeNull();
    await act(async () => { sheet.unmount(); });
  });

  it('a family build counts nothing', () => {
    runtime.meter = false;
    resetSplashTally();
    mount();
    run(1);
    expect(splashTally().frames).toBe(0);
  });
});
