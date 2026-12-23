/**
 * splash p1.08 (issue #476): the stand-in board as React mounts it in Node. The GL surface records its frame callback;
 * the round, the frame and the stand-in world are real. Covers the score and Free Play's Finish drawn as siblings of
 * the touch surface (never inside it), screen touches mapped to the lagoon and slicing, pause, and `onEnd` before
 * `onResult`.
 *
 * splash p1.13 (issue #481): the board draws edge to edge in the view for its screen. Sideways it draws its own Pause
 * (labelled, a sibling of the touch surface, calling `onPause`, and where a screen reader goes back to after a sheet);
 * upright the shared header has Pause. Each control stands in the view's own rect, clear of the band, and the status bar
 * is hidden while the board is up and given back when it goes.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { lagoonToScreen, splashView } from '../src/arcade/games/fruit-splash/play/view';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { round, tossesOf } from './fixtures/splash';

const runtime = vi.hoisted(() => ({ gl: null as null | { onFrame: GLFrame; active: boolean }, bars: new Set<object>(), focus: [] as unknown[] }));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, useWindowDimensions: () => ({ width: 844, height: 330, fontScale: 1 }) }));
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

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
const renderer = { render() {} } as never;
const frame = (dt: number) => act(() => { runtime.gl!.onFrame(renderer, 1, 1, dt); });
const W = 844, H = 330;
let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); runtime.focus.length = 0; });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); });

function mount(level: 'w1-1' | 'endless', onResult = vi.fn(), onEnd = vi.fn(), active = true) {
  const props = { level: level === 'endless' ? level : splashLevel(level), seed: 5, helper: false, active, onResult, onEnd, width: W, height: H };
  act(() => { root = create(<SplashBoard {...props}/>); });
  return { props, onResult, onEnd };
}
const byId = (id: string) => root!.root.findAll(n => n.props.testID === id && typeof n.type === 'string')[0] as ReactTestInstance | undefined;
const inside = (node: ReactTestInstance, parent: ReactTestInstance) => { for (let p: ReactTestInstance | null = node.parent; p; p = p.parent) if (p === parent) return true; return false; };

describe('the stand-in board', () => {
  it('draws the score and Finish above the touch surface, as its siblings, never inside it', () => {
    mount('endless');
    const surface = byId('splash-touch')!, finish = byId('splash-finish')!, score = byId('splash-score')!;
    expect(finish).toBeDefined();
    expect(inside(finish, surface)).toBe(false);
    expect(inside(score, surface)).toBe(false);
    expect(surface.props.accessibilityLabel).toMatch(/Swipe/);
  });

  it('maps screen touches into the lagoon and slices, then fixes the result before reporting it', () => {
    const { onResult, onEnd } = mount('w1-1');
    const first = tossesOf(round(5))[0];
    const apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);
    for (let k = 0; k < apex; k++) frame(1 / TICKS_PER_SECOND);
    const surface = byId('splash-touch')!;
    // The Node surface is a plain view; the board's handlers are on the surface component's props.
    const handlers = root!.root.findAll(n => typeof n.type !== 'string' && typeof n.props.down === 'function')[0].props;
    const view = splashView(W, H), at = objectAt(first, apex);
    const a = lagoonToScreen(view, at.x - 0.3, at.y), b = lagoonToScreen(view, at.x + 0.3, at.y);
    act(() => { handlers.down(1, a.x, a.y); handlers.move(1, b.x, b.y); handlers.up(1); });
    frame(1 / 60);
    expect(byId('splash-score')!.props.accessibilityLabel).toBe('1 point');
    expect(surface).toBeDefined();
    for (let k = 0; k < 5000 && !onResult.mock.calls.length; k++) frame(1 / 60);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.calls[0][0]).toEqual({ result: expect.objectContaining({ cleared: true, score: 1, stars: 1 }), helped: false });
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onEnd.mock.invocationCallOrder[0]).toBeLessThan(onResult.mock.invocationCallOrder[0]);
    expect(onResult.mock.calls[0][0]).not.toHaveProperty('helped');
  });

  it('shows "Tap to continue" after the Pause sheet closes', () => {
    const onResult = vi.fn(), onEnd = vi.fn();
    const props = { level: splashLevel('w1-1'), seed: 5, helper: false, active: true, onResult, onEnd, width: W, height: H };
    act(() => { root = create(<SplashBoard {...props}/>); });
    for (let k = 0; k < 100; k++) frame(1 / 60);
    act(() => { root!.update(<SplashBoard {...props} active={false}/>); });
    act(() => { root!.update(<SplashBoard {...props} active/>); });
    expect(byId('splash-tap')).toBeDefined();
  });

  it('sideways draws its own labelled Pause outside the touch surface, which calls onPause, and sends the reader back to it', () => {
    const onPause = vi.fn();
    const props = { level: splashLevel('w1-1'), seed: 5, helper: false, active: true, onResult: vi.fn(), onEnd: vi.fn(), onPause, width: W, height: H };
    act(() => { root = create(<SplashBoard {...props}/>); });
    const pause = byId('splash-pause')!;
    expect(pause.props.accessibilityRole).toBe('button');
    expect(pause.props.accessibilityLabel).toBe('Pause');
    expect(inside(pause, byId('splash-touch')!)).toBe(false);
    act(() => { pause.props.onPress(); });
    expect(onPause).toHaveBeenCalledTimes(1);
    act(() => { root!.update(<SplashBoard {...props} active={false}/>); });
    expect(runtime.focus).toEqual([]);
    act(() => { root!.update(<SplashBoard {...props} active/>); });
    expect(runtime.focus).toHaveLength(1);
  });

  it('upright leaves Pause to the shared header, and frames under its bar', () => {
    const props = { level: 'endless' as const, seed: 5, helper: false, active: true, onResult: vi.fn(), onEnd: vi.fn(), onPause: vi.fn(), width: 744, height: 1133, overlayTop: 72, overlayInsets: { top: 24, bottom: 20, left: 0, right: 0 } };
    act(() => { root = create(<SplashBoard {...props}/>); });
    expect(byId('splash-pause')).toBeUndefined();
    const view = splashView(744, 1133, props.overlayInsets, 72, 1);
    expect(byId('splash-score')!.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: view.score.x, top: view.score.y })]));
    expect(byId('splash-finish')!.props.style).toEqual(expect.objectContaining({ left: view.finish.x, top: view.finish.y, width: view.finish.width }));
    expect(view.score.y).toBeGreaterThanOrEqual(72);
  });

  it('keeps the score, Finish and Pause in the view\'s rects inside the iPhone 15\'s 59 pt sides, centred in the safe area', () => {
    const insets = { top: 0, bottom: 21, left: 59, right: 59 };
    const props = { level: 'endless' as const, seed: 5, helper: false, active: true, onResult: vi.fn(), onEnd: vi.fn(), onPause: vi.fn(), width: 852, height: 393, overlayInsets: insets };
    act(() => { root = create(<SplashBoard {...props}/>); });
    const view = splashView(852, 393, insets, 0, 1);
    expect(byId('splash-score')!.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: view.score.x, top: view.score.y })]));
    expect(byId('splash-finish')!.props.style).toEqual(expect.objectContaining({ left: view.finish.x }));
    expect(byId('splash-pause')!.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ left: view.pause!.x, top: view.pause!.y })]));
    expect(view.score.x).toBeGreaterThanOrEqual(59);
    expect(view.origin.x).toBeCloseTo(59 + (852 - 118) / 2, 9);
  });

  it('hides the status bar while the board is up and gives it back when the board goes', () => {
    expect(runtime.bars.size).toBe(0);
    mount('w1-1');
    expect(runtime.bars.size).toBe(1);
    act(() => root!.unmount());
    root = undefined;
    expect(runtime.bars.size).toBe(0);
  });

  it('in a near-square upright window (600 × 640), under the header\'s 48 pt bar, draws no Pause of its own: only the header\'s shows', () => {
    // Before its first layout the screen measures the arena a little shorter than the window: 600 × 578.
    const props = { level: 'endless' as const, seed: 5, helper: false, active: true, onResult: vi.fn(), onEnd: vi.fn(), onPause: vi.fn(), width: 600, height: 578, overlayTop: 48 };
    act(() => { root = create(<SplashBoard {...props}/>); });
    expect(root!.root.findAll(n => typeof n.type === 'string' && n.props.accessibilityLabel === 'Pause')).toHaveLength(0);
    expect(byId('splash-score')!.props.style).toEqual(expect.arrayContaining([expect.objectContaining({ top: expect.any(Number) })]));
    expect(byId('splash-score')!.props.style[0].top).toBeGreaterThanOrEqual(48);
  });
});
