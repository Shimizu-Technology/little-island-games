/**
 * order p1.02 (issue #498): Tall Order's stand-in board. Touch and mouse drags move the tray (a mouse has no touch
 * identifier and is finger 0), only the sideways position counts, the first finger steers and others do nothing until
 * it lifts, and Free Play's Finish ends the round. The board runs the real engine on the arcade's shared loop.
 *
 * order p1.05 (issue #501): coming back from Pause, and after the screen changes size, nothing moves until a tap, which
 * starts the 3, 2, 1 count; only a touch that starts after the count steers. On the web the arrow keys (and A and D)
 * move the tray, and Escape pauses. A held key's repeats change nothing, and every key lets go when the window loses
 * focus or the page is hidden. A key pressed before a hold, or during one, never steers after the count. Helper draws
 * the wider tray.
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { orderBoardFrame } from '../src/arcade/games/tall-order/play/Board';
import { sideways, touchInput } from '../src/arcade/games/tall-order/play/touch';

vi.mock('react-native', () => ({ View: 'View', Text: 'Text', AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));

let root: TestRenderer.ReactTestRenderer | undefined;
/** The loop's frames, run by hand; the window's and the page's listeners. */
let frames = new Map<number, FrameRequestCallback>(), nextFrame = 0, listeners: Record<string, ((e: object) => void)[]> = {};
const page = { hidden: false, listeners: {} as Record<string, (() => void)[]> };
beforeEach(() => {
  frames = new Map(); listeners = {}; page.hidden = false; page.listeners = {};
  vi.stubGlobal('document', {
    get hidden() { return page.hidden; },
    addEventListener: (type: string, fn: () => void) => { (page.listeners[type] ??= []).push(fn); },
    removeEventListener: (type: string, fn: () => void) => { page.listeners[type] = (page.listeners[type] ?? []).filter(f => f !== fn); },
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++nextFrame, cb); return nextFrame; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { frames.delete(id); });
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: object) => void) => { (listeners[type] ??= []).push(fn); },
    removeEventListener: (type: string, fn: (e: object) => void) => { listeners[type] = (listeners[type] ?? []).filter(f => f !== fn); },
  });
});
let now = 1000;
/** Runs the loop's frames for `seconds`, at 60 a second. */
async function run(seconds: number) {
  await act(async () => {
    for (let i = 0; i < Math.round(seconds * 60) + 1; i++) { now += 1000 / 60; const next = [...frames.values()]; frames.clear(); for (const cb of next) cb(now); }
  });
}
const key = async (type: 'keydown' | 'keyup', code: string, k = code, repeat = false) => {
  await act(async () => { for (const fn of listeners[type] ?? []) fn({ type, code, key: k, repeat, preventDefault() {} }); });
};
/** The window loses focus; the page is hidden or shown. */
const blur = async () => { await act(async () => { for (const fn of listeners.blur ?? []) fn({ type: 'blur' }); }); };
const hide = async (hidden: boolean) => { await act(async () => { page.hidden = hidden; for (const fn of page.listeners.visibilitychange ?? []) fn(); }); };
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

const W = 390, H = 700, frame = orderBoardFrame(W, H);
async function board(level: 'w1-1' | 'endless' = 'w1-1', onResult = vi.fn(), active = true, opts: { helper?: boolean; width?: number; height?: number; onPause?: () => void } = {}) {
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const at = level === 'endless' ? level : orderLevel(level)!;
  const element = (on: boolean) => <OrderBoard level={at} seed={3} helper={opts.helper ?? false} active={on} width={opts.width ?? W} height={opts.height ?? H} onResult={onResult} onPause={opts.onPause}/>;
  if (root) await act(async () => { root!.update(element(active)); });
  else await act(async () => { root = TestRenderer.create(element(active)); });
  return root!.root.findByProps({ testID: 'order-board' });
}
/** A touch at a point, as React Native's responder hands it over: a changed touch with its identifier, or a mouse with none. */
const touch = (x: number, y: number, id?: number) => ({ nativeEvent: { changedTouches: [{ ...(id === undefined ? {} : { identifier: id }), locationX: x, locationY: y }] } });
const trayLeft = () => root!.root.findByProps({ testID: 'order-tray' }).props.style.left as number;
const trayWidth = () => root!.root.findByProps({ testID: 'order-tray' }).props.style.width as number;
const shown = (testID: string) => root!.root.findAllByProps({ testID }).length > 0;
const counted = () => root!.root.findByProps({ testID: 'order-count' }).props.accessibilityLabel as string;
const pointAt = (x: number) => frame.middle + x * frame.h;
const send = async (surface: ReactTestInstance, handler: string, event: object) => { await act(async () => { surface.props[handler](event); }); };

