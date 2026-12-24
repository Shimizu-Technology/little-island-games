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
import { cardLeast, orderFraming } from '../src/arcade/games/tall-order/play/framing';
import { sideways, touchInput } from '../src/arcade/games/tall-order/play/touch';
import { cameraBottom } from '../src/arcade/games/tall-order/order/camera';
import { play } from './helpers/order-driver';
import { createOrder as freshOrder, orderStep, type OrderState } from '../src/arcade/games/tall-order/order/engine';
import { bottomAt } from '../src/arcade/games/tall-order/order/plan';

vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
// The board reads Reduce Motion for Rio's cheer on the card (play/Rio.tsx); tests/order-end-board.test.tsx turns it on.
vi.mock('../src/components/motion', () => ({ useReducedMotion: () => false }));
// These tests draw the stand-in board (stage "stand-in"); the 3D beach has its own (tests/order-board-3d.test.tsx).
vi.mock('../src/arcade/games/tall-order/play/Beach', () => ({ OrderBeach: () => null }));
// A round already under way, for the climbed-camera test: the board starts from it instead of a fresh round.
const climbed = vi.hoisted(() => ({ state: null as unknown }));
vi.mock('../src/arcade/games/tall-order/order/engine', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/tall-order/order/engine')>();
  return { ...actual, createOrder: (...args: Parameters<typeof actual.createOrder>) => (climbed.state as ReturnType<typeof actual.createOrder> | null) ?? actual.createOrder(...args) };
});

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
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; climbed.state = null; vi.unstubAllGlobals(); });

const W = 390, H = 700, frame = orderFraming(W, H, {}, 1, false);
async function board(level: 'w1-1' | 'endless' = 'w1-1', onResult = vi.fn(), active = true, opts: { helper?: boolean; width?: number; height?: number; onPause?: () => void; insets?: { top: number; bottom: number; left: number; right: number }; overlayTop?: number } = {}) {
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const at = level === 'endless' ? level : orderLevel(level)!;
  const element = (on: boolean) => <OrderBoard level={at} seed={3} helper={opts.helper ?? false} active={on} width={opts.width ?? W} height={opts.height ?? H} overlayInsets={opts.insets} overlayTop={opts.overlayTop} onResult={onResult} onPause={opts.onPause} stage="stand-in"/>;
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
const pointAt = (x: number) => frame.middle + x * frame.H;
const send = async (surface: ReactTestInstance, handler: string, event: object) => { await act(async () => { surface.props[handler](event); }); };
/**
 * Finish pressed: the round ends with the celebration ("Picnic time!"), which plays for its beat before the result
 * shows (spec-tall-order L164). Planted fault: reporting a finished Free Play at once fails the "not yet" check here.
 */
async function celebrate(onResult: ReturnType<typeof vi.fn>, press: () => void) {
  const { CELEBRATION_MS } = await import('../src/arcade/games/tall-order/play/Board');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await act(async () => { press(); });
    expect(root!.root.findAllByProps({ testID: 'order-picnic' }).length).toBeGreaterThan(0);
    expect(root!.root.findAllByProps({ testID: 'order-finish' })).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(CELEBRATION_MS - 1); });
    expect(onResult).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1); });
  } finally { vi.useRealTimers(); }
}

