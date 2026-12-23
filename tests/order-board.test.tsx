/**
 * order p1.02 (issue #498): Tall Order's stand-in board. Touch and mouse drags move the tray (a mouse has no touch
 * identifier and is finger 0), only the sideways position counts, the first finger steers and others do nothing until
 * it lifts, and Free Play's Finish ends the round. The board runs the real engine on the arcade's shared loop.
 */
import React from 'react';
import TestRenderer, { act, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { orderLevel } from '../src/arcade/games/tall-order/order/levels';
import { orderFraming } from '../src/arcade/games/tall-order/play/framing';
import { sideways, touchInput } from '../src/arcade/games/tall-order/play/touch';

vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {}); });
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; vi.unstubAllGlobals(); });

const W = 390, H = 700, frame = orderFraming(W, H, {}, 1, false);
type Screen = { w: number; h: number; insets?: { top: number; bottom: number; left: number; right: number } };
async function board(level: 'w1-1' | 'endless' = 'w1-1', onResult = vi.fn(), active = true, screen: Screen = { w: W, h: H }) {
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const at = level === 'endless' ? level : orderLevel(level)!;
  const element = (on: boolean) => <OrderBoard level={at} seed={3} helper={false} active={on} width={screen.w} height={screen.h} overlayInsets={screen.insets} onResult={onResult}/>;
  if (root) await act(async () => { root!.update(element(active)); });
  else await act(async () => { root = TestRenderer.create(element(active)); });
  return root!.root.findByProps({ testID: 'order-board' });
}
/** A touch at a point, as React Native's responder hands it over: a changed touch with its identifier, or a mouse with none. */
const touch = (x: number, y: number, id?: number) => ({ nativeEvent: { changedTouches: [{ ...(id === undefined ? {} : { identifier: id }), locationX: x, locationY: y }] } });
const trayLeft = () => root!.root.findByProps({ testID: 'order-tray' }).props.style.left as number;
const pointAt = (x: number) => frame.middle + x * frame.H;
const send = async (surface: ReactTestInstance, handler: string, event: object) => { await act(async () => { surface.props[handler](event); }); };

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

  it('a pause with a finger down drops that finger: after it, a new touch with a new id steers', async () => {
    let surface = await board();
    const start = trayLeft();
    await send(surface, 'onResponderGrant', touch(pointAt(0.05), 300, 101));
    expect(trayLeft() - start).toBeCloseTo(0.05 * frame.H, 6);
    // Paused: the lift (or the system's cancel) arrives while the round is still, and the loop drops it.
    surface = await board('w1-1', vi.fn(), false);
    await act(async () => { surface.props.onResponderTerminate(); });
    await send(surface, 'onResponderRelease', touch(pointAt(0.05), 300, 101));
    surface = await board('w1-1', vi.fn(), true);
    await send(surface, 'onResponderGrant', touch(pointAt(-0.03), 300, 102));
    expect(trayLeft() - start).toBeCloseTo(-0.03 * frame.H, 6);
    // And the old finger, still down from before, no longer steers.
    await send(surface, 'onResponderMove', touch(pointAt(0.1), 300, 101));
    expect(trayLeft() - start).toBeCloseTo(-0.03 * frame.H, 6);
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
    await act(async () => { root!.root.findByProps({ testID: 'order-finish' }).props.onResponderRelease(); });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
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
    await board('w1-1', vi.fn(), true, { w: 393, h: 852, insets });
    const sand = root!.root.findByProps({ testID: 'order-sand' }).props.style;
    expect([sand.left, sand.right, sand.top, sand.top + sand.height]).toEqual([0, 0, f.line, 852]);
    expect(852 - f.line).toBeCloseTo(34 + 0.06 * f.H, 9);
    const window = root!.root.findByProps({ testID: 'order-window' }).props.style;
    expect([window.top, window.overflow]).toEqual([f.fieldTop, 'hidden']);
    const card = root!.root.findByProps({ testID: 'order-card' }).props.style;
    expect([card.left, card.top, card.width, card.height]).toEqual([f.card.x0, f.card.y0, f.card.x1 - f.card.x0, 66]);
    expect(root!.root.findByProps({ testID: 'order-tray' }).props.style.top).toBeCloseTo(f.line, 9);
  });
});