describe('the stand-in board', () => {
  it('keeps the play envelope whole on narrow views', () => {
    for (const [w, h] of [[320, 800], [390, 844], [1280, 800], [1133, 744]]) {
      const f = orderBoardFrame(w, h);
      expect(f.h * 0.52, `${w}×${h}`).toBeLessThanOrEqual(w);
      expect(f.line, `${w}×${h}`).toBeLessThan(h);
    }
  });

  it('a touch drag moves the tray sideways only; up-and-down movement does nothing', async () => {
    const surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.05), 300, 7));
    const taken = trayLeft();
    expect(taken - start).toBeCloseTo(0.05 * frame.h, 6);
    await send(surface, 'onResponderMove', touch(pointAt(0.05), 80, 7));
    await send(surface, 'onResponderMove', touch(pointAt(0.05), 640, 7));
    expect(trayLeft()).toBe(taken);
    await send(surface, 'onResponderMove', touch(pointAt(-0.08), 640, 7));
    expect(trayLeft() - start).toBeCloseTo(-0.08 * frame.h, 6);
    expect(touchInput({ h: 100, middle: 50 }, 'move', 7, 60)).toEqual({ type: 'move', id: 7, x: 0.1 });
    expect(sideways({ h: 100, middle: 50 }, 40)).toBeCloseTo(-0.1, 12);
  });

  it('the first finger steers, and a second does nothing until it lifts', async () => {
    const surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.02), 300, 1));
    await send(surface, 'onResponderStart', touch(pointAt(-0.09), 300, 2));
    await send(surface, 'onResponderMove', touch(pointAt(-0.09), 300, 2));
    expect(trayLeft() - start).toBeCloseTo(0.02 * frame.h, 6);
    await send(surface, 'onResponderEnd', touch(pointAt(0.02), 300, 1));
    await send(surface, 'onResponderStart', touch(pointAt(-0.03), 300, 2));
    expect(trayLeft() - start).toBeCloseTo(-0.03 * frame.h, 6);
  });

  it('a touch the system takes away lets go of the tray, so the next touch steers', async () => {
    const surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.05), 300, 1));
    await act(async () => { surface.props.onResponderTerminate(); });
    await send(surface, 'onResponderGrant', touch(pointAt(-0.04), 300, 2));
    expect(trayLeft() - start).toBeCloseTo(-0.04 * frame.h, 6);
  });

  it('a pause with a finger down drops that finger; coming back, a tap starts the 3, 2, 1 count, and only a touch after it steers', async () => {
    let surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.05), 300, 101));
    expect(trayLeft() - start).toBeCloseTo(0.05 * frame.h, 6);
    // Paused: the lift (or the system's cancel) arrives while the round is still, and the loop drops it.
    surface = await board('w1-1', vi.fn(), false);
    await act(async () => { surface.props.onResponderTerminate(); });
    await send(surface, 'onResponderRelease', touch(pointAt(0.05), 300, 101));
    surface = await board('w1-1', vi.fn(), true);
    // Nothing moves until a tap.
    expect(shown('order-tap')).toBe(true);
    await run(1);
    expect(shown('order-tap')).toBe(true);
    // The tap starts the count, and never steers.
    await send(surface, 'onResponderGrant', touch(pointAt(-0.03), 300, 102));
    expect(trayLeft() - start).toBeCloseTo(0.05 * frame.h, 6);
    expect(shown('order-tap')).toBe(false);
    expect(counted()).toBe('3');
    await run(0.6);
    expect(counted()).toBe('2');
    // A touch during the count, and the finger kept down from the tap, never steer.
    await send(surface, 'onResponderStart', touch(pointAt(0.08), 300, 103));
    await send(surface, 'onResponderMove', touch(pointAt(0.1), 300, 102));
    await run(1);
    expect(shown('order-count')).toBe(false);
    await send(surface, 'onResponderMove', touch(pointAt(0.1), 300, 102));
    await send(surface, 'onResponderMove', touch(pointAt(0.1), 300, 101));
    expect(trayLeft() - start).toBeCloseTo(0.05 * frame.h, 6);
    // A new touch after the count steers.
    await send(surface, 'onResponderEnd', touch(pointAt(0.1), 300, 102));
    await send(surface, 'onResponderStart', touch(pointAt(-0.03), 300, 104));
    expect(trayLeft() - start).toBeCloseTo(-0.03 * frame.h, 6);
  });

  it('turning the iPad mid-round holds the round as Pause does; the opening layout holds nothing', async () => {
    await board();
    await board('w1-1', vi.fn(), true, { width: 700, height: 390 });
    expect(shown('order-tap')).toBe(false);
    await run(0.5);
    await board('w1-1', vi.fn(), true, { width: 390, height: 700 });
    expect(shown('order-tap')).toBe(true);
  });

  it('on the web, the arrow keys and A and D move the tray at 1 H/s, Space taps after Pause, and Escape pauses as it comes up', async () => {
    const onPause = vi.fn();
    await board('w1-1', vi.fn(), true, { onPause });
    const start = trayLeft();
    await run(0.01);
    await key('keydown', 'ArrowRight');
    await run(0.05);
    await key('keyup', 'ArrowRight');
    // 0.05 s at 1 H/s, give or take one frame.
    expect((trayLeft() - start) / frame.h).toBeGreaterThan(0.04);
    expect((trayLeft() - start) / frame.h).toBeLessThan(0.07);
    const right = trayLeft();
    await run(0.2);
    expect(trayLeft()).toBe(right);
    await key('keydown', 'KeyA', 'a');
    await run(0.5);
    await key('keyup', 'KeyA', 'a');
    expect((trayLeft() - start) / frame.h).toBeCloseTo(-0.12, 6);
    await key('keydown', 'KeyD', 'd');
    await run(0.05);
    await key('keyup', 'KeyD', 'd');
    expect(trayLeft()).toBeGreaterThan(start - 0.12 * frame.h);
    // Escape opens Pause on its way up, never on its way down.
    await key('keydown', 'Escape');
    expect(onPause).not.toHaveBeenCalled();
    await key('keyup', 'Escape');
    expect(onPause).toHaveBeenCalledTimes(1);
    // A keyup with no keydown here (one that closed the sheet) opens nothing.
    await key('keyup', 'Escape');
    expect(onPause).toHaveBeenCalledTimes(1);
    await board('w1-1', vi.fn(), false, { onPause });
    await board('w1-1', vi.fn(), true, { onPause });
    expect(shown('order-tap')).toBe(true);
    await key('keydown', 'Space', ' ');
    expect(counted()).toBe('3');
  });

  it('on the web, every key lets go when the window loses focus or the page is hidden, and a held key\'s repeats change nothing', async () => {
    await board();
    await run(0.01);
    // Held right, with the browser's repeats: still 1 H/s.
    let at = trayLeft();
    await key('keydown', 'ArrowRight');
    for (let i = 0; i < 5; i++) await key('keydown', 'ArrowRight', 'ArrowRight', true);
    await run(0.05);
    await key('keyup', 'ArrowRight');
    expect((trayLeft() - at) / frame.h).toBeGreaterThan(0.04);
    expect((trayLeft() - at) / frame.h).toBeLessThan(0.07);
    // The window loses focus with the key down: no key-up will come, and the tray stops.
    await key('keydown', 'ArrowRight');
    await run(0.05);
    await blur();
    at = trayLeft();
    await run(0.3);
    expect(trayLeft()).toBe(at);
    // Left pressed and lifted afterwards stops the tray again: the right key from before the blur is gone.
    await key('keydown', 'ArrowLeft');
    await run(0.02);
    await key('keyup', 'ArrowLeft');
    at = trayLeft();
    await run(0.3);
    expect(trayLeft()).toBe(at);
    // The page hidden with a key down: the same.
    await key('keydown', 'KeyD', 'd');
    await run(0.02);
    await hide(true);
    await hide(false);
    at = trayLeft();
    await run(0.3);
    expect(trayLeft()).toBe(at);
    // Planted faults, blur and hidden: a board that keeps its keys on either fails here.
  });

  it('a key pressed during the count, or held from before an iPad turn, never steers after the count', async () => {
    // Held through the count: right goes down while it counts; after the count, left pressed and lifted moves nothing.
    await board('w1-1', vi.fn(), false);
    await board('w1-1', vi.fn(), true);
    await key('keydown', 'Space', ' ');
    await key('keyup', 'Space', ' ');
    await run(0.5);
    await key('keydown', 'ArrowRight');
    await run(1.2);
    expect(shown('order-count')).toBe(false);
    let at = trayLeft();
    await run(0.2);
    expect(trayLeft()).toBe(at);
    await key('keydown', 'ArrowLeft');
    await key('keyup', 'ArrowLeft');
    await run(0.3);
    expect(trayLeft()).toBe(at);
    // Its repeats after the count change nothing either; it waits for its next press.
    await key('keydown', 'ArrowRight', 'ArrowRight', true);
    await run(0.3);
    expect(trayLeft()).toBe(at);
    await key('keyup', 'ArrowRight');
    // Held from before an iPad turn: right steers, the turn holds the round, and after the count, left pressed and
    // lifted moves nothing, with right still down.
    await key('keydown', 'ArrowRight');
    await run(0.05);
    await board('w1-1', vi.fn(), true, { width: 700, height: 390 });
    expect(shown('order-tap')).toBe(true);
    await key('keydown', 'Space', ' ');
    await run(1.6);
    expect(shown('order-count')).toBe(false);
    at = trayLeft();
    await key('keydown', 'ArrowLeft');
    await key('keyup', 'ArrowLeft');
    await run(0.3);
    expect(trayLeft()).toBe(at);
    // A new press after the count steers.
    await key('keyup', 'ArrowRight');
    await key('keydown', 'ArrowRight');
    await run(0.1);
    expect(trayLeft()).toBeGreaterThan(at);
    // Planted faults, leak and turn: a key that goes in during the count, or survives the turn's hold, fails here.
  });

  it('Helper draws the wider tray: 0.22 H against 0.18 H', async () => {
    await board();
    expect(trayWidth() / frame.h).toBeCloseTo(0.18, 9);
    await act(async () => { root!.unmount(); });
    root = undefined;
    await board('w1-1', vi.fn(), true, { helper: true });
    expect(trayWidth() / frame.h).toBeCloseTo(0.22, 9);
  });

  it('a mouse drag, with no touch identifier, moves the tray in the web build', async () => {
    const surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.06), 300));
    await send(surface, 'onResponderMove', touch(pointAt(0.1), 310));
    expect(trayLeft() - start).toBeCloseTo(0.1 * frame.h, 6);
    await send(surface, 'onResponderRelease', touch(pointAt(0.1), 310));
    await send(surface, 'onResponderMove', touch(pointAt(-0.1), 310));
    expect(trayLeft() - start).toBeCloseTo(0.1 * frame.h, 6);
  });

  it('shows the order card, and Free Play\'s Finish ends the round with its score kept', async () => {
    const onResult = vi.fn();
    await board('endless', onResult);
    expect(root!.root.findByProps({ testID: 'order-card' })).toBeDefined();
    await act(async () => { root!.root.findByProps({ testID: 'order-finish' }).props.onResponderRelease(); });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ cleared: false, outcome: 'stopped', stars: 0 }), false);
  });
});