describe('the stand-in board', () => {
  it('keeps the play envelope whole on narrow views', () => {
    for (const [w, h] of [[320, 800], [390, 844], [1280, 800], [1133, 744]]) {
      const f = orderFraming(w, h, {}, 1, false);
      expect(f.H * 0.52, `${w}×${h}`).toBeLessThanOrEqual(w);
      expect(f.line, `${w}×${h}`).toBeLessThan(h);
    }
  });

  it('a touch drag moves the tray sideways only; up-and-down movement does nothing', async () => {
    const surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.05), 300, 7));
    const taken = trayLeft();
    expect(taken - start).toBeCloseTo(0.05 * frame.H, 6);
    await send(surface, 'onResponderMove', touch(pointAt(0.05), 80, 7));
    await send(surface, 'onResponderMove', touch(pointAt(0.05), 640, 7));
    expect(trayLeft()).toBe(taken);
    await send(surface, 'onResponderMove', touch(pointAt(-0.08), 640, 7));
    expect(trayLeft() - start).toBeCloseTo(-0.08 * frame.H, 6);
    expect(touchInput({ h: 100, middle: 50 }, 'move', 7, 60)).toEqual({ type: 'move', id: 7, x: 0.1 });
    expect(sideways({ h: 100, middle: 50 }, 40)).toBeCloseTo(-0.1, 12);
  });

  it('the first finger steers, and a second does nothing until it lifts', async () => {
    const surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.02), 300, 1));
    await send(surface, 'onResponderStart', touch(pointAt(-0.09), 300, 2));
    await send(surface, 'onResponderMove', touch(pointAt(-0.09), 300, 2));
    expect(trayLeft() - start).toBeCloseTo(0.02 * frame.H, 6);
    await send(surface, 'onResponderEnd', touch(pointAt(0.02), 300, 1));
    await send(surface, 'onResponderStart', touch(pointAt(-0.03), 300, 2));
    expect(trayLeft() - start).toBeCloseTo(-0.03 * frame.H, 6);
  });

  it('a touch the system takes away lets go of the tray, so the next touch steers', async () => {
    const surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.05), 300, 1));
    await act(async () => { surface.props.onResponderTerminate(); });
    await send(surface, 'onResponderGrant', touch(pointAt(-0.04), 300, 2));
    expect(trayLeft() - start).toBeCloseTo(-0.04 * frame.H, 6);
  });

  it('a pause with a finger down drops that finger; coming back, a tap starts the 3, 2, 1 count, and only a touch after it steers', async () => {
    let surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.05), 300, 101));
    expect(trayLeft() - start).toBeCloseTo(0.05 * frame.H, 6);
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
    expect(trayLeft() - start).toBeCloseTo(0.05 * frame.H, 6);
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
    expect(trayLeft() - start).toBeCloseTo(0.05 * frame.H, 6);
    // A new touch after the count steers.
    await send(surface, 'onResponderEnd', touch(pointAt(0.1), 300, 102));
    await send(surface, 'onResponderStart', touch(pointAt(-0.03), 300, 104));
    expect(trayLeft() - start).toBeCloseTo(-0.03 * frame.H, 6);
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
    expect((trayLeft() - start) / frame.H).toBeGreaterThan(0.04);
    expect((trayLeft() - start) / frame.H).toBeLessThan(0.07);
    const right = trayLeft();
    await run(0.2);
    expect(trayLeft()).toBe(right);
    await key('keydown', 'KeyA', 'a');
    await run(0.5);
    await key('keyup', 'KeyA', 'a');
    expect((trayLeft() - start) / frame.H).toBeCloseTo(-0.12, 6);
    await key('keydown', 'KeyD', 'd');
    await run(0.05);
    await key('keyup', 'KeyD', 'd');
    expect(trayLeft()).toBeGreaterThan(start - 0.12 * frame.H);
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
    expect((trayLeft() - at) / frame.H).toBeGreaterThan(0.04);
    expect((trayLeft() - at) / frame.H).toBeLessThan(0.07);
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
    expect(trayWidth() / frame.H).toBeCloseTo(0.18, 9);
    await act(async () => { root!.unmount(); });
    root = undefined;
    await board('w1-1', vi.fn(), true, { helper: true });
    expect(trayWidth() / frame.H).toBeCloseTo(0.22, 9);
  });

  it('a mouse drag, with no touch identifier, moves the tray in the web build', async () => {
    const surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.06), 300));
    await send(surface, 'onResponderMove', touch(pointAt(0.1), 310));
    expect(trayLeft() - start).toBeCloseTo(0.1 * frame.H, 6);
    await send(surface, 'onResponderRelease', touch(pointAt(0.1), 310));
    await send(surface, 'onResponderMove', touch(pointAt(-0.1), 310));
    expect(trayLeft() - start).toBeCloseTo(0.1 * frame.H, 6);
  });

  it('shows the order card, and Free Play\'s Finish ends the round with its score kept', async () => {
    const onResult = vi.fn();
    await board('endless', onResult);
    expect(root!.root.findByProps({ testID: 'order-card' })).toBeDefined();
    await celebrate(onResult, () => root!.root.findByProps({ testID: 'order-finish' }).props.onResponderRelease());
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ cleared: false, outcome: 'stopped', stars: 0 }), false);
  });

  it('a touch that starts on a control works the control and never steers', async () => {
    const onResult = vi.fn();
    const surface = await board('endless', onResult);
    const free = orderFraming(W, H, {}, 1, true), start = trayLeft();
    const mid = (b: { x0: number; y0: number; x1: number; y1: number }) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const;
    // A touch on Back, Pause or Finish never takes the tray, even when the board hears it: a finger kept down there is
    // no steering finger, so the next touch on the field takes the tray at once.
    for (const [k, control] of [free.back, free.pause, free.finish!].entries()) {
      const x = k % 2 ? 0 : 0.05;
      await send(surface, 'onResponderGrant', touch(...mid(control), 5));
      await send(surface, 'onResponderMove', touch(pointAt(0.1), 300, 5));
      await send(surface, 'onResponderStart', touch(pointAt(x), 300, 8));
      expect(trayLeft() - start, `after a touch on control ${k}`).toBeCloseTo(x * frame.H, 6);
      await send(surface, 'onResponderRelease', touch(pointAt(x), 300, 8));
      await send(surface, 'onResponderRelease', touch(pointAt(0.1), 300, 5));
    }
    // While a finger steers, a touch that starts on a control gets it: the board lets go, and the control works.
    await send(surface, 'onResponderGrant', touch(pointAt(0.08), 300, 6));
    expect(trayLeft() - start).toBeCloseTo(0.08 * frame.H, 6);
    for (const control of [free.back, free.pause, free.finish!]) expect(surface.props.onResponderTerminationRequest(touch(...mid(control), 7))).toBe(true);
    expect(surface.props.onResponderTerminationRequest(touch(pointAt(-0.05), 300, 7))).toBe(false);
    const finish = root!.root.findByProps({ testID: 'order-finish' });
    expect([finish.props.style.left, finish.props.style.top]).toEqual([free.finish!.x0, free.finish!.y0]);
    expect(finish.props.onStartShouldSetResponder()).toBe(true);
    // Planted fault: feeding every touch to the tray makes the first loop's expectation fail on Back.
  });

  it('draws edge to edge: the sand reaches the screen\'s edges below the tray\'s line, and falling fruit show only below the playfield\'s top', async () => {
    const insets = { top: 59, bottom: 34, left: 0, right: 0 }, f = orderFraming(393, 852, insets, 1, false);
    await board('w1-1', vi.fn(), true, { width: 393, height: 852, insets });
    const sand = root!.root.findByProps({ testID: 'order-sand' }).props.style;
    expect([sand.left, sand.right, sand.top, sand.top + sand.height]).toEqual([0, 0, f.line, 852]);
    expect(852 - f.line).toBeCloseTo(34 + 0.06 * f.H, 9);
    const window = root!.root.findByProps({ testID: 'order-window' }).props.style;
    expect([window.top, window.overflow]).toEqual([f.fieldTop, 'hidden']);
    const card = root!.root.findByProps({ testID: 'order-card' }).props.style;
    expect([card.left, card.top, card.width, card.height]).toEqual([f.card.x0, f.card.y0, f.card.x1 - f.card.x0, 66]);
    expect(root!.root.findByProps({ testID: 'order-tray' }).props.style.top).toBeCloseTo(f.line, 9);
  });

  it('Free Play draws a two-kind card and a bounce\'s "−2" over the tower top, for a short beat only', async () => {
    // Free Play on the real engine, every fruit caught, to the first bounce that cost points once the cards have two kinds.
    let s: OrderState = orderStep(freshOrder('endless', 3, false), { type: 'down', id: 1, x: 0 }, 0);
    while (!(s.free!.bounce?.at === s.tick && s.free!.bounce.cost > 0 && s.card.more.length)) {
      const f = [...s.fruit].sort((a, b) => bottomAt(a.from, a.at, s.tick, a.fall) - bottomAt(b.from, b.at, s.tick, b.fall))[0];
      if (f) s = orderStep(s, { type: 'move', id: 1, x: f.x }, 0);
      s = orderStep(s, { type: 'tick' }, 1 / 240);
      if (s.tick > 240 * 300) throw new Error('no bounce');
    }
    climbed.state = s;
    const surface = await board('endless');
    const pictures = root!.root.findAll(n => n.props.testID === 'order-card-picture' && (n.type as unknown) === 'View');
    expect(pictures).toHaveLength(2);
    expect(surface.props.accessibilityLabel).toMatch(/^Tall Order\. Catch \d+ \w+ and \d+ \w+\. \d+ caught\. Score \d+\.$/);
    const pop = root!.root.findAll(n => n.props.testID === 'order-bounce' && (n.type as unknown) === 'View');
    expect(pop).toHaveLength(1);
    expect(pop[0].findAll(n => (n.type as unknown) === 'Text').map(n => n.children.join(''))).toEqual(['−2']);
    await run(1);
    expect(shown('order-bounce')).toBe(false);
    // Planted fault: drawing the "−2" for a bounce with Helper on (cost 0) fails tests/order-free.test.ts; leaving it up fails the line above.
  });

  it('Free Play\'s Finish is reachable on a phone, the iPad both ways and the web at 390 and 1280 px, with a two-kind card, and a touch on it never steers (UX-01)', async () => {
    const views = [
      { name: 'iPhone 15 upright', w: 393, h: 852, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
      { name: 'iPad mini upright', w: 744, h: 1133, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
      { name: 'iPad mini sideways', w: 1133, h: 744, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
      { name: 'web 390', w: 390, h: 844, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
      { name: 'web 1280', w: 1280, h: 800, insets: { top: 0, bottom: 0, left: 0, right: 0 } },
    ];
    for (const v of views) for (const text of [1, 3.12]) {
      const f = orderFraming(v.w, v.h, v.insets, text, true), fin = f.finish!, tag = `${v.name} at ${text}x`;
      // On screen, below the top inset and clear of the bottom one, at least 44 pt each way.
      expect(fin.x0, tag).toBeGreaterThanOrEqual(v.insets.left);
      expect(fin.x1, tag).toBeLessThanOrEqual(v.w - v.insets.right);
      expect(fin.y0, tag).toBeGreaterThanOrEqual(v.insets.top);
      expect(fin.y1, tag).toBeLessThanOrEqual(v.h - v.insets.bottom);
      expect(Math.min(fin.x1 - fin.x0, fin.y1 - fin.y0), tag).toBeGreaterThanOrEqual(44);
      // Free Play's two-kind card has room for Rio and both pictures.
      expect(f.card.x1 - f.card.x0, tag).toBeGreaterThanOrEqual(cardLeast(2) - 1e-9);
    }
    for (const v of views) {
      const f = orderFraming(v.w, v.h, v.insets, 1, true), fin = f.finish!, mid = touch((fin.x0 + fin.x1) / 2, (fin.y0 + fin.y1) / 2, 3);
      const surface = await board('endless', vi.fn(), true, { width: v.w, height: v.h, insets: v.insets });
      const tray = trayLeft();
      expect(surface.props.onStartShouldSetResponder(mid), v.name).toBe(false);
      await send(surface, 'onResponderGrant', mid);
      await send(surface, 'onResponderMove', touch(f.middle + 0.1 * f.H, (fin.y0 + fin.y1) / 2, 3));
      expect(trayLeft(), v.name).toBe(tray);
      const shownFinish = root!.root.findByProps({ testID: 'order-finish' }).props.style;
      expect([shownFinish.left, shownFinish.top], v.name).toEqual([fin.x0, fin.y0]);
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
  });

  it('Finish keeps its own touch: a 1 px wiggle while it is pressed neither cancels it nor steers', async () => {
    const onResult = vi.fn();
    const surface = await board('endless', onResult);
    const free = orderFraming(W, H, {}, 1, true), start = trayLeft(), stage = root!.root.findByProps({ testID: 'order-stage' });
    const finish = root!.root.findByProps({ testID: 'order-finish' });
    const at = touch((free.finish!.x0 + free.finish!.x1) / 2, (free.finish!.y0 + free.finish!.y1) / 2, 4), wiggle = touch((free.finish!.x0 + free.finish!.x1) / 2 + 1, (free.finish!.y0 + free.finish!.y1) / 2, 4);
    // Finish is no child of the steering surface, so a move over it never asks the surface; the surface would refuse it anyway.
    expect(surface.findAll(n => n.props.testID === 'order-finish')).toHaveLength(0);
    expect(stage.findAll(n => n.props.testID === 'order-finish')).toHaveLength(1);
    expect(surface.props.onStartShouldSetResponder(at)).toBe(false);
    expect(surface.props.onMoveShouldSetResponder(wiggle)).toBe(false);
    expect(surface.props.onStartShouldSetResponder(touch(pointAt(0), 300, 4))).toBe(true);
    // Pressed, wiggled 1 px, and asked to give the touch up: Finish keeps it, and its release finishes the round.
    expect(finish.props.onStartShouldSetResponder(at)).toBe(true);
    expect(finish.props.onResponderTerminationRequest(wiggle)).toBe(false);
    await celebrate(onResult, () => finish.props.onResponderRelease(wiggle));
    expect(trayLeft()).toBe(start);
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'stopped' }), false);
    // Planted faults: Finish drawn inside the steering surface, or Finish giving up its touch on request, each fail here.
  });

  it('once the camera has climbed, the tray\'s shadow is drawn on the playfield\'s bottom, clear of the home-indicator strip', async () => {
    const insets = { top: 59, bottom: 34, left: 0, right: 0 }, f = orderFraming(393, 852, insets, 1, false);
    await board('w1-1', vi.fn(), true, { width: 393, height: 852, insets });
    expect(root!.root.findAll(n => n.props.testID === 'order-shadow')).toHaveLength(0);
    await act(async () => { root!.unmount(); });
    root = undefined;
    // A real round played with every fruit caught for 40 s: the tower is tall enough that the camera has climbed.
    const state = play('w1-1', 3, () => true, { seconds: 40 }).state;
    expect(state.phase).toBe('play');
    expect(cameraBottom(state.camera, state.height, state.tick)).toBeGreaterThan(0);
    climbed.state = state;
    await board('w1-1', vi.fn(), true, { width: 393, height: 852, insets });
    const shadow = root!.root.findByProps({ testID: 'order-shadow' }).props.style;
    expect(shadow.top + shadow.height / 2).toBeCloseTo(f.line, 9);
    expect(852 - (shadow.top + shadow.height)).toBeGreaterThanOrEqual(34 + 0.06 * f.H - 3 - 1e-9);
    expect(852 - f.line).toBeGreaterThanOrEqual(34 + 0.06 * f.H - 1e-9);
    // Planted fault: removing the shadow fails the findByProps above.
  });

  it('follows the header the screen drew: under a usual header (overlayTop 62) the card stays below it, even on a shorter arena', async () => {
    // An upright tablet window, 600 × 700: the screen draws the usual header, 62 pt tall. The arena may be shorter (638 pt).
    for (const h of [700, 638]) {
      await board('w1-1', vi.fn(), true, { width: 600, height: h, overlayTop: 62 });
      const card = root!.root.findByProps({ testID: 'order-card' }).props.style;
      expect(card.top, `${h}`).toBeGreaterThanOrEqual(62 + 6);
      expect(orderFraming(600, h, {}, 1, false, 62).mode).toBe('overlay');
      await act(async () => { root!.unmount(); });
      root = undefined;
    }
    // And under the controls bar (overlayTop = top + 48), the board lays out for "controls".
    expect(orderFraming(393, 852, { top: 59, bottom: 34 }, 1, false, 59 + 48).mode).toBe('controls');
    // Planted fault: deciding the header again from the arena's own size puts the card at y 4 under a 638 pt arena.
  });

  it('with VoiceOver, a double-tap on Finish finishes, and the order card is hidden: the board\'s label carries the order', async () => {
    const onResult = vi.fn();
    const surface = await board('endless', onResult);
    const card = root!.root.findByProps({ testID: 'order-card' });
    expect([card.props.accessibilityElementsHidden, card.props.importantForAccessibility]).toEqual([true, 'no-hide-descendants']);
    // Only the card is hidden, never the layer around it, where a live region may stand beside the card.
    const layer = root!.root.findAll(n => (n.type as unknown) === 'View' && n.props.pointerEvents === 'none' && n.findAll(m => m.props.testID === 'order-card').length > 0);
    expect(layer.length).toBeGreaterThan(0);
    for (const l of layer) expect([l.props.accessibilityElementsHidden, l.props.importantForAccessibility]).toEqual([undefined, undefined]);
    expect(surface.props.accessibilityLabel).toMatch(/^Tall Order\. Catch \d+ \w+\. \d+ caught\. Score \d+\.$/);
    const finish = root!.root.findByProps({ testID: 'order-finish' });
    expect(finish.props.accessibilityRole).toBe('button');
    await celebrate(onResult, () => finish.props.onAccessibilityTap());
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'stopped' }), false);
    // Planted faults: Finish without onAccessibilityTap, or the card left in the screen reader's path, each fail here.
  });

  it('with VoiceOver, a double-tap on the board starts the count; the count is a live region in the playfield, never hidden with the card', async () => {
    let surface = await board();
    surface = await board('w1-1', vi.fn(), false);
    surface = await board('w1-1', vi.fn(), true);
    // Coming back from Pause: "Tap to continue" stands in the playfield.
    const tap = root!.root.findByProps({ testID: 'order-tap' }).props.style;
    expect(tap.top).toBeGreaterThanOrEqual(frame.fieldTop);
    expect(tap.top).toBeLessThanOrEqual(frame.line);
    await act(async () => { surface.props.onAccessibilityTap(); });
    const count = root!.root.findByProps({ testID: 'order-count' });
    expect(count.props.accessibilityLiveRegion).toBe('polite');
    expect(count.props.accessibilityLabel).toBe('3');
    expect(count.props.style.top).toBeGreaterThanOrEqual(frame.fieldTop);
    expect(count.props.style.top).toBeLessThanOrEqual(frame.line);
    // Nothing around the count hides it from a screen reader, and it is no part of the hidden card.
    for (let n: ReactTestInstance | null = count; n; n = n.parent) {
      expect(n.props.testID).not.toBe('order-card');
      expect(n.props.accessibilityElementsHidden).toBeUndefined();
      expect(n.props.importantForAccessibility).toBeUndefined();
    }
    // Planted faults: the board without its accessibility tap, the count without its live region, or the count drawn
    // inside the hidden card, each fail here.
  });
});
