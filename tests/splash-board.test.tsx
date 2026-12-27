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
 *
 * splash p1.12 (issue #480): Free Play's −3 where a puffer fish is sliced, and Finish on every screen: on screen, at least
 * 44 pt, clear of the band, outside the touch surface, a drag that starts on it slicing nothing, and Finish ending the
 * round with a result that awards no stars.
 *
 * splash p1.10 (issue #478): a 180° flip that keeps the size ends every touch as if lifted and plays on, while turning
 * the iPad between upright and sideways freezes the round for the tap; on the web, Escape opens Pause.
 */
import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GLFrame } from '../src/arcade/kit3d/GLStage';
import { splashLevel } from '../src/arcade/games/fruit-splash/splash/levels';
import { lagoonToScreen, splashView } from '../src/arcade/games/fruit-splash/play/view';
import { PUFF_INK, puffLabelBox } from '../src/arcade/games/fruit-splash/play/puffLabel';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';
import { createSplash, round, tossesOf } from './fixtures/splash';
import { SplashRun } from '../src/arcade/games/fruit-splash/play/run';

const runtime = vi.hoisted(() => ({
  gl: null as null | { onFrame: GLFrame; active: boolean }, bars: new Set<object>(), focus: [] as unknown[], os: 'ios',
  // The screen's orientation as expo-screen-orientation reports it, and the listeners it would call.
  orientation: 3, listeners: new Set<(e: { orientationInfo: { orientation: number } }) => void>(),
  // Every getOrientationAsync call, and the answers a test holds back (null answers at once with `orientation`).
  asks: 0, held: null as null | ((now: number) => void)[],
  // Reduce Motion, as the system reports it; a test may turn it on mid-round.
  reduced: false,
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
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => runtime.reduced }));
vi.mock('../src/components/Text', () => ({ Text: 'Text' }));
vi.mock('../src/components/ui', () => ({ Button: 'Button', PressableScale: 'PressableScale' }));
vi.mock('../src/arcade/kit3d/GLStage', () => ({ GLStage: (p: { onFrame: GLFrame; active: boolean }) => { runtime.gl = p; return null; } }));
// The 3D lagoon is real here; only the saved look, the build's config and the Islander's 2D art modules stand in.
vi.mock('../src/islander/active', async () => { const { defaultLook } = await import('../src/islander/look'); return { useActiveIslanderLook: () => defaultLook }; });
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const { SplashBoard } = await import('../src/arcade/games/fruit-splash/play/Board');
const renderer = { autoClear: true, render() {}, clearDepth() {} } as never;
const frame = (dt: number) => act(() => { runtime.gl!.onFrame(renderer, 1, 1, dt); });
const W = 844, H = 330;
let root: ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); runtime.focus.length = 0; runtime.os = 'ios'; runtime.orientation = 3; runtime.asks = 0; runtime.held = null; runtime.reduced = false; });
afterEach(() => { act(() => root?.unmount()); root = undefined; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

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

  it('a 180° flip ends every touch as if lifted and plays on: the finger down through it cuts nothing until it touches again', async () => {
    mount('w1-1');
    const first = tossesOf(round(5))[0];
    const apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);
    const flips = vi.spyOn(SplashRun.prototype, 'flip');
    // The orientation module loads lazily; let it subscribe.
    await act(async () => {});
    expect(runtime.listeners.size).toBe(1);
    for (let k = 0; k < apex - 20; k++) frame(1 / TICKS_PER_SECOND);
    const handlers = root!.root.findAll(n => typeof n.type !== 'string' && typeof n.props.down === 'function')[0].props;
    const view = splashView(W, H), at = objectAt(first, apex);
    const a = lagoonToScreen(view, at.x - 0.3, at.y), b = lagoonToScreen(view, at.x + 0.3, at.y);
    act(() => { handlers.down(1, a.x, a.y); });
    frame(1 / 60);
    // Landscape left to landscape right: the same size, so no freeze.
    runtime.orientation = 4;
    act(() => { for (const l of runtime.listeners) l({ orientationInfo: { orientation: 4 } }); });
    expect(flips).toHaveBeenCalledTimes(1);
    for (let k = 0; k < 20; k++) frame(1 / TICKS_PER_SECOND);
    act(() => { handlers.move(1, b.x, b.y); });
    frame(1 / 60);
    expect(byId('splash-score')!.props.accessibilityLabel).toBe('0 points');
    expect(byId('splash-tap')).toBeUndefined();
    expect(byId('splash-count')).toBeUndefined();
    // A new touchdown cuts again.
    const c = lagoonToScreen(view, objectAt(first, apex + 8).x - 0.3, objectAt(first, apex + 8).y), d = lagoonToScreen(view, objectAt(first, apex + 8).x + 0.3, objectAt(first, apex + 8).y);
    act(() => { handlers.up(1); handlers.down(2, c.x, c.y); handlers.move(2, d.x, d.y); });
    frame(1 / 60);
    expect(byId('splash-score')!.props.accessibilityLabel).toBe('1 point');
  });

  it('on Android, notices a flip by asking the orientation four times a second, where no listener call comes, and flips once', async () => {
    runtime.os = 'android';
    const flips = vi.spyOn(SplashRun.prototype, 'flip');
    vi.useFakeTimers();
    try {
      mount('w1-1');
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      const first = tossesOf(round(5))[0];
      const apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);
      for (let k = 0; k < apex - 20; k++) frame(1 / TICKS_PER_SECOND);
      const handlers = root!.root.findAll(n => typeof n.type !== 'string' && typeof n.props.down === 'function')[0].props;
      const view = splashView(W, H), at = objectAt(first, apex);
      const a = lagoonToScreen(view, at.x - 0.3, at.y), b = lagoonToScreen(view, at.x + 0.3, at.y);
      act(() => { handlers.down(1, a.x, a.y); });
      frame(1 / 60);
      runtime.orientation = 4;
      await act(async () => { await vi.advanceTimersByTimeAsync(250); });
      expect(flips).toHaveBeenCalledTimes(1);
      for (let k = 0; k < 16; k++) frame(1 / TICKS_PER_SECOND);
      // The finger was let go: the stroke through the fruit cuts nothing, and nothing froze.
      act(() => { handlers.move(1, b.x, b.y); });
      frame(1 / 60);
      expect(byId('splash-tap')).toBeUndefined();
      expect(byId('splash-score')!.props.accessibilityLabel).toBe('0 points');
      // More asks, the same orientation: no more flips.
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(flips).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('on iOS asks once, to learn where it starts, and never polls: the listener hears every turn', async () => {
    vi.useFakeTimers();
    try {
      mount('w1-1');
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(runtime.asks).toBe(1);
      expect(runtime.listeners.size).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('flips once when the listener hears a turn before an older ask comes back with the orientation from before it', async () => {
    const flips = vi.spyOn(SplashRun.prototype, 'flip');
    runtime.held = [];
    mount('w1-1');
    await act(async () => {});
    expect(runtime.asks).toBe(1);
    // The ask went out sideways-left; the listener then hears sideways-left, then the turn to sideways-right.
    act(() => { for (const l of runtime.listeners) l({ orientationInfo: { orientation: 3 } }); });
    act(() => { for (const l of runtime.listeners) l({ orientationInfo: { orientation: 4 } }); });
    expect(flips).toHaveBeenCalledTimes(1);
    // The ask's stale answer comes back: it is dropped, not a turn back.
    await act(async () => { runtime.held!.shift()!(3); });
    expect(flips).toHaveBeenCalledTimes(1);
  });

  it("on Android, a slow ask is never stacked, and asking stops behind Pause and when the board goes", async () => {
    runtime.os = 'android';
    runtime.held = [];
    vi.useFakeTimers();
    try {
      const { props } = mount('w1-1');
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      // The first ask has not come back: no second one goes out.
      expect(runtime.asks).toBe(1);
      await act(async () => { runtime.held!.shift()!(3); await vi.advanceTimersByTimeAsync(260); });
      expect(runtime.asks).toBe(2);
      runtime.held = null;
      act(() => { root!.update(<SplashBoard {...props} active={false}/>); });
      const asked = runtime.asks;
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(runtime.asks).toBe(asked);
      expect(runtime.listeners.size).toBe(0);
      act(() => { root!.update(<SplashBoard {...props} active/>); });
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      expect(runtime.asks).toBeGreaterThan(asked);
      act(() => root!.unmount());
      root = undefined;
      const gone = runtime.asks;
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(runtime.asks).toBe(gone);
    } finally {
      vi.useRealTimers();
    }
  });

  it('freezes the round for the tap when the iPad turns between upright and sideways, and stops listening when the board goes', async () => {
    const props = { level: splashLevel('w1-1'), seed: 5, helper: false, active: true, onResult: vi.fn(), onEnd: vi.fn(), width: 1133, height: 744 };
    act(() => { root = create(<SplashBoard {...props}/>); });
    await act(async () => {});
    for (let k = 0; k < 100; k++) frame(1 / 60);
    act(() => { root!.update(<SplashBoard {...props} width={744} height={1133}/>); });
    expect(byId('splash-tap')).toBeDefined();
    act(() => root!.unmount());
    root = undefined;
    expect(runtime.listeners.size).toBe(0);
  });

  it('on the web, Escape opens Pause as it comes up, only while the round is in front, never from a text field or with a modifier', () => {
    runtime.os = 'web';
    const keys = new Map<string, Set<(e: unknown) => void>>();
    vi.stubGlobal('window', {
      addEventListener: (t: string, f: (e: unknown) => void) => { if (!keys.has(t)) keys.set(t, new Set()); keys.get(t)!.add(f); },
      removeEventListener: (t: string, f: (e: unknown) => void) => { keys.get(t)?.delete(f); },
    });
    const press = (type: 'keydown' | 'keyup', target: unknown = null, mods: object = {}) => act(() => { for (const f of keys.get(type) ?? []) f({ type, key: 'Escape', code: 'Escape', target, preventDefault() {}, ...mods }); });
    const onPause = vi.fn();
    const props = { level: splashLevel('w1-1'), seed: 5, helper: false, active: true, onResult: vi.fn(), onEnd: vi.fn(), onPause, width: W, height: H };
    act(() => { root = create(<SplashBoard {...props}/>); });
    press('keydown');
    expect(onPause).not.toHaveBeenCalled();
    press('keyup');
    expect(onPause).toHaveBeenCalledTimes(1);
    // A keyup with no keydown here (the one that closed the sheet) opens nothing.
    press('keyup');
    expect(onPause).toHaveBeenCalledTimes(1);
    press('keydown', { tagName: 'INPUT' });
    press('keyup', { tagName: 'INPUT' });
    expect(onPause).toHaveBeenCalledTimes(1);
    // Escape with Ctrl, Cmd or Alt is a shortcut, not the board's: down or up, it opens nothing.
    for (const mods of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      press('keydown', null, mods);
      press('keyup', null, mods);
      press('keydown');
      press('keyup', null, mods);
    }
    expect(onPause).toHaveBeenCalledTimes(1);
    // An Escape held while the window loses focus opens nothing when it comes up.
    press('keydown');
    act(() => { for (const f of keys.get('blur') ?? []) f({ type: 'blur' }); });
    press('keyup');
    expect(onPause).toHaveBeenCalledTimes(1);
    act(() => { root!.update(<SplashBoard {...props} active={false}/>); });
    expect(keys.get('keydown')?.size ?? 0).toBe(0);
    expect(keys.get('blur')?.size ?? 0).toBe(0);
  });
});

describe('Free Play on the stand-in board', () => {
  const handlersOf = () => root!.root.findAll(n => typeof n.type !== 'string' && typeof n.props.down === 'function')[0].props;
  const textOf = (n: ReactTestInstance): string => n.children.map(c => (typeof c === 'string' ? c : textOf(c))).join('');

  it('shows −3 where a sliced puffer fish was cut, for 0.8 s, and the score stays at 0', () => {
    mount('endless');
    const puffer = tossesOf(createSplash('endless', 5, false), 60 * TICKS_PER_SECOND).find(o => o.kind === 'puffer')!;
    expect(puffer.launch).toBeGreaterThanOrEqual(20 * TICKS_PER_SECOND);
    const apex = puffer.launch + Math.round((puffer.vy / puffer.pull) * TICKS_PER_SECOND), at = Math.floor(apex / 4) * 4;
    // 60 Hz frames are 4 ticks each: on to the frame before the puffer fish's highest point.
    for (let k = 0; k < at / 4; k++) frame(1 / 60);
    const view = splashView(W, H), p = objectAt(puffer, at);
    const a = lagoonToScreen(view, p.x - 0.12, p.y), b = lagoonToScreen(view, p.x + 0.12, p.y);
    act(() => { const h = handlersOf(); h.down(1, a.x, a.y); h.move(1, b.x, b.y); h.up(1); });
    frame(1 / 60);
    const cost = byId('splash-puff')!;
    // The digits once, and eight dark copies behind them for the outline.
    expect(textOf(cost)).toBe('−3'.repeat(9));
    // Where puffLabelBox puts it (clear of the puffed fish: tests/splash-puff-label), with its dark outline: eight copies of the digits in PUFF_INK.
    const box = puffLabelBox(view, p);
    expect(cost.props.style).toMatchObject({ left: box.left, top: box.top, width: box.width, height: box.height });
    const outline = cost.findAll(n => n.props.testID === 'splash-puff-outline' && typeof n.type === 'string');
    expect(outline).toHaveLength(8);
    for (const o of outline) expect([o.props.style].flat(3).some(st => st && st.color === PUFF_INK)).toBe(true);
    // Centred over the cut, touching nothing.
    expect(cost.props.pointerEvents).toBe('none');
    expect(cost.props.style.left + cost.props.style.width / 2).toBeCloseTo(lagoonToScreen(view, p.x, p.y).x, 0);
    expect(inside(cost, byId('splash-touch')!)).toBe(false);
    expect(byId('splash-score')!.props.accessibilityLabel).toBe('0 points');
    for (let k = 0; k < 46; k++) frame(1 / 60);
    expect(byId('splash-puff')).toBeDefined();
    frame(1 / 60);
    expect(byId('splash-puff')).toBeUndefined();
  });

  // A phone held sideways (it always is: lockSideways), the iPad mini both ways, and the web at 390 and 1280 px.
  const screens = [
    { name: 'iPhone 15 sideways', width: 852, height: 393, overlayInsets: { top: 0, bottom: 21, left: 59, right: 59 } },
    { name: 'small phone sideways', width: 667, height: 375 },
    { name: 'iPad mini upright', width: 744, height: 1133, overlayTop: 72, overlayInsets: { top: 24, bottom: 20, left: 0, right: 0 } },
    { name: 'iPad mini sideways', width: 1133, height: 744, overlayInsets: { top: 24, bottom: 20, left: 0, right: 0 } },
    { name: 'web 390 px', width: 390, height: 844, overlayTop: 48 },
    { name: 'web 1280 px', width: 1280, height: 800 },
  ];
  for (const sc of screens) it(`Finish is on screen, at least 44 pt and clear of the band on the ${sc.name}; a drag from it slices nothing, and it ends the round with no stars`, () => {
    const onResult = vi.fn(), onEnd = vi.fn();
    const props = { level: 'endless' as const, seed: 5, helper: false, active: true, onResult, onEnd, onPause: vi.fn(), ...sc };
    act(() => { root = create(<SplashBoard {...props}/>); });
    const i = sc.overlayInsets ?? { top: 0, bottom: 0, left: 0, right: 0 };
    const view = splashView(sc.width, sc.height, i, sc.overlayTop ?? 0, 1), f = view.finish, band = view.band;
    const finish = byId('splash-finish')!;
    expect(finish.props.style).toEqual(expect.objectContaining({ left: f.x, top: f.y, width: f.width, height: f.height }));
    expect(f.x).toBeGreaterThanOrEqual(i.left);
    expect(f.y).toBeGreaterThanOrEqual(i.top);
    expect(f.x + f.width).toBeLessThanOrEqual(sc.width - i.right);
    expect(f.y + f.height).toBeLessThanOrEqual(sc.height - i.bottom);
    expect(Math.min(f.width, f.height)).toBeGreaterThanOrEqual(44);
    const apart = f.x + f.width <= band.x || band.x + band.width <= f.x || f.y + f.height <= band.y || band.y + band.height <= f.y;
    expect(apart).toBe(true);
    expect(inside(finish, byId('splash-touch')!)).toBe(false);
    // A drag that starts on Finish never touches down on the surface: its moves across a fruit slice nothing.
    const first = tossesOf(createSplash('endless', 5, false))[0];
    const apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);
    for (let k = 0; k < Math.floor(apex / 4); k++) frame(1 / 60);
    const p = objectAt(first, Math.floor(apex / 4) * 4), a = lagoonToScreen(view, p.x - 0.3, p.y), b = lagoonToScreen(view, p.x + 0.3, p.y);
    act(() => { const h = handlersOf(); h.move(7, f.x + f.width / 2, f.y + f.height / 2); h.move(7, a.x, a.y); h.move(7, b.x, b.y); h.up(7); });
    frame(1 / 60);
    expect(byId('splash-score')!.props.accessibilityLabel).toBe('0 points');
    // Finish ends the round: the result is fixed, then reported, with no stars.
    act(() => { root!.root.findAll(n => String(n.type) === 'Button' && n.props.label === 'Finish')[0].props.onPress(); });
    frame(1 / 60);
    expect(onEnd).toHaveBeenCalledTimes(1);
    // The card waits for the end beat (splash p1.21).
    expect(onResult).not.toHaveBeenCalled();
    for (let k = 0; k < 90; k++) frame(1 / 60);
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(onResult.mock.calls[0][0]).toMatchObject({ cleared: false, outcome: 'stopped', stars: 0, score: 0 });
    expect(byId('splash-finish')).toBeUndefined();
  });

  // splash p1.21 review: the board through the end beat.
  it('mid-beat: Pause still works, Finish is gone and the surface takes no touch; a held beat never opens the card, even with Reduce Motion turned on', () => {
    const onResult = vi.fn(), onEnd = vi.fn(), onPause = vi.fn();
    const props = { level: 'endless' as const, seed: 5, helper: false, active: true, onResult, onEnd, onPause, width: W, height: H };
    act(() => { root = create(<SplashBoard {...props}/>); });
    for (let k = 0; k < 30; k++) frame(1 / 60);
    act(() => { root!.root.findAll(n => String(n.type) === 'Button' && n.props.label === 'Finish')[0].props.onPress(); });
    frame(1 / 60);
    expect(onEnd).toHaveBeenCalledTimes(1);
    // 0.75 s into the 1.2 s beat: past Reduce Motion's 0.6 s.
    for (let k = 0; k < 45; k++) frame(1 / 60);
    expect(onResult).not.toHaveBeenCalled();
    expect(byId('splash-finish')).toBeUndefined();
    expect(root!.root.findAll(n => typeof n.type !== 'string' && typeof n.props.down === 'function')[0].props.active).toBe(false);
    act(() => { byId('splash-pause')!.props.onPress(); });
    expect(onPause).toHaveBeenCalledTimes(1);
    // Paused, and Reduce Motion turned on while it is: the held frames (dt 0) open nothing.
    act(() => { root!.update(<SplashBoard {...props} active={false}/>); });
    runtime.reduced = true;
    act(() => { root!.update(<SplashBoard {...props} active={false} seed={5}/>); });
    for (let k = 0; k < 30; k++) frame(0);
    expect(onResult).not.toHaveBeenCalled();
    // Back from Pause, the rest of the (now shorter) beat runs and the card opens once.
    act(() => { root!.update(<SplashBoard {...props} active/>); });
    for (let k = 0; k < 5; k++) frame(1 / 60);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('a board taken away mid-beat never reports a late result', () => {
    const onResult = vi.fn(), onEnd = vi.fn();
    const props = { level: 'endless' as const, seed: 5, helper: false, active: true, onResult, onEnd, onPause: vi.fn(), width: W, height: H };
    act(() => { root = create(<SplashBoard {...props}/>); });
    for (let k = 0; k < 30; k++) frame(1 / 60);
    act(() => { root!.root.findAll(n => String(n.type) === 'Button' && n.props.label === 'Finish')[0].props.onPress(); });
    frame(1 / 60);
    for (let k = 0; k < 20; k++) frame(1 / 60);
    const late = runtime.gl!.onFrame;
    act(() => { root!.unmount(); });
    root = undefined;
    // Frames the stage might still draw after the board has gone.
    act(() => { for (let k = 0; k < 200; k++) late(renderer, 1, 1, 1 / 60); });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();
  });

});
