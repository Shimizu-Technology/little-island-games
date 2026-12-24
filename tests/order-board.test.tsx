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
import { cameraBottom } from '../src/arcade/games/tall-order/order/camera';
import { play } from './helpers/order-driver';

vi.mock('react-native', () => ({ View: 'View', Text: 'Text', useWindowDimensions: () => ({ width: 390, height: 700, fontScale: 1 }), AppState: { addEventListener: () => ({ remove() {} }) }, Platform: { OS: 'web' } }));
vi.mock('expo-router', () => ({ useFocusEffect: () => {} }));
// A round already under way, for the climbed-camera test: the board starts from it instead of a fresh round.
const climbed = vi.hoisted(() => ({ state: null as unknown }));
vi.mock('../src/arcade/games/tall-order/order/engine', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/arcade/games/tall-order/order/engine')>();
  return { ...actual, createOrder: (...args: Parameters<typeof actual.createOrder>) => (climbed.state as ReturnType<typeof actual.createOrder> | null) ?? actual.createOrder(...args) };
});

let root: TestRenderer.ReactTestRenderer | undefined;
beforeEach(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {}); });
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = undefined; climbed.state = null; vi.unstubAllGlobals(); });

const W = 390, H = 700, frame = orderFraming(W, H, {}, 1, false);
type Screen = { w: number; h: number; insets?: { top: number; bottom: number; left: number; right: number }; overlayTop?: number };
async function board(level: 'w1-1' | 'endless' = 'w1-1', onResult = vi.fn(), active = true, screen: Screen = { w: W, h: H }) {
  const { OrderBoard } = await import('../src/arcade/games/tall-order/play/Board');
  const at = level === 'endless' ? level : orderLevel(level)!;
  const element = (on: boolean) => <OrderBoard level={at} seed={3} helper={false} active={on} width={screen.w} height={screen.h} overlayInsets={screen.insets} overlayTop={screen.overlayTop} onResult={onResult}/>;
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
    await act(async () => { finish.props.onResponderRelease(wiggle); });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    expect(trayLeft()).toBe(start);
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'stopped' }), false);
    // Planted faults: Finish drawn inside the steering surface, or Finish giving up its touch on request, each fail here.
  });

  it('once the camera has climbed, the tray\'s shadow is drawn on the playfield\'s bottom, clear of the home-indicator strip', async () => {
    const insets = { top: 59, bottom: 34, left: 0, right: 0 }, f = orderFraming(393, 852, insets, 1, false);
    await board('w1-1', vi.fn(), true, { w: 393, h: 852, insets });
    expect(root!.root.findAll(n => n.props.testID === 'order-shadow')).toHaveLength(0);
    await act(async () => { root!.unmount(); });
    root = undefined;
    // A real round played with every fruit caught for 40 s: the tower is tall enough that the camera has climbed.
    const state = play('w1-1', 3, () => true, { seconds: 40 }).state;
    expect(state.phase).toBe('play');
    expect(cameraBottom(state.camera, state.height, state.tick)).toBeGreaterThan(0);
    climbed.state = state;
    await board('w1-1', vi.fn(), true, { w: 393, h: 852, insets });
    const shadow = root!.root.findByProps({ testID: 'order-shadow' }).props.style;
    expect(shadow.top + shadow.height / 2).toBeCloseTo(f.line, 9);
    expect(852 - (shadow.top + shadow.height)).toBeGreaterThanOrEqual(34 + 0.06 * f.H - 3 - 1e-9);
    expect(852 - f.line).toBeGreaterThanOrEqual(34 + 0.06 * f.H - 1e-9);
    // Planted fault: removing the shadow fails the findByProps above.
  });

  it('follows the header the screen drew: under a usual header (overlayTop 62) the card stays below it, even on a shorter arena', async () => {
    // An upright tablet window, 600 × 700: the screen draws the usual header, 62 pt tall. The arena may be shorter (638 pt).
    for (const h of [700, 638]) {
      await board('w1-1', vi.fn(), true, { w: 600, h, overlayTop: 62 });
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
    await act(async () => { finish.props.onAccessibilityTap(); });
    await act(async () => { await new Promise(r => setTimeout(r, 5)); });
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'stopped' }), false);
    // Planted faults: Finish without onAccessibilityTap, or the card left in the screen reader's path, each fail here.
  });
});
